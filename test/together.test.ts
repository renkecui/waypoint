import { describe, expect, it } from "vitest";
import { sampleData } from "../src/data/sample";
import { OTHER, picked, setBooked } from "../src/flights";
import type { FlightOption } from "../src/model";
import { bookRide, companions, crewOf, joined, lockedWith, lockRide, saveRide } from "../src/together";
import { tripEvents } from "../src/calendar";
import { costLines, sum } from "../src/costs";
import { ridesFor } from "../src/places";
import { appData, trip as clean } from "../src/validate";
import { flightsTab } from "../src/views/trips";

const f = (id: string, groupKey: string, more: Partial<FlightOption> = {}) => ({ id, groupKey, label: "ANA", from: "HKG", to: "IAH", depart: "Sat 4/24 11:55 PM", arrive: "Sun 8:45 AM", stops: 1, priceUsd: 500, bookOn: "", notes: "", ...more });
const make = (flights: object[], locks: object = {}) => clean({ id: "t", title: "T", startDate: "2027-04-09", endDate: "2027-04-24", travelers: [{ travelerId: "a" }, { travelerId: "b" }, { travelerId: "c" }], flights, locks });
const form = (x: FlightOption, more: Partial<FlightOption> = {}) => { const { id, groupKey, who, ...rest } = { ...x, ...more }; return rest; };
let n = 0;
const uid = () => `new${++n}`;
const ab = () => make([f("1", "ret:a"), f("2", "ret:b", { label: "ANA via Tokyo", depart: "11:55 PM Sat", priceUsd: 600 }), f("3", "ret:b", { label: "EVA", depart: "Sat 3 PM" })], { "ret:a": "1", "ret:b": "2" });

