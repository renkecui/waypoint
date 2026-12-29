// Checks firestore.rules against the local emulator. Run it with `npm run test:rules`.
// All people here are made up. A refusal must be a 403: any other error means the test itself is wrong.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, beforeEach, describe, test } from "node:test";

const { RULES_EMULATOR: HOST, RULES_FILE } = process.env;
if (!HOST?.startsWith("http://127.0.0.1:") || !RULES_FILE) throw new Error("Run this with: npm run test:rules");

const PROJECT = "demo-waypoint-rules";
const ROOT = `projects/${PROJECT}/databases/(default)/documents`;

/* Requests */

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
/** A login token as the emulator accepts it: unsigned. */
function token({ uid, ...claims }) {
  const now = Math.floor(Date.now() / 1000);
  const body = { iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: uid, user_id: uid, iat: now, auth_time: now, exp: now + 3600, firebase: { sign_in_provider: "password", identities: {} }, ...claims };
  return `${b64({ alg: "none", typ: "JWT" })}.${b64(body)}.`;
}
const person = (uid, email_verified = true) => ({ uid, email: `${uid}@example.com`, email_verified });
const ada = person("ada"), ben = person("ben"), cy = person("cy"), dot = person("dot", false);
const nobody = null; // logged out
const admin = "admin"; // skips the rules, to set things up and look at results

