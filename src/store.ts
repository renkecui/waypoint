import { b64, deriveKey, isSealed, KDF_ITERATIONS, newSalt, open, seal, unb64, type Sealed } from "./crypto";
import { emptyData, type AppData } from "./model";
import { forgetKey, recallKey, rememberKey } from "./remember";
import { appData } from "./validate";

const KEY = "waypoint:data:v1";
const AUTO_LOCK_MS = 15 * 60 * 1000;

type Listener = () => void;

/**
 * All app data lives in this browser's localStorage. Nothing is uploaded.
 * With a passphrase set, the stored copy is AES-GCM encrypted and the key
 * is held only in memory until the tab closes or the app auto-locks, unless
 * the user chooses "Remember on this device" (see remember.ts).
 */
class Store {
  data: AppData = emptyData();
  locked = false;
  remembered = false;
  private key: CryptoKey | null = null;
  private salt: Uint8Array | null = null;
  private iter = 0;
  private listeners = new Set<Listener>();
  private idle: ReturnType<typeof setTimeout> | undefined;

  get encrypted() {
    return this.key !== null || this.locked;
  }

  on(fn: Listener) {
    this.listeners.add(fn);
  }
  private emit() {
    for (const fn of this.listeners) fn();
  }

  async load() {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (isSealed(parsed)) {
      this.locked = true;
      this.data = emptyData();
      const kept = await recallKey();
      if (!kept) return;
      if (kept.salt === parsed.salt) {
        try {
          this.data = appData(JSON.parse(await open(parsed, kept.key)));
          this.key = kept.key;
          this.salt = unb64(parsed.salt);
          this.iter = parsed.iter;
          this.remembered = true;
          this.locked = false;
          return;
        } catch {
          // Fall through: the kept key no longer fits this data.
        }
      }
      await this.setRemember(false).catch(() => {});
    } else {
      this.data = appData(parsed);
    }
  }

  /** Keep the key on this device so the app opens without the passphrase, or forget it. */
  async setRemember(on: boolean) {
    if (on && this.key && this.salt) {
      await rememberKey({ key: this.key, salt: b64(this.salt) });
      this.remembered = true;
      clearTimeout(this.idle);
    } else {
      this.remembered = false;
      await forgetKey();
      this.touch();
    }
  }

  /** Returns false when the passphrase is wrong. */
  async unlock(passphrase: string): Promise<boolean> {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    const sealed = JSON.parse(raw) as Sealed;
    const salt = unb64(sealed.salt);
    const key = await deriveKey(passphrase, salt, sealed.iter);
    try {
      this.data = appData(JSON.parse(await open(sealed, key)));
    } catch {
      return false;
    }
    this.key = key;
    this.salt = salt;
    this.iter = sealed.iter;
    this.locked = false;
    this.touch();
    this.emit();
    return true;
  }

  /** Locks the app and forgets any remembered key, so the passphrase is needed again. */
  async lock() {
    if (!this.key) return;
    if (this.remembered) await this.setRemember(false);
    this.key = null;
    this.data = emptyData();
    this.locked = true;
    clearTimeout(this.idle);
    this.emit();
  }

  /** Call on user activity; locks after 15 idle minutes when encrypted, unless remembered. */
  touch() {
    clearTimeout(this.idle);
    if (!this.key || this.remembered) return;
    this.idle = setTimeout(() => this.lock(), AUTO_LOCK_MS);
  }

  async save() {
    if (this.locked) return;
    const json = JSON.stringify(this.data);
    if (this.key && this.salt) localStorage.setItem(KEY, JSON.stringify(await seal(json, this.key, this.salt, this.iter)));
    else localStorage.setItem(KEY, json);
    this.emit();
  }

  async update(fn: (d: AppData) => void) {
    fn(this.data);
    this.data = appData(this.data);
    await this.save();
  }

  async setPassphrase(passphrase: string) {
    const salt = newSalt();
    this.key = await deriveKey(passphrase, salt, KDF_ITERATIONS);
    this.salt = salt;
    this.iter = KDF_ITERATIONS;
    await this.save();
    // A remembered device keeps working after a passphrase change.
    if (this.remembered) await this.setRemember(true);
    this.touch();
  }

  async removePassphrase() {
    if (this.remembered) await this.setRemember(false);
    this.key = null;
    this.salt = null;
    clearTimeout(this.idle);
    await this.save();
  }

  /** Backup file contents: encrypted when a passphrase is set. */
  async exportText(): Promise<string> {
    const json = JSON.stringify(this.data);
    if (this.key && this.salt) return JSON.stringify(await seal(json, this.key, this.salt, this.iter));
    return json;
  }

  /** Parses a backup. Encrypted backups need their passphrase. Throws on bad input. */
  async parseBackup(text: string, passphrase?: string): Promise<AppData> {
    const parsed: unknown = JSON.parse(text);
    if (isSealed(parsed)) {
      if (!passphrase) throw new Error("NEEDS_PASSPHRASE");
      const key = await deriveKey(passphrase, unb64(parsed.salt), parsed.iter);
      try {
        return appData(JSON.parse(await open(parsed, key)));
      } catch {
        throw new Error("Wrong passphrase, or the file is damaged.");
      }
    }
    return appData(parsed);
  }

  async replace(data: AppData) {
    this.data = appData(data);
    await this.save();
  }

  async wipe() {
    this.remembered = false;
    await forgetKey().catch(() => {});
    localStorage.removeItem(KEY);
    for (const k of Object.keys(localStorage)) if (k.startsWith("waypoint:")) localStorage.removeItem(k);
    this.key = null;
    this.salt = null;
    this.locked = false;
    this.data = emptyData();
    clearTimeout(this.idle);
    this.emit();
  }
}

export const store = new Store();
