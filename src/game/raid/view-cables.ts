// The Cloud hangs on 3 thick cables that come out of the dark. Each one is a rope that falls and swings by itself.
// Somebody pulls a plug: it jumps out, it whips through the air like a snake, and then the whole rope comes down on the snow.
import { Vector3 } from "three";
import { clamp, lerp, PALETTE } from "../kit";
import type { Made } from "../make";
import type { Extras } from "./units";
import { cable } from "./sim.ts";
import type { Foes, Show } from "./view-foes";
import { EDGE, Ink, TINT } from "./view-ink";
import type { Words } from "./view-words";

const PIECES = 13;
const POINTS = PIECES + 1;
/** Where the 3 plugs sit on him: to the side, up, and to the front. The one in the middle holds him to the end. */
const SOCKETS = [[-1.2, 1.72, 0.25], [1.25, 1.8, 0.25], [0.05, 2.1, 0.15]] as const;
/** Meters from him up to the upper edge of his eyes. No ring may lie over them: his face is half of the fun. */
const EYES = 1.2;
/** Meters from him up to the end of a cable. There it is dark, or the picture is over. */
const HIGH = 17;
/** Seconds: the whip, until the upper end lets go, the rest on the snow, and until it is gone. */
const TIME = { whip: 0.42, rest: 5, melt: 0.7 } as const;

interface Rope {
  /** Out: seconds since somebody has pulled it. -1 = it holds. */
  out: number;
  on: boolean;
  /** x, y, z of each point, and where it was. The first one is the plug. */
  p: Float32Array;
  q: Float32Array;
  piece: number;
}
export interface CablesView {
  draw(cloud: Show | null, tick: number, t: number, dt: number): void;
  /** The next plug comes out. */
  pull(): void;
  /** The middle of a ring with the radius r, around the plug that he can pull now. false = none is left. */
  spot(out: Vector3, r: number): boolean;
  /** He leans to where a cable still holds him. */
  readonly lean: number;
  reset(): void;
}

