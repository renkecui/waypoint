import { beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript, deployed on its own
import { CAL_PER_PERSON, Counter, Feed, firstJson, handle, PER_DAY, PER_PERSON, verify } from "../worker/index.js";

const alg = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const b64 = (x: string | ArrayBuffer) =>
  btoa(String.fromCharCode(...(typeof x === "string" ? new TextEncoder().encode(x) : new Uint8Array(x)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const now = 1_800_000_000, good = { aud: "p", iss: "https://securetoken.google.com/p", sub: "u1", exp: now + 100, iat: now - 100 };
let pair: CryptoKeyPair, other: CryptoKeyPair, keys: () => Promise<object[]>;
const sign = async (claims: object, head: object = { alg: "RS256", kid: "k" }, by = pair) => {
  const body = `${b64(JSON.stringify(head))}.${b64(JSON.stringify(claims))}`;
  return `${body}.${b64(await crypto.subtle.sign(alg, by.privateKey, new TextEncoder().encode(body)))}`;
};
beforeAll(async () => {
  const make = () => crypto.subtle.generateKey({ ...alg, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"]) as Promise<CryptoKeyPair>;
  [pair, other] = await Promise.all([make(), make()]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  keys = async () => [{ ...jwk, kid: "k" }];
});

describe("login check", () => {
  const check = async (t: string | Promise<string>) => verify(await t, "p", keys, now);
  it("accepts a real token", async () => expect(await check(sign(good))).toBe("u1"));
  it("refuses everything else", async () => {
    const bad = [sign(good, undefined, other), sign({ ...good, exp: now - 1 }), sign({ ...good, aud: "x" }), sign({ ...good, iss: "https://evil.test/p" }), sign({ ...good, sub: "" }),
      sign(good, { alg: "none", kid: "k" }), sign(good, { alg: "RS256", kid: "z" }), sign(good).then((t) => t.split(".").slice(0, 2).join(".") + "."), "", "a.b.c",
      sign(good).then((t) => { const [h, , s] = t.split("."); return `${h}.${b64(JSON.stringify({ ...good, sub: "u2" }))}.${s}`; })];
    for (const t of bad) await expect(check(t)).rejects.toThrow("LOG_IN");
  });
});

const ORIGIN = "https://site.test";
function setup(run: (m: string, b: any) => Promise<object> = async () => ({ response: '{"changes":[],"message":"hi"}' })) {
  const kept = new Map<string, unknown>();
  const c = new Counter({ storage: { get: async (k: string) => structuredClone(kept.get(k)), put: async (k: string, v: unknown) => void kept.set(k, structuredClone(v)) } });
  const seen: any[] = [];
  const env = { ORIGIN, PROJECT_ID: "p", COUNTER: { idFromName: (n: string) => n, get: () => ({ fetch: (u: string, i: RequestInit) => c.fetch(new Request(u, i)) }) }, AI: { run: (m: string, b: any) => (seen.push(b), run(m, b)) } };
  const send = async (body: unknown, who = "u1", o: { origin?: string; method?: string } = {}) => {
    const method = o.method ?? "POST";
    const r = await handle(new Request("https://w.test", { method, headers: { Origin: o.origin ?? ORIGIN, Authorization: `Bearer ${who}` }, body: method === "POST" ? JSON.stringify(body) : undefined }), env,
      async (t: string) => { if (!t) throw Object.assign(new Error(), { status: 401 }); return t; });
    return { status: r.status, body: r.status === 204 ? null : await r.json(), headers: r.headers };
  };
  return { send, seen };
}
const ok = { text: "Add a night", trip: { title: "T" } };

describe("requests", () => {
  it("answers, and counts down", async () => {
    const { send } = setup();
    expect((await send(ok)).body).toEqual({ changes: [], message: "hi", left: PER_PERSON - 1 });
    expect((await send(ok)).body.left).toBe(PER_PERSON - 2);
  });
  it("only works from the site", async () => {
    const { send, seen } = setup();
    expect((await send(ok, "u1", { origin: "https://evil.test" })).status).toBe(403);
    expect((await send(ok, "u1", { method: "GET" })).status).toBe(405);
    const pre = await send(ok, "u1", { method: "OPTIONS" });
    expect([pre.status, pre.headers.get("access-control-allow-origin")]).toEqual([204, ORIGIN]);
    expect(seen).toHaveLength(0);
  });
  it("refuses bad input without using the allowance", async () => {
    const { send, seen } = setup();
    for (const b of [null, {}, { ...ok, text: "" }, { ...ok, text: "x".repeat(301) }, { ...ok, trip: "x" }, { ...ok, before: "x" }, { ...ok, before: [{ text: "a", message: "b" }, { text: "a", message: "b" }, { text: "a", message: "b" }] }, { ...ok, trip: { a: "x".repeat(40_001) } }])
      expect((await send(b)).status).toBeGreaterThanOrEqual(400);
    expect(seen).toHaveLength(0);
    expect((await send(ok)).body.left).toBe(PER_PERSON - 1);
  });
  it("stops each person, then everyone", async () => {
    const { send, seen } = setup();
    for (let i = 0; i < PER_PERSON; i++) expect((await send(ok)).status).toBe(200);
    expect(await send(ok)).toMatchObject({ status: 429, body: { code: "YOUR_LIMIT" } });
    for (let i = PER_PERSON; i < PER_DAY; i++) expect((await send(ok, `v${i}`)).status).toBe(200);
    expect(await send(ok, "late")).toMatchObject({ status: 429, body: { code: "ALL_USED" } });
    expect(seen).toHaveLength(PER_DAY);
  });
  it("tries once more after an unusable answer, then gives up", async () => {
    let n = 0;
    expect((await setup(async () => ({ response: n++ ? '{"changes":[]}' : "sorry" })).send(ok)).status).toBe(200);
    expect(await setup(async () => ({ response: "sorry" })).send(ok)).toMatchObject({ status: 502, body: { code: "NO_ANSWER" } });
  });
  it("doesn't count a request the model never answered", async () => {
    let down = true;
    const { send } = setup(async () => { if (down) throw new Error("boom"); return { response: '{"changes":[]}' }; });
    expect((await send(ok)).body.code).toBe("AI_DOWN");
    down = false;
    expect((await send(ok)).body.left).toBe(PER_PERSON - 1);
  });
  it("passes the earlier question along", async () => {
    const { send, seen } = setup();
    await send({ ...ok, before: [{ text: "Book it", message: "Which one?" }] });
    expect(seen[0].messages.map((m: any) => m.role)).toEqual(["system", "user", "assistant", "user"]);
  });
});

describe("firstJson", () => {
  it("finds the object among other text", () => {
    expect(firstJson('```json\n{"a":"}\\"{","b":{"c":1}}\n``` Wait, {x}')).toEqual({ a: '}"{', b: { c: 1 } });
    for (const s of ["", "none", "{", "{a}", '{"a":1']) expect(firstJson(s)).toBeNull();
  });
});

describe("calendar links", () => {
  const code = "a".repeat(32), file = "BEGIN:VCALENDAR\r\nX:1\r\nEND:VCALENDAR\r\n";
  function feeds() {
    const all = new Map<string, any>(), counts = new Map<string, unknown>();
    const store = (m: Map<string, unknown>) => ({ storage: { get: async (k: string) => structuredClone(m.get(k)), put: async (k: string, v: unknown) => void m.set(k, structuredClone(v)), deleteAll: async () => m.clear() } });
    const c = new Counter(store(counts));
    const env = { ORIGIN, PROJECT_ID: "p", COUNTER: { idFromName: (n: string) => n, get: () => ({ fetch: (u: string, i: RequestInit) => c.fetch(new Request(u, i)) }) },
      FEEDS: { idFromName: (n: string) => n, get: (n: string) => (all.has(n) || all.set(n, new Feed(store(new Map()))), { fetch: (u: string, i?: RequestInit) => all.get(n).fetch(new Request(u, i)) }) } };
    return (method: string, o: { who?: string; body?: string; origin?: string; url?: string } = {}) =>
      handle(new Request(o.url ?? `https://w.test/cal/${code}.ics`, { method, headers: method === "GET" ? {} : { Origin: o.origin ?? ORIGIN, Authorization: `Bearer ${o.who ?? "u1"}` }, body: o.body }), env,
        async (t: string) => { if (!t || t === "Bearer") throw Object.assign(new Error(), { status: 401 }); return t; }) as Promise<Response>;
  }
  it("are off until made, open without a login, and close again", async () => {
    const send = feeds();
    expect((await send("GET")).status).toBe(404);
    expect((await send("PUT", { body: file })).status).toBe(200);
    const r = await send("GET");
    expect([r.status, r.headers.get("content-type"), await r.text()]).toEqual([200, "text/calendar; charset=utf-8", file]);
    expect((await send("DELETE")).status).toBe(200);
    expect((await send("GET")).status).toBe(404);
  });
  it("change only for the account that made them, from the site", async () => {
    const send = feeds();
    await send("PUT", { body: file });
    expect((await send("PUT", { body: file, who: "u2" })).status).toBe(403);
    expect((await send("DELETE", { who: "u2" })).status).toBe(403);
    expect((await send("DELETE", { origin: "https://evil.test" })).status).toBe(403);
    expect((await send("PUT", { body: file, who: "" })).status).toBe(401);
    expect((await send("GET")).status).toBe(200);
  });
  it("take only calendars, up to a limit", async () => {
    const send = feeds();
    expect((await send("PUT", { body: "<script>" })).status).toBe(400);
    expect((await send("PUT", { body: `BEGIN:VCALENDAR\r\n${"x".repeat(300_001)}\r\nEND:VCALENDAR\r\n` })).status).toBe(413);
    for (let i = 0; i < CAL_PER_PERSON; i++) await send("PUT", { body: file });
    expect((await send("PUT", { body: file })).status).toBe(429);
    expect((await send("PUT", { body: file, who: "u2", url: `https://w.test/cal/${"b".repeat(32)}.ics` })).status).toBe(200);
  });
  it("move plain http over to https", async () => {
    const r = await feeds()("GET", { url: `http://w.test/cal/${code}.ics` });
    expect([r.status, r.headers.get("location")]).toEqual([301, `https://w.test/cal/${code}.ics`]);
  });
});
