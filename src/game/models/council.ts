// The 7 seats of the council. 7 equal cloaks with empty hoods, each on a stone. Only the object in the light is different.
import { Group, MeshStandardMaterial, Vector3 } from "three";
import { lerp, mix, noise, own, PALETTE, rng, Shape, type Paint } from "../kit";
import type { SeatId } from "../numbers";

export interface SeatModel {
  root: Group;
  /** awake: 0 = it stands still like a stone, 1 = it breathes. act: 1 = it speaks right now. */
  update(t: number, dt: number, pose: { awake: number; act: number }): void;
}

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** 1 cloak for all: nobody at this table is more than the others. */
export const CLOAK = 0x3a4160;
const LINING = 0x23263f;

/** A cloth that hangs in folds. Pairs of radius and height, from the bottom to the top. */
function robe(s: Shape, profile: [number, number][], folds: number, deep: number, paint: Paint): void {
  const n = folds * 4;
  const P = (j: number, i: number): Vector3 => {
    const [r, y] = profile[j]!;
    const a = (i / n) * Math.PI * 2;
    const k = 1 + Math.cos(a * folds) * deep * (1 - j / profile.length);
    return V(Math.cos(a) * r * k, y, Math.sin(a) * r * k);
  };
  for (let j = 0; j < profile.length - 1; j++)
    for (let i = 0; i < n; i++) s.face([P(j, i), P(j, i + 1), P(j + 1, i + 1), P(j + 1, i)], V(0, profile[j]![1], 0), paint);
}

function ring(r: number, a0: number, a1: number, n: number): Vector3[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = lerp(a0, a1, i / n);
    return V(Math.cos(a) * r, Math.sin(a) * r, 0);
  });
}

