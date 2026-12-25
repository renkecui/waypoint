import type { AppData, FlightOption } from "../model";
import { findCity } from "./places";

// Fictional sample data so a first visit has something to look at.
// No real people, balances or account numbers.

const city = (name: string, nights: number, plan: string) => {
  const p = findCity(name);
  return { id: crypto.randomUUID(), name, nights, plan, lat: p?.lat, lon: p?.lon, local: p?.local };
};

export function sampleData(): AppData {
  const a = crypto.randomUUID(), b = crypto.randomUUID();
  const tripId = crypto.randomUUID();
  const f = (groupKey: string, label: string, from: string, to: string, depart: string, arrive: string, stops: number, priceUsd: number, bookOn: string, notes = ""): FlightOption => ({
    id: crypto.randomUUID(), groupKey, label, from, to, depart, arrive, stops, priceUsd, bookOn, notes,
  });
  const out = [
    f(`out:${a}`, "Korean Air nonstop", "SEA", "ICN", "Fri 12:55 AM", "Sat 5:15 AM", 0, 615, "Airline or card portal"),
    f(`out:${a}`, "Alaska nonstop", "SEA", "ICN", "Fri 1:35 PM", "Sat 5:30 PM", 0, 643, "Airline"),
    f(`out:${b}`, "WestJet via Calgary", "IAH", "ICN", "Fri 8:00 AM", "Sat 6:55 PM", 1, 677, "Card portal"),
    f(`out:${b}`, "EVA via Taipei", "IAH", "ICN", "Thu 1:00 AM", "Fri 11:00 AM", 1, 693, "Airline"),
    f(`ret:${a}`, "ANA via Tokyo Haneda", "HKG", "IAH", "Sat 11:55 PM", "Sun 8:45 AM", 1, 506, "Card portal"),
    f(`ret:${b}`, "ANA via Tokyo Haneda", "HKG", "IAH", "Sat 11:55 PM", "Sun 8:45 AM", 1, 506, "Card portal"),
    f(`ret:${b}`, "EVA via Taipei", "HKG", "IAH", "Sat 3:25 PM", "Sat 10:20 PM", 1, 673, "Airline"),
  ];
  out.push({ ...f("other", "High-speed rail", "Shanghai", "Nanjing", "Thu 4/15 10:00 AM", "Thu 4/15 11:30 AM", 0, 30, "Rail site"), mode: "train" });
  const cities = [
    city("Seoul", 4, "Settle in, shopping, a tourist day"),
    city("Shanghai", 1, "Quick city stop"),
    city("Nanjing", 2, "Two days to explore"),
    city("Huangshan", 2, "Yellow Mountain, a night at the summit"),
    city("Guangzhou", 3, "Food and the old town"),
    city("Hong Kong", 2, "Fly home late Saturday"),
  ];
  const h = (i: number, name: string, checkIn: string, checkOut: string, priceUsd: number, bookOn: string, booked?: boolean, points?: number) => ({
    id: crypto.randomUUID(), cityId: cities[i]!.id, name, checkIn, checkOut, priceUsd, points, bookOn, notes: "", booked,
  });
  return {
    version: 1,
    shared: [],
    travelers: [
      { id: a, name: "Alex (sample)", color: "#c8553d", homeAirport: "IAH", notes: "", accounts: [
        { id: crypto.randomUUID(), programId: "as", balance: 52000, updated: "2026-12-01" },
        { id: crypto.randomUUID(), programId: "marriott", balance: 88000, updated: "2026-12-01" },
      ] },
      { id: b, name: "Sam (sample)", color: "#2f5d7c", homeAirport: "IAH", ptoCapDays: 12, notes: "", accounts: [
        { id: crypto.randomUUID(), programId: "chase-ur", balance: 98000, updated: "2026-12-01" },
        { id: crypto.randomUUID(), programId: "bilt", balance: 62000, updated: "2026-12-01" },
        { id: crypto.randomUUID(), programId: "aa", balance: 19000, updated: "2026-12-01" },
      ] },
    ],
    trips: [
      {
        id: tripId,
        title: "East Asia (sample)",
        startDate: "2027-04-09",
        endDate: "2027-04-24",
        arriveOffsetDays: 1,
        flexibleDates: false,
        cities,
        travelers: [
          { travelerId: a, departFrom: "SEA", returnTo: "IAH" },
          { travelerId: b, departFrom: "IAH", returnTo: "IAH" },
        ],
        budget: { targetPerTicketUsd: 500, capPerTicketUsd: 700, maxConnections: 1 },
        flights: out,
        places: [
          { id: crypto.randomUUID(), cityId: cities[0]!.id, kind: "do", name: "Gyeongbokgung Palace", note: "Go early" },
          { id: crypto.randomUUID(), cityId: cities[0]!.id, kind: "eat", name: "Gwangjang Market", note: "" },
        ],
        hotels: [
          h(0, "Lantern Street Hotel (sample)", "2027-04-10", "2027-04-14", 520, "Hotel site", true),
          h(1, "Riverside Inn (sample)", "2027-04-14", "2027-04-15", 0, "Hotel site", undefined, 18000),
          h(1, "Old Town Rooms (sample)", "2027-04-14", "2027-04-15", 95, "Card portal"),
        ],
        locks: { [`out:${a}`]: out[0]!.id, [`out:${b}`]: out[2]!.id, [`ret:${a}`]: out[4]!.id, [`ret:${b}`]: out[5]!.id },
        todos: [
          { id: crypto.randomUUID(), text: "Check entry and visa rules for every passport", done: false },
          { id: crypto.randomUUID(), text: "Book the long-haul flights", done: false },
          { id: crypto.randomUUID(), text: "Book trains between cities", done: false },
        ],
        notes: "This is sample data. Delete it or replace it with your own trip.",
        created: "2026-12-21",
      },
    ],
  };
}