async function send(who, path, body, method = body ? "POST" : "GET") {
  const headers = { "Content-Type": "application/json" };
  if (who) headers.Authorization = `Bearer ${who === admin ? "owner" : token(who)}`;
  const res = await fetch(`${HOST}/${path}`, { method, headers, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const get = (who, path) => send(who, `v1/${ROOT}/${path}`);
const list = get;
/** A search through every collection with this name, wherever it is. */
const searchAll = (who, collectionId) => send(who, `v1/${ROOT}:runQuery`, { structuredQuery: { from: [{ collectionId, allDescendants: true }] } });
const commit = (who, ...writes) => send(who, `v1/${ROOT}:commit`, { writes });

const NOW = Symbol("the server's time");
const value = (x) =>
  typeof x === "string" ? { stringValue: x }
  : typeof x === "boolean" ? { booleanValue: x }
  : typeof x === "number" ? { integerValue: String(x) }
  : x instanceof Date ? { timestampValue: x.toISOString() }
  : { arrayValue: { values: x.map(value) } };
function write(path, data) {
  const plain = Object.entries(data).filter(([, x]) => x !== NOW), now = Object.keys(data).filter((k) => data[k] === NOW);
  return {
    update: { name: `${ROOT}/${path}`, fields: Object.fromEntries(plain.map(([k, x]) => [k, value(x)])) },
    ...(now.length ? { updateTransforms: now.map((fieldPath) => ({ fieldPath, setToServerValue: "REQUEST_TIME" })) } : {}),
  };
}
/** Replaces the whole document, or creates it. */
const set = (who, path, data) => commit(who, write(path, data));
/** Changes only these fields of a document that exists. */
const change = (who, path, data) =>
  commit(who, { ...write(path, data), updateMask: { fieldPaths: Object.keys(data).filter((k) => data[k] !== NOW) }, currentDocument: { exists: true } });
const remove = (who, path) => commit(who, { delete: `${ROOT}/${path}` });

async function expectStatus(request, status) {
  const r = await request;
  assert.equal(r.status, status, `expected ${status}, got ${r.status}: ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.body;
}
const allowed = (request) => expectStatus(request, 200);
const denied = (request) => expectStatus(request, 403);
/** The rules let them look, and there's nothing there. */
const missing = (request) => expectStatus(request, 404);

/* A shared trip: Ada's, with travelers p1 and p2 */

const CODE = "7k3mwq9xhd", OTHER_CODE = "8n4pyr2zje";
const SHARE = `shares/${CODE}`, INVITE = `invites/${CODE}`;
const BIG = "x".repeat(900_000);
const share = (owner, more) => ({ owner: owner.uid, json: "{}", people: ["p1", "p2"], ...more });
const invite = (owner, more) => ({ owner: owner.uid, json: "{}", ...more });
const at = (who, code = CODE) => `shares/${code}/members/${who.uid}`;
const ask = (who, more) => ({ email: who.email, verified: who.email_verified, traveler: "p2", status: "pending", at: NOW, ...more });
const without = (data, field) => Object.fromEntries(Object.entries(data).filter(([k]) => k !== field));

const NOTE = (code = CODE) => `codes/${code}`;
/** Starts sharing with a new code, and notes the code as used, as the app does. */
const start = (who, data, code = CODE, ...writes) =>
  commit(who, write(`shares/${code}`, data), ...writes, write(NOTE(code), {}));
const stop = (who) => commit(who, { delete: `${ROOT}/${SHARE}` }, { delete: `${ROOT}/${INVITE}` });
const shareTrip = (owner = ada, code = CODE) => allowed(start(owner, share(owner), code, write(`invites/${code}`, invite(owner))));
const accept = (who, traveler = "p2") => change(ada, at(who), { status: "confirmed", traveler });
async function join(who, traveler) {
  await allowed(set(who, at(who), ask(who)));
  await allowed(accept(who, traveler));
}

before(async () => {
  const content = await readFile(RULES_FILE, "utf8");
  await allowed(send(admin, `emulator/v1/projects/${PROJECT}:securityRules`, { rules: { files: [{ name: "firestore.rules", content }] } }, "PUT"));
});
beforeEach(() => allowed(send(admin, `emulator/v1/${ROOT}`, undefined, "DELETE")));

describe("accounts", () => {
  test("the owner can create, read, change and delete their document", async () => {
    await missing(get(ada, "users/ada"));
    await allowed(set(ada, "users/ada", { json: "{}" }));
    await allowed(get(ada, "users/ada"));
    await allowed(set(ada, "users/ada", { json: "[]" }));
    await allowed(remove(ada, "users/ada"));
    await missing(get(admin, "users/ada"));
  });
  for (const [name, who] of [["someone else", ben], ["a logged-out visitor", nobody]]) {
    test(`${name} can't read, create, change or delete it`, async () => {
      await denied(set(who, "users/ada", { json: "{}" }));
      await allowed(set(ada, "users/ada", { json: "{}" }));
      await denied(get(who, "users/ada"));
      await denied(set(who, "users/ada", { json: "[]" }));
      await denied(remove(who, "users/ada"));
    });
  }
  test("nobody can list accounts", async () => {
    await allowed(set(ada, "users/ada", { json: "{}" }));
    for (const who of [ada, ben, nobody]) await denied(list(who, "users"));
  });
  test("extra fields, wrong types and oversized data are refused, on a new document and an existing one", async () => {
    const bad = [{ json: "{}", more: "x" }, { more: "x" }, { json: 1 }, { json: ["x"] }, { json: BIG }];
    for (const data of bad) await denied(set(ada, "users/ada", data));
    await allowed(set(ada, "users/ada", { json: BIG.slice(1) }));
    for (const data of bad) await denied(set(ada, "users/ada", data));
  });
});

describe("invitations", () => {
  test("anyone logged in with the code can read one; logged-out visitors can't", async () => {
    await shareTrip();
    await allowed(get(ada, INVITE));
    await allowed(get(ben, INVITE));
    await denied(get(nobody, INVITE));
  });
  test("nobody can list them", async () => {
    await shareTrip();
    for (const who of [ada, ben, nobody]) await denied(list(who, "invites"));
  });
  test("only the owner can change or delete one", async () => {
    await shareTrip();
    for (const who of [ben, nobody]) {
      await denied(set(who, INVITE, invite(ada, { json: "[]" })));
      await denied(set(who, INVITE, invite(who ?? ada)));
      await denied(remove(who, INVITE));
    }
    await allowed(set(ada, INVITE, invite(ada, { json: "[]" })));
    await allowed(remove(ada, INVITE));
  });
  test("one needs a share with the same owner", async () => {
    await denied(set(ada, INVITE, invite(ada)));
    await allowed(start(ada, share(ada)));
    await denied(set(ben, INVITE, invite(ben)));
    await denied(set(ben, INVITE, invite(ada)));
    await denied(start(ben, share(ben), OTHER_CODE, write(INVITE, invite(ben))));
    await denied(set(ada, INVITE, invite(ben)));
    await allowed(set(ada, INVITE, invite(ada)));
  });
  test("one left behind by an earlier share still belongs to its owner", async () => {
    await shareTrip();
    await allowed(set(admin, SHARE, share(ben)));
    await denied(set(ben, INVITE, invite(ben)));
    await denied(remove(ben, INVITE));
  });
  test("extra fields, wrong types and oversized data are refused", async () => {
    await shareTrip();
    for (const more of [{ more: "x" }, { json: 1 }, { json: ["x"] }, { json: BIG }]) await denied(set(ada, INVITE, invite(ada, more)));
  });
  test("the owner can turn sharing off when the invitation is already gone", async () => {
    await allowed(start(ada, share(ada)));
    await allowed(stop(ada));
  });
});

