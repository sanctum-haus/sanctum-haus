// Small pictures for the buttons of the raid, drawn by hand as SVG. 2 kinds:
//   signs    = 1 color (the color of the text around them), 24 x 24. "var(--hole)" is what one sees through a hole.
//   stickers = many colors with a dark edge, 64 x 64. For the cards between the waves.
import type { CardId, ThingId } from "./types.ts";

export type SignId = ThingId | "pause" | "play" | "sound" | "mute" | "crystal" | "up" | "close" | "hush" | "hand" | "sun" | "flag" | "time" | "again" | "out" | "pig" | "plug";
export type StickerId = CardId | "turret" | "jar";

const GAP = "var(--hole,#0b1026)";
const hole = (d: string): string => `<path fill="${GAP}" d="${d}"/>`;
const cut = (d: string, w = 2): string => `<path fill="none" stroke="${GAP}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const line = (d: string, w = 2.6): string => `<path fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const full = (d: string): string => `<path fill="currentColor" d="${d}"/>`;

const SIGNS: Record<SignId, string> = {
  photos: `<rect x="1.8" y="3.6" width="20.4" height="16.8" rx="2.8" fill="currentColor"/>${hole("M4.6 17.4l4.6-6.4 3.3 4 2.2-2.6 4.7 5z")}<circle cx="16" cy="8.4" r="2" fill="${GAP}"/>`,
  mail: `<rect x="1.8" y="4.4" width="20.4" height="15.2" rx="2.8" fill="currentColor"/>${cut("M4.2 7.4l7.8 6 7.8-6", 2.2)}`,
  calendar: `<rect x="2.6" y="4" width="18.8" height="17.6" rx="2.8" fill="currentColor"/>${line("M7.4 2.4v4M16.6 2.4v4", 2.8)}${cut("M3.4 9.4h17.2", 1.7)}${hole("M6.2 12h3v2.8h-3zM10.5 12h3v2.8h-3zM14.8 12h3v2.8h-3zM6.2 16.2h3V19h-3zM10.5 16.2h3V19h-3z")}`,
  contacts: `${full("M15.4 3.6a4.1 4.1 0 1 1-.3 8.1 6.3 6.3 0 0 0 .3-8.1zM17.4 13.3c3 .6 5 3 5 6.7h-4c0-2.7-.6-4.9-1.9-6.6z")}<circle cx="9" cy="7.8" r="4.6" fill="currentColor"/>${full("M1.2 20.8c0-4.7 3.3-7.3 7.8-7.3s7.8 2.6 7.8 7.3z")}`,
  diary: `<rect x="3.6" y="2" width="16.8" height="20" rx="2.6" fill="currentColor"/>${cut("M7.6 2.8v18.4", 1.5)}${hole("M14 15.2c-2.9-2-4.1-3.3-4.1-4.9 0-1.3 1-2.2 2.1-2.2.9 0 1.6.5 2 1.2.4-.7 1.1-1.2 2-1.2 1.1 0 2.1.9 2.1 2.2 0 1.6-1.2 2.9-4.1 4.9z")}`,
  health: `${full("M12 21.3C5 16.2 1.6 12.9 1.6 8.7 1.6 5.5 4 3.2 6.9 3.2c2.1 0 4 1.1 5.1 3 1.1-1.9 3-3 5.1-3 2.9 0 5.3 2.3 5.3 5.5 0 4.2-3.4 7.5-10.4 12.6z")}${cut("M2.4 11.4h5.2l1.9-3.4 3 6.6 2-3.2h7.1", 1.9)}`,
  money: `<circle cx="12" cy="12" r="10.2" fill="currentColor"/>${cut("M15.6 8.6c-.6-1.4-1.9-2.1-3.6-2.1-2 0-3.5 1-3.5 2.7 0 3.9 7.2 1.8 7.2 5.7 0 1.7-1.6 2.7-3.7 2.7-1.9 0-3.2-.8-3.8-2.2M12 4.8v14.4", 2)}`,
  voice: `<rect x="8" y="1.6" width="8" height="13" rx="4" fill="currentColor"/>${line("M4.4 11.2a7.6 7.6 0 0 0 15.2 0M12 19v3M8 22.2h8", 2.3)}`,
  places: `${full("M12 22.6C6.6 16.7 3.8 12.9 3.8 9.4 3.8 4.8 7.5 1.4 12 1.4s8.2 3.4 8.2 8c0 3.5-2.8 7.3-8.2 13.2z")}<circle cx="12" cy="9.4" r="3.2" fill="${GAP}"/>`,
  keys: `<circle cx="7.6" cy="7.6" r="6" fill="currentColor"/><circle cx="7" cy="7" r="2.2" fill="${GAP}"/>${line("M11.6 11.6l9.2 9.2M17 17l2.9-2.9M20.4 20.4l1.8-1.8", 3.2)}`,

  pause: full("M5 3.6h5v16.8H5zM14 3.6h5v16.8h-5z"),
  play: full("M6 3.2v17.6a1 1 0 0 0 1.5.9l14-8.8a1 1 0 0 0 0-1.8l-14-8.8A1 1 0 0 0 6 3.2z"),
  sound: `${full("M2 8.6h4.4L12.4 3v18l-6-5.6H2z")}${line("M15.8 8.4c1.7 2 1.7 5.2 0 7.2M18.8 5.4c3.4 3.7 3.4 9.5 0 13.2", 2.2)}`,
  mute: `${full("M2 8.6h4.4L12.4 3v18l-6-5.6H2z")}${line("M16 9l6 6M22 9l-6 6", 2.3)}`,
  crystal: `<path fill="#7bf6e8" d="M12 1l6.8 7.2L12 23 5.2 8.2z"/><path fill="#d6fffa" d="M12 1l2.6 7.2H9.4z"/><path fill="#2bb8a8" d="M5.2 8.2h4.2L12 23zM18.8 8.2h-4.2L12 23z"/><path fill="#9ffaf0" d="M9.4 8.2h5.2L12 23z"/>`,
  up: line("M5 12.4l7-7 7 7M5 19.6l7-7 7 7", 3.2),
  close: line("M5 5l14 14M19 5L5 19", 3.4),
  hush: `${full("M4.6 3h14.8A2.6 2.6 0 0 1 22 5.6v8.8a2.6 2.6 0 0 1-2.6 2.6H12l-5.4 4.8V17h-2A2.6 2.6 0 0 1 2 14.4V5.6A2.6 2.6 0 0 1 4.6 3z")}${cut("M8.6 6.8l6.8 6.4M15.4 6.8l-6.8 6.4", 2.4)}`,
  hand: full("M7 22c-1.5-1.5-4-5.3-5.3-8.3-.5-1.2.1-2.2 1.2-2.5 1-.2 1.7.3 2.2 1.2L6.5 15V4.6c0-1 .7-1.7 1.6-1.7s1.6.7 1.6 1.7V11h.6V2.7c0-1 .7-1.7 1.6-1.7s1.6.7 1.6 1.7V11h.6V4c0-1 .7-1.7 1.6-1.7s1.6.7 1.6 1.7v7.6h.6V7.2c0-1 .7-1.6 1.5-1.6s1.5.7 1.5 1.6V15c0 3-1 5.2-2.4 7z"),
  sun: `<circle cx="12" cy="12" r="5" fill="currentColor"/>${line("M12 1.6v2.6M12 19.8v2.6M1.6 12h2.6M19.8 12h2.6M4.6 4.6l1.9 1.9M17.5 17.5l1.9 1.9M19.4 4.6l-1.9 1.9M6.5 17.5l-1.9 1.9", 2.2)}`,
  // Pink, like all pigs. The slot is where the points go in.
  pig: `<path fill="#c9627a" d="M6 16.6h3.8v5H6zM13.6 16.6h3.8v5h-3.8z"/><path fill="none" stroke="#ffa3b5" stroke-width="1.9" stroke-linecap="round" d="M3 12.4c-1.9-.3-2.2-2.7-.4-3"/><path fill="#ffa3b5" d="M2.6 13c0-4.2 4-7 9-7 1.4 0 2.6.2 3.7.6l4-2.4v4.6c.9.9 1.5 2 1.8 3.2h2v4.8h-2.6c-1.6 2.3-4.9 3.6-8.9 3.6-5.2 0-9-3-9-7.4z"/><path fill="#ffd0da" d="M4.6 11.4c1-2.6 3.8-4 7-4 1.2 0 2.2.1 3.1.4-4.5 0-7.7 1.1-10.1 3.6z"/><path fill="none" stroke="#5a1a34" stroke-width="1.7" stroke-linecap="round" d="M8.6 8.1c1.7-.5 3.4-.5 5 0"/><circle cx="17.2" cy="11.6" r="1.3" fill="#2a1030"/><path fill="#d9637b" d="M21.4 13.2h1.4v2.4h-1.4z"/>`,
  plug: `${line("M8.4 1.8v5M15.6 1.8v5", 2.8)}${full("M4.4 7.2h15.2v3.6a7.6 7.6 0 0 1-15.2 0z")}${line("M12 18v4.4", 3)}`,
  flag: `${line("M5 2.6v19", 2.8)}${full("M7 3.4h13.4l-3.6 4.8 3.6 4.8H7z")}`,
  time: `<circle cx="12" cy="13" r="9" fill="currentColor"/>${full("M9 1h6v2.6H9z")}${cut("M12 8v5.2l3.4 2", 2.3)}`,
  again: `${line("M19.6 12.6A7.7 7.7 0 1 1 17 6.8", 2.9)}${full("M21.4 2.4l-.5 7.6-7.2-2.6z")}`,
  out: `${line("M10.5 3.5H5.6A1.6 1.6 0 0 0 4 5.1v13.8a1.6 1.6 0 0 0 1.6 1.6h4.9M9.5 12h11M16.4 7.4L21 12l-4.6 4.6", 2.7)}`,
};

