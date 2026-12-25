// The piggy bank beside the way: it comes when somebody asks for more thieves, and it eats a coin for each one who falls.
// Then it bursts open for him, or it runs away with an OINK. Its coins are ink: 1 list for all of them, no call of their own.
import { Vector2, Vector3 } from "three";
import { clamp, lerp, PALETTE } from "../kit";
import type { Made } from "../make";
import type { Extras } from "./units";
import type { PigPose } from "./models/pig";
import { EDGE as END } from "./data.ts";
import type { Raid } from "./sim.ts";
import type { Foes, Show } from "./view-foes";
import { EDGE, Ink, TINT } from "./view-ink";
import type { Words } from "./view-words";

/** Beside the way, before the wall of the haus. It hides no place, no thief and no crystal there. */
const PLACE = { x: -1.75, z: 2.2 } as const;
/** So it runs: over the yard, through the gate and along the street. 1 = the side where it leaves the picture. */
const FLIGHT: readonly (readonly [x: number, z: number, side?: 1])[] = [[-1.75, 2.2], [0.6, 4.2], [1.5, 6.5], [1.5, 13.2], [3.4, 15.6, 1], [23, 16.2, 1]];
const enum At {
  Away,
  Here,
  /** It opens for him. */
  Open,
  /** It runs. */
  Off,
  /** It has run away, and it stays away until this wave is over. */
  Lost,
}
const enum Coin {
  None,
  /** Into the slot. */
  In,
  /** First up, then to the score. */
  Out,
  /** Up out of the slot and back into it. */
  Play,
  /** It falls and stays on the snow for a moment. */
  Fall,
}
interface Piece {
  kind: Coin;
  t: number;
  /** Seconds until it starts. */
  wait: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  spin: number;
}
/** Seconds of its moments. */
const TIME = { come: 0.55, swell: 0.4, pour: 1.7, open: 3.1, bye: 0.3, fed: 1.9 } as const;
const COINS = 110;
/** Meters of the way of a coin from a thief to the slot, seen from the side. */
const ARC = 3.4;

export interface PigView {
  draw(g: Raid, t: number, dt: number): void;
  /** Somebody falls, and the points of this wave go into the slot too. */
  feed(s: Show, g: Raid): void;
  news(step: "fed" | "yours" | "gone", n: number, thief: number): void;
  /** Where it runs, or null. The gate opens for it. */
  readonly runner: Vector3 | null;
  reset(): void;
}

