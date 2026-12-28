import { describe, expect, it } from "vitest";
import { calendarBars, calendarFile, calendarSpan, toUtc, tripEvents } from "../src/calendar";
import { merge } from "../src/merge";
import type { FlightOption } from "../src/model";
import { newFeedCode, sharedCopy } from "../src/share";
import { appData, isFeedCode } from "../src/validate";
import { calendarLinks, calendarTab } from "../src/views/calendar";

const fl = (id: string, groupKey: string, from: string, to: string, depart: string, arrive: string, more: Partial<FlightOption> = {}) =>
  ({ id, groupKey, label: `Air ${id}`, from, to, depart, arrive, stops: 0, priceUsd: 4321, bookOn: "", notes: "SECRETNOTE", ...more });
const make = (over: object = {}) => {
  const d = appData({ travelers: [{ id: "A", name: "Ann", notes: "PREF" }, { id: "B", name: "Bo" }], trips: [{ id: "T", title: "Asia, twice; <b>", startDate: "2027-04-09", endDate: "2027-04-16", arriveOffsetDays: 1, created: "2026-12-01", notes: "TRIPNOTE",
    cities: [{ id: "s", name: "Seoul", nights: 3, plan: "Markets" }, { id: "h", name: "Hong Kong", nights: 2, plan: "" }], travelers: [{ travelerId: "A" }, { travelerId: "B" }],
    flights: [fl("1", "out:A", "SEA", "ICN", "Fri 12:55 AM", "Sat 5:15 AM"), fl("2", "out:B", "IAH", "ICN", "Fri 8:00 AM", "Sat 6:55 PM", { booked: true }), fl("3", "ret:A", "HKG", "IAH", "4/15 11:55 PM", "Fri 8:45 AM", { label: "Same" }), fl("4", "ret:B", "HKG", "IAH", "4/15 11:55 PM", "Fri 8:45 AM", { label: "Same" }), fl("5", "out:A", "SEA", "ICN", "Fri 1 PM", "")],
    locks: { "out:A": "1", "out:B": "2", "ret:A": "3", "ret:B": "4" },
    hotels: [{ id: "x", cityId: "s", name: "Inn", checkIn: "2027-04-10", checkOut: "2027-04-13", priceUsd: 987 }], ...over }] });
  return { d, t: d.trips[0]! };
};
const day = (d: ReturnType<typeof make>) => tripEvents(d.d, d.t).events.map((e) => `${e.day}${e.last === e.day ? "" : `..${e.last}`} ${e.kind}${e.out ? " out" : ""} ${e.title}`);

describe("trip events", () => {
  it("puts cities, picked flights and hotels on their days", () => {
    expect(day(make())).toEqual(["2027-04-09..2027-04-10 flight SEA → ICN", "2027-04-09..2027-04-10 flight IAH → ICN", "2027-04-10..2027-04-12 city Seoul", "2027-04-10 hotel Inn", "2027-04-13..2027-04-15 city Hong Kong", "2027-04-13 hotel out Inn", "2027-04-15..2027-04-16 flight HKG → IAH"]);
  });
  it("lists a shared flight once, and names people only when it's not everyone", () => {
    const { d, t } = make(), e = tripEvents(d, t).events.filter((x) => x.kind === "flight");
    expect(e.map((x) => x.who)).toEqual([["Ann"], ["Bo"], []]);
  });
  it("leaves out undecided hotels, and says which flights have no day", () => {
    const m = make({ hotels: [{ id: "x", cityId: "s", name: "Inn" }, { id: "y", cityId: "s", name: "Lodge" }], locks: { "out:A": "z" }, flights: [fl("z", "out:A", "SEA", "ICN", "", "")] });
    expect(day(m).filter((x) => /hotel/.test(x))).toEqual([]);
    expect(tripEvents(m.d, m.t).undated).toEqual(["SEA → ICN"]);
  });
  it("copes without dates, and with a mistyped year", () => {
    const a = make({ startDate: "", endDate: "" });
    expect(tripEvents(a.d, a.t).events).toEqual([]);
    expect(calendarTab(a.d, a.t, "#/x", "")).toContain("No dates yet");
    const b = make({ endDate: "9999-01-01" });
    expect(calendarSpan(b.t, [])[1]).toBe("2028-05-13");
  });
});

