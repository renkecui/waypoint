import { expect, test } from "vitest";
import { costLines, shareOf, sum } from "../src/costs";
import { breaksRule } from "../src/flights";
import { appData, trip } from "../src/validate";
import { costsTab } from "../src/views/costs";

const make = (t: object) => trip({ id: "t", title: "T", startDate: "2027-04-09", endDate: "2027-04-14", arriveOffsetDays: 1, travelers: [{ travelerId: "a" }, { travelerId: "b" }],
  cities: [{ id: "s", name: "Seoul", nights: 2 }, { id: "c", name: "Shanghai", nights: 2 }], ...t });
const hotel = (id: string, cityId: string, priceUsd: number, more = {}) => ({ id, cityId, name: id, priceUsd, ...more });

test("counts picked flights, not the other options", () => {
  const t = make({ flights: [{ id: "x", groupKey: "out:a", label: "x", priceUsd: 500, depart: "Fri" }, { id: "y", groupKey: "out:a", label: "y", priceUsd: 700 }], locks: { "out:a": "x" } });
  expect(costLines(t).lines).toMatchObject([{ title: "x", usd: 500, who: ["a"], date: "2027-04-09", booked: false }]);
});
test("tickets are per person and hotels are split", () => {
  const t = make({ flights: [{ id: "x", groupKey: "other", label: "train", mode: "train", priceUsd: 30, depart: "4/12" }, { id: "y", groupKey: "other", label: "solo", priceUsd: 80, who: ["b"] }], hotels: [hotel("h", "s", 200, { booked: true })] });
  const { lines } = costLines(t);
  expect(sum(lines)).toBe(60 + 80 + 200);
  expect([sum(shareOf(lines, "a")), sum(shareOf(lines, "b"))]).toEqual([130, 210]);
  expect(lines.map((l) => [l.title, l.date])).toEqual([["h", "2027-04-10"], ["train", "2027-04-12"], ["solo", ""]]);
});
test("hotel alternatives aren't added up", () => {
  const two = make({ hotels: [hotel("h1", "s", 100), hotel("h2", "s", 200), hotel("h3", "c", 50)] });
  expect(costLines(two)).toMatchObject({ lines: [{ title: "h3" }], undecided: ["Seoul"] });
  two.hotels[1]!.booked = true;
  expect(costLines(two).lines.map((l) => l.title)).toEqual(["h2", "h3"]);
  expect(costLines(two).undecided).toEqual([]);
});
test("a cost for someone who left the trip isn't put on the others", () => {
  const { lines } = costLines(make({ hotels: [hotel("h", "s", 100, { booked: true, who: ["gone"] })] }));
  expect([sum(lines), sum(shareOf(lines, "a"))]).toEqual([100, 0]);
});
test("booked flights aren't held to the price limits", () => {
  const f = { id: "x", groupKey: "out:a", label: "x", priceUsd: 900 };
  const t = make({ flights: [f, { ...f, id: "y", booked: true }] });
  expect(t.flights.map((x) => breaksRule(t, x))).toEqual([true, false]);
});
test("lists three costs, then ten more at a time, with the full total throughout", () => {
  const d = (n: number) => appData({ travelers: [{ id: "a", name: "Ann" }], trips: [{ title: "T", startDate: "2027-04-09", endDate: "2027-04-14", travelers: [{ travelerId: "a" }], flights: Array.from({ length: n }, (_, i) => ({ id: `f${i}`, groupKey: "other", label: `Ride${i}`, priceUsd: 10, depart: "4/12" })) }] });
  const see = (n: number, extra?: number) => {
    const x = d(n), html = costsTab(x, x.trips[0]!, "", extra);
    expect(html).toContain(`<th scope="row" colspan="2">Total</th><td class="n" colspan="2">$${n * 10}.00`);
    return [html.match(/<b>Ride/g)!.length, html.includes(">Show more<"), html.includes(">Collapse<")];
  };
  expect(see(3)).toEqual([3, false, false]);
  expect(see(15)).toEqual([3, true, false]);
  expect(see(15, 10)).toEqual([13, true, true]);
  expect(see(15, 20)).toEqual([15, false, true]);
  expect(see(15, NaN)).toEqual([3, true, false]);
});
