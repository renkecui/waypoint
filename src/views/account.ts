import { esc } from "../ui";

export type LoginMode = "login" | "create" | "reset";

export function loginPage(mode: LoginMode, message = "", email = ""): string {
  const title = { login: "Log in", create: "Create account", reset: "Reset password" }[mode];
  const link = (m: LoginMode, text: string) => `<button type="button" class="linkish" data-action="login-mode" data-mode-to="${m}">${text}</button>`;
  return `<section class="page narrow center">
    <div class="card lock-card">
      <h1 class="display sm">${title}</h1>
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
        <li>Trips are stored in a Google Firebase database. Other accounts can't read them, but whoever runs this site can.</li>
        <li>Your password goes only to Firebase, which checks it. Waypoint doesn't keep it.</li>
        <li>This browser keeps a copy until you log out. No analytics, ads or third-party scripts.</li>
        <li>Never enter airline, hotel or bank passwords here.</li>
      </ul></details>
      <div class="form-foot"><button class="btn ghost" data-action="load-sample">Load sample trip</button><button class="btn danger" data-action="delete-account">Delete account</button></div>
    </div>
  </section>`;
}
