import { esc } from "../ui";

export function unlockScreen(error = ""): string {
  return `<section class="page narrow center">
    <div class="card lock-card">
      <span class="lock-ico" aria-hidden="true">🔒</span>
      <h1 class="display sm">Locked</h1>
      <p class="muted">Your trips are encrypted in this browser. Enter your passphrase to open them.</p>
      <form id="unlock-form" class="form">
        <label><span>Passphrase</span><input type="password" name="pass" required autofocus autocomplete="current-password"></label>
        <label class="check"><input type="checkbox" name="remember"> Remember on this device</label>
        ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
        <button class="btn" type="submit">Unlock</button>
      </form>
      <details class="small muted"><summary>Forgot it?</summary><p>There's no recovery: the passphrase never leaves your device. You can erase this browser's data and start over, or import a backup.</p>
      <button class="btn danger" data-action="wipe">Erase data in this browser</button></details>
    </div>
  </section>`;
}

export function privacyPage(encrypted: boolean, remembered: boolean, counts: { travelers: number; trips: number }): string {
  return `<section class="page narrow">
    <p class="kicker">Privacy & data</p>
    <h1 class="display">Your data stays here</h1>
    <div class="card facts">
      <ul class="dots">
        <li><b>Stored only in this browser.</b> Travelers, points and trips are saved in this browser's local storage. Nothing is uploaded: the site has no server, and its security policy blocks all network requests.</li>
        <li><b>No passwords.</b> Waypoint never asks for airline, hotel or bank passwords. "Open site" takes you to the program's own website to sign in.</li>
        <li><b>No tracking.</b> No analytics, cookies, ads or third-party fonts or scripts.</li>
        <li><b>Turn on encryption.</b> Browser storage is shared by every page on the same site address (for GitHub Pages, all of the owner's project sites). Encryption keeps your data unreadable to anything without your passphrase.</li>
        <li><b>Other devices don't see it.</b> Anyone else opening this page sees an empty planner. Move data between devices with an encrypted backup file.</li>
      </ul>
      <p class="muted small">Now stored: ${counts.travelers} traveler${counts.travelers === 1 ? "" : "s"}, ${counts.trips} trip${counts.trips === 1 ? "" : "s"}.</p>
    </div>

    <div class="card">
      <div class="row-h"><div><p class="kicker">Encryption</p><h3>${encrypted ? "On: data is encrypted" : "Off: data is stored unencrypted"}</h3></div><span class="chip ${encrypted ? "ok" : "warn"}">${encrypted ? "AES-256" : "Recommended"}</span></div>
      <p class="muted small">With a passphrase, data is encrypted with AES-256-GCM before it's saved. The key is derived from your passphrase (PBKDF2, 600,000 rounds) and kept only in memory, unless you choose to be remembered below. The app locks itself after 15 idle minutes. There is no way to recover a forgotten passphrase.</p>
      ${encrypted ? "" : `<p class="muted small">Tick "Remember on this device" to skip the passphrase here. Only do that on a device that's yours and has a screen lock.</p>`}
      ${encrypted ? `<label class="switch"><input type="checkbox" data-action="remember" ${remembered ? "checked" : ""}><span><b>Remember on this device</b><small>Opens without the passphrase and doesn't lock when idle. Anyone who can use this browser can open your trips, so only turn it on for a device that's yours and has a screen lock. The passphrase isn't saved, only a key that can't be copied out. "Lock now" turns this off.</small></span></label>` : ""}
      <form id="pass-form" class="form">
        <div class="grid2">
          <label><span>${encrypted ? "New passphrase" : "Passphrase"}</span><input type="password" name="pass" minlength="10" required autocomplete="new-password"></label>
          <label><span>Repeat it</span><input type="password" name="pass2" minlength="10" required autocomplete="new-password"></label>
        </div>
        <p class="muted small">At least 10 characters. A few random words works well.</p>
        ${encrypted ? "" : `<label class="check"><input type="checkbox" name="remember"> Remember on this device</label>`}
        <div class="form-foot"><span>${encrypted ? `<button type="button" class="btn ghost" data-action="lock-now">Lock now</button> <button type="button" class="btn ghost" data-action="remove-pass">Turn off encryption</button>` : ""}</span><button class="btn" type="submit">${encrypted ? "Change passphrase" : "Turn on encryption"}</button></div>
      </form>
    </div>

    <div class="card">
      <p class="kicker">Backup</p>
      <p class="muted small">${encrypted ? "Backups are encrypted with your passphrase." : "Backups are plain JSON while encryption is off. Turn on encryption first if the file may be shared or synced."}</p>
      <div class="form-foot"><label class="btn ghost file">Import backup<input type="file" accept="application/json,.json" data-action="import" hidden></label><button class="btn" data-action="export">Download backup</button></div>
    </div>

    <div class="card">
      <p class="kicker">Start over</p>
      <div class="form-foot"><button class="btn ghost" data-action="load-sample">Load sample trip</button><button class="btn danger" data-action="wipe">Erase all data in this browser</button></div>
    </div>
  </section>`;
}
