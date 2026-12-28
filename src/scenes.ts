/**
 * Wide cartoon scenes for the city banners, hand-drawn as SVG in a 1200×320 box.
 * The main sights sit on the right: narrow banners crop the left side, and the city's name covers it on wide ones.
 */
import { landmarkArt, landmarkFor, type Landmark } from "./landmarks";

const K = "#1e3246", R = "#d9583f", G = "#6fa85e", D = "#3f7a4f", Y = "#f2bf4e", B = "#5b9fc0", W = "#fff8ea", S = "#c9b48c", P = "#e59ab2", N = "#9a6a44", V = "#8c7bb5", T = "#3f8f95";
const n = (x: number) => Number(x.toFixed(1));
const p = (d: string, fill: string, more = "") => `<path d="${d}" fill="${fill}" ${more}/>`;
const r = (x: number, y: number, w: number, h: number, fill: string, rx = 0) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${rx ? ` rx="${rx}"` : ""}/>`;
const c = (x: number, y: number, rad: number, fill: string) => `<circle cx="${n(x)}" cy="${n(y)}" r="${rad}" fill="${fill}"/>`;
const line = (d: string, w = 2.5, stroke = K, more = "") => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" ${more}/>`;
const at = (x: number, y: number, s: number, art: string) => `<g transform="translate(${x} ${y}) scale(${s})">${art}</g>`;
/** Everything inside gets an ink outline. */
const ink = (art: string, w = 2.5) => `<g stroke="${K}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round">${art}</g>`;

/* ---------- pieces ---------- */

const sky = (a: string, b: string, c3: string) =>
  r(0, 0, 1200, 320, a) + p("M0 110 Q150 88 300 108 T600 104 T900 110 T1200 98 V320 H0Z", b) + p("M0 185 Q150 166 300 184 T600 180 T900 186 T1200 172 V320 H0Z", c3);
const cloud = (x: number, y: number, s: number, fill = W, o = 0.9) => `<g opacity="${o}">${at(x, y, s, p("M0 0 Q-16 -2 -12 -14 Q-6 -24 8 -20 Q16 -38 34 -30 Q48 -42 60 -24 Q80 -28 80 -10 Q80 0 66 0Z", fill))}</g>`;
const dashes = (rows: [number, number, number][], stroke = W, o = 0.7) => `<g opacity="${o}">${rows.map(([x, y, w]) => line(`M${x} ${y} h${w}`, 3, stroke, 'stroke-linecap="round"')).join("")}</g>`;
/** Windows are dashed lines, one per column. */
const windows = (x: number, w: number, top: number, base: number, fill: string) => {
  const cols = Math.max(1, Math.floor((w - 6) / 13)), gap = w / cols;
  return Array.from({ length: cols }, (_, i) => line(`M${n(x + gap * (i + 0.5))} ${top + 9} V${base - 6}`, 5, fill, 'stroke-dasharray="7 8" stroke-linecap="butt"')).join("");
};
const block = (x: number, w: number, h: number, fill: string, base = 270, lit = Y) => r(x, base - h, w, h, fill) + windows(x, w, base - h, base, lit);
/** A plain row of rooftops far away. */
const far = (x: number, base: number, hs: number[], w: number, fill: string) => p(`M${x} ${base}${hs.map((h, i) => ` L${x + i * w} ${base - h} H${x + (i + 1) * w}`).join("")} V${base}Z`, fill);
const roof = (x: number, y: number, half: number, h: number, fill: string) =>
  p(`M${n(x - half)} ${y} Q${n(x - half * 0.62)} ${y - 3} ${n(x - half * 0.55)} ${y - h} H${n(x + half * 0.55)} Q${n(x + half * 0.62)} ${y - 3} ${n(x + half)} ${y} Q${x} ${n(y - h * 0.35)} ${n(x - half)} ${y}Z`, fill);
const spruce = (x: number, y: number, h: number, fill = D, snow = false) =>
  ink(r(x - 3, y - h * 0.14, 6, h * 0.14, N) + [0, 1, 2].map((i) => { const b = y - h * (0.12 + i * 0.25), w = h * (0.27 - i * 0.06); return p(`M${n(x - w)} ${n(b)} L${x} ${n(b - h * 0.4)} L${n(x + w)} ${n(b)}Z`, fill) + (snow ? p(`M${n(x - w * 0.45)} ${n(b - h * 0.22)} L${x} ${n(b - h * 0.4)} L${n(x + w * 0.45)} ${n(b - h * 0.22)} L${n(x + w * 0.15)} ${n(b - h * 0.18)} L${n(x - w * 0.15)} ${n(b - h * 0.2)}Z`, W) : ""); }).join(""), 2);
