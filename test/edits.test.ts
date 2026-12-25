import { describe, expect, it } from "vitest";
import { applyEdits, brief, differences } from "../src/edits";
import { appData } from "../src/validate";

const make = () => appData({
  travelers: [{ id: "A", name: "Alex Doe", notes: "secret pref", accounts: [{ id: "x", programId: "as", balance: 98765, memberNumber: "MN123" }] }, { id: "S", name: "Sam" }, { id: "Z", name: "Zoe" }],
  trips: [{ id: "T", title: "Alex's trip", startDate: "2027-04-09", endDate: "2027-04-20", arriveOffsetDays: 1, notes: "secret note", shareId: "abc234",
    cities: [{ id: "ca", name: "Tokyo", nights: 4, plan: "Food with Alex" }, { id: "cb", name: "Kyoto", nights: 3 }, { id: "cc", name: "Osaka", nights: 3 }],
    travelers: [{ travelerId: "A", departFrom: "SEA", returnTo: "SEA" }, { travelerId: "S", departFrom: "IAH", returnTo: "IAH" }],
    flights: [
      { id: "fa", groupKey: "out:A", label: "Delta", from: "SEA", to: "HND", depart: "Fri 1 PM", priceUsd: 500, notes: "secret flight", bookOn: "secret site" },
      { id: "fb", groupKey: "out:A", label: "ANA", from: "SEA", to: "HND", priceUsd: 600 },
      { id: "fc", groupKey: "ret:S", label: "United", from: "KIX", to: "IAH", priceUsd: 700 }],
    locks: { "out:A": "fa" }, hotels: [{ id: "ha", cityId: "ca", name: "Harbor", checkIn: "2027-04-10", checkOut: "2027-04-14", priceUsd: 400 }],
    todos: [{ id: "ta", text: "Ask Zoe at zoe@mail.test" }] }] });
const run = (changes: unknown, said = "please") => {
  const d = make(), t = d.trips[0]!, before = JSON.stringify(t), b = brief(d, t), after = applyEdits(t, changes, b, said);
  expect(JSON.stringify(t)).toBe(before); // never touches the original
  return { after, lines: differences(d, t, after).map((x) => `${x.kind}: ${x.text}`) };
};

describe("what the helper sees", () => {
  const d = make(), b = brief(d, d.trips[0]!), sent = JSON.stringify(b.trip);
  it("has no names, emails, points, notes or real ids", () => {
    for (const x of ["Alex", "Doe", "Sam", "Zoe", "@", "secret", "98765", "MN123", "abc234", '"ca"', '"fa"']) expect(sent).not.toContain(x);
    expect(b.hide("alex and SAM, not Samurai or Zoes")).toBe("Traveler 1 and Traveler 2, not Samurai or Zoes");
  });
  it("turns stand-ins back", () => expect(b.show(b.hide("Ask Zoe at zoe@mail.test, Sam's idea"))).toBe("Ask Zoe at zoe@mail.test, Sam's idea"));
});

