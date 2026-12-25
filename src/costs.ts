import { departure, departureDay, isTrain, legTime, OTHER, picked } from "./flights";
import { bookedNights, byCheckIn, cityStays } from "./hotels";
import type { FlightOption, Trip } from "./model";

export interface CostLine {
  kind: "Flight" | "Train" | "Hotel";
  title: string;
  detail: string;
  date: string; // YYYY-MM-DD, or "" when not known
  /** Travelers paying for it. Empty when they're no longer on the trip. */
  who: string[];
  usd: number;
  points: number;
  booked: boolean;
}

/** Who a cost belongs to: the people chosen for it, or everyone when no one was. */
export const payers = (t: Trip, who?: string[]) => {
  const all = t.travelers.map((x) => x.travelerId);
  return who?.length ? all.filter((id) => who.includes(id)) : all;
};

const isoOf = (day: number) => new Date(day * 864e5).toISOString().slice(0, 10);

/**
 * Everything the trip costs, in date order: picked flights and trains, other flights and
 * trains, and hotels. Flight and train prices are per ticket, so each person pays one.
 * A hotel's price is for the stay and is split evenly.
 *
 * Hotels that aren't booked count only when they're the city's one option; otherwise
 * `undecided` names the city, since adding up alternatives would overstate the total.
 */
export function costLines(t: Trip): { lines: CostLine[]; undecided: string[] } {
  const rows: { at: number; line: CostLine }[] = [];
  const addFlight = (f: FlightOption, who: string[], at: number) => {
    const day = t.startDate ? departureDay(t, f) : undefined, n = Math.max(1, who.length);
    rows.push({ at, line: { kind: isTrain(f) ? "Train" : "Flight", title: f.label, detail: [f.from, f.to].filter(Boolean).join(" → "), date: day === undefined ? "" : isoOf(day), who, usd: f.priceUsd * n, points: (f.points ?? 0) * n, booked: !!f.booked } });
  };
  for (const x of t.travelers)
    for (const key of [`out:${x.travelerId}`, `ret:${x.travelerId}`]) {
      const f = picked(t, key);
      if (f) addFlight(f, [x.travelerId], legTime(t, key));
    }
  for (const f of t.flights) if (f.groupKey === OTHER) addFlight(f, payers(t, f.who), departure(t, f));

  const undecided: string[] = [];
  const stays = cityStays(t), end = departure(t, { groupKey: "ret:", depart: t.endDate });
  const groups = [...stays.map((s) => ({ id: s.c.id, name: s.c.name, a: s.a, full: bookedNights(t, s.c.id) >= s.c.nights })), { id: "", name: "", a: "", full: true }];
  for (const g of groups) {
    const all = t.hotels.filter((h) => (g.id ? h.cityId === g.id : !t.cities.some((c) => c.id === h.cityId))).sort(byCheckIn);
    const options = all.filter((h) => !h.booked);
    if (!g.full && options.length > 1) undecided.push(g.name);
    for (const h of all.filter((h) => h.booked || (!g.full && options.length === 1))) {
      const date = h.checkIn || g.a;
      rows.push({ at: date ? (Date.parse(`${date}T15:00:00Z`) / 6e4) : end, line: { kind: "Hotel", title: h.name, detail: g.name, date, who: payers(t, h.who), usd: h.priceUsd, points: h.points ?? 0, booked: !!h.booked } });
    }
  }
  return { lines: rows.sort((a, b) => a.at - b.at).map((r) => r.line), undecided };
}

/** One person's part of each cost that's theirs. */
export const shareOf = (lines: CostLine[], id: string): CostLine[] =>
  lines.filter((l) => l.who.includes(id)).map((l) => ({ ...l, usd: l.usd / l.who.length, points: l.points / l.who.length }));

export const sum = (lines: CostLine[]) => lines.reduce((n, l) => n + l.usd, 0);