const bush = (x: number, y: number, s: number, fill: string, dots = "") => at(x, y, s, ink(r(-3, -20, 6, 20, N) + p("M-26 -18 Q-38 -34 -22 -44 Q-18 -64 2 -60 Q24 -64 26 -44 Q40 -34 26 -18Z", fill), 2.2) + (dots ? [[-14, -34], [2, -48], [14, -32], [-2, -28], [20, -44]].map(([a, b]) => c(a!, b!, 3, dots)).join("") : ""));
const lantern = (x: number, y: number, s = 1) => at(x, y, s, ink(line("M0 -16 V-9 M0 11 V20") + `<ellipse cx="0" cy="0" rx="13" ry="10" fill="${R}"/>` + r(-6, -12, 12, 4, Y) + r(-6, 8, 12, 4, Y), 2));
/** A bamboo steamer of dumplings. */
const steamer = (x: number, y: number, s = 1) => at(x, y, s, ink([-28, 0, 28].map((a) => p(`M${a - 17} -30 Q${a - 16} -48 ${a} -52 Q${a + 16} -48 ${a + 17} -30Z`, W) + line(`M${a} -52 V-44 M${a - 7} -48 L${a - 4} -41 M${a + 7} -48 L${a + 4} -41`, 1.8)).join("") + r(-54, -32, 108, 14, S, 4) + r(-54, -18, 108, 18, N, 4)) + line("M-22 -64 q-6 -8 0 -15 t0 -15 M6 -66 q-6 -8 0 -15 t0 -15 M30 -64 q-6 -8 0 -15 t0 -15", 3, W, 'opacity=".8" stroke-linecap="round"'));

const palace = (x: number, y: number, s: number, tile = D) =>
  at(x, y, s, ink(r(-135, -16, 270, 16, S) + r(-98, -60, 196, 44, R) + [-70, -42, 42, 70].map((a) => r(a - 9, -46, 18, 24, W)).join("") + p("M-20 -16 V-44 H20 V-16Z", K) + line("M0 -44 V-16", 1.5, Y) + roof(0, -56, 142, 28, tile) + r(-66, -104, 132, 22, R) + line("M-44 -104 V-83 M-22 -104 V-83 M0 -104 V-83 M22 -104 V-83 M44 -104 V-83", 1.8) + roof(0, -100, 104, 32, tile) + r(-60, -136, 120, 6, K) + p("M-30 0 L-22 -16 H22 L30 0Z", W)));

const junk = (x: number, y: number, s: number) =>
  at(x, y, s, ink(line("M-8 0 V-132 M42 0 V-96", 4, N) + p("M-6 -8 V-130 Q48 -104 46 -18Z", R) + p("M-14 -8 V-104 Q-58 -76 -60 -16Z", R) + p("M46 -6 V-94 Q78 -72 76 -12Z", R) + line("M-5 -98 Q22 -92 34 -78 M-5 -66 Q28 -62 43 -52 M-5 -36 Q28 -34 46 -30 M-15 -76 Q-34 -70 -44 -58 M-15 -44 Q-38 -42 -55 -34", 1.8) + p("M-78 -6 H92 L98 -20 L104 -18 Q100 28 70 30 H-46 Q-70 24 -78 -6Z", N) + line("M-70 8 H96", 1.8)));

/* ---------- cities ---------- */

const seoul = () =>
  sky("#bfe0e6", "#d9ebe4", "#f7e3cf") + c(700, 74, 34, Y) + cloud(500, 80, 0.9) + cloud(930, 60, 0.8) +
  p("M0 250 L110 160 L170 196 L260 120 L330 180 L420 130 L520 210 L640 150 L720 205 L860 140 L960 200 L1080 150 L1200 210 V320 H0Z", "#9dbcb8") +
  far(380, 270, [50, 74, 40, 88, 58, 96, 44, 70, 52, 84, 60, 40], 24, "#86a5ae") +
  // Namsan with its tower
  ink(p("M430 280 Q500 206 570 196 Q640 204 720 280Z", D)) + ink(line("M572 100 V58", 4) + p("M564 198 L567 120 H577 L580 198Z", W) + r(552, 104, 40, 18, W, 5) + r(558, 94, 28, 12, R, 4) + line("M556 113 H588", 2, B)) +
  ink(block(700, 34, 92, B) + block(736, 28, 66, V) + p("M1100 270 L1108 84 Q1116 62 1124 84 L1132 270Z", "#a9cbd6") + line("M1116 74 V270 M1106 150 H1126 M1104 200 H1129", 1.8) + block(1140, 40, 96, V) + block(1066, 30, 70, P)) +
  p("M0 266 Q300 254 600 266 T1200 262 V320 H0Z", G) + palace(900, 284, 1.15) +
  // hanok village
  ink([[500, 296], [604, 302]].map(([x, y]) => r(x! - 38, y! - 30, 76, 30, W) + r(x! - 24, y! - 24, 16, 24, N) + r(x! + 6, y! - 22, 20, 12, S) + roof(x!, y! - 28, 58, 22, "#56697a")).join("")) +
  bush(696, 306, 1, P, W) + bush(1096, 306, 1.1, P, W) + bush(1164, 300, 0.85, P, W) + bush(420, 308, 0.9, P, W) + p("M0 306 Q300 296 600 306 T1200 302 V320 H0Z", D);

