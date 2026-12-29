import { beforeEach, describe, expect, it, vi } from "vitest";
import type { store as Store } from "../src/store";

/* Firebase and the Worker, as far as calendar links need them. */
const at = { offline: false, linksDown: false, tooOld: false, lostReply: false, sharesDown: false };
const logins = new Set<string>();
const docs = new Map<string, { json: string; version: string }>();
const links = new Map<string, { uid: string; file: string }>();
let log: string[] = [];
let writes: string[] = []; // what the last save changed
let hold: Promise<void> | null = null; // keeps calendar uploads waiting
let versions = 0;

const memory = new Map<string, string>();
const kept = () => [...memory].map(([k, v]) => `${k}=${v}`).join("\n");

async function server(url: string, init: RequestInit = {}): Promise<Response> {
  if (at.offline) throw new TypeError("offline");
  const reply = (status: number, body: unknown) => Response.json(body, { status });
  const body = String(init.body ?? ""), who = String((init.headers as Record<string, string>)?.Authorization ?? "").replace("Bearer id-", "");
  if (url.includes("accounts:signIn")) {
    const uid = JSON.parse(body).email.split("@")[0];
    logins.add(uid);
    return reply(200, { idToken: `id-${uid}`, refreshToken: `re-${uid}`, localId: uid, email: `${uid}@example.com`, expiresIn: "3600" });
  }
  if (url.includes("accounts:delete")) {
    const uid = JSON.parse(body).idToken.slice(3);
    log.push("delete login");
    if (at.tooOld) return reply(400, { error: { message: "CREDENTIAL_TOO_OLD_LOGIN_AGAIN" } });
    logins.delete(uid);
    if (at.lostReply) throw new TypeError("lost");
    return reply(200, {});
  }
  if (url.includes("securetoken")) {
    const uid = new URLSearchParams(body).get("refresh_token")!.slice(3);
    if (!logins.has(uid)) return reply(400, { error: { message: "USER_NOT_FOUND" } });
    return reply(200, { id_token: `id-${uid}`, refresh_token: `re-${uid}`, expires_in: "3600" });
  }
  if (url.includes("/members?")) return at.sharesDown ? reply(503, { error: { status: "UNAVAILABLE" } }) : reply(200, { documents: [{ name: "x/shares/abcdefghjk/members/bob" }] });
  if (url.endsWith("documents:commit")) {
    log.push("save");
    writes = JSON.parse(body).writes.map((w: any) => `${w.delete ? "delete" : "write"} ${(w.delete ?? w.update.name).split("/documents/")[1]}`);
    for (const w of JSON.parse(body).writes) {
      if (w.delete) docs.delete(w.delete.split("/").pop());
      else if (w.update.name.includes("/users/")) docs.set(who, { json: w.update.fields.json.stringValue, version: `v${++versions}` });
    }
    return reply(200, { writeResults: [{ updateTime: docs.get(who)?.version }] });
  }
  if (url.includes("/documents/users/")) {
    const doc = docs.get(who);
    return doc ? reply(200, { fields: { json: { stringValue: doc.json } }, updateTime: doc.version }) : reply(404, { error: { status: "NOT_FOUND" } });
  }
  const code = /\/cal\/(\w+)\.ics$/.exec(url)?.[1];
  if (!code) throw new Error(`unexpected request: ${url}`);
  if (init.method === "PUT") await hold;
  if (at.linksDown) return reply(503, { code: "ERROR" });
  log.push(`${init.method} link`);
  const now = links.get(code);
  if (now && now.uid !== who) return reply(403, { code: "NOT_YOURS" });
  init.method === "PUT" ? links.set(code, { uid: who, file: body }) : links.delete(code);
  return reply(200, {});
}

let store: typeof Store;
/** A fresh page in the same browser. */
async function open() {
  vi.resetModules();
  store = (await import("../src/store")).store;
  store.load();
  await quiet();
}
const quiet = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r)); };
const logIn = async (name: string) => { await store.logIn(`${name}@example.com`, "made-up-password", false); await quiet(); };
const code = () => Object.values(store.data.feeds ?? {})[0]!;
/** Logs in with a trip whose calendar link is on. */
async function withLink(name = "ada") {
  await logIn(name);
  await store.update((d) => void d.trips.push({ id: `t-${name}`, title: "Lisbon", startDate: "2027-03-01", endDate: "2027-03-05", cities: [], travelers: [], flights: [], hotels: [], places: [], todos: [] } as never));
  await quiet();
  await store.startFeed(`t-${name}`, store.data, store.data.trips[0]!);
  await quiet();
  expect(links.size).toBeGreaterThan(0);
  log = [];
  return code();
}

