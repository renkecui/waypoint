import { bookedNights, byCheckIn, cityStays, nightsOf } from "../hotels";
import type { AppData, HotelStay, Trip } from "../model";
import { esc, fmtDate, fmtK, fmtNum } from "../ui";
import { mapButtons } from "./city";
import { ICON, readWho, whoField } from "./trips";

const BED = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5v14M3 16h18M21 19v-6a3 3 0 0 0-3-3h-7v6M7 13.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z"/></svg>`;
/** A checkbox drawn as a bed that turns green. */
const bedBox = (attrs: string) => `<span class="plane bed"><input type="checkbox" ${attrs}>${BED}</span>`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function hotelRow(h: HotelStay, city: string, ro: boolean): string {
  const n = nightsOf(h);
  const dates = h.checkIn && h.checkOut ? `${fmtDate(h.checkIn)} – ${fmtDate(h.checkOut)} · ${plural(n, "night")}` : h.checkIn ? `From ${fmtDate(h.checkIn)}` : h.checkOut ? `Until ${fmtDate(h.checkOut)}` : "Dates not set";
  const cost = [h.priceUsd || !h.points ? `$${fmtNum(Math.round(h.priceUsd))}` : "", h.points ? `${fmtK(h.points)} pts` : ""].filter(Boolean).join(" + ");
  return `<li class="ht">${bedBox(`data-action="hotel-booked" data-id="${esc(h.id)}" aria-label="Booked: ${esc(h.name)}" ${h.booked ? "checked" : ""} ${ro ? "disabled" : ""}`)}
    <div class="ht-n"><b>${esc(h.name)}</b><small>${esc(dates)}${h.bookOn ? ` · ${esc(h.bookOn)}` : ""}</small>${h.notes ? `<p class="pre small">${esc(h.notes)}</p>` : ""}${mapButtons({ name: h.name, near: city })}</div>
    <div class="ht-p"><b>${cost}</b>${n > 1 && h.priceUsd ? `<small>$${fmtNum(Math.round(h.priceUsd / n))} a night</small>` : ""}</div>
    ${ro ? "" : `<button class="ed" data-action="edit-hotel" data-id="${esc(h.id)}" aria-label="Edit ${esc(h.name)}">${ICON.edit}Edit</button>`}</li>`;
}

export function hotelsTab(t: Trip, ro = false): string {
  const stays = cityStays(t);
  const lost = t.hotels.filter((h) => !t.cities.some((c) => c.id === h.cityId)).sort(byCheckIn);
  if (!stays.length && !lost.length) return `<div class="empty card"><h2>No cities yet</h2>${ro ? "" : `<p class="muted">Hotels are grouped by city.</p><a class="btn" href="#/trips/${esc(t.id)}/edit">Add destinations</a>`}</div>`;
  const total = t.cities.reduce((n, c) => n + c.nights, 0);
  const done = t.cities.reduce((n, c) => n + bookedNights(t, c.id), 0);
  const booked = t.hotels.filter((h) => h.booked);
  const usd = booked.reduce((n, h) => n + h.priceUsd, 0), points = booked.reduce((n, h) => n + (h.points ?? 0), 0);
  const list = (hs: HotelStay[], city = "") => (hs.length ? `<ul class="hts">${hs.map((h) => hotelRow(h, city, ro)).join("")}</ul>` : `<p class="muted small">No hotels yet.</p>`);
  return `${ro || !stays.length ? "" : `<p class="tab-acts"><button class="btn" data-action="add-hotel">+ Add hotel</button></p>`}
    <div class="card ht-sum"><div class="stat"><b>${done} / ${total}</b><span>nights booked</span></div><div class="stat"><b>$${fmtNum(Math.round(usd))}</b><span>booked</span></div>${points ? `<div class="stat"><b>${fmtK(points)}</b><span>points</span></div>` : ""}</div>
    <div class="groups">${stays
      .map(({ c, a, b }) => {
        const n = bookedNights(t, c.id);
        return `<div class="card grp"><div class="row-h"><div><h3>${esc(c.name)}</h3><p class="muted small">${a ? `${fmtDate(a)} – ${fmtDate(b)} · ` : ""}${plural(c.nights, "night")}</p></div>
          <span class="ht-h">${c.nights ? `<span class="chip${n >= c.nights ? " ok" : ""}">${n} / ${c.nights} booked</span>` : ""}${ro ? "" : `<button class="link sm" data-action="add-hotel" data-city="${esc(c.id)}" aria-label="Add hotel in ${esc(c.name)}">+ Add hotel</button>`}</span></div>
          ${list(t.hotels.filter((h) => h.cityId === c.id).sort(byCheckIn), c.name)}</div>`;
      })
      .join("")}
      ${lost.length ? `<div class="card grp"><div class="row-h"><div><h3>Not in a city on this trip</h3><p class="muted small">Their city was removed.${ro ? "" : " Edit them to pick another."}</p></div></div>${list(lost)}</div>` : ""}</div>`;
}

