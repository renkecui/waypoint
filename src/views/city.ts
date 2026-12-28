import { rideText } from "../calendar";
import { cityScene } from "../scenes";
import type { AppData, Place, Trip, TripCity } from "../model";
import { bookedNights, byCheckIn, cityStays } from "../hotels";
import { hasPlace, kindFor, mapLinks, mapUrl, readLink, ridesFor, cityFor, type Saved, type Spot } from "../places";
import { OTHER } from "../flights";
import { cityColor, esc, fmtDate } from "../ui";
import { hotelRow } from "./hotels";
import { TOGETHER } from "./icons";
import { ICON, tabsNav, tripBase } from "./trips";

/** Opens a spot in either app. `name` tells screen readers which one. */
export function mapButtons(s: Spot): string {
  const l = mapLinks(s), a = (href: string, app: string) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.name)} in ${app}">${app.replace(" Maps", "<span> Maps</span>")}</a>`;
  return `<span class="maps">${a(l.google, "Google Maps")}${a(l.apple, "Apple Maps")}</span>`;
}

function placeRow(p: Place, city: string, ro: boolean): string {
  return `<li class="pl${p.done ? " done" : ""}"><input type="checkbox" data-action="place-done" data-id="${esc(p.id)}" aria-label="Done: ${esc(p.name)}" ${p.done ? "checked" : ""} ${ro ? "disabled" : ""}>
    <div class="pl-n"><b>${esc(p.name)}</b>${p.note ? `<p class="pre small">${esc(p.note)}</p>` : ""}${mapButtons({ ...p, near: p.address || city })}</div>
    ${ro ? "" : `<button class="ed" data-action="edit-place" data-id="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">${ICON.edit}Edit</button>`}</li>`;
}
const placeList = (ps: Place[], city: string, ro: boolean) => `<ul class="pls">${[...ps].sort((a, b) => Number(!!a.done) - Number(!!b.done)).map((p) => placeRow(p, city, ro)).join("")}</ul>`;

const IMPORT = (cityId = "") => `<button class="btn ghost" data-action="import-places" data-city="${esc(cityId)}">Import saved places</button>`;

/** On the overview: the import button, and places whose city was taken off the trip. */
export function placesOverview(t: Trip, ro: boolean): string {
  const lost = t.places.filter((p) => !t.cities.some((c) => c.id === p.cityId));
  return `${ro ? "" : `<p class="tab-acts pl-imp">${IMPORT()}</p>`}${lost.length ? `<div class="card"><h3>Places not in a city on this trip</h3><p class="muted small">Their city was removed.${ro ? "" : " Edit them to pick another."}</p>${placeList(lost, "", ro)}</div>` : ""}`;
}
/** "2 hotels · 5 places" for a city's card. */
export function cityCounts(t: Trip, id: string): string {
  const n = (x: number, word: string) => (x ? `${x} ${word}${x === 1 ? "" : "s"}` : "");
  return [n(t.hotels.filter((h) => h.cityId === id).length, "hotel"), n(t.places.filter((p) => p.cityId === id).length, "place")].filter(Boolean).join(" · ");
}

