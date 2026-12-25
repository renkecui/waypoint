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
