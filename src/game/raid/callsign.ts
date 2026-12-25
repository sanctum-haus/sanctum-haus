// A name for the board: 2 words and a number, and a small picture of it. Nobody can write a bad word with these lists.
// The picture: 12 animals, 16 looks. The word RED makes the fox red, SLEEPY closes its eyes. So nobody has to read a name twice.
import { ANIMALS, LOOKS } from "./words.ts";

type Animal = (typeof ANIMALS)[number];
type Look = (typeof LOOKS)[number];

export interface Callsign {
  look: number;
  animal: number;
  number: number;
}
/** Numbers that say something ugly to somebody. */
const NOT = [14, 18, 69, 88];
/** Known names of somebody else: a character in a book, and a company. */
const PAIRS: readonly string[] = ["GRUMPY BEAR", "BLUE OWL"];
const NUMBERS = Array.from({ length: 98 }, (_, i) => i + 2).filter((n) => !NOT.includes(n));
const one = <T>(list: readonly T[], r: () => number): T => list[Math.floor(r() * list.length)]!;
export function newName(r: () => number = Math.random): string {
  for (;;) {
    const name = `${one(LOOKS, r)} ${one(ANIMALS, r)} ${one(NUMBERS, r)}`;
    if (isName(name)) return name;
  }
}
/** The 3 parts of a name, or null when it is not one of ours. */
export function parseName(s: string): Callsign | null {
  const m = /^([A-Z]{3,8}) ([A-Z]{3,8}) ([1-9]\d?)$/.exec(s);
  if (!m || NOT.includes(Number(m[3])) || PAIRS.includes(`${m[1]} ${m[2]}`)) return null;
  const look = (LOOKS as readonly string[]).indexOf(m[1]!);
  const animal = (ANIMALS as readonly string[]).indexOf(m[2]!);
  return look < 0 || animal < 0 ? null : { look, animal, number: Number(m[3]) };
}
export const isName = (s: string): boolean => parseName(s) !== null;

/** Players made of code have a name that says so: "BOT OWL". It is never a name of the board. */
export const botName = (i: number): string => `BOT ${ANIMALS[i % ANIMALS.length]}`;
export const isBotName = (s: string): boolean => s.startsWith("BOT ") && (ANIMALS as readonly string[]).includes(s.slice(4));

// ---------------------------------------------------------------- the picture

/** main = the fur, dark = ears and edges, light = cheeks and belly. */
interface Coat {
  main: string;
  dark: string;
  light: string;
}
const INK = "#14101f";
const COATS: Record<Animal, Coat> = {
  FOX: { main: "#e8743b", dark: "#7d2f17", light: "#fff1df" },
  MOOSE: { main: "#8a5a3c", dark: "#573522", light: "#c79a72" },
  BEAR: { main: "#7a4e35", dark: "#4a2d1e", light: "#c89f7c" },
  OWL: { main: "#a27a52", dark: "#5f4229", light: "#f5e3c3" },
  WOLF: { main: "#8c97a8", dark: "#4b5566", light: "#eef2f8" },
  LOON: { main: "#2b3444", dark: "#151b27", light: "#f4f7fb" },
  MARMOT: { main: "#94603a", dark: "#5b3820", light: "#d9ae82" },
  HARE: { main: "#c9b8a6", dark: "#8d7a69", light: "#fff7ee" },
  LYNX: { main: "#d3a164", dark: "#6d4a26", light: "#fff0d8" },
  DUCK: { main: "#f0c33f", dark: "#a87713", light: "#ffe89a" },
  OTTER: { main: "#7f8fa6", dark: "#4a586d", light: "#d5dfec" },
  TURTLE: { main: "#7fb35a", dark: "#3f6a34", light: "#cfe6a4" },
};
/** 8 looks are colors ... */
const DYES: Partial<Record<Look, Coat & { sky: string }>> = {
  RED: { main: "#e5404b", dark: "#7c1320", light: "#ffd9d2", sky: "#4a1026" },
  BLUE: { main: "#3f8cf0", dark: "#153f8a", light: "#d6e8ff", sky: "#0f2a5c" },
  GREEN: { main: "#3fb872", dark: "#14603a", light: "#d5f7dc", sky: "#0d3b30" },
  GOLD: { main: "#f2b632", dark: "#8f5d06", light: "#fff0b8", sky: "#4d3208" },
  SILVER: { main: "#b9c4d4", dark: "#68748a", light: "#ffffff", sky: "#2f394d" },
  ORANGE: { main: "#fb8a2e", dark: "#923f08", light: "#ffe4c4", sky: "#4f210c" },
  PURPLE: { main: "#9a63e8", dark: "#48208c", light: "#eadcff", sky: "#2c1458" },
  SNOWY: { main: "#eef4fb", dark: "#9db2cc", light: "#ffffff", sky: "#3d6796" },
};
/** ... and 8 are moods. They keep the color of their fur, and each one has its own sky. */
const SKIES: Partial<Record<Look, string>> = {
  BRAVE: "#7a1f35", SLEEPY: "#232a63", LOUD: "#8a5410", QUIET: "#1c4a55", TINY: "#2f5f52", GRUMPY: "#4b3340", LUCKY: "#1f5a35", SALTY: "#1d5a86",
};
const STEEL: Coat & { sky: string } = { main: "#8d9bb3", dark: "#46536c", light: "#c9d4e6", sky: "#1a2234" };

