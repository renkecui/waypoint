import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import config from "../worker/wrangler.json";
// @ts-expect-error plain JavaScript, deployed on its own
import { CAL_PER_PERSON, Counter, Feed, firstJson, handle, network, PAUSE, PER_DAY, PER_PERSON, verify } from "../worker/index.js";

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
  it("accepts a real token, and says whether the email is confirmed", async () => {
    expect(await check(sign(good))).toEqual({ uid: "u1", verified: false });
    expect(await check(sign({ ...good, email_verified: true }))).toEqual({ uid: "u1", verified: true });
    expect(await check(sign({ ...good, email_verified: "true" }))).toEqual({ uid: "u1", verified: false });
  });
  it("refuses everything else", async () => {
    const bad = [sign(good, undefined, other), sign({ ...good, exp: now - 1 }), sign({ ...good, aud: "x" }), sign({ ...good, iss: "https://evil.test/p" }), sign({ ...good, sub: "" }),
      sign(good, { alg: "none", kid: "k" }), sign(good, { alg: "RS256", kid: "z" }), sign(good).then((t) => t.split(".").slice(0, 2).join(".") + "."), "", "a.b.c",
      sign(good).then((t) => { const [h, , s] = t.split("."); return `${h}.${b64(JSON.stringify({ ...good, sub: "u2" }))}.${s}`; })];
    for (const t of bad) await expect(check(t)).rejects.toThrow("LOG_IN");
  });
});

