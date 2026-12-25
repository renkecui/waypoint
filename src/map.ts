/** Cartoon route map: real coastlines, storybook colours, and a landmark for each city. Drawn locally, no map tiles. */
import type { Trip, TripCity } from "./model";
import { LAND } from "./data/land";
import { landmarkArt, landmarkFor } from "./landmarks";
import { cityColor, esc, fmtNum, km, seedOf } from "./ui";

type Pt = [number, number];
type Box = { x0: number; y0: number; x1: number; y1: number };
type Stop = TripCity & { lat: number; lon: number; color: string; n: number };

let rings: { pts: Pt[]; b: Box }[] | undefined;
const land = () =>
  (rings ??= LAND.map((s) => {
    const v = s.split(" ").map(Number), pts: Pt[] = [];
    let x = 0, y = 0;
    const b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    for (let i = 0; i < v.length; i += 2) {
      x += v[i]!; y += v[i + 1]!;
      pts.push([x / 10, y / 10]);
      b.x0 = Math.min(b.x0, x / 10); b.x1 = Math.max(b.x1, x / 10); b.y0 = Math.min(b.y0, y / 10); b.y1 = Math.max(b.y1, y / 10);
    }
    return { pts, b };
  }));

const area = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const f = (n: number) => n.toFixed(1);
/** Rounded outline: curves through the midpoints of each edge. */
const blob = (p: Pt[]) => {
  const mid = (a: Pt, b: Pt) => `${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`;
  return `M${mid(p[p.length - 1]!, p[0]!)}` + p.map((q, i) => `Q${f(q[0])} ${f(q[1])} ${mid(q, p[(i + 1) % p.length]!)}`).join("") + "Z";
};
const inside = (x: number, y: number, p: Pt[]) => {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, ay] = p[i]!, [bx, by] = p[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};

const TREE = `<path d="M0 0V-4" stroke="#7d5638" stroke-width="2"/><path d="M-5 -3L0 -14L5 -3Z" fill="#5f9a5b" stroke="#3b6b46" stroke-width="1"/>`;
const HILL = `<path d="M-10 0Q-4 -13 0 -12Q5 -12 10 0Z" fill="#a9bd74" stroke="#7d9455" stroke-width="1"/><path d="M-3 -8Q0 -5 3 -8" fill="none" stroke="#7d9455" stroke-width="1"/>`;
const WAVE = `<path d="M-9 0Q-6 -5 -3 0T3 0T9 0" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".75"/>`;
const BOAT = `<g stroke="#1e3246" stroke-width="1.3" stroke-linejoin="round"><path d="M0 -2V-18L10 -4Z" fill="#fff8ea"/><path d="M-2 -4V-14L-9 -4Z" fill="#d9583f"/><path d="M-12 -1H12Q9 6 5 6H-6Q-10 5 -12 -1Z" fill="#9a6a44"/></g>`;
const WHALE = `<g stroke="#1e3246" stroke-width="1.3" stroke-linejoin="round"><path d="M-13 3Q-13 -8 -2 -8Q8 -8 10 0Q14 0 13 -7Q18 -6 19 -9Q20 0 11 5Q4 7 -8 7Q-12 7 -13 3Z" fill="#5b8fae"/><path d="M-5 -10Q-5 -15 -9 -15M-5 -10Q-5 -15 -1 -15" fill="none"/></g><circle cx="-7" cy="-1" r="1.3" fill="#1e3246"/>`;

