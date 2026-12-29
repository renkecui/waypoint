import type { FlightOption, Trip } from "./model";

/** Flights and trains between cities and the like. Unlike a traveler's way there or back, these aren't choices for one leg. */
export const OTHER = "other";
export const find = (t: Trip, id?: string | null) => t.flights.find((f) => f.id === id);

export const isTrain = (f?: Pick<FlightOption, "mode">) => f?.mode === "train";
export const kindOf = (f?: Pick<FlightOption, "mode">) => (isTrain(f) ? "train" : "flight");
/** The price and connection limits are for choosing flights, so not for trains or once it's booked. */
export const breaksRule = (t: Trip, f: FlightOption) => !isTrain(f) && !f.booked && (f.stops > t.budget.maxConnections || f.priceUsd > t.budget.capPerTicketUsd);

/** On the way there or back of someone who was taken off the trip. Kept in case they rejoin, but it isn't part of the plan. */
export const isLeftover = (t: Trip, f: Pick<FlightOption, "groupKey">) => f.groupKey !== OTHER && !t.travelers.some((x) => f.groupKey.endsWith(`:${x.travelerId}`));

/** The flight picked for a leg. */
export const picked = (t: Trip, key: string) => (key === OTHER ? undefined : find(t, t.locks[key]));

/** Another flight already booked for the same leg, which booking or locking `f` would replace. */
export const replaces = (t: Trip, f: Pick<FlightOption, "id" | "groupKey">) =>
  f.groupKey === OTHER ? undefined : t.flights.find((x) => x.groupKey === f.groupKey && x.id !== f.id && x.booked);

const DETAILS = ["mode", "label", "from", "to", "depart", "arrive", "stops", "priceUsd", "points", "bookOn", "notes", "booked"] as const;
/** The same ride in between added twice, such as once per person. Counted and shown once. */
export const twins = (a: FlightOption, b: FlightOption) => a.groupKey === OTHER && b.groupKey === OTHER && DETAILS.every((k) => (a[k] || "") === (b[k] || ""));

/** Picks a flight for its leg. One already booked there is no longer booked. */
export function pick(t: Trip, f: FlightOption) {
  if (f.groupKey === OTHER) return;
  const old = replaces(t, f);
  if (old) old.booked = undefined;
  t.locks[f.groupKey] = f.id;
}

/** A booked flight is always the one picked for its leg. */
export function setBooked(t: Trip, id: string, on: boolean) {
  const f = find(t, id);
  if (!f) return;
  f.booked = on || undefined;
  if (on) pick(t, f);
}

export function toggleLock(t: Trip, id: string) {
  const f = find(t, id);
  if (!f || f.groupKey === OTHER || f.booked) return;
  t.locks[f.groupKey] === id ? (t.locks[f.groupKey] = null) : pick(t, f);
}

const unlock = (t: Trip, id: string, except?: string) => {
  for (const k of Object.keys(t.locks)) if (k !== except && t.locks[k] === id) t.locks[k] = null;
};

/** Adds a flight, or replaces the one with the same id, which may have moved to another leg. */
export function saveFlight(t: Trip, f: FlightOption) {
  const i = t.flights.findIndex((x) => x.id === f.id);
  i >= 0 ? (t.flights[i] = f) : t.flights.push(f);
  unlock(t, f.id, f.groupKey);
  if (f.booked) pick(t, f);
}

export function removeFlight(t: Trip, id: string) {
  t.flights = t.flights.filter((f) => f.id !== id);
  unlock(t, id);
}

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY = 1440;
const dayNo = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5);

/**
 * When a flight leaves, in minutes, for sorting only. Departure times are free text such as
 * "Fri 4/9 12:55 AM" or "12:55 AM Fri". A weekday alone means the one closest to the start
 * of the trip, or to its end on the way home; other flights take the first one in the trip.
 * Without a time it goes after the day's timed flights, without a day after everything on that leg.
 */
