// The piggy bank. It eats points, it gets fat, and it has a face for each moment of a bet.
// It looks along +z, like everybody. Its head and its legs stay small when the belly grows: that is the joke.
// The cables of The Cloud stand here too: like the pig there is only 1 set of them, and nobody takes them from a stock.
import { Vector3, type Group } from "three";
import { clamp, lerp, mix, PALETTE, type Paint } from "../../kit";
import type { Build } from "./puppet";

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const PINK = 0xff9ab2;
const DEEP = 0xe9688b;
const INK = 0x2a1326;
const QUARTER = Math.PI / 2;
/** The belly without a coin in it: half of its width, its height and its length. */
const BELLY = { x: 0.5, y: 0.46, z: 0.6 } as const;
/** Here the lid begins, as an angle over the middle of the belly. */
const CUT = 0.44;
const LEG = 0.34;

export interface PigPose {
  /** 0 = a few coins, 1 = it can hardly walk. */
  fat: number;
  /** 0 to 1: happy eyes, a big laugh, wide open eyes. */
  happy: number;
  laugh: number;
  scared: number;
  /** 1 = the lid with the slot stands wide open. */
  lid: number;
  /** Meters that it has run, and how much it runs, 0 to 1. */
  way: number;
  run: number;
}
export interface Pig {
  update(t: number, p: PigPose): void;
  /** Where the slot is, in meters over its feet, when it is as big as it was made. */
  slot(out: Vector3, fat: number): Vector3;
}

const grow = (fat: number) => ({ x: 1 + fat * 0.85, y: 1 + fat * 0.72, z: 1 + fat * 0.55 });