describe("shares: reading", () => {
  test("the owner can; strangers and logged-out visitors can't", async () => {
    await shareTrip();
    await allowed(get(ada, SHARE));
    await denied(get(ben, SHARE));
    await denied(get(nobody, SHARE));
  });
  test("someone who asked can only after they're accepted", async () => {
    await shareTrip();
    await allowed(set(ben, at(ben), ask(ben)));
    await denied(get(ben, SHARE));
    await allowed(accept(ben));
    await allowed(get(ben, SHARE));
    await denied(get(cy, SHARE));
  });
  test("a removed member can't, even after asking again", async () => {
    await shareTrip();
    await join(ben);
    await allowed(get(ben, SHARE));
    await allowed(remove(ada, at(ben)));
    await denied(get(ben, SHARE));
    await allowed(set(ben, at(ben), ask(ben)));
    await denied(get(ben, SHARE));
  });
  test("an accepted person can't once their traveler is off the trip", async () => {
    await shareTrip();
    await join(ben);
    await allowed(set(ada, SHARE, share(ada, { people: ["p1"] })));
    await denied(get(ben, SHARE));
    await allowed(set(ada, SHARE, without(share(ada), "people")));
    await denied(get(ben, SHARE));
    await allowed(set(ada, SHARE, share(ada)));
    await allowed(get(ben, SHARE));
  });
  test("someone accepted under a new name can while the traveler made for them is on the trip", async () => {
    await shareTrip();
    await join(ben, "new:Ben");
    await denied(get(ben, SHARE));
    await allowed(set(ada, SHARE, share(ada, { people: ["p1", "m-cy"] })));
    await denied(get(ben, SHARE));
    await allowed(set(ada, SHARE, share(ada, { people: ["p1", "m-ben"] })));
    await allowed(get(ben, SHARE));
  });
  test("being accepted on one trip doesn't open another", async () => {
    await shareTrip();
    await shareTrip(cy, OTHER_CODE);
    await join(ben);
    await denied(get(ben, `shares/${OTHER_CODE}`));
  });
  test("nobody can list them", async () => {
    await shareTrip();
    await join(ben);
    for (const who of [ada, ben, nobody]) await denied(list(who, "shares"));
  });
});