beforeEach(async () => {
  Object.assign(at, { offline: false, linksDown: false, tooOld: false, lostReply: false, sharesDown: false });
  for (const x of [logins, docs, links, memory]) x.clear();
  log = [];
  hold = null;
  vi.stubGlobal("localStorage", { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) });
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("fetch", server);
  await open();
});

describe("logging out", () => {
  it("remembers a link that couldn't be taken down, and takes it down at the next login", async () => {
    const c = await withLink();
    at.linksDown = true;
    expect(await store.stopFeed("t-ada")).toBe(false);
    store.logOut();
    at.linksDown = false;
    await open();
    await logIn("ada");
    expect(links.has(c)).toBe(false);
    expect(kept()).not.toContain(c);
  });
  it("keeps only the codes it still needs", async () => {
    const c = await withLink();
    store.logOut();
    expect(memory.size).toBe(0); // a link that's still wanted isn't remembered here
    expect(links.has(c)).toBe(true);
    await logIn("ada");
    at.linksDown = true;
    await store.stopFeed("t-ada");
    store.logOut();
    expect([...memory]).toEqual([["waypoint:drops", JSON.stringify({ ada: [c] })]]);
  });
  it("tries pending links first and says how many are left", async () => {
    await withLink();
    expect(await store.finishDrops()).toBe(0);
    expect(links.size).toBe(1);
    at.linksDown = true;
    await store.stopFeed("t-ada");
    expect(await store.finishDrops()).toBe(1);
    at.linksDown = false;
    expect(await store.finishDrops()).toBe(0);
    expect([links.size, kept().includes("drops")]).toEqual([0, false]);
  });
  it("doesn't wait forever", async () => {
    await withLink();
    at.linksDown = true;
    await store.stopFeed("t-ada");
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    expect(await store.finishDrops(20)).toBe(1);
  });
  it("keeps a link off when the change was lost before it was saved", async () => {
    const c = await withLink();
    at.offline = true;
    await store.stopFeed("t-ada");
    store.logOut();
    at.offline = false;
    await logIn("ada");
    expect([links.has(c), store.data.feeds, docs.get("ada")!.json.includes(c)]).toEqual([false, undefined, false]);
  });
});

describe("another account in the same browser", () => {
  it("leaves the first one's pending link for its owner", async () => {
    const c = await withLink();
    at.linksDown = true;
    await store.stopFeed("t-ada");
    store.end(); // the login expired
    at.linksDown = false;
    await logIn("bob");
    expect(links.has(c)).toBe(true);
    store.end();
    await logIn("ada");
    expect(links.has(c)).toBe(false);
  });
  it("handles entries from older versions, which don't say whose they are", async () => {
    const c = await withLink();
    const doc = docs.get("ada")!;
    docs.set("ada", { ...doc, json: JSON.stringify({ ...JSON.parse(doc.json), feeds: undefined }) });
    store.logOut();
    memory.set("waypoint:feeds", JSON.stringify({ sent: { [c]: "x" }, drop: [c, "not a code", 5] }));
    await logIn("bob");
    expect(links.has(c)).toBe(true);
    expect(await store.finishDrops()).toBe(0); // not Bob's, so nothing to tell Bob
    store.logOut();
    await logIn("ada");
    expect([links.has(c), kept().includes(c)]).toEqual([false, false]);
  });
});