export function pig(b: Build): Pig {
  const all = b.joint(b.rig);
  const skin: Paint = (p, n) => mix(mix(DEEP, PINK, clamp(0.62 + n.y * 0.6)), 0xffffff, clamp(n.y - 0.55) * 0.5 + clamp(-p.y * 0.2));
  const trunk = b.joint(all, 0, LEG + BELLY.y * 0.86, 0);
  /** A slice of an egg, from one angle to another. */
  const egg = (from: number, to: number, n = 6): [number, number][] => Array.from({ length: n + 1 }, (_, i) => {
    const a = lerp(from, to, i / n);
    return [Math.max(0.001, Math.cos(a) * BELLY.x), Math.sin(a) * BELLY.y];
  });
  const long = BELLY.z / BELLY.x;
  b.part(trunk, [0, 0, 0], (s) => {
    s.at(0, 0, 0, 0, 0, 0, [1, 1, long]).lathe(egg(-QUARTER, CUT, 8), 20, skin, true).end();
    // The rim where the lid lies. It is a bank, so it is made of gold.
    s.glow(0.55).at(0, 0, 0, 0, 0, 0, [1, 1, long]).lathe([[Math.cos(CUT) * BELLY.x + 0.004, Math.sin(CUT) * BELLY.y - 0.035], [Math.cos(CUT) * BELLY.x + 0.018, Math.sin(CUT) * BELLY.y]], 20, PALETTE.amber).end().glow(0);
  });
  const gold = b.part(trunk, [0, Math.sin(CUT) * BELLY.y - 0.04, 0], (s) => {
    s.glow(1.7).at(0, 0, 0, 0, 0, 0, [1, 1, long]).lathe([[0.43, 0], [0.34, 0.08], [0.18, 0.14], [0.001, 0.16]], 14, 0xffc24d).end().glow(0);
  });
  // The hinge sits at the back.
  const hinge = V(0, Math.sin(CUT) * BELLY.y, -Math.cos(CUT) * BELLY.z * 0.96);
  const lid = b.part(trunk, [hinge.x, hinge.y, hinge.z], (s) => {
    s.at(-hinge.x, -hinge.y, -hinge.z);
    s.at(0, 0, 0, 0, 0, 0, [1, 1, long]).lathe(egg(CUT, QUARTER, 5), 20, skin, true).end();
    // Its inside, for the moment when it stands open.
    s.at(0, 0, 0, 0, 0, 0, [0.97, 0.97, long * 0.97]).lathe(egg(CUT, QUARTER, 5).reverse(), 20, 0xb84a6c, true).end();
    // The slot: dark, with a golden frame, so that everybody knows where a coin goes.
    s.glow(0.8).at(0, BELLY.y - 0.035, 0.02).box(0.2, 0.06, 0.52, 0xffc24d, { c: 0.02 }).end().glow(0);
    s.at(0, BELLY.y - 0.01, 0.02).box(0.09, 0.045, 0.41, INK, { c: 0 }).end();
    s.end();
  });
  const tail = b.part(all, [0, LEG + 0.5, -BELLY.z], (s) => {
    const pts: Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 3.4;
      pts.push(V(Math.sin(a) * 0.09, Math.cos(a) * 0.09, -i * 0.021));
    }
    s.tube(pts, 0.035, DEEP, 5);
  });
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) =>
    b.part(all, [x! * 0.26, LEG + 0.08, z! * 0.3], (s) => {
      s.at(0, -LEG - 0.08, 0).cyl(0.125, 0.15, LEG + 0.12, 9, DEEP, true).end();
      s.at(0, -LEG - 0.08, 0).cyl(0.14, 0.135, 0.1, 9, INK).end();
    }),
  );
  const head = b.part(all, [0, 0, 0], (s) => {
    s.blob(0.37, 0.35, 0.33, skin, 0, 1, 9, 15);
    // A snout like a socket on the wall.
    s.at(0, -0.05, 0.24, 0, QUARTER).cyl(0.18, 0.165, 0.17, 14, 0xffb7c7, true, 0xffc9d5).end();
    for (const g of [-1, 1]) {
      s.at(g * 0.065, -0.045, 0.405, 0, QUARTER).cyl(0.036, 0.03, 0.015, 8, 0x8d2f4f).end();
      s.at(g * 0.27, -0.1, 0.17).blob(0.075, 0.06, 0.05, 0xff6f91, 0, 1, 4, 7).end();
    }
  });
  const ears = [-1, 1].map((g) =>
    b.part(head, [g * 0.21, 0.25, 0.0], (s) => {
      s.at(0, 0, 0, 0, 0.25, -g * 0.42).prism([[-0.13, -0.05], [0.13, -0.05], [g * 0.04, 0.3]], 0.07, PINK, 0xf27796).end();
    }),
  );
  // It is yours, so it wears your color. Somebody has knitted that.
  const scarf = b.part(all, [0, 0, 0], (s) => {
    s.at(0, 0, 0, 0, QUARTER).lathe([[0.29, -0.09], [0.385, -0.03], [0.385, 0.04], [0.29, 0.09]], 16, 0x2fb3a6, true).end();
    s.at(0.21, -0.52, 0.09, 0, 0.12, 0.16).box(0.17, 0.32, 0.06, 0x2fb3a6, { c: 0.02 }).at(0, 0.05, 0.002).box(0.175, 0.06, 0.065, 0xfff3dc, { c: 0 }).end().end();
  }, { matte: true });
  const eyes = b.part(head, [0, 0.09, 0.26], (s) => {
    for (const g of [-1, 1]) {
      s.at(g * 0.15, 0, 0).blob(0.062, 0.082, 0.05, INK, 0, 1, 6, 9).end();
      s.glow(1.8).at(g * 0.15 - 0.02, 0.03, 0.043).blob(0.02, 0.02, 0.015, 0xffffff, 0, 1, 4, 5).end().glow(0);
    }
  });
  const joy = b.part(head, [0, 0.09, 0.3], (s) => {
    for (const g of [-1, 1]) s.at(g * 0.15, 0, 0).tube([V(-0.075, -0.035, 0), V(-0.04, 0.035, 0.012), V(0.04, 0.035, 0.012), V(0.075, -0.035, 0)], 0.024, INK, 5).end();
  });
  const fear = b.part(head, [0, 0.12, 0.25], (s) => {
    for (const g of [-1, 1]) {
      s.at(g * 0.15, 0, 0).blob(0.12, 0.145, 0.08, 0xffffff, 0, 1, 7, 11).end();
      s.at(g * 0.14, 0.01, 0.075).blob(0.038, 0.045, 0.025, INK, 0, 1, 5, 7).end();
    }
  });
  const smile = b.part(head, [0, -0.225, 0.26], (s) => {
    s.tube([V(-0.17, 0.05, -0.03), V(-0.09, -0.01, 0.015), V(0, -0.028, 0.03), V(0.09, -0.01, 0.015), V(0.17, 0.05, -0.03)], 0.021, 0x8d2f4f, 5);
  });
  const mouth = b.part(head, [0, -0.19, 0.235], (s) => {
    s.prism([[-0.19, 0.03], [0.19, 0.03], [0.16, -0.1], [0.08, -0.18], [-0.08, -0.18], [-0.16, -0.1]], 0.12, 0x7d1532, 0x7d1532);
    s.at(0, -0.12, 0.03).blob(0.09, 0.05, 0.05, 0xff6f91, 0, 1, 5, 8).end();
  });
  const place = (fat: number) => {
    const k = grow(fat);
    const y = LEG + BELLY.y * 0.86 * lerp(1, k.y, 0.92);
    return { k, y, front: BELLY.z * k.z };
  };
  return {
    update(t, p) {
      const { k, y, front } = place(p.fat);
      const giggle = p.laugh * Math.sin(t * 27) * 0.035;
      trunk.position.y = y + giggle * 0.5;
      trunk.scale.set(k.x * (1 - giggle), k.y * (1 + giggle), k.z);
      gold.visible = p.lid > 0.02;
      lid.rotation.x = -p.lid * 2;
      // A fat pig carries its head a little higher, and it can not see its feet.
      const hy = LEG + 0.52 + p.fat * 0.42;
      const hz = front * 0.94 + 0.05;
      head.position.set(0, hy + Math.sin(t * 2.1) * 0.012 + p.laugh * Math.abs(Math.sin(t * 13)) * 0.05, hz);
      head.rotation.set(-0.06 - p.laugh * 0.32 - p.scared * 0.08, Math.sin(t * 0.9) * 0.14 * (1 - p.scared), Math.sin(t * 1.3) * 0.05 + p.laugh * Math.sin(t * 9) * 0.1);
      scarf.position.set(0, hy - 0.04, hz - 0.2);
      scarf.scale.setScalar(1 + p.fat * 0.12);
      tail.position.set(0, y + 0.06, -front * 0.97);
      tail.rotation.set(0, Math.sin(t * (6 + p.happy * 16)) * (0.15 + p.happy * 0.5), 0);
      tail.scale.z = 1 + p.scared * 1.1;
      const flap = p.run * Math.sin(p.way * 5) * 0.6;
      ears.forEach((e, i) => (e.rotation.set(p.scared * -0.5, 0, (i ? 1 : -1) * (Math.sin(t * 1.7 + i * 2) * 0.06 - p.happy * 0.1 - p.scared * 0.35 + flap))));
      const wide = p.scared > 0.4;
      const glad = !wide && p.happy + p.laugh > 0.4;
      fear.visible = wide;
      joy.visible = glad;
      eyes.visible = !wide && !glad;
      eyes.scale.y = (t * 0.29) % 1 > 0.965 ? 0.12 : 1;
      const open = Math.max(p.laugh, wide ? 0.55 : 0);
      mouth.visible = open > 0.1;
      mouth.scale.set(wide ? 0.55 : 1, Math.max(0.1, open * (0.85 + Math.sin(t * 21) * 0.18 * p.laugh)), 1);
      smile.visible = !mouth.visible;
      smile.scale.setScalar(1 + p.happy * 0.25);
      legs.forEach((l, i) => {
        // Front and back run against each other: a gallop.
        const a = p.way * 4.4 + (i < 2 ? 0 : Math.PI) + (i % 2) * 0.5;
        l.position.x = (i % 2 ? 1 : -1) * 0.26 * lerp(1, k.x, 0.6);
        l.position.z = (i < 2 ? 1 : -1) * 0.3 * lerp(1, k.z, 0.7) + Math.cos(a) * 0.12 * p.run;
        l.position.y = LEG + 0.08 + Math.max(0, Math.sin(a)) * 0.12 * p.run;
        l.rotation.x = Math.cos(a) * 0.9 * p.run;
      });
    },
    slot(out, fat) {
      const { k, y } = place(fat);
      return out.set(0, y + BELLY.y * k.y, 0);
    },
  };
}

