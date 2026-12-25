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
}

export interface TripTraveler {
  travelerId: string;
  departFrom: string; // IATA
  returnTo: string; // IATA
}

export interface FlightOption {
  id: string;
  groupKey: string; // "out:<travelerId>", "ret:<travelerId>" or "other"
  label: string;
  from: string;
  to: string;
  depart: string; // free text local time, e.g. "Fri 4/9 12:55 AM"
  arrive: string;
  stops: number;
  priceUsd: number;
  points?: number;
  bookOn: string;
  notes: string;
  booked?: boolean;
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
}

export const emptyData = (): AppData => ({ version: 1, travelers: [], trips: [], shared: [] });