describe("traveling together", () => {
  it("joins picked entries for the same departure, however they were typed", () => {
    const t = ab();
    expect(companions(t, t.flights[1]!).map((x) => x.id)).toEqual(["2", "1"]);
    expect(joined(t, t.flights).map((r) => r.map((x) => x.id))).toEqual([["1", "2"], ["3"]]);
    t.locks["ret:b"] = "3";
    expect(companions(t, t.flights[0]!)).toHaveLength(1); // an option isn't a plan
    expect(companions(make([f("1", "ret:a"), f("2", "out:b")], { "ret:a": "1", "out:b": "2" }), t.flights[0]!)).toHaveLength(1);
  });
  it("changes only what was edited, and keeps each one's price", () => {
    const t = ab(), x = t.flights[0]!;
    saveRide(t, "1", form(x, { arrive: "Sun 9:00 AM", booked: true }), "ret", ["a", "b"], uid);
    expect(t.flights.slice(0, 2).map((y) => [y.id, y.arrive, y.priceUsd, y.booked])).toEqual([["1", "Sun 9:00 AM", 500, true], ["2", "Sun 9:00 AM", 600, true]]);
  });
  it("adds a traveler, and takes one off", () => {
    const t = ab();
    saveRide(t, "1", form(t.flights[0]!), "ret", ["a", "b", "c"], uid);
    expect(crewOf(t, companions(t, picked(t, "ret:c")!))).toEqual(["a", "b", "c"]);
    saveRide(t, "1", form(t.flights[0]!), "ret", ["a", "c"], uid);
    expect(picked(t, "ret:b")).toBeUndefined();
    expect(t.flights.filter((x) => x.groupKey === "ret:b").map((x) => x.id)).toEqual(["3"]);
    saveRide(t, "1", form(t.flights[0]!), "ret", ["c"], uid); // the one it was opened from
    expect(t.flights.find((x) => x.id === "1")).toBeUndefined();
    expect(picked(t, "ret:c")).toBeDefined();
  });
  it("uses the option someone already has", () => {
    const t = ab();
    t.locks["ret:b"] = "3";
    saveRide(t, "1", form(t.flights[0]!), "ret", ["a", "b"], uid);
    expect([t.flights.length, t.locks["ret:b"], t.flights.find((x) => x.id === "2")!.priceUsd]).toEqual([3, "2", 600]);
  });
  it("changes who's on a ride in between, and moves rides both ways", () => {
    const t = make([f("x", OTHER)]), x = () => t.flights[0]!;
    saveRide(t, "x", form(x()), OTHER, ["a", "c"], uid);
    expect(x().who).toEqual(["a", "c"]);
    saveRide(t, "x", form(x()), OTHER, ["a", "b", "c"], uid);
    expect(x().who).toBeUndefined();
    saveRide(t, "x", form(x()), "ret", ["a", "b"], uid);
    expect(t.flights.map((y) => [y.groupKey, y.who])).toEqual([["ret:a", undefined], ["ret:b", undefined]]);
    expect(crewOf(t, companions(t, picked(t, "ret:a")!))).toEqual(["a", "b"]);
    saveRide(t, "x", form(x()), OTHER, ["b"], uid);
    expect(t.flights.map((y) => [y.groupKey, y.who])).toEqual([[OTHER, ["b"]]]);
    expect(Object.values(t.locks).filter(Boolean)).toEqual([]);
  });
  it("shows a ride that was added twice once, charges once, and tidies it up on saving", () => {
    const t = make([f("x", OTHER), f("y", OTHER), f("z", OTHER, { label: "Bus", depart: "" })]);
    expect(joined(t, t.flights).map((r) => r.map((x) => x.id))).toEqual([["x", "y"], ["z"]]);
    expect(sum(costLines(t).lines)).toBe(3000); // two rides, three people
    bookRide(t, t.flights[1]!, true);
    expect(t.flights.map((x) => !!x.booked)).toEqual([true, true, false]);
    saveRide(t, "y", form(t.flights[1]!, { priceUsd: 40 }), OTHER, ["a", "b"], uid);
    expect(t.flights.map((x) => [x.id, x.priceUsd, x.who])).toEqual([["y", 40, ["a", "b"]], ["z", 500, undefined]]);
    expect(companions(make([f("x", OTHER), f("y", OTHER, { priceUsd: 1 })]), f("x", OTHER) as FlightOption)).toHaveLength(1);
  });
  it("saves a new one for each traveler", () => {
    const t = make([]);
    saveRide(t, undefined, form(f("", "") as FlightOption, { booked: true }), "out", ["a", "b"], uid);
    expect(t.flights.map((x) => [x.groupKey, x.booked, picked(t, x.groupKey) === x])).toEqual([["out:a", true, true], ["out:b", true, true]]);
  });
  it("books and locks everyone on it, but not someone with another flight", () => {
    const t = ab();
    bookRide(t, t.flights[0]!, true);
    expect(t.flights.map((x) => !!x.booked)).toEqual([true, true, false]);
    bookRide(t, t.flights[0]!, false);
    lockRide(t, t.flights[0]!);
    expect([t.locks["ret:a"], t.locks["ret:b"]]).toEqual([null, null]);
    t.locks["ret:b"] = "3";
    expect(lockedWith(t, t.flights[0]!).map((x) => x.id)).toEqual(["1"]);
  });
  it("leaves the costs as they are, and is one entry in the calendar and city page", () => {
    const d = appData(sampleData()), t = d.trips[0]!, [a, b] = t.travelers.map((x) => x.travelerId);
    const mine = t.flights.filter((x) => x.label.startsWith("ANA"));
    mine.forEach((x) => setBooked(t, x.id, true));
    expect(sum(costLines(t).lines.filter((l) => l.title.startsWith("ANA")))).toBe(1012);
    expect(tripEvents(d, t).events.filter((e) => e.detail.startsWith("ANA"))).toMatchObject([{ together: true, booked: true }]);
    expect(ridesFor(t, t.cities[t.cities.length - 1]!).find((r) => r.f.label.startsWith("ANA"))).toMatchObject({ who: [a, b], booked: true });
    globalThis.sessionStorage ??= { getItem: () => null } as unknown as Storage;
    const html = flightsTab(d, t);
    expect(html.match(/<article class="tk"/g)).toHaveLength(Object.values(t.locks).filter(Boolean).length - 1);
    expect(html).toContain("$1,012 for 2");
    setBooked(t, mine[1]!.id, false);
    expect(flightsTab(d, t)).toContain("Booked for Alex (sample) only");
  });
});
