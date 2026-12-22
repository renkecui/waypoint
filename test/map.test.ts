import { describe, expect, it } from "vitest";
import { CITIES } from "../src/data/places";
import { routeMap } from "../src/map";
import type { Trip } from "../src/model";

const trip = (names: string[]) =>
  ({ id: "t", cities: names.map((n) => ({ id: n, nights: 2, ...CITIES.find((c) => c.name === n)! })) }) as unknown as Trip;

describe("route map", () => {
  it("draws every built-in city without bad numbers, on phone and desktop", () => {
    for (const c of CITIES) for (const phone of [true, false]) {
      const svg = routeMap(trip([c.name]), phone);
      expect(svg).toContain("map-l");
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  it("escapes city names and skips cities without coordinates", () => {
    const t = trip(["Paris", "Rome"]);
    t.cities[0]!.name = "<img src=x>";
    t.cities[1]!.lat = undefined;
    const svg = routeMap(t, true);
    expect(svg).not.toContain("<img");
    expect(svg.match(/map-l/g)).toHaveLength(1);
  });
});
