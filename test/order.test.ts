import { expect, test } from "vitest";
import { appData } from "../src/validate";
import { tripsList } from "../src/views/trips";

test("trips are listed by start date, shared ones among them and undated ones last", () => {
  const t = (title: string, startDate: string) => ({ title, startDate, endDate: startDate });
  const d = appData({ trips: [t("Undated", ""), t("Later", "2027-04-09"), t("Sooner", "2027-02-06")] });
  d.shared = [{ id: "s", title: "Shared", startDate: "2027-03-01", endDate: "2027-03-02" }] as typeof d.shared;
  expect([...tripsList(d).matchAll(/<h2>(\w+)<\/h2>/g)].map((m) => m[1])).toEqual(["Sooner", "Shared", "Later", "Undated"]);
  expect(d.trips.map((x) => x.title)).toEqual(["Undated", "Later", "Sooner"]);
});
