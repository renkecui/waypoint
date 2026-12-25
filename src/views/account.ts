import { esc } from "../ui";

const G = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

export type LoginMode = "login" | "create" | "reset";

export function loginPage(mode: LoginMode, message = "", email = "", shared = false): string {
  const title = { login: "Log in", create: "Create account", reset: "Reset password" }[mode];
  const link = (m: LoginMode, text: string) => `<button type="button" class="linkish" data-action="login-mode" data-mode-to="${m}">${text}</button>`;
  return `<section class="page narrow center">
    <div class="card lock-card">
      <h1 class="display sm">${title}</h1>
      ${shared ? `<p class="muted">Someone shared a trip with you. Log in or create an account to see it.</p>` : ""}
      ${mode === "reset" ? "" : `<button type="button" class="btn google" data-action="google">${G}Continue with Google</button><p class="or"><span>or</span></p>`}
      <form id="login-form" class="form" data-login="${mode}">
        <label><span>Email</span><input type="email" name="email" required autocomplete="username" autocapitalize="none" value="${esc(email)}"></label>
        ${mode === "reset" ? "" : `<label><span>Password</span><input type="password" name="password" required ${mode === "create" ? `minlength="8" autocomplete="new-password"` : `autocomplete="current-password"`}></label>`}
        ${message ? `<p class="err" role="alert">${esc(message)}</p>` : ""}
        <button class="btn" type="submit">${mode === "reset" ? "Email me a reset link" : title}</button>
      </form>
      <p class="login-links">${mode === "login" ? `${link("create", "Create account")}${link("reset", "Forgot password?")}` : link("login", "Back to log in")}</p>
    </div>
  </section>`;
}

export const STATUS = { synced: "Saved to your account", saving: "Saving…", offline: "Offline: changes are kept here and saved when you're back online", error: "Couldn't reach your account. Changes are kept here for now" };

export function accountPage(email: string, status: string, counts: { travelers: number; trips: number }): string {
  return `<section class="page narrow">
    <p class="kicker">Account</p>
    <h1 class="account-mail">${esc(email)}</h1>
    <div class="card">
      <p><b id="sync-status">${esc(status)}</b></p>
      <p class="muted small">${counts.trips} trip${counts.trips === 1 ? "" : "s"}, ${counts.travelers} traveler${counts.travelers === 1 ? "" : "s"}. You stay logged in on this device until you log out.</p>
      <div class="form-foot"><span></span><button class="btn" data-action="log-out">Log out</button></div>
    </div>
    <div class="card">
      <p class="kicker">Backup</p>
      <p class="muted small">A backup is a plain file anyone can read, so keep it somewhere private. Importing one adds the trips you don't have yet.</p>
      <div class="form-foot"><label class="btn ghost file">Import backup<input type="file" accept="application/json,.json" data-action="import" hidden></label><button class="btn ghost" data-action="export">Download backup</button></div>
    </div>
    <div class="card">
      <details><summary>Privacy</summary><ul class="dots">
        <li>Trips are stored in a Google Firebase database. Other accounts can't read them unless you share a trip's link, but whoever runs this site can.</li>
        <li>Google or Firebase checks your login. Waypoint doesn't keep your password, and with Google login it only gets your name, email and photo.</li>
        <li>This browser keeps a copy until you log out. No analytics, ads or third-party scripts.</li>
        <li>Never enter airline, hotel or bank passwords here.</li>
      </ul></details>
      <div class="form-foot"><button class="btn ghost" data-action="load-sample">Load sample trip</button><button class="btn danger" data-action="delete-account">Delete account</button></div>
    </div>
  </section>`;
}
