import type { AppData, FlightOption, HotelStay, LoyaltyAccount, Place, Traveler, Trip, TripCity, TripTraveler } from "./model";
import { MAX_PLACES, mapUrl } from "./places";

// Everything loaded from storage or an imported file goes through here, so a bad or
// hostile file can't put unexpected types or huge strings into the app.

const str = (v: unknown, max = 200): string => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, min = 0, max = 1e9): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};
const optNum = (v: unknown, min: number, max: number): number | undefined =>
  v === undefined || v === null || v === "" ? undefined : num(v, min, max);
const date = (v: unknown): string => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const iata = (v: unknown): string => str(v, 10).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
const color = (v: unknown): string => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : "#2f5d7c");
const id = (v: unknown): string => {
  const s = str(v, 64).replace(/[^\w-]/g, "");
  return s || crypto.randomUUID();
};
const arr = <T>(v: unknown, f: (x: Record<string, unknown>) => T, max = 500): T[] =>
  Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === "object").map((x) => f(x as Record<string, unknown>)) : [];

const ids = (v: unknown): string[] | undefined => {
  const l = Array.isArray(v) ? v.slice(0, 30).filter((x) => typeof x === "string").map(id) : [];
  return l.length ? l : undefined;
};

const account = (a: Record<string, unknown>): LoyaltyAccount => ({
  id: id(a.id),
  programId: str(a.programId, 40),
  customName: str(a.customName, 60) || undefined,
  memberNumber: str(a.memberNumber, 40) || undefined,
  balance: num(a.balance, 0, 1e10),
  updated: date(a.updated),
});

export const isShareId = (v: unknown): v is string => typeof v === "string" && /^([0-9a-f]{40}|[2-9a-km-np-z]{10}|[2-9a-km-np-z]{6})$/.test(v);

export const traveler = (t: Record<string, unknown>): Traveler => ({
  id: id(t.id),
  name: str(t.name, 60) || "Traveler",
  color: color(t.color),
  homeAirport: iata(t.homeAirport),
  ptoCapDays: optNum(t.ptoCapDays, 0, 365),
  notes: str(t.notes, 2000),
  accounts: arr(t.accounts, account, 100),
});

const city = (c: Record<string, unknown>): TripCity => ({
  id: id(c.id),
  name: str(c.name, 80),
  nights: num(c.nights, 0, 365),
  lat: optNum(c.lat, -90, 90),
  lon: optNum(c.lon, -180, 180),
  local: str(c.local, 20) || undefined,
  plan: str(c.plan, 1000),
  notes: str(c.notes, 3000) || undefined,
});

const tripTraveler = (t: Record<string, unknown>): TripTraveler => ({
  travelerId: id(t.travelerId),
  departFrom: iata(t.departFrom),
  returnTo: iata(t.returnTo),
});

const flight = (f: Record<string, unknown>): FlightOption => ({
  id: id(f.id),
  mode: f.mode === "train" ? "train" : undefined,
  groupKey: str(f.groupKey, 80),
  label: str(f.label, 100),
  from: f.mode === "train" ? str(f.from, 40) : iata(f.from),
  to: f.mode === "train" ? str(f.to, 40) : iata(f.to),
  depart: str(f.depart, 40),
  arrive: str(f.arrive, 40),
  stops: num(f.stops, 0, 5),
  priceUsd: num(f.priceUsd, 0, 1e6),
  points: optNum(f.points, 0, 1e8),
  bookOn: str(f.bookOn, 100),
  notes: str(f.notes, 1000),
  booked: f.booked === true || undefined,
  who: ids(f.who),
});

const hotel = (h: Record<string, unknown>): HotelStay => ({
  id: id(h.id),
  cityId: id(h.cityId),
  name: str(h.name, 100) || "Hotel",
  checkIn: date(h.checkIn),
  checkOut: date(h.checkOut),
  priceUsd: num(h.priceUsd, 0, 1e6),
  points: optNum(h.points, 0, 1e8),
  bookOn: str(h.bookOn, 100),
  notes: str(h.notes, 1000),
  booked: h.booked === true || undefined,
  who: ids(h.who),
});

const place = (p: Record<string, unknown>): Place => ({
  id: id(p.id),
  cityId: id(p.cityId),
  kind: p.kind === "eat" ? "eat" : "do",
  name: str(p.name, 120) || "Place",
  note: str(p.note, 1000),
  url: mapUrl(p.url) || undefined,
  address: str(p.address, 200) || undefined,
  lat: optNum(p.lat, -90, 90),
  lon: optNum(p.lon, -180, 180),
  done: p.done === true || undefined,
});

export const trip = (t: Record<string, unknown>): Trip => {
  const b = (t.budget ?? {}) as Record<string, unknown>;
  const locks: Record<string, string | null> = {};
  if (t.locks && typeof t.locks === "object")
    for (const [k, v] of Object.entries(t.locks as Record<string, unknown>).slice(0, 100)) locks[str(k, 80)] = typeof v === "string" ? id(v) : null;
  return {
    id: id(t.id),
    title: str(t.title, 80) || "Untitled trip",
    startDate: date(t.startDate),
    endDate: date(t.endDate),
    durationDays: optNum(t.durationDays, 1, 365),
    arriveOffsetDays: Math.round(num(t.arriveOffsetDays, 0, 3)),
    flexibleDates: t.flexibleDates === true,
    cities: arr(t.cities, city, 60),
    travelers: arr(t.travelers, tripTraveler, 30),
    budget: {
      targetPerTicketUsd: num(b.targetPerTicketUsd ?? 500, 0, 1e6),
      capPerTicketUsd: num(b.capPerTicketUsd ?? 700, 0, 1e6),
      maxConnections: num(b.maxConnections ?? 1, 0, 5),
    },
    flights: arr(t.flights, flight, 300),
    hotels: arr(t.hotels, hotel, 300),
    places: arr(t.places, place, MAX_PLACES),
    locks,
    todos: arr(t.todos, (x) => ({ id: id(x.id), text: str(x.text, 300), done: x.done === true }), 300),
    notes: str(t.notes, 5000),
    created: date(t.created) || new Date().toISOString().slice(0, 10),
    shareId: isShareId(t.shareId) ? t.shareId : undefined,
  };
};

export const isFeedCode = (v: unknown): v is string => typeof v === "string" && /^[2-9a-km-np-z]{32}$/.test(v);
const feeds = (v: unknown): Record<string, string> | undefined => {
  const l = v && typeof v === "object" ? Object.entries(v).filter(([k, c]) => /^[\w-]{1,64}$/.test(k) && isFeedCode(c)).slice(0, 300) : [];
  return l.length ? Object.fromEntries(l) : undefined;
};

export function appData(raw: unknown): AppData {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const links = feeds(r.feeds);
  return { version: 1, travelers: arr(r.travelers, traveler, 100), trips: arr(r.trips, trip, 200),
    shared: arr(r.shared, (x) => ({ id: str(x.id, 40), title: str(x.title, 80) || "Shared trip", startDate: date(x.startDate), endDate: date(x.endDate) }), 100).filter((x) => isShareId(x.id)),
    ...(links && { feeds: links }) };
}