const shanghai = () =>
  sky("#8fb4d4", "#f1b9a8", "#f8d9b8") + c(690, 120, 40, "#f6cf6a") + cloud(470, 78, 0.9) + cloud(1040, 58, 0.7) +
  far(420, 262, [44, 70, 52, 96, 60, 80, 48, 104, 66, 90, 54, 76, 110, 62, 84, 50, 98, 70, 56, 88, 64, 46, 72, 90, 52, 60], 30, "#b48fa6") +
  // the Bund
  ink(block(420, 64, 52, S, 268, K) + block(484, 40, 78, W, 268, B) + p("M488 190 L504 160 L520 190Z", D) + block(524, 70, 58, "#e6cf9f", 268, K) + block(594, 34, 88, S, 268, B) + c(611, 194, 9, W) + p("M596 180 L611 158 L626 180Z", D) + line("M611 190 V194 L615 197", 1.6)) +
  // Pearl Tower
  ink(line("M806 268 L826 196 M866 268 L846 196", 7, W) + line("M806 268 L826 196 M866 268 L846 196", 2) + r(828, 80, 16, 188, W) + line("M836 80 V40", 4) + c(836, 196, 27, P) + c(836, 116, 18, P) + c(836, 76, 8, P) + line("M810 200 Q836 210 862 200 M819 119 Q836 126 853 119", 2) + r(796, 258, 80, 12, W, 3)) +
  // Jin Mao, World Financial Center, Shanghai Tower
  ink(p("M912 268 V150 H918 V128 H924 V108 H930 L936 78 L942 108 H948 V128 H954 V150 H960 V268Z", Y) + line("M922 158 V262 M936 116 V262 M950 158 V262", 1.8) + p("M972 268 L978 78 H1014 L1024 268Z", B) + p("M984 86 H1008 L1005 104 H987Z", "#f1b9a8") + line("M985 120 H1010 M982 160 H1014 M980 200 H1018 M977 236 H1022", 1.8, W) + p("M1040 268 Q1032 150 1056 58 Q1076 48 1084 60 Q1104 160 1098 268Z", T) + line("M1068 56 Q1052 150 1072 268 M1084 62 Q1100 160 1080 268", 2, W)) +
  ink(block(1112, 38, 104, V) + block(1152, 44, 72, R) + block(740, 44, 60, V)) +
  r(0, 266, 1200, 54, "#5d92b4") + dashes([[440, 286, 60], [560, 304, 80], [700, 284, 44], [900, 308, 90], [1060, 288, 60], [260, 300, 60]]) +
  at(676, 300, 0.34, junk(0, 0, 1)) + ink(p("M930 288 H1040 L1028 306 H944Z", W) + r(950, 276, 70, 12, R) + line("M958 282 H1012", 3, Y, 'stroke-dasharray="6 6"')) + steamer(1130, 314, 0.9) + steamer(520, 316, 0.62);

