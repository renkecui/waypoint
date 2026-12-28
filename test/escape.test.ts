import { beforeAll, describe, expect, it, vi } from "vitest";
import type { AppData, FlightOption, Member } from "../src/model";
import { invitation, readShared, sharedCopy } from "../src/share";
import { appData } from "../src/validate";
import { connectDialog } from "../src/views/calendar";
import { cityPage, placeForm } from "../src/views/city";
import { hotelForm } from "../src/views/hotels";
import { travelerForm, travelerProfile, travelersList } from "../src/views/travelers";
import { flightDetail, flightForm, invitePage, memberList, requestList, tripForm, tripPage, tripsList, TRIP_TABS } from "../src/views/trips";

// Every text a person can type, or a shared trip can bring, is hostile here. Each starts with its field's name,
// so a failure says which one got through. No view draws an <img>, so finding one means a field wasn't escaped.
const BAD = `"'><img src=x>`, SAFE = "&quot;&#39;&gt;&lt;img src=x&gt;";
const bad = (field: string) => field + BAD;
const SHARE = "abcdef";

const ride = (id: string, groupKey: string, more: object = {}) => ({
  id, groupKey, label: bad("label"), from: "IAH", to: "ICN", depart: `Fri 4/9 10:00 AM ${bad("depart")}`, arrive: `Sat 4/10 5:00 PM ${bad("arrive")}`,
  stops: 1, priceUsd: 500, points: 1000, bookOn: bad("bookOn"), notes: bad("ride-notes"), ...more,
});
const train = (id: string, more: object = {}) => ride(id, "other", { mode: "train", from: bad("from"), to: bad("to"), depart: bad("depart"), arrive: bad("arrive"), ...more });
const back = { from: "PVG", to: "IAH", depart: "Sat 4/24 1:00 PM", arrive: "Sat 4/24 3:00 PM" };

const raw = (dates: boolean) => ({
  travelers: ["a", "b", "c"].map((id) => ({
    id, name: bad(`name-${id}`), color: bad("color"), homeAirport: bad("home"), ptoCapDays: 5, notes: bad("preferences"),
    accounts: [{ id: bad("acc"), programId: bad("program"), customName: bad("account"), memberNumber: "1234<img", balance: 5, updated: bad("updated") }],
  })),
  shared: [{ id: "ghjkmn", title: bad("shared-title"), startDate: bad("start"), endDate: bad("end") }],
  trips: [{
    id: bad("trip"), title: bad("title"), startDate: dates ? "2027-04-09" : bad("start"), endDate: dates ? "2027-04-24" : bad("end"), durationDays: dates ? undefined : 16,
    shareId: SHARE, notes: bad("trip-notes"), budget: { targetPerTicketUsd: bad("target"), capPerTicketUsd: 700, maxConnections: 1 },
    cities: ["c1", "c2"].map((id) => ({ id, name: bad(`city-${id}`), nights: 7, local: bad("local"), plan: bad("plan"), notes: bad("city-notes") })),
    travelers: ["a", "b", "c"].map((travelerId) => ({ travelerId, departFrom: "IAH", returnTo: "IAH" })),
    flights: [
      // Everyone's on the same flight there and back, but only some have booked.
      ride("out-a", "out:a", { booked: true }), ride("out-b", "out:b"), ride("out-c", "out:c", { priceUsd: 600 }),
      ride("ret-a", "ret:a", { ...back, booked: true }), ride("ret-b", "ret:b", { ...back, booked: true }), ride("ret-c", "ret:c", back),
      ride("option", "out:a", { depart: "Fri 4/9 6:00 PM" }),
      train("train-a", { who: ["a"], booked: true }), train("train-b", { who: ["b"] }),
      ride("no-day", "other", { from: "", to: "", depart: bad("depart") }),
    ],
    locks: { "out:a": "out-a", "out:b": "out-b", "out:c": "out-c", "ret:a": "ret-a", "ret:b": "ret-b", "ret:c": "ret-c", [bad("lock")]: bad("lock") },
    hotels: [["h1", "c1", true], ["h2", "c2"], ["h3", "c2"], ["h4", "gone"]].map(([id, cityId, booked]) => ({
      id, cityId, booked, name: bad("hotel"), checkIn: "2027-04-09", checkOut: "2027-04-12", priceUsd: 300, bookOn: bad("hotel-site"), notes: bad("hotel-notes"), who: ["a"],
    })),
    places: [["p1", "c1", "do"], ["p2", "c1", "eat"], ["p3", "gone", "do"]].map(([id, cityId, kind]) => ({
      id, cityId, kind, name: bad("place"), note: bad("place-note"), address: bad("address"), url: `https://maps.google.com/?q=${BAD}`,
    })),
    todos: [{ id: bad("todo"), text: bad("todo-text"), done: false }],
  }],
});

const member = (traveler: string, more: Partial<Member> = {}): Member => ({ uid: bad("uid"), email: bad("email"), verified: false, traveler, confirmed: false, at: bad("at"), version: "1", ...more });

