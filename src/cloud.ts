import { API_KEY, EMULATOR, PROJECT_ID } from "./config";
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
    res = await fetch(url, { ...init, cache: "no-store", credentials: "omit" });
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

function keep(token: string, seconds: unknown) {
  idToken = token;
  expires = Date.now() + (Number(seconds) - 60) * 1000;
}
export function dropToken() {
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

async function token(s: Session): Promise<string> {
  if (idToken && Date.now() < expires) return idToken;
  const r = await call(`${TOKEN}?key=${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: s.refresh }).toString(),
  });
  keep(r.id_token, r.expires_in);
  s.refresh = r.refresh_token;
  return idToken;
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

/** Someone's shared trip, or null when the link is off. */
export async function readShare(s: Session, id: string): Promise<string | null> {
  const headers = { Authorization: `Bearer ${await token(s)}` };
  try {
    return (await call(`${DOCS}/shares/${id}`, { headers })).fields?.json?.stringValue ?? null;
  } catch (e) {
    if (e instanceof CloudError && e.status === 404) return null;
    throw e;
  }
}

export interface Viewer {
  email: string;
  at: string;
}

const listViewers = async (s: Session, id: string): Promise<Record<string, any>[]> =>
  (await call(`${DOCS}/shares/${id}/viewers?pageSize=300`, { headers: { Authorization: `Bearer ${await token(s)}` } })).documents ?? [];

/** Who has opened a trip this account shares, latest first. */
export const readViewers = async (s: Session, id: string): Promise<Viewer[]> =>
  (await listViewers(s, id))
    .map((x) => ({ email: String(x.fields?.email?.stringValue ?? "").slice(0, 320), at: String(x.fields?.at?.timestampValue ?? "") }))
    .sort((a, b) => b.at.localeCompare(a.at));

/** Tells a shared trip's owner that this account opened it. */
export async function recordView(s: Session, id: string) {
  const t = await token(s);
  // The rules compare this with the email in the login token, so take it from there.
  const part = t.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
  const { email } = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0)))) as { email: string };
  const write = {
    update: { name: `${ROOT}/shares/${id}/viewers/${s.uid}`, fields: { email: { stringValue: email } } },
    updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }],
  };
  await call(`${DOCS}:commit`, { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: JSON.stringify({ writes: [write] }) });
}

/** Turning a link off also deletes its list of viewers. */
async function viewerDeletes(s: Session, shares: ShareChange[]) {
  const lists = await Promise.all(shares.filter((x) => x.json === null).map((x) =>
    listViewers(s, x.id).catch((e) => {
      if (e instanceof CloudError && e.status === 403) return []; // the link is already off
      throw e;
    })));
  return lists.flat().map((x) => ({ delete: x.name as string }));
}

/**
 * Saves only if the stored copy is still `version` (null: only if there is none yet).
 * Shared copies are saved in the same step, so they always match the account's data.
 */
export async function write(s: Session, json: string, version: string | null, shares: ShareChange[]): Promise<string> {
  const headers = { Authorization: `Bearer ${await token(s)}`, "Content-Type": "application/json" };
  const update = { update: { name: `${ROOT}/users/${s.uid}`, fields: { json: { stringValue: json } } }, currentDocument: version ? { updateTime: version } : { exists: false } };
  const writes = [update, ...(await viewerDeletes(s, shares)), ...shares.map((x) => shareWrite(s, x))];
  const r = await call(`${DOCS}:commit`, { method: "POST", headers, body: JSON.stringify({ writes }) });
  return r.writeResults[0].updateTime;
}

const shareWrite = (s: Session, x: ShareChange) =>
  x.json === null
    ? { delete: `${ROOT}/shares/${x.id}` }
    : { update: { name: `${ROOT}/shares/${x.id}`, fields: { owner: { stringValue: s.uid }, json: { stringValue: x.json } } } };

/** Deletes the login first: Firebase refuses that when the login is old, and then nothing is lost. */
export async function deleteAccount(s: Session, shares: ShareChange[], viewed: string[]) {
  const t = await token(s);
  const viewers = await viewerDeletes(s, shares);
  await post("delete", { idToken: t });
  const headers = { Authorization: `Bearer ${t}`, "Content-Type": "application/json" };
  const mine = viewed.map((id) => ({ delete: `${ROOT}/shares/${id}/viewers/${s.uid}` }));
  const writes = [{ delete: `${ROOT}/users/${s.uid}` }, ...mine, ...viewers, ...shares.map((x) => shareWrite(s, x))];
  await call(`${DOCS}:commit`, { method: "POST", headers, body: JSON.stringify({ writes }) });
}
