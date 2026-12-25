import { expect, test } from "vitest";
import { admit, invitation, isOn, memberName, newPerson, newShareId, readShared, shareChanges, shareCode, sharedCopy, sharePath } from "../src/share";
import { appData, isShareId } from "../src/validate";
import type { Member } from "../src/model";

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
test("links are a short title and a code, and only the code counts", () => {
  expect(newShareId()).toMatch(/^[2-9a-km-np-z]{6}$/);
  const path = (t: string, c = id) => sharePath(t, c).replace("#/shared/", "").replace(c, "CODE");
  expect(path("Asia 2027")).toBe("asia27-CODE");
  expect(path("2027 The Été à Zürich!")).toBe("ete27-CODE");
  expect(path("Supercalifragilistic trip")).toBe("supercal-CODE");
  expect(path("首尔")).toBe("CODE");
  const old = "0123456789abcdef0123456789abcdef01234567";
  for (const c of [id, "9phyi5wppz", old]) {
    expect(isShareId(c)).toBe(true);
    for (const part of [c, `asia-2027-${c}`, `renamed-${c}`]) expect(shareCode(part)).toBe(c);
  }
  expect(isShareId("abc")).toBe(false);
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

const person = (traveler: string): Member => ({ uid: "u1", email: "x@example.com", verified: true, traveler, confirmed: true, at: "", version: "" });
test("accepted people are travelers on the trip", () => {
  const d = make(id), t = d.trips[0]!, there = shareChanges(make(), d)[0]!;
  expect(there.people).toEqual(["p1"]);
  expect(isOn(d, person("p1"), t)).toBe(true);
  expect(isOn(d, person("p2"), t)).toBe(false);
  expect(isOn(readShared(there.invite!), person("p2"))).toBe(false);
  admit(d, id, person("p1"));
  expect(t.travelers).toHaveLength(1);
  const m = person(newPerson(" Bo "));
  expect([memberName(d, m), isOn(d, m, t)]).toEqual(["Bo", false]);
  admit(d, id, m);
  admit(d, id, m);
  expect(t.travelers.map((x) => x.travelerId)).toEqual(["p1", "m-u1"]);
  expect([memberName(d, m), isOn(d, m, t)]).toEqual(["Bo", true]);
  expect(isOn(readShared(shareChanges(make(), d)[0]!.invite!), m)).toBe(true);
  admit(d, id, person("gone"));
  expect([t.travelers.length, memberName(d, person("gone"))]).toEqual([2, ""]);
});
