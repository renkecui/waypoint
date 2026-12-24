import { expect, test } from "vitest";
import { merge } from "../src/merge";
import { appData } from "../src/validate";

const make = (trips: Record<string, string>) => appData({ trips: Object.entries(trips).map(([id, title]) => ({ id, title, created: "2027-01-01" })) });
const titles = (...a: Parameters<typeof merge>) => Object.fromEntries(merge(...a).trips.map((t) => [t.id, t.title]));

test("keeps edits to different trips from both devices", () => {
  expect(titles(make({ a: "A", b: "B" }), make({ a: "A2", b: "B" }), make({ a: "A", b: "B2" }))).toEqual({ a: "A2", b: "B2" });
});
test("keeps additions from both, and mine wins when both changed one trip", () => {
  expect(titles(make({ a: "A" }), make({ a: "mine", m: "M" }), make({ a: "theirs", t: "T" }))).toEqual({ a: "mine", m: "M", t: "T" });
});
test("applies deletions, but not over an edit", () => {
  expect(titles(make({ a: "A", b: "B" }), make({ b: "B" }), make({ a: "A" }))).toEqual({});
  expect(titles(make({ a: "A", b: "B" }), make({ b: "B2" }), make({ a: "A2" }))).toEqual({ a: "A2", b: "B2" });
});
test("a device that never synced can't drop the account's trips", () => {
  expect(titles(make({}), make({ m: "M" }), make({ a: "A" }))).toEqual({ m: "M", a: "A" });
});
