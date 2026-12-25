import { GOOGLE_CLIENT_ID } from "./config";

/**
 * "Continue with Google": goes to Google's own sign-in page, which comes back to this
 * page with a signed token after the #. No Google script runs here.
 */
const PENDING = "waypoint:google";

const random = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** `to`: the page to open after logging in. */
export async function startGoogle(to: string) {
  const state = random(), nonce = random();
  sessionStorage.setItem(PENDING, JSON.stringify({ state, nonce, to }));
  location.assign("https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: location.origin + location.pathname.replace(/index\.html$/, ""),
    response_type: "id_token",
    scope: "openid email profile",
    state,
    nonce: await sha256(nonce),
    prompt: "select_account",
  }));
}

export type GoogleReturn = { token: string; nonce: string } | { error: "cancelled" | "failed" };

/**
 * Reads Google's answer from the address, or null if this isn't one. An answer counts only
 * if it matches the login this tab started, so a link can't log someone into another account.
 */
export async function readReturn(hash: string, pending: string | null): Promise<GoogleReturn | null> {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const token = p.get("id_token"), error = p.get("error");
  if (!token && !error) return null;
  try {
    const { state, nonce } = JSON.parse(pending ?? "") as { state: string; nonce: string };
    if (!state || p.get("state") !== state) return { error: "failed" };
    if (error) return { error: error === "access_denied" ? "cancelled" : "failed" };
    const part = token!.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
    if ((JSON.parse(atob(part)) as { nonce?: string }).nonce !== (await sha256(nonce))) return { error: "failed" };
    return { token: token!, nonce };
  } catch {
    return { error: "failed" };
  }
}

/** Takes Google's answer out of the address, so the token doesn't stay in the history. */
export async function finishGoogle(): Promise<GoogleReturn | null> {
  const pending = sessionStorage.getItem(PENDING);
  const r = await readReturn(location.hash, pending);
  if (!r) return null;
  // Back to the page they came for, such as a shared trip.
  const to = pending?.match(/"to":"(#\/(?:shared|trips|travelers)\/[\w-]+(?:\/[\w-]+)?)"/)?.[1] ?? "#/trips";
  sessionStorage.removeItem(PENDING);
  history.replaceState(null, "", location.pathname + to);
  return r;
}
