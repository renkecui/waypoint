import type { AppData, Trip } from "./model";
import { appData, isShareId } from "./validate";

/** Unguessable: whoever logs in and has this id can view the trip. */
export const newShareId = () => [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("");
export const shareLink = (id: string) => `${location.origin}${location.pathname}#/shared/${id}`;

/** What someone with the link gets: the trip, but no points, member numbers, profile notes or PTO. */
export function sharedCopy(d: AppData, t: Trip): string {
  const going = new Set(t.travelers.map((x) => x.travelerId));
  const travelers = d.travelers
    .filter((p) => going.has(p.id))
    .map(({ id, name, color, homeAirport }) => ({ id, name, color, homeAirport, notes: "", accounts: [] }));
  const { shareId: _, ...trip } = t;
  return JSON.stringify({ version: 1, travelers, trips: [trip] });
}

export const readShared = (json: string): AppData => {
  const d = appData(JSON.parse(json));
  return { ...d, trips: d.trips.slice(0, 1), shared: [] };
};

export interface ShareChange {
  id: string;
  json: string | null; // null: stop sharing
}

/** Shared copies that must change to go from `from` to `to`. Saved together with the account's data. */
export function shareChanges(from: AppData, to: AppData): ShareChange[] {
  const copies = (d: AppData) => new Map(d.trips.filter((t) => isShareId(t.shareId)).map((t) => [t.shareId!, sharedCopy(d, t)]));
  const a = copies(from), b = copies(to);
  const out: ShareChange[] = [];
  for (const [id, json] of b) if (a.get(id) !== json) out.push({ id, json });
  for (const id of a.keys()) if (!b.has(id)) out.push({ id, json: null });
  return out;
}