const ORIGIN = "https://site.test";
// The limits Cloudflare will really apply.
const limits = Object.fromEntries(config.ratelimits.map((x) => [x.name, x.simple.limit])) as Record<"READS" | "MISSES" | "WRITES", number>;
/** Stands in for Cloudflare's rate limiter: a fresh count every minute. */
const limiter = (limit: number) => {
  let minute = 0, used = new Map<string, number>();
  return { limit: async ({ key }: { key: string }) => {
    const m = Math.floor(Date.now() / 60_000), n = m === minute ? used.get(key) ?? 0 : 0;
    if (m !== minute) minute = m, used = new Map();
    if (n < limit) used.set(key, n + 1);
    return { success: n < limit };
  } };
};
const limiters = () => ({ READS: limiter(limits.READS), MISSES: limiter(limits.MISSES), WRITES: limiter(limits.WRITES) });
/** The Worker remembers who went over, so each test uses its own people and moves the clock on. */
const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);
afterEach(() => void vi.useRealTimers());
/** A body sent in pieces, so there is no Content-Length. Counts how many were read. */
const pieces = (one: string, times: number) => {
  const p = { sent: 0, body: new ReadableStream({ pull(c) { p.sent++ < times ? c.enqueue(new TextEncoder().encode(one)) : c.close(); } }, { highWaterMark: 0 }) };
  return p;
};
function setup(run: (m: string, b: any) => Promise<object> = async () => ({ response: '{"changes":[],"message":"hi"}' }), vars: object = {}) {
  const kept = new Map<string, unknown>();
  const c = new Counter({ storage: { get: async (k: string) => structuredClone(kept.get(k)), put: async (k: string, v: unknown) => void kept.set(k, structuredClone(v)) } });
  const seen: any[] = [];
  let counted = 0;
  const env = { ORIGIN, PROJECT_ID: "p", ...limiters(), ...vars, COUNTER: { idFromName: (n: string) => n, get: () => ({ fetch: (u: string, i: RequestInit) => (counted++, c.fetch(new Request(u, i))) }) }, AI: { run: (m: string, b: any) => (seen.push(b), run(m, b)) } };
  const send = async (body: unknown, who = "u1", o: { origin?: string; method?: string } = {}) => {
    const method = o.method ?? "POST";
    const r = await handle(new Request("https://w.test", { method, headers: { Origin: o.origin ?? ORIGIN, Authorization: `Bearer ${who}` }, body: method !== "POST" ? undefined : body instanceof ReadableStream ? body : JSON.stringify(body), duplex: "half" } as RequestInit), env,
      async (t: string) => { if (!t) throw Object.assign(new Error(), { status: 401 }); return { uid: t, verified: t.startsWith("sure") }; });
    return { status: r.status, body: r.status === 204 ? null : await r.json(), headers: r.headers };
  };
  return { send, seen, counted: () => counted };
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
  it("turns away a rush from one person before counting it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { send, counted } = setup();
    for (let i = 0; i < limits.WRITES; i++) await send(ok, "rush");
    const before = counted();
    expect(await send(ok, "rush")).toMatchObject({ status: 429, body: { code: "SLOW_DOWN" } });
    later(61); // a new minute isn't enough
    expect((await send(ok, "rush")).body.code).toBe("SLOW_DOWN");
    expect(counted()).toBe(before);
    expect((await send(ok, "calm")).status).toBe(200);
    later(PAUSE);
    expect((await send(ok, "rush")).body.code).toBe("YOUR_LIMIT");
  });
  it("can ask for a confirmed email, without using the allowance", async () => {
    const { send, seen, counted } = setup(undefined, { VERIFIED_ONLY: "yes" });
    expect(await send(ok, "new")).toMatchObject({ status: 403, body: { code: "VERIFY_EMAIL" } });
    expect([seen.length, counted()]).toEqual([0, 0]);
    expect((await send(ok, "sure1")).status).toBe(200);
    expect((await setup(undefined, { VERIFIED_ONLY: "no" }).send(ok, "new")).status).toBe(200);
  });
  it("stops reading a body that is too big, even without a Content-Length", async () => {
    const { send, counted } = setup(), big = pieces("x".repeat(10_000), 1000);
    expect(await send(big.body, "big")).toMatchObject({ status: 413, body: { code: "TOO_BIG" } });
    expect(big.sent).toBeLessThan(20);
    expect(counted()).toBe(0);
    expect((await send(pieces(JSON.stringify(ok), 1).body, "big")).status).toBe(200);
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
    let reached = 0;
    const env = { ORIGIN, PROJECT_ID: "p", ...limiters(), COUNTER: { idFromName: (n: string) => n, get: () => ({ fetch: (u: string, i: RequestInit) => c.fetch(new Request(u, i)) }) },
      FEEDS: { idFromName: (n: string) => n, get: (n: string) => (reached++, all.has(n) || all.set(n, new Feed(store(new Map()))), { fetch: (u: string, i?: RequestInit) => all.get(n).fetch(new Request(u, i)) }) } };
    const send = (method: string, o: { who?: string; body?: string | ReadableStream; origin?: string; url?: string; code?: string; ip?: string } = {}) =>
      handle(new Request(o.url ?? `https://w.test/cal/${o.code ?? code}.ics`, { method, duplex: "half", headers: method === "GET" ? { "CF-Connecting-IP": o.ip ?? "192.0.2.1" } : { Origin: o.origin ?? ORIGIN, Authorization: `Bearer ${o.who ?? "u1"}` }, body: o.body } as RequestInit), env,
        async (t: string) => { if (!t || t === "Bearer") throw Object.assign(new Error(), { status: 401 }); return { uid: t, verified: false }; }) as Promise<Response>;
    return Object.assign(send, { reached: () => reached });
  }
  /** A different valid code for each number. */
  const nth = (n: number) => `${"c".repeat(28)}${[...String(n).padStart(4, "0")].map((d) => "abcdefghij"[Number(d)]).join("")}`.replace(/[il]/g, "z");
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
    const big = pieces("x".repeat(100_000), 1000);
    expect((await send("PUT", { body: big.body, who: "u3" })).status).toBe(413);
    expect(big.sent).toBeLessThan(15);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2027, 0, 5, 9) });
    for (let i = 0; i < CAL_PER_PERSON; i++) {
      if (i % 50 === 0) later(61);
      expect((await send("PUT", { body: file })).status).toBe(200);
    }
    later(61);
    expect((await send("PUT", { body: file })).status).toBe(429);
    expect((await send("PUT", { body: file, who: "u2", url: `https://w.test/cal/${"b".repeat(32)}.ics` })).status).toBe(200);
  });
  it("stop someone guessing, without stopping calendar apps", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const send = feeds();
    await send("PUT", { body: file });
    for (let i = 0; i <= limits.MISSES; i++) expect((await send("GET", { code: nth(i), ip: "198.51.100.1" })).status).toBe(404);
    const before = send.reached(), r = await send("GET", { code: nth(999), ip: "198.51.100.1" });
    expect([r.status, r.headers.get("retry-after")]).toEqual([429, String(PAUSE)]);
    later(61);
    expect((await send("GET", { code: nth(998), ip: "198.51.100.1" })).status).toBe(429);
    expect(send.reached()).toBe(before); // no Durable Object was asked
    // Many working links and a few that were turned off, all read from one shared address.
    for (let i = 0; i < 80; i++) expect((await send("GET", { ip: "198.51.100.2", code: i % 8 ? code : nth(i) })).status).toBe(i % 8 ? 200 : 404);
    later(PAUSE);
    expect((await send("GET", { ip: "198.51.100.1" })).status).toBe(200);
  });
  it("limit how often one address reads a link that works", async () => {
    const send = feeds();
    await send("PUT", { body: file });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2027, 0, 6, 9) });
    for (let i = 0; i < limits.READS; i++) expect((await send("GET", { ip: "198.51.100.3" })).status).toBe(200);
    expect((await send("GET", { ip: "198.51.100.3" })).status).toBe(429);
    expect((await send("GET", { ip: "198.51.100.4" })).status).toBe(200);
  });
  it("can always be taken down by their owner", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2027, 0, 7, 9) });
    const send = feeds(), many = limits.WRITES * 3;
    for (let i = 0; i < many; i++) {
      if (i % 50 === 0) later(61);
      await send("PUT", { body: file, who: "owner", code: nth(i) });
    }
    later(61);
    for (let i = 0; i <= limits.WRITES; i++) await send("PUT", { body: "x", who: "owner" });
    expect((await send("PUT", { body: file, who: "owner" })).status).toBe(429); // even now
    for (let i = 0; i < many; i++) expect((await send("DELETE", { who: "owner", code: nth(i) })).status).toBe(200);
    expect((await send("DELETE", { who: "owner", code: nth(0) })).status).toBe(200); // already gone
  });
  it("limit takedowns of links that aren't there or aren't yours", async () => {
    const send = feeds();
    await send("PUT", { body: file });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2027, 0, 8, 9) });
    for (let i = 0; i <= limits.MISSES; i++) expect((await send("DELETE", { who: "pest", code: i % 2 ? code : nth(i) })).status).toBe(i % 2 ? 403 : 200);
    const before = send.reached(), r = await send("DELETE", { who: "pest", code: nth(999) });
    expect([r.status, (await r.json()).code]).toEqual([429, "SLOW_DOWN"]);
    expect(send.reached()).toBe(before);
    expect((await send("DELETE")).status).toBe(200);
  });
  it("count one IPv6 customer as one address", () => {
    expect(network("2001:db8:1:2:3:4:5:6")).toBe(network("2001:db8:1:2::9"));
    expect(network("2001:db8::1")).toBe("2001:db8:0:0");
    expect(network("2001:db8:1:3::1")).not.toBe(network("2001:db8:1:2::1"));
    expect(network("192.0.2.7")).toBe("192.0.2.7");
  });
  it("move plain http over to https", async () => {
    const r = await feeds()("GET", { url: `http://w.test/cal/${code}.ics` });
    expect([r.status, r.headers.get("location")]).toEqual([301, `https://w.test/cal/${code}.ics`]);
  });
});