const nanjing = () =>
  sky("#c6dfe2", "#dbe9dc", "#f5e6cb") + c(520, 70, 32, R) + cloud(620, 76, 0.9) + cloud(1050, 54, 0.8) +
  p("M300 270 Q520 110 700 150 Q800 60 960 120 Q1080 90 1200 190 V320 H300Z", V, 'opacity=".55"') + p("M0 270 Q240 180 460 230 T900 200 T1200 220 V320 H0Z", "#86b08a") +
  // Sun Yat-sen Mausoleum up its long stairs
  ink(p("M600 268 L652 166 H728 L780 268Z", W) + line("M644 184 H736 M636 200 H744 M628 216 H752 M620 232 H760 M610 250 H770", 1.8) + r(654, 126, 72, 40, W) + [666, 684, 702].map((x) => p(`M${x} 166 V148 A6 6 0 0 1 ${x + 12} 148 V166Z`, K)).join("") + roof(690, 128, 56, 24, "#3d78b8")) +
  spruce(590, 270, 84) + spruce(562, 274, 62) + spruce(796, 270, 76) +
  // Zhonghua Gate and the city wall
  ink(p("M780 276 V214 H1200 V276Z", S) + line("M780 232 H1200 M780 250 H1200", 1.4) + p(`M780 214${Array.from({ length: 21 }, (_, i) => ` V202 H${790 + i * 20} V214 H${800 + i * 20}`).join("")}Z`, S) + p("M880 276 V186 H1110 V276Z", "#b9a27a") + p("M968 276 V238 A27 27 0 0 1 1022 238 V276Z", K) + p("M906 276 V250 A14 14 0 0 1 934 250 V276Z M1056 276 V250 A14 14 0 0 1 1084 250 V276Z", K) + r(916, 144, 158, 42, R) + line("M940 146 V186 M966 146 V186 M1024 146 V186 M1050 146 V186", 1.8) + r(980, 156, 30, 30, K) + roof(995, 148, 112, 26, "#56697a") + r(946, 106, 98, 18, R) + roof(995, 108, 82, 26, "#56697a")) +
  lantern(950, 168, 0.8) + lantern(1040, 168, 0.8) + lantern(1144, 196) + lantern(846, 196) +
  r(0, 274, 1200, 46, "#6fa9b8") + dashes([[420, 292, 60], [600, 308, 70], [820, 290, 50], [1010, 310, 80]]) +
  // a lantern boat and the city's famous duck
  ink(p("M660 292 H790 Q782 312 760 312 H690 Q668 310 660 292Z", N) + r(688, 270, 74, 22, Y) + line("M706 270 V292 M725 270 V292 M744 270 V292", 1.8) + roof(725, 272, 52, 14, R)) + lantern(668, 282, 0.5) + lantern(784, 282, 0.5) +
  at(1120, 306, 1, ink(p("M-34 -8 Q-30 10 0 10 Q30 10 32 -14 Q16 -10 6 -12 Q-2 -14 -6 -24 Q-6 -40 -20 -40 Q-34 -38 -32 -26 L-44 -22 L-32 -18 Q-30 -14 -34 -8Z", W) + p("M-32 -28 L-46 -23 L-32 -18Z", Y) + line("M2 -2 Q14 4 24 -6", 2)) + c(-23, -30, 2.6, K));

const pine = (x: number, y: number, s: number) => at(x, y, s, ink(line("M0 0 Q-8 -22 4 -44 M0 -22 Q14 -28 26 -28", 6, N) + p("M-34 -40 Q-24 -58 4 -56 Q34 -60 42 -42 Q4 -34 -34 -40Z", D) + p("M8 -26 Q22 -38 46 -30 Q50 -22 42 -20 Q22 -20 8 -26Z", D) + p("M-18 -56 Q-4 -72 22 -62 Q28 -56 20 -54 Q0 -52 -18 -56Z", D), 2.4));
const huangshan = () =>
  sky("#f3c39f", "#f8d8ae", "#fbeccd") + c(610, 84, 40, R) +
  p("M380 320 Q420 170 470 150 Q500 110 530 160 Q580 200 600 320Z M560 320 Q640 150 690 170 Q740 190 760 320Z M1060 320 Q1090 130 1140 110 Q1180 130 1200 200 V320Z", "#b9a5bd") +
  cloud(420, 226, 2, W, 0.85) + cloud(640, 214, 1.8, W, 0.85) + cloud(1060, 200, 1.6, W, 0.85) +
  ink(p("M690 320 Q704 210 742 176 Q748 120 772 104 Q790 92 800 118 Q812 170 836 196 Q850 250 856 320Z", "#a39a96") + p("M820 320 Q834 180 872 130 Q886 92 912 82 Q936 80 942 104 Q952 150 984 178 Q1006 240 1010 320Z", "#b5aba4") + p("M980 320 Q990 220 1024 186 Q1036 136 1058 134 Q1080 138 1084 176 Q1112 220 1120 320Z", "#a39a96") + line("M772 120 Q764 170 772 230 M790 140 Q798 180 792 220 M908 102 Q896 140 902 200 M926 116 Q936 160 928 220 M880 150 Q874 190 880 226 M1056 150 Q1046 190 1054 236 M1072 170 Q1078 200 1074 230", 2)) +
  pine(784, 106, 0.72) + pine(916, 86, 0.8) + pine(1056, 138, 0.85) + pine(840, 200, 0.7) + pine(984, 184, 0.7) +
  // cable car
  line("M470 128 L912 88", 2.5) + ink(line("M690 108 V118") + r(672, 118, 36, 28, R, 6) + r(678, 124, 24, 11, W)) +
  cloud(660, 266, 2.3, W, 1) + cloud(860, 266, 2, W, 1) + cloud(1020, 270, 2.2, W, 1) + cloud(460, 270, 2, W, 1) + cloud(260, 276, 2, W, 1) + r(0, 262, 1200, 58, W) +
  // white village houses with stepped walls
  p("M0 292 Q300 280 600 292 T1200 288 V320 H0Z", G) +
  ink([[520, 60, 46], [586, 48, 36], [1090, 66, 50], [1162, 44, 38], [730, 56, 40]].map(([x, w, h]) => p(`M${x} 302 V${302 - h! - 8} H${x! + w! * 0.22} V${302 - h! - 18} H${x! + w! * 0.78} V${302 - h! - 8} H${x! + w!} V302Z`, "#fffdf7") + line(`M${x! - 3} ${302 - h! - 8} H${x! + w! * 0.22} V${302 - h! - 18} H${x! + w! * 0.78} V${302 - h! - 8} H${x! + w! + 3}`, 6) + r(x! + w! * 0.18, 278, 14, 24, N) + r(x! + w! * 0.6, 284, 12, 9, K) + r(x! + w! * 0.44, 302 - h! + 2, 6, 6, K)).join("")) +
  bush(676, 306, 0.7, Y) + bush(838, 308, 0.7, G) + bush(1040, 308, 0.75, Y) + p("M0 306 Q300 300 600 306 T1200 304 V320 H0Z", D);

