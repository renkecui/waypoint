import { AIRPORTS } from "./data/places";
import { departure, departureDay, isTrain, OTHER, picked } from "./flights";
import { cityStays } from "./hotels";
import type { FlightOption, Place, Trip, TripCity } from "./model";
import { crewOf, joined } from "./together";
import { km } from "./ui";

export const MAX_PLACES = 500;

/* ---------- links ---------- */

const GOOGLE = /^(www\.|maps\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})$/;
const isApple = (u: URL) => u.hostname === "maps.apple.com" || u.hostname === "maps.apple";

/** The link, if it's to a place on Google Maps or Apple Maps, else "". Nothing else is ever turned into a link. */
export function mapUrl(v: unknown): string {
  if (typeof v !== "string" || v.length > 1500) return "";
  let u: URL;
  try {
    u = new URL(v.trim().replace(/^http:/i, "https:"));
  } catch {
    return "";
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return "";
  const h = u.hostname;
  const google = (GOOGLE.test(h) && (h.startsWith("maps.") || /^\/maps(\/|$)/.test(u.pathname))) || h === "maps.app.goo.gl" || (h === "goo.gl" && u.pathname.startsWith("/maps/"));
  return google || isApple(u) ? u.href : "";
}

const point = (lat: unknown, lon: unknown) => {
  const a = Number(lat), b = Number(lon);
  // 0,0 is what exports contain when they don't know.
  return lat !== "" && lon !== "" && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && (a || b) ? { lat: a, lon: b } : {};
};
const pair = (s?: string | null) => {
  const m = s?.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  return m ? point(m[1], m[2]) : {};
};

/** What a map link itself says about the place. Short links say nothing. */
export function readLink(link: string): { name?: string; address?: string; lat?: number; lon?: number } {
  const ok = mapUrl(link);
  if (!ok) return {};
  const u = new URL(ok), q = u.searchParams;
  if (isApple(u)) {
    const name = q.get("name") ?? q.get("q") ?? undefined;
    return { name: name && !("lat" in pair(name)) ? name : undefined, address: q.get("address") ?? undefined, ...pair(q.get("coordinate") ?? q.get("ll")) };
  }
  let name = q.get("q") ?? q.get("query") ?? "";
  const m = u.pathname.match(/^\/maps\/(?:place|search)\/([^/@]+)/);
  if (m) {
    try {
      name = decodeURIComponent(m[1]!.replace(/\+/g, " "));
    } catch {
      name = "";
    }
  }
  const pin = u.href.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/), view = u.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  const at = pin ? point(pin[1], pin[2]) : "lat" in pair(name) ? pair(name) : view ? point(view[1], view[2]) : {};
  return { name: name && !("lat" in pair(name)) ? name : undefined, ...at };
}

export interface Spot { name: string; near?: string; url?: string; lat?: number; lon?: number }
const words = (s: Spot) => [s.name, s.near].filter(Boolean).join(", ");
/** Links that open a spot in each app: the saved link where there is one, else a search. */
export function mapLinks(s: Spot): { google: string; apple: string } {
  const own = mapUrl(s.url), apple = !!own && isApple(new URL(own)), q = encodeURIComponent(words(s));
  return {
    google: own && !apple ? own : `https://www.google.com/maps/search/?api=1&query=${q}`,
    apple: apple ? own : s.lat !== undefined && s.lon !== undefined ? `https://maps.apple.com/?ll=${s.lat},${s.lon}&q=${encodeURIComponent(s.name)}` : `https://maps.apple.com/?q=${q}`,
  };
}

/* ---------- which city ---------- */

