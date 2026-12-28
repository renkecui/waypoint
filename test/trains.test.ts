import { expect, test } from "vitest";
import { sampleData } from "../src/data/sample";
import { breaksRule, OTHER } from "../src/flights";
import { appData, trip } from "../src/validate";
import { flightsTab } from "../src/views/trips";

const make = (f: object) => trip({ title: "T", budget: { capPerTicketUsd: 100, maxConnections: 0 }, flights: [{ id: "f", groupKey: OTHER, label: "G7", from: "Nanjing South", to: "Shanghai", stops: 1, priceUsd: 200, ...f }] });

test("trains keep station names, flights keep airport codes", () => {
  expect(make({ mode: "train" }).flights[0]).toMatchObject({ mode: "train", from: "Nanjing South", to: "Shanghai" });
  expect(make({}).flights[0]).toMatchObject({ mode: undefined, from: "NAN", to: "SHA" });
  expect(make({ mode: "boat" }).flights[0]!.mode).toBeUndefined();
});
test("flight limits don't apply to trains", () => {
  const [a, b] = [make({ mode: "train" }), make({})];
  expect([breaksRule(a, a.flights[0]!), breaksRule(b, b.flights[0]!)]).toEqual([false, true]);
});
test("trains are listed with the flights", () => {
  globalThis.sessionStorage ??= { getItem: () => null } as unknown as Storage;
  const d = appData(sampleData()), html = flightsTab(d, d.trips[0]!);
  expect(html).toContain("High-speed rail");
  expect(html).toContain("Korean Air nonstop");
  expect(html).toContain('class="train"');
});
test("flights and trains are in one list, by departure", () => {
  globalThis.sessionStorage ??= { getItem: () => null } as unknown as Storage;
  const x = (id: string, groupKey: string, from: string, to: string, depart: string, mode?: string) => ({ id, groupKey, label: id, from, to, depart, mode, priceUsd: 1 });
  const d = appData({ travelers: [{ id: "A", name: "Ann" }], trips: [{ title: "T", startDate: "2027-04-09", endDate: "2027-04-24", travelers: [{ travelerId: "A", departFrom: "SEA", returnTo: "IAH" }], cities: [{ name: "Seoul", nights: 3 }],
    flights: [x("late", OTHER, "Nanjing", "Huangshan", "4/17 9 AM", "train"), x("undated", OTHER, "Xian", "Wuhan", "", "train"), x("home", "ret:A", "HKG", "IAH", "4/24 11 PM"), x("hop", OTHER, "ICN", "PVG", "4/14 6 PM"), x("early", OTHER, "Shanghai", "Nanjing", "4/14 8 AM", "train"), x("there", "out:A", "SEA", "ICN", "4/9 1 PM")] }] });
  const html = flightsTab(d, d.trips[0]!), order = [...html.slice(html.indexOf('class="groups"')).matchAll(/class="br[^>]*data-flight="(\w+)"/g)].map((m) => m[1]);
  expect(order).toEqual(["there", "early", "hop", "late", "home", "undated"]);
  expect(html).not.toContain("Other flights and trains");
});