describe("shares: writing", () => {
  test("only the owner can change or delete a live one, and nobody can take it over", async () => {
    await shareTrip();
    await join(ben);
    for (const who of [ben, cy, nobody]) {
      await denied(set(who, SHARE, share(ada, { json: "[]" })));
      await denied(set(who, SHARE, share(who ?? ada)));
      await denied(change(who, SHARE, { people: ["p1", "p2", "m-cy"] }));
      await denied(remove(who, SHARE));
    }
    await allowed(set(ada, SHARE, share(ada, { json: "[]" })));
    await allowed(remove(ada, SHARE));
  });
  test("one can't be created for, or handed to, someone else", async () => {
    await denied(start(ben, share(ada)));
    await denied(start(nobody, share(ada)));
    await allowed(start(ada, share(ada)));
    await denied(set(ada, SHARE, share(ben)));
  });
  test("ids that aren't share codes are refused", async () => {
    const bad = ["a", "trip", CODE.slice(1), `${CODE}2`, CODE.toUpperCase(), "7k3mwq9xh1", "7k3mwq9xhl", "7k3mwq9xh-", "g".repeat(40), "a".repeat(39), "a".repeat(41)];
    for (const id of bad) await denied(start(ada, share(ada), id));
    // Every kind of code the app has made.
    for (const id of [CODE, CODE.slice(0, 6), "0123456789abcdef".repeat(3).slice(0, 40)]) await allowed(start(ada, share(ada), id));
  });
  test("extra fields, wrong types and oversized data are refused, on a new share and an existing one", async () => {
    const bad = [{ more: "x" }, { json: 1 }, { json: ["x"] }, { json: BIG }, { people: "p1" }];
    for (const more of bad) await denied(start(ada, share(ada, more)));
    await allowed(start(ada, share(ada)));
    for (const more of bad) await denied(set(ada, SHARE, share(ada, more)));
  });
  test("a new share must note its code as used", async () => {
    await denied(set(ada, SHARE, share(ada)));
    await allowed(start(ada, share(ada)));
  });
  test("after sharing is turned off, nobody can use its code again", async () => {
    await shareTrip();
    await allowed(stop(ada));
    for (const who of [ada, ben]) {
      await denied(start(who, share(who)));
      await denied(set(who, SHARE, share(who)));
    }
  });
  test("a share from before codes were noted is noted when it's turned off", async () => {
    await allowed(set(admin, SHARE, share(ada)));
    await allowed(commit(ada, write(NOTE(), {}), { delete: `${ROOT}/${SHARE}` }));
    await denied(start(ben, share(ben)));
  });
});

describe("used codes", () => {
  test("only a share's owner can note its code, and only as an empty note", async () => {
    await denied(set(ada, NOTE(), {}));
    await allowed(set(admin, SHARE, share(ada)));
    for (const who of [ben, nobody]) await denied(set(who, NOTE(), {}));
    await denied(set(ada, NOTE(), { more: "x" }));
    await allowed(set(ada, NOTE(), {}));
    await allowed(set(ada, NOTE(), {}));
    for (const who of [ada, ben, nobody]) await denied(set(who, NOTE(), { more: "x" }));
  });
  test("nobody can read, list or remove them", async () => {
    await shareTrip();
    for (const who of [ada, ben, nobody]) {
      await denied(get(who, NOTE()));
      await denied(list(who, "codes"));
      await denied(remove(who, NOTE()));
    }
  });
});

describe("members: asking to join", () => {
  beforeEach(() => shareTrip());

  test("people can ask only for themselves", async () => {
    await denied(set(cy, at(ben), ask(ben)));
    await denied(set(cy, at(ben), ask(cy)));
    await denied(set(nobody, at(ben), ask(ben)));
    await denied(set(ada, at(ben), ask(ben)));
    await allowed(set(ben, at(ben), ask(ben)));
  });
  test("the owner can't join their own trip, and nobody can join one that isn't shared", async () => {
    await denied(set(ada, at(ada), ask(ada)));
    await denied(set(ben, at(ben, OTHER_CODE), ask(ben)));
  });
  test("the email and verified flag must be the login's", async () => {
    await denied(set(ben, at(ben), ask(ben, { email: ada.email })));
    await denied(set(ben, at(ben), ask(ben, { verified: false })));
    await denied(set(dot, at(dot), ask(dot, { verified: true })));
    await denied(set({ uid: "ben" }, at(ben), ask(ben)));
  });
  test("they start as pending, at the server's time", async () => {
    for (const status of ["confirmed", "", true]) await denied(set(ben, at(ben), ask(ben, { status })));
    await denied(set(ben, at(ben), ask(ben, { at: new Date("2030-01-01") })));
  });
  test("missing or extra fields and wrong or oversized travelers are refused", async () => {
    for (const field of ["email", "verified", "traveler", "status", "at"]) await denied(set(ben, at(ben), without(ask(ben), field)));
    for (const more of [{ more: "x" }, { traveler: 1 }, { traveler: ["p2"] }, { traveler: "x".repeat(65) }]) await denied(set(ben, at(ben), ask(ben, more)));
    await allowed(set(ben, at(ben), ask(ben, { traveler: "x".repeat(64) })));
  });
});