/** Every page and dialog, by name, for the trip's owner and for someone it's shared with. */
function pages(d: AppData): [string, string][] {
  const out: [string, string][] = [];
  const seen = readShared(sharedCopy(d, d.trips[0]!)), invite = readShared(invitation(d, d.trips[0]!));
  // A copy written by someone else can hold anything, so the owner's full data is shown as a shared trip too.
  for (const [mode, data, viewing] of [["owner", d, undefined], ["shared", d, SHARE], ["shared copy", seen, SHARE]] as const) {
    const t = data.trips[0]!, add = (name: string, html: string) => out.push([`${mode}: ${name}`, html]);
    for (const [tab] of TRIP_TABS) add(tab, tripPage(data, t, tab, viewing, bad("as")));
    for (const c of t.cities) add(`city ${c.id}`, cityPage(data, t, c, viewing));
    for (const f of t.flights) add(`flight ${f.id}`, flightDetail(data, t, f.id, !!viewing));
    add("calendar links", connectDialog(t, `https://w.test/${BAD}`, !!viewing));
  }
  const t = d.trips[0]!, add = (name: string, html: string) => out.push([name, html]);
  add("new flight", flightForm(d, t));
  for (const f of t.flights) add(`edit flight ${f.id}`, flightForm(d, t, f.groupKey, f));
  for (const h of t.hotels) add(`edit hotel ${h.id}`, hotelForm(d, t, h.cityId, h));
  for (const p of t.places) add(`edit place ${p.id}`, placeForm(t, p.cityId, p.kind, p));
  add("trips", tripsList(d));
  add("new trip", tripForm(d));
  add("trip settings", tripForm(d, t));
  add("travelers", travelersList(d));
  for (const p of d.travelers) add(`profile ${p.id}`, travelerProfile(d, p)), add(`edit profile ${p.id}`, travelerForm(p));
  const members = [member("a"), member(`new:${bad("new")}`), member("gone", { confirmed: true })];
  add("invitation", invitePage(invite, null));
  for (const m of members) add(`invitation answered as ${m.traveler}`, invitePage(invite, m));
  add("members", memberList(d, SHARE, members));
  add("requests", requestList(d, members.map((m) => ({ trip: t, m }))));
  return out;
}

const dated = () => appData(raw(true)), detail = (d: AppData, id: string, ro = false) => flightDetail(d, d.trips[0]!, id, ro);

beforeAll(() => {
  // Show every option and every cost.
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => (k.startsWith("waypoint:showall:") ? "1" : k.startsWith("waypoint:costs-more:") ? "100" : null) });
  vi.stubGlobal("location", { origin: "https://w.test", pathname: "/" });
});

describe("text from people", () => {
  it.each([["with", true], ["without", false]])("is escaped on every page of a trip %s dates", (_, dates) => {
    const all = pages(appData(raw(dates)));
    const from = (html: string) => [...html.matchAll(/<img/gi)].map((m) => html.slice(Math.max(0, m.index - 60), m.index + 14));
    expect(all.flatMap(([name, html]) => from(html).map((x) => `${name}: ${x}`))).toEqual([]);
    expect(all.filter(([, html]) => /&amp;(lt|gt|quot|#39);/.test(html)).map(([name]) => name)).toEqual([]); // nor escaped twice
  });

  it("shows up on those pages, so the check above means something", () => {
    const html = pages(dated()).map(([, x]) => x).join("\n");
    const fields = ["name-a", "name-b", "name-c", "preferences", "account", "shared-title", "title", "trip-notes", "city-c1", "city-c2", "local", "plan", "city-notes", "label", "from", "to", "depart", "arrive",
      "bookOn", "ride-notes", "hotel", "hotel-site", "hotel-notes", "place", "place-note", "todo-text", "email", "new", "as"];
    expect(fields.filter((x) => !html.includes(x + SAFE))).toEqual([]);
    expect(html).toContain("•••• &lt;img"); // the end of a member number
  });

  it("is escaped where only some on a shared ride have booked", () => {
    const d = dated(), t = d.trips[0]!, one = `Booked for name-a${SAFE} only`, two = `Booked for name-a${SAFE} and name-b${SAFE} only`;
    for (const viewing of [undefined, SHARE]) {
      const html = tripPage(d, t, "flights", viewing);
      const tickets = html.split('<article class="tk"').slice(1).map((x) => x.split("</article>")[0]!);
      expect(tickets).toHaveLength(2);
      expect(tickets[0]).toContain(`<span>${one}</span>`);
      expect(tickets[1]).toContain(`<span>${two}</span>`);
      expect(html.split('<div class="tickets">')[0]).toContain(one); // the checklist
      const says = (f: Pick<FlightOption, "id">) => detail(d, f.id, !!viewing);
      expect(says({ id: "out-b" })).toContain(`<span>${one}</span>`);
      expect(says({ id: "ret-c" })).toContain(`<span>${two}</span>`);
      expect(says({ id: "train-b" })).toContain(`<span>${one}</span>`);
    }
  });
});
