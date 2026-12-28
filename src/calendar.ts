import { payers } from "./costs";
import { zoneOf } from "./data/zones";
import { flightTimes, isTrain, OTHER, picked } from "./flights";
import { rideKey } from "./together";
import { cityStays, plannedHotels } from "./hotels";
import type { AppData, FlightOption, Trip } from "./model";
import { addDays, fmtDate } from "./ui";

export interface CalEvent {
  id: string;
  kind: "city" | "flight" | "train" | "hotel";
  title: string;
  detail: string;
  day: string; // YYYY-MM-DD, local
  /** Last day it's on, the same as `day` for most. */
  last: string;
  time?: number; // minutes into the day, local
  endTime?: number;
  booked?: boolean;
  /** Names of the travelers it's for. Empty when it's everyone. */
  who: string[];
  city?: number; // index in the trip's cities
  flight?: FlightOption;
  /** More than one person is on it. */
  together?: boolean;
  out?: boolean; // a hotel's check-out
  stay?: [string, string]; // a hotel's check-in and check-out, "" when not known
}

const isoOf = (day: number) => new Date(day * 864e5).toISOString().slice(0, 10);
export const clock = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "AM" : "PM"}`;

/** What's planned, in date order: cities, picked flights and trains, and hotels. `undated` names flights whose day isn't known. */
export function tripEvents(d: AppData, t: Trip): { events: CalEvent[]; undated: string[] } {
  if (!t.startDate) return { events: [], undated: [] };
  const names = new Map(d.travelers.map((p) => [p.id, p.name]));
  const all = t.travelers.map((x) => x.travelerId);
  const label = (ids: string[]) => (ids.length === all.length && ids.length > 1 ? [] : ids.map((id) => names.get(id) ?? "Traveler"));
  const events: CalEvent[] = [], undated: string[] = [];

  cityStays(t).forEach(({ c, a, b }, i, stays) => {
    // A night belongs to the city it's spent in, and the last day to the last city.
    const last = i === stays.length - 1 ? b : addDays(b, -1);
    events.push({ id: `city-${c.id}`, kind: "city", title: c.name, detail: c.plan, day: a, last: last < a ? a : last, who: [], city: i });
  });

  // Two people on the same flight are one entry.
  const rides = new Map<string, { f: FlightOption; who: string[]; booked: boolean }>();
  const ride = (f: FlightOption, who: string[]) => {
    const key = rideKey(t, f), had = rides.get(key);
    if (!had) return void rides.set(key, { f, who: [...who], booked: !!f.booked });
    had.who.push(...who.filter((id) => !had.who.includes(id)));
    had.booked &&= !!f.booked;
  };
  for (const id of all) for (const way of ["out", "ret"]) {
    const f = picked(t, `${way}:${id}`);
    if (f) ride(f, [id]);
  }
  for (const f of t.flights) if (f.groupKey === OTHER) ride(f, payers(t, f.who));
  for (const { f, who, booked } of rides.values()) {
    const w = flightTimes(t, f), title = f.from && f.to ? `${f.from} → ${f.to}` : f.label;
    if (w.day === undefined) {
      undated.push(title);
      continue;
    }
    const day = isoOf(w.day), end = isoOf(Math.max(w.day, Math.min(w.endDay ?? w.day, w.day + 3)));
    events.push({ id: f.id, kind: isTrain(f) ? "train" : "flight", title, detail: title === f.label ? "" : f.label, day, last: end, time: w.time, endTime: w.endTime, booked, who: label(who), together: who.length > 1, flight: f });
  }

  for (const g of plannedHotels(t)) for (const h of g.hotels) {
    const a = h.checkIn || g.a, b = h.checkOut || (h.checkIn ? "" : g.b);
    const e = { kind: "hotel" as const, title: h.name, detail: g.name, booked: h.booked, who: label(payers(t, h.who)), stay: [a, b] as [string, string] };
    if (a) events.push({ ...e, id: `in-${h.id}`, day: a, last: a });
    if (b > a) events.push({ ...e, id: `out-${h.id}`, day: b, last: b, out: true });
  }
  const order = { city: 0, hotel: 2, flight: 1, train: 1 };
  const at = (e: CalEvent) => (e.kind === "city" ? -1 : e.kind === "hotel" ? (e.out ? 660 : 900) : (e.time ?? 1440));
  events.sort((x, y) => x.day.localeCompare(y.day) || at(x) - at(y) || order[x.kind] - order[y.kind]);
  return { events, undated };
}

/** An event as drawn on the page. A half means it shares its first or last day with the one before or after. */
export type CalBar = CalEvent & { halfStart?: boolean; halfEnd?: boolean };

/**
 * The events as bars for the page: a city runs up to the day the next one starts, and a hotel
 * is one bar from check-in to check-out. The calendar file keeps the separate entries.
 */
export function calendarBars(events: CalEvent[]): CalBar[] {
  const stays = new Set(events.filter((e) => e.kind === "hotel" && !e.out).map((e) => e.id));
  const bars = events
    .filter((e) => !e.out || !stays.has(e.id.replace(/^out-/, "in-")))
    .map((e): CalBar => (e.kind === "hotel" && !e.out && e.stay && e.stay[1] > e.day ? { ...e, last: e.stay[1] } : { ...e }));
  const cities = bars.filter((e) => e.kind === "city");
  cities.forEach((c, i) => {
    const next = cities[i + 1];
    if (!next) return;
    next.halfStart = true;
    if (next.day > c.last) (c.last = next.day), (c.halfEnd = true);
  });
  const hotels = bars.filter((e) => e.kind === "hotel" && e.last > e.day);
  for (const h of hotels) {
    h.halfStart = hotels.some((x) => x !== h && x.last === h.day);
    h.halfEnd = hotels.some((x) => x !== h && x.day === h.last);
  }
  return bars;
}

/** The first and last day to show. Flights can start before the trip or end after it. */
export function calendarSpan(t: Trip, events: CalEvent[]): [string, string] {
  const from = [t.startDate, ...events.map((e) => e.day)].sort()[0]!, to = [t.endDate || t.startDate, ...events.map((e) => e.last)].sort().pop()!;
  const max = addDays(from, 400); // a mistyped year mustn't draw thousands of weeks
  return [from, to > max ? max : to];
}

/* ---------- the file Google and Apple Calendar read ---------- */

/** The UTC time of a local time in a zone. */
export function toUtc(iso: string, minutes: number, zone: string): number {
  const want = Date.parse(`${iso}T00:00:00Z`) + minutes * 6e4;
  const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
  const shown = (at: number) => {
    const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!);
  };
  let at = want;
  for (let i = 0; i < 2; i++) at += want - shown(at); // twice, for days the clocks change
  return at;
}

/** When a flight or train leaves and lands, in UTC. Each part is there only when its time and time zone are known. */
export function rideSpan(t: Trip, f: FlightOption): { from?: number; to?: number } {
  const w = flightTimes(t, f), a = zoneOf(f.from, isTrain(f)), b = zoneOf(f.to, isTrain(f));
  if (w.day === undefined || w.time === undefined || !a) return {};
  const from = toUtc(isoOf(w.day), w.time, a);
  if (w.endTime === undefined || !b) return { from };
  let to = toUtc(isoOf(Math.max(w.day, Math.min(w.endDay ?? w.day, w.day + 3))), w.endTime, b);
  while (w.endDay === undefined && to <= from) to += 864e5; // no arrival day given: the next time it can be
  return to > from && to - from < 3 * 864e5 ? { from, to } : { from };
}

/** What a card says about a flight or train: full dates where they're known, else what was typed. `takes` is the whole way, stops included. */
export function rideText(t: Trip, f: FlightOption): { departs: string; arrives: string; takes: string } {
  const w = flightTimes(t, f), { from, to } = rideSpan(t, f);
  const say = (day: number | undefined, time: number | undefined, typed: string) => (day === undefined ? typed : [fmtDate(isoOf(day)), time === undefined ? "" : clock(time)].filter(Boolean).join(", "));
  const m = from && to ? Math.round((to - from) / 6e4) : 0, h = Math.floor(m / 60);
  return { departs: say(w.day, w.time, f.depart), arrives: say(w.endDay, w.endTime, f.arrive), takes: [h ? `${h}h` : "", m % 60 ? `${m % 60}m` : ""].filter(Boolean).join(" ") };
}

const text = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/([;,])/g, "\\$1").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ");
/** Lines hold at most 75 bytes; longer ones continue on the next, after a space. */
function fold(line: string): string {
  const enc = new TextEncoder(), out: string[] = [];
  let cur = "", size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) out.push(cur), (cur = ""), (size = 0);
    cur += ch;
    size += n;
  }
  return [...out, cur].join("\r\n ");
}
const plain = (iso: string) => iso.replace(/-/g, "");
const stamp = (ms: number) => `${new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;

/**
 * The trip as an iCalendar file. No prices, points, notes or emails. The same trip always
 * gives the same text, so it only has to be sent again when something changed.
 */
export function calendarFile(d: AppData, t: Trip): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Waypoint//Trip calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `NAME:${text(t.title)}`, `X-WR-CALNAME:${text(t.title)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"];
  const made = stamp(Date.parse(`${t.created || "2026-01-01"}T00:00:00Z`));
  for (const e of tripEvents(d, t).events) {
    const f = e.flight, train = e.kind === "train";
    const icon = { city: "📍", flight: "✈️", train: "🚆", hotel: "🛏️" }[e.kind];
    let title = e.kind === "hotel" ? `${e.out ? "Check out" : "Check in"}: ${e.title}` : e.title;
    const about = [e.kind === "city" ? e.detail : [e.detail, f && f.stops ? `${f.stops} ${train ? "change" : "stop"}${f.stops > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ")];
    const when: string[] = [];
    if (f) {
      if (f.depart) about.push(`Departs ${f.depart} local time`);
      if (f.arrive) about.push(`Arrives ${f.arrive} local time`);
      const { from, to } = rideSpan(t, f);
      if (from !== undefined) when.push(`DTSTART:${stamp(from)}`, ...(to === undefined ? [] : [`DTEND:${stamp(to)}`]));
      else if (e.time !== undefined) title += `, ${clock(e.time)}`; // zone unknown: on the day, with its time in the title
    }
    if (!when.length) when.push(`DTSTART;VALUE=DATE:${plain(e.day)}`, `DTEND;VALUE=DATE:${plain(addDays(e.last, 1))}`);
    if (e.kind !== "city") about.push(e.who.join(", "), e.together ? "Traveling together" : "", e.booked ? "Booked" : "Not booked yet");
    lines.push("BEGIN:VEVENT", `UID:${t.id}-${e.id}@waypoint`, `DTSTAMP:${made}`, ...when, `SUMMARY:${text(`${icon} ${title}`)}`,
      `DESCRIPTION:${text(about.filter(Boolean).join("\n"))}`, `TRANSP:${f ? "OPAQUE" : "TRANSPARENT"}`, "END:VEVENT");
  }
  return `${[...lines, "END:VCALENDAR"].map(fold).join("\r\n")}\r\n`;
}
