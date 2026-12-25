import type { FlightOption, Trip } from "./model";

/** Flights between cities and the like. Unlike a traveler's way there or back, these aren't choices for one leg. */
export const OTHER = "other";
const find = (t: Trip, id?: string | null) => t.flights.find((f) => f.id === id);

/** The flight picked for a leg. */
export const picked = (t: Trip, key: string) => (key === OTHER ? undefined : find(t, t.locks[key]));

/** Another flight already booked for the same leg, which booking or locking `f` would replace. */
export const replaces = (t: Trip, f: Pick<FlightOption, "id" | "groupKey">) =>
  f.groupKey === OTHER ? undefined : t.flights.find((x) => x.groupKey === f.groupKey && x.id !== f.id && x.booked);

function pick(t: Trip, f: FlightOption) {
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
