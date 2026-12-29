import { beforeEach, expect, test, vi } from "vitest";
import type { Member } from "../src/model";
import { accountPage, mailError } from "../src/views/account";
import { memberList, requestList } from "../src/views/trips";
import { appData } from "../src/validate";

/* A stand-in for Firebase: login, token refresh, the verification email and one trip's member document. */
const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const NAME = "projects/waypoint-e2ab7/databases/(default)/documents/shares/abc234/members/u1";
let chat: boolean[]; // for each chat request, whether its login token had a verified email
let fb: { verified: boolean; provider: string; mailError: string; mails: any[]; refreshes: number; commits: any[]; member: any; beforeCommit?: () => void };

const jwt = () => `h.${b64({ email: "ada@example.com", email_verified: fb.verified, firebase: { sign_in_provider: fb.provider } })}.s`;
const ok = (body: unknown) => new Response(JSON.stringify(body));
const fail = (status: number, error: object) => new Response(JSON.stringify({ error }), { status });
const doc = (status: string, verified: boolean, updateTime: string) =>
  ({ name: NAME, updateTime, fields: { email: { stringValue: "ada@example.com" }, verified: { booleanValue: verified }, traveler: { stringValue: "p1" }, status: { stringValue: status } } });

async function firebase(url: string, init: RequestInit = {}) {
  const body = () => JSON.parse(String(init.body));
  if (/accounts:(signUp|signInWithPassword)/.test(url)) return ok({ localId: "u1", email: "ada@example.com", refreshToken: "r", idToken: jwt(), expiresIn: "3600" });
  if (url.includes("securetoken")) return fb.refreshes++, ok({ id_token: jwt(), refresh_token: "r", expires_in: "3600" });
  if (url.includes("accounts:sendOobCode")) {
    if (fb.mailError) return fail(400, { message: fb.mailError });
    return fb.mails.push(body()), ok({});
  }
  if (url.endsWith(":commit")) {
    fb.beforeCommit?.();
    const w = body().writes[0];
    if (w.currentDocument?.updateTime && w.currentDocument.updateTime !== fb.member?.updateTime) return fail(400, { status: "FAILED_PRECONDITION" });
    fb.commits.push(w);
    if (w.update.name === NAME) fb.member = { name: NAME, updateTime: "later", fields: w.update.fields };
    return ok({ writeResults: [{ updateTime: "later" }] });
  }
  if (url.includes("waypoint-ai")) {
    const sure = JSON.parse(atob(new Headers(init.headers).get("Authorization")!.split(".")[1]!)).email_verified;
    chat.push(sure);
    return sure ? ok({ changes: [], message: "hi", left: 19 }) : new Response('{"code":"VERIFY_EMAIL"}', { status: 403 });
  }
  if (url.includes("/invites/")) return ok({ fields: { json: { stringValue: JSON.stringify({ version: 1, travelers: [{ id: "p1", name: "Ada" }], trips: [{ id: "trip", title: "Trip" }] }) } } });
  if (url.includes("/members/") && fb.member) return ok(fb.member);
  return fail(404, { status: "NOT_FOUND" });
}

async function signUp() {
  vi.resetModules();
  const { store } = await import("../src/store");
  await store.logIn("ada@example.com", "long enough", true);
  return store;
}

beforeEach(() => {
  chat = [];
  fb = { verified: false, provider: "password", mailError: "", mails: [], refreshes: 0, commits: [], member: null };
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("fetch", firebase);
});