const goat = (x: number, y: number, s: number) => at(x, y, s, ink(line("M-18 0 V-16 M-8 0 V-16 M12 0 V-16 M20 0 V-16", 5, S) + p("M-26 -34 Q-26 -14 -10 -14 H16 Q28 -16 26 -36 Q30 -44 38 -44 L48 -40 Q50 -48 40 -56 Q32 -62 24 -54 Q18 -42 4 -40 H-16 Q-26 -40 -26 -34Z", W) + line("M28 -56 Q20 -68 10 -64 M34 -58 Q28 -72 18 -74", 3.5, N) + p("M40 -40 L42 -30 L36 -40Z", W)) + c(37, -50, 2.2, K));
const guangzhou = () =>
  sky("#a9d8de", "#d3ead9", "#fbe9c0") + c(620, 78, 36, Y) + cloud(700, 70, 0.8) + cloud(1070, 56, 0.8) + cloud(440, 90, 1) +
  far(400, 266, [60, 90, 48, 76, 110, 64, 84, 52, 96, 70, 58, 100, 74, 88, 50, 80, 62, 94, 56, 78, 66, 86, 54, 72, 60, 90, 48], 30, "#9cc3bd") +
  ink(p("M690 268 V120 H698 V98 H706 V84 H730 V98 H738 V120 H746 V268Z", B) + line("M704 112 V262 M718 92 V262 M732 112 V262", 2, W) + p("M768 268 V112 Q790 78 812 112 V268Z", T) + line("M780 116 L800 150 L780 184 L800 218 L780 250 M800 116 L780 150 L800 184 L780 218 L800 250", 1.8, W) + block(640, 44, 84, V) + block(830, 40, 74, P) + block(1090, 46, 96, B) + block(1140, 50, 66, V)) +
  // Canton Tower
  ink(line("M980 74 V34", 4) + p("M936 270 Q968 176 950 78 H1010 Q992 176 1026 270Z", P) + line("M944 246 L1008 208 M1016 246 L954 208 M958 210 L998 170 M1002 210 L964 170 M964 170 L996 134 M996 170 L960 134 M960 134 L1000 100 M998 134 L954 100 M954 100 L1006 80 M1004 100 L952 80", 2, R) + `<ellipse cx="980" cy="77" rx="32" ry="8" fill="${Y}"/>`) +
  r(0, 266, 1200, 54, "#63a5b5") + dashes([[420, 304, 80], [640, 310, 60], [860, 296, 60], [1040, 312, 60]]) +
  // bridge
  ink(line("M400 262 Q460 230 520 176 Q580 230 640 262", 2) + line("M520 176 V270 M490 206 V262 M550 206 V262 M462 232 V262 M578 232 V262", 2) + r(513, 168, 14, 110, W) + r(380, 258, 280, 9, R)) +
  p("M560 320 Q640 284 780 292 T880 320Z", G) + goat(640, 304, 0.8) + goat(706, 300, 1.15) + goat(778, 306, 0.75) +
  steamer(1120, 314, 0.95) + bush(860, 316, 0.8, D, R) + bush(1036, 318, 0.7, D, R);

