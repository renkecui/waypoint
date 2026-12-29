import type { AppData, Trip } from "./model";

/**
 * Combines edits made on two devices since they last matched (`base`). Each trip or
 * traveler is taken whole: a side that changed it beats a side that didn't, and when
 * both did, `mine` wins. Something deleted on one side but edited on the other is kept.
 */
function items<T extends { id: string }>(base: T[], mine: T[], theirs: T[]): T[] {
  const by = (l: T[]) => new Map(l.map((x) => [x.id, x]));
  const b = by(base), t = by(theirs), m = by(mine);
  const same = (x?: T, y?: T) => JSON.stringify(x) === JSON.stringify(y);
  const out: T[] = [];
  for (const x of mine) {
    const other = t.get(x.id), was = b.get(x.id);
    if (!was || !same(x, was)) out.push(x);
    else if (other) out.push(other);
  }
  for (const x of theirs) if (!m.has(x.id) && !same(x, b.get(x.id))) out.push(x);
  return out;
}

/** An edit made here mustn't undo sharing that was turned on or off elsewhere. */
function keepSharing(base: Trip[], mine: Trip[], theirs: Trip[]): Trip[] {
  return mine.map((t) => {
    const b = base.find((x) => x.id === t.id), o = theirs.find((x) => x.id === t.id);
    return b && o && t.shareId === b.shareId && o.shareId !== b.shareId ? { ...t, shareId: o.shareId } : t;
  });
}

/** Deleting a trip elsewhere ended its share, and a link can't be used again. If the trip is kept, it's no longer shared. */
const dropEnded = (base: Trip[], trips: Trip[], theirs: Trip[]): Trip[] =>
  trips.map((t) => (t.shareId && !theirs.some((x) => x.id === t.id) && base.some((x) => x.id === t.id && x.shareId === t.shareId) ? { ...t, shareId: undefined } : t));

/** Calendar links, one by one: a link turned on or off on either side stays that way. */
function links(base: AppData["feeds"] = {}, mine: AppData["feeds"] = {}, theirs: AppData["feeds"] = {}) {
  const out: Record<string, string> = {};
  for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const v = mine[k] === base[k] ? theirs[k] : mine[k];
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

export const merge = (base: AppData, mine: AppData, theirs: AppData): AppData => ({
  version: 1,
  travelers: items(base.travelers, mine.travelers, theirs.travelers),
  trips: dropEnded(base.trips, items(base.trips, keepSharing(base.trips, mine.trips, theirs.trips), theirs.trips), theirs.trips),
  shared: items(base.shared, mine.shared, theirs.shared),
  feeds: links(base.feeds, mine.feeds, theirs.feeds),
});
