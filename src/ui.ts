import type { Trip, TripCity } from "./model";

export const esc = (v: unknown): string =>
  String(v ?? "").replace(/[&<>"'`]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" })[c]!);

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`Missing ${sel}`);
  return el;
};

export const uid = () => crypto.randomUUID();
export const today = () => new Date().toISOString().slice(0, 10);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};
export const addDays = (iso: string, n: number) => new Date(+parse(iso) + n * 864e5).toISOString().slice(0, 10);
export const days = (start: string, end: string) => (start && end ? Math.round((+parse(end) - +parse(start)) / 864e5) + 1 : 0);
export const fmtDate = (iso: string) => {
  if (!iso) return "";
  const d = parse(iso);
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
export const fmtRange = (start: string, end: string) => {
  if (!start) return "Dates not set";
  const a = parse(start), b = end ? parse(end) : a;
  return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} – ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
};
/** Weekdays (Mon–Fri) between two dates, inclusive: a simple PTO estimate. */
export const weekdays = (start: string, end: string) => {
  if (!start || !end) return 0;
  let n = 0;
  for (let t = +parse(start); t <= +parse(end); t += 864e5) {
    const d = new Date(t).getUTCDay();
    if (d !== 0 && d !== 6) n++;
  }
  return n;
};
export const fmtNum = (n: number) => n.toLocaleString("en-US");
export const fmtK = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k` : String(n));
export const mask = (s?: string) => (s ? `•••• ${s.slice(-4)}` : "");

export const PALETTE = ["#c8553d", "#2f5d7c", "#6b5b95", "#4f7a5a", "#d08a3c", "#a23b5c", "#2f6f6a", "#8a5a44"];
export const cityColor = (i: number) => PALETTE[i % PALETTE.length]!;

export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180, R = 6371;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** Layered torn-paper mountains with a sun, seeded so each trip gets its own. */
export function coverArt(colors: string[], seed = 1): string {
  const c = (i: number) => colors[i % Math.max(1, colors.length)] ?? PALETTE[i % PALETTE.length]!;
  const rnd = (n: number) => {
    const x = Math.sin(seed * 97 + n * 13.7) * 10000;
    return x - Math.floor(x);
  };
  const ridge = (base: number, amp: number, k: number) => {
    let d = `M0 ${base}`;
    for (let x = 0; x <= 800; x += 40) d += ` L${x} ${(base - amp * (0.3 + rnd(x + k)) * (Math.sin(x / 120 + k) + 1.2)).toFixed(1)}`;
    return d + " L800 400 L0 400Z";
  };
  const torn = (y: number, k: number) => {
    let d = `M0 ${y}`;
    for (let x = 0; x <= 800; x += 8) d += ` L${x} ${(y + (rnd(x * 3 + k) - 0.5) * 5).toFixed(1)}`;
    return d + " L800 400 L0 400Z";
  };
  return `<svg viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="800" height="400" fill="var(--paper-2)"/>
    <circle cx="${(470 + rnd(1) * 180).toFixed(0)}" cy="${(100 + rnd(2) * 40).toFixed(0)}" r="62" fill="var(--terra)" opacity=".92"/>
    <path d="${ridge(250, 70, 1)}" fill="${c(1)}" opacity=".55"/>
    <path d="${torn(268, 2)}" fill="var(--paper)"/>
    <path d="${ridge(300, 60, 3)}" fill="${c(2)}" opacity=".8"/>
    <path d="${torn(320, 4)}" fill="var(--sand)"/>
    <path d="${ridge(360, 40, 5)}" fill="var(--ink)"/>
  </svg>`;
}

export const seedOf = (id: string) => [...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 997, 7);

type Box = { x0: number; y0: number; x1: number; y1: number };
const overlap = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Dotted route map from city coordinates. Cities without coordinates are skipped. */
export function routeMap(trip: Trip): string {
  const cs = trip.cities
    .map((c, i) => ({ ...c, color: cityColor(i), n: i + 1 }))
    .filter((c): c is TripCity & { lat: number; lon: number; color: string; n: number } => c.lat !== undefined && c.lon !== undefined);
  if (cs.length < 1) return `<p class="muted">Pick cities from the list to see them on the map.</p>`;
  const lats = cs.map((c) => c.lat), lons = cs.map((c) => c.lon);
  const pad = 2.2;
  let minLat = Math.min(...lats) - pad, maxLat = Math.max(...lats) + pad;
  let minLon = Math.min(...lons) - pad * 2, maxLon = Math.max(...lons) + pad * 2;
  if (maxLat - minLat < 6) { const m = (maxLat + minLat) / 2; minLat = m - 3; maxLat = m + 3; }
  if (maxLon - minLon < 8) { const m = (maxLon + minLon) / 2; minLon = m - 4; maxLon = m + 4; }
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const aspect = ((maxLon - minLon) * k) / (maxLat - minLat);
  // Phones get a narrower drawing, so labels stay readable without sideways scrolling.
  const phone = typeof innerWidth === "number" && innerWidth <= 720;
  const W = phone ? 360 : Math.max(520, Math.round(420 * aspect));
  const H = phone ? Math.round(Math.min(460, Math.max(240, W / aspect))) : 420;
  const x = (lon: number) => ((lon - minLon) / (maxLon - minLon)) * W;
  const y = (lat: number) => ((maxLat - lat) / (maxLat - minLat)) * H;
  const path = cs.map((c, i) => `${i ? "L" : "M"}${x(c.lon).toFixed(1)} ${y(c.lat).toFixed(1)}`).join(" ");
  const chips = cs.slice(1).map((c, i) => {
    const p = cs[i]!;
    const mx = (x(p.lon) + x(c.lon)) / 2, my = (y(p.lat) + y(c.lat)) / 2;
    if (Math.hypot(x(p.lon) - x(c.lon), y(p.lat) - y(c.lat)) < 110) return "";
    return `<g transform="translate(${mx.toFixed(1)} ${my.toFixed(1)})"><rect x="-32" y="-10" width="64" height="20" rx="10" fill="var(--card)" stroke="var(--line)"/><text text-anchor="middle" y="4" font-size="11" fill="var(--ink-soft)">${fmtNum(km(p, c))} km</text></g>`;
  });
  const placed: Box[] = cs.map((c) => ({ x0: x(c.lon) - 11, y0: y(c.lat) - 11, x1: x(c.lon) + 11, y1: y(c.lat) + 11 }));
  const labels = cs.map((c) => {
    const cx = x(c.lon), cy = y(c.lat);
    const w = Math.max(c.name.length + 3, (c.local?.length ?? 0) * 2 + 5) * 8.5;
    const spots: [number, number, "start" | "end"][] = [[16, -6, "start"], [-16, -6, "end"], [16, -30, "start"], [-16, -30, "end"], [16, 22, "start"], [-16, 22, "end"]];
    let best = spots[0]!;
    for (const s of spots) {
      const x0 = s[2] === "start" ? cx + s[0] : cx + s[0] - w;
      const box = { x0, y0: cy + s[1] - 14, x1: x0 + w, y1: cy + s[1] + 18 };
      if (box.x0 >= 0 && box.x1 <= W && !placed.some((b) => overlap(b, box))) { best = s; placed.push(box); break; }
    }
    const [dx, dy, a] = best;
    return `<g><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="9" fill="var(--card)" stroke="${c.color}" stroke-width="4"/><text x="${(cx + dx).toFixed(1)}" y="${(cy + dy).toFixed(1)}" text-anchor="${a}" class="map-l" fill="${c.color}">${c.n}. ${esc(c.name)}</text><text x="${(cx + dx).toFixed(1)}" y="${(cy + dy + 15).toFixed(1)}" text-anchor="${a}" font-size="12" fill="var(--ink-soft)">${c.local ? esc(c.local) + " · " : ""}${c.nights}n</text></g>`;
  });
  return `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Route map">
    <defs><pattern id="dots" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="var(--sand)"/></pattern></defs>
    <rect width="${W}" height="${H}" fill="url(#dots)" opacity=".7"/>
    <path d="${path}" fill="none" stroke="var(--terra)" stroke-width="2.5" stroke-dasharray="2 7" stroke-linecap="round"/>
    ${chips.join("")}${labels.join("")}
  </svg>`;
}

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
