import { prompt } from "./prompt.js";

/**
 * Turns a sentence into suggested trip changes with Cloudflare's Workers AI. It saves nothing
 * and logs nothing: the site shows the changes and the person applies them. Callers must be
 * logged in to Waypoint. The limits keep it inside Cloudflare's free plan, which stops at its
 * allowance and never charges.
 */
export const MODEL = "@cf/google/gemma-4-26b-a4b-it";
export const PER_PERSON = 20;
export const PER_DAY = 250; // everyone together
const MAX_TEXT = 300, MAX_TRIP = 40_000;

class Refused extends Error {
  constructor(status, code) { super(code); this.status = status; }
}

/* ---------- login check ---------- */

const JWKS = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let keys = { list: [], until: 0 };
async function googleKeys() {
  if (Date.now() > keys.until) {
    const r = await fetch(JWKS);
    if (!r.ok) throw new Refused(503, "LOGIN_CHECK_DOWN");
    const age = Number(/max-age=(\d+)/.exec(r.headers.get("cache-control") ?? "")?.[1] ?? 300);
    keys = { list: (await r.json()).keys, until: Date.now() + age * 1000 };
  }
  return keys.list;
}

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const json = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));

/** The user id in a Firebase login token, once its signature and claims check out. */
export async function verify(token, project, getKeys = googleKeys, now = Date.now() / 1000) {
  try {
    const [h, p, sig, extra] = token.split(".");
    const head = json(h), claims = json(p);
    const jwk = (await getKeys()).find((k) => k.kid === head.kid);
    if (extra !== undefined || head.alg !== "RS256" || !jwk) throw 0;
    const alg = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, alg, false, ["verify"]);
    if (!(await crypto.subtle.verify(alg, key, bytes(sig), new TextEncoder().encode(`${h}.${p}`)))) throw 0;
    const ok = claims.aud === project && claims.iss === `https://securetoken.google.com/${project}` && claims.exp > now && claims.iat <= now + 60 && typeof claims.sub === "string" && claims.sub;
    if (!ok) throw 0;
    return claims.sub;
  } catch (e) {
    throw e instanceof Refused ? e : new Refused(401, "LOG_IN");
  }
}

/* ---------- daily limits ---------- */

/** One object counts everyone's requests, so nobody can get around it. Resets at midnight UTC, like Cloudflare's allowance. */
export class Counter {
  constructor(state) { this.storage = state.storage; }
  async fetch(req) {
    const { uid, back } = await req.json();
    const day = new Date().toISOString().slice(0, 10);
    let c = await this.storage.get("today");
    if (c?.day !== day) c = { day, total: 0, people: {} };
    const n = c.people[uid] ?? 0;
    if (back) {
      if (n) c.people[uid]--, c.total--;
    } else {
      if (n >= PER_PERSON) return Response.json({ code: "YOUR_LIMIT" });
      if (c.total >= PER_DAY) return Response.json({ code: "ALL_USED" });
      c.people[uid] = n + 1;
      c.total++;
    }
    await this.storage.put("today", c);
    return Response.json({ left: PER_PERSON - c.people[uid] });
  }
}
const count = async (env, body) => {
  const stub = env.COUNTER.get(env.COUNTER.idFromName("all"));
  return (await stub.fetch("https://counter/", { method: "POST", body: JSON.stringify(body) })).json();
};

/* ---------- the model ---------- */

/** The first complete JSON object in the reply. Models sometimes keep talking after it. */
export function firstJson(s) {
  const a = s.indexOf("{");
  let depth = 0, quoted = false;
  for (let i = a; a >= 0 && i < s.length; i++) {
    if (quoted) {
      if (s[i] === "\\") i++;
      else if (s[i] === '"') quoted = false;
    } else if (s[i] === '"') quoted = true;
    else if (s[i] === "{") depth++;
    else if (s[i] === "}" && !--depth) {
      try { return JSON.parse(s.slice(a, i + 1)); } catch { return null; }
    }
  }
  return null;
}

async function ask(env, messages) {
  for (const temperature of [0, 0.4]) {
    const r = await env.AI.run(MODEL, { messages, temperature, max_completion_tokens: 1200, chat_template_kwargs: { enable_thinking: false } });
    const out = firstJson(String(r.choices?.[0]?.message?.content ?? r.response ?? ""));
    if (out && Array.isArray(out.changes ?? [])) return { changes: (out.changes ?? []).slice(0, 40), message: String(out.message ?? "").slice(0, 300) };
  }
  throw new Refused(502, "NO_ANSWER");
}

function read(b) {
  const text = (v) => typeof v === "string" && v.trim() && v.length <= MAX_TEXT;
  const before = b?.before ?? [];
  if (!text(b?.text) || !Array.isArray(before) || before.length > 2 || !before.every((x) => text(x?.text) && text(x?.message))) throw new Refused(400, "BAD_REQUEST");
  if (!b.trip || typeof b.trip !== "object" || JSON.stringify(b.trip).length > MAX_TRIP) throw new Refused(413, "TOO_BIG");
  return { text: b.text, before, trip: b.trip };
}

export async function handle(req, env, check = verify) {
  const origin = req.headers.get("Origin");
  const headers = { "Access-Control-Allow-Origin": env.ORIGIN, Vary: "Origin", "Cache-Control": "no-store" };
  const reply = (status, body) => Response.json(body, { status, headers });
  if (origin !== env.ORIGIN) return reply(403, { code: "WRONG_SITE" });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Max-Age": "86400" } });
  if (req.method !== "POST") return reply(405, { code: "BAD_REQUEST" });
  try {
    const uid = await check((req.headers.get("Authorization") ?? "").replace(/^Bearer /, ""), env.PROJECT_ID);
    if (Number(req.headers.get("Content-Length") ?? 0) > MAX_TRIP * 4) throw new Refused(413, "TOO_BIG");
    const { text, before, trip } = read(await req.json().catch(() => null));
    const used = await count(env, { uid });
    if (used.code) throw new Refused(429, used.code);
    const messages = [{ role: "system", content: prompt(trip) }];
    for (const x of before) messages.push({ role: "user", content: x.text }, { role: "assistant", content: JSON.stringify({ changes: [], message: x.message }) });
    messages.push({ role: "user", content: text });
    try {
      return reply(200, { ...(await ask(env, messages)), left: used.left });
    } catch (e) {
      if (e instanceof Refused) throw e;
      await count(env, { uid, back: true }); // the model never answered, so it doesn't count
      throw new Refused(503, /4006|neurons|allocation/i.test(String(e?.message)) ? "ALL_USED" : "AI_DOWN");
    }
  } catch (e) {
    return reply(e.status ?? 500, { code: e instanceof Refused ? e.message : "ERROR" });
  }
}

export default { fetch: (req, env) => handle(req, env) };
