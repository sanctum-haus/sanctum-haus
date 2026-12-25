// The 10 things of your haus, about 0.7 m high, and a gnome. A thing is small and somebody runs away with it, so each one has
// 1 clear outline and a line of light around it: teal and gold in turn, because it belongs to you.
import { Vector3 } from "three";
import { mix, noise, type Paint, PALETTE, type Shape } from "../../kit";
import type { ThingId } from "../types";
import type { Line } from "./puppet";

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const TEAL = PALETTE.teal;
const GOLD = 0xffc24d;
const CREAM = 0xfff6e2;
const INK = 0x14283a;
const TAU = Math.PI * 2;
const QUARTER = Math.PI / 2;

/** A disc that looks along +z. */
const disc = (s: Shape, x: number, y: number, z: number, r: number, d: number, color: Paint, n = 14) => s.at(x, y, z, 0, QUARTER).cyl(r, r * 0.97, d, n, color).end();
function heart(s: Shape, x: number, y: number, z: number, r: number, d: number, color: number): void {
  const pts: [number, number][] = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    pts.push([(16 * Math.sin(a) ** 3 * r) / 16, ((13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * r) / 16]);
  }
  s.at(x, y, z).prism(pts, d, color).end();
}

export const THING: Record<ThingId, (s: Shape) => void> = {
  // 2 pictures, 1 behind the other: a mountain with a sun.
  photos(s) {
    s.at(-0.09, 0.04, -0.07, 0, 0, 0.2).box(0.6, 0.66, 0.05, CREAM, { c: 0.02 }).end();
    s.at(0.05, 0, 0.02, 0, 0, -0.08).box(0.64, 0.72, 0.06, 0xffffff, { c: 0.02 });
    s.at(0, 0.16, 0.035).box(0.52, 0.48, 0.02, 0x4fb8e8, { c: 0 }).end();
    s.at(0, 0.16, 0.05).prism([[-0.26, 0], [0.26, 0], [0.26, 0.1], [0.12, 0.27], [0.01, 0.13], [-0.1, 0.33], [-0.26, 0.09]], 0.02, 0x1f8f7f).end();
    s.glow(1.3);
    disc(s, 0.15, 0.51, 0.045, 0.07, 0.02, GOLD, 10);
    s.glow(0).end();
  },
  // A letter with a heart on it.
  mail(s) {
    s.at(0, 0.06, 0).box(0.92, 0.6, 0.12, CREAM, { c: 0.04 }).end();
    s.at(0, 0.64, 0.066).prism([[-0.44, 0], [0.44, 0], [0, -0.36]], 0.025, 0xe9d3a4).end();
    for (const g of [-1, 1]) s.at(g * 0.23, 0.26, 0.062, 0, 0, g * -0.66).box(0.56, 0.022, 0.012, 0xcfae72, { c: 0 }).end();
    s.glow(1.1);
    heart(s, 0, 0.32, 0.09, 0.13, 0.05, 0xff7a5c);
    s.glow(0);
  },
  // A page with 2 rings and 1 day that counts.
  calendar(s) {
    s.box(0.74, 0.74, 0.12, CREAM, { c: 0.03 });
    s.at(0, 0.55, 0.005).box(0.76, 0.21, 0.13, TEAL, { c: 0.03 }).end();
    for (const g of [-1, 1]) s.at(g * 0.2, 0.68, 0.0).box(0.08, 0.18, 0.18, 0xf4f8ff, { c: 0.03 }).end();
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) {
        const day = i === 2 && j === 1;
        if (day) s.glow(1.2);
        s.at(-0.24 + i * 0.16, 0.39 - j * 0.15, 0.062).box(day ? 0.13 : 0.1, day ? 0.13 : 0.09, 0.02, day ? GOLD : 0x8fa6b8, { c: 0 }).end();
        s.glow(0);
      }
  },
  // 2 people who you know.
  contacts(s) {
    for (const [x, z, k, color] of [[-0.17, -0.09, 0.92, 0x2a9d90], [0.13, 0.05, 1, GOLD]] as const) {
      s.at(x, 0, z, 0, 0, 0, k);
      s.lathe([[0.001, 0], [0.31, 0], [0.32, 0.14], [0.25, 0.31], [0.001, 0.4]], 12, color, true);
      s.at(0, 0.53, 0).blob(0.18, 0.2, 0.18, 0xf0bf9c, 0, 1, 7, 10).end();
      s.at(0, 0.6, -0.03).blob(0.195, 0.16, 0.19, x < 0 ? 0x4a2f22 : 0x7a4a28, 0.05, 3, 5, 9).end();
      s.end();
    }
  },
  // A thick book with a lock and a ribbon.
  diary(s) {
    s.at(0, 0, 0, 0.35);
    s.box(0.6, 0.76, 0.26, 0x1f7d80, { c: 0.05 });
    s.at(0.035, 0.03, 0).box(0.58, 0.7, 0.2, CREAM, { c: 0.01 }).end();
    s.at(0.22, 0.27, 0.01).box(0.2, 0.17, 0.31, GOLD, { c: 0.03 }).end();
    s.at(0.22, 0.32, 0.165).box(0.045, 0.08, 0.02, INK, { c: 0 }).end();
    heart(s, -0.08, 0.42, 0.135, 0.15, 0.04, 0xffd98a);
    s.at(-0.13, 0.7, 0.02, 0, 0, 0.1).box(0.09, 0.2, 0.03, 0xff7a5c, { c: 0 }).end();
    s.end();
  },
  // A folder with a heart that beats.
  health(s) {
    s.box(0.7, 0.72, 0.09, 0x2a9d90, { c: 0.04 });
    s.at(0, 0.05, 0.035).box(0.58, 0.58, 0.05, CREAM, { c: 0.01 }).end();
    s.at(0, 0.62, 0.05).box(0.3, 0.16, 0.1, GOLD, { c: 0.03 }).end();
    s.glow(1.15);
    heart(s, 0, 0.36, 0.09, 0.23, 0.07, 0xff6a5c);
    s.glow(0);
    s.tube([V(-0.24, 0.35, 0.14), V(-0.09, 0.35, 0.14), V(-0.03, 0.46, 0.14), V(0.05, 0.25, 0.14), V(0.1, 0.35, 0.14), V(0.24, 0.35, 0.14)], 0.022, 0x14505a, 4);
  },
  // A pig that is full.
  money(s) {
    const pig: Paint = (p, n) => mix(0xffc24d, 0xffe6a8, Math.max(0, n.y) * 0.7);
    s.at(0, 0.36, 0).blob(0.42, 0.29, 0.29, pig, 0, 1, 8, 13).end();
    s.at(0.4, 0.35, 0, 0, 0, -QUARTER).cyl(0.14, 0.13, 0.1, 10, 0xf09a4a).end();
    for (const g of [-1, 1]) {
      s.at(0.505, 0.36, g * 0.05).box(0.02, 0.06, 0.035, INK, { c: 0 }).end();
      s.at(0.28, 0.47, g * 0.215).blob(0.035, 0.045, 0.03, INK, 0, 1, 4, 6).end();
      s.at(0.16, 0.56, g * 0.15, 0, g * 0.35).cyl(0.09, 0.001, 0.17, 5, 0xf09a4a).end();
      for (const x of [-0.2, 0.2]) s.at(x, 0, g * 0.14).cyl(0.075, 0.085, 0.18, 7, 0xe0913a).end();
    }
    s.tube([V(-0.4, 0.4, 0), V(-0.5, 0.45, 0.02), V(-0.48, 0.54, 0), V(-0.42, 0.5, -0.02)], 0.028, 0xf09a4a, 4);
    // 1 more coin goes in.
    s.glow(0.9).at(-0.04, 0.74, 0, 0, QUARTER).at(0, -0.03, 0).cyl(0.13, 0.13, 0.06, 12, 0xffe08a).end().end().glow(0);
  },
  // Your voice: a microphone.
  voice(s) {
    s.cyl(0.24, 0.22, 0.07, 12, INK);
    s.at(0, 0.05, 0).cyl(0.045, 0.045, 0.3, 7, 0xd5dcf0).end();
    s.at(0, 0.28, 0).lathe([[0.001, 0], [0.12, 0.01], [0.17, 0.12], [0.18, 0.16]], 12, TEAL, true).end();
    s.at(0, 0.43, 0).lathe([[0.2, 0], [0.2, 0.05]], 12, GOLD).end();
    s.at(0, 0.62, 0).blob(0.22, 0.23, 0.22, (p) => mix(0xdfe8f5, 0x7f93a8, noise(p.x * 22, p.y * 22) > 0.5 ? 0.7 : 0), 0, 1, 8, 12).end();
    s.glow(1.3);
    for (const g of [-1, 1]) for (const r of [0.33, 0.44]) {
      const arc: Vector3[] = [];
      for (let i = 0; i <= 5; i++) arc.push(V(g * Math.cos((i / 5 - 0.5) * 1.1) * r, 0.62 + Math.sin((i / 5 - 0.5) * 1.1) * r, 0));
      s.tube(arc, 0.026, TEAL, 4);
    }
    s.glow(0);
  },
  // Where you were: a pin on a small piece of a map.
  places(s) {
    s.box(0.62, 0.07, 0.5, 0x2a9d90, { c: 0.02 });
    s.at(0.06, 0.07, 0, 0.5).box(0.1, 0.012, 0.5, CREAM, { c: 0 }).end();
    s.at(-0.13, 0.07, 0.1).box(0.2, 0.012, 0.14, 0x4fb8e8, { c: 0 }).end();
    s.at(0, 0.08, 0).lathe([[0.001, 0], [0.12, 0.2], [0.23, 0.38], [0.25, 0.5], [0.2, 0.63], [0.1, 0.7], [0.001, 0.72]], 14, GOLD, true).end();
    disc(s, 0, 0.56, 0.2, 0.12, 0.06, 0xffffff, 12);
    disc(s, 0, 0.56, 0.24, 0.06, 0.05, INK, 10);
    disc(s, 0, 0.56, -0.26, 0.12, 0.06, 0xffffff, 12);
  },
  // The key of your haus, and a small one for the shed.
  keys(s) {
    const ring: Vector3[] = [];
    for (let i = 0; i <= 14; i++) ring.push(V(Math.cos((i / 14) * TAU) * 0.15, 0.66 + Math.sin((i / 14) * TAU) * 0.15, 0));
    s.tube(ring, 0.035, 0xd5dcf0, 5);
    const key = (x: number, z: number, a: number, k: number, color: number) => {
      s.at(x, 0.55, z, 0, 0, a, k);
      const bow: Vector3[] = [];
      for (let i = 0; i <= 12; i++) bow.push(V(Math.cos((i / 12) * TAU) * 0.125, -0.1 + Math.sin((i / 12) * TAU) * 0.125, 0));
      s.tube(bow, 0.06, color, 6);
      s.at(0, -0.62, 0).box(0.095, 0.42, 0.09, color, { c: 0.02 }).end();
      s.at(0.1, -0.62, 0).box(0.14, 0.09, 0.08, color, { c: 0.015 }).end();
      s.at(0.1, -0.46, 0).box(0.12, 0.08, 0.08, color, { c: 0.015 }).end();
      s.end();
    };
    key(-0.05, 0.03, -0.38, 1, GOLD);
    key(0.07, -0.05, 0.42, 0.85, TEAL);
  },
};
export const LINES: Record<ThingId, Line> = Object.fromEntries(
  (Object.keys(THING) as ThingId[]).map((id, i) => [id, { color: i % 2 ? GOLD : TEAL, width: 0.035, glow: 1.25 }]),
) as Record<ThingId, Line>;

