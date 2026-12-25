import type { HotelStay, Trip, TripCity } from "./model";
import { addDays, days } from "./ui";

/** Arrival and departure dates per city, starting when the first city is reached. */
export function cityStays(t: Trip): { c: TripCity; a: string; b: string }[] {
  let cursor = t.startDate ? addDays(t.startDate, t.arriveOffsetDays) : "";
  return t.cities.map((c) => {
    const a = cursor, b = cursor ? addDays(cursor, c.nights) : "";
    cursor = b;
    return { c, a, b };
  });
}

/** Nights between check-in and check-out, or 0 when the dates aren't known. */
export const nightsOf = (h: Pick<HotelStay, "checkIn" | "checkOut">) => Math.max(0, days(h.checkIn, h.checkOut) - 1);

/** Earliest check-in first; stays without dates last, cheapest first. */
export const byCheckIn = (a: HotelStay, b: HotelStay) => (a.checkIn || "9999").localeCompare(b.checkIn || "9999") || a.priceUsd - b.priceUsd;

/**
 * How many of a city's nights have a booked hotel. A night counts once, even with two rooms.
 * A booked stay without dates is taken to cover the whole visit.
 */
export function bookedNights(t: Trip, cityId: string): number {
  const stay = cityStays(t).find((s) => s.c.id === cityId);
  if (!stay) return 0;
  const booked = t.hotels.filter((h) => h.cityId === cityId && h.booked);
  if (booked.some((h) => !nightsOf(h))) return stay.c.nights;
  const nights = new Set(booked.flatMap((h) => Array.from({ length: nightsOf(h) }, (_, i) => addDays(h.checkIn, i))));
  const inStay = stay.a ? [...nights].filter((n) => n >= stay.a && n < stay.b).length : nights.size;
  return Math.min(stay.c.nights, inStay);
}

/** Adds a stay, or replaces the one with the same id. */
export function saveHotel(t: Trip, h: HotelStay) {
  const i = t.hotels.findIndex((x) => x.id === h.id);
  i >= 0 ? (t.hotels[i] = h) : t.hotels.push(h);
}

/**
 * The hotels to plan around, city by city: the booked ones, or the city's one option. With
 * more than one option left it's `undecided`. The last entry has stays whose city is gone.
 */
export function plannedHotels(t: Trip): { name: string; a: string; b: string; undecided: boolean; hotels: HotelStay[] }[] {
  const groups = [...cityStays(t).map((s) => ({ id: s.c.id, name: s.c.name, a: s.a, b: s.b, full: bookedNights(t, s.c.id) >= s.c.nights })), { id: "", name: "", a: "", b: "", full: true }];
  return groups.map(({ id, name, a, b, full }) => {
    const all = t.hotels.filter((h) => (id ? h.cityId === id : !t.cities.some((c) => c.id === h.cityId))).sort(byCheckIn);
    const options = all.filter((h) => !h.booked).length;
    return { name, a, b, undecided: !full && options > 1, hotels: all.filter((h) => h.booked || (!full && options === 1)) };
  });
}