export const departure = (t: Trip, f: Pick<FlightOption, "groupKey" | "depart">) => {
  const { day, time, near } = departs(t, f);
  return (day ?? near + 7) * DAY + time;
};
/** The day a flight leaves, in days since 1970, if its departure says. */
export const departureDay = (t: Trip, f: Pick<FlightOption, "groupKey" | "depart">) => departs(t, f).day;

function departs(t: Trip, f: Pick<FlightOption, "groupKey" | "depart">): { day?: number; time: number; near: number; timed: boolean } {
  const start = dayNo(t.startDate || "2001-01-01"), end = t.endDate ? dayNo(t.endDate) : start + (t.durationDays ?? 1) - 1;
  const near = f.groupKey.startsWith("out:") ? start : end;
  return { ...readWhen(f.depart, start, near, f.groupKey === OTHER ? start : near - 3), near };
}

/** When a flight leaves and lands, in local days since 1970 and minutes into the day. Parts it doesn't say are left out. */
export function flightTimes(t: Trip, f: FlightOption): { day?: number; time?: number; endDay?: number; endTime?: number } {
  const d = t.startDate ? departs(t, f) : undefined;
  if (d?.day === undefined) return {};
  const a = readWhen(f.arrive, d.day, d.day, d.day - 1), later = Number(/\+ ?([1-3])\b/.exec(f.arrive)?.[1] ?? 0);
  return { day: d.day, time: d.timed ? d.time : undefined, endDay: a.day ?? (later ? d.day + later : undefined), endTime: a.timed ? a.time : undefined };
}

/** Reads a day and time. Without a year it's the date closest to `near`; a weekday alone is the first one from `from` on. */
function readWhen(text: string, start: number, near: number, from: number): { day?: number; time: number; timed: boolean } {
  const s = text.toLowerCase();
  const iso = s.match(/\b(\d{4})-(\d\d?)-(\d\d?)\b/), us = s.match(/\b(\d\d?)\/(\d\d?)\b/);
  const name = MONTHS.join("|"), md = s.match(new RegExp(`\\b(${name})[a-z]*\\.? (\\d\\d?)\\b(?!:)`)), dm = s.match(new RegExp(`\\b(\\d\\d?) (${name})`));
  const month = iso ? +iso[2]! : us ? +us[1]! : md ? MONTHS.indexOf(md[1]!) + 1 : dm ? MONTHS.indexOf(dm[2]!) + 1 : 0;
  const date = +(iso?.[3] ?? us?.[2] ?? md?.[2] ?? dm?.[1] ?? 0);
  const week = DAYS.findIndex((x) => new RegExp(`\\b${x}`).test(s));

  let day: number | undefined;
  if (month >= 1 && month <= 12 && date >= 1 && date <= 31) {
    const y = new Date(start * 864e5).getUTCFullYear();
    const on = (year: number) => Date.UTC(year, month - 1, date) / 864e5;
    // No year given: the one closest to the trip, so New Year trips work.
    day = iso ? on(+iso[1]!) : [y - 1, y, y + 1].map(on).sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0]!;
  } else if (week >= 0) {
    day = from + ((((week - 4 - from) % 7) + 7) % 7); // day 0 was a Thursday
  }

  const h12 = s.match(/\b(\d\d?)(?::(\d\d))? ?([ap])\.?m\b/), h24 = s.match(/\b(\d\d?):(\d\d)\b/);
  const time = h12 ? (+h12[1]! % 12) * 60 + +(h12[2] ?? 0) + (h12[3] === "p" ? 720 : 0) : h24 ? +h24[1]! * 60 + +h24[2]! : DAY - 1;
  return { day, time, timed: !!(h12 || h24) };
}

export const byDeparture = (t: Trip) => (a: FlightOption, b: FlightOption) => departure(t, a) - departure(t, b) || a.priceUsd - b.priceUsd;

/** Where a leg goes in the list: its picked flight, else its first option, else the start or end of the trip. */
export const legTime = (t: Trip, key: string) =>
  departure(t, picked(t, key) ?? t.flights.filter((f) => f.groupKey === key).sort(byDeparture(t))[0] ?? { groupKey: key, depart: key.startsWith("out:") ? t.startDate : t.endDate });
