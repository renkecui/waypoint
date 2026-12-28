import { AIRPORTS, CITIES, findCity } from "../data/places";
import { programById } from "../data/programs";
import { breaksRule, byDeparture, departure, isTrain, kindOf, legTime, OTHER, picked } from "../flights";
import { rideText } from "../calendar";
import { payers } from "../costs";
import { companions, crewOf, joined, lockedWith, wayOf, whoOf, type RideForm, type Way } from "../together";
import { cityStays } from "../hotels";
import type { AppData, FlightOption, Member, SharedTrip, Traveler, Trip, TripCity } from "../model";
import { byStart, cityColor, coverArt, days, esc, fmtDate, fmtK, fmtNum, fmtRange, seedOf, uid, weekdays, today } from "../ui";
import { cityScene } from "../scenes";
import { routeMap } from "../map";
import { isNew, isOn, memberName, shareLink, sharePath, travelerId } from "../share";
import { trip as cleanTrip } from "../validate";
import { cityCounts, placesOverview } from "./city";
import { calendarTab } from "./calendar";
import { costsTab } from "./costs";
import { hotelsTab } from "./hotels";
import { PLANE, TOGETHER, TRAIN } from "./icons";
import { avatar } from "./travelers";

export const TRIP_TABS = [
  ["overview", "Overview"],
  ["calendar", "Calendar"],
  ["travelers", "Travelers"],
  ["flights", "Transport"],
  ["hotels", "Hotels"],
  ["costs", "Costs"],
  ["checklist", "Checklist &amp; notes"],
] as const;
export type TripTab = (typeof TRIP_TABS)[number][0];

const byId = (d: AppData) => new Map(d.travelers.map((t) => [t.id, t]));
export const tripDays = (t: Trip) => (t.startDate && t.endDate ? days(t.startDate, t.endDate) : (t.durationDays ?? t.cities.reduce((n, c) => n + c.nights, 0) + 1));
const when = (t: Trip) => (t.startDate ? fmtRange(t.startDate, t.endDate) : `${tripDays(t)} days · dates not set`);

/* ---------- list ---------- */

/** Where someone stands with a trip they were invited to. */
export type Standing = "invited" | "pending" | "confirmed" | "off";
const STANDING: Record<Standing, string> = { invited: "Invitation", pending: "Waiting to be accepted", confirmed: "Shared with you", off: "No longer shared" };

const sharedCard = (x: SharedTrip, s?: Standing) => `<div class="shared-card"><a class="trip-card" href="${esc(sharePath(x.title, x.id))}">
        <div class="trip-art">${coverArt([0, 1, 2, 3].map(cityColor), seedOf(x.id))}${s && s !== "confirmed" ? `<span class="chip${s === "invited" ? " warn" : ""}">${STANDING[s]}</span>` : ""}</div>
        <div class="trip-body"><h2>${esc(x.title)}</h2><p class="muted">${esc(x.startDate ? fmtRange(x.startDate, x.endDate) : "Dates not set")}</p></div></a>
        <button class="icon" data-action="forget-share" data-id="${esc(x.id)}" aria-label="Remove ${esc(x.title)} from your trips">✕</button></div>`;

export function tripsList(d: AppData, standing: Map<string, Standing> = new Map()): string {
  const count = d.trips.length + d.shared.length;
  const people = byId(d);
  const own = (t: Trip) => `<a class="trip-card" href="#/trips/${esc(t.id)}">
        <div class="trip-art">${coverArt(t.cities.map((_, i) => cityColor(i)), seedOf(t.id))}
          ${t.cities.some((c) => c.local) ? `<span class="vert">${t.cities.map((c) => esc(c.local ?? c.name)).join("·")}</span>` : ""}</div>
        <div class="trip-body">
          <p class="kicker">${t.cities.length} cities · ${tripDays(t)} days</p>
          <h2>${esc(t.title)}</h2>
          <p class="muted">${esc(when(t))}</p>
          <div class="trip-foot"><span class="stack-av">${t.travelers.map((x) => avatar(people.get(x.travelerId))).join("")}</span>
          <span class="muted small">${esc(t.cities.map((c) => c.name).slice(0, 3).join(" · "))}${t.cities.length > 3 ? " …" : ""}</span></div>
        </div></a>`;
  // Your trips and those shared with you, in one order.
  const cards = [...d.trips.map((t) => ({ startDate: t.startDate, html: own(t) })), ...d.shared.map((x) => ({ startDate: x.startDate, html: sharedCard(x, standing.get(x.id)) }))].sort(byStart);
  return `<section class="page">
    <header class="page-h row-h"><div><p class="kicker">Planner · ${count} trip${count === 1 ? "" : "s"}</p><h1 class="display">Trips</h1></div>
      <a class="btn" href="#/trips/new">+ New trip</a></header>
    <div class="trip-grid">
      ${cards.map((x) => x.html).join("")}
      ${count === 0 ? `<a class="trip-card add" href="#/trips/new"><span class="plus">+</span><h2>New trip</h2><p class="muted">Cities, dates and who's going</p></a>
      <div class="trip-card add"><h2>Try a sample trip</h2><p class="muted">Load a sample trip with two made-up travelers.</p><button class="btn ghost" data-action="load-sample">Load sample trip</button></div>` : ""}
    </div>
  </section>`;
}

/* ---------- form ---------- */

const cityRow = (c?: TripCity) => `<div class="arow city-row" data-row="city">
  <input type="hidden" name="city_id" value="${esc(c?.id ?? uid())}">
  <span class="drag" aria-hidden="true">⋮⋮</span>
  <label><span>City</span><input name="city_name" list="cities" required maxlength="80" value="${esc(c?.name ?? "")}" placeholder="Seoul"></label>
  <label class="w-s"><span>Nights</span><input name="city_nights" type="number" min="0" max="365" value="${c?.nights ?? 2}" required></label>
  <label><span>Plans (optional)</span><input name="city_plan" maxlength="1000" value="${esc(c?.plan ?? "")}"></label>
  <span class="moves"><button type="button" class="icon" data-action="row-up" aria-label="Move up">↑</button><button type="button" class="icon" data-action="row-down" aria-label="Move down">↓</button><button type="button" class="icon" data-action="remove-row" aria-label="Remove city">✕</button></span>
</div>`;
export const cityRowHtml = () => cityRow();