const hongKong = () =>
  sky("#33436f", "#5b5590", "#c07a94") + c(640, 70, 26, "#fbe7b0") + [[480, 40], [540, 90], [720, 44], [820, 70], [900, 36], [1010, 60], [1110, 34], [1170, 80], [420, 80], [300, 50]].map(([x, y]) => c(x!, y!, 2.2, W)).join("") +
  p("M300 270 Q460 150 560 176 Q680 90 800 130 Q940 80 1040 140 Q1130 130 1200 180 V320 H300Z", "#2f4a5c") +
  // Big Buddha on its hill
  ink(p("M396 272 Q450 206 512 204 Q570 208 620 272Z", D) + r(486, 194, 52, 12, S, 3) + p("M484 194 Q486 172 502 168 Q500 146 512 146 Q524 146 522 168 Q538 172 540 194Z", N) + line("M500 182 Q512 190 524 182", 1.8)) + c(512, 142, 4, N) +
  ink(block(640, 40, 96, V) + block(682, 34, 128, T) + block(718, 44, 84, R) +
    p("M766 268 V130 L792 104 V84 L818 110 V268Z", B) + line("M766 130 L818 182 L766 234 M818 130 L766 182 L818 234 M792 104 V268", 2.2, W) + line("M786 84 V60 M798 88 V60", 2.5, W) +
    r(824, 164, 52, 104, "#7f93a8") + line("M830 180 L850 166 L870 180 M830 208 L850 194 L870 208 M830 236 L850 222 L870 236", 2.4, R) +
    p("M884 268 V74 Q888 58 896 66 L904 56 L912 66 Q922 58 924 74 V268Z", W) + windows(884, 40, 80, 268, B) +
    block(930, 38, 116, P) + block(970, 46, 82, V) + block(1018, 36, 136, B) + block(1056, 46, 98, R) + block(1104, 40, 122, T) + block(1146, 54, 86, V)) +
  r(0, 264, 1200, 56, "#2c5a7d") + `<g opacity=".55">` + [[660, R], [700, Y], [792, B], [850, R], [904, W], [950, P], [1036, B], [1080, R], [1124, Y]].map(([x, f]) => line(`M${x} 272 V${300}`, 6, String(f), 'stroke-dasharray="5 6"')).join("") + `</g>` +
  // Ferris wheel
  ink(line("M602 270 L622 226 L642 270", 4, W) + c(622, 222, 34, "none") + line("M588 222 H656 M622 188 V256 M598 198 L646 246 M646 198 L598 246", 1.8, W)).replace('r="34" fill="none"', `r="34" fill="none" style="stroke:${W};stroke-width:4"`) + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => c(622 + 34 * Math.cos((i * Math.PI) / 4), 222 + 34 * Math.sin((i * Math.PI) / 4), 5, i % 2 ? Y : R)).join("") +
  junk(1010, 286, 0.95) +
  // Star Ferry
  ink(p("M700 290 H850 L838 312 H712Z", D) + r(716, 272, 118, 18, W) + r(730, 258, 90, 14, W) + r(766, 242, 16, 16, Y) + line("M724 281 H828 M738 265 H814", 5, K, 'stroke-dasharray="8 6" stroke-linecap="butt"')) + dashes([[480, 292, 60], [560, 308, 50], [900, 310, 40], [1130, 300, 50]], "#8fc0d8");