describe("making and turning off a link", () => {
  it("works, and takes the link down with its trip", async () => {
    await withLink();
    expect(kept()).not.toContain("drops");
    expect(await store.stopFeed("t-ada")).toBe(true);
    expect(links.size).toBe(0);
    await store.startFeed("t-ada", store.data, store.data.trips[0]!);
    expect(links.size).toBe(1);
    await store.update((d) => void (d.trips = []));
    await quiet();
    expect([links.size, store.data.feeds]).toEqual([0, undefined]);
  });
  it("survives a sync while the link is being made", async () => {
    await withLink();
    await store.stopFeed("t-ada");
    let go = () => {};
    hold = new Promise((r) => (go = r));
    const made = store.startFeed("t-ada", store.data, store.data.trips[0]!);
    const sync = store.sync();
    await quiet();
    go();
    await Promise.all([made, sync]);
    await quiet();
    expect(links.has(code())).toBe(true);
    expect(kept()).not.toContain("drops");
  });
  it("survives a sync in another tab while the link is being made", async () => {
    await withLink();
    await store.stopFeed("t-ada");
    const first = store;
    let go = () => {};
    hold = new Promise((r) => (go = r));
    const made = first.startFeed("t-ada", first.data, first.data.trips[0]!);
    await quiet();
    log = [];
    await open(); // a second tab, which syncs as it opens
    expect(log).not.toContain("DELETE link");
    go();
    await made;
    await quiet();
    expect(links.has(Object.values(first.data.feeds!)[0]!)).toBe(true);
    expect([kept().includes("drops"), kept().includes("starting")]).toEqual([false, false]);
  });
  it("still takes down a link whose page closed while making it, a minute later", async () => {
    await withLink();
    await store.stopFeed("t-ada");
    hold = new Promise(() => {});
    void store.startFeed("t-ada", store.data, store.data.trips[0]!);
    await quiet();
    const c = JSON.parse(memory.get("waypoint:drops")!).ada[0];
    links.set(c, { uid: "ada", file: "x" }); // it arrived, but the page never heard
    await open();
    expect(links.has(c)).toBe(true);
    expect(await store.finishDrops()).toBe(1); // logging out says it may still work
    const now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now + 61_000);
    await store.sync();
    await quiet();
    vi.restoreAllMocks();
    expect([links.has(c), kept().includes(c)]).toEqual([false, false]);
  });
  it("takes a link down if the person logged out while it was being made", async () => {
    await withLink();
    await store.stopFeed("t-ada");
    let go = () => {};
    hold = new Promise((r) => (go = r));
    const made = store.startFeed("t-ada", store.data, store.data.trips[0]!);
    await quiet();
    store.logOut();
    go();
    await made;
    expect(links.size).toBe(1);
    await logIn("ada");
    expect(links.size).toBe(0);
  });
  it("isn't undone by an update that was already on its way", async () => {
    await withLink();
    let go = () => {};
    hold = new Promise((r) => (go = r));
    await store.update((d) => void (d.trips[0]!.title = "Porto"));
    await quiet();
    const off = store.stopFeed("t-ada");
    await quiet();
    go();
    expect(await off).toBe(true);
    await quiet();
    expect(links.size).toBe(0);
  });
});