test("sends the verification email with the login token", async () => {
  const store = await signUp();
  await store.sendVerification();
  expect(fb.mails).toEqual([{ requestType: "VERIFY_EMAIL", idToken: jwt() }]);
});
test("a refused email passes on Firebase's reason and leaves the login working", async () => {
  fb.mailError = "TOO_MANY_ATTEMPTS_TRY_LATER : slow down";
  const store = await signUp();
  await expect(store.sendVerification()).rejects.toMatchObject({ code: "TOO_MANY_ATTEMPTS_TRY_LATER" });
  expect(store.user?.uid).toBe("u1");
  expect(store.ready).toBe(true);
});
test("notices an opened link although the saved token is still valid", async () => {
  const store = await signUp();
  await store.checkEmail();
  expect(store.email).toBe("unverified");
  fb.verified = true;
  await store.checkEmail();
  expect(store.email).toBe("verified");
  const n = fb.refreshes;
  await store.checkEmail();
  await store.sendVerification();
  expect(fb.refreshes).toBe(n); // nothing left to find out
  expect(fb.mails).toEqual([]);
});
test("Google logins count as verified without another request", async () => {
  Object.assign(fb, { verified: true, provider: "google.com" });
  const store = await signUp();
  await store.checkEmail();
  expect([store.email, fb.refreshes]).toEqual(["google", 0]);
});
test("the chat asks again by itself once the email turns out to be verified", async () => {
  const store = await signUp();
  await expect(store.ask({})).rejects.toMatchObject({ code: "VERIFY_EMAIL" });
  expect(chat).toEqual([false]); // no point in asking twice
  fb.verified = true; // the link was opened on another device
  expect(await store.ask({})).toMatchObject({ message: "hi" });
  expect([chat, store.email]).toEqual([[false, false, true], "verified"]);
  await store.ask({});
  expect(chat).toHaveLength(4);
});
test("a token that arrives after logging out isn't kept for the next login", async () => {
  const store = await signUp();
  let release: (() => void) | undefined;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.includes("securetoken")) await new Promise<void>((r) => (release = r));
    return firebase(url, init);
  });
  const check = store.checkEmail();
  await vi.waitFor(() => expect(release).toBeDefined());
  store.end();
  release!();
  await check;
  expect(store.email).toBeNull();
  const cloud = await import("../src/cloud");
  const asked = vi.fn(firebase);
  vi.stubGlobal("fetch", asked);
  await cloud.readInvite({ uid: "u2", email: "", refresh: "other" }, "abc234");
  expect(asked.mock.calls[0]![0]).toContain("securetoken");
});

test("a waiting request is sent again once the email is verified, as the same traveler", async () => {
  const store = await signUp();
  fb.member = doc("pending", false, "v1");
  await store.checkEmail();
  await store.membership("abc234");
  expect(fb.commits).toEqual([]);
  fb.verified = true;
  await store.checkEmail();
  await store.membership("abc234");
  expect(fb.commits).toHaveLength(1);
  expect(fb.commits[0]).toMatchObject({ currentDocument: { updateTime: "v1" }, update: { fields: { verified: { booleanValue: true }, traveler: { stringValue: "p1" }, status: { stringValue: "pending" } } } });
  await store.membership("abc234");
  expect(fb.commits).toHaveLength(1);
});
test("someone already accepted is never sent back to waiting", async () => {
  fb.verified = true;
  const store = await signUp();
  await store.checkEmail();
  fb.member = doc("confirmed", false, "v1");
  await store.membership("abc234");
  expect(fb.commits).toEqual([]);
  // The owner accepts between the read and the write.
  fb.member = doc("pending", false, "v1");
  fb.beforeCommit = () => (fb.member = doc("confirmed", false, "v2"));
  await store.membership("abc234");
  expect(fb.commits).toEqual([]);
  expect(fb.member.fields.status.stringValue).toBe("confirmed");
});

const page = (...x: [Parameters<typeof accountPage>[3]?, Parameters<typeof accountPage>[4]?]) => accountPage("ada@example.com", "Saved", { travelers: 0, trips: 0 }, ...x);
test("the Account page offers the email only while it's needed", () => {
  expect(page("unverified")).toContain('data-action="verify-email">Send email');
  expect(page("unverified", { sent: true, message: "<b>", wait: true })).toMatch(/&lt;b&gt;.*disabled>Send again/s);
  expect(page("verified")).toContain("Email verified");
  expect(page("verified")).not.toContain("verify-email");
  for (const s of ["google", null] as const) expect(page(s)).not.toMatch(/verif/i);
  expect(mailError("TOO_MANY_ATTEMPTS_TRY_LATER")).toMatch(/few minutes/);
});
test("the owner is warned before accepting an unverified email, and can still accept", () => {
  const d = appData({ travelers: [{ id: "p1", name: "Ada" }], trips: [{ id: "t1", title: "Trip", created: "2027-01-01", travelers: [{ travelerId: "p1" }], shareId: "abc234" }] });
  const m: Member = { uid: "u1", email: "ada@example.com", verified: false, traveler: "p1", confirmed: false, at: "", version: "" };
  const both = (x: Member) => [memberList(d, "abc234", [x]), requestList(d, [{ trip: d.trips[0]!, m: x }])];
  for (const html of both(m)) expect(html).toMatch(/Email not verified.*Check with them.*data-action="member-ok"/s);
  for (const html of both({ ...m, verified: true })) expect(html).not.toContain("not verified");
  expect(memberList(d, "abc234", [{ ...m, confirmed: true }])).not.toContain("not verified");
});
