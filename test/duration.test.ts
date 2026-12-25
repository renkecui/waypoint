import { expect, it } from "vitest";
import { rideText } from "../src/calendar";
import { appData, trip } from "../src/validate";
import { calendarTab } from "../src/views/calendar";

const say = (from: string, to: string, depart: string, arrive: string, more = {}, over = {}) => {
  const t = trip({ title: "T", startDate: "2027-04-09", endDate: "2027-04-24", flights: [{ id: "f", groupKey: "out:a", label: "x", from, to, depart, arrive, ...more }], ...over });
  return Object.values(rideText(t, t.flights[0]!)).join(" | ");
};
it("gives full dates, and travel time across time zones", () => {
  expect(say("SEA", "ICN", "1:35 PM Fri", "5:30 PM Sat")).toBe("Fri 9 Apr, 1:35 PM | Sat 10 Apr, 5:30 PM | 11h 55m");
  expect(say("HKG", "IAH", "11:55 PM Sat", "8:45 AM Sun", { groupKey: "ret:a" })).toBe("Sat 24 Apr, 11:55 PM | Sun 25 Apr, 8:45 AM | 21h 50m");
  expect(say("Shanghai Hongqiao", "Nanjing South", "4/15 10:00", "4/15 11:00", { mode: "train", groupKey: "other" })).toContain("| 1h");
});
it("works without an arrival day", () => expect(say("SEA", "SFO", "Fri 11 PM", "1:10 AM")).toBe("Fri 9 Apr, 11:00 PM | 1:10 AM | 2h 10m"));
it("leaves out what it can't know, and keeps what was typed", () => {
  expect(say("SEA", "ICN", "Fri", "Sat")).toBe("Fri 9 Apr | Sat 10 Apr | ");
  expect(say("SEA", "XQX", "Fri 1 PM", "Sat 5 PM")).toBe("Fri 9 Apr, 1:00 PM | Sat 10 Apr, 5:00 PM | ");
  expect(say("SEA", "ICN", "early", "late")).toBe("early | late | ");
  expect(say("SEA", "ICN", "Fri 1 PM", "Sat 5 PM", {}, { startDate: "", endDate: "" })).toBe("Fri 1 PM | Sat 5 PM | ");
});
it("shows a hotel's dates and nights on the calendar's day card", () => {
  const d = appData({ trips: [{ title: "T", startDate: "2027-04-09", endDate: "2027-04-13", cities: [{ id: "s", name: "Seoul", nights: 3 }], hotels: [{ cityId: "s", name: "Inn", checkIn: "2027-04-10", checkOut: "2027-04-13" }] }] });
  expect(calendarTab(d, d.trips[0]!, "#/x", "2027-04-10")).toContain("Sat 10 Apr – Tue 13 Apr · 3 nights");
});
