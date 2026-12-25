import { expect, test } from "vitest";
import { invitation, newShareId, readShared, shareChanges, sharedCopy } from "../src/share";
import { appData, isShareId } from "../src/validate";

const id = newShareId();
const make = (shareId?: string, title = "Trip") =>
  appData({
    travelers: [
      { id: "p1", name: "Ada", homeAirport: "IAH", notes: "SECRET-note", ptoCapDays: 7, accounts: [{ id: "x", programId: "united", balance: 987654, memberNumber: "SECRET-num" }] },
      { id: "p2", name: "SECRET-other" },
    ],
    trips: [{ id: "t1", title, created: "2027-01-01", travelers: [{ travelerId: "p1" }], shareId }, { id: "t2", title: "SECRET-trip", created: "2027-01-01" }],
  });

test("the shared copy leaves out points, member numbers, profile notes and everything else", () => {
  const d = make(id), json = sharedCopy(d, d.trips[0]!);
  expect(json).not.toMatch(/SECRET|987654|ptoCap/);
  const v = readShared(json);
  expect(v.trips.map((t) => t.title)).toEqual(["Trip"]);
  expect(v.travelers.map((t) => t.name)).toEqual(["Ada"]);
});
test("the invitation only has the title, dates and who's going", () => {
  const d = make(id), t = d.trips[0]!;
  Object.assign(t, { notes: "SECRET-notes", startDate: "2027-04-09", endDate: "2027-04-24", cities: [{ id: "c", name: "SECRET-city", nights: 1, plan: "" }] });
  const json = invitation(d, t);
  expect(json).not.toMatch(/SECRET|IAH|987654/);
  const v = readShared(json);
  expect([v.trips[0]!.title, v.trips[0]!.startDate, v.trips[0]!.endDate]).toEqual(["Trip", "2027-04-09", "2027-04-24"]);
  expect(v.travelers.map((p) => p.name)).toEqual(["Ada"]);
});
test("copies follow the trip, and only when it changed", () => {
  expect(isShareId(id)).toBe(true);
  expect(shareChanges(make(), make(id)).map((x) => x.id)).toEqual([id]);
  expect(shareChanges(make(id), make(id))).toEqual([]);
  expect(shareChanges(make(id), make(id, "New"))[0]!.json).toContain("New");
  expect(shareChanges(make(id), make())).toEqual([{ id, json: null }]);
});