/** The dark edge around each part of a sticker. */
const INK = "#0a0d24";
const C = { snow: "#f4f7ff", ice: "#bfd0ff", teal: "#34d9c7", mint: "#7bf6e8", deep: "#15897e", gold: "#ffc84a", sand: "#fff0c4", amber: "#f09a2e", red: "#f0485a", rose: "#ffa3b5", wood: "#c07a42", dark: "#8a4f2a", fog: "#8fa0cf", steel: "#4b5a8c", green: "#58d48c", leaf: "#2f9f63" };
const p = (fill: string, d: string): string => `<path fill="${fill}" d="${d}"/>`;
const o = (fill: string, x: number, y: number, r: number, r2 = r): string => `<ellipse fill="${fill}" cx="${x}" cy="${y}" rx="${r}" ry="${r2}"/>`;
const r = (fill: string, x: number, y: number, w: number, h: number, round = 2): string => `<rect fill="${fill}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${round}"/>`;
/** A colored line with a dark edge. */
const s = (color: string, d: string, w = 4): string => `<path fill="none" stroke-width="${w + 4.4}" d="${d}"/><path fill="none" stroke="${color}" stroke-width="${w}" d="${d}"/>`;
/** A thin line inside of a shape: a wrinkle, a mouth. */
const t = (color: string, d: string, w = 2.4): string => `<path fill="none" stroke="${color}" stroke-width="${w}" d="${d}"/>`;
/** A shape without an edge: light and shadow. */
const f = (fill: string, d: string): string => `<path stroke="none" fill="${fill}" d="${d}"/>`;
/** The word NO, 17 wide and 12 high, with its middle at x, y. Drawn, so that it looks the same with each font. */
const no = (color: string, x: number, y: number, k = 1, w = 3.6): string => `<g transform="translate(${x} ${y}) scale(${k})" fill="none" stroke="${color}" stroke-width="${w}"><path d="M-8 5.5v-11l6.5 11v-11"/><ellipse cx="5" cy="0" rx="3.7" ry="5.5"/></g>`;
const bubble = (fill: string): string => p(fill, "M6 0h28a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6H18l-9 8v-8H6a6 6 0 0 1-6-6V6a6 6 0 0 1 6-6z");
const gem = (x: number, y: number, k = 1): string => `<g transform="translate(${x} ${y}) scale(${k})">${p(C.mint, "M0-11l7 7L0 12l-7-16z")}${f("#d6fffa", "M0-9.5l3 5.5h-6z")}${f(C.teal, "M-5.7-3h3.2L-.3 8zM5.7-3H2.5L.3 8z")}</g>`;
/** A gold coin. */
const coin = (x: number, y: number, k = 1): string => `<g transform="translate(${x} ${y}) scale(${k})">${o(C.gold, 0, 0, 12)}${t(C.sand, "M-8-1a8 8 0 0 1 5-6.5", 2)}${t("#8a5a0c", "M3.8-3.6C3.1-5 1.7-5.7 0-5.7c-2.1 0-3.7 1-3.7 2.8 0 4 7.5 1.8 7.5 5.9C3.8 4.7 2.2 5.7 0 5.7c-1.9 0-3.3-.8-3.9-2.2M0-8V8", 2.3)}</g>`;

