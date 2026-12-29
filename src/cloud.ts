import { AI_URL, API_KEY, EMULATOR, PROJECT_ID } from "./config";
import type { Member } from "./model";
import type { ShareChange } from "./share";

// Talks to Firebase over its REST API, so no third-party script runs on the page.

const project = EMULATOR ? "demo-waypoint" : PROJECT_ID;
const key = EMULATOR ? "demo" : API_KEY;
const AUTH = `${EMULATOR ? "http://127.0.0.1:9099/" : "https://"}identitytoolkit.googleapis.com/v1/accounts`;
const TOKEN = `${EMULATOR ? "http://127.0.0.1:9099/" : "https://"}securetoken.googleapis.com/v1/token`;
const DOCS = `${EMULATOR ? "http://127.0.0.1:8080" : "https://firestore.googleapis.com"}/v1/projects/${project}/databases/(default)/documents`;

const ROOT = `projects/${project}/databases/(default)/documents`;

export interface Session {
  uid: string;
  email: string;
  refresh: string;
}
export interface Remote {
  json: string;
  version: string;
}

/** `code` is Firebase's error name, or "NETWORK" when the request didn't get through. */
export class CloudError extends Error {
  constructor(readonly code: string, readonly status = 0) {
    super(code);
  }
}

async function call(url: string, init: RequestInit): Promise<Record<string, any>> {
  let res: Response;
  try {
    // The page sends no referrer, but the API key only accepts calls from this site, so Google
    // is told the site's address (not the page's path).
    res = await fetch(url, { ...init, cache: "no-store", credentials: "omit", referrerPolicy: "origin" });
  } catch {
    throw new CloudError("NETWORK");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = body?.error ?? {};
    // Auth puts the name in `message` ("WEAK_PASSWORD : ..."), Firestore in `status`.
    throw new CloudError(String(e.status && url.startsWith(DOCS) ? e.status : e.message ?? "UNKNOWN").split(" ")[0]!, res.status);
  }
  return body;
}

const post = (method: string, body: object) =>
  call(`${AUTH}:${method}?key=${key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

let idToken = "";
let expires = 0;
/** Goes up at each logout, so a token that arrives afterwards isn't kept for the next person. */
let logins = 0;

function keep(token: string, seconds: unknown) {
  idToken = token;
  expires = Date.now() + (Number(seconds) - 60) * 1000;
}
export function dropToken() {
  logins++;
  idToken = "";
  expires = 0;
}

async function enter(method: "signInWithPassword" | "signUp" | "signInWithIdp", body: object): Promise<Session> {
  const r = await post(method, { ...body, returnSecureToken: true });
  if (!r.idToken) throw new CloudError("NO_TOKEN");
  keep(r.idToken, r.expiresIn);
  return { uid: r.localId, email: r.email, refresh: r.refreshToken };
}
export const logIn = (email: string, password: string) => enter("signInWithPassword", { email, password });
export const signUp = (email: string, password: string) => enter("signUp", { email, password });
/** Trades the token Google sent back for a Firebase login. */
export const logInWithGoogle = (r: { token: string; nonce: string }) =>
  enter("signInWithIdp", {
    postBody: new URLSearchParams({ id_token: r.token, providerId: "google.com", nonce: r.nonce }).toString(),
    requestUri: location.origin,
  });
export const sendReset = (email: string) => post("sendOobCode", { requestType: "PASSWORD_RESET", email });
/** Emails a link that proves the address is theirs. */
export const sendVerification = async (s: Session) => post("sendOobCode", { requestType: "VERIFY_EMAIL", idToken: await token(s) });

/** `fresh`: get a new one even if the last still works, because what it says may have changed. */
async function token(s: Session, fresh = false): Promise<string> {
  if (!fresh && idToken && Date.now() < expires) return idToken;
  const login = logins;
  const r = await call(`${TOKEN}?key=${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: s.refresh }).toString(),
  });
  if (login === logins) keep(r.id_token, r.expires_in);
  s.refresh = r.refresh_token;
  return r.id_token;
}

interface Claims { email: string; email_verified?: boolean; firebase?: { sign_in_provider?: string } }
function claims(t: string): Claims {
  const part = t.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0))));
}

/** "google": Google already checked the address. */
export type EmailState = "unverified" | "verified" | "google";
/** Whether the account's email is verified. The login token says so, but an older one doesn't know about a link opened since. */
export async function emailState(s: Session): Promise<EmailState> {
  let c = claims(await token(s));
  if (!c.email_verified) c = claims(await token(s, true));
  return !c.email_verified ? "unverified" : c.firebase?.sign_in_provider === "google.com" ? "google" : "verified";
}

