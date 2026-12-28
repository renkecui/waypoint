import { calendarBars, calendarSpan, clock, rideText, tripEvents, type CalBar } from "../calendar";
import { landmarkArt, landmarkFor } from "../landmarks";
import type { AppData, Trip } from "../model";
import { addDays, cityColor, days, esc, fmtDate } from "../ui";
import { PLANE, TRAIN } from "./icons";

const BED = `<svg class="bed" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5v14M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6M7 12.5h.01"/></svg>`;
const CAL = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4"/></svg>`;
const ICONS = { flight: PLANE, train: TRAIN, hotel: BED, city: "" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1]!;
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const pos = (from: string, iso: string) => days(from, iso) - 1;

/** What a hotel means on a day it's on. */
const hotelOn = (e: CalBar, day: string) => (e.out || (day === e.last && e.last > e.day) ? "Check out" : day === e.day ? "Check in" : "Staying");

/** One row of seven days, each in two halves: city bars first, then everything else, each in the first free line. */
function week(t: Trip, from: string, events: CalBar[], first: string, last: string, chosen: string): string {
  const to = addDays(from, 6), lanes: number[] = [];
  const here = events.filter((e) => e.day <= to && e.last >= from), top = here.some((e) => e.kind === "city") ? 1 : 0;
  const bars = here.map((e) => {
    const a = e.day < from ? from : e.day, b = e.last > to ? to : e.last;
    const start = pos(from, a) * 2 + (e.halfStart && a === e.day ? 2 : 1), end = pos(from, b) * 2 + (e.halfEnd && b === e.last ? 2 : 3); // grid lines
    let lane = e.kind === "city" ? 0 : top;
    while ((lanes[lane] ?? 0) > start) lane++;
    lanes[lane] = end;
    const cls = `cal-e ${e.kind === "city" ? "stop" : e.kind}${e.day < from ? " cut-l" : ""}${e.last > to ? " cut-r" : ""}${e.halfStart && a === e.day ? " half-l" : ""}${e.halfEnd && b === e.last ? " half-r" : ""}${end - start === 1 ? " tiny" : ""}${e.booked ? " ok" : ""}`;
    const c = e.city === undefined ? undefined : t.cities[e.city];
    return `<span class="${cls}${end - start < 3 ? " one" : ""}" style="grid-column:${start}/${end};grid-row:${lane + 1}${c ? `;--c:${cityColor(e.city!)}` : ""}">${c ? `<svg class="lm" viewBox="-2 -6 52 54">${landmarkArt(landmarkFor(c.name, c.lat ?? 0))}</svg><b>${esc(c.name)}</b>` : `${ICONS[e.kind]}<b>${esc(e.title)}</b>`}</span>`;
  });
  const cells = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(from, i), on = events.filter((e) => e.day <= day && e.last >= day);
    const n = Number(day.slice(8)), name = n === 1 || day === first ? `<em>${month(day).slice(0, 3)}</em> ${n}` : String(n);
    if (day < first || day > last) return `<span class="cal-d out" style="grid-column:${i + 1}"><i>${name}</i></span>`;
    const says = [fmtDate(day), ...on.map((e) => (e.kind === "hotel" ? `${{ "Check in": "check in to", "Check out": "check out of", Staying: "staying at" }[hotelOn(e, day)]} ${e.title}` : e.kind === "city" ? e.title : `${e.kind} ${e.title}`))].join(", ");
    return `<button class="cal-d${day === chosen ? " on" : ""}" style="grid-column:${i + 1}" data-action="cal-day" data-day="${day}" aria-pressed="${day === chosen}" aria-label="${esc(says)}"><i>${name}</i></button>`;
  });
  return `<div class="cal-w" style="--n:${Math.max(3, lanes.length)}">${cells.join("")}<div class="cal-es" aria-hidden="true">${bars.join("")}</div></div>`;
}

