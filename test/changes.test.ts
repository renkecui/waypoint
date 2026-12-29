import { describe, expect, it } from "vitest";
import { lostBookings, put, removeTraveler } from "../src/changes";
import { brief } from "../src/edits";
import { pick, setBooked, toggleLock } from "../src/flights";
import { saveRide } from "../src/together";
import { appData } from "../src/validate";

const ride = (id: string, groupKey: string, more: object = {}) => ({ id, groupKey, label: "Delta", from: "IAH", to: "LIS", depart: "Mon 3/1 9:00 AM", arrive: "Mon 3/1 8:00 PM", priceUsd: 400, ...more });
const data = (flights: object[], more: object = {}) => appData({
  travelers: [{ id: "a", name: "Ada" }, { id: "b", name: "Bob" }],
  trips: [{ id: "t", title: "Lisbon", startDate: "2027-03-01", endDate: "2027-03-08", travelers: [{ travelerId: "a" }, { travelerId: "b" }], flights, ...more }],
});

describe("put", () => {
  it("replaces in place, else adds at the end asked for", () => {
    const l = [{ id: "1", n: 1 }, { id: "2", n: 2 }];
    put(l, { id: "1", n: 9 }, "first");
    put(l, { id: "3", n: 3 });
    put(l, { id: "0", n: 0 }, "first");
    expect(l.map((x) => x.n)).toEqual([0, 9, 2, 3]);
  });
});

it("deleting a traveler takes them off every trip, with their own flights and picks only", () => {
  const d = data([ride("f1", "out:a"), ride("f2", "out:b"), ride("f3", "ret:b"), ride("f4", "other")], { locks: { "out:a": "f1", "out:b": "f2" } });
  removeTraveler(d, "b");
  const t = d.trips[0]!;
  expect([d.travelers.map((x) => x.id), t.travelers.map((x) => x.travelerId), t.flights.map((x) => x.id)]).toEqual([["a"], ["a"], ["f1", "f4"]]);
  expect(t.locks).toEqual({ "out:a": "f1", "out:b": null });
});

describe("bookings a change would lose", () => {
  const lost = (...x: Parameters<typeof lostBookings>) => lostBookings(...x).map((l) => [l.flight.id, l.takenOff]);
  const t = () => data([ride("f1", "out:a", { booked: true }), ride("f2", "out:a", { label: "KLM", depart: "Mon 3/1 1:00 PM" })], { locks: { "out:a": "f1" } }).trips[0]!;
  it("finds a booked flight that another one replaces, and changes nothing itself", () => {
    const x = t(), before = structuredClone(x);
    expect(lost(x, "f2", (n) => setBooked(n, "f2", true))).toEqual([["f1", false]]);
    expect(lost(x, "f2", (n) => toggleLock(n, "f2"))).toEqual([["f1", false]]);
    expect(x).toEqual(before);
  });
  it("finds nothing when the flight itself is unticked or nothing booked is touched", () => {
    expect(lost(t(), "f1", (n) => setBooked(n, "f1", false))).toEqual([]);
    const x = t();
    x.flights[0]!.booked = undefined;
    expect(lost(x, "f2", (n) => pick(n, n.flights[1]!))).toEqual([]);
  });
  it("says when someone is taken off a flight they booked", () => {
    const x = data([ride("f1", "out:a", { booked: true }), ride("f2", "out:b", { booked: true })], { locks: { "out:a": "f1", "out:b": "f2" } }).trips[0]!;
    const { id: _, groupKey: __, who: ___, ...form } = x.flights[0]!;
    expect(lost(x, "f1", (n) => saveRide(n, "f1", form, "out", ["a"], () => "new"))).toEqual([["f2", true]]);
  });
  it("ignores a booked flight whose double stays", () => {
    const x = data([ride("f1", "other", { booked: true }), ride("f2", "other", { booked: true })]).trips[0]!;
    expect(lost(x, undefined, (n) => void n.flights.pop())).toEqual([]);
    expect(lost(x, undefined, (n) => void (n.flights = []))).toHaveLength(2);
  });
});

it("the chat doesn't see flights of someone taken off the trip", () => {
  const d = data([ride("f1", "out:b"), ride("f2", "out:a"), ride("f3", "other")], { travelers: [{ travelerId: "a" }] });
  const b = brief(d, d.trips[0]!);
  expect(b.trip.flights.map((f) => [b.ids.get(String(f.id)), f.leg])).toEqual([["f2", "Traveler 1's flight there"], ["f3", "between cities"]]);
  expect(d.trips[0]!.flights).toHaveLength(3); // kept in case they rejoin
});