/** The face: where the eyes, the mouth and the top of the head are. */
interface Face {
  draw(c: Coat): string;
  eyes: readonly [x: number, y: number][];
  mouth: readonly [x: number, y: number];
  top: readonly [x: number, y: number];
  size?: number;
  /** The eyes stand on something dark. */
  dark?: string;
}
const p = (d: string, fill: string): string => `<path d="${d}" fill="${fill}"/>`;
const line = (d: string, color: string, w = 2): string => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const e = (x: number, y: number, rx: number, ry: number, fill: string, turn = 0): string => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${turn ? ` transform="rotate(${turn} ${x} ${y})"` : ""}/>`;
/** The same thing on both sides. */
const both = (s: string): string => `${s}<g transform="matrix(-1 0 0 1 64 0)">${s}</g>`;

const FACES: Record<Animal, Face> = {
  FOX: {
    draw: (c) => both(p("M8 33 L11 7 L29 21Z", c.main) + p("M13 24 L14.500 13 L22.500 19.500Z", c.dark)) + p("M6 31 Q18 16 32 17 Q46 16 58 31 Q50 48 32 58 Q14 48 6 31Z", c.main) + both(p("M6 31 Q22 32 32 58 Q14 48 6 31Z", c.light)) + e(32, 54.5, 4.4, 3.6, INK),
    eyes: [[23, 33], [41, 33]], mouth: [32, 58], top: [32, 17],
  },
  MOOSE: {
    draw: (c) =>
      both(p("M25 24 Q10 25 2 12 Q1 7 5 6 Q8 7 8.500 11 Q9 4 13 3.500 Q16 5 15.500 11 Q18 6 21.500 7 Q24 9 22 15 Q24 19 30 20Z", c.light) + e(17, 28, 6, 3.4, c.dark, 22)) +
      p("M20 25 Q20 17 32 17 Q44 17 44 25 L45 38 Q49 46 45 54 Q40 60 32 60 Q24 60 19 54 Q15 46 19 38Z", c.main) + p("M19 45 Q32 37 45 45 Q48 52 43.500 56 Q38 60 32 60 Q26 60 20.500 56 Q16 52 19 45Z", c.light) + both(e(26.5, 49.5, 2.3, 3, c.dark, 14)),
    eyes: [[25.5, 31], [38.5, 31]], mouth: [32, 56], top: [32, 17],
  },
  BEAR: {
    draw: (c) => both(e(14, 17, 8.5, 8.5, c.main) + e(14, 17, 4.3, 4.3, c.dark)) + p("M32 13 Q54 13 55 35 Q54 57 32 57 Q10 57 9 35 Q10 13 32 13Z", c.main) + e(32, 45, 12, 9.5, c.light) + e(32, 40.500, 5, 3.6, INK) + line("M32 44 V47", INK),
    eyes: [[21.5, 32], [42.5, 32]], mouth: [32, 49], top: [32, 13],
  },
  OWL: {
    draw: (c) =>
      p("M9 7 Q20 14 32 15 Q44 14 55 7 Q59 24 55 40 Q48 60 32 60 Q16 60 9 40 Q5 24 9 7Z", c.main) + p("M18 46 Q32 40 46 46 Q42 60 32 60 Q22 60 18 46Z", c.light) + line("M26 50 l3 3 l3 -3 l3 3 l3 -3", c.dark, 1.8) + both(e(20.500, 29, 12, 12, c.light) + p("M9 7 Q20 14 32 15 L32 24 Q22 14 9 16Z", c.dark)) + p("M27.500 33 L36.500 33 L32 42Z", "#f0a22e"),
    eyes: [[21, 29.5], [43, 29.5]], mouth: [32, 46], top: [32, 13], size: 1.45,
  },
  WOLF: {
    draw: (c) =>
      both(p("M13 30 L15 4 L30 18Z", c.main) + p("M18 20 L18.500 11 L25 17.500Z", c.dark)) + p("M32 15 Q44 15 51 26 L60 39 L52 40 L53 47 L45 47 Q40 59 32 59 Q24 59 19 47 L11 47 L12 40 L4 39 L13 26 Q20 15 32 15Z", c.main) +
      p("M32 34 Q40 36 45 47 Q40 59 32 59 Q24 59 19 47 Q24 36 32 34Z", c.light) + p("M32 15 L36 30 L32 37 L28 30Z", c.dark) + e(32, 49, 4.6, 3.6, INK),
    eyes: [[22.5, 33], [41.5, 33]], mouth: [32, 54], top: [32, 15],
  },
  LOON: {
    // The only one from the side: nobody would know a loon from the front.
    draw: (c) =>
      p("M12 64 Q9 44 15 32 Q9 11 28 9 Q42 9 45 21 Q46 30 39 35 Q41 50 48 64Z", c.main) + p("M42 18 L63 25 L42 30Z", c.dark) + p("M13.500 44 Q27 50 40.500 43 L41.600 48 Q27 55.500 12 49.500Z", c.light) + line("M19 44 L18 53 M26 46 L26 55 M33 45 L35 54", c.main, 2.2) + p("M11 57 Q28 64 45.500 58 L48 64 L12 64Z", c.light),
    eyes: [[33, 21]], mouth: [47, 33], top: [28, 9], dark: "#ff5a55",
  },
  MARMOT: {
    draw: (c) =>
      both(e(13, 18, 6.5, 6.5, c.dark) + e(13.500, 18.500, 3, 3, c.light)) + p("M32 12 Q53 12 55 33 Q56 54 32 55 Q8 54 9 33 Q11 12 32 12Z", c.main) + p("M27 46 H37 V59 Q37 61 35 61 H29 Q27 61 27 59Z", "#fffdf4") + line("M32 48 V60", c.dark, 1.4) + both(e(24.500, 42, 9.5, 7.2, c.light)) + e(32, 36.500, 6, 4.2, INK),
    eyes: [[20.5, 28], [43.5, 28]], mouth: [32, 47], top: [32, 12],
  },
  HARE: {
    draw: (c) =>
      both(e(22, 16, 6.8, 17, c.main, -9) + e(22.300, 17, 3.3, 12, "#f3a6a6", -9)) + p("M32 25 Q49 25 50 42 Q49 59 32 59 Q15 59 14 42 Q15 25 32 25Z", c.main) + both(e(26.500, 49, 7, 6, c.light)) + p("M28.500 43 H35.500 L32 47Z", "#e2697a") + line("M32 47 V50", INK, 1.8) + both(line("M14 46 L4 43 M14 50 L5 52", c.light, 1.3)),
    eyes: [[23.5, 38], [40.5, 38]], mouth: [32, 52], top: [32, 25],
  },
  LYNX: {
    draw: (c) =>
      both(p("M10 31 L12 9 L29 20Z", c.main) + p("M14.500 22 L15 14 L22 19Z", c.dark) + line("M12 10 L9 1", INK, 3)) + both(p("M9 34 L3 60 L22 54Z", c.light) + line("M9 45 L7 54", c.dark, 1.8)) + p("M32 15 Q53 16 54 36 Q53 56 32 57 Q11 56 10 36 Q11 16 32 15Z", c.main) +
      line("M32 18 V24 M26 19 L27 24 M38 19 L37 24", c.dark, 2) + both(e(26, 47, 7.6, 6, c.light)) + p("M28 41 H36 L32 45.500Z", INK) + both(line("M23 47 L10 45 M23 50 L11 52", INK, 1)),
    eyes: [[21.5, 34], [42.5, 34]], mouth: [32, 51], top: [32, 15],
  },
  DUCK: {
    draw: (c) => line("M31 14 Q27 6 33 3 M33 14 Q34 8 39 6", c.main, 3.4) + p("M32 11 Q52 12 52 32 Q52 47 46 60 H18 Q12 47 12 32 Q12 12 32 11Z", c.main) + p("M32 35 Q43 36 50 43 Q49 50 41 51 Q32 53 23 51 Q15 50 14 43 Q21 36 32 35Z", "#f58a26") + line("M15 44 Q32 49 49 44", "#a8480d", 2) + both(e(28.500, 39.500, 1.1, 1.5, "#a8480d")),
    eyes: [[23, 27], [41, 27]], mouth: [32, 52], top: [32, 12],
  },
  OTTER: {
    draw: (c) =>
      p("M32 9 Q54 10 55 35 Q56 50 60 64 H4 Q8 50 9 35 Q10 10 32 9Z", c.main) + p("M16 60 Q32 50 48 60 L49 64 H15Z", c.light) + both(e(25.500, 45, 8.4, 7, c.light)) + p("M27 38 Q32 35.500 37 38 Q36 43 32 43 Q28 43 27 38Z", INK) + both(line("M20 45 L6 42 M20 48 L7 50", c.light, 1.3) + e(23, 45, 0.9, 0.9, c.dark) + e(26, 47.500, 0.9, 0.9, c.dark)),
    eyes: [[20.5, 30], [43.5, 30]], mouth: [32, 50], top: [32, 10], size: 1.35,
  },
  TURTLE: {
    draw: (c) =>
      p("M32 5 Q61 7 61 37 Q61 47 54 48 H10 Q3 47 3 37 Q3 7 32 5Z", c.dark) + line("M32 6 V17 M19 24 L8 19 M45 24 L56 19 M14 38 H4 M50 38 H60 M19 24 L25 13 H39 L45 24", c.light, 2.2) + p("M32 22 Q49 22 49 41 Q49 59 32 60 Q15 59 15 41 Q15 22 32 22Z", c.main) + both(e(28.500, 47, 1.1, 1.4, c.dark)),
    eyes: [[24, 38], [40, 38]], mouth: [32, 53], top: [32, 22],
  },
};

const eye = (f: Face, [x, y]: readonly [number, number]): string => {
  const s = f.size ?? 1;
  return e(x, y, 3.3 * s, 3.9 * s, f.dark ?? INK) + (f.dark ? e(x, y, 1.5, 1.9, INK) : "") + e(x + 1.1 * s, y - 1.4 * s, 1.2 * s, 1.2 * s, "#fff");
};
const eyes = (f: Face): string => f.eyes.map((at) => eye(f, at)).join("");
/** Which way is outside for this eye? */
const out = (f: Face, i: number): number => (f.eyes.length < 2 ? -1 : i ? 1 : -1);

/** What a mood adds: other eyes, and 1 thing that nobody else has. */
const MOODS: Partial<Record<Look, (f: Face) => string>> = {
  SNOWY: (f) => eyes(f) + [[8, 12, 2.4], [55, 9, 2], [59, 47, 2.6], [5, 50, 1.9], [46, 4, 1.6]].map(([x, y, r]) => e(x!, y!, r!, r!, "#fff")).join(""),
  // A red band around the head, with 2 ends in the wind.
  BRAVE: (f) => {
    const [x, y] = f.top;
    return eyes(f) + p(`M${x + 17} ${y + 9} L${x + 31} ${y + 3} L${x + 27} ${y + 10} L${x + 31} ${y + 16}Z`, "#b81f33") + line(`M${x - 17} ${y + 9} Q${x} ${y + 3} ${x + 17} ${y + 9}`, "#ff3f55", 6);
  },
  SLEEPY: (f) => {
    const s = f.size ?? 1;
    return f.eyes.map(([x, y]) => (f.size || f.dark ? e(x, y, 4.6 * s, 4.6 * s, "#0003") : "") + line(`M${x - 4.6 * s} ${y} Q${x} ${y + 4.6 * s} ${x + 4.6 * s} ${y}`, f.dark ? "#fff" : INK, 2.6)).join("") + line("M48 5 H55 L48 13 H55", "#fff", 2.6) + line("M57 16 H61.500 L57 21.500 H61.500", "#cfd8ff", 2);
  },
  LOUD: (f) => {
    const [x, y] = f.mouth;
    return eyes(f) + p(`M${x - 8} ${y - 3} Q${x} ${y - 6} ${x + 8} ${y - 3} Q${x + 7} ${y + 8} ${x} ${y + 8} Q${x - 7} ${y + 8} ${x - 8} ${y - 3}Z`, "#5a0f1f") + e(x, y + 4.5, 4.4, 2.6, "#ff7687") + both(line("M9 50 L3 48 M10 56 L5 59", "#ffd66b", 2.6));
  },
  // A scarf over the mouth.
  QUIET: (f) => eyes(f) + p("M3 47 Q32 58 61 47 L61 57 Q32 68 3 57Z", "#2fc4b4") + p("M44 53 L56 50 L58 66 L47 67Z", "#1c8f84") + line("M6 52 Q32 62 43 58.500", "#8df3e6", 1.6),
  GRUMPY: (f) => eyes(f) + f.eyes.map(([x, y], i) => line(`M${x + out(f, i) * 6.5} ${y - 8.5} L${x - out(f, i) * 5} ${y - 3.8}`, INK, 4)).join(""),
  LUCKY: (f) => eyes(f) + `<g transform="translate(51 13) rotate(14)">${line("M0 2 Q1 9 5 12", "#0f6b31", 2.4)}${[0, 90, 180, 270].map((a) => `<path d="M0 0 Q-9 -4 -5 -9 Q-2 -11 0 -7.500 Q2 -11 5 -9 Q9 -4 0 0Z" fill="#4fe07f" stroke="#0f6b31" stroke-width="1" transform="rotate(${a})"/>`).join("")}</g>`,
  // An old sailor.
  SALTY: (f) => {
    const [x, y] = f.top;
    return eyes(f) + p(`M${x - 13} ${y + 1} Q${x - 14} ${y - 9} ${x} ${y - 9} Q${x + 14} ${y - 9} ${x + 13} ${y + 1}Z`, "#fff") + p(`M${x - 17} ${y + 1} Q${x} ${y - 5} ${x + 17} ${y + 1} L${x + 16} ${y + 7} Q${x} ${y + 1} ${x - 16} ${y + 7}Z`, "#1b3f7d") + e(x, y - 0.5, 2.2, 2.2, "#ffd66b");
  },
};

/** 1 picture. It holds no text of anybody: only our own shapes, picked by number. A name that we do not know gives a gray fox. */
export function badge(name: string, className = "e-face"): SVGSVGElement {
  const bot = isBotName(name);
  const c = parseName(name) ?? { look: LOOKS.indexOf("SILVER"), animal: Math.max(0, bot ? (ANIMALS as readonly string[]).indexOf(name.slice(4)) : 0), number: 0 };
  const animal = ANIMALS[c.animal]!;
  const look = LOOKS[c.look]!;
  const dye = bot ? STEEL : DYES[look];
  const sky = dye?.sky ?? SKIES[look]!;
  const f = FACES[animal];
  // A machine sees with 1 green bar.
  const visor = (): string => {
    const xs = f.eyes.map(([x]) => x);
    const y = f.eyes[0]![1];
    const a = Math.min(...xs) - 7;
    const b = Math.max(...xs) + 7;
    return line(`M${f.top[0]} ${f.top[1] + 2} V${f.top[1] - 7}`, STEEL.light, 2) + e(f.top[0], f.top[1] - 8, 2.8, 2.8, "#34d9c7") + `<rect x="${a}" y="${y - 5}" width="${b - a}" height="10" rx="5" fill="#0b1220"/>` + line(`M${a + 5} ${y} H${b - 5}`, "#34d9c7", 3);
  };
  const head = f.draw(dye ?? COATS[animal]) + (bot ? visor() : (MOODS[look] ?? eyes)(f));
  const place = look === "TINY" && !bot ? "translate(15.500 25.500) scale(0.52)" : "translate(5.800 7.500) scale(0.82)";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 64 64");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<path d="M0 0H64V64H0Z" fill="${sky}"/><path d="M0 47 Q18 38 36 45 T64 43 V64 H0Z" fill="#fff" fill-opacity="0.13"/><g transform="${place}">${head}</g>`;
  return svg;
}