/** True when the saved login no longer works and the user has to log in again. */
export const loginExpired = (e: unknown) =>
  e instanceof CloudError && ["TOKEN_EXPIRED", "INVALID_REFRESH_TOKEN", "USER_DISABLED", "USER_NOT_FOUND", "UNAUTHENTICATED"].includes(e.code);

/** True when another device saved first. */
export const isConflict = (e: unknown) =>
  e instanceof CloudError && ["FAILED_PRECONDITION", "ALREADY_EXISTS", "NOT_FOUND", "ABORTED"].includes(e.code);

const docUrl = (s: Session) => `${DOCS}/users/${encodeURIComponent(s.uid)}`;

export async function read(s: Session): Promise<Remote | null> {
  const headers = { Authorization: `Bearer ${await token(s)}` };
  try {
    const r = await call(docUrl(s), { headers });
    return { json: r.fields?.json?.stringValue ?? "{}", version: r.updateTime };
  } catch (e) {
    if (e instanceof CloudError && e.status === 404) return null;
    throw e;
  }
}

async function getFields(s: Session, path: string): Promise<Record<string, any> | null> {
  const headers = { Authorization: `Bearer ${await token(s)}` };
  try {
    return (await call(`${DOCS}/${path}`, { headers })).fields ?? {};
  } catch (e) {
    if (e instanceof CloudError && e.status === 404) return null;
    throw e;
  }
}
/** What a share link opens, or null when the link is off. */
export const readInvite = async (s: Session, id: string): Promise<string | null> => (await getFields(s, `invites/${id}`))?.json?.stringValue ?? null;
/** The whole trip. Only works for its owner and accepted travelers. `people`: whether it says who's going. */
export async function readShare(s: Session, id: string): Promise<{ json: string; people: boolean } | null> {
  const f = await getFields(s, `shares/${id}`);
  return f?.json ? { json: f.json.stringValue ?? "{}", people: !!f.people } : null;
}

async function commit(s: Session, writes: object[]): Promise<Record<string, any>> {
  const headers = { Authorization: `Bearer ${await token(s)}`, "Content-Type": "application/json" };
  return call(`${DOCS}:commit`, { method: "POST", headers, body: JSON.stringify({ writes }) });
}

const memberName = (id: string, uid: string) => `${ROOT}/shares/${id}/members/${uid}`;
const member = (x: Record<string, any>): Member => ({
  uid: String(x.name).split("/").pop()!,
  email: String(x.fields?.email?.stringValue ?? "").slice(0, 320),
  verified: x.fields?.verified?.booleanValue === true,
  traveler: String(x.fields?.traveler?.stringValue ?? "").slice(0, 64),
  confirmed: x.fields?.status?.stringValue === "confirmed",
  at: String(x.fields?.at?.timestampValue ?? ""),
  version: String(x.updateTime ?? ""),
});

/** Everyone who asked to join a trip this account shares. */
export async function readMembers(s: Session, id: string): Promise<Member[]> {
  const r = await call(`${DOCS}/shares/${id}/members?pageSize=300`, { headers: { Authorization: `Bearer ${await token(s)}` } });
  return (r.documents ?? []).map(member);
}

/** This account's own place in someone's trip, or null if it hasn't accepted. */
export async function readMembership(s: Session, id: string): Promise<Member | null> {
  try {
    return member(await call(`${DOCS}/shares/${id}/members/${s.uid}`, { headers: { Authorization: `Bearer ${await token(s)}` } }));
  } catch (e) {
    if (e instanceof CloudError && e.status === 404) return null;
    throw e;
  }
}

const NOW = [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }];

/**
 * Asks to join a trip as one of its travelers. Asking again puts an accepted person back to waiting, so
 * pass the `version` that was still waiting to send only if the owner hasn't answered since.
 */
export async function join(s: Session, id: string, traveler: string, version?: string) {
  // The rules compare these with the login token, so take them from there.
  const t = claims(await token(s));
  const fields = { email: { stringValue: t.email }, verified: { booleanValue: t.email_verified === true }, traveler: { stringValue: traveler }, status: { stringValue: "pending" } };
  await commit(s, [{ update: { name: memberName(id, s.uid), fields }, updateTransforms: NOW, ...(version ? { currentDocument: { updateTime: version } } : {}) }]);
}

/** Notes that this account just opened the trip. */
export const seen = (s: Session, id: string) =>
  commit(s, [{ update: { name: memberName(id, s.uid), fields: {} }, updateMask: { fieldPaths: [] }, updateTransforms: NOW, currentDocument: { exists: true } }]);

/** Accepts someone as `m.traveler`. Fails if they changed their answer since the owner's list was loaded. */
export const confirmMember = (s: Session, id: string, m: Member) =>
  commit(s, [{ update: { name: memberName(id, m.uid), fields: { status: { stringValue: "confirmed" }, traveler: { stringValue: m.traveler } } }, updateMask: { fieldPaths: ["status", "traveler"] }, currentDocument: { updateTime: m.version } }]);