export function routeMap(trip: Trip, phone = typeof innerWidth === "number" && innerWidth <= 720, wide = !phone && typeof innerWidth === "number" && innerWidth > 1100): string {
  const cs = trip.cities
    .map((c, i) => ({ ...c, color: cityColor(i), n: i + 1 }))
    .filter((c): c is Stop => c.lat !== undefined && c.lon !== undefined);
  if (!cs.length) return `<p class="muted">Pick cities from the list to see them on the map.</p>`;

  // Frame the cities, then grow the frame to fill the drawing at true proportions.
  const lats = cs.map((c) => c.lat), lons = cs.map((c) => c.lon);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2, midLon = (Math.min(...lons) + Math.max(...lons)) / 2;
  const k = Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
  const spanY = Math.max(7, Math.max(...lats) - Math.min(...lats)), spanX = Math.max(7, (Math.max(...lons) - Math.min(...lons)) * k);
  const W = phone ? 360 : wide ? 840 : 640, H = Math.round(Math.min(phone ? 460 : wide ? 620 : 560, Math.max(phone ? 320 : wide ? 480 : 400, (W * spanY) / spanX)));
  const scale = Math.min((W - (phone ? 160 : 150)) / spanX, (H - (phone ? 110 : 130)) / spanY);
  const X = (lon: number) => W / 2 + (lon - midLon) * k * scale, Y = (lat: number) => H / 2 + 14 + (midLat - lat) * scale;

  const seed = seedOf(trip.id);
  const rnd = (n: number) => { const v = Math.sin(seed * 12.9 + n * 78.2) * 43758.5; return v - Math.floor(v); };
  const pins = cs.map((c): Pt => [X(c.lon), Y(c.lat)]);

  const shapes: Pt[][] = [];
  for (const { pts, b } of land()) for (const turn of [-360, 0, 360]) {
    if (X(b.x1 + turn) < -30 || X(b.x0 + turn) > W + 30 || Y(b.y0) < -30 || Y(b.y1) > H + 30) continue;
    const q: Pt[] = [];
    for (const [lon, lat] of pts) {
      const x = Math.min(W + 400, Math.max(-400, X(lon + turn))), y = Math.min(H + 400, Math.max(-400, Y(lat))), l = q[q.length - 1];
      if (!l || Math.hypot(l[0] - x, l[1] - y) > 2.5) q.push([x, y]);
    }
    if (q.length > 3) shapes.push(q);
  }
  // Every stop stands on dry land, even on islands too small for the coastline data.
  const onLand = (x: number, y: number) => shapes.reduce((n, s) => n + (inside(x, y, s) ? 1 : 0), 0) % 2 === 1;
  const islets = pins.filter(([x, y]) => !onLand(x, y)).map(([x, y]) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="13" ry="9"/>`).join("");
  const coast = `<path d="${shapes.map(blob).join("")}" fill-rule="evenodd"/>${islets}`;

  // Route: gently bowed legs.
  const legs = pins.slice(1).map((b, i) => {
    const a = pins[i]!, dx = b[0] - a[0], dy = b[1] - a[1], bow = 0.14 * (i % 2 ? -1 : 1);
    const q: Pt = [(a[0] + b[0]) / 2 - dy * bow, (a[1] + b[1]) / 2 + dx * bow];
    const at = (t: number): Pt => [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * q[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * q[1] + t * t * b[1]];
    return { d: `M${f(a[0])} ${f(a[1])}Q${f(q[0])} ${f(q[1])} ${f(b[0])} ${f(b[1])}`, at, len: Math.hypot(dx, dy), km: km(cs[i]!, cs[i + 1]!) };
  });
  const dots = legs.flatMap((l) => [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map(l.at));

  // Landmarks: try spots around each pin, then revisit each one until the crowding settles.
  const size = (phone ? 42 : 56) * (cs.length > 9 ? 0.75 : 1);
  const pinBoxes: Box[] = pins.map(([x, y]) => ({ x0: x - 9, y0: y - 9, x1: x + 9, y1: y + 9 }));
  const hits = (b: Box, [u, v]: Pt) => u > b.x0 && u < b.x1 && v > b.y0 && v < b.y1;
  const leader = ([px, py]: Pt, x: number, y: number) => [0.2, 0.35, 0.5, 0.65, 0.8].map((t): Pt => [px + (x - px) * t, py + (y - py) * t]);
  const sized = cs.map((c) => {
    const name = c.name.length > 16 ? `${c.name.slice(0, 15)}…` : c.name;
    return { name, w: Math.max(size, name.length * 8.6 + 42, ((c.local?.length ?? 0) + 5) * 9 + 8), h: size + 42 };
  });
  const placed: { x: number; y: number; box: Box; line: Pt[] }[] = [];
  for (let pass = 0; pass < 4; pass++) cs.forEach((_, i) => {
    const [px, py] = pins[i]!, { w, h } = sized[i]!;
    const others = placed.filter((o, j) => o && j !== i);
    let least = Infinity;
    for (const dist of [0, 14, 30, 50, 75]) for (let a = 0; a < 16; a++) {
      const t = (a * Math.PI) / 8 - Math.PI / 2;
      const x = px + Math.cos(t) * (w / 2 + 8 + dist), y = py + Math.sin(t) * (h / 2 + 8 + dist);
      const box = { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 }, line = leader([px, py], x, y);
      const out = Math.max(0, 6 - box.x0) + Math.max(0, box.x1 - W + 6) + Math.max(0, 6 - box.y0) + Math.max(0, box.y1 - H + 6);
      const cost = dist * 6 + out * 400
        + pinBoxes.reduce((n, b, j) => n + area(b, box) * 8 + (j !== i && line.some((q) => hits(b, q)) ? 600 : 0), 0)
        + others.reduce((n, o) => n + area(o.box, box) * 8 + (line.some((q) => hits(o.box, q)) || o.line.some((q) => hits(box, q)) ? 600 : 0), 0)
        + dots.filter((q) => hits(box, q)).length * 130;
      if (cost < least) { least = cost; placed[i] = { x, y, box, line }; }
    }
  });
  const taken: Box[] = [...pinBoxes, ...placed.map((o) => o.box)];
  const go = (c: { n: number }) => `data-action="go-city" data-n="${c.n}"`;
  const stickers = cs.map((c, i) => {
    const [px, py] = pins[i]!, { x, y, box } = placed[i]!, top = box.y0, ty = top + size + 17, bw = box.x1 - box.x0 - 4;
    return {
      lead: `<path d="M${f(px)} ${f(py)}L${f(x)} ${f(y)}" stroke="${c.color}" stroke-width="2" stroke-linecap="round"/>`,
      art: `<g class="map-go" ${go(c)} tabindex="0" role="button" aria-label="${esc(c.name)}: go to its card"><rect x="${f(box.x0)}" y="${f(top)}" width="${f(box.x1 - box.x0)}" height="${f(box.y1 - top)}" rx="10" fill="transparent"/><g transform="translate(${f(x - size / 2)} ${f(top)}) scale(${(size / 48).toFixed(3)})"><ellipse cx="24" cy="46" rx="22" ry="4" fill="#1e3246" opacity=".18"/>${landmarkArt(landmarkFor(c.name, c.lat))}</g>
        <rect class="map-b" x="${f(x - bw / 2)}" y="${f(ty - 16)}" width="${f(bw)}" height="37" rx="11" fill="#fff8ea" stroke="${c.color}" stroke-width="2"/>
        <text x="${f(x)}" y="${f(ty)}" text-anchor="middle" class="map-l">${c.n}. ${esc(sized[i]!.name)}</text>
        <text x="${f(x)}" y="${f(ty + 14)}" text-anchor="middle" class="map-s">${c.local ? `${esc(c.local)} · ` : ""}${c.nights}n</text></g>`,
    };
  });
  const clear = (x: number, y: number, m: number) =>
    !taken.some((b) => x > b.x0 - m && x < b.x1 + m && y > b.y0 - m && y < b.y1 + m) && !dots.some(([u, v]) => Math.hypot(u - x, v - y) < m + 6);

  const chips = legs.map((l) => {
    if (l.len < 100) return "";
    const spot = [0.5, 0.4, 0.6, 0.3, 0.7].map(l.at).find(([x, y]) => !taken.some((b) => area(b, { x0: x - 32, y0: y - 11, x1: x + 32, y1: y + 11 }) > 0));
    if (!spot) return "";
    taken.push({ x0: spot[0] - 32, y0: spot[1] - 11, x1: spot[0] + 32, y1: spot[1] + 11 });
    return `<g transform="translate(${f(spot[0])} ${f(spot[1])})"><rect x="-32" y="-11" width="64" height="22" rx="11" fill="#fff8ea" stroke="#1e3246" stroke-width="1.4"/><text text-anchor="middle" y="4" font-size="11" font-weight="700" fill="#1e3246">${fmtNum(l.km)} km</text></g>`;
  });

  // Scatter trees, hills and waves in the empty space.
  const extras: string[] = [];
  const sea: string[] = [BOAT, WHALE];
  const step = phone ? 38 : 46;
  for (let gy = step / 2, n = 0; gy < H; gy += step) for (let gx = step / 2; gx < W; gx += step, n++) {
    const x = gx + (rnd(n) - 0.5) * step * 0.7, y = gy + (rnd(n + 500) - 0.5) * step * 0.7;
    if (x < 14 || x > W - 14 || y < 18 || y > H - 10) continue;
    const around = [[0, 0], [14, 0], [-14, 0], [0, -14], [0, 8]].map(([dx, dy]) => onLand(x + dx!, y + dy!));
    const at = (s: string) => extras.push(`<g transform="translate(${f(x)} ${f(y)})">${s}</g>`);
    if (around.every(Boolean)) { if (clear(x, y - 6, 10) && rnd(n + 900) < 0.6) at(rnd(n + 300) < 0.62 ? TREE : HILL); }
    else if (!around.some(Boolean) && clear(x, y, 12)) {
      if (sea.length && rnd(n + 700) < 0.3 && clear(x, y, 22) && x > 26 && x < W - 26) at(sea.shift()!);
      else if (rnd(n + 200) < 0.6) at(WAVE);
    }
  }

  const id = `m${seed}`;
  return `<svg class="map" viewBox="0 0 ${W} ${H}" role="group" aria-label="Cartoon route map: ${esc(cs.map((c) => c.name).join(", "))}">
    <defs><clipPath id="${id}"><rect width="${W}" height="${H}" rx="16"/></clipPath></defs>
    <g clip-path="url(#${id})">
      <rect width="${W}" height="${H}" fill="#9fd0d3"/>
      <g fill="none" stroke="#c4e5e2" stroke-width="16" stroke-linejoin="round">${coast}</g>
      <g transform="translate(0 5)" fill="#5f8a68" stroke="#5f8a68" stroke-width="3" stroke-linejoin="round">${coast}</g>
      <g fill="#cfdc98" stroke="#5a7d50" stroke-width="2" stroke-linejoin="round">${coast}</g>
      ${extras.join("")}
      ${legs.map((l) => `<path d="${l.d}" fill="none" stroke="#fff8ea" stroke-width="7" stroke-linecap="round"/><path d="${l.d}" fill="none" stroke="#c8553d" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 8"/>`).join("")}
      ${stickers.map((s) => s.lead).join("")}
      ${pins.map(([x, y], i) => `<circle class="map-go" ${go(cs[i]!)} cx="${f(x)}" cy="${f(y)}" r="7" fill="${cs[i]!.color}" stroke="#fff8ea" stroke-width="3"/>`).join("")}
      ${stickers.map((s) => s.art).join("")}${chips.join("")}
    </g>
    <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="15" fill="none" stroke="#1e3246" stroke-width="3"/>
  </svg>`;
}