const NEAR_KM = 60;
const plain = (s: string) => s.normalize("NFKC").toLowerCase();
/** Whether some text names a city, in English or its own language. */
export function mentions(text: string, c: Pick<TripCity, "name" | "local">): boolean {
  const s = plain(text);
  return [c.name.split(",")[0]!, c.local ?? ""].map((n) => plain(n).trim()).some((n) => {
    if (n.length < 2) return false;
    if (!/^[\p{Script=Latin}\s'.-]+$/u.test(n)) return s.includes(n);
    return new RegExp(`(?<!\\p{L})${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "u").test(s);
  });
}

/** The trip's city a saved place is in, or "". Its position decides; without one, its list's name, then its own text. */
export function cityFor(t: Trip, p: Saved): string {
  if (p.lat !== undefined && p.lon !== undefined) {
    const at = { lat: p.lat, lon: p.lon };
    const near = t.cities.flatMap((c) => (c.lat === undefined || c.lon === undefined ? [] : [{ id: c.id, d: km(at, { lat: c.lat, lon: c.lon }) }])).sort((a, b) => a.d - b.d)[0];
    if (near && near.d <= NEAR_KM) return near.id;
    // Cities without a position can still be named in the address.
    return t.cities.find((c) => c.lat === undefined && mentions(p.address ?? "", c))?.id ?? "";
  }
  for (const text of [p.list, p.address, p.name, p.note]) {
    const c = text && t.cities.find((x) => mentions(text, x));
    if (c) return c.id;
  }
  return "";
}

const EAT = /restaurant|caf[eé]|coffee|baker|bistro|diner|\bbars?\b|\bpubs?\b|brew|food|\beats?\b|eater|noodle|ramen|sushi|dumpling|bbq|barbecue|grill|kitchen|pizz|burger|dessert|gelato|ice cream|\btea\b|teahouse|izakaya|dim sum|hot ?pot|brunch|breakfast|dinner|lunch|餐|饭|飯|面馆|麵|咖啡|茶|食|酒吧|火锅|小吃|料理|ラーメン|寿司|居酒屋|カフェ|식당|카페|커피|맛집|빵|치킨|국수/i;
/** A guess, which the review step lets people change. */
export const kindFor = (p: Saved): Place["kind"] => (EAT.test([p.list, p.name, p.note].filter(Boolean).join(" ")) ? "eat" : "do");

const same = (a: Pick<Place, "name" | "url" | "cityId">, b: Pick<Place, "name" | "url" | "cityId">) =>
  (!!a.url && a.url === b.url) || (!!a.name && a.cityId === b.cityId && plain(a.name) === plain(b.name));
export const hasPlace = (list: Pick<Place, "name" | "url" | "cityId">[], p: Pick<Place, "name" | "url" | "cityId">) => list.some((x) => same(x, p));

/* ---------- saved places from Google Maps and Apple Maps ---------- */

/** A place read from a file or pasted text, before it's on a trip. */
export interface Saved { name: string; note: string; url?: string; address?: string; lat?: number; lon?: number; list?: string }

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (s[i + 1] === '"') (cell += '"'), i++;
      else quoted = false;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === ",") row.push(cell), (cell = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      rows.push([...row, cell]);
      (row = []), (cell = "");
    } else cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((x) => x.trim()));
}

const saved = (x: { name?: unknown; note?: unknown; url?: unknown; address?: unknown; lat?: unknown; lon?: unknown; list?: string }): Saved => {
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : ""), url = mapUrl(x.url), link = readLink(url);
  return { name: s(x.name, 120) || s(link.name, 120), note: s(x.note, 500), url: url || undefined, address: s(x.address, 200) || s(link.address, 200) || undefined, list: x.list, ...("lat" in point(x.lat ?? "", x.lon ?? "") ? point(x.lat, x.lon) : { lat: link.lat, lon: link.lon }) };
};

type Row = Record<string, unknown>;
const obj = (v: unknown): Row => (v && typeof v === "object" ? (v as Row) : {});

/** Reads one file from Google Takeout: a list (.csv) or starred places (.json). Throws when it's something else. */
export function readSavedFile(file: string, text: string): Saved[] {
  if (/^\s*[{[]/.test(text.replace(/^\uFEFF/, ""))) {
    const features = obj(JSON.parse(text.replace(/^\uFEFF/, ""))).features;
    if (!Array.isArray(features)) throw new Error("not places");
    return features.map((f) => {
      const p = obj(obj(f).properties), at = obj(p.location ?? p.Location), c = obj(obj(f).geometry).coordinates;
      const [lon, lat] = Array.isArray(c) ? c : [];
      return saved({ name: at.name ?? at["Business Name"] ?? p.Title, note: p.Comment, url: p.google_maps_url ?? p["Google Maps URL"], address: at.address ?? at.Address, lat, lon });
    }).filter((x) => x.name || x.url);
  }
  const rows = parseCsv(text);
  // A list with a description has it above the headings. Headings can be in any language, but come in this order.
  const head = rows.findIndex((r) => r.some((x) => /^url$/i.test(x.trim())));
  if (head < 0) throw new Error("not places");
  const names = rows[head]!.map((x) => x.trim().toLowerCase()), col = (n: string, otherwise: number) => (names.includes(n) ? names.indexOf(n) : otherwise);
  const title = col("title", 0), note = col("note", 1), url = names.indexOf("url"), comment = names.indexOf("comment");
  const list = file.replace(/^.*[\\/]/, "").replace(/\.csv$/i, "").replace(/\(\d+\)$/, "").trim();
  return rows.slice(head + 1).filter((r) => mapUrl(r[url])).map((r) => saved({ name: r[title], note: [r[note], comment >= 0 ? r[comment] : ""].filter((x) => x?.trim()).join("\n"), url: r[url], list }));
}

/** Reads pasted lines: a name, a map link, or both, on one line or two. */
export function readPasted(text: string): Saved[] {
  const out: Saved[] = [];
  let loose = false; // the last line was a name that may get the link below it
  for (const line of text.split(/\r?\n/).slice(0, 2000)) {
    const link = line.match(/https?:\/\/\S+/)?.[0] ?? "", url = mapUrl(link);
    const name = line.replace(link, "").replace(/^[\s•*\-–—]+|[\s:–—-]+$/g, "");
    if (!name && !url) {
      loose = false;
      continue;
    }
    const last = out[out.length - 1];
    if (!name && loose && last) out[out.length - 1] = saved({ ...last, url });
    else out.push(saved({ name, url }));
    loose = !!name && !url;
  }
  return out;
}

/* ---------- getting there and away ---------- */

export interface CityRide { f: FlightOption; way: "Arriving" | "Leaving"; who: string[]; booked: boolean; spot: Spot }

/** The picked flights and trains that bring people to a city or take them on, by place name or else by date. */
export function ridesFor(t: Trip, city: TripCity): CityRide[] {
  const i = t.cities.findIndex((c) => c.id === city.id), stay = cityStays(t)[i];
  if (!stay) return [];
  const names = (place: string) => `${place} ${AIRPORTS.find(([code]) => code === place)?.[1] ?? ""}`;
  const known = (place: string) => t.cities.some((c) => mentions(names(place), c));
  const spot = (f: FlightOption, place: string): Spot => (!place ? { name: city.name } : isTrain(f) ? { name: /station|站|역|駅/i.test(place) ? place : `${place} railway station` } : { name: `${place} airport` });
  const out: { at: number; r: CityRide }[] = [];
  const add = (f: FlightOption, way: CityRide["way"], all: FlightOption[]) => out.push({ at: departure(t, f), r: { f, way, who: crewOf(t, all), booked: all.every((x) => x.booked), spot: spot(f, way === "Arriving" ? f.to : f.from) } });
  const legs = (way: string) => joined(t, t.travelers.flatMap((x) => picked(t, `${way}:${x.travelerId}`) ?? []));
  if (i === 0) for (const all of legs("out")) add(all[0]!, "Arriving", all);
  if (i === t.cities.length - 1) for (const all of legs("ret")) add(all[0]!, "Leaving", all);
  for (const all of joined(t, t.flights.filter((x) => x.groupKey === OTHER))) {
    const f = all[0]!;
    const day = t.startDate ? departureDay(t, f) : undefined, on = (iso: string) => day !== undefined && !!iso && day === Date.parse(`${iso}T00:00:00Z`) / 864e5;
    if (known(f.to) ? mentions(names(f.to), city) : i > 0 && on(stay.a)) add(f, "Arriving", all);
    if (known(f.from) ? mentions(names(f.from), city) : i < t.cities.length - 1 && on(stay.b)) add(f, "Leaving", all);
  }
  return out.sort((a, b) => a.r.way.localeCompare(b.r.way) || a.at - b.at).map((x) => x.r); // arrivals first
}
