import { describe, expect, it } from "vitest";
import { trip } from "../src/validate";
import { cityStays } from "../src/hotels";
import { tripDays } from "../src/views/trips";

const base = { title: "T", startDate: "2027-04-09", endDate: "2027-04-24", cities: [{ name: "Seoul", nights: 4 }, { name: "Shanghai", nights: 10 }] };
const dates = (t: object) => cityStays(trip({ ...t })).map((s) => [s.a, s.b]);

describe("city dates", () => {
  it("start a day later after an overnight flight, without changing the trip length", () => {
    const t = { ...base, arriveOffsetDays: 1 };
    expect(dates(t)).toEqual([["2027-04-10", "2027-04-14"], ["2027-04-14", "2027-04-24"]]);
    expect(tripDays(trip(t))).toBe(16);
  });

  it("keep trips saved before this setting unchanged", () => {
    expect(trip({ ...base }).arriveOffsetDays).toBe(0);
    expect(dates(base)[0]).toEqual(["2027-04-09", "2027-04-13"]);
  });

  it("stay blank when the trip has no dates", () => {
    expect(dates({ ...base, startDate: "", arriveOffsetDays: 1 })[0]).toEqual(["", ""]);
  });
});
