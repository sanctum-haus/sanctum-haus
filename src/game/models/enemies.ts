// 2 of those who come for your haus: the harvester, and the monster of the small print. White and red, glossy, and always
// smiling. All the others, and the signs of these 2, are in raid/models/foes.ts.
import { Group, Vector3 } from "three";
import { CANDY, crystal, lerp, metal, mix, noise, PALETTE, rng, Shape, type Model, type Paint } from "../kit";

/** Turns a side view (x, y) so that x points to +z, where everybody looks. */
const FORWARD = -Math.PI / 2;

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** The side view of a track: a bar with 2 round ends that lies on y = 0. */
function stadium(length: number, h: number, n = 7): [number, number][] {
  const r = h / 2;
  const x = length / 2 - r;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) pts.push([x + Math.sin((i / n) * Math.PI) * r, r - Math.cos((i / n) * Math.PI) * r]);
  for (let i = 0; i <= n; i++) pts.push([-x - Math.sin((i / n) * Math.PI) * r, r + Math.cos((i / n) * Math.PI) * r]);
  return pts;
}

function face(s: Shape, z: number, y: number, w: number, look: [number, number]): void {
  // 2 round windows as eyes, and a smile. It never stops smiling.
  for (const g of [-1, 1]) {
    s.at(g * w * 0.27, y, z, 0, Math.PI / 2).cyl(w * 0.215, w * 0.205, 0.05, 18, 0x2a2d49).end();
    s.glow(1.25).at(g * w * 0.27, y, z + 0.035, 0, Math.PI / 2).cyl(w * 0.18, w * 0.18, 0.03, 18, 0xeaf6ff).end().glow(0);
    s.at(g * w * 0.27 + look[0] * w, y + look[1] * w, z + 0.06, 0, Math.PI / 2).cyl(w * 0.085, w * 0.085, 0.03, 14, 0x14162c).end();
    s.glow(2).at(g * w * 0.27 + look[0] * w + w * 0.03, y + look[1] * w + w * 0.035, z + 0.1).blob(w * 0.024, w * 0.024, 0.01, 0xffffff, 0, 1, 4, 6).end().glow(0);
  }
  const arc: Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = lerp(-0.95, 0.95, i / 10);
    arc.push(V(Math.sin(a) * w * 0.34, y - w * 0.13 - Math.cos(a) * w * 0.2, z + 0.03));
  }
  s.tube(arc, w * 0.028, CANDY.red, 6);
}

// ---------------------------------------------------------------- the harvester

