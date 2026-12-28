import * as cloud from "./cloud";
import { merge } from "./merge";
import { emptyData, type AppData, type Member, type Trip } from "./model";
import { calendarFile } from "./calendar";
import { allShares, isOn, newFeedCode, readShared, shareChanges } from "./share";
import { appData, isFeedCode } from "./validate";

const SESSION = "waypoint:session";
const CACHE = "waypoint:cache:v1";
/** What this browser last sent to each calendar link, and links still to be taken down. */
const FEEDS = "waypoint:feeds";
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

/** A short fingerprint, to tell whether a calendar changed. */
const mark = (s: string) => {
  let a = 5381, b = 52711;
  for (let i = 0; i < s.length; i++) (a = (a * 33) ^ s.charCodeAt(i)), (b = (b * 31) ^ s.charCodeAt(i));
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
};

/**
 * The user's data. The account copy is the main one; this browser keeps a copy while
 * logged in, so the app opens at once and edits made offline are sent later.
 */
class Store {
  data: AppData = emptyData();
  user: cloud.Session | null = null;
  status: Status = "synced";
  /** Whether the account's email is verified; null until known. */
  email: cloud.EmailState | null = null;
  /** False until this device has something to show: its own copy or the account's. */
  ready = false;
  private base: AppData = emptyData();
  private version: string | null = null;
  private dirty = false;
  private rev = 0;
  private running: Promise<void> | null = null;
  private visits = new Map<string, number>();
  private feedChecks = new Map<string, number>();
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
    this.email = null;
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

  /** Emails a link to verify the address, unless that has been done. */
  async sendVerification() {
    await this.checkEmail();
    if (this.user && this.email !== "verified" && this.email !== "google") await cloud.sendVerification(this.user);
  }
  /** Notices when the link in that email has been opened, here or on another device. */
  async checkEmail() {
    const who = this.user;
    if (!who || this.email === "verified" || this.email === "google") return;
    const now = await cloud.emailState(who).catch(() => null); // tried again later
    if (now && this.user === who) this.email = now;
  }

  /** Ends the login here and removes this browser's copy. */
  logOut() {
    localStorage.removeItem(CACHE);
    localStorage.removeItem(FEEDS);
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
    const who = this.user!, codes = Object.values(this.data.feeds ?? {});
    await cloud.deleteAccount(who, shareChanges(this.base, emptyData()), this.data.shared.map((x) => x.id));
    await Promise.allSettled(codes.map((c) => cloud.writeFeed(who, c, null)));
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
    const had = Object.values(this.data.feeds ?? {});
    fn(this.data);
    // A link goes with its trip.
    for (const k of Object.keys(this.data.feeds ?? {})) if (![...this.data.trips, ...this.data.shared].some((x) => x.id === k)) delete this.data.feeds![k];
    this.data = appData(this.data);
    const gone = had.filter((c) => !Object.values(this.data.feeds ?? {}).includes(c));
    if (gone.length) this.noteFeeds((n) => void n.drop.push(...gone));
    this.dirty = true;
    this.rev++;
    this.cache();
    void this.sync();
  }