/** The object of each seat, in its own light. The origin is where the hands are. */
function object(seat: SeatId): { fixed: Shape; moving: Shape; pivot: Vector3 } {
  const f = new Shape();
  const m = new Shape();
  f.aoFloor = m.aoFloor = 1;
  const teal: Paint = (p, n) => mix(PALETTE.teal, 0xffffff, Math.max(0, n.y) * 0.4 + noise(p.x * 9, p.y * 9) * 0.1);
  const pivot = V(0, 0, 0);
  const G = 1.25;
  switch (seat) {
    case "yoda":
      // A cane, longer than he is tall.
      f.tube([V(0.6, -1.0, 0.1), V(0.59, 0.25, 0.1), V(0.62, 0.62, 0.1), V(0.7, 0.8, 0.1), V(0.86, 0.8, 0.1), V(0.92, 0.66, 0.1)], 0.055, 0x6b4a3a, 6);
      m.glow(G).at(0.76, 1.04, 0.1).blob(0.15, 0.15, 0.15, teal, 0, 1, 6, 8).end();
      break;
    case "windu":
      // A lock that is shut.
      m.glow(G).at(0, -0.2, 0.14).box(0.62, 0.5, 0.2, teal, { c: 0.07 }).end();
      m.glow(1.1).at(0, 0.26, 0.24).tube(ring(0.2, 0, Math.PI, 9), 0.055, 0xeafffb, 6).end().glow(0);
      m.at(0, -0.02, 0.35).blob(0.07, 0.07, 0.02, 0x0b2a33, 0, 1, 5, 8).end();
      m.at(0, -0.14, 0.35).box(0.05, 0.14, 0.02, 0x0b2a33, { c: 0 }).end();
      break;
    case "quigon": {
      // A wrench, because something always needs one.
      m.glow(G).at(0, -0.4, 0.2, 0, 0, -0.5);
      m.box(0.15, 0.85, 0.1, teal, { c: 0.03 });
      m.at(0, 0.82, 0.05).prism([[-0.1, 0], [0.1, 0], [0.27, 0.12], [0.27, 0.4], [0.12, 0.44], [0.12, 0.2], [-0.12, 0.2], [-0.12, 0.44], [-0.27, 0.4], [-0.27, 0.12]], 0.13, teal).end();
      m.at(0, -0.06, 0.05).tube(ring(0.13, 0, Math.PI * 2, 10), 0.055, teal, 5).end();
      m.end().glow(0);
      break;
    }
    case "mundi":
      // Scales that always find their level.
      f.at(0, -0.75, 0.16).cyl(0.045, 0.035, 1.35, 7, 0x7d5c26).end();
      m.glow(G).at(0, 0, 0).box(1.15, 0.07, 0.07, teal, { c: 0.02 }).end();
      for (const g of [-1, 1]) {
        m.tube([V(g * 0.54, 0.02, 0), V(g * 0.68, -0.42, 0)], 0.014, teal, 3).tube([V(g * 0.54, 0.02, 0), V(g * 0.4, -0.42, 0)], 0.014, teal, 3);
        m.at(g * 0.54, -0.5, 0).lathe([[0.04, 0], [0.16, 0.03], [0.21, 0.1]], 12, teal).lathe([[0.21, 0.1], [0.02, 0.05]], 12, teal).end();
      }
      m.glow(0);
      pivot.set(0, 0.62, 0.16);
      break;
    case "cilghal": {
      // A heartbeat.
      const beat: [number, number][] = [[-0.62, 0], [-0.3, 0], [-0.22, 0.12], [-0.14, 0], [-0.08, -0.1], [0, 0.46], [0.09, -0.24], [0.16, 0], [0.28, 0.1], [0.36, 0], [0.62, 0]];
      m.glow(G + 0.4).tube(beat.map(([x, y]) => V(x, y + 0.12, 0.2)), 0.038, teal, 5).glow(0);
      break;
    }
    case "jocasta":
      // An open book.
      for (const g of [-1, 1]) {
        m.at(g * 0.24, -0.05, 0.16, 0, 0.72, g * 0.2);
        m.at(0, -0.05, 0).box(0.52, 0.05, 0.66, 0x3b5fae, { c: 0.015 }).end();
        m.glow(G * 0.72).box(0.46, 0.05, 0.6, (p, n) => mix(0xffffff, PALETTE.teal, 0.25 + (1 - n.y) * 0.4), { c: 0.015 }).glow(0);
        for (let i = 0; i < 4; i++) m.at(0, 0.055, -0.2 + i * 0.13).box(0.34, 0.008, 0.035, 0x1f6f6c, { c: 0 }).end();
        m.end();
      }
      break;
    case "mothma":
      // An antenna that reaches everybody at the table.
      f.at(0.1, -0.8, 0.14).cyl(0.045, 0.02, 1.75, 7, 0xb9c0d4).end();
      m.glow(G + 0.3).at(0.1, 1.0, 0.14).blob(0.09, 0.09, 0.09, teal, 0, 1, 6, 8).end();
      for (const [r, w] of [[0.24, 0.032], [0.42, 0.028], [0.6, 0.024]] as const)
        for (const c of [0, Math.PI]) m.at(0.1, 1.0, 0.14).tube(ring(r, c - 0.55, c + 0.55, 8), w, teal, 4).end();
      m.glow(0);
      break;
  }
  return { fixed: f, moving: m, pivot };
}

