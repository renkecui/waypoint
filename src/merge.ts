import type { AppData } from "./model";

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

export const merge = (base: AppData, mine: AppData, theirs: AppData): AppData => ({
  version: 1,
  travelers: items(base.travelers, mine.travelers, theirs.travelers),
  trips: items(base.trips, mine.trips, theirs.trips),
});