const fairbanks = () =>
  sky("#16254a", "#1d3560", "#2b4d78") + [[440, 40], [500, 86], [570, 30], [660, 60], [740, 24], [850, 50], [930, 28], [1010, 70], [1090, 30], [1160, 60], [330, 60], [240, 34], [620, 110], [1130, 110], [120, 50], [40, 90]].map(([x, y], i) => c(x!, y!, i % 3 ? 1.8 : 2.8, W)).join("") +
  // northern lights
  `<g opacity=".8">` + p("M60 190 Q300 40 560 92 Q760 130 900 62 Q1050 20 1200 60 V136 Q1040 96 900 136 Q740 180 560 160 Q320 150 60 190Z", "#5fd6a2") + p("M230 204 Q440 100 640 138 Q800 164 960 104 Q1080 80 1200 116 V160 Q1060 130 940 162 Q780 200 640 190 Q440 180 230 204Z", "#8ff0c0") + p("M480 88 Q640 30 780 70 T1100 34 L1200 50 V74 Q1040 60 940 86 T640 104Z", "#b48be0") + `</g>` +
  // the Alaska Range
  ink(p("M380 270 L500 176 L560 220 L690 132 L780 210 L880 116 L990 214 L1070 160 L1200 250 V290 H380Z", "#6d86ad") + p("M690 132 L652 160 L676 168 L690 158 L708 176 L724 162Z M880 116 L840 154 L866 160 L880 148 L896 168 L920 152Z M500 176 L472 198 L494 204 L512 196 L526 196Z M1070 160 L1040 182 L1064 190 L1078 180 L1098 182Z", W)) +
  p("M0 268 Q240 240 480 262 T900 254 T1200 262 V320 H0Z", "#dfe9f2") +
  [[560, 276, 100], [604, 282, 74], [520, 284, 66], [1160, 280, 112], [1116, 286, 78], [760, 272, 60], [792, 276, 78], [440, 282, 84], [380, 288, 60]].map(([x, y, h]) => spruce(x!, y!, h!, D, true)).join("") +
  // log cabin
  ink(r(1036, 172, 20, 40, "#8a6a5a") + r(900, 222, 160, 66, N) + line("M900 238 H1060 M900 254 H1060 M900 270 H1060", 2) + r(964, 240, 28, 48, "#5d3d29") + r(916, 238, 32, 26, Y) + line("M932 238 V264 M916 251 H948", 2) + r(1008, 238, 34, 26, Y) + line("M1025 238 V264 M1008 251 H1042", 2) + p("M880 226 L930 176 H1032 L1080 226Z", W)) +
  line("M1046 164 q-10 -10 0 -20 t0 -20", 6, "#dfe9f2", 'opacity=".7" stroke-linecap="round"') +
  p("M0 292 Q300 276 600 292 T1200 284 V320 H0Z", W) +
  // moose
  at(690, 300, 1, ink(line("M-26 0 V-30 M-14 0 V-30 M16 0 V-30 M26 0 V-30", 6, "#6b4a35") + p("M-34 -52 Q-36 -28 -20 -26 H26 Q36 -30 34 -48 Q42 -60 48 -62 L64 -54 Q70 -56 66 -64 L50 -80 Q40 -82 34 -72 Q24 -60 8 -60 H-20 Q-34 -60 -34 -52Z", "#7d573e") + p("M42 -80 Q24 -84 18 -104 Q26 -98 30 -100 Q28 -108 32 -112 Q38 -98 48 -92Z M50 -82 Q66 -86 74 -106 Q66 -100 62 -102 Q64 -110 58 -114 Q56 -98 46 -92Z", S)) + c(50, -70, 2.4, K)) +
  // sled dogs
  ink(line("M812 298 L966 298", 2) + [800, 872].map((x) => line(`M${x - 12} 312 V300 M${x + 12} 312 V300`, 4, "#8b98a8") + p(`M${x - 20} 302 Q${x - 30} 288 ${x - 24} 282 Q${x - 18} 290 ${x - 8} 290 H${x + 12} L${x + 16} 276 L${x + 22} 282 L${x + 32} 286 L${x + 24} 294 Q${x + 20} 304 ${x + 8} 304Z`, "#c4cedb")).join("") + r(964, 286, 46, 10, R) + line("M950 306 Q944 306 942 298 M950 306 H1036", 4, N));

/* ---------- every other city ---------- */