export const removeMember = (s: Session, id: string, uid: string) => commit(s, [{ delete: memberName(id, uid) }]);

export const writeShares = async (s: Session, shares: ShareChange[]) => commit(s, await allWrites(s, shares));

/** Everything to save for these shares. Turning a link off also deletes its list of people. */
async function allWrites(s: Session, shares: ShareChange[]): Promise<object[]> {
  const writes = await Promise.all(shares.map(async (x) => {
    if (x.json !== null) return shareWrites(s, x);
    try {
      return [...(await readMembers(s, x.id)).map((m) => ({ delete: memberName(x.id, m.uid) })), ...shareWrites(s, x)];
    } catch (e) {
      if (!(e instanceof CloudError && e.status === 403)) throw e;
      // Refused because the link is already off? Then there's nothing left to delete.
      if ((await getFields(s, `invites/${x.id}`))?.owner?.stringValue === s.uid) throw e;
      return [];
    }
  }));
  return writes.flat();
}

/**
 * Saves only if the stored copy is still `version` (null: only if there is none yet).
 * Shared copies are saved in the same step, so they always match the account's data.
 */
export async function write(s: Session, json: string, version: string | null, shares: ShareChange[]): Promise<string> {
  const update = { update: { name: `${ROOT}/users/${s.uid}`, fields: { json: { stringValue: json } } }, currentDocument: version ? { updateTime: version } : { exists: false } };
  const writes = [update, ...(await allWrites(s, shares))];
  try {
    return (await commit(s, writes)).writeResults[0].updateTime;
  } catch (e) {
    // Also refused when another device saved first and ended a share this one still has.
    if (e instanceof CloudError && e.status === 403 && ((await read(s))?.version ?? null) !== version) throw new CloudError("ABORTED");
    throw e;
  }
}

/** `codes` notes that the code has been used. It stays when the share ends, so the rules never let anyone reuse the link. */
const shareWrites = (s: Session, x: ShareChange) => [
  { update: { name: `${ROOT}/codes/${x.id}`, fields: {} } },
  ...Object.entries({ shares: x.json, invites: x.json && (x.invite ?? "{}") }).map(([kind, json]) =>
    json === null
      ? { delete: `${ROOT}/${kind}/${x.id}` }
      : { update: { name: `${ROOT}/${kind}/${x.id}`, fields: {
          owner: { stringValue: s.uid }, json: { stringValue: json },
          ...(kind === "shares" ? { people: { arrayValue: { values: (x.people ?? []).map((p) => ({ stringValue: p })) } } } : {}),
        } } }),
];

/** Deletes the login first: Firebase refuses that when the login is old, and then nothing is lost. */
export async function deleteAccount(s: Session, shares: ShareChange[], joined: string[]) {
  const t = await token(s);
  const ended = await allWrites(s, shares);
  await post("delete", { idToken: t });
  const headers = { Authorization: `Bearer ${t}`, "Content-Type": "application/json" };
  const mine = joined.map((id) => ({ delete: memberName(id, s.uid) }));
  const writes = [{ delete: `${ROOT}/users/${s.uid}` }, ...mine, ...ended];
  await call(`${DOCS}:commit`, { method: "POST", headers, body: JSON.stringify({ writes }) });
}

/** What the chat's helper answers: suggested changes, or a question or refusal in `message`. */
export interface Answer { changes: unknown; message: string; left: number }

/** Sends one request to the chat's helper. Only the login token identifies the person. */
export async function ask(s: Session, body: object): Promise<Answer> {
  let res: Response;
  const headers = { Authorization: `Bearer ${await token(s)}`, "Content-Type": "application/json" };
  try {
    res = await fetch(AI_URL, { method: "POST", headers, body: JSON.stringify(body), cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(45_000) });
  } catch {
    throw new CloudError("NETWORK");
  }
  const r = await res.json().catch(() => ({}));
  if (!res.ok) throw new CloudError(String(r?.code ?? "ERROR"), res.status);
  return { changes: r.changes, message: typeof r.message === "string" ? r.message : "", left: Number(r.left) };
}

export const feedUrl = (code: string) => `${AI_URL}/cal/${code}.ics`;
/** Puts a trip's calendar at its private link, or takes it down. */
export async function writeFeed(s: Session, code: string, file: string | null): Promise<void> {
  const headers = { Authorization: `Bearer ${await token(s)}`, "Content-Type": "text/calendar" };
  let res: Response;
  try {
    res = await fetch(feedUrl(code), { method: file === null ? "DELETE" : "PUT", headers, body: file, cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new CloudError("NETWORK");
  }
  if (!res.ok) throw new CloudError(String((await res.json().catch(() => ({})))?.code ?? "ERROR"), res.status);
}