export function councilSeat(seat: SeatId): SeatModel {
  const root = new Group();
  const r = rng(7);

  // The stone: 2 steps of fieldstone with a line of light.
  const stone = new Shape();
  const rock: Paint = (p, n) => mix(mix(0x59607e, 0x8088a6, noise(p.x * 2.4, p.z * 2.4 + p.y * 3)), PALETTE.snow, n.y > 0.75 ? 0.55 * noise(p.x * 3 + 5, p.z * 3) + 0.2 : 0);
  stone.cyl(1.16, 1.06, 0.34, 9, rock);
  stone.at(0, 0.34, 0, 0.35).cyl(0.92, 0.84, 0.36, 9, rock).end();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r();
    stone.at(Math.cos(a) * 1.14, 0, Math.sin(a) * 1.14).blob(0.3 + r() * 0.14, 0.13, 0.26, PALETTE.snow, 0.25, i, 4, 7).end();
  }
  stone.glow(1.5).at(0, 0.335, 0).lathe([[0.965, 0], [0.955, 0.045]], 27, PALETTE.teal).end().glow(0);
  const base = stone.build();
  root.add(base);

  const figure = new Group();
  figure.position.y = 0.68;
  root.add(figure);
  const s = new Shape();
  s.aoFloor = 0.55;
  s.ao = 1.1;
  const cloth: Paint = (p) => mix(CLOAK, LINING, noise(p.x * 3.1 + 7, p.y * 2.2 + p.z) * 0.45);
  robe(s, [[0.8, 0], [0.7, 0.22], [0.56, 0.8], [0.5, 1.2], [0.52, 1.44], [0.3, 1.66], [0.14, 1.76]], 7, 0.11, cloth);
  // Shoulders, sleeves that meet in front, and a cord.
  s.at(0, 1.42, 0).blob(0.6, 0.3, 0.42, cloth, 0.05, 3, 6, 12).end();
  for (const g of [-1, 1]) {
    s.tube([V(g * 0.5, 1.42, 0.05), V(g * 0.56, 1.12, 0.26), V(g * 0.2, 1.0, 0.58)], 0.17, cloth, 7);
    s.at(g * 0.17, 1.0, 0.6).blob(0.17, 0.2, 0.15, LINING, 0.05, 2, 5, 8).end();
  }
  s.at(0, 0.92, 0).lathe([[0.555, 0], [0.575, 0.05], [0.55, 0.1]], 16, LINING).end();
  // The hood, and nothing in it.
  s.at(0, 1.98, -0.02);
  s.blob(0.42, 0.46, 0.43, cloth, 0.05, 5, 9, 14);
  s.at(0, 0.14, -0.36, 0, -1.15).cyl(0.25, 0.02, 0.44, 9, cloth).end();
  s.at(0, -0.03, 0.29).blob(0.29, 0.35, 0.155, 0x05070f, 0, 1, 8, 12).end();
  const rim: Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    rim.push(V(Math.cos(a) * 0.3, -0.03 + Math.sin(a) * 0.365, 0.33 - Math.abs(Math.sin(a)) * 0.05));
  }
  s.tube(rim, 0.055, mix(CLOAK, 0xffffff, 0.18).getHex(), 6);
  s.at(0, 0.4, -0.05).blob(0.3, 0.09, 0.28, PALETTE.snow, 0.15, 8, 4, 9).end();
  s.end();
  // Its own material: the raid turns only the cloth to stone when somebody has hushed a seat.
  const material = own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }));
  figure.add(s.build(material));

  const o = object(seat);
  const held = new Group();
  held.position.set(0, 1.05, 0.62);
  const moving = o.moving.build(material);
  moving.position.copy(o.pivot);
  held.add(o.fixed.build(material), moving);
  figure.add(held);

  let work = 0;
  const phase = seat.length * 1.7 + seat.charCodeAt(0);
  return {
    root,
    update(t, dt, { awake, act }) {
      work += (act - work) * Math.min(1, dt * 9);
      const breath = Math.sin(t * 1.4 + phase) * awake;
      figure.position.y = 0.68 + breath * 0.02 + work * 0.12;
      figure.rotation.x = work * 0.1;
      held.position.y = 1.05 + breath * 0.045 + work * 0.55;
      held.position.z = 0.62 + work * 0.2;
      moving.scale.setScalar(1 + work * 0.35);
      if (seat === "mundi") moving.rotation.z = Math.sin(t * 1.1 + phase) * 0.17 * (1 - work);
      if (seat === "quigon") moving.rotation.z = work * Math.sin(t * 12) * 0.5;
      if (seat === "cilghal") moving.scale.y *= 1 + Math.pow(Math.max(0, Math.sin(t * 4.2)), 8) * 0.5 * awake;
      if (seat === "mothma") moving.scale.setScalar((1 + work * 0.3) * (1 + Math.sin(t * 3) * 0.05 * awake));
      if (seat === "jocasta") moving.rotation.x = breath * 0.05;
    },
  };
}