/** Everything about one stop. */
export function cityPage(d: AppData, t: Trip, c: TripCity, viewing?: string): string {
  const ro = !!viewing, base = tripBase(t, viewing), i = t.cities.indexOf(c), { a, b } = cityStays(t)[i]!;
  const names = new Map(d.travelers.map((p) => [p.id, p.name])), scene = cityScene(c.name, c.lat ?? 0); // the banner is the color of its sky
  const link = (x: TripCity | undefined, label: (n: string) => string) => (x ? `<a class="back" href="${base}/city/${esc(x.id)}">${label(esc(x.name))}</a>` : "<span></span>");
  const add = (action: string, label: string, more = "") => (ro ? "" : `<button class="link sm" data-action="${action}" data-city="${esc(c.id)}" ${more}>${label}</button>`);
  const places = (kind: Place["kind"], title: string, none: string) => {
    const ps = t.places.filter((p) => p.cityId === c.id && p.kind === kind);
    return `<section class="card grp"><div class="row-h"><h2>${title}</h2>${add("add-place", "+ Add place", `data-kind="${kind}" aria-label="Add to ${title}"`)}</div>${ps.length ? placeList(ps, c.name, ro) : `<p class="muted small">${none}</p>`}</section>`;
  };
  const hotels = t.hotels.filter((h) => h.cityId === c.id).sort(byCheckIn), rides = ridesFor(t, c), booked = bookedNights(t, c.id);
  return `<section class="city-hero" style="background:${/fill="(#\w+)"/.exec(scene)![1]}">${scene}<div class="wrap"><div class="city-name" style="--c:${cityColor(i)}">
      <a href="${base}" class="back">← ${esc(t.title)}</a>
      <h1 class="display">${esc(c.name)}</h1>
      <p>${c.local && c.local !== c.name ? `${esc(c.local)} · ` : ""}${a ? `${fmtDate(a)} – ${fmtDate(b)} · ` : ""}${c.nights} night${c.nights === 1 ? "" : "s"}</p>
      ${mapButtons({ name: c.name, lat: c.lat, lon: c.lon })}
    </div></div></section>
  ${tabsNav(base, "overview")}
  <div class="wrap tab-body">
    ${ro ? "" : `<p class="tab-acts">${IMPORT(c.id)}</p>`}
    <div class="city-grid">
      ${places("do", "Things to do", "Nothing here yet.")}
      ${places("eat", "Places to eat", "Nothing here yet.")}
      <section class="card grp"><div class="row-h"><h2>Hotels</h2><span class="ht-h">${c.nights ? `<span class="chip${booked >= c.nights ? " ok" : ""}">${booked} / ${c.nights} booked</span>` : ""}${add("add-hotel", "+ Add hotel")}</span></div>
        ${hotels.length ? `<ul class="hts">${hotels.map((h) => hotelRow(h, c.name, ro)).join("")}</ul>` : `<p class="muted small">No hotels yet.</p>`}</section>
      <section class="card grp"><div class="row-h"><h2>Getting there and away</h2><a class="link sm" href="${base}/flights">All transport →</a></div>
        ${rides.length ? `<ul class="rides">${rides.map(({ f, way, who, booked: paid, spot }) => `<li><button class="ride" data-flight="${esc(f.id)}"><small>${way}${who.length && (f.groupKey !== OTHER || who.length < t.travelers.length) ? ` · ${esc(who.map((id) => names.get(id) ?? "Traveler").join(" and "))}` : ""} · ${paid ? "Booked" : "Planned"}</small>${who.length > 1 ? TOGETHER : ""}<b>${esc([f.from, f.to].filter(Boolean).join(" → ") || f.label)}</b><small>${esc(f.label)}</small><small>${esc([rideText(t, f).departs, rideText(t, f).arrives].filter(Boolean).join(" → "))}${rideText(t, f).takes ? ` · ${rideText(t, f).takes}` : ""}</small></button>${mapButtons(spot)}</li>`).join("")}</ul>` : `<p class="muted small">No flights or trains picked for this city yet.</p>`}</section>
      <section class="card grp wide"><h2>Notes</h2>${c.plan ? `<p class="pre">${esc(c.plan)}</p>` : ""}
        ${ro ? (c.notes ? `<p class="pre">${esc(c.notes)}</p>` : c.plan ? "" : `<p class="muted small">No notes yet.</p>`) : `<form id="city-notes-form" class="form" data-city="${esc(c.id)}"><textarea name="notes" rows="5" maxlength="3000" aria-label="Notes for ${esc(c.name)}">${esc(c.notes ?? "")}</textarea><button class="btn" type="submit">Save notes</button></form>`}</section>
    </div>
    <nav class="city-nav" aria-label="Other cities">${link(t.cities[i - 1], (n) => `← ${n}`)}${link(t.cities[i + 1], (n) => `${n} →`)}</nav>
  </div>`;
}

