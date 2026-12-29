import { OTHER, removeFlight, twins } from "./flights";
import type { AppData, FlightOption, Trip } from "./model";
import { companions } from "./together";

/* Changes to a trip or an account that follow a rule of their own. Use them inside `store.editTrip` and `store.update`. */

/** Replaces the entry with the same id where it is, or adds it. */
export function put<T extends { id: string }>(list: T[], x: T, where: "first" | "last" = "last") {
  const i = list.findIndex((y) => y.id === x.id);
  if (i >= 0) list[i] = x;
  else where === "first" ? list.unshift(x) : list.push(x);
}

/** Deletes a traveler from the account and from every trip, with their flights there and back. */
export function removeTraveler(d: AppData, id: string) {
  d.travelers = d.travelers.filter((x) => x.id !== id);
  for (const t of d.trips) {
    t.travelers = t.travelers.filter((x) => x.travelerId !== id);
    for (const f of t.flights.filter((x) => x.groupKey !== OTHER && x.groupKey.endsWith(`:${id}`))) removeFlight(t, f.id);
  }
}

/**
 * Booked flights that `change` would untick or delete, without making it. `id` is the flight being changed.
 * `takenOff`: someone leaves that flight, rather than getting another one for the same leg.
 */
export function lostBookings(t: Trip, id: string | undefined, change: (trip: Trip) => void): { flight: FlightOption; takenOff: boolean }[] {
  const next = structuredClone(t), f = t.flights.find((x) => x.id === id), own = f ? companions(t, f).map((x) => x.id) : [];
  change(next);
  return t.flights
    .filter((x) => x.booked && !next.flights.some((y) => y.id === x.id && (y.booked || own.includes(y.id))))
    .filter((x) => !t.flights.some((y) => y.id !== x.id && twins(x, y) && next.flights.some((z) => z.id === y.id))) // its double is still there
    .map((flight) => ({ flight, takenOff: own.includes(flight.id) }));
}
