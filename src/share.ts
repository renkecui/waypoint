import type { AppData, Trip } from "./model";
import { appData, isShareId } from "./validate";

const LETTERS = "23456789abcdefghijkmnpqrstuvwxyz"; // 32, without the easily confused 0, 1, l and o

/**
 * Random code, one of a billion. Whoever logs in and has it sees the invitation and can ask
 * to join; the trip itself only opens once the creator confirms them.
 */
export const newShareId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => LETTERS[b % 32]).join("");

/** "Asia Trip 2027" becomes "asia27". Only there so people can tell links apart. */
const shortTitle = (title: string) => {
  const words = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const isYear = (w: string) => /^20\d\d$/.test(w);
  const name = words.find((w) => !isYear(w) && !/^(the|a|an|my|our)$/.test(w)) ?? "";
  return name.slice(0, 8) + (words.find(isYear)?.slice(2) ?? "");
};
export const sharePath = (title: string, id: string) => `#/shared/${[shortTitle(title), id].filter(Boolean).join("-")}`;
export const shareLink = (title: string, id: string) => `${location.origin}${location.pathname}${sharePath(title, id)}`;
/** The code at the end of a link. The title before it doesn't matter, so renaming a trip breaks nothing. */
export const shareCode = (part = "") => part.split("-").pop()!;

/** What confirmed people get: the trip, but no points, member numbers, profile notes or PTO. */
export function sharedCopy(d: AppData, t: Trip): string {
  const going = new Set(t.travelers.map((x) => x.travelerId));
  const travelers = d.travelers
    .filter((p) => going.has(p.id))
    .map(({ id, name, color, homeAirport }) => ({ id, name, color, homeAirport, notes: "", accounts: [] }));
  const { shareId: _, ...trip } = t;
  return JSON.stringify({ version: 1, travelers, trips: [trip] });
}

/** What the link opens before that: enough to recognize the trip and pick a traveler. */
export function invitation(d: AppData, t: Trip): string {
  const going = new Set(t.travelers.map((x) => x.travelerId));
  const travelers = d.travelers.filter((p) => going.has(p.id)).map(({ id, name, color }) => ({ id, name, color }));
  return JSON.stringify({ version: 1, travelers, trips: [{ id: "trip", title: t.title, startDate: t.startDate, endDate: t.endDate }] });
}

export const readShared = (json: string): AppData => {
  const d = appData(JSON.parse(json));
  return { ...d, trips: d.trips.slice(0, 1), shared: [] };
};

export interface ShareChange {
  id: string;
  json: string | null; // null: stop sharing
  invite?: string;
}

const shareOf = (d: AppData, t: Trip): ShareChange => ({ id: t.shareId!, json: sharedCopy(d, t), invite: invitation(d, t) });
/** Every shared copy as it should be now. */
export const allShares = (d: AppData): ShareChange[] => d.trips.filter((t) => isShareId(t.shareId)).map((t) => shareOf(d, t));

/** Shared copies that must change to go from `from` to `to`. Saved together with the account's data. */
export function shareChanges(from: AppData, to: AppData): ShareChange[] {
  const copies = (d: AppData) => new Map(allShares(d).map((x) => [x.id, x]));
  const a = copies(from), b = copies(to);
  const out: ShareChange[] = [];
  for (const [id, x] of b) if (a.get(id)?.json !== x.json) out.push(x);
  for (const id of a.keys()) if (!b.has(id)) out.push({ id, json: null });
  return out;
}
