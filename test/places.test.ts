import { describe, expect, it } from "vitest";
import { applyEdits, brief } from "../src/edits";
import { mapLinks, mapUrl, readLink, readPasted, readSavedFile, ridesFor } from "../src/places";
import { appData, trip } from "../src/validate";
import { cityPage, sortSaved } from "../src/views/city";

const make = (t: object = {}) => trip({ id: "t", title: "T", startDate: "2027-04-09", endDate: "2027-04-16", arriveOffsetDays: 1, travelers: [{ travelerId: "a" }],
  cities: [{ id: "s", name: "Seoul", local: "서울", nights: 3, lat: 37.5665, lon: 126.978 }, { id: "h", name: "Shanghai", local: "上海", nights: 2, lat: 31.2304, lon: 121.4737 }], ...t });
const G = "https://www.google.com/maps/place/";

describe("map links", () => {
  it("accept only Google Maps and Apple Maps", () => {
    for (const ok of [`${G}Cafe/`, "https://maps.google.co.kr/?cid=1", "https://maps.app.goo.gl/abc", "http://maps.google.com/?cid=9", "https://maps.apple.com/place?name=X", "https://maps.apple/p/abc"]) expect(mapUrl(ok)).toMatch(/^https:/);
    for (const bad of ["javascript:alert(1)", "https://google.com.evil.com/maps/place/x", "https://evil.com/maps", "https://www.google.com/url?q=x", "https://maps.apple.com@evil.com/", "https://google.evil/maps/", "nope", 5]) expect(mapUrl(bad)).toBe("");
  });
  it("say what they know", () => {
    expect(readLink(`${G}Blue+Caf%C3%A9/@31.1,121.1,17z/data=!3m1!3d31.2345!4d121.4567`)).toEqual({ name: "Blue Café", lat: 31.2345, lon: 121.4567 });
    expect(readLink("https://maps.apple.com/place?address=1%20Road&coordinate=37.55,126.99&name=Tower")).toEqual({ name: "Tower", address: "1 Road", lat: 37.55, lon: 126.99 });
    expect(readLink("https://maps.google.com/?q=37.5,127")).toMatchObject({ name: undefined, lat: 37.5, lon: 127 });
    expect(readLink("https://maps.app.goo.gl/abc").name).toBeUndefined();
  });
  it("open the saved link in its own app and search in the other", () => {
    const l = mapLinks({ name: "A & B", near: "Seoul", url: `${G}x/`, lat: 37.5, lon: 127 });
    expect(l).toEqual({ google: `${G}x/`, apple: "https://maps.apple.com/?ll=37.5,127&q=A%20%26%20B" });
    expect(mapLinks({ name: "A & B", near: "Seoul" }).google).toBe("https://www.google.com/maps/search/?api=1&query=A%20%26%20B%2C%20Seoul");
  });
});

describe("saved places", () => {
  it("reads Google lists, with quotes, notes over lines and a description on top", () => {
    const csv = `My list\n\nTitle,Note,URL,Comment\r\n"Kim's ""Best"", Noodles","Try\nthis",${G}Kim/data=x,\r\nJust a site,,https://example.com,\n`;
    expect(readSavedFile("Takeout/Saved/Seoul eats.csv", csv)).toMatchObject([{ name: `Kim's "Best", Noodles`, note: "Try\nthis", list: "Seoul eats" }]);
  });
  it("reads starred places, old and new", () => {
    const f = (properties: object, coordinates = [121.47, 31.23]) => ({ geometry: { coordinates }, properties });
    const json = JSON.stringify({ features: [f({ google_maps_url: "http://maps.google.com/?cid=1", location: { name: "Tower", address: "1 Road" } }), f({ Title: "Old", "Google Maps URL": "http://maps.google.com/?cid=2", Location: { Address: "x" } }, [0, 0])] });
    expect(readSavedFile("Saved Places.json", json)).toMatchObject([{ name: "Tower", lat: 31.23, lon: 121.47 }, { name: "Old", lat: undefined }]);
  });
  it("refuses other files", () => {
    expect(() => readSavedFile("x.csv", "a,b\n1,2")).toThrow();
    expect(() => readSavedFile("x.json", `{"trips":[]}`)).toThrow();
  });
  it("reads pasted names and links", () => {
    expect(readPasted("• Night market\n\nTower https://maps.apple/p/abc\nPalace\nhttps://maps.app.goo.gl/x\nhttps://evil.com/a").map((x) => [x.name, x.url])).toEqual([["Night market", undefined], ["Tower", "https://maps.apple/p/abc"], ["Palace", "https://maps.app.goo.gl/x"]]);
  });
  it("goes to the right city by position, then by list or text", () => {
    const t = make({ places: [{ id: "p", cityId: "s", name: "Here Already" }] });
    const p = (name: string, more = {}) => ({ p: { name, note: "", ...more } });
    const { drafts, repeats } = sortSaved(t, [p("Near", { lat: 31.2, lon: 121.4 }), p("Seoul Diner", { lat: 40.7, lon: -74 }), p("In list", { list: "seoul 2027" }), p("上海小吃"), p("Seoulful thing"), p("here already", { list: "Seoul" }), { ...p("Typed"), fallback: "h" }]);
    expect(drafts.map((x) => [x.p.name, x.cityId])).toEqual([["Near", "h"], ["Seoul Diner", ""], ["In list", "s"], ["上海小吃", "h"], ["Seoulful thing", ""], ["Typed", "h"]]);
    expect([repeats, drafts[3]!.kind, drafts[0]!.kind]).toEqual([1, "eat", "do"]);
  });
});

describe("city page", () => {
  const f = (id: string, more: object) => ({ id, label: id, groupKey: "other", ...more });
  it("shows only the transport for that city", () => {
    const t = make({ locks: { "out:a": "out" }, flights: [f("out", { groupKey: "out:a", from: "IAH", to: "ICN" }), f("alt", { groupKey: "out:a" }), f("named", { from: "GMP", to: "SHA", depart: "4/12" }), f("dated", { mode: "train", from: "X", to: "Y", depart: "4/13" })] });
    const rides = (i: number) => ridesFor(t, t.cities[i]!).map((r) => [r.f.id, r.way]);
    expect(rides(0)).toEqual([["out", "Arriving"], ["named", "Leaving"], ["dated", "Leaving"]]);
    expect(rides(1)).toEqual([["named", "Arriving"], ["dated", "Arriving"]]);
  });
  it("escapes text, drops bad links and has nothing to change when shared", () => {
    const t = make({ places: [{ cityId: "s", name: "<b>x</b>", url: "javascript:alert(1)" }] }), d = appData({ trips: [] });
    const html = cityPage(d, t, t.cities[0]!, "abc234");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toMatch(/javascript:|<form|add-|edit-|import-/);
  });
  it("keeps places and city notes away from the chat, and through its edits", () => {
    const t = make({ places: [{ cityId: "s", name: "SECRET-place" }] });
    t.cities[0]!.notes = "SECRET-note";
    const b = brief(appData({}), t);
    expect(JSON.stringify(b.trip)).not.toContain("SECRET");
    const after = applyEdits(t, [{ do: "set_city", city: "c1", nights: 5 }], b, "5 nights");
    expect([after.places[0]!.name, after.cities[0]!.notes, after.cities[0]!.nights]).toEqual(["SECRET-place", "SECRET-note", 5]);
  });
});
