import { describe, expect, it } from "vitest";
import { sampleData } from "../src/data/sample";
import { bookedNights, nightsOf, saveHotel } from "../src/hotels";
import { readShared, sharedCopy } from "../src/share";
import { appData, trip } from "../src/validate";
import { hotelsTab } from "../src/views/hotels";

const make = (hotels: object[], t: object = {}) =>
  trip({ id: "t", title: "T", startDate: "2027-04-09", endDate: "2027-04-14", arriveOffsetDays: 1, cities: [{ id: "a", name: "Seoul", nights: 3 }, { id: "b", name: "Shanghai", nights: 1 }],
    hotels: hotels.map((h, i) => ({ id: `h${i}`, cityId: "a", name: `Hotel ${i}`, ...h })), ...t });
const stay = (checkIn: string, checkOut: string, booked = true) => ({ checkIn, checkOut, booked });

describe("booked nights", () => {
  it("count each booked night in the city once", () => {
    expect(bookedNights(make([stay("2027-04-10", "2027-04-12"), stay("2027-04-11", "2027-04-13")]), "a")).toBe(3);
    expect(bookedNights(make([stay("2027-04-10", "2027-04-12"), stay("2027-04-10", "2027-04-12")]), "a")).toBe(2);
  });
  it("leave out options that aren't booked and nights outside the visit", () => {
    expect(bookedNights(make([stay("2027-04-10", "2027-04-13", false)]), "a")).toBe(0);
    expect(bookedNights(make([stay("2027-04-08", "2027-04-11")]), "a")).toBe(1);
    expect(bookedNights(make([stay("2027-04-10", "2027-04-13")]), "b")).toBe(0);
  });
  it("work without dates on the hotel or the trip", () => {
    expect(bookedNights(make([stay("", "")]), "a")).toBe(3);
    expect(bookedNights(make([stay("2027-04-10", "2027-04-12")], { startDate: "", endDate: "" }), "a")).toBe(2);
  });
});

describe("hotel data", () => {
  it("is empty on trips saved before hotels existed", () => expect(trip({ title: "Old" }).hotels).toEqual([]));
  it("is cleaned when loaded", () => {
    const h = make([{ name: "x".repeat(500), checkIn: "soon", priceUsd: -5, booked: "yes" }]).hotels[0]!;
    expect([h.name.length, h.checkIn, h.priceUsd, h.booked, nightsOf(h)]).toEqual([100, "", 0, undefined, 0]);
  });
  it("replaces a stay with the same id", () => {
    const t = make([{}]);
    saveHotel(t, { ...t.hotels[0]!, name: "New" });
    saveHotel(t, { ...t.hotels[0]!, id: "other" });
    expect(t.hotels.map((h) => h.name)).toEqual(["New", "New"]);
  });
  it("goes along with a shared trip", () => {
    const d = appData(sampleData());
    expect(readShared(sharedCopy(d, d.trips[0]!)).trips[0]!.hotels).toEqual(d.trips[0]!.hotels);
  });
});

describe("hotels tab", () => {
  it("escapes text and keeps hotels whose city was removed", () => {
    const html = hotelsTab(make([{ cityId: "gone", name: "<b>x</b>" }]));
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain("Their city was removed");
  });
  it("has nothing to change in a view-only trip", () => {
    const html = hotelsTab(make([{}]), true);
    expect(html).not.toMatch(/add-hotel|edit-hotel/);
    expect(html).toContain("disabled");
  });
});