export function hotelForm(d: AppData, t: Trip, cityId?: string, h?: HotelStay): string {
  const stays = cityStays(t);
  const at = h ? stays.find((s) => s.c.id === h.cityId) : stays.find((s) => s.c.id === cityId) ?? stays.find((s) => bookedNights(t, s.c.id) < s.c.nights) ?? stays[0];
  return `<form id="hotel-form" class="form dlg-form" data-trip="${esc(t.id)}" data-id="${esc(h?.id ?? "")}" autocomplete="off">
    <div class="fd-h"><h3>${h ? "Edit hotel" : "Add hotel"}</h3><button type="button" class="x" data-action="close" aria-label="Close">✕</button></div>
    <div class="fd-b">
      <label><span>City</span><select name="city" required data-action="pick-stay">${at ? "" : `<option value="" selected disabled>Choose a city</option>`}${stays.map((s) => `<option value="${esc(s.c.id)}" data-in="${s.a}" data-out="${s.b}" ${s === at ? "selected" : ""}>${esc(s.c.name)}${s.a ? ` · ${fmtDate(s.a)} – ${fmtDate(s.b)}` : ""}</option>`).join("")}</select></label>
      <label><span>Hotel name</span><input name="name" required maxlength="100" value="${esc(h?.name ?? "")}" placeholder="Harbor View Hotel"></label>
      <div class="grid2">
        <label><span>Check in</span><input type="date" name="checkIn" value="${esc(h ? h.checkIn : at?.a)}"></label>
        <label><span>Check out</span><input type="date" name="checkOut" value="${esc(h ? h.checkOut : at?.b)}"></label>
        <label><span>Total price ($)</span><input name="priceUsd" type="number" min="0" step="any" value="${h?.priceUsd || ""}"></label>
        <label><span>Points (optional)</span><input name="points" type="number" min="0" value="${h?.points ?? ""}"></label>
      </div>
      <label><span>Book on</span><input name="bookOn" maxlength="100" value="${esc(h?.bookOn ?? "")}" placeholder="Hotel site or card portal"></label>
      ${whoField(d, t, "Who's staying", h?.who)}
      <label><span>Notes</span><textarea name="notes" rows="2" maxlength="1000">${esc(h?.notes ?? "")}</textarea></label>
      <label class="plane-l">${bedBox(`name="booked" ${h?.booked ? "checked" : ""}`)}<span>Booked</span></label>
      <div class="form-foot">${h ? `<button type="button" class="btn danger" data-action="delete-hotel" data-id="${esc(h.id)}">Delete</button>` : "<span></span>"}<button class="btn" type="submit">Save</button></div>
    </div>
  </form>`;
}

export function readHotelForm(form: HTMLFormElement): Omit<HotelStay, "id"> {
  const fd = new FormData(form);
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  return {
    cityId: s("city"), name: s("name"), checkIn: s("checkIn"), checkOut: s("checkOut"), priceUsd: Number(s("priceUsd") || 0),
    points: s("points") ? Number(s("points")) : undefined, bookOn: s("bookOn"), notes: s("notes"), booked: fd.has("booked") || undefined, who: readWho(form),
  };
}
