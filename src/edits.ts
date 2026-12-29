import { findCity } from "./data/places";
import { isLeftover, isTrain, OTHER, picked, removeFlight, saveFlight, setBooked, toggleLock } from "./flights";
import { cityStays, saveHotel } from "./hotels";
import type { AppData, FlightOption, HotelStay, Trip } from "./model";
import { addDays, days, fmtDate, fmtNum, fmtRange, uid } from "./ui";
import { trip as cleanTrip } from "./validate";

/*
 * Edits asked for in plain English. The helper (worker/) only suggests a list of changes; this
 * file decides what goes to it, checks what comes back, applies it to a copy of the trip and
 * says in words what is different. worker/prompt.js lists the changes and must agree with it.
 */

type Row = Record<string, unknown>;
export class EditError extends Error {}

/** What the helper gets to see, and how to turn its short ids and stand-in names back. */
export interface Brief {
  trip: Row & { cities: Row[]; flights: Row[]; hotels: Row[]; todos: Row[] };
  ids: Map<string, string>;
  hide: (s: string) => string;
  show: (s: string) => string;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const EMAIL = /[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+/g;

/** Leaves out points balances, member numbers, preferences and every note, and swaps names and emails for stand-ins. */
export function brief(d: AppData, t: Trip): Brief {
  const ids = new Map<string, string>();
  const short = (kind: string, i: number, id: string) => (ids.set(`${kind}${i + 1}`, id), `${kind}${i + 1}`);
  const people = t.travelers.map((x) => d.travelers.find((p) => p.id === x.travelerId)?.name.trim() ?? "");
  // Every traveler in the account, so someone who isn't on this trip isn't named either.
  const others = d.travelers.filter((p) => !t.travelers.some((x) => x.travelerId === p.id)).map((p) => p.name.trim());
  const swaps = [...people, ...others].flatMap((name, i) => {
    const first = name.split(/\s+/)[0] ?? "";
    return [...new Set([name, first])].filter((n) => n.length > 1).map((n) => ({ n, as: `Traveler ${i + 1}`, back: name }));
  }).sort((a, b) => b.n.length - a.n.length);
  const mails: string[] = [];
  const hide = (s: string) => {
    s = s.replace(EMAIL, (m) => `Email ${(mails.includes(m) ? mails.indexOf(m) : mails.push(m) - 1) + 1}`);
    for (const x of swaps) s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(x.n)}(?![\\p{L}\\p{N}])`, "giu"), x.as);
    return s;
  };
  const all = [...people, ...others];
  const show = (s: string) => s.replace(/\bTraveler (\d+)\b/g, (m, n) => all[n - 1] || m).replace(/\bEmail (\d+)\b/g, (m, n) => mails[n - 1] ?? m);

  const stays = cityStays(t);
  const who = new Map(t.travelers.map((x, i) => [x.travelerId, short("p", i, x.travelerId)]));
  const cities = stays.map(({ c, a, b }, i) => ({ id: short("c", i, c.id), name: c.name, nights: c.nights, arrive: a || undefined, leave: b || undefined, plan: hide(c.plan) }));
  const cityOf = (id: string) => [...ids].find(([k, v]) => k[0] === "c" && v === id)?.[0];
  return {
    ids, hide, show,
    trip: {
      title: hide(t.title), start: t.startDate, start_weekday: fmtDate(t.startDate).slice(0, 3), end: t.endDate, end_weekday: fmtDate(t.endDate).slice(0, 3), days: t.durationDays,
      target_price: t.budget.targetPerTicketUsd, max_price: t.budget.capPerTicketUsd, max_connections: t.budget.maxConnections,
      travelers: Object.fromEntries(t.travelers.map((x, i) => [`p${i + 1}`, `Traveler ${i + 1}, from ${x.departFrom || "?"}, back to ${x.returnTo || "?"}`])),
      cities,
      flights: t.flights.filter((f) => !isLeftover(t, f)).map((f, i) => {
        const [way, id] = f.groupKey.split(":");
        const at = t.travelers.findIndex((x) => x.travelerId === id) + 1;
        return { id: short("f", i, f.id), leg: at ? `Traveler ${at}'s ${f.mode ?? "flight"} ${way === "ret" ? "home" : "there"}` : "between cities", mode: f.mode, traveler: who.get(id ?? ""), way: way === "ret" ? "home" : way, airline: hide(f.label), from: f.from, to: f.to, departs: f.depart, arrives: f.arrive, stops: f.stops, price: f.priceUsd, points: f.points, locked: picked(t, f.groupKey)?.id === f.id || undefined, booked: f.booked };
      }),
      hotels: t.hotels.map((h, i) => ({ id: short("h", i, h.id), city: cityOf(h.cityId), name: hide(h.name), check_in: h.checkIn, check_out: h.checkOut, price: h.priceUsd, points: h.points, booked: h.booked })),
      todos: t.todos.map((x, i) => ({ id: short("t", i, x.id), text: hide(x.text), done: x.done })),
    },
  };
}

