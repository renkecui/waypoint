import { describe, expect, it } from "vitest";
import { byDeparture, departure, legTime, OTHER, picked, removeFlight, replaces, saveFlight, setBooked, toggleLock } from "../src/flights";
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

describe("departure order", () => {
  const t = clean({ id: "t", startDate: "2027-04-09", endDate: "2027-04-24" }); // Friday to Saturday
  const at = (groupKey: string, depart: string) => new Date(departure(t, { groupKey, depart }) * 6e4).toISOString().slice(0, 16);
  it("reads the ways people write a time", () => {
    for (const s of ["Fri 12:55 AM", "12:55 AM Fri", "Fri 4/9 12:55 AM", "Apr 9 12:55am", "9 Apr 00:55", "2027-04-09 00:55"]) expect(at("out:x", s)).toBe("2027-04-09T00:55");
    expect(at("out:x", "Fri 1 PM")).toBe("2027-04-09T13:00");
    expect(at("out:x", "Thu 1:00 AM")).toBe("2027-04-08T01:00");
  });
  it("places weekdays by leg", () => {
    expect(at("ret:x", "11:55 PM Sat")).toBe("2027-04-24T23:55");
    expect(at("ret:x", "Sun 8:00 AM")).toBe("2027-04-25T08:00");
    expect(at(OTHER, "Sat 9:00 AM")).toBe("2027-04-10T09:00");
  });
  it("picks the right year around New Year", () => {
    const ny = clean({ id: "n", startDate: "2027-12-28", endDate: "2028-01-05" });
    expect(new Date(departure(ny, { groupKey: "ret:x", depart: "1/5 9:00 AM" }) * 6e4).toISOString()).toContain("2028-01-05T09:00");
  });
  it("sorts by time, then no time, then no day; same time by price", () => {
    const o = (id: string, depart: string, priceUsd = 1) => ({ ...f(id, "out:x"), depart, priceUsd });
    const l = [o("none", ""), o("day", "Fri"), o("pm", "1:35 PM Fri"), o("dear", "12:55 AM Fri", 9), o("cheap", "Fri 12:55 AM", 5), o("thu", "7:00 AM Thu")];
    expect(l.sort(byDeparture(t)).map((x) => x.id)).toEqual(["thu", "cheap", "dear", "pm", "day", "none"]);
  });
  it("places a leg by its picked flight, and empty legs at the ends of the trip", () => {
    const x = clean({ ...t, flights: [{ ...f("a", "out:x"), depart: "Thu 1 AM" }, { ...f("b", "out:x"), depart: "Fri 1 AM" }], locks: { "out:x": "b" } });
    expect(legTime(x, "out:x")).toBe(departure(x, { groupKey: "out:x", depart: "4/9 1 AM" }));
    expect(legTime(x, "out:y")).toBeLessThan(legTime(x, "ret:x"));
  });
});
