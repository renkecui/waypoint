export type ProgramKind = "airline" | "hotel" | "bank";

export interface LoyaltyAccount {
  id: string;
  programId: string; // key in PROGRAMS, or "custom"
  customName?: string;
  /** Optional. Shown masked. Never a password. */
  memberNumber?: string;
  balance: number;
  updated: string; // YYYY-MM-DD
}

export interface Traveler {
  id: string;
  name: string;
  color: string;
  homeAirport: string;
  ptoCapDays?: number;
  notes: string;
  accounts: LoyaltyAccount[];
}

export interface TripCity {
  id: string;
  name: string;
  nights: number;
  lat?: number;
  lon?: number;
  local?: string;
  plan: string;
  /** Longer notes, kept on the city's own page. The chat never sees them. */
  notes?: string;
}

export interface TripTraveler {
  travelerId: string;
  departFrom: string; // IATA
  returnTo: string; // IATA
}

/** A flight or, when `mode` says so, a train. */
export interface FlightOption {
  id: string;
  mode?: "train";
  groupKey: string; // "out:<travelerId>", "ret:<travelerId>" or "other"
  label: string;
  from: string; // IATA, or a station or city for trains
  to: string;
  depart: string; // free text local time, e.g. "Fri 4/9 12:55 AM"
  arrive: string;
  stops: number;
  priceUsd: number;
  points?: number;
  bookOn: string;
  notes: string;
  booked?: boolean;
  /** Travelers it's for, when not everyone. A flight on someone's way there or back is theirs. */
  who?: string[];
}

export interface HotelStay {
  id: string;
  cityId: string; // TripCity id
  name: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string;
  priceUsd: number; // for the whole stay
  points?: number;
  bookOn: string;
  notes: string;
  booked?: boolean;
  /** Travelers staying there, when not everyone. */
  who?: string[];
}

/** Somewhere to go or eat in a city. */
export interface Place {
  id: string;
  cityId: string; // TripCity id
  kind: "do" | "eat";
  name: string;
  note: string;
  /** A Google Maps or Apple Maps link, checked by `mapUrl`. */
  url?: string;
  address?: string;
  lat?: number;
  lon?: number;
  done?: boolean;
}

export interface Trip {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  /** Used when only a duration is known (no dates yet). */
  durationDays?: number;
  /** Days from startDate to reaching the first city: 1 for an overnight flight. */
  arriveOffsetDays: number;
  flexibleDates: boolean;
  cities: TripCity[];
  travelers: TripTraveler[];
  budget: { targetPerTicketUsd: number; capPerTicketUsd: number; maxConnections: number };
  flights: FlightOption[];
  hotels: HotelStay[];
  places: Place[];
  locks: Record<string, string | null>;
  todos: { id: string; text: string; done: boolean }[];
  notes: string;
  created: string;
  /** Set while a share link is on. */
  shareId?: string;
}

export interface SharedTrip {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
}

/** Someone who asked to join a trip. They see it once its creator accepts them. */
export interface Member {
  uid: string;
  email: string;
  /** Whether the login service has checked that the email is theirs. */
  verified: boolean;
  traveler: string; // Traveler id, or "new:<name>" if not on the list
  confirmed: boolean;
  at: string; // last time they opened the trip
  version: string;
}

export interface AppData {
  version: 1;
  travelers: Traveler[];
  trips: Trip[];
  /** Other people's trips this account was invited to. `id` is the share id. */
  shared: SharedTrip[];
  /** Private calendar links that are on: trip id, or share id for someone else's trip, to the link's code. */
  feeds?: Record<string, string>;
}

export const emptyData = (): AppData => ({ version: 1, travelers: [], trips: [], shared: [] });
