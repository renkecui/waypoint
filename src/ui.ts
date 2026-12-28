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

export function download(name: string, text: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Where to scroll after changing tabs. Banner scrolled away: it stays away, at the same depth. Banner showing: the top of the content, just under the tab bar. */
export const keepTabs = (y: number, from: number, to: number) => (y >= from ? y - from + to : to);