/** act = how fast the drum turns, load = how much is in its hopper. */
export function harvester(): Model {
  const root = new Group();
  const s = new Shape();
  s.ao = 0.7;
  for (const g of [-1, 1]) {
    s.at(g * 1.12, 0, -0.15, FORWARD);
    s.prism(stadium(4.3, 0.92), 0.56, CANDY.dark);
    const path = stadium(4.36, 0.98, 6);
    for (let i = 0; i < path.length; i++) {
      const [x, y] = path[i]!;
      const [x2, y2] = path[(i + 1) % path.length]!;
      const l = Math.hypot(x2 - x, y2 - y);
      const parts = Math.max(1, Math.round(l / 0.24));
      for (let k = 0; k < parts; k++) {
        const t = (k + 0.5) / parts;
        s.at(lerp(x, x2, t), lerp(y, y2, t) - 0.03, 0, 0, 0, Math.atan2(y2 - y, x2 - x)).box(0.13, 0.05, 0.6, 0x3a3e60, { c: 0 }).end();
      }
    }
    s.end();
    for (const z of [-1.75, -0.95, -0.15, 0.65, 1.45]) {
      s.at(g * 1.4, 0.46, z, 0, 0, -g * Math.PI / 2).cyl(0.33, 0.3, 0.07, 14, 0x8d96b8).at(0, 0.07, 0).cyl(0.12, 0.1, 0.05, 10, CANDY.red).end().end();
    }
  }
  s.at(0, 0.5, -0.1).box(1.72, 0.55, 3.9, 0x4a4f72, { c: 0.08 }).end();
  // Cab: a friendly face.
  s.at(0, 0.86, 1.18).box(2.3, 1.62, 1.35, CANDY.white, { c: 0.3 }).end();
  s.at(0, 0.98, 1.18).box(2.36, 0.24, 1.41, CANDY.red, { c: 0.1 }).end();
  face(s, 1.86, 1.82, 2.1, [0.02, -0.055]);
  s.at(0, 2.47, 1.1).blob(0.95, 0.12, 0.55, PALETTE.snow, 0.12, 3).end();
  // Hopper with sloped walls, open at the top.
  s.at(0, 0.98, -1);
  const wall = CANDY.white;
  for (const g of [-1, 1]) {
    s.at(g * 1.12, 0, 0, 0, 0, -g * 0.16).box(0.14, 1.36, 2.72, wall, { c: 0.05, top: CANDY.red }).end();
    s.at(0, 0, g * 1.24, 0, g * 0.1).box(2.36, 1.33, 0.14, wall, { c: 0.05, top: CANDY.red }).end();
  }
  s.box(2.1, 0.12, 2.5, 0x343856, { c: 0 });
  s.end();
  // A dish on the roof tells the company everything, right away.
  s.at(-0.62, 2.45, 0.78).cyl(0.04, 0.04, 0.5, 6, 0x8d96b8).at(0, 0.62, 0, 0.6, -0.9);
  s.lathe([[0.03, -0.1], [0.24, -0.05], [0.4, 0.1]], 14, 0xdfe6f7).lathe([[0.4, 0.1], [0.24, -0.02], [0.02, -0.05]], 14, 0xb9c4dc);
  s.end().end();
  // Arms of the drum.
  for (const g of [-1, 1]) s.at(g * 1.36, 0.36, 2.05, 0, 0.06).box(0.16, 0.3, 1.25, CANDY.red, { c: 0.05 }).end();
  const body = s.build(metal());
  root.add(body);

  const drum = new Shape();
  drum.aoFloor = 1;
  drum.at(-1.24, 0, 0, 0, 0, -Math.PI / 2).cyl(0.3, 0.3, 2.48, 12, CANDY.white).end();
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < 13; i++) {
      const a = (k / 4) * Math.PI * 2 + i * 0.28;
      drum.at(lerp(-1.14, 1.14, i / 12), Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0, a).box(0.15, 0.26, 0.09, CANDY.red, { c: 0.02 }).end();
    }
  const roller = drum.build(metal());
  roller.position.set(0, 0.52, 2.62);
  root.add(roller);

  // Your crystals, in a hopper that is not yours.
  const c = new Shape();
  const r = rng(8);
  for (let i = 0; i < 30; i++) {
    const x = (r() - 0.5) * 1.75;
    const z = (r() - 0.5) * 2;
    c.at(x, -0.15 + (1 - (x * x) / 1.2 - (z * z) / 1.6) * 0.3, z, r() * 6, (r() - 0.5) * 1.1, (r() - 0.5) * 1.1);
    crystal(c, 0.55 + r() * 0.4, 0.13 + r() * 0.07, PALETTE.teal, 1.35);
    c.end();
  }
  const gems = c.build();
  gems.position.set(0, 0.8, -1);
  root.add(gems);
  // The board on the back is wider than the machine: you must be able to read it when it leaves.
  const back = new Shape();
  back.aoFloor = 1;
  back.box(3.34, 1.16, 0.08, CANDY.white, { c: 0.03 });
  const board = back.build(metal());
  board.position.set(0, 1.3, -2.5);
  root.add(board);

  return {
    root,
    update(t, dt, { speed = 0, load = 0, act = 0 }) {
      gems.visible = load > 0.02;
      gems.position.y = lerp(0.55, 1.75, load);
      gems.scale.setScalar(lerp(0.75, 1.08, load));
      roller.rotation.x += dt * (1.5 * speed + 9 * act);
      const v = Math.min(1, speed + act);
      body.position.y = Math.sin(t * 21) * 0.018 * v;
      body.rotation.z = Math.sin(t * 9) * 0.012 * v;
    },
  };
}

// ---------------------------------------------------------------- the monster of the small print

const PAPER: Paint = (p, n) => mix(0xfaf6ea, 0xc9c4d8, noise(p.x * 2.2, p.y * 11 + p.z) * 0.3 + (Math.abs(n.y) > 0.8 ? 0 : 0.12));

interface Monster extends Model {
  /** Where the empty boxes look: -1 to 1, left to right and down to up. */
  look(x: number, y: number): void;
  /** 1 = all 47 pages, 0 = the last page, with a tie and 2 shoes. */
  pages(left: number): void;
  /** -1 = he likes you, 1 = he does not. */
  temper(k: number): void;
}