describe("calendar file", () => {
  const unfold = (s: string) => s.replace(/\r\n /g, "");
  it("converts local times to the right moment", () => {
    expect(new Date(toUtc("2027-04-09", 55, "America/Los_Angeles")).toISOString()).toBe("2027-04-09T07:55:00.000Z");
    expect(new Date(toUtc("2027-03-14", 210, "America/New_York")).toISOString()).toBe("2027-03-14T07:30:00.000Z"); // the clocks change that day
    expect(new Date(toUtc("2027-04-10", 0, "Asia/Kolkata")).toISOString()).toBe("2027-04-09T18:30:00.000Z");
  });
  it("has the flights in their zones and cities as whole days", () => {
    const { d, t } = make(), f = unfold(calendarFile(d, t));
    expect(f).toContain("DTSTART:20270409T075500Z\r\nDTEND:20270409T201500Z\r\nSUMMARY:✈️ SEA → ICN");
    expect(f).toContain("DTSTART:20270415T155500Z\r\nDTEND:20270416T134500Z");
    expect(f).toContain("DTSTART;VALUE=DATE:20270410\r\nDTEND;VALUE=DATE:20270413\r\nSUMMARY:📍 Seoul");
    expect(f).toContain("X-WR-CALNAME:Asia\\, twice\\; <b>");
  });
  it("works out the landing day when it isn't given", () => {
    const { d, t } = make({ flights: [fl("1", "out:A", "SEA", "ICN", "4/9 12:55 PM", "5:15 PM")], locks: { "out:A": "1" } });
    expect(calendarFile(d, t)).toContain("DTSTART:20270409T195500Z\r\nDTEND:20270410T081500Z");
  });
  it("keeps a flight on its day when the airport's zone isn't known", () => {
    const { d, t } = make({ flights: [fl("1", "out:A", "QQQ", "ICN", "4/9 1:05 PM", "")], locks: { "out:A": "1" } });
    expect(calendarFile(d, t)).toContain("DTSTART;VALUE=DATE:20270409\r\nDTEND;VALUE=DATE:20270410\r\nSUMMARY:✈️ QQQ → ICN\\, 1:05 PM");
  });
  it("leaves out prices, notes and preferences, and can't be broken out of", () => {
    const { d, t } = make({ cities: [{ id: "s", name: "Seoul\r\nEND:VCALENDAR\r\nX:1", nights: 3, plan: "a\nb" }] }), f = calendarFile(d, t);
    for (const x of ["4321", "987", "SECRETNOTE", "PREF", "TRIPNOTE"]) expect(f).not.toContain(x);
    expect(f.match(/^END:VCALENDAR/gm)).toHaveLength(1);
    for (const l of f.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(calendarFile(d, t)).toBe(f);
  });
});

describe("calendar links", () => {
  const c1 = newFeedCode(), c2 = newFeedCode();
  it("have long random codes that stay out of what others get", () => {
    expect(isFeedCode(c1) && c1 !== c2).toBe(true);
    const { d, t } = make();
    d.feeds = { T: c1 };
    expect(appData(d).feeds).toEqual({ T: c1 });
    expect(sharedCopy(d, t)).not.toContain(c1);
    expect(appData({ feeds: { T: "short", "a b": c1 } }).feeds).toBeUndefined();
  });
  it("merge one by one", () => {
    const f = (feeds?: Record<string, string>) => ({ ...appData({}), feeds });
    expect(merge(f(), f({ a: c1 }), f({ b: c2 })).feeds).toEqual({ a: c1, b: c2 });
    expect(merge(f({ a: c1, b: c2 }), f({ a: c1 }), f({ a: c1, b: c2 })).feeds).toEqual({ a: c1 });
    expect(merge(f({ a: c1 }), f({ a: c1 }), f()).feeds).toBeUndefined();
  });
  it("open in Google and Apple Calendar", () => {
    const l = calendarLinks("https://h.test/cal/x.ics");
    expect(l.apple).toBe("webcal://h.test/cal/x.ics");
    expect(l.google).toBe("https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fh.test%2Fcal%2Fx.ics");
  });
  it("escape what they show", () => {
    const { d, t } = make({ cities: [{ id: "s", name: "<img src=x>", nights: 3, plan: "<i>" }] });
    expect(calendarTab(d, t, "#/x", "2027-04-10")).not.toMatch(/<img|<i>\s*<\/p/);
  });
});

describe("bars on the page", () => {
  const bars = (over: object) => { const { d, t } = make({ flights: [], ...over }); return calendarBars(tripEvents(d, t).events).map((e) => `${e.title} ${e.halfStart ? "half " : ""}${e.day.slice(8)}-${e.last.slice(8)}${e.halfEnd ? " half" : ""}`); };
  it("shares the day between two cities, and runs hotels from check-in to check-out", () => {
    expect(bars({})).toEqual(["Seoul 10-13 half", "Inn 10-13", "Hong Kong half 13-15"]);
  });
  it("shares the day between two hotels, but not between rooms on the same dates", () => {
    const h = (id: string, checkIn: string, checkOut: string) => ({ id, cityId: "s", name: id, checkIn, checkOut, booked: true });
    expect(bars({ cities: [{ id: "s", name: "Seoul", nights: 5 }], hotels: [h("A", "2027-04-10", "2027-04-12"), h("B", "2027-04-12", "2027-04-15"), h("C", "2027-04-12", "2027-04-15")] })).toEqual(["Seoul 10-15", "A 10-12 half", "B half 12-15", "C half 12-15"]);
  });
  it("opens on day 1, or on today during the trip", () => {
    const { d, t } = make(), on = (now: string, picked = "") => calendarTab(d, t, "#/x", picked, false, now).match(/data-day="([^"]+)" aria-pressed="true"/)![1];
    expect(["2026-12-28", "2027-04-09", "2027-04-12", "2027-04-16", "2027-04-17"].map((x) => on(x))).toEqual(["2027-04-09", "2027-04-09", "2027-04-12", "2027-04-16", "2027-04-09"]);
    expect(on("2027-04-12", "2027-04-14")).toBe("2027-04-14");
  });
  it("names both cities and the hotel on a shared day", () => {
    const { d, t } = make(), card = (day: string) => calendarTab(d, t, "#/x", day).split('class="card cal-day"')[1]!;
    expect(card("2027-04-13")).toMatch(/Seoul[\s\S]*Hong Kong[\s\S]*Check out/);
    expect(card("2027-04-11")).toContain("Staying");
    expect(calendarFile(d, t)).toContain("Check out: Inn");
  });
});