export function createPig(made: Made, ink: Ink, units: Extras, foes: Foes, words: Words): PigView {
  const { world, stage, fx, shouts, calm, w } = made;
  const solo = units.pig();
  const { root, model } = solo;
  root.visible = false;
  world.scene.add(root);
  const v = new Vector3();
  const slot = new Vector3();
  const score = new Vector3();
  const size = new Vector2();
  const here = new Vector3(PLACE.x, 0, PLACE.z);
  const pose: PigPose = { fat: 0, happy: 0, laugh: 0, scared: 0, lid: 0, way: 0, run: 0 };
  const S = { at: At.Away, t: 0, fat: 0, eat: 9, hop: 9, fed: 9, coins: 0, poured: 0, turn: 0, side: 1, dropped: 0, puff: 0, called: 0, ring: 9 };
  const coins: Piece[] = Array.from({ length: COINS }, () => ({ kind: Coin.None, t: 0, wait: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, spin: 0 }));

  const legs: number[] = [];
  const long = FLIGHT.slice(1).reduce((sum, [x, z], i) => {
    const l = Math.hypot(x - FLIGHT[i]![0], z - FLIGHT[i]![1]);
    legs.push(l);
    return sum + l;
  }, 0);

  function coin(kind: Coin, x: number, y: number, z: number, life: number, wait = 0): Piece | null {
    for (const c of coins) {
      if (c.kind !== Coin.None) continue;
      Object.assign(c, { kind, x, y, z, life, wait, t: 0, vx: 0, vy: 0, vz: 0, size: 0.85 + Math.random() * 0.35, spin: Math.random() * 6 });
      return c;
    }
    return null;
  }
  /** A place in the world that lies behind the number of the score, as far away as the pig. */
  function toScore(): void {
    const { camera } = stage;
    stage.renderer.getSize(size);
    const deep = v.copy(slot).project(camera).z;
    score.set((Math.min(150, size.x * 0.22) / size.x) * 2 - 1, 1 - (46 / size.y) * 2, deep).unproject(camera);
  }

  /** 1,000 points are a small pig. 200,000 are a very fat one. */
  const fatOf = (n: number): number => clamp(Math.log10(Math.max(1, n) / 1000) / 2.3);
  const say = (key: string, up: number): void => shouts.rise(w(key), v.set(root.position.x, slot.y + up, root.position.z), "yours", ink.least(1.15, 15) / 1.38, 1.5);

  function begin(at: At): void {
    S.at = at;
    S.t = 0;
  }

  function drawCoins(dt: number): void {
    const h = ink.least(0.6, 11);
    for (const c of coins) {
      if (c.kind === Coin.None) continue;
      if ((c.wait -= dt) > 0) continue;
      c.t += dt;
      const k = clamp(c.t / c.life);
      const turn = c.spin + c.t * 11;
      if (c.kind === Coin.In) {
        const e = k * k * 0.6 + k * 0.4;
        ink.coin(lerp(c.x, slot.x, e), lerp(c.y, slot.y, e) + Math.sin(e * Math.PI) * ARC, lerp(c.z, slot.z, e), h * c.size, turn);
        if (k < 1) continue;
        c.kind = Coin.None;
        S.eat = 0;
        S.ring = Math.min(S.ring, 0);
        continue;
      }
      if (c.kind === Coin.Out) {
        // Up like a fountain, and then all of them know the way.
        const free = Math.min(c.t, 0.55);
        const x = c.x + c.vx * free;
        const y = c.y + c.vy * free - 11 * free * free;
        const z = c.z + c.vz * free;
        const e = clamp((c.t - 0.42) / (c.life - 0.42)) ** 2;
        ink.coin(lerp(x, score.x, e), lerp(y, score.y, e), lerp(z, score.z, e), h * c.size * (1 + Math.sin(e * Math.PI) * 0.5), turn);
      } else if (c.kind === Coin.Play) {
        ink.coin(c.x + c.vx * c.t * (1 - k * 0.75), lerp(c.y, slot.y, k) + Math.sin(k * Math.PI) * c.vy, c.z, h * c.size, turn);
        if (k >= 1) S.eat = 0;
      } else {
        const floor = world.heightAt(c.x, c.z) + 0.14;
        c.vy -= 17 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.z += c.vz * dt;
        if (c.y < floor) {
          c.y = floor;
          c.vy = c.vy < -2 ? -c.vy * 0.42 : 0;
          c.vx *= 0.6;
          c.vz *= 0.6;
        }
        ink.coin(c.x, c.y + h * 0.3, c.z, h * c.size, c.vy ? turn : c.spin, k > 0.75 ? (1 - k) * 4 : 1);
      }
      if (k >= 1) c.kind = Coin.None;
    }
  }

  /** Along the way to the street. true = nobody sees it any more. */
  function run(dt: number): boolean {
    const quick = clamp((S.t - 0.45) / 0.5) * (9.5 + S.t);
    pose.way += quick * dt;
    let left = pose.way;
    let i = 0;
    while (i < legs.length - 1 && left > legs[i]!) left -= legs[i++]!;
    const a = FLIGHT[i]!;
    const b = FLIGHT[i + 1]!;
    const k = left / legs[i]!;
    const flip = (p: (typeof FLIGHT)[number]): number => (p[2] ? 1.5 + (p[0] - 1.5) * S.side : p[0]);
    const ax = flip(a);
    const bx = flip(b);
    here.set(lerp(ax, bx, k), 0, lerp(a[1], b[1], k));
    const goal = S.t < 0.45 ? S.turn : Math.atan2(bx - ax, b[1] - a[1]);
    S.turn += Math.atan2(Math.sin(goal - S.turn), Math.cos(goal - S.turn)) * Math.min(1, dt * 11);
    if (quick > 1 && (S.puff -= dt) < 0) {
      S.puff = 0.09;
      fx.dust("snow", v.set(here.x, world.heightAt(here.x, here.z) + 0.2, here.z), { count: 5, speed: 2.6, spread: 0.6 });
    }
    // It loses what it has eaten.
    while (pose.way > S.dropped && S.dropped < 27) {
      S.dropped += 0.62;
      const c = coin(Coin.Fall, here.x, slot.y, here.z, 1.5 + Math.random() * 0.6);
      if (c) Object.assign(c, { vx: (Math.random() - 0.5) * 3, vy: 3.5 + Math.random() * 3, vz: (Math.random() - 0.5) * 3 });
    }
    if (S.called < 2 && pose.way > 11) {
      S.called = 2;
      say("shout.pig_oink", 1);
    }
    return pose.way > long || Math.abs(here.x) > END;
  }

  const view: PigView = {
    get runner() {
      return S.at === At.Off ? here : null;
    },
    feed(s, g) {
      if (S.at !== At.Here || !g.hot) return;
      const big = s.foe.kind === "terms" || s.foe.kind === "cloud";
      const n = big ? 18 : Math.min(6, 1 + Math.floor(s.points / 260));
      for (let i = 0; i < n; i++) coin(Coin.In, s.x + (Math.random() - 0.5) * 1.2, s.y + s.tall * 0.6, s.z, 0.5 + Math.hypot(s.x - PLACE.x, s.z - PLACE.z) * 0.02, i * 0.055);
    },
    news(step, n, thief) {
      if (S.at === At.Off || S.at === At.Lost) return;
      if (step === "fed") {
        S.fed = 0;
        S.coins = 0;
        return;
      }
      S.fat = fatOf(n);
      S.fed = 9;
      if (step === "yours") {
        begin(At.Open);
        S.poured = 0;
        S.coins = Math.round(26 + S.fat * 50);
        return;
      }
      begin(At.Off);
      Object.assign(S, { dropped: 0, puff: 0, called: 1, side: thief > 1.5 ? -1 : 1 });
      pose.way = 0;
      for (const c of coins) if (c.kind === Coin.In || c.kind === Coin.Play) c.kind = Coin.None;
      say("shout.pig_oink", 1);
      stage.shake(0.3);
      words.ring(PLACE.x, world.heightAt(PLACE.x, PLACE.z), PLACE.z, 5, TINT.hot, 0.6, 0.86, 0.3);
    },
    draw(g, t, dt) {
      const want = g.pig > 0 || g.hot;
      if (S.at === At.Away && want && !g.over) {
        begin(At.Here);
        S.fat = fatOf(g.pig);
        S.turn = ink.yaw + 0.5;
        S.hop = S.eat = S.fed = 9;
        here.set(PLACE.x, 0, PLACE.z);
        pose.way = 0;
      } else if (S.at === At.Here && !want) begin(At.Away);
      else if (S.at === At.Lost && !g.hot) begin(At.Away);
      S.t += dt;
      S.eat += dt;
      S.fed += dt;
      S.ring += dt;
      root.visible = S.at !== At.Away && S.at !== At.Lost;
      if (!root.visible) return drawCoins(dt);

      if (S.at === At.Here) S.fat += (fatOf(g.pig) - S.fat) * Math.min(1, dt * 5);
      // On a small screen it is drawn bigger, like everybody else.
      const zoom = 1 + (foes.zoom - 1) * 0.55;
      let scale = lerp(1.4, 1.9, S.fat) * zoom;
      let happy = 0;
      let laugh = 0;
      let scared = 0;
      let lid = 0;
      let runs = 0;
      let jump = 0;
      let squash = 1;
      let shake = 0;
      let roll = 0;
      let side = 0;

      if (S.at === At.Here) {
        const k = clamp(S.t / TIME.come);
        // It hops out of the door.
        here.set(lerp(1.2, PLACE.x, k), 0, lerp(1.4, PLACE.z, k));
        jump = Math.sin(k * Math.PI) * 1.7;
        scale *= Math.min(1, 0.25 + k * 1.5);
        if (k >= 1 && S.t - dt < TIME.come) {
          fx.dust("snow", v.set(PLACE.x, 0.3, PLACE.z), { count: 18, speed: 3 });
          S.eat = 0;
        }
        if (S.eat < 0.34) {
          // Each coin makes it hop.
          squash = 1 - Math.sin((S.eat / 0.34) * Math.PI * 2) * 0.16 * (1 - S.eat / 0.34);
          jump += calm ? 0 : Math.max(0, Math.sin((S.eat / 0.34) * Math.PI)) * 0.34;
          happy = 1;
        }
        if (S.ring < 0.05 && S.ring - dt <= 0) words.flare(slot.x, slot.y + 0.2, slot.z, 0.6, TINT.gold);
        // A thief has a thing, and with the thing the whole pig can go.
        if (g.hot) for (const s of foes.shows) if (s.on && s.foe.carry.length && s.foe.mode !== "gone") scared = 1;
        if (S.fed < TIME.fed) {
          scared = 0;
          happy = 1;
          const q = S.fed / TIME.fed;
          const on = Math.sin(Math.min(1, q * 1.15) * Math.PI);
          side = calm ? 0 : Math.sin(S.fed * 24) * 0.24 * on;
          roll = calm ? 0 : Math.sin(S.fed * 24 + 1) * 0.09 * on;
          jump += calm ? 0 : Math.abs(Math.sin(S.fed * 8)) * 0.3 * on;
          laugh = q < 0.4 ? 1 : 0;
          while (S.coins < 9 && S.fed > S.coins * 0.13) {
            S.coins++;
            const c = coin(Coin.Play, slot.x, slot.y, slot.z, 0.62);
            if (c) Object.assign(c, { vx: (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * 1.6 });
          }
          if (S.coins === 1) {
            S.coins++;
            say("shout.pig_fed", 1.2);
          }
        }
      } else if (S.at === At.Open) {
        here.set(PLACE.x, 0, PLACE.z);
        const swell = clamp(S.t / TIME.swell);
        const pour = clamp((S.t - TIME.swell) / TIME.pour);
        if (S.t < TIME.swell) {
          // It holds its breath.
          squash = 1 + swell * swell * 0.2;
          scale *= 1 + swell * 0.12;
          scared = 1;
        } else {
          lid = clamp((S.t - TIME.swell) / 0.09) * (1 - clamp((S.t - TIME.swell - TIME.pour - 0.15) / 0.25));
          laugh = 1;
          squash = 1 + Math.sin(S.t * 26) * 0.05;
          jump = calm ? 0 : Math.abs(Math.sin(S.t * 9)) * 0.22;
          roll = calm ? 0 : Math.sin(S.t * 9) * 0.07;
          if (S.t - dt < TIME.swell) {
            say("shout.pig_yours", 2.4);
            stage.shake(0.45);
            words.ring(PLACE.x, world.heightAt(PLACE.x, PLACE.z), PLACE.z, 7, TINT.gold, 0.7, 0.86, 0.35);
            words.flare(slot.x, slot.y, slot.z, 3, TINT.gold);
            fx.dust("glint", slot, { count: 50, color: PALETTE.amber, speed: 5, up: 8, size: 0.36 });
          }
          toScore();
          while (S.poured < S.coins * pour) {
            S.poured++;
            const c = coin(Coin.Out, slot.x, slot.y - 0.2, slot.z, 0.95 + Math.random() * 0.25);
            const a = Math.random() * 6.3;
            if (c) Object.assign(c, { vx: Math.cos(a) * 3.4, vy: 9 + Math.random() * 5, vz: Math.sin(a) * 3.4 });
          }
          S.fat += (S.fat * 0.3 - S.fat) * Math.min(1, dt * 0.9);
        }
        if (S.t > TIME.open - TIME.bye) scale *= 1 - clamp((S.t - TIME.open + TIME.bye) / TIME.bye) ** 2;
        if (S.t > TIME.open) {
          fx.dust("glint", v.set(PLACE.x, 1, PLACE.z), { count: 16, color: PALETTE.amber });
          begin(At.Away);
        }
      } else {
        scared = 1;
        runs = clamp((S.t - 0.4) / 0.2);
        S.fat = Math.max(0.12, S.fat - dt * 0.16);
        // First it jumps up. Then its legs understand.
        jump = S.t < 0.45 ? Math.sin((S.t / 0.45) * Math.PI) * 1.1 : calm ? 0 : Math.abs(Math.sin(pose.way * 1.5)) * 0.45;
        roll = calm ? 0 : Math.sin(pose.way * 1.5) * 0.1;
        const gone = run(dt);
        // At the end of the street it dives into the deep snow, like everybody else.
        jump -= clamp((Math.abs(here.x) - END + 1.8) / 1.8) ** 2 * 3.4;
        if (gone) {
          fx.dust("snow", v.set(here.x, 0.5, here.z), { count: 26, spread: 1.2, speed: 4 });
          begin(At.Lost);
          root.visible = false;
          return drawCoins(dt);
        }
      }
      const ease = Math.min(1, dt * 14);
      pose.fat = S.fat;
      pose.happy += (happy - pose.happy) * ease;
      pose.laugh += (laugh - pose.laugh) * ease;
      pose.scared += (scared - pose.scared) * ease;
      pose.run = runs;
      pose.lid = lid;
      if (pose.scared > 0.5 && !runs) shake = calm ? 0 : Math.sin(t * 73) * 0.05;
      const y = world.heightAt(here.x, here.z);
      if (S.at !== At.Off) S.turn += (ink.yaw + 0.5 - S.turn) * Math.min(1, dt * 6);
      root.position.set(here.x + shake, y + jump * zoom, here.z);
      root.rotation.set(0, S.turn + side, roll);
      root.scale.set(scale / Math.sqrt(squash), scale * squash, scale / Math.sqrt(squash));
      model.update(t, pose);
      model.slot(slot, S.fat).multiplyScalar(scale).add(root.position);
      solo.draw();
      const wide = (1.7 + S.fat * 1.7) * scale;
      ink.pool(here.x, y + 0.07, here.z, wide, wide, TINT.shade, 0.62 / (1 + jump), 1);
      if (S.at !== At.Off) {
        // A little gold on the snow, so that nobody overlooks it. In a hot wave it breathes.
        ink.pool(here.x, y + 0.11, here.z, wide * 1.7, wide * 1.7, TINT.gold, (g.hot ? 0.34 + Math.sin(t * 4) * 0.08 : 0.22) + lid * 0.12);
        if (lid) ink.glow(slot.x, slot.y, slot.z, 4.4 * scale, TINT.gold, 0.34 * lid);
      }
      if (pose.scared > 0.5)
        for (let i = 0; i < 2; i++) {
          const k = (t * 1.5 + i * 0.5) % 1;
          const a = S.turn + (i ? 1 : -1) * 0.9;
          ink.air(ink.atlas.drop, root.position.x + Math.sin(a) * (0.5 + k * 0.7) * scale, slot.y - 0.1 + Math.sin(k * 2.6) * 0.7 * scale, root.position.z + Math.cos(a) * (0.5 + k * 0.7) * scale, ink.least(0.32, 6.5), TINT.ice, 1 - k * k, EDGE.night, i ? -0.6 : 0.6);
        }
      drawCoins(dt);
    },
    reset() {
      Object.assign(S, { at: At.Away, t: 0, fat: 0, eat: 9, fed: 9, ring: 9, coins: 0, poured: 0 });
      Object.assign(pose, { happy: 0, laugh: 0, scared: 0, lid: 0, way: 0, run: 0 });
      for (const c of coins) c.kind = Coin.None;
      root.visible = false;
    },
  };
  return view;
}