/** What else to draw around a landmark. The first is the biggest and stands on the right. */
const WITH: Record<Landmark, Landmark[]> = {
  palace: ["palace", "skyline", "mountain"], pearl: ["pearl", "skyline", "junk"], gate: ["gate", "pagoda", "wall"], peaks: ["peaks", "pagoda", "karst"], canton: ["canton", "skyline", "junk"], junk: ["junk", "skyline", "peaks"],
  aurora: ["aurora", "mountain", "houses"], tower: ["tower", "houses", "clock"], torii: ["torii", "pagoda", "mountain"], pagoda: ["pagoda", "karst", "gate"], wall: ["wall", "palace", "pagoda"], panda: ["panda", "pagoda", "mountain"],
  karst: ["karst", "pagoda", "junk"], temple: ["temple", "palm", "skyline"], castle: ["castle", "houses", "clock"], clock: ["clock", "castle", "houses"], dome: ["dome", "houses", "columns"], columns: ["columns", "houses", "dome"],
  colosseum: ["colosseum", "columns", "houses"], pyramids: ["pyramids", "camel", "palm"], skyline: ["skyline", "bridge", "houses"], bridge: ["bridge", "skyline", "houses"], needle: ["needle", "skyline", "mountain"], palm: ["palm", "skyline", "mountain"],
  mountain: ["mountain", "houses", "castle"], opera: ["opera", "bridge", "skyline"], windmill: ["windmill", "houses", "clock"], houses: ["houses", "clock", "mountain"], camel: ["camel", "dome", "palm"],
};
const CITY: Record<string, Landmark[]> = {
  tokyo: ["tower", "skyline", "torii", "mountain"], kyoto: ["torii", "pagoda", "temple"], osaka: ["castle", "torii", "skyline"], sapporo: ["mountain", "clock", "houses"], busan: ["palm", "bridge", "houses"],
  beijing: ["wall", "palace", "pagoda"], "xi'an": ["gate", "pagoda", "camel"], shenzhen: ["skyline", "palm", "junk"], taipei: ["pagoda", "skyline", "mountain"], singapore: ["skyline", "palm", "junk"], bali: ["palm", "temple", "mountain"],
  paris: ["tower", "houses", "dome"], london: ["clock", "bridge", "castle"], rome: ["colosseum", "columns", "dome"], athens: ["columns", "houses", "mountain"], sydney: ["opera", "bridge", "skyline"], cairo: ["pyramids", "camel", "dome"],
  dubai: ["skyline", "camel", "palm"], istanbul: ["dome", "bridge", "houses"], santorini: ["dome", "houses", "junk"], reykjavik: ["aurora", "houses", "mountain"], "new york": ["skyline", "bridge", "clock"], "san francisco": ["bridge", "houses", "skyline"],
  "hong kong": ["junk", "skyline", "peaks"], delhi: ["dome", "temple", "camel"], "rio de janeiro": ["palm", "mountain", "skyline"],
};
const WARM: Landmark[] = ["pyramids", "camel", "colosseum", "columns", "dome"], SEA: Landmark[] = ["junk", "bridge", "opera", "palm", "pearl", "canton", "karst"];

function made(name: string, mark: Landmark): string {
  const marks = CITY[name] ?? WITH[mark], night = mark === "aurora", warm = WARM.includes(mark), sea = SEA.includes(marks[0]!);
  const land = night ? "#dfe9f2" : warm ? "#e3c88f" : G;
  const spots: [number, number][] = [[880, 4.6], [650, 3.3], [470, 2.9], [1100, 2.2]];
  const art = marks.map((k, i) => at(spots[i]![0], 286 - 46 * spots[i]![1], spots[i]![1], landmarkArt(k))).reverse().join("");
  return (night ? sky("#16254a", "#1d3560", "#2b4d78") + [[420, 40], [560, 70], [700, 30], [840, 60], [1130, 40], [1000, 26]].map(([x, y]) => c(x!, y!, 2.4, W)).join("") : warm ? sky("#f6cf9c", "#f9dfb4", "#fcefd2") + c(760, 86, 38, R) : sky("#b7dce6", "#d7ebe3", "#f8ead0") + c(760, 80, 36, Y) + cloud(560, 84, 0.9) + cloud(1070, 70, 0.8)) +
    p("M0 250 Q160 180 320 220 T640 190 T920 210 T1200 170 V320 H0Z", night ? "#4a6791" : warm ? "#d9ac7c" : "#9dc0a8") +
    far(400, 276, [34, 52, 28, 60, 40, 72, 46, 30, 58, 38, 66, 32, 50, 44, 62, 36, 54, 30, 48, 40], 40, night ? "#3b5680" : warm ? "#cfa06f" : "#84ada0") +
    p("M0 276 Q300 258 600 274 T1200 266 V320 H0Z", land) + `<g class="big">${art}</g>` +
    (sea ? p("M0 294 Q100 284 200 294 T400 294 T600 294 T800 294 T1000 294 T1200 294 V320 H0Z", "#63a5b5") + dashes([[460, 308, 60], [700, 312, 70], [980, 308, 60]]) : p("M0 300 Q300 288 600 300 T1200 294 V320 H0Z", night ? W : warm ? "#cfa869" : D)) +
    (sea || warm ? "" : night ? spruce(610, 306, 60, D, true) + spruce(1160, 304, 84, D, true) : bush(600, 308, 0.8, D) + bush(850, 310, 0.7, G) + bush(1166, 306, 0.9, D));
}

const DRAWN: Record<string, () => string> = { seoul, shanghai, nanjing, huangshan, guangzhou, "hong kong": hongKong, fairbanks };

/** The scene for a city's banner. It fills its box; what doesn't fit is cut off at the top and left. */
export function cityScene(name: string, lat: number): string {
  const key = name.trim().toLowerCase().split(",")[0]!.trim();
  const art = Object.hasOwn(DRAWN, key) ? DRAWN[key]!() : made(Object.hasOwn(CITY, key) ? key : "", landmarkFor(name, lat));
  return `<svg class="scene" viewBox="0 0 1200 320" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">${art}</svg>`;
}
