import { prompt } from "./prompt.js";

/**
 * Two jobs. It turns a sentence into suggested trip changes with Cloudflare's Workers AI, saving
 * nothing: the site shows the changes and the person applies them. And it keeps the calendar
 * behind each private link people turn on, for Google and Apple Calendar to read. It logs
 * nothing, and callers must be logged in to Waypoint, except to read a calendar link. The limits
 * keep it inside Cloudflare's free plan, which stops at its allowance and never charges.
 */
export const MODEL = "@cf/google/gemma-4-26b-a4b-it";
export const PER_PERSON = 20;
export const PER_DAY = 250; // everyone together
export const CAL_PER_PERSON = 300;
export const CAL_PER_DAY = 5000;
const MAX_CAL = 300_000;
const MAX_TEXT = 300, MAX_TRIP = 40_000;
/** How long someone who goes over a per-minute limit in wrangler.json has to wait. */
export const PAUSE = 600; // seconds

class Refused extends Error {
  constructor(status, code) { super(code); this.status = status; }
}

/* ---------- per-minute limits ---------- */

// Reaching a Durable Object uses up the free plan's daily allowance, so these are checked first.
// Cloudflare's rate limiters cost nothing but only count per minute and per location. Whoever goes
// over is also remembered here for a while, in memory only, so a steady stream stays small.
const paused = new Map();
function waiting(key) {
  const until = paused.get(key);
  if (until && until <= Date.now()) paused.delete(key);
  return !!until && until > Date.now();
}
/** Counts one use. False once there were too many. */
async function spend(limiter, key) {
  if (waiting(key)) return false;
  const { success } = await limiter.limit({ key }).catch(() => ({ success: true })); // a broken limiter shouldn't take the site down
  if (success) return true;
  if (paused.size >= 10_000) paused.clear();
  paused.set(key, Date.now() + PAUSE * 1000);
  return false;
}

/** The caller's address. One IPv6 customer has a whole /64, so that counts as one. */
export function network(ip) {
  if (!ip.includes(":")) return ip;
  const [head, tail = []] = ip.split("::").map((x) => x.split(":").filter(Boolean));
  return [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail].slice(0, 4).join(":");
}

/** The request's text, never reading more than `max` bytes. Content-Length may be missing or wrong. */
async function text(req, max) {
  if (Number(req.headers.get("Content-Length") ?? 0) > max) throw new Refused(413, "TOO_BIG");
  if (!req.body) return "";
  const reader = req.body.getReader(), decoder = new TextDecoder();
  let size = 0, out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + decoder.decode();
    if ((size += value.byteLength) > max) {
      reader.cancel().catch(() => {});
      throw new Refused(413, "TOO_BIG");
    }
    out += decoder.decode(value, { stream: true });
  }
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

/** Who a Firebase login token belongs to, once its signature and claims check out. */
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
    return { uid: claims.sub, verified: claims.email_verified === true };
  } catch (e) {
    throw e instanceof Refused ? e : new Refused(401, "LOG_IN");
  }
}

/* ---------- daily limits ---------- */

/** One object counts everyone's requests, so nobody can get around it. Resets at midnight UTC, like Cloudflare's allowance. */
export class Counter {
  constructor(state) { this.storage = state.storage; }
  async fetch(req) {
    const { uid, back, cal } = await req.json();
    const key = cal ? "calendars" : "today", mine = cal ? CAL_PER_PERSON : PER_PERSON, all = cal ? CAL_PER_DAY : PER_DAY;
    const day = new Date().toISOString().slice(0, 10);
    let c = await this.storage.get(key);
    if (c?.day !== day) c = { day, total: 0, people: {} };
    const n = c.people[uid] ?? 0;
    if (back) {
      if (n) c.people[uid]--, c.total--;
    } else {
      if (n >= mine) return Response.json({ code: "YOUR_LIMIT" });
      if (c.total >= all) return Response.json({ code: "ALL_USED" });
      c.people[uid] = n + 1;
      c.total++;
    }
    await this.storage.put(key, c);
    return Response.json({ left: mine - c.people[uid] });
  }
}
const count = async (env, body) => {
  const stub = env.COUNTER.get(env.COUNTER.idFromName("all"));
  return (await stub.fetch("https://counter/", { method: "POST", body: JSON.stringify(body) })).json();
};

/* ---------- calendar links ---------- */

/** One calendar. Only the account that made it can change it or take it down. */
export class Feed {
  constructor(state) { this.storage = state.storage; }
  async fetch(req) {
    const now = await this.storage.get("feed");
    if (req.method === "GET") return now ? new Response(now.file) : new Response(null, { status: 404 });
    const { uid, file } = await req.json();
    if (now && now.uid !== uid) return new Response(null, { status: 403 });
    if (!now && file === undefined) return new Response(null, { status: 404 });
    if (file === undefined) await this.storage.deleteAll();
    else await this.storage.put("feed", { uid, file });
    return new Response(null, { status: 204 });
  }
}
const feed = (env, code, init) => env.FEEDS.get(env.FEEDS.idFromName(code)).fetch("https://feed/", init);