  ask(body: object) {
    return cloud.ask(this.user!, body);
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
      void this.sendFeeds();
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

  /* ---------- calendar links ---------- */

  private feedNotes(): { sent: Record<string, string>; drop: string[] } {
    const n = readJson(FEEDS);
    return { sent: { ...n?.sent }, drop: Array.isArray(n?.drop) ? n.drop.filter(isFeedCode) : [] };
  }
  private noteFeeds(fn: (n: { sent: Record<string, string>; drop: string[] }) => void) {
    const n = this.feedNotes();
    fn(n);
    localStorage.setItem(FEEDS, JSON.stringify(n));
  }

  feed = (key: string) => (this.data.feeds?.[key] ? cloud.feedUrl(this.data.feeds[key]!) : undefined);

  /** Makes a private calendar link for a trip. It's saved only once the calendar is there. */
  async startFeed(key: string, d: AppData, t: Trip) {
    const who = this.user!, code = newFeedCode(), file = calendarFile(d, t);
    await cloud.writeFeed(who, code, file);
    if (this.user !== who) return;
    this.noteFeeds((n) => void (n.sent[code] = mark(file)));
    await this.update((data) => void (data.feeds = { ...data.feeds, [key]: code }));
  }

  /** Turns a link off. True once it no longer works; otherwise it's tried again later. */
  async stopFeed(key: string): Promise<boolean> {
    const code = this.data.feeds?.[key];
    await this.update((data) => void delete data.feeds?.[key]);
    await this.sendFeeds();
    return !code || !this.feedNotes().drop.includes(code);
  }

  /** Sends a trip to its link if it changed since this browser last did. */
  async sendFeed(key: string, d: AppData, t: Trip) {
    const who = this.user, code = this.data.feeds?.[key];
    if (!who || !code) return;
    const file = calendarFile(d, t), now = mark(file);
    if (this.feedNotes().sent[code] === now) return;
    await cloud.writeFeed(who, code, file);
    if (this.user !== who) return;
    if (this.data.feeds?.[key] === code) this.noteFeeds((n) => void (n.sent[code] = now));
    else this.noteFeeds((n) => void n.drop.push(code)); // turned off meanwhile
  }

  /** Brings the links of this account's own trips up to date. Whatever fails goes out next time. */
  private async sendFeeds() {
    const who = this.user;
    if (!who) return;
    for (const code of this.feedNotes().drop) {
      try {
        await cloud.writeFeed(who, code, null);
      } catch (e) {
        if (!(e instanceof cloud.CloudError && e.code === "NOT_YOURS")) continue;
      }
      if (this.user !== who) return;
      this.noteFeeds((n) => void ((n.drop = n.drop.filter((c) => c !== code)), delete n.sent[code]));
    }
    if (this.dirty) return; // the save that follows sends them
    for (const t of [...this.data.trips]) await this.sendFeed(t.id, this.data, t).catch(() => {});
  }

  /** The same for trips others share, which are only read now and then. Someone no longer on a trip loses their link. */
  async sendSharedFeeds(standing: Map<string, string>) {
    const who = this.user;
    for (const { id } of [...this.data.shared]) {
      if (!who || this.user !== who || !this.data.feeds?.[id] || !standing.has(id)) continue;
      if (standing.get(id) !== "confirmed") await this.stopFeed(id);
      else if (Date.now() - (this.feedChecks.get(id) ?? 0) > 600_000) {
        this.feedChecks.set(id, Date.now());
        const copy = await cloud.readShare(who, id).catch(() => null), d = copy && readShared(copy.json);
        if (d?.trips[0]) await this.sendFeed(id, d, d.trips[0]).catch(() => {});
      }
    }
  }

  /* ---------- sharing ---------- */

  /** Where this account stands with a share link. `trip` is there once the creator has confirmed. */
  async openShare(id: string): Promise<{ invite: AppData; me: Member | null; trip?: AppData } | null> {
    const who = this.user!;
    const [json, me] = await Promise.all([cloud.readInvite(who, id), cloud.readMembership(who, id)]);
    if (!json) return null;
    const invite = readShared(json);
    if (!me?.confirmed || !isOn(invite, me)) return { invite, me: me?.confirmed ? null : me };
    const copy = await cloud.readShare(who, id);
    if (!copy) return null;
    const visit = `${who.uid}/${id}`;
    if (Date.now() - (this.visits.get(visit) ?? 0) > 600_000) {
      this.visits.set(visit, Date.now());
      cloud.seen(who, id).catch(() => this.visits.delete(visit)); // the trip opens either way
    }
    return { invite, me, trip: readShared(copy.json) };
  }

  join = (id: string, traveler: string) => cloud.join(this.user!, id, traveler);
  leave = (id: string) => cloud.removeMember(this.user!, id, this.user!.uid);
  /** This account's place in someone's trip, or undefined when the link is off. */
  async membership(id: string): Promise<Member | null | undefined> {
    const [json, me] = await Promise.all([cloud.readInvite(this.user!, id), cloud.readMembership(this.user!, id)]);
    if (!json) return undefined;
    // They verified their email after asking, so ask again to tell the owner. Never once accepted: that would undo it.
    if (me && !me.confirmed && !me.verified && (this.email === "verified" || this.email === "google"))
      await cloud.join(this.user!, id, me.traveler, me.version).catch(() => {}); // the owner just answered, or it's tried again later
    // Someone taken off the trip has to ask again.
    return me?.confirmed && !isOn(readShared(json), me) ? null : me;
  }
  confirm = (id: string, m: Member) => cloud.confirmMember(this.user!, id, m);
  remove = (id: string, uid: string) => cloud.removeMember(this.user!, id, uid);

  /** People on a trip this account shares. */
  async members(id: string): Promise<Member[]> {
    const who = this.user!;
    // Links made by older versions lack an invitation or the list of who's going.
    if (!this.invited.has(id)) {
      const share = allShares(this.base).find((x) => x.id === id);
      if (share && !((await cloud.readShare(who, id))?.people && (await cloud.readInvite(who, id)))) await cloud.writeShares(who, [share]);
      this.invited.add(id);
    }
    return cloud.readMembers(who, id);
  }

  /* ---------- backups and older data ---------- */

  exportText = () => JSON.stringify(this.data);

  /** Reads a backup file. Throws on bad input. */
  parseBackup(text: string): AppData {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed?.trips)) throw new Error("That file isn't a Waypoint backup, or it's an old locked one.");
    return appData(parsed);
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
    return raw && (p?.trips?.length || p?.travelers?.length) ? raw : null;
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