const STICKERS: Record<StickerId, string> = {
  // ---------------------------------------------------------------- your voice
  loud: `${p(C.amber, "M19 38l4 14h8l-4-14z")}${p(C.teal, "M7 26h10v13H7a4 4 0 0 1-4-4v-5a4 4 0 0 1 4-4z")}${p(C.gold, "M16 26l25-14v41L16 39z")}${f(C.sand, "M18.5 28.2L39 16.7v6L18.5 31z")}${o(C.sand, 41, 32.5, 4.8, 20.5)}${s(C.mint, "M51 24c4 5 4 12 0 17M56 17c7.2 9 7.2 22 0 31", 4)}`,
  wide: `<circle cx="32" cy="32" r="27" fill="none" stroke="${C.mint}" stroke-width="3.5" stroke-dasharray="9 7.96"/>${o(C.teal, 32, 32, 17)}${f(C.mint, "M19 28a13.5 13.5 0 0 1 26 0 16 16 0 0 0-26 0z")}${no(C.snow, 32.5, 33, 1, 4)}${s(C.gold, "M9 17V9h8M47 9h8v8M55 47v8h-8M17 55H9v-8", 4.5)}`,
  breath: `${s(C.snow, "M5 25h28a8 8 0 1 0-8-8", 5.5)}${s(C.mint, "M10 36h38a8.5 8.5 0 1 0-8.5-8.5", 5.5)}${s(C.ice, "M5 47h25a7 7 0 1 1-7 7", 5.5)}`,
  echo: `<g transform="translate(20 6)">${bubble(C.deep)}</g><g transform="translate(12 14)">${bubble(C.teal)}</g><g transform="translate(4 22)">${bubble(C.snow)}${no("#15897e", 20.5, 13, 1.15, 3.8)}</g>`,
  streak: `${r(C.fog, 27, 3, 10, 9)}${p(C.fog, "M49 11l6 6-5 5-6-6z")}${o(C.steel, 32, 36, 23)}${o(C.snow, 32, 36, 17.5)}${f(C.gold, "M32 36V21.5A14.5 14.5 0 0 1 44.6 43.2z")}${t(INK, "M32 25v11l8 4.6", 3.6)}`,
  quorum: `${p(C.snow, "M20 6h25v26H20z")}${no(C.red, 33, 18, 1.05, 3.8)}${p(C.mint, "M6 27h52v9H6z")}${p(C.teal, "M10 36h44v19a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z")}${t(INK, "M17 31.5h30", 3.6)}${p(C.gold, "M35 37l-13 11.5h8L27 60l14-13h-8z")}`,
  // ---------------------------------------------------------------- the council
  table: `${s(C.gold, "M8 14h48M14.5 7.5L8 14l6.5 6.5M49.5 7.5L56 14l-6.5 6.5", 4.5)}${p(C.dark, "M10 42h7l-2 17H8zM47 42h7l2 17h-7z")}${p(C.snow, "M14 28h8v7h-8zM28 28h8v7h-8zM42 28h8v7h-8z")}${r(C.wood, 3, 34, 58, 10, 3)}${t("#e0a068", "M8 37.5h40", 2)}`,
  coffee: `${s(C.ice, "M20 17c-4-4 4-6 0-11M32 17c-4-4 4-6 0-11", 3.8)}${s(C.teal, "M46 30h4a7 7 0 0 1 0 15h-5", 5)}${p(C.teal, "M9 23h38v23a11 11 0 0 1-11 11H20A11 11 0 0 1 9 46z")}${f(C.mint, "M12 27h5v20a7 7 0 0 0 2 5c-4-1-7-4-7-8z")}${p(C.dark, "M9 23h38v4.5H9z")}${p(C.gold, "M32 31L21 43h7l-2.5 9.5L37 40h-7z")}`,
  memory: `${p(C.fog, "M37 16c10-6 22 1 22 13s-7 19-15 17c-6-1.5-9-8-9-15z")}${p(C.ice, "M10 28C10 15 19 8 29 8s18 7 18 19c0 9-5 15-12 16-2 .3-3 1.5-3 3.5v6c0 4-3 7-7 7s-7-2.5-7-6h6c0 .6.4 1 1 1s1-.4 1-1v-8c0-1-.4-1.7-1.2-2C16 41 10 36 10 28z")}${p(C.fog, "M10 27C3 24 2 13 9 11c5-1.5 9 1 11 4-5 3-8 7-10 12z")}${o(INK, 24, 25, 1.8, 2.4)}${o(INK, 36, 25, 1.8, 2.4)}${p(C.snow, "M20 40c-2 4-5 6-9 6 1-4 2-7 4-9z")}`,
  // ---------------------------------------------------------------- the haus
  snow: `<g transform="translate(32 32)">${[0, 60, 120].map((a) => `<g transform="rotate(${a})">${s(C.snow, "M0-27V27M-7.5-24L0-16.5 7.5-24M-7.5 24L0 16.5 7.5 24", 4.6)}</g>`).join("")}${[0, 60, 120].map((a) => `<path transform="rotate(${a})" fill="none" stroke="${C.snow}" stroke-width="4.6" d="M0-27V27"/>`).join("")}<path stroke="none" fill="${C.mint}" d="M0-6.5l5.6 3.25v6.5L0 6.5l-5.6-3.25v-6.5z"/></g>`,
  locks: `${s(C.ice, "M20 30V19a12 12 0 0 1 24 0v11", 6)}${r(C.gold, 11, 28, 42, 31, 6)}${f(C.sand, "M15 33.5a2.5 2.5 0 0 1 2.5-2.5H46v3.5H19V54h-1.5a2.5 2.5 0 0 1-2.5-2.5z")}${f(INK, "M32 38a5 5 0 0 1 2.7 9.2L36.5 53h-9l1.8-5.8A5 5 0 0 1 32 38z")}`,
  gnomes: `${p(C.teal, "M14 60c0-9 4-15 18-15s18 6 18 15z")}${p(C.snow, "M15 33c-2 13 6 25 17 26 11-1 19-13 17-26z")}${t(C.ice, "M25 45c1 4 3 7 7 10M39 45c-1 4-3 7-7 10", 2.2)}${p(C.red, "M10 35C18 27 21 17 27 7c2-4 8-5 10-1 5 10 9 21 17 29-8 4-36 4-44 0z")}${f("#ff8593", "M15.5 33C22 26 25 16 29 9c1-2 3-2 2.5 0C28 17 27 26 25 34.8c-4 0-7-.7-9.5-1.8z")}${o(C.rose, 32, 39, 5, 4.3)}`,
  cat: `${p(C.steel, "M9 6l15 10h16L55 6c2 9 3 17 3 26 0 15-11 25-26 25S6 47 6 32C6 23 7 15 9 6z")}${f(C.rose, "M13 13l8 6-7 6zM51 13l-8 6 7 6z")}${o(C.gold, 21.5, 32, 6, 6.8)}${o(C.gold, 42.5, 32, 6, 6.8)}${f(INK, "M21.5 26c1.7 0 1.7 12 0 12s-1.7-12 0-12zM42.5 26c1.7 0 1.7 12 0 12s-1.7-12 0-12z")}${f(C.rose, "M28.5 41h7L32 45z")}${t(INK, "M32 45c0 3-5 4-7 2M32 45c0 3 5 4 7 2", 2.3)}${t(C.snow, "M3 38l9 2M3 46l9-2M61 38l-9 2M61 46l-9-2", 2)}`,
  // ---------------------------------------------------------------- crystals
  garden: `${gem(52, 14, 0.85)}${gem(12, 17, 0.65)}${r(C.wood, 6, 33, 13, 26, 3)}${p(C.green, "M19 36l9-9c2-2 2.5-6 2.5-11 0-6 9-5.5 9.5 3 .2 4-1 8-2 11h13c5 0 6.5 5.5 3.5 8 3 2 2.5 6.5-.5 8 2 2.5 1 6-2 7 1 3-1 5.5-4 5.5H30c-4 0-8-1.5-11-3z")}${t(C.leaf, "M42 38h10M42 46h10M42 53h7", 2.4)}`,
  sled: `${gem(23, 25, 1.1)}${gem(38, 22, 1.25)}${s(C.wood, "M5 42h43c9 0 12-5 11-11-.8-5-7-6-8-1.5", 6)}${s(C.red, "M6 54h38c6 0 9-3 11-7", 3.6)}${s(C.dark, "M15 44v8M34 44v8", 3.2)}`,
  tips: `${s(C.mint, "M53.5 38A22.5 22.5 0 1 1 48 16", 5)}${p(C.mint, "M57 6.5L55 25 39 16.5z")}${coin(31, 33, 1.12)}`,
  interest: `${gem(27, 14, 1.25)}${p(C.red, "M13 25h29v18c0 3 1.5 4.5 4 5.5l8 3c5 2 6 12-2 12H28c-9 0-15-6-15-14z")}${f("#ff8593", "M16 33h5v15c0 5 2 8 6 10-7 0-11-4-11-10z")}${p(C.snow, "M42 47c4 1 9 2.5 12 4.5 5 3 5 12-2 12h-9c-4-5-4-11-1-16.5z")}${r(C.snow, 9, 21, 37, 11, 4)}${t(C.ice, "M17 24.5v4M24 24.5v4M31 24.5v4M38 24.5v4", 2.2)}${t(C.snow, "M22 39l5 4 5-4 5 4", 2.8)}`,
  early: `${p(C.gold, "M9 50a23 23 0 0 1 46 0z")}${s(C.gold, "M7 32l-4-3M16 19l-3-5M57 32l4-3M32 13V7M48 19l3-5", 3.2)}${p(C.teal, "M14 39c0-9 7-15 16-15 4 0 7 1 10 3 2-3 6-5 10-4 4 1 6 4 6 8l6 3-7 3c-1 10-9 17-19 17-9 0-15-4-17-8L6 47c2-1 6-4 8-8z")}${p(C.mint, "M22 38c5-3 13-1 15 5-5 5-14 4-15-5z")}${p(C.amber, "M55.5 30.5l7 3.5-7 3.2z")}${o(INK, 49.5, 30, 1.9, 2.4)}${s(C.wood, "M3 58h58", 3.6)}`,
  // ---------------------------------------------------------------- the good ones
  adblock: `${p(C.sand, "M8 16h48v32H8z")}<g fill="none" stroke="${INK}" stroke-width="4"><path d="M17 40l6-17 6 17M19 35h8M36 23.5v16h4a8 8 0 0 0 0-16z"/></g><circle cx="32" cy="32" r="26" fill="none" stroke-width="10.5"/><circle cx="32" cy="32" r="26" fill="none" stroke="${C.red}" stroke-width="6"/>${s(C.red, "M14 14l36 36", 6)}`,
  print: `${p(C.snow, "M13 5h30l9 9v32H13z")}${p(C.ice, "M43 5l9 9h-9z")}${t(C.fog, "M19 13h17M19 20h26M19 27h26", 2.6)}${s(C.gold, "M29 45c2-3 4-3 6 0M8 43l-4-7M56 43l4-7", 3.4)}<circle cx="18" cy="47" r="11" fill="#7bf6e8"/><circle cx="46" cy="47" r="11" fill="#7bf6e8"/>${t(C.snow, "M12 45a7 7 0 0 1 4-4.5M40 45a7 7 0 0 1 4-4.5", 2.6)}`,
  doctor: `${p(C.mint, "M20 8h16v22H20z")}${t(C.deep, "M24 14h8M24 19h8", 2.4)}${s(C.gold, "M46 32V20", 4)}<circle cx="46" cy="13" r="6.5" fill="${C.gold}"/><circle cx="46" cy="13" r="2" fill="${INK}" stroke="none"/>${p(C.red, "M12 30c-7-5-8-8-8-11 0-5 6-6 8-2 2-4 8-3 8 2 0 3-1 6-8 11z")}${p(C.dark, "M6 30l7-6h38l7 6z")}${p(C.wood, "M6 30h52v24a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z")}${p("#dca06a", "M26 30h12v9H26z")}${t(C.dark, "M14 49h10M14 44h6", 2.6)}`,

  // White, round and friendly, like an app that wants your card number.
  turret: `${p("#d9d2ea", "M14 58c0-7 4-11 18-11s18 4 18 11z")}${s("#f7f4ff", "M42 24l15-7", 8.5)}${o(C.red, 58.5, 16.3, 3, 4.6)}${p("#ffffff", "M11 33c0-13 9-21 21-21s21 8 21 21-9 17-21 17-21-4-21-17z")}${f("#e6e0f4", "M15 40c4 5 10 7 17 7s14-2 18-8c-1 7-8 9-18 9s-15-3-17-8z")}${f("#ffd3da", "M18 38a4 3 0 1 0 .1 0zM45 38a4 3 0 1 0 .1 0z")}${o(INK, 24, 30, 2.6, 3.8)}${o(INK, 39, 30, 2.6, 3.8)}${t(INK, "M26 38c3 4.5 8.5 4.5 11 0", 3)}${s(C.red, "M32 12V5", 2.6)}${o(C.red, 32, 4.5, 3)}`,
  jar: `${p("#1d4a5c", "M14 20h36c4 3 5 7 5 11v20a8 8 0 0 1-8 8H17a8 8 0 0 1-8-8V31c0-4 1-8 5-11z")}${p(C.mint, "M15 45h12v10H15zM30 45h12v10H30zM43 38l6 5-6 5-6-5zM21 31h11v10H21z")}${t("#9fe9ff", "M14.5 32v15", 2.8)}${r(C.gold, 11, 8, 42, 12, 4)}${t(C.sand, "M17 12.5h26", 2.6)}`,
};