/**
 * What a calendar app gets. The long random code in the address is the key. Google and Apple read
 * many people's calendars from the same few addresses, so the limit on links that work is high.
 * The one on links that don't is low: only someone guessing asks for many of those.
 */
async function readCalendar(req, env, url, code) {
  if (url.protocol === "http:" && url.hostname !== "localhost") return Response.redirect(`https://${url.host}${url.pathname}`, 301);
  const who = `ip ${network(req.headers.get("CF-Connecting-IP") ?? "")}`;
  if (!(await spend(env.READS, who))) return new Response("Too many requests. Try again later.", { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(PAUSE) } });
  const r = await feed(env, code);
  if (!r.ok) {
    await spend(env.MISSES, who);
    return new Response("This calendar link is off.", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return new Response(req.method === "HEAD" ? null : await r.text(), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="trip.ics"', "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" } });
}

async function saveCalendar(req, env, uid, code) {
  const file = await text(req, MAX_CAL * 3);
  if (file.length > MAX_CAL) throw new Refused(413, "TOO_BIG");
  if (!file.startsWith("BEGIN:VCALENDAR\r\n") || !file.endsWith("END:VCALENDAR\r\n")) throw new Refused(400, "BAD_REQUEST");
  const used = await count(env, { uid, cal: true });
  if (used.code) throw new Refused(429, used.code);
  const r = await feed(env, code, { method: "POST", body: JSON.stringify({ uid, file }) });
  if (!r.ok) throw new Refused(403, "NOT_YOURS");
}

/**
 * Taking down your own link never counts against you, so nobody is stuck with one they want gone.
 * Only takedowns of links that aren't there, or aren't yours, are limited.
 */
async function dropCalendar(env, uid, code) {
  const who = `drop ${uid}`;
  if (waiting(who)) throw new Refused(429, "SLOW_DOWN");
  const r = await feed(env, code, { method: "POST", body: JSON.stringify({ uid }) });
  if (r.ok) return;
  await spend(env.MISSES, who);
  if (r.status !== 404) throw new Refused(403, "NOT_YOURS"); // already gone is fine
}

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

const parse = (s) => {
  try { return JSON.parse(s); } catch { return null; }
};
function read(b) {
  const text = (v) => typeof v === "string" && v.trim() && v.length <= MAX_TEXT;
  const before = b?.before ?? [];
  if (!text(b?.text) || !Array.isArray(before) || before.length > 2 || !before.every((x) => text(x?.text) && text(x?.message))) throw new Refused(400, "BAD_REQUEST");
  if (!b.trip || typeof b.trip !== "object" || JSON.stringify(b.trip).length > MAX_TRIP) throw new Refused(413, "TOO_BIG");
  return { text: b.text, before, trip: b.trip };
}

export async function handle(req, env, check = verify) {
  const url = new URL(req.url), code = /^\/cal\/([2-9a-km-np-z]{32})\.ics$/.exec(url.pathname)?.[1];
  if (code && (req.method === "GET" || req.method === "HEAD")) return readCalendar(req, env, url, code);
  const origin = req.headers.get("Origin");
  const headers = { "Access-Control-Allow-Origin": env.ORIGIN, Vary: "Origin", "Cache-Control": "no-store" };
  const reply = (status, body) => Response.json(body, { status, headers });
  if (origin !== env.ORIGIN) return reply(403, { code: "WRONG_SITE" });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "POST, PUT, DELETE", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Max-Age": "86400" } });
  if (!(code ? ["PUT", "DELETE"] : ["POST"]).includes(req.method)) return reply(405, { code: "BAD_REQUEST" });
  try {
    const { uid, verified } = await check((req.headers.get("Authorization") ?? "").replace(/^Bearer /, ""), env.PROJECT_ID);
    if (req.method === "DELETE") {
      await dropCalendar(env, uid, code);
      return reply(200, {});
    }
    if (!(await spend(env.WRITES, `write ${uid}`))) throw new Refused(429, "SLOW_DOWN");
    if (code) {
      await saveCalendar(req, env, uid, code);
      return reply(200, {});
    }
    // Accounts are free, so without this a few made-up ones could use up everyone's allowance.
    if (env.VERIFIED_ONLY === "yes" && !verified) throw new Refused(403, "VERIFY_EMAIL");
    const { text: request, before, trip } = read(parse(await text(req, MAX_TRIP * 4)));
    const used = await count(env, { uid });
    if (used.code) throw new Refused(429, used.code);
    const messages = [{ role: "system", content: prompt(trip) }];
    for (const x of before) messages.push({ role: "user", content: x.text }, { role: "assistant", content: JSON.stringify({ changes: [], message: x.message }) });
    messages.push({ role: "user", content: request });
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