const travelerRow = (d: AppData, x?: { travelerId: string; departFrom: string; returnTo: string }) => `<div class="arow" data-row="tt">
  <label><span>Traveler</span><select name="tt_id" required data-action="pick-traveler">${d.travelers.map((p) => `<option value="${esc(p.id)}" data-home="${esc(p.homeAirport)}" ${x?.travelerId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
  <label class="w-s"><span>Departs from</span><input name="tt_from" list="airports" maxlength="3" pattern="[A-Za-z]{3}" placeholder="IAH" value="${esc(x?.departFrom ?? d.travelers[0]?.homeAirport ?? "")}"></label>
  <label class="w-s"><span>Returns to</span><input name="tt_to" list="airports" maxlength="3" pattern="[A-Za-z]{3}" placeholder="IAH" value="${esc(x?.returnTo ?? d.travelers[0]?.homeAirport ?? "")}"></label>
  <button type="button" class="icon" data-action="remove-row" aria-label="Remove traveler">✕</button>
</div>`;
export const travelerRowHtml = (d: AppData, x?: Trip["travelers"][number]) => travelerRow(d, x);

/** A new trip, or an existing trip's settings, which also hold its sharing. */
export function tripForm(d: AppData, t?: Trip, saved = true): string {
  const mode = t && !t.startDate && t.durationDays ? "duration" : "dates";
  return `<section class="page narrow">
    <a href="${t ? `#/trips/${esc(t.id)}` : "#/trips"}" class="back">← ${t ? esc(t.title) : "Trips"}</a>
    <h1 class="display">${t ? "Trip settings" : "New trip"}</h1>
    ${t ? shareCard(t, saved) : ""}
    <form id="trip-form" class="form" autocomplete="off" data-id="${esc(t?.id ?? "")}">
      <div class="card">
        <label><span>Trip name</span><input name="title" required maxlength="80" value="${esc(t?.title ?? "")}" placeholder="Spring in Japan"></label>
        <fieldset class="seg-ctl"><legend>When</legend>
          <label><input type="radio" name="mode" value="dates" ${mode === "dates" ? "checked" : ""}> Exact dates</label>
          <label><input type="radio" name="mode" value="duration" ${mode === "duration" ? "checked" : ""}> Just a length</label>
        </fieldset>
        <div class="grid3" data-mode="dates" ${mode === "duration" ? "hidden" : ""}>
          <label><span>Leave home</span><input type="date" name="startDate" value="${esc(t?.startDate ?? "")}"></label>
          <label><span>End</span><input type="date" name="endDate" value="${esc(t?.endDate ?? "")}"></label>
          <label><span>Reach the first city</span><select name="arriveOffsetDays">${["Same day", "Next day (overnight)", "2 days later", "3 days later"].map((l, i) => `<option value="${i}" ${(t?.arriveOffsetDays ?? 0) === i ? "selected" : ""}>${l}</option>`).join("")}</select></label>
          <label class="check"><input type="checkbox" name="flexibleDates" ${t?.flexibleDates ? "checked" : ""}> Dates are flexible</label>
        </div>
        <div class="grid3" data-mode="duration" ${mode === "dates" ? "hidden" : ""}>
          <label><span>Length (days)</span><input type="number" name="durationDays" min="1" max="365" value="${t?.durationDays ?? ""}"></label>
        </div>
      </div>
      <div class="card">
        <p class="kicker">Destinations, in order</p>
        <div id="city-rows">${(t?.cities.length ? t.cities : [undefined]).map((c) => cityRow(c)).join("")}</div>
        <button type="button" class="btn ghost" data-action="add-city">+ Add city</button>
        <p class="muted small" id="nights-sum"></p>
      </div>
      <div class="card">
        <p class="kicker">Who's going</p>
        ${
          d.travelers.length
            ? `<div id="tt-rows">${(t?.travelers.length ? t.travelers : [undefined]).map((x) => travelerRow(d, x)).join("")}</div>
          <button type="button" class="btn ghost" data-action="add-tt">+ Add traveler</button>`
            : `<div id="tt-rows"></div><p class="muted">Add traveler profiles first, then pick who's going. <a class="link" href="#/travelers/new">Add a traveler →</a></p>`
        }
      </div>
      <div class="card">
        <p class="kicker">Flight rules</p>
        <div class="grid3">
          <label><span>Target per ticket ($)</span><input type="number" name="target" min="0" value="${t?.budget.targetPerTicketUsd ?? 500}"></label>
          <label><span>Hard cap per ticket ($)</span><input type="number" name="cap" min="0" value="${t?.budget.capPerTicketUsd ?? 700}"></label>
          <label><span>Max connections</span><input type="number" name="maxConnections" min="0" max="5" value="${t?.budget.maxConnections ?? 1}"></label>
        </div>
      </div>
      <div class="form-foot">
        ${t ? `<button type="button" class="btn danger" data-action="delete-trip" data-id="${esc(t.id)}">Delete trip</button>` : "<span></span>"}
        <button class="btn" type="submit">Save trip</button>
      </div>
      <datalist id="cities">${CITIES.map((c) => `<option value="${esc(c.name)}">${esc(c.country)}</option>`).join("")}</datalist>
      <datalist id="airports">${AIRPORTS.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join("")}</datalist>
    </form>
  </section>`;
}

export function readTripForm(form: HTMLFormElement, existing?: Trip): Trip {
  const fd = new FormData(form);
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const all = (k: string) => fd.getAll(k).map((v) => String(v).trim());
  const ids = all("city_id"), names = all("city_name"), nights = all("city_nights"), plans = all("city_plan");
  const cities = ids
    .map((id, i) => {
      const name = names[i] ?? "";
      const p = findCity(name);
      // Keeps what this form doesn't show, such as the city's notes.
      return { ...existing?.cities.find((c) => c.id === id), id, name: p?.name ?? name, nights: Number(nights[i] || 0), plan: plans[i] ?? "", lat: p?.lat, lon: p?.lon, local: p?.local };
    })
    .filter((c) => c.name);
  const tids = all("tt_id"), froms = all("tt_from"), tos = all("tt_to");
  const seen = new Set<string>();
  const travelers = tids
    .map((travelerId, i) => ({ travelerId, departFrom: froms[i] ?? "", returnTo: tos[i] ?? "" }))
    .filter((x) => x.travelerId && !seen.has(x.travelerId) && seen.add(x.travelerId));
  const byDates = s("mode") !== "duration";
  return cleanTrip({
    ...(existing ?? {}),
    id: existing?.id ?? uid(),
    title: s("title"),
    startDate: byDates ? s("startDate") : "",
    endDate: byDates ? s("endDate") : "",
    durationDays: byDates ? undefined : s("durationDays"),
    arriveOffsetDays: byDates ? s("arriveOffsetDays") : 0,
    flexibleDates: byDates && fd.get("flexibleDates") === "on",
    cities,
    travelers,
    budget: { targetPerTicketUsd: s("target"), capPerTicketUsd: s("cap"), maxConnections: s("maxConnections") },
    flights: existing?.flights ?? [],
    hotels: existing?.hotels ?? [],
    places: existing?.places ?? [],
    locks: existing?.locks ?? {},
    todos: existing?.todos ?? [],
    notes: existing?.notes ?? "",
    created: existing?.created ?? today(),
  });
}

/* ---------- detail ---------- */

const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICON = {
  settings: icon(`<path d="M3 7h9M18 7h3M3 17h3M12 17h9"/><circle cx="15" cy="7" r="3"/><circle cx="9" cy="17" r="3"/>`),
  edit: icon(`<path d="M4 20l1-4.5L16.5 4a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.5 19 4 20zM14.5 6l3.5 3.5"/>`),
};

/** The address of a trip's pages. */
export const tripBase = (t: Trip, viewing?: string) => (viewing ? sharePath(t.title, viewing) : `#/trips/${esc(t.id)}`);
export const tabsNav = (base: string, tab: TripTab) => `<nav class="subtabs" aria-label="Trip sections"><div class="wrap">
    ${TRIP_TABS.map(([k, label]) => `<a href="${base}/${k}" class="${k === tab ? "on" : ""}" ${k === tab ? 'aria-current="page"' : ""}>${label}</a>`).join("")}
  </div></nav>`;

/** The route as a winding trail, with a pin at every city that opens its page. */
function trail(t: Trip, base: string): string {
  const n = t.cities.length, at = (i: number) => [i * 100 + 50, i % 2 ? 32 : 9] as const;
  const path = t.cities.slice(1).reduce((p, _, i) => {
    const [x, y] = at(i), [x2, y2] = at(i + 1);
    return `${p}C${x + 45} ${y} ${x2 - 45} ${y2} ${x2} ${y2}`;
  }, `M${at(0).join(" ")}`);
  return `<nav class="trail" aria-label="Route" style="--k:${n}"><svg viewBox="0 0 ${n * 100} 58" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/><path d="${path}"/></svg>
      <ol>${t.cities.map((c, i) => `<li><a href="${base}/city/${esc(c.id)}" style="--c:${cityColor(i)}"><i></i><span>${esc(c.name)}</span></a></li>`).join("")}</ol></nav>`;
}

/** `viewing` is the share id when this is someone else's trip: same pages, nothing to change. */
export function tripPage(d: AppData, t: Trip, tab: TripTab, viewing?: string, as = ""): string {
  const ro = !!viewing, base = tripBase(t, viewing);
  const people = byId(d);
  const nights = t.cities.reduce((n, c) => n + c.nights, 0);
  const locals = t.cities.map((c) => c.local ?? c.name);
  const art = `<div class="hero-art">${coverArt(t.cities.map((_, i) => cityColor(i)), seedOf(t.id) + 4)}</div>`;
  const chip = ro ? `<span class="chip">View only${as ? ` · ${esc(as)}` : ""}</span>` : "";
  const dates = `${esc(when(t))}${t.flexibleDates ? " · flexible" : ""}`;
  // The poster is for the overview; the other tabs get a slim bar, so their content comes first.
  const hero = tab === "overview" ? `<section class="trip-hero">
    ${art}
    <div class="hero-in">
      <div class="hero-top"><a href="#/trips" class="back">← Trips</a><span>${dates}</span>${chip}</div>
      <h1 class="poster" style="--n:${Math.max(6, t.title.length)}">${esc(t.title)}</h1>
      ${t.cities.length ? trail(t, base) : `<p class="hero-tag">No cities yet</p>`}
      <div class="hero-meta">
        <span class="stack-av">${t.travelers.map((x) => avatar(people.get(x.travelerId), "s-lg")).join("")}</span>
        ${([[tripDays(t), "day"], [t.cities.length, "cit"], [nights, "night"]] as const).map(([n, x]) => `<span class="stamp"><b>${n}</b> ${x === "cit" ? (n === 1 ? "city" : "cities") : n === 1 ? x : `${x}s`}</span>`).join("")}
        ${ro ? "" : `<div class="hero-acts"><a class="btn" href="${base}/edit" aria-label="Trip settings">${ICON.settings}<span>Trip settings</span></a></div>`}
      </div>
      ${locals.length ? `<aside class="hero-strip"><span class="vert">${locals.map(esc).join("·<wbr>")}</span></aside>` : ""}
    </div>
  </section>` : `<section class="trip-hero slim">
    ${art}
    <div class="wrap">
      <a href="#/trips" class="back" aria-label="Trips">←<span> Trips</span></a>
      <h1>${esc(t.title)}</h1>
      <span class="slim-when">${dates}</span>${chip}
    </div>
  </section>`;
  return `${hero}
  ${tabsNav(base, tab)}
  <section class="wrap tab-body">${
    tab === "overview" ? overview(t, ro, base) : tab === "travelers" ? travelersTab(d, t, ro) : tab === "flights" ? flightsTab(d, t, ro) : tab === "hotels" ? hotelsTab(t, ro) : tab === "costs" ? costsTab(d, t, sessionStorage.getItem(`waypoint:costs:${t.id}`) ?? "", Number(sessionStorage.getItem(`waypoint:costs-more:${t.id}`))) : tab === "calendar" ? calendarTab(d, t, base, sessionStorage.getItem(`waypoint:day:${t.id}`) ?? "", ro) : checklist(t, ro)
  }</section>`;
}

function overview(t: Trip, ro: boolean, base: string): string {
  const stays = cityStays(t);
  if (!t.cities.length) return `<div class="empty card"><h2>No cities yet</h2>${ro ? "" : `<a class="btn" href="#/trips/${esc(t.id)}/edit">Add destinations</a>`}</div>`;
  return `<div class="ov">
    <div class="card"><p class="kicker">Route</p>${routeMap(t)}</div>
    <aside class="card ov-side" aria-label="Nights in each city">
      <p class="kicker">Nights</p>
      <div class="tl">${t.cities.map((c, i) => `<button type="button" data-action="go-city" data-n="${i + 1}" style="--c:${cityColor(i)}"><b>${esc(c.name)}</b><small>${c.nights}n <i aria-hidden="true">›</i></small></button>`).join("")}</div>
    </aside>
  </div>
  <div class="cities">${stays
    .map(
      ({ c, a, b }, i) => `<a class="city" href="${base}/city/${esc(c.id)}" id="city-${i + 1}" style="--c:${cityColor(i)}">
      <div class="city-top">${cityScene(c.name, c.lat ?? 0)}<span class="num">${String(i + 1).padStart(2, "0")}</span><span class="loc">${esc(c.local ?? c.name)}</span></div>
      <div class="city-in">
        <p class="kicker">${a ? `${fmtDate(a)} – ${fmtDate(b)} · ` : ""}${c.nights} night${c.nights === 1 ? "" : "s"}</p>
        <h3>${esc(c.name)}</h3>
        ${c.plan ? `<p class="small">${esc(c.plan)}</p>` : ""}
        <p class="more-l"><span>${cityCounts(t, c.id)}</span></p>
      </div></a>`,
    )
    .join("")}</div>${placesOverview(t, ro)}`;
}

function travelersTab(d: AppData, t: Trip, ro: boolean): string {
  const people = byId(d);
  if (!t.travelers.length) return `<div class="empty card"><h2>No one is going yet</h2>${ro ? "" : `<a class="btn" href="#/trips/${esc(t.id)}/edit">Add travelers</a>`}</div>`;
  const first = t.cities[0]?.name ?? "?", last = t.cities[t.cities.length - 1]?.name ?? "?";
  const pto = t.startDate && t.endDate ? weekdays(t.startDate, t.endDate) : 0;
  return `${ro ? "" : `<p class="tab-acts"><a class="btn ghost" href="#/trips/${esc(t.id)}/edit">Edit travelers</a></p>`}<div class="people">${t.travelers
    .map((x) => {
      const p = people.get(x.travelerId);
      if (!p) return "";
      const pts = p.accounts.reduce((n, a) => n + a.balance, 0);
      return `<article class="card tt">
        <div class="tt-h">${avatar(p, "s-lg")}<div><h3>${esc(p.name)}</h3>${ro ? "" : `<a class="link sm" href="#/travelers/${esc(p.id)}">Profile →</a>`}</div></div>
        <div class="legs"><span class="ap">${esc(x.departFrom || "?")}</span><i></i><span>${esc(first)}</span><i class="dots"></i><span>${esc(last)}</span><i></i><span class="ap">${esc(x.returnTo || "?")}</span></div>
        ${pto ? `<div class="row"><span>Weekdays in the trip</span><strong>${pto}${p.ptoCapDays ? ` of ${p.ptoCapDays} cap` : ""}</strong></div>` : ""}
        ${ro ? "" : `<div class="row"><span>Points & miles</span><strong>${pts ? fmtNum(pts) : "—"}</strong></div>`}
        ${p.accounts.map((a) => `<div class="row sub"><span>${esc(programById(a.programId)?.name ?? a.customName ?? "Other")}</span><span>${fmtK(a.balance)}</span></div>`).join("")}
      </article>`;
    })
    .join("")}</div>`;
}

/* flights */
export const groupsFor = (d: AppData, t: Trip) => {
  const people = byId(d);
  const first = t.cities[0]?.name ?? "trip", last = t.cities[t.cities.length - 1]?.name ?? "trip";
  const legs = t.travelers.flatMap((x) => {
    const name = people.get(x.travelerId)?.name ?? "Traveler";
    return [
      { key: `out:${x.travelerId}`, title: `${name} · ${x.departFrom || "?"} → ${first}`, route: `${x.departFrom || "?"} → ${first}` },
      { key: `ret:${x.travelerId}`, title: `${name} · ${last} → ${x.returnTo || "?"}`, route: `${last} → ${x.returnTo || "?"}` },
    ];
  });
  return [...legs, { key: OTHER, title: "Other flights and trains", route: "" }];
};

const stopsText = (o: FlightOption) => {
  if (isTrain(o)) return o.stops ? `${o.stops} change${o.stops > 1 ? "s" : ""}` : "Direct";
  return o.stops ? `${o.stops} stop${o.stops > 1 ? "s" : ""}` : "Nonstop";
};

const andList = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const namesOf = (d: AppData, ids: string[]) => andList(ids.map((id) => d.travelers.find((p) => p.id === id)?.name ?? "Traveler"));
/** Who's on a ride, with a badge when they're on it together. */
function crewLine(d: AppData, t: Trip, all: FlightOption[]): string {
  const ids = crewOf(t, all), people = byId(d);
  if (!ids.length) return "";
  return `<span class="crew"><span class="stack-av">${ids.map((id) => avatar(people.get(id))).join("")}</span><span>${esc(namesOf(d, ids))}</span>${ids.length > 1 ? TOGETHER : ""}</span>`;
}
/** Tickets differ in price now and then. */
const samePrice = (all: FlightOption[]) => all.every((x) => x.priceUsd === all[0]!.priceUsd);
const totalOf = (t: Trip, all: FlightOption[]) => (samePrice(all) ? all[0]!.priceUsd * Math.max(1, crewOf(t, all).length) : all.reduce((n, x) => n + x.priceUsd * whoOf(t, x).length, 0));
const pointsText = (t: Trip, all: FlightOption[], fmt: (n: number) => string) => {
  const n = crewOf(t, all).length;
  return n > 1 && all.every((x) => x.points === all[0]!.points) ? `${fmt(all[0]!.points ?? 0)} each` : fmt(all.reduce((s, x) => s + (x.points ?? 0), 0));
};
/** "Booked", or for whom when that's not everyone on it. */
const bookedText = (d: AppData, t: Trip, all: FlightOption[]) => {
  const done = all.filter((x) => x.booked);
  return !done.length ? "" : done.length === all.length ? "Booked" : `Booked for ${namesOf(d, crewOf(t, done))} only`;
};

function ticket(d: AppData, t: Trip, all: FlightOption[], title: string, ro: boolean): string {
  const o = all[0]!, n = crewOf(t, all).length, even = samePrice(all), paid = all.every((x) => x.booked), some = bookedText(d, t, all);
  const diff = o.priceUsd - t.budget.targetPerTicketUsd, w = rideText(t, o);
  return `<article class="tk" data-flight="${esc(o.id)}" tabindex="0" role="button" aria-label="Details: ${esc(o.label)}">
    <div class="tk-main"><p class="kicker">${esc(title)} <span class="lk-b${paid ? " ok" : ""}">${paid ? "Booked" : "Locked"}</span></p>
      ${n > 1 ? crewLine(d, t, all) : ""}
      <div class="tk-route${isTrain(o) ? " rail" : ""}"><b>${esc(o.from || "?")}</b><i></i><b>${esc(o.to || "?")}</b></div>
      <div class="row"><span>Departs</span><strong>${esc(w.departs || "—")}</strong></div>
      <div class="row"><span>Arrives</span><strong>${esc(w.arrives || "—")}</strong></div>
      ${w.takes ? `<div class="row"><span>Travel time</span><strong>${w.takes}</strong></div>` : ""}
      <p class="tk-air">${esc(o.label)} · ${stopsText(o)}</p>
      ${some && !paid ? `<div class="row"><span>${esc(some)}</span></div>` : ""}
      ${all.some((x) => x.points) ? `<div class="row"><span>Points</span><strong>${pointsText(t, all, fmtK)}</strong></div>` : ""}
      ${o.bookOn ? `<div class="row"><span>Book on</span><strong>${esc(o.bookOn)}</strong></div>` : ""}
      ${ro ? "" : `<button class="more" data-action="edit-flight" data-id="${esc(o.id)}">Edit</button>`}</div>
    <div class="tk-stub"><small>${n < 2 ? "one-way" : even ? "one-way, each" : `one-way, for ${n}`}</small><b>$${fmtNum(even ? o.priceUsd : totalOf(t, all))}</b>${n > 1 && even ? `<small>$${fmtNum(totalOf(t, all))} for ${n}</small>` : ""}${isTrain(o) || paid || !even ? "<span></span>" : `<span class="vs ${diff <= 0 ? "ok" : "over"}">${diff >= 0 ? "+" : "−"}$${Math.abs(diff)} vs $${t.budget.targetPerTicketUsd}</span>`}</div>
  </article>`;
}

/** A checkbox drawn as an airplane or a train that turns green. */
const planeBox = (attrs: string, train = false) => `<span class="plane"><input type="checkbox" ${attrs}>${train ? TRAIN : PLANE}</span>`;
const bookedBox = (o: FlightOption | undefined, ro: boolean, where: string, on = !!o?.booked) =>
  planeBox(o ? `data-action="booked" data-id="${esc(o.id)}" data-where="${where}" ${on ? "checked" : ""} ${ro ? "disabled" : ""}` : "disabled", isTrain(o));

type Group = { keys: string[]; title: string; at: number; all?: FlightOption[] };

/** Everyone's legs, in date order. People on the same picked flight share one. */
function legCards(d: AppData, t: Trip): Group[] {
  const legs = groupsFor(d, t).filter((g) => g.key !== OTHER), done = new Set<string>(), out: Group[] = [];
  for (const g of legs) {
    if (done.has(g.key)) continue;
    const o = picked(t, g.key), all = o && companions(t, o);
    const keys = all && all.length > 1 ? legs.map((x) => x.key).filter((k) => all.some((x) => x.groupKey === k)) : [g.key];
    keys.forEach((k) => done.add(k));
    out.push({ keys, title: keys.length > 1 ? g.route : g.title, at: legTime(t, g.key), all });
  }
  return out;
}

/** Every leg and every trip in between, flights and trains alike, by departure. */
function tripsInOrder(d: AppData, t: Trip): Group[] {
  const others = joined(t, t.flights.filter((f) => f.groupKey === OTHER)).map((all): Group => ({ keys: [OTHER], title: all[0]!.from && all[0]!.to ? `${all[0]!.from} → ${all[0]!.to}` : "Other flights and trains", at: departure(t, all[0]!), all }));
  return [...legCards(d, t), ...others].sort((a, b) => a.at - b.at);
}

function flightChecklist(d: AppData, t: Trip, rows: Group[], ro: boolean): string {
  const paid = (r: Group) => !!r.all?.every((x) => x.booked);
  const n = rows.filter(paid).length;
  return `<div class="card fcheck"><div class="row-h"><h3>Flights and trains checklist</h3><span class="chip${n === rows.length ? " ok" : ""}">${n} / ${rows.length} booked</span></div>
    <ul>${rows.map((r) => {
      const o = r.all?.[0], some = r.all && !paid(r) ? bookedText(d, t, r.all) : "";
      return `<li><label${o ? "" : ' class="off"'}>${bookedBox(o, ro, "list", paid(r))}<span><b>${esc(r.title)}</b><small>${o ? esc([o.label, rideText(t, o).departs, rideText(t, o).takes, some].filter(Boolean).join(" · ")) : "Nothing locked in yet"}</small>${r.all && (r.keys.length > 1 || r.keys[0] === OTHER) ? crewLine(d, t, r.all) : ""}</span></label></li>`;
    }).join("")}</ul></div>`;
}

export function flightsTab(d: AppData, t: Trip, ro = false): string {
  const groups = tripsInOrder(d, t);
  const add = ro ? "" : `<button class="btn" data-action="add-flight">+ Add flight or train</button>`;
  if (!groups.length) return `<div class="empty card"><h2>No flights or trains yet</h2>${add}</div>`;
  const max = Math.max(t.budget.capPerTicketUsd, ...t.flights.map((f) => f.priceUsd)) * 1.05 || 1;
  const showAll = (k: string) => sessionStorage.getItem(`waypoint:showall:${t.id}:${k}`) === "1";
  const locked = groups.map((g) => (g.all && g.keys[0] !== OTHER ? ticket(d, t, g.all, g.title, ro) : "")).join("");
  return `${add ? `<p class="tab-acts">${add}</p>` : ""}${flightChecklist(d, t, groups, ro)}
    ${locked ? `<div class="tickets">${locked}</div>` : ""}
    ${t.flights.some((f) => !f.booked && !isTrain(f)) ? `<div class="legend"><span><i class="lg tgt"></i>$${t.budget.targetPerTicketUsd} target</span><span><i class="lg cap"></i>$${t.budget.capPerTicketUsd} cap</span><span><i class="lg on"></i>locked</span><span>Max ${t.budget.maxConnections} connection${t.budget.maxConnections === 1 ? "" : "s"}</span></div>` : ""}
    <div class="groups">${groups
      .map((g) => {
        const key = g.keys[0]!, isOther = key === OTHER, shared = g.keys.length > 1;
        const opts = isOther ? [g.all!] : joined(t, t.flights.filter((f) => g.keys.includes(f.groupKey)).sort(byDeparture(t)));
        const lk = isOther ? undefined : g.all?.[0]!.id;
        const all = showAll(key) || !lk;
        const rows = opts
          .filter((x) => all || x.some((o) => o.id === lk))
          .map((ride) => {
            const o = ride[0]!, on = ride.some((x) => x.id === lk), paid = ride.every((x) => x.booked), even = samePrice(ride);
            const bad = breaksRule(t, o), w = rideText(t, o);
            const lock = paid ? `<span class="bk">Booked</span>` : ro || isOther ? "<span></span>" : `<button class="lk${on ? " on" : ""}" data-action="lock" data-id="${esc(o.id)}" aria-pressed="${on}">${on ? "Unlock" : "Lock"}</button>`;
            return `<div class="br${on ? " on" : ""}${bad ? " bad" : ""}" data-flight="${esc(o.id)}" tabindex="0" role="button" aria-label="Details: ${esc(o.label)}">
            <div class="n">${isTrain(o) ? `<span class="kind">Train</span> ` : ""}${esc(o.label)}<small>${isTrain(o) && !isOther && o.from && o.to ? `${esc(o.from)} → ${esc(o.to)}<br>` : ""}${esc(w.departs)}${w.arrives ? ` → ${esc(w.arrives)}` : ""}${w.takes ? ` · ${w.takes}` : ""}${bad ? " · breaks a rule" : ""}</small>${shared || isOther ? crewLine(d, t, ride) : ""}</div>
            <div class="t"><div class="f" style="width:${((o.priceUsd / max) * 100).toFixed(1)}%"></div>${o.booked || isTrain(o) ? "" : `<i class="tgt" style="left:${((t.budget.targetPerTicketUsd / max) * 100).toFixed(1)}%"></i><i class="cap" style="left:${((t.budget.capPerTicketUsd / max) * 100).toFixed(1)}%"></i>`}</div>
            <div class="p">$${fmtNum(even ? o.priceUsd : totalOf(t, ride))}${crewOf(t, ride).length > 1 ? `<small>${even ? "each" : `for ${crewOf(t, ride).length}`}</small>` : ""}</div>
            ${lock}${ro ? "" : `<button class="ed" data-action="edit-flight" data-id="${esc(o.id)}" aria-label="Edit ${esc(o.label)}">${ICON.edit}Edit</button>`}</div>`;
          })
          .join("");
        return `<div class="card grp"><div class="row-h"><h3>${esc(g.title)}</h3>${ro || isOther ? "" : `<button class="link" data-action="add-flight" data-group="${esc(key)}">+ Add option</button>`}</div>
          ${opts.length ? `<div class="bars">${rows}</div>` : `<p class="muted small">No options yet.</p>`}
          ${lk && opts.length > 1 ? `<button class="link" data-action="show-all" data-group="${esc(key)}">${all ? "Hide other options" : `Show all options (${opts.length - 1})`}</button>` : ""}</div>`;
      })
      .join("")}</div>`;
}

/** Picks the travelers something is for. */
export function whoField(d: AppData, t: Trip, label: string, who?: string[]): string {
  if (!t.travelers.length) return "";
  const on = payers(t, who), people = byId(d);
  return `<fieldset class="seg-ctl who-f"><legend>${label}</legend>${t.travelers.map((x) => `<label><input type="checkbox" name="who" value="${esc(x.travelerId)}" data-out="${esc(x.departFrom)}" data-ret="${esc(x.returnTo)}" ${on.includes(x.travelerId) ? "checked" : ""}> ${esc(people.get(x.travelerId)?.name ?? "Traveler")}</label>`).join("")}</fieldset>`;
}
/** The travelers ticked, or undefined when that's everyone. */
export function readWho(form: HTMLFormElement): string[] | undefined {
  const boxes = [...form.querySelectorAll<HTMLInputElement>('[name="who"]')], on = boxes.filter((x) => x.checked);
  return on.length && on.length < boxes.length ? on.map((x) => x.value) : undefined;
}

const placeAttrs = (train: boolean) => (train ? `maxlength="40" placeholder="City or station"` : `list="airports" maxlength="3" pattern="[A-Za-z]{3}" placeholder="IAH"`);

/** Switches the open form between a flight, which has airports, and a train, which has stations. */
export function setKind(form: HTMLFormElement, train: boolean) {
  for (const name of ["from", "to"]) {
    const el = form.elements.namedItem(name) as HTMLInputElement;
    const box = document.createElement("div");
    box.innerHTML = `<input name="${name}" ${placeAttrs(train)}>`;
    el.replaceWith(box.firstElementChild!);
  }
  if (train && !form.dataset.id) (form.elements.namedItem("way") as HTMLSelectElement).value = OTHER; // trains are mostly between cities
  setLeg(form);
  form.querySelector(".plane svg")!.outerHTML = train ? TRAIN : PLANE;
}

/** Fills in the airports of a new flight from the way it goes and who's on it. */
export function setLeg(form: HTMLFormElement, typed = false) {
  if (form.dataset.id) return; // an existing one keeps its places and travelers
  const way = (form.elements.namedItem("way") as HTMLSelectElement).value, boxes = [...form.querySelectorAll<HTMLInputElement>('[name="who"]')];
  if (way === OTHER && !typed) boxes.forEach((x) => (x.checked = true));
  if (new FormData(form).get("kind") === "train") return;
  const first = boxes.find((x) => x.checked)?.dataset;
  for (const [name, code] of [["from", way === "out" ? first?.out : ""], ["to", way === "ret" ? first?.ret : ""]] as const) {
    const el = form.elements.namedItem(name) as HTMLInputElement;
    if (!typed || !el.value) el.value = code ?? "";
  }
}

export function flightForm(d: AppData, t: Trip, groupKey?: string, f?: FlightOption): string {
  const key = f?.groupKey ?? groupKey ?? groupsFor(d, t).find((x) => x.key === OTHER || !picked(t, x.key))!.key, way = wayOf({ groupKey: key });
  // A new option is for everyone who now travels that leg together.
  const all = f ? companions(t, f) : [], now = f ? undefined : picked(t, key), id = key.split(":")[1];
  const who = f ? crewOf(t, all) : now ? crewOf(t, companions(t, now)) : id && way !== OTHER ? [id] : undefined;
  const leg = t.travelers.find((x) => x.travelerId === who?.[0]);
  const first = t.cities[0]?.name ?? "trip", last = t.cities[t.cities.length - 1]?.name ?? "trip";
  const ways: [Way, string][] = [...(t.travelers.length ? ([["out", `Going there: home → ${first}`], ["ret", `Coming back: ${last} → home`]] as [Way, string][]) : []), [OTHER, "In between, or other"]];
  const fares = samePrice(all.length ? all : [{ priceUsd: 0 } as FlightOption]) ? "" : all.map((x) => `${namesOf(d, whoOf(t, x))} $${fmtNum(x.priceUsd)}`).join(", ");
  return `<form id="flight-form" class="form dlg-form" data-trip="${esc(t.id)}" data-id="${esc(f?.id ?? "")}" autocomplete="off">
    <div class="fd-h"><h3>${f ? `Edit ${kindOf(f)}` : "Add flight or train"}</h3><button type="button" class="x" data-action="close" aria-label="Close">✕</button></div>
    <div class="fd-b">
      <fieldset class="seg-ctl"><legend>Type</legend>
        <label><input type="radio" name="kind" value="flight" data-action="pick-kind" ${isTrain(f) ? "" : "checked"}> Flight</label>
        <label><input type="radio" name="kind" value="train" data-action="pick-kind" ${isTrain(f) ? "checked" : ""}> Train</label>
      </fieldset>
      ${whoField(d, t, "Travelers", who)}
      <label><span>Which way</span><select name="way" data-action="pick-leg">${ways.map(([k, name]) => `<option value="${k}" ${k === way ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></label>
      <label><span>Airline or train</span><input name="label" required maxlength="100" value="${esc(f?.label ?? "")}" placeholder="Korean Air nonstop"></label>
      <div class="grid2">
        <label><span>From</span><input name="from" ${placeAttrs(isTrain(f))} value="${esc(f?.from ?? (way === "out" ? leg?.departFrom : "") ?? "")}"></label>
        <label><span>To</span><input name="to" ${placeAttrs(isTrain(f))} value="${esc(f?.to ?? (way === "ret" ? leg?.returnTo : "") ?? "")}"></label>
        <label><span>Departs (local)</span><input name="depart" maxlength="40" value="${esc(f?.depart ?? "")}" placeholder="Fri 4/9 12:55 AM"></label>
        <label><span>Arrives (local)</span><input name="arrive" maxlength="40" value="${esc(f?.arrive ?? "")}" placeholder="Sat 4/10 5:15 AM"></label>
        <label><span>Stops</span><input name="stops" type="number" min="0" max="5" value="${f?.stops ?? 0}"></label>
        <label><span>Price per ticket ($)</span><input name="priceUsd" type="number" min="0" required value="${f?.priceUsd ?? ""}"></label>
        <label><span>Points (optional)</span><input name="points" type="number" min="0" value="${f?.points ?? ""}"></label>
        <label><span>Book on</span><input name="bookOn" maxlength="100" value="${esc(f?.bookOn ?? "")}" placeholder="Airline, rail or card site"></label>
      </div>
      ${fares ? `<p class="muted small">Prices now: ${esc(fares)}. A new price here is set for everyone on it.</p>` : ""}
      <label><span>Notes</span><textarea name="notes" rows="2" maxlength="1000">${esc(f?.notes ?? "")}</textarea></label>
      <label class="plane-l">${planeBox(`name="booked" ${all.length && all.every((x) => x.booked) ? "checked" : ""}`, isTrain(f))}<span>Booked</span></label>
      <div class="form-foot">${f ? `<button type="button" class="btn danger" data-action="delete-flight" data-id="${esc(f.id)}">Delete</button>` : "<span></span>"}<button class="btn" type="submit">Save</button></div>
    </div>
    <datalist id="airports">${AIRPORTS.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join("")}</datalist>
  </form>`;
}

export function flightDetail(d: AppData, t: Trip, id: string, ro = false): string {
  const o = t.flights.find((f) => f.id === id);
  if (!o) return "";
  const g = groupsFor(d, t).find((x) => x.key === o.groupKey), all = companions(t, o);
  const shared = crewOf(t, all).length > 1 && (o.groupKey === OTHER || t.locks[o.groupKey] === id), on = shared ? all : [o];
  const n = crewOf(t, on).length, even = samePrice(on), paid = on.every((x) => x.booked), both = lockedWith(t, o);
  const locked = t.locks[o.groupKey] === id, w = rideText(t, o);
  return `<div class="fd-h"><p class="kicker">${esc((shared ? g?.route || g?.title : g?.title) ?? "")}</p><h3>${esc(o.label)}</h3><button class="x" data-action="close" aria-label="Close">✕</button></div>
    <div class="fd-b">
      ${shared || o.groupKey === OTHER ? crewLine(d, t, on) : ""}
      <div class="seg${isTrain(o) ? " rail" : ""}"><b>${esc(o.from || "?")}</b><span class="muted">Departs</span><span class="tm">${esc(w.departs || "—")}</span></div>
      ${o.stops ? `<div class="lay">${isTrain(o) ? stopsText(o) : `${o.stops} connection${o.stops > 1 ? "s" : ""}`}</div>` : ""}
      <div class="seg${isTrain(o) ? " rail" : ""}"><b>${esc(o.to || "?")}</b><span class="muted">Arrives</span><span class="tm">${esc(w.arrives || "—")}</span></div>
      <dl class="kv">${w.takes ? `<dt>Travel time</dt><dd>${w.takes}</dd>` : ""}<dt>${isTrain(o) ? "Changes" : "Stops"}</dt><dd>${o.stops || stopsText(o)}</dd>${even ? `<dt>Price${n > 1 ? " each" : ""}</dt><dd>$${fmtNum(o.priceUsd)}</dd>` : on.map((x) => `<dt>${esc(namesOf(d, whoOf(t, x)))}</dt><dd>$${fmtNum(x.priceUsd)}</dd>`).join("")}${n > 1 ? `<dt>For ${n}</dt><dd>$${fmtNum(totalOf(t, on))}</dd>` : ""}${on.some((x) => x.points) ? `<dt>Points</dt><dd>${pointsText(t, on, fmtNum)}</dd>` : ""}${o.bookOn ? `<dt>Book on</dt><dd>${esc(o.bookOn)}</dd>` : ""}</dl>
      ${o.notes ? `<p class="pre small">${esc(o.notes)}</p>` : ""}
      <label class="plane-l">${bookedBox(o, ro, "detail", paid)}<span>${paid ? "Booked" : esc(bookedText(d, t, on)) || "Booked"}</span></label>
      ${ro ? "" : `<div class="form-foot"><button class="btn ghost" data-action="edit-flight" data-id="${esc(id)}">Edit</button>${on.some((x) => x.booked) || o.groupKey === OTHER ? "" : `<button class="btn ${locked ? "ghost" : ""}" data-action="lock" data-id="${esc(id)}">${locked ? "Unlock" : `Lock in this ${kindOf(o)}${both.length > 1 ? ` for ${esc(namesOf(d, crewOf(t, both)))}` : ""}`}</button>`}</div>`}
    </div>`;
}

export function readFlightForm(form: HTMLFormElement): RideForm {
  const fd = new FormData(form);
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const train = s("kind") === "train", place = (k: string) => (train ? s(k) : s(k).toUpperCase());
  return {
    mode: train ? "train" : undefined, label: s("label"), from: place("from"), to: place("to"), depart: s("depart"), arrive: s("arrive"),
    stops: Number(s("stops") || 0), priceUsd: Number(s("priceUsd") || 0), points: s("points") ? Number(s("points")) : undefined,
    bookOn: s("bookOn"), notes: s("notes"), booked: fd.has("booked") || undefined,
  };
}

function checklist(t: Trip, ro: boolean): string {
  const n = t.todos.filter((x) => x.done).length;
  return `<div class="two"><div class="card"><div class="row-h"><p class="kicker">Checklist</p><span class="chip">${n} / ${t.todos.length}</span></div>
    <div class="progress"><i style="width:${(n / Math.max(1, t.todos.length)) * 100}%"></i></div>
    <ul class="todo">${t.todos.map((x) => `<li><label><input type="checkbox" data-action="todo" data-id="${esc(x.id)}" ${x.done ? "checked" : ""} ${ro ? "disabled" : ""}><span>${esc(x.text)}</span></label>${ro ? "" : `<button class="icon" data-action="del-todo" data-id="${esc(x.id)}" aria-label="Delete item">✕</button>`}</li>`).join("")}</ul>
    ${ro ? "" : `<form id="todo-form" class="inline-form" autocomplete="off"><input name="text" maxlength="300" placeholder="Add a to-do" required><button class="btn" type="submit">Add</button></form>`}</div>
    <div class="notes-side">
    ${ro ? `<div class="card"><p class="kicker">Notes</p><p class="pre">${esc(t.notes) || "No notes yet."}</p></div>` : `<form class="card" id="notes-form"><p class="kicker">Notes</p><textarea name="notes" aria-label="Notes" rows="8" maxlength="5000">${esc(t.notes)}</textarea><button class="btn" type="submit">Save notes</button></form>`}
    <div class="card"><p class="kicker">Rules</p><ol class="rules">
      <li>${t.startDate ? `Dates: ${esc(fmtRange(t.startDate, t.endDate))}${t.flexibleDates ? " (flexible)" : ""}` : `Length: ${tripDays(t)} days, dates not set`}</li>
      <li>Target $${t.budget.targetPerTicketUsd} per one-way ticket, hard cap $${t.budget.capPerTicketUsd}.</li>
      <li>At most ${t.budget.maxConnections} connection${t.budget.maxConnections === 1 ? "" : "s"} each way.</li>
    </ol>${ro ? "" : `<a class="link" href="#/trips/${esc(t.id)}/edit">Edit rules →</a>`}</div>
    </div>
  </div>`;
}

const memberActs = (id: string, m: Member) =>
  `<span class="acts">${m.confirmed ? "" : `<button class="btn" data-action="member-ok" data-share="${esc(id)}" data-uid="${esc(m.uid)}">Accept</button>`}<button class="btn ghost" data-action="member-no" data-share="${esc(id)}" data-uid="${esc(m.uid)}">${m.confirmed ? "Remove" : "Decline"}</button></span>`;

/** Lets the creator say which traveler this person is. */
function whoSelect(d: AppData, t: Trip, m: Member): string {
  const id = travelerId(m), on = isOn(d, m, t), people = byId(d);
  const opts = t.travelers.map((x) => `<option value="${esc(x.travelerId)}" ${x.travelerId === id ? "selected" : ""}>${esc(people.get(x.travelerId)?.name ?? "Traveler")}</option>`);
  if (!on) opts.unshift(memberName(d, m) ? `<option value="${esc(m.traveler)}" selected>${esc(memberName(d, m))} (${isNew(m) ? "new traveler" : "add back"})</option>` : `<option value="" selected disabled>Choose a traveler</option>`);
  return `<label class="as"><span>Traveler</span><select data-action="member-as" data-share="${esc(t.shareId!)}" data-uid="${esc(m.uid)}">${opts.join("")}</select></label>`;
}

/** Shown to the owner before accepting someone who hasn't verified their email. */
const unverified = (m: Member) =>
  m.verified || m.confirmed ? "" : `<span class="unverified"><b>Email not verified</b> This person hasn't shown that the address is theirs. Check with them before you accept.</span>`;

export function memberList(d: AppData, id: string, list: Member[]): string {
  if (!list.length) return `<p class="muted">No one has asked to join yet</p>`;
  const seen = (at: string) => (Number.isNaN(Date.parse(at)) ? "" : `Last opened ${new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`);
  const trip = d.trips.find((t) => t.shareId === id);
  if (!trip) return "";
  return `<ul>${[...list]
    .sort((a, b) => Number(a.confirmed) - Number(b.confirmed) || b.at.localeCompare(a.at))
    .map((m) => `<li><span class="who"><b>${esc(m.email)}</b><small>${m.confirmed ? (isOn(d, m, trip) ? esc(seen(m.at)) : "Not on this trip, so can't see it") : "Wants to join"}</small>${unverified(m)}${whoSelect(d, trip, m)}</span>${memberActs(id, m)}</li>`)
    .join("")}</ul>`;
}

/** What the bell opens: everyone waiting for this account's OK. */
export function requestList(d: AppData, asks: { trip: Trip; m: Member }[]): string {
  if (!asks.length) return `<p class="muted">No requests right now</p>`;
  return `<ul>${asks
    .map(({ trip, m }) => {
      return `<li><span class="who"><b>${esc(m.email)}</b><span>Wants to join ${esc(trip.title)}</span>${unverified(m)}${whoSelect(d, trip, m)}</span>${memberActs(trip.shareId!, m)}</li>`;
    })
    .join("")}</ul>`;
}
export const requestDialog = (list: string) =>
  `<div class="fd-h"><h3>Requests</h3><button class="x" data-action="close" aria-label="Close">✕</button></div>
    <div class="fd-b share-b"><div class="people-in" id="requests" aria-live="polite">${list}</div></div>`;

export function invitePage(invite: AppData, me: Member | null): string {
  const t = invite.trips[0]!;
  const head = `<p class="kicker">${me ? "Waiting to be accepted" : "You're invited"}</p><h1 class="display sm">${esc(t.title)}</h1><p class="muted">${esc(t.startDate ? fmtRange(t.startDate, t.endDate) : "Dates not set")}</p>`;
  if (me) {
    const as = memberName(invite, me);
    return `<section class="page narrow center"><div class="card lock-card">${head}
      <p>You asked to join${as ? ` as <b>${esc(as)}</b>` : ""}. The trip opens here once its creator accepts you.</p>
      <button class="btn ghost" data-action="invite-change">Change my answer</button></div></section>`;
  }
  const option = (id: string, label: string, face = "") => `<label class="pick"><input type="radio" name="traveler" value="${esc(id)}" required>${face}<span>${esc(label)}</span></label>`;
  return `<section class="page narrow center"><div class="card lock-card">${head}
    <form id="invite-form" class="form">
      <fieldset class="picks"><legend>Which traveler are you?</legend>${invite.travelers.map((p) => option(p.id, p.name, avatar(p))).join("")}${option("new", "I'm not on this list")}
        <label class="pick-name"><span>Your name</span><input name="name" maxlength="40" autocomplete="name"></label></fieldset>
      <button class="btn" type="submit">Ask to join</button>
    </form></div></section>`;
}

/** Sharing in a trip's settings. It takes effect right away, so it sits outside the form and its Save. */
export function shareCard(t: Trip, saved: boolean): string {
  const link = t.shareId ? shareLink(t.title, t.shareId) : "";
  return `<section class="card form share-b" id="sharing" aria-label="Sharing"><p class="kicker">Sharing</p>${
      link
        ? `${saved ? "" : `<p class="err">Not saved yet. The link works once you're back online.</p>`}<input id="share-link" readonly data-action="share-copy" title="Copy link" aria-label="Link, press to copy" value="${esc(link)}">
      <button class="btn" data-action="share-copy">Copy link</button>
      <button class="btn danger" data-action="share-off">Stop sharing</button>
      <div class="people-in"><h4>People</h4><div id="members" aria-live="polite"><p class="muted">Loading…</p></div></div>`
        : `<button class="btn" data-action="share-on">Create link</button>`
    }</section>`;
}

export type { Traveler };