describe("deleting the account", () => {
  it("takes links down before the login goes", async () => {
    await withLink();
    await store.deleteAccount();
    expect(log).toEqual(["DELETE link", "delete login", "save"]);
    expect([links.size, docs.size, logins.size, memory.size, store.user]).toEqual([0, 0, 0, 0, null]);
  });
  it("stops when a link can't be taken down", async () => {
    await withLink();
    at.linksDown = true;
    await expect(store.deleteAccount()).rejects.toMatchObject({ code: "LINKS_UP" });
    expect([logins.has("ada"), docs.has("ada")]).toEqual([true, true]);
  });
  it("includes links that were still waiting to be taken down", async () => {
    await withLink();
    at.linksDown = true;
    await store.stopFeed("t-ada");
    await quiet();
    await expect(store.deleteAccount()).rejects.toMatchObject({ code: "LINKS_UP" });
    at.linksDown = false;
    await store.deleteAccount();
    expect([links.size, logins.size, memory.size]).toEqual([0, 0, 0]);
  });
  it("also ends shared trips, after the calendar links, and keeps their codes used", async () => {
    const c = await withLink();
    await store.update((d) => void (d.trips[0]!.shareId = "abcdefghjk"));
    await quiet();
    log = [];
    at.sharesDown = true;
    await expect(store.deleteAccount()).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await quiet();
    expect([logins.has("ada"), docs.has("ada"), links.has(c)]).toEqual([true, true, true]);
    at.sharesDown = false;
    log = [];
    await store.deleteAccount();
    expect(log).toEqual(["DELETE link", "delete login", "save"]);
    expect(writes.sort()).toEqual(["delete invites/abcdefghjk", "delete shares/abcdefghjk", "delete shares/abcdefghjk/members/bob", "delete users/ada", "write codes/abcdefghjk"]);
  });
  it("includes links another device made", async () => {
    await withLink();
    const doc = docs.get("ada")!, d = JSON.parse(doc.json), other = "b".repeat(32);
    links.set(other, { uid: "ada", file: "x" });
    docs.set("ada", { json: JSON.stringify({ ...d, feeds: { ...d.feeds, other } }), version: "newer" });
    await store.deleteAccount();
    expect(links.size).toBe(0);
  });
  it("leaves everything as it was when Firebase wants a newer login", async () => {
    const c = await withLink();
    at.tooOld = true;
    await expect(store.deleteAccount()).rejects.toMatchObject({ code: "CREDENTIAL_TOO_OLD_LOGIN_AGAIN" });
    await quiet();
    expect([links.has(c), code(), docs.has("ada"), store.user?.uid]).toEqual([true, c, true, "ada"]);
    // Logging in again and retrying works.
    at.tooOld = false;
    store.logOut();
    await logIn("ada");
    await store.deleteAccount();
    expect([links.size, logins.size, memory.size]).toEqual([0, 0, 0]);
  });
  it("turns no link on again if the login is gone but the answer got lost", async () => {
    await withLink();
    at.lostReply = true;
    await expect(store.deleteAccount()).rejects.toMatchObject({ code: "NETWORK" });
    await quiet();
    expect([links.size, store.user]).toEqual([0, null]);
  });
  it("changes nothing when offline", async () => {
    const c = await withLink();
    at.offline = true;
    await expect(store.deleteAccount()).rejects.toMatchObject({ code: "NETWORK" });
    at.offline = false;
    await quiet();
    expect([links.has(c), logins.has("ada"), docs.has("ada")]).toEqual([true, true, true]);
  });
  it("waits for a calendar that was already on its way", async () => {
    await withLink();
    let go = () => {};
    hold = new Promise((r) => (go = r));
    await store.update((d) => void (d.trips[0]!.title = "Porto"));
    await quiet();
    const gone = store.deleteAccount();
    await quiet();
    expect(logins.size).toBe(1);
    go();
    await gone;
    await quiet();
    expect([links.size, logins.size, docs.size]).toEqual([0, 0, 0]);
  });
});

describe("saving", () => {
  const title = () => JSON.parse(docs.get("ada")!.json).trips[0].title;
  it("changes a trip here at once, and says when the account has it", async () => {
    await withLink();
    expect(store.editTrip("t-ada", (t) => void (t.title = "Porto"))).toBe(true);
    expect([store.data.trips[0]!.title, title()]).toEqual(["Porto", "Lisbon"]);
    expect(await store.save()).toBe(true);
    expect(title()).toBe("Porto");
    expect(await store.save()).toBe(true); // nothing left to send
  });
  it("says so when the account couldn't be reached, and sends it later", async () => {
    await withLink();
    at.offline = true;
    store.editTrip("t-ada", (t) => void (t.title = "Porto"));
    expect([await store.save(), store.status, title()]).toEqual([false, "offline", "Lisbon"]);
    at.offline = false;
    expect([await store.save(), title()]).toEqual([true, "Porto"]);
  });
  it("leaves everything alone when the trip is gone", async () => {
    await withLink();
    let ran = false;
    expect(store.editTrip("gone", () => void (ran = true))).toBe(false);
    expect([ran, store.unsaved]).toEqual([false, false]);
  });
  it("isn't saved when the login ends first", async () => {
    await withLink();
    store.editTrip("t-ada", (t) => void (t.title = "Porto"));
    const saved = store.save();
    store.end();
    expect(await saved).toBe(false);
    expect(await store.save()).toBe(false);
  });
  it("loads the trips when trying again after a failure", async () => {
    await withLink();
    store.logOut();
    logins.add("ada");
    memory.set("waypoint:session", JSON.stringify({ uid: "ada", email: "ada@example.com", refresh: "re-ada" }));
    at.offline = true;
    await open();
    expect([store.ready, store.status]).toEqual([false, "offline"]);
    at.offline = false;
    await store.retry();
    expect([store.ready, store.status, store.data.trips.length]).toEqual([true, "synced", 1]);
  });
});