/** The cables of The Cloud: so many ropes, each one of stiff pieces that are 1 m long, and a plug at the lower end. */
export interface Cables {
  /** For each rope: its pieces, the cold plug and the one that glows. */
  ropes: { pieces: Group[]; plug: Group; cold: Group; hot: Group }[];
}
export function cables(b: Build, ropes: number, pieces: number): Cables {
  return {
    ropes: Array.from({ length: ropes }, () => {
      const list = Array.from({ length: pieces }, (_, i) =>
        b.part(b.rig, [0, 0, 0], (s) => {
          s.at(0, -0.04, 0).cyl(0.17, 0.17, 1.08, 9, i % 2 ? 0xf6f3ff : PALETTE.red, true).end();
        }),
      );
      const plug = b.joint(b.rig);
      // It looks down, and its 2 pins are gold.
      const body = (s: Parameters<Parameters<Build["part"]>[2]>[0], paint: number, pin: number) => {
        s.at(0, 0.42, 0).cyl(0.42, 0.2, 0.42, 12, paint, true).end();
        s.at(0, 0, 0).cyl(0.46, 0.46, 0.44, 14, paint, true).end();
        for (const g of [-1, 1]) s.at(g * 0.2, -0.42, 0).box(0.14, 0.44, 0.22, pin, { c: 0.03 }).end();
      };
      const cold = b.part(plug, [0, 0, 0], (s) => {
        body(s, 0xf6f3ff, PALETTE.amber);
        s.at(0, 0.16, 0).lathe([[0.47, 0], [0.47, 0.12]], 14, PALETTE.red).end();
      });
      const hot = b.part(plug, [0, 0, 0], (s) => {
        s.glow(1.05);
        body(s, 0xffb52e, 0xffe08a);
        s.glow(0);
      });
      return { pieces: list, plug, cold, hot };
    }),
  };
}