function agenda(t: Trip, day: string, events: CalBar[], base: string): string {
  const on = events.filter((e) => e.day <= day && e.last >= day);
  const city = on.filter((e) => e.kind === "city"), rest = on.filter((e) => e.kind !== "city");
  const row = (e: CalBar) => {
    const landing = e.flight && day === e.last && e.last !== e.day, during = e.flight && day > e.day && day < e.last;
    const time = landing ? e.endTime : during ? undefined : e.time;
    const top = e.kind === "hotel" ? hotelOn(e, day) : [landing ? "Arrives" : during ? "On the way" : "Departs", time === undefined ? "" : clock(time)].filter(Boolean).join(" ");
    const [a, b] = e.stay ?? ["", ""], n = pos(a || day, b || day), w = e.flight && rideText(t, e.flight);
    const long = w ? [w.arrives ? `${w.departs} → ${w.arrives}` : w.departs, w.takes].filter(Boolean).join(" · ") : a && b ? `${fmtDate(a)} – ${fmtDate(b)} · ${n} night${n === 1 ? "" : "s"}` : "";
    const sub = [e.detail, e.who.join(", "), e.together ? "Traveling together" : ""].filter(Boolean).join(" · ");
    const inside = `<span class="ic ${e.kind}">${ICONS[e.kind]}</span><span class="t"><small>${esc(top)}</small><b>${esc(e.title)}</b>${long ? `<span class="small">${esc(long)}</span>` : ""}${sub ? `<span class="small muted">${esc(sub)}</span>` : ""}</span>${e.booked ? `<span class="chip ok">Booked</span>` : ""}`;
    return `<li>${e.flight ? `<button class="ag" data-flight="${esc(e.flight.id)}">${inside}</button>` : `<a class="ag" href="${base}/hotels">${inside}</a>`}</li>`;
  };
  return `<aside class="card cal-day" aria-live="polite"><p class="kicker">Day ${pos(t.startDate, day) + 1 > 0 ? pos(t.startDate, day) + 1 : "before"}</p><h3>${esc(fmtDate(day))}</h3>
    ${city.map((e) => `<a class="ag-c" style="--c:${cityColor(e.city!)}" href="${base}/city/${esc(t.cities[e.city!]!.id)}"><b>${esc(e.title)}</b><span aria-hidden="true">→</span>${e.detail ? `<p>${esc(e.detail)}</p>` : ""}</a>`).join("")}
    ${rest.length ? `<ul>${rest.map(row).join("")}</ul>` : city.length ? "" : `<p class="muted">Nothing planned</p>`}</aside>`;
}

/** Today where the person is; `today()` in ui.ts is the date in UTC. */
const hereToday = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())).toISOString().slice(0, 10);
};

/** The trip's weeks, and what's on for the day that's picked: at first today during the trip, otherwise its first day. */
export function calendarTab(d: AppData, t: Trip, base: string, picked: string, ro = false, now = hereToday()): string {
  if (!t.startDate) return `<div class="empty card"><h2>No dates yet</h2><p class="muted">The calendar shows up once the trip has dates.</p>${ro ? "" : `<a class="btn" href="${base}/edit">Set dates</a>`}</div>`;
  const { events: planned, undated } = tripEvents(d, t), events = calendarBars(planned), [first, last] = calendarSpan(t, events);
  const chosen = picked >= first && picked <= last ? picked : now > t.startDate && now <= (t.endDate || last) ? now : t.startDate;
  const weeks: string[] = [];
  for (let w = addDays(first, -weekday(first)); w <= last; w = addDays(w, 7)) weeks.push(week(t, w, events, first, last, chosen));
  const y = (iso: string) => iso.slice(0, 4), name = first.slice(0, 7) === last.slice(0, 7) ? `${month(first)} ${y(first)}` : `${month(first)}${y(first) === y(last) ? "" : ` ${y(first)}`} – ${month(last)} ${y(last)}`;
  return `<div class="cal-h"><h2>${name}</h2><button class="btn" data-action="cal-connect">${CAL}Add to my calendar</button></div>
  <div class="cal-2"><div class="cal"><div class="cal-n" aria-hidden="true">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((x) => `<span>${x}</span>`).join("")}</div>${weeks.join("")}</div>
  ${agenda(t, chosen, events, base)}</div>
  ${undated.length ? `<p class="muted small">Not shown, because the departure has no day: ${esc(undated.join(", "))}</p>` : ""}`;
}

/** Where to subscribe to a trip's private link. */
export const calendarLinks = (url: string) => {
  const webcal = url.replace(/^https?:/, "webcal:");
  return { google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`, apple: webcal, url };
};

/** `url` is the private link once it's on. */
export function connectDialog(t: Trip, url: string | undefined, ro: boolean): string {
  const l = url && calendarLinks(url);
  const file = `<button class="link sm" data-action="cal-file">Download a file instead</button>`;
  return `<div class="fd-h"><h3>Add to my calendar</h3><button class="x" data-action="close" aria-label="Close">✕</button></div>
    <div class="fd-b cal-c">${
      l
        ? `<a class="btn" href="${esc(l.google)}" target="_blank" rel="noopener noreferrer">Google Calendar</a><p class="muted small">Do this on a computer. The trip then shows up on your phone too.</p>
      <a class="btn" href="${esc(l.apple)}">Apple Calendar</a><p class="muted small">Works on an iPhone, iPad or Mac.</p>
      <button class="btn ghost" data-action="cal-copy">Copy link</button>
      <p class="muted small">Changes to ${esc(t.title)} show up in your calendar by themselves. Google can take a day.${ro ? " Open Waypoint now and then so your copy stays current." : ""}</p>
      <div class="cal-off">${file}<button class="link sm" data-action="cal-off">Turn off link</button></div>`
        : `<p>Get the cities, flights, trains and hotels in Google or Apple Calendar, kept up to date.</p>
      <p class="muted small">This makes a private link. Anyone who has it can see the dates, places and travelers' names, so keep it to yourself. Prices, points and notes aren't in it.</p>
      <button class="btn" data-action="cal-on">Create my link</button>${file}`
    }</div>`;
}