export function createCables(made: Made, ink: Ink, units: Extras, foes: Foes, words: Words): CablesView {
  const { world, fx, stage, calm } = made;
  const solo = units.cables(SOCKETS.length, PIECES);
  const { root, model } = solo;
  root.visible = false;
  world.scene.add(root);
  const ropes: Rope[] = SOCKETS.map(() => ({ out: -1, on: false, p: new Float32Array(POINTS * 3), q: new Float32Array(POINTS * 3), piece: 1 }));
  const snore = made.w("word.asleep");
  const UP = new Vector3(0, 1, 0);
  const dir = new Vector3();
  const v = new Vector3();
  const low = SOCKETS.map(() => new Vector3());
  let who: Show | null = null;
  let id = 0;
  let lean = 0;
  let old = 0;

  const next = (): number => ropes.findIndex((r) => r.on && r.out < 0);

  /** The plug i on him, as he stands now. */
  function socket(i: number, s: Show): void {
    const [x, y, z] = SOCKETS[i]!;
    const a = ink.yaw * 0.8;
    const c = Math.cos(lean);
    const n = Math.sin(lean);
    const side = x * c - y * n;
    const up = x * n + y * c;
    low[i]!.set(s.x + (side * Math.cos(a) + z * Math.sin(a)) * s.size, s.y + up * s.size, s.z + (-side * Math.sin(a) + z * Math.cos(a)) * s.size);
  }
  /** The middle of a ring around the plug i. It goes up as far as it must, so that he still sees you. */
  const ringAt = (i: number, s: Show, r: number): number => Math.max(low[i]!.y, s.y + EYES * s.size + r);
  const top = (i: number, s: Show, out: Vector3): Vector3 => {
    const [x] = SOCKETS[i]!;
    return out.set(s.x + x * 2.3, s.y + HIGH, s.z - 3);
  };

  function hang(i: number, s: Show): void {
    const r = ropes[i]!;
    r.on = true;
    r.out = -1;
    top(i, s, v);
    const a = low[i]!;
    r.piece = (v.distanceTo(a) / PIECES) * 1.012;
    for (let j = 0; j < POINTS; j++) {
      const k = j / PIECES;
      r.p[j * 3] = r.q[j * 3] = lerp(a.x, v.x, k);
      r.p[j * 3 + 1] = r.q[j * 3 + 1] = lerp(a.y, v.y, k);
      r.p[j * 3 + 2] = r.q[j * 3 + 2] = lerp(a.z, v.z, k);
    }
  }
  function pin(r: Rope, j: number, at: Vector3): void {
    r.p[j * 3] = r.q[j * 3] = at.x;
    r.p[j * 3 + 1] = r.q[j * 3 + 1] = at.y;
    r.p[j * 3 + 2] = r.q[j * 3 + 2] = at.z;
  }

  function move(r: Rope, i: number, t: number, h: number): void {
    const { p, q } = r;
    const free = r.out >= 0;
    const fall = r.out > TIME.whip;
    // The step before this one may have been longer or shorter.
    const keep = old > 0 ? (h / old) * 0.988 : 0;
    for (let j = 0; j < POINTS; j++) {
      const o = j * 3;
      const lies = p[o + 1]! < world.heightAt(p[o]!, p[o + 2]!) + 0.24;
      const k = lies ? keep * 0.55 : keep;
      const [x, y, z] = [p[o]!, p[o + 1]!, p[o + 2]!];
      p[o] = x + (x - q[o]!) * k + Math.sin(t * 1.3 + i * 2 + j * 0.4) * 0.6 * h * h;
      p[o + 1] = y + (y - q[o + 1]!) * k - 22 * h * h;
      p[o + 2] = z + (z - q[o + 2]!) * k;
      q[o] = x;
      q[o + 1] = y;
      q[o + 2] = z;
    }
    if (free && !fall && !calm) {
      // A snake that spits.
      p[0]! += Math.sin(r.out * 31 + i) * 46 * h * h * 6;
      p[2]! += Math.cos(r.out * 27 + i) * 30 * h * h * 6;
    }
    for (let n = 0; n < 9; n++) {
      if (who && !free) pin(r, 0, low[i]!);
      if (!fall && who) pin(r, PIECES, top(i, who, v));
      for (let j = 0; j < PIECES; j++) {
        const a = j * 3;
        const b = a + 3;
        const dx = p[b]! - p[a]!;
        const dy = p[b + 1]! - p[a + 1]!;
        const dz = p[b + 2]! - p[a + 2]!;
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        const k = ((l - r.piece) / l) * 0.5;
        p[a]! += dx * k;
        p[a + 1]! += dy * k;
        p[a + 2]! += dz * k;
        p[b]! -= dx * k;
        p[b + 1]! -= dy * k;
        p[b + 2]! -= dz * k;
      }
      if (!fall) continue;
      for (let j = 0; j < POINTS; j++) {
        const o = j * 3;
        p[o + 1] = Math.max(p[o + 1]!, world.heightAt(p[o]!, p[o + 2]!) + 0.2);
      }
    }
    if (who && !free) pin(r, 0, low[i]!);
  }

  function show(r: Rope, i: number, hot: number, t: number): void {
    const m = model.ropes[i]!;
    const thin = (r.out > TIME.rest ? 1 - clamp((r.out - TIME.rest) / TIME.melt) : 1) * lerp(1, foes.zoom, 0.6);
    const { p } = r;
    m.pieces.forEach((g, j) => {
      g.visible = r.on;
      const o = j * 3;
      dir.set(p[o + 3]! - p[o]!, p[o + 4]! - p[o + 1]!, p[o + 5]! - p[o + 2]!);
      const l = dir.length() || 1;
      g.position.set(p[o]!, p[o + 1]!, p[o + 2]!);
      g.quaternion.setFromUnitVectors(UP, dir.divideScalar(l));
      g.scale.set(thin, l, thin);
    });
    m.plug.visible = r.on;
    m.plug.position.set(p[0]!, p[1]!, p[2]!);
    m.plug.quaternion.copy(m.pieces[0]!.quaternion);
    m.plug.scale.setScalar(Math.max(0.01, thin * (1 + hot * (0.16 + Math.sin(t * 13) * 0.08))));
    m.hot.visible = hot > 0;
    m.cold.visible = !hot;
  }

  const view: CablesView = {
    get lean() {
      return lean;
    },
    spot(out, r) {
      const i = next();
      if (i < 0 || !who) return false;
      out.copy(low[i]!);
      out.y = ringAt(i, who, r);
      return true;
    },
    pull() {
      const i = next();
      if (i < 0 || !who) return;
      const r = ropes[i]!;
      r.out = 0;
      const { x, y, z } = low[i]!;
      // It jumps up and to the side.
      for (let j = 0; j < 4; j++) {
        r.q[j * 3]! -= (i === 1 ? 0.42 : -0.42) * (1 - j / 4);
        r.q[j * 3 + 1]! -= 0.36 * (1 - j / 4);
        r.q[j * 3 + 2]! -= 0.2 * (1 - j / 4);
      }
      words.flare(x, y, z, 3.2, TINT.white);
      words.ring(x, world.heightAt(x, z), z, 9, TINT.gold, 0.7, 0.87, 0.3);
      fx.dust("spark", v.set(x, y, z), { count: 60, speed: 9, up: 7, size: 0.26, life: 0.9 });
      fx.dust("glint", v, { count: 30, color: PALETTE.amber, speed: 6, up: 6, size: 0.36 });
      stage.shake(0.6);
    },
    draw(cloud, tick, t, real) {
      if (cloud && cloud.foe.id !== id) {
        id = cloud.foe.id;
        who = cloud;
        ropes.forEach((r, i) => {
          // Somebody may come into the picture in the middle of a fight.
          if (i < SOCKETS.length - cloud.foe.plugs) return void (r.on = false);
          socket(i, cloud);
          hang(i, cloud);
        });
      }
      if (!cloud && who) {
        // He is gone. What still hangs there comes down too.
        who = null;
        id = 0;
        for (const r of ropes) if (r.on && r.out < 0) r.out = 0;
      }
      let any = false;
      for (const r of ropes) any ||= r.on;
      root.visible = any;
      if (!any) return;
      const f = who?.foe;
      const [a, b] = [ropes[0]!, ropes[1]!];
      const goal = who ? (a.out >= 0 || !a.on ? (b.out >= 0 || !b.on ? Math.sin(t * 2.1) * 0.13 : 0.24) : 0) : 0;
      lean += (goal - lean) * Math.min(1, real * 3.4);
      const h = Math.min(real, 1 / 30);
      const boots = !!f && f.shield > tick;
      const n = next();
      ropes.forEach((r, i) => {
        if (!r.on) return void show(r, i, 0, t);
        if (who) socket(i, who);
        if (r.out >= 0) {
          r.out += real;
          if (r.out < 1.5 && Math.random() < real * 34) fx.dust("spark", v.set(r.p[0]!, r.p[1]!, r.p[2]!), { count: 5, speed: 4 });
          if (r.out > TIME.rest + TIME.melt) r.on = false;
        }
        if (h > 0) move(r, i, t, h);
        // Where the pieces come down, the snow jumps up.
        if (r.out > TIME.whip && r.out < 2.4 && Math.random() < real * 16) {
          const j = Math.floor(Math.random() * POINTS) * 3;
          if (r.p[j + 1]! - r.q[j + 1]! < -0.05 && r.p[j + 1]! < 1.2) fx.dust("snow", v.set(r.p[j]!, r.p[j + 1]!, r.p[j + 2]!), { count: 8, speed: 3 });
        }
        show(r, i, f?.open && i === n && !boots ? 1 : 0, t);
      });
      if (h > 0) old = h;
      solo.draw();
      if (!who || !f) return;
      if (boots) {
        // He starts again. Everybody knows this ring, and everybody hates it.
        const y = who.y + 2.7;
        const r = ink.least(0.85, 15);
        const k = clamp((f.shield - tick) / 100);
        ink.glow(who.x, y, who.z, r * 4.4, TINT.shade, 0.6, true);
        ink.hoop(who.x, y, who.z, r, TINT.gray, 0.5, 0.68);
        ink.hoop(who.x, y, who.z, r, TINT.white, 1, 0.68, 1, -t * 0.9, 1.3);
        ink.clock(who.x, y, who.z, r * 0.5, 1 - k, TINT.gray, 0.8);
        // He snores.
        for (let i = 0; i < 3; i++) {
          const q = (t * 0.45 + i / 3) % 1;
          ink.air(ink.atlas.word(snore), who.x + 1.7 + q * 1.5 + Math.sin(q * 7) * 0.2, who.y + 0.9 + q * 2, who.z + 1, ink.least(0.6 + q * 0.6, 10 + q * 7), TINT.ice, Math.sin(q * Math.PI), EDGE.night, 0.2);
        }
        return;
      }
      if (!f.open || n < 0) return;
      // Here, now, with your finger. When his strength has ended at a cable, it waits until somebody does it.
      const { x, z } = low[n]!;
      const must = f.plugs > 0 && f.hp <= cable(f) + 1e-6;
      if (!must) return;
      const q = (t * 1.3) % 1;
      ink.hoop(x, ringAt(n, who, ink.least(1.05, 18)), z, ink.least(1.25, 21) * (2.2 - q * 1.2), TINT.gold, q * 0.9, 0.92, 0, 0, 1.2);
    },
    reset() {
      who = null;
      id = lean = old = 0;
      for (const r of ropes) {
        r.on = false;
        r.out = -1;
      }
      root.visible = false;
    },
  };
  return view;
}