describe("applying suggestions", () => {
  it("changes nights, cities and order", () => {
    const r = run([{ do: "set_city", city: "c1", nights: 5 }, { do: "add_city", name: "Kobe", nights: 1, after: "c3" }, { do: "remove_city", city: "c2" }]);
    expect(r.after.cities.map((c) => c.name + c.nights)).toEqual(["Tokyo5", "Osaka3", "Kobe1"]);
    expect(r.lines).toEqual(["remove: Kyoto, 3 nights", "change: Tokyo: 4 nights → 5 nights", "add: Kobe, 1 night, after Osaka"]);
    expect(run([{ do: "order_cities", cities: ["c3", "c1", "c2"] }]).lines).toEqual(["change: Order: Osaka → Tokyo → Kyoto"]);
    expect(run([{ do: "add_city", name: "Kobe", nights: 1, after: "start" }, { do: "order_cities", cities: ["c1", "c2", "c3"] }]).after.cities.map((c) => c.name)).toEqual(["Kobe", "Tokyo", "Kyoto", "Osaka"]);
  });
  it("copes with ids made up for new cities", () => {
    expect(run([{ do: "add_city", name: "Kobe", nights: 1, after: "start" }, { do: "order_cities", cities: ["c0", "c1", "c2", "c3"] }]).after.cities.map((c) => c.name)).toEqual(["Kobe", "Tokyo", "Kyoto", "Osaka"]);
    expect(() => run([{ do: "order_cities", cities: ["c0", "c1", "c2", "c3"] }])).toThrow();
  });
  it("leaves the return alone when only leaving changes", () => {
    const both = [{ do: "set_trip", start: "2027-04-08", end: "2027-04-19" }];
    expect(run(both, "We leave on the 8th now").after.endDate).toBe("2027-04-20");
    for (const s of ["Move the trip a day earlier", "Leave the 8th and come back the 19th"]) expect(run(both, s).after.endDate).toBe("2027-04-19");
  });
  it("places known cities on the map", () => expect(run([{ do: "add_city", name: "seoul", nights: 1 }]).after.cities[3]).toMatchObject({ name: "Seoul", lat: expect.any(Number) }));
  it("ignores values that were already there, stand-in names included", () => {
    expect(run([{ do: "set_trip", title: "Traveler 1's trip", start: "2027-04-09", max_price: 700 }, { do: "set_city", city: "c1", nights: 4, plan: "Food with Traveler 1" }]).lines).toEqual([]);
  });
  it("keeps names in rewritten text", () => expect(run([{ do: "set_city", city: "c1", plan: "Food with Traveler 1, sumo with Traveler 2" }]).after.cities[0]!.plan).toBe("Food with Alex Doe, sumo with Sam"));
  it("moves dates, but not flights", () => {
    const r = run([{ do: "set_trip", start: "2027-04-16", end: "2027-04-27" }]);
    expect([r.after.startDate, r.after.endDate, r.after.flights[0]!.depart]).toEqual(["2027-04-16", "2027-04-27", "Fri 1 PM"]);
    expect(r.lines[1]).toContain("keep their own dates");
  });
  it("gives dates to a trip that only had a length", () => {
    const d = appData({ trips: [{ id: "T", title: "T", durationDays: 5 }] }), t = d.trips[0]!;
    expect(applyEdits(t, [{ do: "set_trip", start: "2027-05-01" }], brief(d, t), "")).toMatchObject({ startDate: "2027-05-01", endDate: "2027-05-05" });
  });
  it("locks one flight per leg", () => {
    const r = run([{ do: "set_flight", flight: "f2", locked: true }]);
    expect(r.after.locks["out:A"]).toBe("fb");
    expect(r.lines).toEqual(["change: Delta, SEA → HND, Alex Doe's way there, Fri 1 PM: no longer locked in", "change: ANA, SEA → HND, Alex Doe's way there: locked in"]);
  });
  it("marks things booked only when the person said so", () => {
    expect(run([{ do: "set_flight", flight: "f1", booked: true }], "go with Delta").lines).toEqual([]);
    expect(run([{ do: "set_flight", flight: "f1", booked: true }], "I booked Delta").after.flights[0]!.booked).toBe(true);
    expect(run([{ do: "set_hotel", hotel: "h1", booked: true }], "I like Harbor").lines).toEqual([]);
  });
  it("unlocks a flight only when asked to", () => {
    expect(run([{ do: "set_flight", flight: "f1", locked: false }], "Sam booked United").lines).toEqual([]);
    expect(run([{ do: "set_flight", flight: "f1", locked: false }], "Unlock the Delta flight").after.locks["out:A"]).toBeNull();
  });
  it("deletes a flight only when asked to", () => {
    expect(run([{ do: "remove_flight", flight: "f1" }], "switch to ANA").after.flights).toHaveLength(3);
    expect(run([{ do: "remove_flight", flight: "f1" }], "delete the Delta one").lines[0]).toBe("remove: Delta, SEA → HND, Alex Doe's way there, Fri 1 PM");
  });
  it("adds flights, trains, hotels and to-dos", () => {
    const r = run([{ do: "add_flight", traveler: "p2", way: "out", airline: "EVA", from: "iah", to: "NRT", price: 650, stops: 1 }, { do: "add_flight", mode: "train", way: "other", airline: "Nozomi", from: "Tokyo", to: "Kyoto" },
      { do: "add_hotel", city: "c2", name: "Ryokan", check_in: "2027-04-14", check_out: "2027-04-17", price: 300 }, { do: "add_todo", text: "Call Traveler 2" }]);
    expect(r.after.flights.slice(3)).toMatchObject([{ groupKey: "out:S", from: "IAH" }, { groupKey: "other", mode: "train", from: "Tokyo" }]);
    expect(r.lines).toEqual(["add: EVA, IAH → NRT, Sam's way there, $650, 1 stop", "add: Nozomi, Tokyo → Kyoto, no price", expect.stringContaining("add: Ryokan, Kyoto, "), "add: To-do: Call Sam"]);
  });
  it("warns when the nights don't fit", () => expect(run([{ do: "set_city", city: "c1", nights: 9 }]).lines[1]).toBe("note: That's 15 nights in cities, but the dates have room for 10."));
  it("refuses anything that doesn't make sense, whole", () => {
    const bad: unknown[] = ["x", null, [null], [{ do: "delete_trip" }], [{ do: "set_city", city: "c9", nights: 1 }], [{ do: "set_city", city: "f1", nights: 1 }], [{ do: "set_city", city: "c1", nights: -1 }], [{ do: "set_city", city: "c1", nights: 1.5 }],
      [{ do: "set_city", city: "c1", nights: "5" }], [{ do: "set_trip", start: "2027-02-30" }], [{ do: "set_trip", start: "2027-04-16 Fri" }], [{ do: "set_trip", start: "2028-01-01" }], [{ do: "order_cities", cities: ["c1", "c2"] }],
      [{ do: "order_cities", cities: ["c1", "c1", "c2"] }], [{ do: "add_flight", way: "out", airline: "X" }], [{ do: "add_flight", way: "up" }], [{ do: "add_flight", airline: "X", from: "Tokyo" }], [{ do: "add_todo", text: "" }],
      [{ do: "set_trip", title: { a: 1 } }], [{ do: "add_hotel", name: "No city" }], [{ do: "set_hotel", hotel: "h1", check_out: "2027-04-09" }], [{ do: "remove_city", city: "c1" }, { do: "set_city", city: "c1", nights: 1 }], [{ do: "set_city", city: "__proto__", nights: 2 }]];
    for (const c of bad) expect(() => run(c), JSON.stringify(c)).toThrow();
  });
});
