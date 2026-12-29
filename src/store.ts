import * as cloud from "./cloud";
import { merge } from "./merge";
import { emptyData, type AppData, type Member, type Trip } from "./model";
import { calendarFile } from "./calendar";
import { allShares, isOn, newFeedCode, readShared, shareChanges } from "./share";
import { appData, isFeedCode } from "./validate";

const SESSION = "waypoint:session";
const CACHE = "waypoint:cache:v1";
/** What this browser last sent to each calendar link. */
const FEEDS = "waypoint:feeds";
/** Calendar links still to be taken down, by account. Kept after logout: only that account can do it. */
const DROPS = "waypoint:drops";
/** Links being made in any tab, with when that began. A mark that old was left by a page that closed. */
const STARTING = "waypoint:starting", STALE = 60_000;
/** Links whose account isn't known, because older versions didn't note it. */
const ANYONE = "";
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
  /** Calendars on their way to a link. Taking it down waits, or a late arrival would turn it on again. */
  private sending = new Map<string, Promise<void>>();
  /** Links this tab is making. They're noted as pending until the account has them. */
  private starting = new Set<string>();
  /** Links with no known account that turned out not to be this one's. */
  private notMine = new Set<string>();
  /** While the account is being deleted, nothing goes out to calendar links. */
  private closing = false;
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

  /** Ends the login here and removes this browser's copy. Only links still to be taken down are remembered. */
  logOut() {
    localStorage.removeItem(CACHE);
    this.drops(); // saves what an older version left in FEEDS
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

  /**
   * Takes every calendar link down first, because nobody can once the login is gone. If one stays up
   * ("LINKS_UP") or Firebase refuses, the account stays and its links are turned on again.
   */
  async deleteAccount() {
    const who = this.user!;
    let codes: string[] = [];
    this.closing = true;
    try {
      await Promise.allSettled(this.sending.values());
      const r = await cloud.read(who); // another device may have made links
      codes = [this.data, this.base, r ? appData(JSON.parse(r.json)) : emptyData()].flatMap((d) => Object.values(d.feeds ?? {}));
      if (!(await this.takeDown(who, [...codes, ...this.pending(who)]))) throw new cloud.CloudError("LINKS_UP");
      if (this.user !== who) throw new cloud.CloudError("LOGGED_OUT");
      await cloud.deleteAccount(who, shareChanges(this.base, emptyData()), this.data.shared.map((x) => x.id));
    } catch (e) {
      this.closing = false;
      if (this.user === who) {
        // If the reply got lost the account may be gone. A new token shows that, before any link goes back up.
        cloud.dropToken();
        for (const c of codes) this.noteSent(c);
        this.feedChecks.clear();
        void this.sync();
      }
      throw e;
    }
    this.closing = false;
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

  /** Changes the data in this browser at once and starts sending it. Use `save` to know when the account has it. */
  update(fn: (d: AppData) => void): void {
    if (!this.user) return;
    const had = Object.values(this.data.feeds ?? {});
    fn(this.data);
    // A link goes with its trip.
    for (const k of Object.keys(this.data.feeds ?? {})) if (![...this.data.trips, ...this.data.shared].some((x) => x.id === k)) delete this.data.feeds![k];
    this.data = appData(this.data);
    const gone = had.filter((c) => !Object.values(this.data.feeds ?? {}).includes(c));
    this.noteDrops(this.user.uid, (l) => [...l, ...gone]);
    this.dirty = true;
    this.rev++;
    this.cache();
    void this.sync();
  }

  /** Changes one of this account's own trips. False when it isn't there anymore, and then nothing happens. */
  editTrip(id: string | undefined, change: (t: Trip) => void): boolean {
    if (!this.user || !this.data.trips.some((t) => t.id === id)) return false;
    this.update((d) => change(d.trips.find((t) => t.id === id)!));
    return true;
  }

  /** Sends what's unsaved. True once the account has it; false when offline, refused or logged out meanwhile. */
  async save(): Promise<boolean> {
    const who = this.user;
    if (this.dirty) await this.sync();
    return !!who && this.user === who && !this.dirty;
  }

  /** Tries again after the account's copy couldn't be loaded. */
  retry(): Promise<void> {
    this.status = "synced";
    return this.sync();
  }

  /** Asks the chat. If it wants a verified email, looks once more: the link may just have been opened on another device. */
  async ask(body: object) {
    const who = this.user!;
    try {
      return await cloud.ask(who, body);
    } catch (e) {
      if (!(e instanceof cloud.CloudError && e.code === "VERIFY_EMAIL")) throw e;
      await this.checkEmail();
      if (this.user !== who || (this.email !== "verified" && this.email !== "google")) throw e;
      return cloud.ask(who, body);
    }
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

  private sent(): Record<string, string> {
    return { ...readJson(FEEDS)?.sent };
  }
  private noteSent(code: string, now?: string) {
    this.drops(); // saves what an older version left in FEEDS
    const { [code]: _, ...sent } = this.sent();
    localStorage.setItem(FEEDS, JSON.stringify({ sent: now ? { ...sent, [code]: now } : sent }));
  }

  private drops(): Record<string, string[]> {
    const codes = (v: unknown) => (Array.isArray(v) ? v.filter(isFeedCode) : []);
    const all = Object.fromEntries(Object.entries(readJson(DROPS) ?? {}).map(([uid, l]) => [uid, codes(l)]));
    const old = readJson(FEEDS), left = codes(old?.drop);
    if (left.length) {
      all[ANYONE] = [...new Set([...(all[ANYONE] ?? []), ...left])];
      localStorage.setItem(DROPS, JSON.stringify(all));
      localStorage.setItem(FEEDS, JSON.stringify({ sent: old.sent }));
    }
    return all;
  }
  private noteDrops(uid: string, fn: (codes: string[]) => string[]) {
    const all = this.drops();
    all[uid] = [...new Set(fn(all[uid] ?? []))];
    const left = Object.entries(all).filter(([, l]) => l.length);
    left.length ? localStorage.setItem(DROPS, JSON.stringify(Object.fromEntries(left))) : localStorage.removeItem(DROPS);
  }
  /** Links being made right now, here or in another tab. */
  private marks(): Record<string, number> {
    return Object.fromEntries(Object.entries<number>(readJson(STARTING) ?? {}).filter(([c, t]) => this.starting.has(c) || Math.abs(Date.now() - t) < STALE));
  }
  private noteStarting(code: string, now?: number) {
    const { [code]: _, ...rest } = this.marks(), left = now ? { ...rest, [code]: now } : rest;
    Object.keys(left).length ? localStorage.setItem(STARTING, JSON.stringify(left)) : localStorage.removeItem(STARTING);
  }
  /** Links this account still has to take down, and older ones that may be its own. Ones being made count only with `every`. */
  private pending(who: cloud.Session, every = this.closing): string[] {
    const all = this.drops(), marks = this.marks();
    const own = (all[who.uid] ?? []).filter((c) => every || !(c in marks));
    return [...own, ...(all[ANYONE] ?? []).filter((c) => !this.notMine.has(`${who.uid}/${c}`))];
  }

  /** Puts a calendar at its link, after any earlier one. `wanted` is asked right before it goes. */
  private async send(who: cloud.Session, code: string, file: string, wanted: () => boolean): Promise<boolean> {
    const before = this.sending.get(code);
    const p = (async () => {
      await before?.catch(() => {});
      if (this.closing || this.user !== who || !wanted()) return false;
      await cloud.writeFeed(who, code, file);
      return true;
    })();
    const done = p.then(() => {}, () => {});
    this.sending.set(code, done);
    try {
      return await p;
    } finally {
      if (this.sending.get(code) === done) this.sending.delete(code);
    }
  }

  /** Takes links down. True once none of them works anymore; the rest stay noted if they were. */
  private async takeDown(who: cloud.Session, codes: string[]): Promise<boolean> {
    const down = await Promise.all([...new Set(codes)].map(async (code) => {
      await this.sending.get(code);
      if (this.user !== who) return false; // the login token is no longer this account's
      try {
        await cloud.writeFeed(who, code, null);
      } catch (e) {
        if (!(e instanceof cloud.CloudError && e.code === "NOT_YOURS")) return false;
        this.notMine.add(`${who.uid}/${code}`);
        this.noteDrops(who.uid, (l) => l.filter((c) => c !== code));
        return true;
      }
      for (const uid of [who.uid, ANYONE]) this.noteDrops(uid, (l) => l.filter((c) => c !== code));
      this.noteStarting(code);
      // While deleting, this waits: another tab would see it as unsent and turn the link on again.
      if (!this.closing && this.user === who) this.noteSent(code);
      return true;
    }));
    return down.every(Boolean);
  }

  /** Before logging out: tries once more to take down links that were turned off. Returns how many may still work. */
  async finishDrops(wait = 8000): Promise<number> {
    const who = this.user;
    if (!who || !this.pending(who, true).length) return 0;
    await Promise.race([this.takeDown(who, this.pending(who)), new Promise((r) => setTimeout(r, wait))]);
    return this.pending(who, true).length;
  }

  feed = (key: string) => (this.data.feeds?.[key] ? cloud.feedUrl(this.data.feeds[key]!) : undefined);

  /** Makes a private calendar link for a trip. It's saved only once the calendar is there. */
  async startFeed(key: string, d: AppData, t: Trip) {
    const who = this.user!, code = newFeedCode(), file = calendarFile(d, t);
    const forget = () => this.noteDrops(who.uid, (l) => l.filter((c) => c !== code));
    this.starting.add(code);
    this.noteStarting(code, Date.now()); // other tabs leave it alone
    this.noteDrops(who.uid, (l) => [...l, code]); // so it's taken down if this gets interrupted
    try {
      if (!(await this.send(who, code, file, () => true)) || this.closing) throw new cloud.CloudError("CLOSING");
      if (this.user === who) forget(); // before the mark goes
    } catch (e) {
      // A refusal means there is no link. Without an answer there may be one.
      if (e instanceof cloud.CloudError && e.status >= 400 && e.status < 500) forget();
      throw e;
    } finally {
      this.starting.delete(code);
      this.noteStarting(code);
    }
    if (this.user !== who) return;
    this.noteSent(code, mark(file));
    this.update((data) => void (data.feeds = { ...data.feeds, [key]: code }));
  }

  /** Turns a link off. True once it no longer works; otherwise it's tried again later. */
  async stopFeed(key: string): Promise<boolean> {
    const code = this.data.feeds?.[key];
    this.update((data) => void delete data.feeds?.[key]);
    await this.sendFeeds();
    return !code || !this.drops()[this.user?.uid ?? ""]?.includes(code);
  }

  /** Sends a trip to its link if it changed since this browser last did. */
  async sendFeed(key: string, d: AppData, t: Trip) {
    const who = this.user, code = this.data.feeds?.[key];
    if (!who || !code) return;
    const file = calendarFile(d, t), now = mark(file), on = () => this.data.feeds?.[key] === code;
    if (this.sent()[code] === now) return;
    if ((await this.send(who, code, file, on)) && this.user === who && on()) this.noteSent(code, now);
  }

  /** Brings the links of this account's own trips up to date. Whatever fails goes out next time. */
  private async sendFeeds() {
    const who = this.user;
    if (!who || this.closing) return;
    // Turned off, but that change was lost before it was saved: the link stays off.
    const off = this.pending(who), lost = Object.entries(this.data.feeds ?? {}).filter(([, c]) => off.includes(c));
    if (lost.length) this.update((data) => lost.forEach(([k]) => delete data.feeds?.[k]));
    await this.takeDown(who, off);
    if (this.user !== who) return;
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
    this.update((d) => {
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