/* ---------- add and edit ---------- */

const cityOptions = (t: Trip, on: string) => t.cities.map((c) => `<option value="${esc(c.id)}" ${c.id === on ? "selected" : ""}>${esc(c.name)}</option>`).join("");
const kindOptions = (on: Place["kind"]) => `<option value="do" ${on === "do" ? "selected" : ""}>Things to do</option><option value="eat" ${on === "eat" ? "selected" : ""}>Places to eat</option>`;

export function placeForm(t: Trip, cityId: string, kind: Place["kind"], p?: Place): string {
  const on = t.cities.some((c) => c.id === cityId);
  return `<form id="place-form" class="form dlg-form" data-trip="${esc(t.id)}" data-id="${esc(p?.id ?? "")}" autocomplete="off">
    <div class="fd-h"><h3>${p ? "Edit place" : "Add place"}</h3><button type="button" class="x" data-action="close" aria-label="Close">✕</button></div>
    <div class="fd-b">
      <label><span>Name</span><input name="name" required maxlength="120" value="${esc(p?.name ?? "")}" placeholder="Night market"></label>
      <div class="grid2">
        <label><span>Type</span><select name="kind">${kindOptions(kind)}</select></label>
        <label><span>City</span><select name="city" required>${on ? "" : `<option value="" selected disabled>Choose a city</option>`}${cityOptions(t, cityId)}</select></label>
      </div>
      <label><span>Google Maps or Apple Maps link (optional)</span><input name="url" type="url" maxlength="1500" value="${esc(p?.url ?? "")}" placeholder="https://"></label>
      <p class="muted small">Without a link, the map buttons search for the name.</p>
      <label><span>Notes</span><textarea name="note" rows="2" maxlength="1000">${esc(p?.note ?? "")}</textarea></label>
      <div class="form-foot">${p ? `<button type="button" class="btn danger" data-action="delete-place" data-id="${esc(p.id)}">Delete</button>` : "<span></span>"}<button class="btn" type="submit">Save</button></div>
    </div></form>`;
}

export function readPlaceForm(form: HTMLFormElement, was?: Place): Omit<Place, "id"> {
  const fd = new FormData(form), s = (k: string) => String(fd.get(k) ?? "").trim();
  const url = mapUrl(s("url")) || undefined, { lat, lon, address } = url === was?.url ? { lat: was?.lat, lon: was?.lon, address: was?.address } : readLink(url ?? "");
  return { cityId: s("city"), kind: s("kind") === "eat" ? "eat" : "do", name: s("name"), note: s("note"), url, lat, lon, address, done: was?.done };
}

/* ---------- import ---------- */

export const importForm = (cityId = "") => `<form id="import-form" class="form dlg-form" data-city="${esc(cityId)}" autocomplete="off">
    <div class="fd-h"><h3>Import saved places</h3><button type="button" class="x" data-action="close" aria-label="Close">✕</button></div>
    <div class="fd-b">
      <p>Places near your cities are sorted for you. You check the list before anything is added.</p>
      <h4>From Google Maps</h4>
      <ol class="steps"><li>Open <a href="https://takeout.google.com/" target="_blank" rel="noopener noreferrer">Google Takeout</a> and choose Deselect all.</li><li>Select <b>Saved</b> for your lists, and <b>Maps (your places)</b> for starred places.</li><li>Export, unzip the download, then choose the .csv and .json files here.</li></ol>
      <label><span>Files from Google Takeout</span><input type="file" name="files" accept=".csv,.json,text/csv,application/json" multiple></label>
      <h4>From Apple Maps, or by hand</h4>
      <p class="muted small">Apple has no way to export guides. Paste place names or links instead, one per line.</p>
      <label><span>Names or map links</span><textarea name="text" rows="4" maxlength="100000"></textarea></label>
      <p class="muted small">Files are read on this device. Only the places you add are saved.</p>
      <div class="form-foot"><span></span><button class="btn" type="submit">Next</button></div>
    </div></form>`;