/** 1 picture as text for the page. It is only for the eye: the button around it has a name. */
export const sign = (id: SignId): string => `<svg class="r-g" viewBox="0 0 24 24" aria-hidden="true">${SIGNS[id]}</svg>`;
export const sticker = (id: StickerId): string =>
  `<svg class="r-g" viewBox="-1 -1 66 66" aria-hidden="true"><g stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${STICKERS[id]}</g></svg>`;
/** The roof over your 10 things. Snow lies on it. It gets as wide as the box. */
export const ROOF = `<svg class="r-roof" viewBox="0 0 200 30" preserveAspectRatio="none" aria-hidden="true"><path fill="#6a5a86" d="M144 1h17v16h-17z"/><path fill="#f4f7ff" d="M142 0h21v4.5h-21z"/><path fill="#2b2150" d="M0 30L22 6h156l22 24z"/><path fill="#4b3d7c" d="M4 27L23 7h154l19 20z"/><path fill="#eef2ff" d="M12 18.5L23 5q2-1.5 4-1.5h146q2 0 4 1.5l11 13.5c-2 2.5-5 2.5-7 0-1.5 5-8 5.5-10 .5-3 1.5-6 1-8-1-2 7-10 7-12 .5-4 1.5-8 1-10-1-2 3.5-8 3.5-10 .5-2 7.5-11 7.5-13 .2-4 1.5-9 .5-11-1.2-2 4-9 4-11 .5-3 1.5-7 1-9-.5-2 6.5-10 6.5-12 .2-4 1.5-9 1-11-.7-2 4.5-9 4.5-11 .2-3 1.5-6 1-8-.5-2 5-9 5-11 .5-3 1.5-7 1-9-.2-2 3-6 3-8-.5z"/></svg>`;
/** How wide and how tall the tongues of a fire are. All together 100 wide. */
const TONGUES = [[8, 0.6], [6, 1], [7, 0.55], [5, 0.8], [8, 0.95], [6, 0.5], [9, 0.75], [6, 1], [7, 0.6], [5, 0.85], [8, 0.5], [7, 0.9], [6, 0.65], [12, 1]] as const;
/** 1 row of them, 2 times: so it can run for ever. Each one leans a little, like in the wind. */
function tongues(tall: number): string {
  let x = 0;
  let d = "M0 24";
  for (const [wide, k] of [...TONGUES, ...TONGUES]) {
    const top = 24 - tall * k;
    const at = (part: number): string => (x + wide * part).toFixed(1);
    d += `C${at(-0.1)} ${24 - tall * k * 0.55} ${at(0.62)} ${24 - tall * k * 0.6} ${at(0.42)} ${top.toFixed(1)}C${at(0.8)} ${24 - tall * k * 0.8} ${at(1.12)} ${24 - tall * k * 0.45} ${at(1)} 24`;
    x += wide;
  }
  return `${d}Z`;
}
/** Fire along the upper edge of a box: something is hot here. */
export const FIRE = `<i class="r-fire"><svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true"><path fill="#ff4a24" d="${tongues(23)}"/><path fill="#ffb52e" d="${tongues(14)}"/></svg></i>`;
