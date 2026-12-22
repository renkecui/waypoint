/** Small cartoon landmarks, hand-drawn as SVG in a 48×48 box with the ground at y=46. */
import { CITIES } from "./data/places";

const R = "#d9583f", G = "#6fa85e", D = "#3f7a4f", Y = "#f2bf4e", B = "#5b9fc0", W = "#fff8ea", S = "#c9b48c", P = "#d98aa6", K = "#1e3246", N = "#9a6a44", V = "#8c7bb5";
const p = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const r = (x: number, y: number, w: number, h: number, fill: string, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const c = (x: number, y: number, rad: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${fill}"/>`;
const line = (d: string, w = 1.6, stroke = K) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}"/>`;
const roof = (y: number, half: number, h: number, fill: string) =>
  p(`M${24 - half} ${y} Q${24 - half * 0.55} ${y - 1} ${24 - half * 0.5} ${y - h} L${24 + half * 0.5} ${y - h} Q${24 + half * 0.55} ${y - 1} ${24 + half} ${y} Q24 ${y - 3} ${24 - half} ${y}Z`, fill);

const ART = {
  palace: r(9, 38, 30, 8, S) + r(13, 28, 22, 10, R) + r(21, 30, 6, 8, K) + roof(29, 20, 8, D) + r(17, 14, 14, 7, R) + roof(16, 14, 8, D),
  pearl: line("M18 46 L23 26 M30 46 L25 26", 3) + r(22, 6, 4, 38, S) + line("M24 7 V1") + c(24, 32, 8, P) + c(24, 15, 5.5, P) + c(24, 6.5, 2.5, P) + r(12, 43, 24, 3, W, 1),
  gate: p("M5 46 V28 H43 V46 H30 V40 A6 6 0 0 0 18 40 V46Z", S) + line("M5 33 H43 M12 28 V33 M22 28 V33 M36 28 V33", 1) + r(13, 18, 22, 10, R) + roof(20, 18, 8, B) + line("M18 21 V28 M24 21 V28 M30 21 V28", 1),
  peaks: p("M2 46 Q8 26 13 22 Q17 12 20 14 Q25 20 28 46Z", V) + p("M20 46 Q26 20 31 9 Q35 4 37 11 Q42 24 46 46Z", B) + p("M4 40 Q10 35 16 39 Q24 34 32 39 Q40 35 46 40 V46 H3Z", W) + line("M13 22 V15", 2, N) + p("M6 15 Q13 9 20 15Z", D) + line("M34 8 V3", 2, N) + p("M27 4 Q34 -2 41 4Z", D),
  canton: p("M17 46 Q25 24 18 9 L30 9 Q23 24 31 46Z", P) + line("M18 41 L28 33 M30 41 L20 33 M21 27 L27 20 M27 27 L21 20", 1.2) + r(17, 6, 14, 4, Y, 1) + line("M24 6 V-3") + r(11, 43, 26, 3, W, 1),
  junk: p("M22 36 V4 Q40 10 40 33Z", R) + p("M19 36 V10 Q6 18 5 33Z", R) + line("M22 14 Q32 15 37 20 M22 25 Q32 25 40 28 M19 19 Q12 21 8 25", 1.1) + p("M3 36 H45 Q42 46 34 46 H13 Q6 44 3 36Z", N),
  aurora: p("M2 16 Q12 2 22 11 T46 5 V15 Q34 13 24 21 T2 27Z", "#8fe0b0") + p("M6 46 L15 22 L24 46Z", D) + p("M8 34 L15 18 L22 34Z", D) + r(23, 34, 19, 12, N) + p("M19 35 L32 24 L46 35Z", W) + r(30, 38, 6, 8, Y) + p("M2 46 Q24 41 47 46Z", W),
  tower: p("M10 46 Q20 32 22 8 H26 Q28 32 38 46 H31 Q24 35 17 46Z", R) + r(17, 26, 14, 4, W) + r(20, 14, 8, 3, W) + line("M24 8 V0"),
  torii: r(11, 14, 5, 32, R) + r(32, 14, 5, 32, R) + r(9, 21, 30, 4, R) + p("M3 8 Q24 14 45 8 L43 15 Q24 18 5 15Z", R) + r(22, 14, 4, 8, Y),
  pagoda: r(18, 36, 12, 10, W) + roof(37, 17, 6, R) + r(19, 25, 10, 6, W) + roof(27, 14, 6, R) + r(20, 15, 8, 6, W) + roof(17, 11, 6, R) + line("M24 11 V3") + r(22, 40, 4, 6, K),
  wall: p("M1 46 Q10 28 22 35 T47 24 V46Z", G) + p("M1 38 L14 27 V33 L1 45Z", S) + p("M30 33 L47 20 V27 L30 40Z", S) + p("M12 40 V18 H15 V21 H19 V18 H23 V21 H27 V18 H31 V40Z", S) + p("M18 40 V31 A3 3 0 0 1 25 31 V40Z", K),
  panda: c(12, 12, 6, K) + c(36, 12, 6, K) + c(24, 25, 18, W) + `<ellipse cx="17" cy="24" rx="4.5" ry="5.5" fill="${K}"/><ellipse cx="31" cy="24" rx="4.5" ry="5.5" fill="${K}"/>` + c(18, 23, 1.5, W) + c(30, 23, 1.5, W) + p("M21 31 H27 L24 34Z", K) + line("M24 34 Q21 38 18 35 M24 34 Q27 38 30 35"),
  karst: p("M2 46 Q2 20 9 18 Q16 20 17 46Z", G) + p("M13 46 Q14 8 24 6 Q33 9 34 46Z", D) + p("M30 46 Q32 22 38 21 Q45 24 46 46Z", G) + p("M1 42 Q12 38 24 42 T47 42 V46 H1Z", B),
  temple: r(12, 38, 24, 8, W) + p("M9 39 L14 29 H34 L39 39Z", R) + p("M14 30 L18 20 H30 L34 30Z", Y) + p("M18 21 Q23 14 24 1 Q25 14 30 21Z", Y) + r(21, 40, 6, 6, K),
  castle: r(8, 26, 32, 20, S) + r(5, 18, 9, 28, W) + r(34, 18, 9, 28, W) + p("M3 19 L9.5 6 L16 19Z", R) + p("M32 19 L38.5 6 L45 19Z", R) + r(19, 14, 10, 32, W) + p("M17 15 L24 0 L31 15Z", R) + p("M20 46 V39 A4 4 0 0 1 28 39 V46Z", K),
  clock: r(16, 14, 16, 32, S) + p("M14 15 L24 0 L34 15Z", D) + c(24, 23, 5.5, W) + line("M24 20 V23 L27 24", 1.3) + line("M20 32 V46 M24 32 V46 M28 32 V46", 1),
  dome: r(8, 30, 32, 16, W) + p("M12 30 Q12 14 24 9 Q36 14 36 30Z", Y) + line("M24 9 V3") + r(3, 16, 5, 30, W) + p("M2 17 L5.5 7 L9 17Z", Y) + r(40, 16, 5, 30, W) + p("M39 17 L42.5 7 L46 17Z", Y) + p("M20 46 V39 A4 4 0 0 1 28 39 V46Z", K),
  columns: p("M4 18 L24 6 L44 18Z", W) + r(6, 18, 36, 4, S) + [9, 17, 26, 34].map((x) => r(x, 22, 5, 19, W)).join("") + r(4, 41, 40, 5, S),
  colosseum: p("M4 46 V22 Q24 12 44 18 V46Z", S) + line("M4 33 Q24 28 44 32", 1.2) + [9, 18, 27, 36].map((x) => p(`M${x} 44 V38 A2.5 2.5 0 0 1 ${x + 5} 38 V44Z`, K) + p(`M${x} 29 V25 A2.5 2.5 0 0 1 ${x + 5} 25 V28Z`, K)).join(""),
  pyramids: p("M12 46 L30 10 L47 46Z", Y) + p("M30 10 L36 46 H47Z", S) + p("M1 46 L12 26 L23 46Z", Y) + c(9, 12, 5, R),
  skyline: r(4, 24, 11, 22, B) + r(33, 20, 11, 26, V) + p("M16 46 V14 H20 V8 H28 V14 H32 V46Z", W) + line("M24 8 V1") + line("M20 20 H28 M20 26 H28 M20 32 H28 M20 38 H28 M8 30 H11 M8 36 H11 M37 27 H40 M37 34 H40", 1.8, Y),
  bridge: p("M1 38 H47 V42 H1Z", R) + r(11, 8, 5, 38, R) + r(32, 8, 5, 38, R) + line("M1 30 Q8 24 13 10 Q24 46 35 10 Q40 24 47 30") + p("M1 44 Q12 41 24 44 T47 44 V47 H1Z", B),
  needle: p("M17 46 Q23 32 22 16 H26 Q25 32 31 46 H27 L24 36 L21 46Z", W) + p("M9 14 Q24 7 39 14 Q24 21 9 14Z", R) + p("M17 10 Q24 5 31 10Z", W) + line("M24 7 V0"),
  palm: p("M3 46 Q24 34 45 46Z", Y) + p("M23 42 Q27 28 21 15 L25 14 Q32 28 28 42Z", N) + p("M23 15 Q10 8 4 20 Q14 15 23 17Z", D) + p("M23 15 Q34 5 44 17 Q34 14 23 17Z", D) + p("M23 15 Q18 2 7 6 Q16 9 23 16Z", G) + p("M23 15 Q28 0 39 5 Q31 8 24 16Z", G) + c(22, 18, 2.5, N),
  mountain: p("M1 46 L17 14 L30 46Z", V) + p("M16 46 L33 8 L47 46Z", B) + p("M12 24 L17 14 L21.5 25 L17 22Z", W) + p("M27 21 L33 8 L38 21 L33 18Z", W) + p("M5 46 L10 34 L15 46Z", D),
  opera: p("M3 40 Q6 18 22 12 Q20 28 22 40Z", W) + p("M16 40 Q20 14 35 8 Q32 26 34 40Z", W) + p("M29 40 Q33 24 45 20 Q43 32 45 40Z", W) + r(1, 40, 46, 6, S, 1),
  windmill: p("M16 46 L20 20 H28 L32 46Z", W) + p("M18 21 Q24 11 30 21Z", R) + [0, 90, 180, 270].map((a) => `<g transform="rotate(${a + 20} 24 21)">${r(23, 2, 6, 17, Y)}</g>`).join("") + c(24, 21, 2, K) + r(21, 38, 6, 8, N),
  houses: p("M4 46 V24 L11 15 L18 24 V46Z", Y) + p("M18 46 V20 L24.5 10 L31 20 V46Z", R) + p("M31 46 V24 L37.5 16 L44 24 V46Z", B) + line("M9 30 H13 M22 27 H27 M35 30 H40", 2.4, W) + r(22, 37, 5, 9, K),
  camel: p("M4 46 Q14 40 24 43 T46 42 V46Z", Y) + p("M10 42 V29 Q12 19 19 25 Q23 15 28 25 Q33 27 34 18 Q35 11 42 13 Q42 18 38 18 Q39 31 34 33 V42 H31 V34 H15 V42Z", S),
} as const;

export type Landmark = keyof typeof ART;

const BY_CITY: Record<string, Landmark> = {
  seoul: "palace", shanghai: "pearl", nanjing: "gate", huangshan: "peaks", guangzhou: "canton", "hong kong": "junk", fairbanks: "aurora",
  tokyo: "tower", paris: "tower", beijing: "wall", "xi'an": "gate", chengdu: "panda", guilin: "karst", hanoi: "karst", shenzhen: "skyline",
  sapporo: "mountain", queenstown: "mountain", banff: "mountain", zurich: "mountain", cusco: "mountain", reykjavik: "aurora",
  "san francisco": "bridge", seattle: "needle", honolulu: "palm", miami: "palm", "los angeles": "palm", bali: "palm", nice: "palm", "cancún": "palm",
  "rio de janeiro": "palm", manila: "palm", busan: "palm", sydney: "opera", london: "clock", rome: "colosseum", athens: "columns", cairo: "pyramids",
  istanbul: "dome", santorini: "dome", florence: "dome", delhi: "dome", mumbai: "dome", marrakech: "camel", dubai: "skyline",
};
const BY_COUNTRY: Record<string, Landmark> = {
  Japan: "torii", "South Korea": "palace", China: "pagoda", Taiwan: "pagoda", Macau: "pagoda", Vietnam: "pagoda", Thailand: "temple",
  USA: "skyline", Canada: "skyline", Singapore: "skyline", Malaysia: "skyline", Australia: "skyline", "New Zealand": "skyline", UAE: "skyline",
  Germany: "castle", Austria: "castle", Czechia: "castle", Hungary: "castle", UK: "castle", Ireland: "castle", Netherlands: "windmill",
};

export function landmarkFor(name: string, lat: number): Landmark {
  const key = name.trim().toLowerCase().split(",")[0]!.trim();
  const country = CITIES.find((x) => x.name.toLowerCase() === key)?.country ?? "";
  if (Object.hasOwn(BY_CITY, key)) return BY_CITY[key]!;
  if (Object.hasOwn(BY_COUNTRY, country)) return BY_COUNTRY[country]!;
  return lat > 60 ? "aurora" : "houses";
}
export const landmarkArt = (k: Landmark) => `<g stroke="${K}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${ART[k]}</g>`;
