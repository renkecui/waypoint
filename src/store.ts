import * as cloud from "./cloud";
import { deriveKey, isSealed, open, unb64 } from "./crypto";
import { merge } from "./merge";
import { emptyData, type AppData, type Member } from "./model";
import { allShares, readShared, shareChanges } from "./share";
import { appData } from "./validate";

const SESSION = "waypoint:session";
const CACHE = "waypoint:cache:v1";
/** Where versions without accounts kept their data. */
const OLD = "waypoint:data:v1";

type Status = "synced" | "saving" | "offline" | "error";

const readJson = (key: string): any => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

/**
 * The user's data. The account copy is the main one; this browser keeps a copy while
 * logged in, so the app opens at once and edits made offline are sent later.
 */
class Store {
  data: AppData = emptyData();
  user: cloud.Session | null = null;
  status: Status = "synced";
  /** False until this device has something to show: its own copy or the account's. */
  ready = false;
  private base: AppData = emptyData();
  private version: string | null = null;
  private dirty = false;
  private rev = 0;
  private running: Promise<void> | null = null;
  private visits = new Map<string, number>();
  private invited = new Set<string>();
  private onChange: () => void = () => {};
  private onStatus: () => void = () => {};

  /** `change`: data arrived from the account, or the login ended. */
  listen(change: () => void, status: () => void) {
    this.onChange = change;
    this.onStatus = status;
  }

  get unsaved() {
    return this.dirty;
  }

  load() {
    const s = readJson(SESSION);
    if (typeof s?.uid !== "string" || typeof s?.refresh !== "string") return;
    this.start({ uid: s.uid, email: String(s.email ?? ""), refresh: s.refresh });
  }

  private start(s: cloud.Session) {
    this.user = s;
    this.reset();
    const c = readJson(CACHE);
    if (c?.uid === s.uid) {
      this.data = appData(c.data);
      this.base = appData(c.base);
      this.version = typeof c.version === "string" ? c.version : null;
      this.dirty = c.dirty === true;
      this.ready = true;
    }
    localStorage.setItem(SESSION, JSON.stringify(s));
    this.running = null;
    void this.sync();
  }

  private reset() {
    this.data = emptyData();
    this.base = emptyData();
    this.version = null;
    this.dirty = false;
    this.ready = false;
    this.rev++;
  }

  async logIn(email: string, password: string, create: boolean) {
    this.start(await (create ? cloud.signUp : cloud.logIn)(email, password));
    await this.running;
  }
  async logInWithGoogle(r: { token: string; nonce: string }) {
    this.start(await cloud.logInWithGoogle(r));
    await this.running;
  }

  /** Ends the login here and removes this browser's copy. */
  logOut() {
    localStorage.removeItem(CACHE);
    this.end();
  }

  end() {
    localStorage.removeItem(SESSION);
    cloud.dropToken();
    this.user = null;
    this.reset();
    this.onChange();
  }

  async deleteAccount() {
    await cloud.deleteAccount(this.user!, shareChanges(this.base, emptyData()), this.data.shared.map((x) => x.id));
    this.logOut();
  }

  private cache() {
    const { data, base, version, dirty } = this;
    localStorage.setItem(CACHE, JSON.stringify({ uid: this.user!.uid, data, base, version, dirty }));
  }

  private setStatus(s: Status) {
    this.status = s;
    this.onStatus();
  }

  async update(fn: (d: AppData) => void) {
    if (!this.user) return;
    fn(this.data);
    this.data = appData(this.data);
    this.dirty = true;
    this.rev++;
    this.cache();
    void this.sync();
  }

  /** Sends unsaved edits, or fetches the account's copy when there are none. */
  sync(): Promise<void> {
    if (this.running) return this.running;
    const p = this.run().finally(() => {
      if (this.running !== p) return; // someone else has logged in since
      this.running = null;
      if (this.dirty && this.status === "synced") void this.sync();
    });
    return (this.running = p);
  }

  private async run() {
    const who = this.user;
    if (!who) return;
    const gone = () => this.user !== who;
    try {
      if (!this.dirty) {
        const rev = this.rev;
        const r = await cloud.read(who);
        if (gone()) return;
        // Edited while waiting: the send below sorts it out.
        if (rev === this.rev && (!this.ready || (r?.version ?? null) !== this.version)) {
          this.take(r);
          this.data = structuredClone(this.base);
          this.ready = true;
          this.cache();
          this.onChange();
        }
      }
      for (let tries = 0; this.dirty; tries++) {
        this.setStatus("saving");
        const rev = this.rev, json = JSON.stringify(this.data);
        try {
          const version = await cloud.write(who, json, this.version, shareChanges(this.base, this.data));
          if (gone()) return;
          this.version = version;
          this.base = appData(JSON.parse(json));
          if (rev === this.rev) this.dirty = false;
          this.ready = true;
          this.cache();
        } catch (e) {
          if (!cloud.isConflict(e) || tries > 5) throw e;
          const r = await cloud.read(who);
          if (gone()) return;
          const base = this.base;
          this.take(r);
          this.data = merge(base, this.data, this.base);
          this.rev++;
          this.ready = true;
          this.cache();
          this.onChange();
        }
      }
      localStorage.setItem(SESSION, JSON.stringify(who)); // the refresh token may have changed
      this.setStatus("synced");
    } catch (e) {
      if (gone()) return;
      // Unsent edits stay in this browser and go up after the next login.
      if (cloud.loginExpired(e)) return this.end();
      this.setStatus(e instanceof cloud.CloudError && e.code === "NETWORK" ? "offline" : "error");
    }
  }

