import { describe, expect, it } from "vitest";
import { OTHER, picked, removeFlight, replaces, saveFlight, setBooked, toggleLock } from "../src/flights";
import { trip as clean } from "../src/validate";

const f = (id: string, groupKey: string, booked?: boolean) => ({ id, groupKey, label: id, from: "AAA", to: "BBB", depart: "", arrive: "", stops: 0, priceUsd: 1, bookOn: "", notes: "", booked });
const make = (...flights: ReturnType<typeof f>[]) => clean({ id: "t", title: "T", flights });

describe("flights", () => {
  it("picks a flight for its leg when it's booked, and keeps it on untick", () => {
    const t = make(f("a", "out:x"), f("b", "out:x"));
    setBooked(t, "a", true);
    expect(picked(t, "out:x")?.id).toBe("a");
    toggleLock(t, "a"); // booked flights stay picked
    expect(t.locks["out:x"]).toBe("a");
    setBooked(t, "a", false);
    expect(picked(t, "out:x")?.booked).toBeUndefined();
  });
  it("has one booked flight per leg", () => {
    const t = make(f("a", "out:x"), f("b", "out:x"));
    setBooked(t, "a", true);
    expect(replaces(t, t.flights[1]!)?.id).toBe("a");
    toggleLock(t, "b");
    expect(t.flights.map((x) => !!x.booked)).toEqual([false, false]);
    expect(t.locks["out:x"]).toBe("b");
  });
  it("lets several other flights be booked", () => {
    const t = make(f("a", OTHER), f("b", OTHER));
    setBooked(t, "a", true);
    setBooked(t, "b", true);
    expect(t.flights.every((x) => x.booked)).toBe(true);
    expect(t.locks).toEqual({});
  });
  it("moves a flight to another leg without leaving its old pick behind", () => {
    const t = make(f("a", "out:x"));
    setBooked(t, "a", true);
    saveFlight(t, f("a", "ret:x", true));
    expect(t.flights).toHaveLength(1);
    expect(t.locks).toEqual({ "out:x": null, "ret:x": "a" });
    removeFlight(t, "a");
    expect([t.flights.length, t.locks["ret:x"]]).toEqual([0, null]);
  });
  it("keeps only a real booked tick when loading", () => {
    expect(clean({ id: "t", flights: [{ id: "a", booked: true }, { id: "b", booked: "yes" }] }).flights.map((x) => x.booked)).toEqual([true, undefined]);
  });
});