/** act = how far it has opened its mouth. Its feet are rubber stamps. */
export function termsMonster(): Monster {
  const root = new Group();
  const hips = new Group();
  root.add(hips);
  const r = rng(41);

  const legs = [-1, 1].map((g) => {
    const s = new Shape();
    s.aoFloor = 0.8;
    // A rolled contract as a leg, a rubber stamp as a foot.
    s.at(0, -1.32, 0).cyl(0.33, 0.33, 1.32, 12, PAPER, true).end();
    s.at(0, -0.7, 0).cyl(0.36, 0.36, 0.16, 12, CANDY.red).end();
    s.at(0, -1.72, 0.12);
    s.lathe([[0.2, 0.5], [0.3, 0.38], [0.34, 0.3]].reverse().map(([a, b]) => [a, b] as [number, number]), 12, 0x8a5a3a);
    s.box(1.02, 0.34, 1.36, 0x8a5a3a, { c: 0.08 });
    s.at(0, -0.1, 0).box(0.98, 0.12, 1.32, CANDY.red, { c: 0.02 }).end();
    s.end();
    const leg = s.build();
    leg.position.set(g * 0.72, 1.82, 0);
    root.add(leg);
    return leg;
  });

  // The body: a pile of pages that never sits still.
  const layers: Group[] = [];
  const N = 6;
  for (let k = 0; k < N; k++) {
    const s = new Shape();
    s.aoFloor = 0.92;
    for (let i = 0; i < 7; i++) {
      const wide = 2.5 - Math.abs(k - 2.4) * 0.12 + (r() - 0.5) * 0.3;
      s.at((r() - 0.5) * 0.2, i * 0.078, (r() - 0.5) * 0.2, (r() - 0.5) * 0.42).box(wide, 0.05, wide * 0.74, i === 3 && k % 2 === 1 ? 0xf3c5cb : PAPER, { c: 0 }).end();
    }
    const g = s.build();
    g.position.y = 1.72 + k * 0.555;
    hips.add(g);
    layers.push(g);
  }

  // The head: a page with a folded corner, and 2 empty boxes as eyes.
  const head = new Group();
  const hs = new Shape();
  hs.aoFloor = 1;
  const page: [number, number][] = [[-1.15, 0], [1.15, 0], [1.15, 2.1], [0.6, 2.65], [-1.15, 2.65]];
  hs.prism(page, 0.14, PAPER);
  hs.face([V(1.15, 2.1, 0.09), V(0.6, 2.65, 0.09), V(0.62, 2.08, 0.16)], V(0.8, 2.3, -1), 0xcfc8dc);
  for (const g of [-1, 1]) {
    hs.at(g * 0.5, 1.42, 0.1).box(0.62, 0.62, 0.08, 0x1b1d33, { c: 0.02 }).at(0, 0.06, 0.05).box(0.5, 0.5, 0.05, 0xffffff, { c: 0.01 }).end().end();
  }
  // A red tie, always straight.
  hs.at(0, 0.03, 0.2).prism([[-0.13, 0], [0.13, 0], [0.09, -0.2], [0.21, -1.05], [0, -1.32], [-0.21, -1.05], [-0.09, -0.2]], 0.06, CANDY.red).end();
  head.add(hs.build());
  const pp = new Shape();
  pp.aoFloor = 1;
  for (const g of [-1, 1]) pp.at(g * 0.5, 1.74, 0.21, 0, Math.PI / 2).cyl(0.1, 0.1, 0.03, 12, 0x14162c).end();
  const pupils = pp.build(undefined, false);
  head.add(pupils);
  const brows = [-1, 1].map((g) => {
    const b = new Shape();
    b.aoFloor = 1;
    b.box(0.7, 0.1, 0.1, 0x1b1d33, { c: 0.02 });
    const m = b.build(undefined, false);
    m.position.set(g * 0.5, 2.16, 0.12);
    head.add(m);
    return m;
  });
  const jaw = new Shape();
  jaw.aoFloor = 1;
  jaw.at(0, 0, 0).box(1.7, 0.5, 0.06, 0x3a0d18, { c: 0.02 }).end();
  for (let i = 0; i < 7; i++) jaw.at(lerp(-0.72, 0.72, i / 6), 0.5, 0.04, 0, 0, Math.PI).cyl(0.1, 0.004, 0.24, 4, 0xffffff).end();
  for (let i = 0; i < 6; i++) jaw.at(lerp(-0.6, 0.6, i / 5), 0, 0.04).cyl(0.1, 0.004, 0.2, 4, 0xffffff).end();
  const mouth = jaw.build(undefined, false);
  mouth.position.set(0, 0.62, 0.1);
  head.add(mouth);
  head.position.set(0, 1.72 + N * 0.555 - 0.1, 0.35);
  hips.add(head);

  // Arms of paper, with pens as claws.
  const arms = [-1, 1].map((g) => {
    const s = new Shape();
    s.aoFloor = 1;
    s.at(0, -1.25, 0).box(0.42, 1.3, 0.16, PAPER, { c: 0.02 }).end();
    s.at(0, -1.15, 0.1, 0, -1.05);
    s.at(0, -1.2, 0).box(0.36, 1.25, 0.14, PAPER, { c: 0.02 }).end();
    // The pen: ink runs out at the tip.
    s.at(0, -1.25, 0, 0, Math.PI - 0.35);
    s.cyl(0.17, 0.15, 1, 10, 0x1b1d33, true).at(0, 0.95, 0).cyl(0.16, 0.16, 0.1, 10, PALETTE.amber).at(0, 0.1, 0).cyl(0.13, 0.01, 0.5, 8, PALETTE.amber).end().end();
    s.end();
    s.end();
    const arm = s.build();
    arm.position.set(g * 1.32, 1.72 + N * 0.555 - 0.45, 0.1);
    arm.rotation.z = g * 0.42;
    hips.add(arm);
    return arm;
  });
  let left = 1;
  let angry = 0;
  const eye = { x: 0, y: 0, tx: 0, ty: 0 };

  return {
    root,
    look(x, y) {
      eye.tx = Math.max(-1, Math.min(1, x));
      eye.ty = Math.max(-1, Math.min(1, y));
    },
    pages(k) {
      left = Math.max(0, Math.min(1, k));
    },
    temper(k) {
      angry = k;
    },
    update(t, dt, { speed = 0, act = 0 }) {
      const v = Math.min(1, speed / 0.8);
      const soft = Math.min(1, dt * 9);
      eye.x += (eye.tx - eye.x) * soft;
      eye.y += (eye.ty - eye.y) * soft;
      pupils.position.set(eye.x * 0.13, eye.y * 0.12, 0);
      brows.forEach((b, i) => {
        const g = i ? 1 : -1;
        b.rotation.z += (g * (angry * 0.42) - b.rotation.z) * soft;
        b.position.y = 2.12 + (1 - angry) * 0.05 + Math.sin(t * 1.9) * 0.015;
      });
      // The pile gets lower, page by page, and the legs get shorter with it.
      const small = lerp(0.42, 1, Math.min(1, left * 2.2));
      let top = 1.72 * small;
      layers.forEach((g, k) => {
        const f = Math.max(0, Math.min(1, left * N - k));
        g.visible = f > 0.03;
        g.scale.y = Math.max(0.03, f);
        g.position.y = top;
        top += 0.555 * f;
      });
      legs.forEach((l) => l.scale.setScalar(small));
      head.position.y = top - 0.1;
      const a = t * 3.1;
      legs.forEach((l, i) => {
        const p = a + i * Math.PI;
        l.position.x = (i ? 1 : -1) * 0.72 * small;
        l.position.y = (1.82 + Math.max(0, Math.sin(p)) * 0.5 * v) * small;
        l.position.z = Math.cos(p) * -0.55 * v;
        l.rotation.x = Math.cos(p) * 0.22 * v;
      });
      hips.position.y = Math.abs(Math.sin(a)) * 0.14 * v;
      hips.rotation.z = Math.sin(a) * 0.06 * v;
      layers.forEach((g, k) => {
        g.rotation.y = Math.sin(a * 0.5 - k * 0.5) * 0.16 * (0.4 + v) + (k % 2 ? 0.07 : -0.07);
        g.position.x = Math.sin(a - k * 0.45) * 0.07 * (0.5 + v);
      });
      head.rotation.y = Math.sin(a * 0.5 - 2) * 0.16;
      head.rotation.z = Math.sin(a - 2.6) * 0.07;
      mouth.scale.y = 0.35 + 0.65 * act;
      arms.forEach((m, i) => {
        // When the pile is gone, the arms sit on the sides of the last page.
        const pile = Math.min(1, left * 2);
        m.position.y = top + lerp(0.95, -0.45, pile);
        m.position.x = (i ? 1 : -1) * lerp(1.2, 1.32, pile);
        m.scale.setScalar(lerp(0.42, 1, pile));
        m.rotation.x = -0.35 + Math.cos(a + i * Math.PI) * 0.45 * v - act * 1.1;
      });
    },
  };
}