  private take(r: cloud.Remote | null) {
    this.base = r ? appData(JSON.parse(r.json)) : emptyData();
    this.version = r?.version ?? null;
  }

  /* ---------- sharing ---------- */

  /** Where this account stands with a share link. `trip` is there once the creator has confirmed. */
  async openShare(id: string): Promise<{ invite: AppData; me: Member | null; trip?: AppData } | null> {
    const who = this.user!;
    const [json, me] = await Promise.all([cloud.readInvite(who, id), cloud.readMembership(who, id)]);
    if (!json) return null;
    const invite = readShared(json);
    if (!me?.confirmed) return { invite, me };
    const copy = await cloud.readShare(who, id);
    if (!copy) return null;
    const visit = `${who.uid}/${id}`;
    if (Date.now() - (this.visits.get(visit) ?? 0) > 600_000) {
      this.visits.set(visit, Date.now());
      cloud.seen(who, id).catch(() => this.visits.delete(visit)); // the trip opens either way
    }
    return { invite, me, trip: readShared(copy) };
  }

  join = (id: string, traveler: string) => cloud.join(this.user!, id, traveler);
  leave = (id: string) => cloud.removeMember(this.user!, id, this.user!.uid);
  /** This account's place in someone's trip, or undefined when the link is off. */
  async membership(id: string): Promise<Member | null | undefined> {
    const [json, me] = await Promise.all([cloud.readInvite(this.user!, id), cloud.readMembership(this.user!, id)]);
    return json ? me : undefined;
  }
  confirm = (id: string, m: Member) => cloud.confirmMember(this.user!, id, m);
  remove = (id: string, uid: string) => cloud.removeMember(this.user!, id, uid);

  /** People on a trip this account shares. */
  async members(id: string): Promise<Member[]> {
    const who = this.user!;
    // Links made before invitations existed don't have one yet.
    if (!this.invited.has(id)) {
      const share = allShares(this.base).find((x) => x.id === id);
      if (share && !(await cloud.readInvite(who, id))) await cloud.writeShares(who, [share]);
      this.invited.add(id);
    }
    return cloud.readMembers(who, id);
  }

  /* ---------- backups and older data ---------- */

  exportText = () => JSON.stringify(this.data);

  /** Reads a backup file. Older encrypted ones need their passphrase. Throws on bad input. */
  async parseBackup(text: string, passphrase?: string): Promise<AppData> {
    const parsed: unknown = JSON.parse(text);
    if (!isSealed(parsed)) return appData(parsed);
    if (!passphrase) throw new Error("NEEDS_PASSPHRASE");
    try {
      return appData(JSON.parse(await open(parsed, await deriveKey(passphrase, unb64(parsed.salt), parsed.iter))));
    } catch {
      throw new Error("Wrong passphrase, or the file is damaged.");
    }
  }

  /** Adds trips and travelers the account doesn't have yet. Returns how many trips were added. */
  async add(from: AppData): Promise<number> {
    const before = this.data.trips.length;
    await this.update((d) => {
      const fresh = <T extends { id: string }>(have: T[], more: T[]) => more.filter((x) => !have.some((h) => h.id === x.id));
      d.travelers.push(...fresh(d.travelers, from.travelers));
      d.trips.push(...fresh(d.trips, from.trips).map((t) => ({ ...t, shareId: undefined }))); // the link stays with whoever made it
    });
    return this.data.trips.length - before;
  }

  /** Data left in this browser from before accounts, as backup text. */
  oldData(): string | null {
    const raw = localStorage.getItem(OLD);
    const p = readJson(OLD);
    return raw && (isSealed(p) || p?.trips?.length || p?.travelers?.length) ? raw : null;
  }
  removeOldData() {
    localStorage.removeItem(OLD);
    indexedDB.deleteDatabase("waypoint");
  }
}

export const store = new Store();
addEventListener("storage", (e) => {
  // Logged out in another tab.
  if (e.key === SESSION && !e.newValue && store.user) store.end();
});