describe("members: afterwards", () => {
  beforeEach(async () => {
    await shareTrip();
    await allowed(set(ben, at(ben), ask(ben)));
  });

  test("people can't accept themselves", async () => {
    await denied(change(ben, at(ben), { status: "confirmed" }));
    await denied(change(ben, at(ben), { status: "confirmed", at: NOW }));
    await denied(set(ben, at(ben), ask(ben, { status: "confirmed" })));
    await denied(get(ben, SHARE));
  });
  test("changing their traveler puts an accepted person back to pending", async () => {
    await allowed(accept(ben));
    await denied(change(ben, at(ben), { traveler: "p1" }));
    await denied(change(ben, at(ben), { traveler: "p1", at: NOW }));
    await allowed(get(ben, SHARE));
    await allowed(set(ben, at(ben), ask(ben, { traveler: "p1" })));
    await denied(get(ben, SHARE));
  });
  test("an accepted person can note their visit, at the server's time, and stays accepted", async () => {
    await allowed(accept(ben));
    await allowed(change(ben, at(ben), { at: NOW }));
    await denied(change(ben, at(ben), { at: new Date("2030-01-01") }));
    for (const who of [ada, cy, nobody]) await denied(change(who, at(ben), { at: NOW }));
    await allowed(get(ben, SHARE));
  });
  test("they can't change their email or verified flag", async () => {
    await denied(change(ben, at(ben), { email: "other@example.com", at: NOW }));
    await denied(change(ben, at(ben), { verified: false, at: NOW }));
  });
  test("only the owner can accept someone", async () => {
    await allowed(set(cy, at(cy), ask(cy)));
    await allowed(accept(cy));
    for (const who of [ben, cy, dot, nobody]) await denied(change(who, at(ben), { status: "confirmed", traveler: "p2" }));
    await allowed(accept(ben));
  });
  test("the owner can only accept: no other status, field, or invalid traveler", async () => {
    const bad = [{ status: "other" }, { status: "confirmed", email: "other@example.com" }, { status: "confirmed", verified: false }, { status: "confirmed", at: NOW },
      { status: "confirmed", more: "x" }, { status: "confirmed", traveler: 1 }, { status: "confirmed", traveler: ["p2"] }, { status: "confirmed", traveler: "x".repeat(65) }];
    for (const data of bad) await denied(change(ada, at(ben), data));
  });
  test("the owner and the person can read their entry; nobody else can", async () => {
    await allowed(set(cy, at(cy), ask(cy)));
    await allowed(accept(cy));
    await allowed(get(ada, at(ben)));
    await allowed(get(ben, at(ben)));
    for (const who of [cy, dot, nobody]) await denied(get(who, at(ben)));
  });
  test("only the owner can list members, and only of their own trip", async () => {
    await allowed(accept(ben));
    const r = await allowed(list(ada, `${SHARE}/members`));
    assert.equal(r.documents.length, 1);
    for (const who of [ben, cy, nobody]) await denied(list(who, `${SHARE}/members`));
    for (const who of [ada, ben, nobody]) await denied(searchAll(who, "members"));
  });
  test("only the owner and the person can remove an entry", async () => {
    for (const who of [cy, nobody]) await denied(remove(who, at(ben)));
    await allowed(remove(ben, at(ben)));
    await allowed(set(ben, at(ben), ask(ben)));
    await allowed(remove(ada, at(ben)));
  });
});

test("anything the rules don't mention is denied", async () => {
  await shareTrip();
  for (const path of ["other/x", "users/ada/other/x", `${SHARE}/other/x`, `${INVITE}/members/ada`, `${at(ben)}/other/x`]) {
    await allowed(set(admin, path, { json: "{}" }));
    for (const who of [ada, nobody]) {
      await denied(get(who, path));
      await denied(list(who, path.split("/").slice(0, -1).join("/")));
      await denied(set(who, path, { json: "{}" }));
      await denied(remove(who, path));
    }
  }
});
