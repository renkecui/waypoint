import { payers } from "./costs";
import { find, flightTimes, OTHER, pick, picked, removeFlight, saveFlight, setBooked, toggleLock, twins } from "./flights";
import type { FlightOption, Trip } from "./model";

/*
 * Each person's way there and back is kept as its own entry, so prices, points and bookings stay theirs.
 * Entries for the same flight or train at the same time are shown, and edited, as one.
 */

export type Way = "out" | "ret" | typeof OTHER;
export const wayOf = (f: Pick<FlightOption, "groupKey">): Way => (f.groupKey === OTHER ? OTHER : f.groupKey.startsWith("ret:") ? "ret" : "out");

/** The travelers an entry is for. */
export const whoOf = (t: Trip, f: Pick<FlightOption, "groupKey" | "who">) => payers(t, f.groupKey === OTHER ? f.who : [f.groupKey.split(":")[1]!]);

/** The same for two entries that are the same departure. The name counts only when the times aren't known. */
export function rideKey(t: Trip, f: FlightOption): string {
  const w = flightTimes(t, f), known = f.from && f.to && w.day !== undefined && w.time !== undefined;
  return [f.mode, f.from, f.to, ...(known ? [w.day, w.time, w.endDay, w.endTime] : [f.label, f.depart, f.arrive])].join("|").toLowerCase();
}

const isPicked = (t: Trip, f: FlightOption) => f.groupKey === OTHER || picked(t, f.groupKey)?.id === f.id;

/** Everyone's entries for the ride `f` is on, `f` first, one per person unless it was added twice. Picked entries go together, and so do options. */
export function companions(t: Trip, f: FlightOption): FlightOption[] {
  const out = [f], who = new Set(whoOf(t, f)), key = rideKey(t, f), on = isPicked(t, f);
  for (const x of t.flights) {
    if (x.id === f.id || wayOf(x) !== wayOf(f) || isPicked(t, x) !== on || rideKey(t, x) !== key) continue;
    const w = whoOf(t, x);
    if (!w.length || (w.some((id) => who.has(id)) && !out.some((y) => twins(x, y)))) continue;
    out.push(x);
    w.forEach((id) => who.add(id));
  }
  return out;
}

/** The travelers on these entries, in the trip's order. */
export const crewOf = (t: Trip, all: FlightOption[]) => {
  const on = new Set(all.flatMap((f) => whoOf(t, f)));
  return t.travelers.map((x) => x.travelerId).filter((id) => on.has(id));
};

/** The list with entries for the same ride joined, in the same order. */
export function joined(t: Trip, list: FlightOption[]): FlightOption[][] {
  const done = new Set<string>(), out: FlightOption[][] = [];
  for (const f of list) {
    if (done.has(f.id)) continue;
    const all = companions(t, f).filter((x) => !done.has(x.id) && list.some((y) => y.id === x.id));
    all.forEach((x) => done.add(x.id));
    out.push(all);
  }
  return out;
}

/** The entries locking `f` applies to: everyone's when they travel that leg together now, else just this one. */
export function lockedWith(t: Trip, f: FlightOption): FlightOption[] {
  const now = picked(t, f.groupKey), with_ = now ? companions(t, now).map((x) => x.groupKey) : [];
  return companions(t, f).filter((x) => x.id === f.id || with_.includes(x.groupKey));
}

export function lockRide(t: Trip, f: FlightOption) {
  for (const x of lockedWith(t, f)) toggleLock(t, x.id);
}

export function bookRide(t: Trip, f: FlightOption, on: boolean) {
  for (const x of companions(t, f)) setBooked(t, x.id, on);
}

export function removeRide(t: Trip, f: FlightOption) {
  for (const x of companions(t, f)) removeFlight(t, x.id);
}

export type RideForm = Omit<FlightOption, "id" | "groupKey" | "who">;
const same = (a: unknown, b: unknown) => (typeof a === "string" ? a.replace(/\r\n/g, "\n") : (a ?? "")) === (typeof b === "string" ? b.replace(/\r\n/g, "\n") : (b ?? ""));

/**
 * Saves the form for the travelers in `who`. People added to a ride get their own entry, and people
 * taken off lose theirs. Only what was changed in the form is changed for everyone, so a price that
 * differs from person to person stays that way.
 */
export function saveRide(t: Trip, id: string | undefined, form: RideForm, way: Way, who: string[], newId: () => string) {
  const cur = find(t, id), had = cur ? companions(t, cur) : [];
  const shown = cur && { ...cur, booked: had.every((x) => x.booked) || undefined };
  const changed = Object.fromEntries(Object.entries(form).filter(([k, v]) => !shown || !same(v, shown[k as keyof RideForm]))) as Partial<RideForm>;
  const onPick = !!cur && isPicked(t, cur), key = cur && rideKey(t, cur);
  const next = (f: FlightOption | undefined, groupKey: string, w?: string[]): FlightOption => ({ ...form, ...f, ...changed, id: f?.id ?? newId(), groupKey, who: w });

  if (way === OTHER) {
    const all = t.travelers.map((x) => x.travelerId), left = new Set(who);
    const parts = had.map((f) => ({ f, w: whoOf(t, f).filter((x) => left.delete(x)) })).filter((x) => x.w.length || !all.length);
    if (!parts.length) parts.push({ f: cur!, w: [] });
    parts[0]!.w.push(...left);
    for (const x of had) if (!parts.some((p) => p.f === x)) removeFlight(t, x.id);
    for (const { f, w } of parts) saveFlight(t, next(f, OTHER, w.length && w.length < all.length ? all.filter((x) => w.includes(x)) : undefined));
    return;
  }

  const used = new Set<string>();
  const saves = who.map((p) => {
    const groupKey = `${way}:${p}`;
    const own = had.find((f) => !used.has(f.id) && whoOf(t, f).includes(p)) ?? t.flights.find((f) => f.groupKey === groupKey && key && !used.has(f.id) && !had.includes(f) && rideKey(t, f) === key);
    if (own) used.add(own.id);
    // Someone new gets a copy, booked only if the form says so.
    return own ? { ...next(own, groupKey), booked: had.includes(own) ? next(own, groupKey).booked : form.booked } : { ...next(cur, groupKey), id: newId(), booked: form.booked };
  });
  for (const f of had) if (!used.has(f.id)) removeFlight(t, f.id);
  for (const f of saves) {
    saveFlight(t, f);
    if (onPick) pick(t, f);
  }
}