export interface Draft { p: Saved; cityId: string; kind: Place["kind"] }
/** Sorts what was read into cities, leaving out repeats and what the trip already has. */
export function sortSaved(t: Trip, list: { p: Saved; fallback?: string }[]): { drafts: Draft[]; repeats: number } {
  const drafts: Draft[] = [], seen: { name: string; url?: string; cityId: string }[] = [...t.places];
  let repeats = 0;
  for (const { p, fallback } of list) {
    const cityId = cityFor(t, p) || (p.lat === undefined ? (fallback ?? "") : ""), key = { name: p.name, url: p.url, cityId };
    if (hasPlace(seen, key)) repeats++;
    else seen.push(key), drafts.push({ p, cityId, kind: kindFor(p) });
  }
  return { drafts, repeats };
}

export function reviewForm(t: Trip, drafts: Draft[], repeats: number): string {
  const row = ({ p, cityId, kind }: Draft, i: number) => `<li><div>${p.name ? `<b>${esc(p.name)}</b>` : `<input name="name_${i}" maxlength="120" placeholder="Name this place" aria-label="Name for ${esc(p.url)}">`}${p.address || p.list ? `<small>${esc(p.address || p.list)}</small>` : ""}</div>
      <select name="city_${i}" aria-label="City for ${esc(p.name || "this place")}"><option value="">Leave out</option>${cityOptions(t, cityId)}</select>
      <select name="kind_${i}" aria-label="Type for ${esc(p.name || "this place")}">${kindOptions(kind)}</select></li>`;
  const all = drafts.map((x, i) => ({ x, html: row(x, i) })), on = all.filter(({ x }) => x.cityId), off = all.filter(({ x }) => !x.cityId);
  const list = (l: typeof all) => `<ul class="rev">${l.map((x) => x.html).join("")}</ul>`;
  return `<form id="review-form" class="form dlg-form" autocomplete="off">
    <div class="fd-h"><h3>Check your places</h3><button type="button" class="x" data-action="close" aria-label="Close">✕</button></div>
    <div class="fd-b">
      <p>${on.length ? `${on.length} matched to this trip.` : "None could be matched to a city on this trip."}${repeats ? ` ${repeats} already here, so left out.` : ""}</p>
      ${on.length ? list(on) : ""}
      ${off.length ? `<details ${on.length ? "" : "open"}><summary>${off.length} not matched to a city</summary><p class="muted small">These are left out unless you pick a city.</p>${list(off)}</details>` : ""}
      <div class="form-foot"><button type="button" class="btn ghost" data-action="import-places">Back</button><button class="btn" type="submit" ${drafts.length ? "" : "disabled"}>Add to trip</button></div>
    </div></form>`;
}

/** The places kept in the review, or the field that still needs a name. */
export function readReview(form: HTMLFormElement, drafts: Draft[]): { places: Omit<Place, "id">[]; missing?: HTMLInputElement } {
  const fd = new FormData(form), places: Omit<Place, "id">[] = [];
  for (const [i, { p }] of drafts.entries()) {
    const cityId = String(fd.get(`city_${i}`) ?? ""), name = p.name || String(fd.get(`name_${i}`) ?? "").trim();
    if (!cityId) continue;
    if (!name) return { places, missing: form.elements.namedItem(`name_${i}`) as HTMLInputElement };
    places.push({ cityId, kind: fd.get(`kind_${i}`) === "eat" ? "eat" : "do", name, note: p.note, url: p.url, address: p.address, lat: p.lat, lon: p.lon });
  }
  return { places };
}