/* Words that must be in the request itself before the matching change is allowed. */
const BOUGHT = /\b(booked|bought|purchased|paid|ticketed|reserved|confirmed|got (the|my|our|a) (tickets?|room|hotel))\b/i;
const GONE = /\b(remove|delete|drop|cancel(led|ed)?|lose|scrap|ditch|get rid|take (out|off)|skip|cut|clear|sold out|don'?t need|no longer)\b/i;

/** A new day to leave, with nothing said about coming back or moving the whole trip. */
const LEAVING = (s: string) => /\b(leav(e|ing)|depart(ing)?|fly(ing)? out)\b/i.test(s) && !/\b(back|return(ing)?|home|end(s|ing)?|whole|trip|everything|move|shift|push|delay|later|earlier|length|days|until|till|to)\b/i.test(s);

const UNPICK = /\b(unlock|unpick|deselect|undo|not|don'?t|no longer|undecided)\b/i;

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.slice(0, 10) === v;
const given = (v: unknown) => v !== undefined && v !== null;

/**
 * A copy of the trip with the suggested changes made. Throws when any of them doesn't make
 * sense, so nothing is ever half done. `request` is what the person typed.
 */
export function applyEdits(t: Trip, changes: unknown, b: Brief, request: string): Trip {
  if (!Array.isArray(changes)) throw new EditError("no list");
  const n = structuredClone(t);
  const text = (v: unknown, max: number) => {
    if (typeof v !== "string" || v.length > max) throw new EditError("text");
    return b.show(v.trim());
  };
  const num = (v: unknown, max: number, whole = false) => {
    if (typeof v !== "number" || !(v >= 0 && v <= max) || (whole && !Number.isInteger(v))) throw new EditError("number");
    return v;
  };
  const day = (v: unknown) => {
    if (!isDate(v)) throw new EditError("date");
    return v;
  };
  const real = (kind: string, v: unknown) => {
    const id = typeof v === "string" && v[0] === kind ? b.ids.get(v) : undefined;
    if (!id) throw new EditError(`unknown ${v}`);
    return id;
  };
  const get = <T extends { id: string }>(list: T[], kind: string, v: unknown): T => {
    const id = real(kind, v), x = list.find((y) => y.id === id);
    if (!x) throw new EditError(`gone ${v}`);
    return x;
  };
  const city = (name: unknown) => {
    const s = text(name, 80), p = findCity(s);
    if (!s) throw new EditError("no city name");
    return { id: uid(), name: p?.name ?? s, nights: 0, plan: "", lat: p?.lat, lon: p?.lon, local: p?.local };
  };
  /** Fields worth setting: models like to repeat values that were already there. */
  const fresh = (c: Row, was?: Row): Row => Object.fromEntries(Object.entries(c).filter(([k, v]) => given(v) && (!was || JSON.stringify(v) !== JSON.stringify(was[k]))));

  const ride = (c: Row, f: FlightOption) => {
    if (c.mode === "train") f.mode = "train";
    if (given(c.airline)) f.label = text(c.airline, 100);
    const place = (v: unknown) => (isTrain(f) ? text(v, 40) : text(v, 40).toUpperCase());
    if (given(c.from)) f.from = place(c.from);
    if (given(c.to)) f.to = place(c.to);
    if (!isTrain(f) && [f.from, f.to].some((x) => x && !/^[A-Z]{3}$/.test(x))) throw new EditError("airport");
    if (given(c.departs)) f.depart = text(c.departs, 40);
    if (given(c.arrives)) f.arrive = text(c.arrives, 40);
    if (given(c.stops)) f.stops = num(c.stops, 5, true);
    if (given(c.price)) f.priceUsd = num(c.price, 1e6);
    if (c.points) f.points = num(c.points, 1e8);
    if (given(c.way) || given(c.traveler)) {
      const [w, p] = f.groupKey.split(":");
      const way = given(c.way) ? ({ out: "out", home: "ret", other: OTHER } as Record<string, string>)[String(c.way)] : w;
      if (!way) throw new EditError("way");
      const who = way === OTHER ? "" : given(c.traveler) ? real("p", c.traveler) : p || (n.travelers.length === 1 ? n.travelers[0]!.travelerId : "");
      if (way !== OTHER && !who) throw new EditError("traveler");
      f.groupKey = way === OTHER ? OTHER : `${way}:${who}`;
    }
    return f;
  };
  const stay = (c: Row, h: HotelStay) => {
    if (given(c.city)) h.cityId = get(n.cities, "c", c.city).id;
    if (given(c.name)) h.name = text(c.name, 100);
    if (given(c.check_in)) h.checkIn = day(c.check_in);
    if (given(c.check_out)) h.checkOut = day(c.check_out);
    if (h.checkIn && h.checkOut && h.checkOut <= h.checkIn) throw new EditError("hotel dates");
    if (given(c.price)) h.priceUsd = num(c.price, 1e6);
    if (c.points) h.points = num(c.points, 1e8);
    if (typeof c.booked === "boolean" && (!c.booked || BOUGHT.test(request))) h.booked = c.booked || undefined;
    return h;
  };

  for (const raw of changes.slice(0, 40)) {
    if (!raw || typeof raw !== "object") throw new EditError("not a change");
    const c = raw as Row;
    const sent = (list: Row[], id: unknown) => list.find((x) => x.id === id);
    switch (c.do) {
      case "set_city": {
        const x = get(n.cities, "c", c.city), f = fresh(c, sent(b.trip.cities, c.city));
        if (given(f.nights)) x.nights = num(f.nights, 365, true);
        if (given(f.plan)) x.plan = text(f.plan, 1000);
        break;
      }
      case "add_city": {
        const x = city(c.name);
        x.nights = num(c.nights ?? 1, 365, true);
        if (given(c.plan)) x.plan = text(c.plan, 1000);
        const at = c.after === "start" ? 0 : given(c.after) ? n.cities.indexOf(get(n.cities, "c", c.after)) + 1 : n.cities.length;
        n.cities.splice(at, 0, x);
        break;
      }
      case "remove_city":
        n.cities.splice(n.cities.indexOf(get(n.cities, "c", c.city)), 1);
        break;
      case "order_cities": {
        const some = n.cities.some((x) => !t.cities.some((y) => y.id === x.id)); // then ids made up for new cities can go
        const list = Array.isArray(c.cities) ? c.cities.filter((id) => !some || b.ids.has(String(id))).map((id) => get(n.cities, "c", id)) : [];
        // Cities added in the same request keep their place after the one before them.
        const added = n.cities.filter((x) => !list.includes(x));
        if (new Set(list).size !== list.length || added.some((x) => t.cities.some((y) => y.id === x.id))) throw new EditError("order");
        for (const x of added) {
          const i = n.cities.indexOf(x);
          list.splice(i ? list.indexOf(n.cities[i - 1]!) + 1 : 0, 0, x);
        }
        n.cities = list;
        break;
      }
      case "set_trip": {
        const f = fresh(c, b.trip);
        if (given(f.start) && LEAVING(request)) delete f.end;
        if (given(f.title)) n.title = text(f.title, 80) || n.title;
        if (given(f.start) || given(f.end)) {
          const long = t.startDate ? 0 : (t.durationDays ?? 1) - 1; // a trip that only had a length
          n.startDate = given(f.start) ? day(f.start) : n.startDate || addDays(day(f.end), -long);
          n.endDate = given(f.end) ? day(f.end) : n.endDate || addDays(n.startDate, long);
          if (n.endDate < n.startDate) throw new EditError("dates");
          n.durationDays = undefined;
        }
        if (given(f.target_price)) n.budget.targetPerTicketUsd = num(f.target_price, 1e6);
        if (given(f.max_price)) n.budget.capPerTicketUsd = num(f.max_price, 1e6);
        if (given(f.max_connections)) n.budget.maxConnections = num(f.max_connections, 5, true);
        break;
      }
      case "add_todo":
        n.todos.push({ id: uid(), text: text(c.text, 300), done: false });
        if (!n.todos[n.todos.length - 1]!.text) throw new EditError("empty to-do");
        break;
      case "set_todo": {
        const x = get(n.todos, "t", c.todo), f = fresh(c, sent(b.trip.todos, c.todo));
        if (typeof f.done === "boolean") x.done = f.done;
        if (given(f.text)) x.text = text(f.text, 300) || x.text;
        break;
      }
      case "remove_todo": {
        const x = get(n.todos, "t", c.todo);
        n.todos = n.todos.filter((y) => y !== x);
        break;
      }
      case "add_flight": {
        const f: FlightOption = { id: uid(), groupKey: "", label: "", from: "", to: "", depart: "", arrive: "", stops: 0, priceUsd: 0, bookOn: "", notes: "" };
        ride({ ...c, way: c.way ?? "other" }, f);
        f.label ||= isTrain(f) ? "Train" : "Flight";
        saveFlight(n, f);
        if (c.booked === true && BOUGHT.test(request)) setBooked(n, f.id, true);
        else if (c.locked === true) toggleLock(n, f.id);
        break;
      }
      case "set_flight": {
        const was = get(n.flights, "f", c.flight), f = fresh(c, sent(b.trip.flights, c.flight));
        const x = ride(f, { ...was });
        if (f.booked === false) x.booked = undefined;
        saveFlight(n, x);
        if (f.booked === true && BOUGHT.test(request)) setBooked(n, x.id, true);
        else if (typeof f.locked === "boolean" && (f.locked || UNPICK.test(request)) && x.groupKey !== OTHER && (n.locks[x.groupKey] === x.id) !== f.locked) toggleLock(n, x.id);
        break;
      }
      case "remove_flight": {
        const f = get(n.flights, "f", c.flight);
        if (GONE.test(request)) removeFlight(n, f.id); // choosing one flight must not delete the others
        break;
      }
      case "add_hotel": {
        const h = stay(c, { id: uid(), cityId: "", name: "", checkIn: "", checkOut: "", priceUsd: 0, bookOn: "", notes: "" });
        if (!h.cityId || !h.name) throw new EditError("hotel");
        saveHotel(n, h);
        break;
      }
      case "set_hotel":
        saveHotel(n, stay(fresh(c, sent(b.trip.hotels, c.hotel)), { ...get(n.hotels, "h", c.hotel) }));
        break;
      case "remove_hotel": {
        const h = get(n.hotels, "h", c.hotel);
        n.hotels = n.hotels.filter((x) => x !== h);
        break;
      }
      default:
        throw new EditError(`unknown change ${String(c.do).slice(0, 40)}`);
    }
  }
  return cleanTrip(JSON.parse(JSON.stringify(n)));
}

export interface Difference { kind: "add" | "remove" | "change" | "note"; text: string }

const nights = (n: number) => `${n} night${n === 1 ? "" : "s"}`;
const money = (n: number) => `$${fmtNum(n)}`;

/** What is really different between two versions of a trip, in words. The preview shows this, not what the helper claims. */
export function differences(d: AppData, a: Trip, b: Trip): Difference[] {
  const out: Difference[] = [];
  const say = (kind: Difference["kind"], text: string) => out.push({ kind, text });
  const moved = (what: string, x: unknown, y: unknown) => x !== y && say("change", `${what}: ${x === "" ? "none" : x} → ${y === "" ? "none" : y}`);
  const by = <T extends { id: string }>(l: T[]) => new Map(l.map((x) => [x.id, x]));

  moved("Name", a.title, b.title);
  const when = (t: Trip) => (t.startDate ? fmtRange(t.startDate, t.endDate) : `${t.durationDays ?? 0} days`);
  moved("Dates", when(a), when(b));
  moved("Target ticket price", money(a.budget.targetPerTicketUsd), money(b.budget.targetPerTicketUsd));
  moved("Highest ticket price", money(a.budget.capPerTicketUsd), money(b.budget.capPerTicketUsd));
  moved("Most connections", a.budget.maxConnections, b.budget.maxConnections);

  const ac = by(a.cities), bc = by(b.cities);
  for (const c of a.cities) if (!bc.has(c.id)) say("remove", `${c.name}, ${nights(c.nights)}`);
  b.cities.forEach((c, i) => {
    const was = ac.get(c.id);
    if (!was) return say("add", `${c.name}, ${nights(c.nights)}, ${i ? `after ${b.cities[i - 1]!.name}` : "first stop"}${c.plan ? `: ${c.plan}` : ""}`);
    moved(c.name, nights(was.nights), nights(c.nights));
    moved(`${c.name} plan`, was.plan, c.plan);
  });
  const order = (l: Trip["cities"], other: Map<string, unknown>) => l.filter((c) => other.has(c.id)).map((c) => c.id).join();
  if (order(a.cities, bc) !== order(b.cities, ac)) say("change", `Order: ${b.cities.map((c) => c.name).join(" → ")}`);

  const ride = (t: Trip, f: FlightOption) => {
    const [way, id] = f.groupKey.split(":"), who = d.travelers.find((p) => p.id === id)?.name;
    return [f.label, f.from && f.to ? `${f.from} → ${f.to}` : "", who ? `${who}'s way ${way === "ret" ? "home" : "there"}` : "", t.flights.includes(f) ? f.depart : ""].filter(Boolean).join(", ");
  };
  const af = by(a.flights), bf = by(b.flights);
  for (const f of a.flights) if (!bf.has(f.id)) say("remove", ride(a, f));
  for (const f of b.flights) {
    const was = af.get(f.id), on = (t: Trip) => picked(t, f.groupKey)?.id === f.id;
    if (!was) {
      say("add", `${ride(b, f)}, ${f.priceUsd ? money(f.priceUsd) : "no price"}${f.stops ? `, ${f.stops} stop${f.stops > 1 ? "s" : ""}` : ""}${f.booked ? ", booked" : on(b) ? ", locked in" : ""}`);
      continue;
    }
    if (was.groupKey !== f.groupKey) say("change", `${f.label}: now ${ride(b, f)}`);
    moved("Flight", was.label, f.label);
    moved(`${f.label} route`, `${was.from} → ${was.to}`, `${f.from} → ${f.to}`);
    moved(`${f.label} departs`, was.depart, f.depart);
    moved(`${f.label} arrives`, was.arrive, f.arrive);
    moved(`${f.label} stops`, was.stops, f.stops);
    moved(`${f.label} price`, money(was.priceUsd), money(f.priceUsd));
    moved(`${f.label} points`, was.points ?? "", f.points ?? "");
    const name = `${ride(b, f)}`;
    if (!!was.booked !== !!f.booked) say("change", `${name}: ${f.booked ? "booked" : "no longer booked"}`);
    else if (was.groupKey === f.groupKey && on(a) !== on(b)) say("change", `${name}: ${on(b) ? "locked in" : "no longer locked in"}`);
  }

  const ah = by(a.hotels), bh = by(b.hotels);
  const place = (t: Trip, h: HotelStay) => t.cities.find((c) => c.id === h.cityId)?.name ?? "";
  const dates = (h: HotelStay) => (h.checkIn && h.checkOut ? fmtRange(h.checkIn, h.checkOut) : h.checkIn || h.checkOut ? fmtDate(h.checkIn || h.checkOut) : "");
  for (const h of a.hotels) if (!bh.has(h.id)) say("remove", [h.name, place(a, h)].filter(Boolean).join(", "));
  for (const h of b.hotels) {
    const was = ah.get(h.id);
    if (!was) {
      say("add", [h.name, place(b, h), dates(h), h.priceUsd ? money(h.priceUsd) : "no price", h.booked ? "booked" : ""].filter(Boolean).join(", "));
      continue;
    }
    moved("Hotel", was.name, h.name);
    if (was.cityId !== h.cityId) moved(`${h.name} city`, place(a, was), place(b, h));
    moved(`${h.name} dates`, dates(was), dates(h));
    moved(`${h.name} price`, money(was.priceUsd), money(h.priceUsd));
    moved(`${h.name} points`, was.points ?? "", h.points ?? "");
    if (!!was.booked !== !!h.booked) say("change", `${h.name}: ${h.booked ? "booked" : "no longer booked"}`);
  }

  const at = by(a.todos), bt = by(b.todos);
  for (const x of a.todos) if (!bt.has(x.id)) say("remove", `To-do: ${x.text}`);
  for (const x of b.todos) {
    const was = at.get(x.id);
    if (!was) say("add", `To-do: ${x.text}`);
    else {
      moved("To-do", was.text, x.text);
      if (was.done !== x.done) say("change", `${x.text}: ${x.done ? "done" : "not done"}`);
    }
  }

  // Worth knowing before saving, though not a change in itself.
  const total = (t: Trip) => t.cities.reduce((s, c) => s + c.nights, 0);
  const room = b.startDate ? days(b.startDate, b.endDate) - 1 - b.arriveOffsetDays : 0;
  if (out.length && b.startDate && total(b) > room && (total(b) !== total(a) || when(a) !== when(b))) say("note", `That's ${nights(total(b))} in cities, but the dates have room for ${room}.`);
  if (out.length && when(a) !== when(b) && b.flights.length + b.hotels.length) say("note", "Flights, trains and hotels keep their own dates.");
  return out;
}