/** He stands in the snow and does nothing. Thieves fall over him anyway. */
export function gnome(s: Shape): void {
  s.ao = 0.5;
  s.aoFloor = 0.7;
  for (const g of [-1, 1]) s.at(g * 0.14, 0, 0.06).box(0.22, 0.18, 0.34, 0x4a2415, { c: 0.06 }).end();
  s.at(0, 0.12, 0).lathe([[0.001, 0], [0.34, 0], [0.37, 0.14], [0.27, 0.42], [0.001, 0.52]], 13, 0xf0a83c, true).end();
  s.at(0, 0.29, 0).lathe([[0.36, 0], [0.34, 0.09]], 13, INK).end();
  s.at(0, 0.27, 0.32).box(0.13, 0.12, 0.06, 0xffe08a, { c: 0.02 }).end();
  for (const g of [-1, 1]) {
    s.tube([V(g * 0.26, 0.54, 0), V(g * 0.4, 0.4, 0.1), V(g * 0.34, 0.32, 0.24)], 0.08, 0xf0a83c, 6);
    s.at(g * 0.34, 0.31, 0.27).blob(0.08, 0.08, 0.08, CREAM, 0, 1, 4, 7).end();
  }
  // A beard that is bigger than the man.
  s.at(0, 0.6, 0.13).blob(0.26, 0.31, 0.2, (p) => mix(0xffffff, 0xc9d6ea, noise(p.x * 9, p.y * 5) * 0.6), 0.1, 3, 7, 11).end();
  s.at(0, 0.78, 0.05).blob(0.23, 0.19, 0.22, 0xf0bf9c, 0, 1, 6, 10).end();
  s.at(0, 0.77, 0.28).blob(0.085, 0.075, 0.08, 0xf09a7a, 0, 1, 5, 7).end();
  for (const g of [-1, 1]) s.at(g * 0.1, 0.84, 0.235).blob(0.025, 0.035, 0.02, INK, 0, 1, 4, 5).end();
  // The hat, with a bend at the top.
  s.at(0, 0.86, 0.02).lathe([[0.33, 0], [0.31, 0.07], [0.21, 0.27], [0.1, 0.48]], 12, 0x2fb3a6, true).end();
  s.at(0, 1.33, 0.02, 0, 0, -0.5).cyl(0.11, 0.02, 0.26, 9, 0x2fb3a6, true).end();
  s.at(0, 0.84, 0.02).lathe([[0.35, 0], [0.35, 0.07]], 12, CREAM).end();
  // And his spade.
  s.at(0.42, 0.03, 0.3).cyl(0.025, 0.025, 0.72, 5, 0x8a5a3a).at(0, -0.02, 0).box(0.2, 0.2, 0.04, 0xd5dcf0, { c: 0.02 }).end().at(0, 0.7, 0).box(0.17, 0.05, 0.05, 0x8a5a3a, { c: 0.01 }).end().end();
}
