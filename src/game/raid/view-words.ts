// Words are the only weapon in this game. Each seat throws its word in its own way, and you know who speaks without reading:
// Windu is big, Qui-Gon is tiny and many, Yoda jumps, Mothma comes from above, Cilghal is a wave, Jocasta marks, Mundi pays nothing.
// Your own NO is a stamp. It is down after 60 ms.
import { Vector3, type Color } from "three";
import { clamp, lerp, PALETTE } from "../kit";
import type { Made } from "../make";
import { LOTS } from "../numbers";
import { STREET } from "../world";
import type { Raid } from "./sim.ts";
import type { By, Foe, SeatId } from "./types.ts";
import type { Foes, Show } from "./view-foes";
import { EDGE, Ink, THIN, TINT, type Cell } from "./view-ink";
import type { Seats } from "./view-seats";

interface Shot {
  on: boolean;
  seat: SeatId;
  who: Show | null;
  /** The foe that it was thrown at: a Show may belong to somebody else by now. */
  id: number;
  from: Vector3;
  to: Vector3;
  t: number;
  fly: number;
  hold: number;
  arc: number;
  size: number;
  /** Only a spark: there are enough words in the air. */
  spark: boolean;
  /** Which picture of the atlas. */
  cell: Cell;
  tilt: number;
  landed: boolean;
}
/** 1 word of Yoda that jumps from one to the next. */
interface Chain {
  on: boolean;
  t: number;
  n: number;
  tick: number;
  at: Vector3[];
  who: (Show | null)[];
  hops: number;
}
interface Ring {
  t: number;
  life: number;
  x: number;
  y: number;
  z: number;
  r: number;
  tint: Color;
  from: number;
  fill: number;
  strong: number;
  wait: number;
}
interface Flare {
  t: number;
  x: number;
  y: number;
  z: number;
  size: number;
  tint: Color;
  turn: number;
}
interface Num {
  t: number;
  n: number;
  sign: number;
  x: number;
  y: number;
  z: number;
  tint: Color;
  life: number;
}
interface Stamp {
  t: number;
  x: number;
  y: number;
  z: number;
  size: number;
  full: boolean;
  dry: boolean;
  tint: Color;
  tilt: number;
  hits: number;
  down: boolean;
}
interface Print {
  t: number;
  x: number;
  y: number;
  z: number;
  size: number;
  turn: number;
}
interface Trail {
  t: number;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
}
export interface Words {
  /** A seat speaks to somebody. */
  word(seat: SeatId, foe: Foe, tick: number): void;
  /** Cilghal has no single goal: she reaches everybody around her. */
  breathe(g: Raid): void;
  /** Seconds until the word that has just been thrown by this seat arrives. */
  flight(by: By, foe: Foe, tick: number): number;
  /** The finger comes down. at = whom it has met. */
  no(x: number, z: number, at: Foe | null, full: boolean, hits: number, dry: boolean, mult: number, wide: number): void;
  points(n: number, sign: number, x: number, y: number, z: number, tint: Color, life?: number): void;
  ring(x: number, y: number, z: number, r: number, tint: Color, life?: number, from?: number, fill?: number, strong?: number, wait?: number): void;
  flare(x: number, y: number, z: number, size: number, tint: Color): void;
  vote(seats: readonly SeatId[], all: boolean): void;
  /** Called when the ring of a vote starts. */
  burst: (all: boolean) => void;
  draw(dt: number): void;
  reset(): void;
}

/**
 * Seconds between 2 seats in a vote, and until their words have met in the middle; meters per second of the ring that follows.
 * At most 3 flashes in 1 second: more can hurt people with epilepsy. So all seats light up in the same moment, 1 time, and
 * what comes after that is big and quick, but not bright: words that fly, and snow that jumps.
 * Measured on screens of 1440 and 1920 pixels: blocks of 30 pixels, and how much of the picture changes more than 6 times in
 * 1 second. Without the words it is always below the limit of the web (WCAG 2.3.1). So their size, their number and their rings decide.
 */
const VOTE = { gap: 0.12, join: 0.24, ring: 34, far: 30, snow: 0.05 } as const;
/** Height of each word in meters and in pixels at least, seconds in the air, seconds that it stays, and its arc. */
const THROW: Record<SeatId, { size: number; px: number; fly: number; hold: number; arc: number }> = {
  windu: { size: 1.75, px: 27, fly: 0.2, hold: 0.16, arc: 0.5 },
  quigon: { size: 0.5, px: 9.5, fly: 0.15, hold: 0.03, arc: 0.3 },
  mundi: { size: 0.95, px: 16, fly: 0.24, hold: 0.14, arc: 1.7 },
  cilghal: { size: 0.8, px: 13, fly: 0, hold: 0, arc: 0 },
  jocasta: { size: 0.72, px: 12.5, fly: 0.16, hold: 0.42, arc: 0.2 },
  mothma: { size: 1.35, px: 20, fly: 0.44, hold: 0.24, arc: 6.4 },
  yoda: { size: 0.95, px: 16, fly: 0.17, hold: 0, arc: 0.8 },
};
const HOP = 0.11;

function pool<T>(n: number, make: () => T): T[] {
  return Array.from({ length: n }, make);
}
/** The one that has been there for the longest time makes room. */
function oldest<T extends { t: number }>(list: readonly T[]): T {
  let best = list[0]!;
  for (const x of list) if (x.t > best.t) best = x;
  return best;
}
const LONG = 99;

export function createWords(made: Made, ink: Ink, seats: Seats, foes: Foes): Words {
  const { world, fx, stage, calm } = made;
  const { atlas } = ink;
  const v = new Vector3();
  const text = (s: SeatId): Cell => atlas.word(made.w(`word.${s}`));
  const cells = Object.fromEntries((Object.keys(THROW) as SeatId[]).map((s) => [s, text(s)])) as Record<SeatId, Cell>;
  const shots = pool<Shot>(26, () => ({ on: false, seat: "windu", who: null, id: 0, from: new Vector3(), to: new Vector3(), t: 0, fly: 1, hold: 0, arc: 0, size: 1, spark: false, cell: atlas.spot, tilt: 0, landed: false }));
  const chains = pool<Chain>(3, () => ({ on: false, t: 0, n: 0, tick: -1, at: pool(8, () => new Vector3()), who: new Array<Show | null>(8).fill(null), hops: 0 }));
  const rings = pool<Ring>(30, () => ({ t: LONG, life: 1, x: 0, y: 0, z: 0, r: 1, tint: TINT.teal, from: THIN, fill: 0, strong: 1, wait: 0 }));
  const flares = pool<Flare>(22, () => ({ t: LONG, x: 0, y: 0, z: 0, size: 1, tint: TINT.teal, turn: 0 }));
  const nums = pool<Num>(18, () => ({ t: LONG, n: 0, sign: 10, x: 0, y: 0, z: 0, tint: TINT.gold, life: 0.9 }));
  const stamps = pool<Stamp>(12, () => ({ t: LONG, x: 0, y: 0, z: 0, size: 1, full: true, dry: false, tint: TINT.teal, tilt: 0, hits: 0, down: true }));
  const prints = pool<Print>(22, () => ({ t: LONG, x: 0, y: 0, z: 0, size: 1, turn: 0 }));
  const trails = pool<Trail>(20, () => ({ t: LONG, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0 }));
  const last = { x: 0, y: 0, z: 0, t: LONG, snow: LONG, breath: 0, count: 0 };
  const vote = { seats: [] as SeatId[], t: LONG, next: 0, all: false, burst: true, snow: 0 };
  /** How long the last word of each seat flies, and in which step it was thrown. */
  const flights: Partial<Record<By, { tick: number; seconds: number }>> = {};

  const aim = (s: Show, out: Vector3): Vector3 => out.set(s.x, s.y + s.tall * 0.62, s.z);
  function alive(): number {
    let n = 0;
    for (const s of shots) if (s.on && !s.spark) n++;
    for (const c of chains) if (c.on) n++;
    return n;
  }
  function shot(seat: SeatId, spark: boolean): Shot {
    let s = shots[0]!;
    for (const x of shots) {
      if (!x.on) {
        s = x;
        break;
      }
      if (x.t / (x.fly + x.hold) > s.t / (s.fly + s.hold)) s = x;
    }
    const n = THROW[seat];
    s.on = true;
    s.seat = seat;
    s.who = null;
    s.id = 0;
    s.t = 0;
    s.fly = n.fly;
    s.hold = spark ? 0 : n.hold;
    s.arc = calm ? 0 : n.arc;
    s.size = n.size;
    s.spark = spark;
    s.cell = cells[seat];
    s.tilt = (Math.random() - 0.5) * 0.3;
    s.landed = false;
    seats.mouth(seat, s.from);
    return s;
  }

  /** A word arrives. */
  function land(s: Shot): void {
    const { x, y, z } = s.to;
    const ground = world.heightAt(x, z);
    if (s.spark) return words.flare(x, y, z, 0.5, TINT.teal);
    switch (s.seat) {
      case "windu":
        words.flare(x, y, z, 1.9, TINT.teal);
        if (y - ground < 3) {
          words.ring(x, ground, z, 2.5, TINT.teal, 0.4, 0.86);
          fx.dust("snow", v.set(x, ground + 0.3, z), { count: 9, speed: 3.2 });
        }
        return;
      case "mothma":
        words.flare(x, y, z, 1.6, TINT.teal);
        words.ring(x, y - ground < 3 ? ground : y - 0.6, z, 2.9, TINT.teal, 0.5, 0.84, 0.35);
        words.ring(x, y - ground < 3 ? ground : y - 0.6, z, 1.7, TINT.white, 0.36, 0.9);
        fx.dust("snow", v.set(x, Math.max(ground + 0.3, y - 1), z), { count: 18, speed: 4, spread: 0.9 });
        return;
      case "mundi":
        words.flare(x, y, z, 1, TINT.gold);
        fx.dust("spark", v.set(x, y, z), { count: 4, color: PALETTE.amber, speed: 2.6 });
        return;
      default:
        words.flare(x, y, z, 0.8, TINT.teal);
    }
  }

  function drawShot(s: Shot, dt: number): void {
    s.t += dt;
    if (s.who && s.who.on && s.who.foe.id === s.id) aim(s.who, s.to);
    if (s.t >= s.fly && !s.landed) {
      s.landed = true;
      land(s);
    }
    const n = THROW[s.seat];
    if (s.t >= s.fly + s.hold) {
      s.on = false;
      return;
    }
    const k = s.fly ? clamp(s.t / s.fly) : 1;
    const e = s.seat === "mothma" ? k : k * k * 0.5 + k * 0.5;
    v.lerpVectors(s.from, s.to, e);
    v.y += Math.sin(e * Math.PI) * s.arc;
    const back = clamp((s.t - s.fly) / Math.max(0.01, s.hold));
    if (s.spark) {
      // A small bolt with a tail.
      const q = Math.max(0, e - 0.28);
      const bx = lerp(s.from.x, s.to.x, q);
      const by = lerp(s.from.y, s.to.y, q) + Math.sin(q * Math.PI) * s.arc;
      const bz = lerp(s.from.z, s.to.z, q);
      ink.line(bx, by, bz, v.x, v.y, v.z, ink.least(0.16, 2.6), TINT.teal, 0.95, 1.9);
      return;
    }
    let h = ink.word(n.size, n.px) * (0.45 + 0.55 * Math.min(1, k * 3));
    let squash = 1;
    let op = 1;
    switch (s.seat) {
      case "windu":
        h *= 0.75 + 0.45 * k;
        squash = s.landed ? 1 - Math.sin(back * Math.PI) * 0.34 : 1;
        op = 1 - back * back;
        break;
      case "mothma":
        // It hangs in the air for a moment, and then it sits down on them.
        h *= 0.7 + 0.4 * k;
        squash = s.landed ? 1 - 0.3 * Math.exp(-back * 4) * Math.cos(back * 14) : 1;
        op = back > 0.6 ? 1 - (back - 0.6) / 0.4 : 1;
        if (!s.landed) ink.ring(s.to.x, world.heightAt(s.to.x, s.to.z) + 0.12, s.to.z, lerp(3.4, 2.3, k), TINT.teal, 0.25 + k * 0.6, 0.93, 0.15);
        break;
      case "jocasta":
        // It stays over the head: everybody sees now who that is.
        if (s.landed) v.y += (s.who?.tall ?? 1) * 0.55 + 0.4;
        op = back > 0.7 ? 1 - (back - 0.7) / 0.3 : 1;
        break;
      case "mundi":
        squash = 1;
        op = 1 - back * back;
        break;
      default:
        op = 1 - back;
    }
    const spin = s.seat === "mundi" && !calm ? Math.max(0.16, Math.abs(Math.cos(k * Math.PI * 1.5 + Math.PI * 0.5))) : 1;
    ink.air(s.cell, v.x, v.y, v.z, h * squash, s.seat === "mundi" ? TINT.gold : TINT.teal, op, s.seat === "mundi" ? EDGE.gold : EDGE.teal, s.tilt * (s.landed ? 0.6 : 1 - k), (s.landed && s.seat === "mundi" ? 1 : spin) / squash);
  }

  function drawChain(c: Chain, dt: number): void {
    c.t += dt;
    for (let i = 1; i <= c.n; i++) {
      const s = c.who[i];
      if (s?.on) aim(s, c.at[i]!);
    }
    const first = THROW.yoda.fly;
    const now = c.t < first ? c.t / first : 1 + (c.t - first) / HOP;
    // The way that it has gone stays in the air for a moment.
    for (let i = 0; i < c.n; i++) {
      const a = c.at[i]!;
      const b = c.at[i + 1]!;
      const age = c.t - (i ? first + (i - 1) * HOP : 0);
      if (age <= 0) break;
      const op = 1 - clamp((age - 0.1) / 0.3);
      if (op <= 0) continue;
      const part = Math.min(1, now - i);
      let px = a.x;
      let py = a.y;
      let pz = a.z;
      for (let j = 1; j <= 4; j++) {
        const q = (j / 4) * part;
        const x = lerp(a.x, b.x, q);
        const y = lerp(a.y, b.y, q) + Math.sin(q * Math.PI) * 0.95;
        const z = lerp(a.z, b.z, q);
        ink.line(px, py, pz, x, y, z, ink.least(0.2, 3), TINT.teal, op * 0.85, 1.8);
        px = x;
        py = y;
        pz = z;
      }
    }
    const i = Math.min(c.n - 1, Math.floor(now));
    if (now < c.n) {
      const q = now - i;
      v.lerpVectors(c.at[i]!, c.at[i + 1]!, q);
      v.y += Math.sin(q * Math.PI) * 1.05 + 0.35;
      ink.air(cells.yoda, v.x, v.y, v.z, ink.word(THROW.yoda.size, THROW.yoda.px) * (1 + Math.sin(q * Math.PI) * 0.25), TINT.teal, 1, EDGE.teal, Math.sin(now * 3) * 0.16);
    }
    while (c.hops < Math.min(c.n, Math.floor(now))) {
      c.hops++;
      const b = c.at[c.hops]!;
      words.flare(b.x, b.y, b.z, 0.95, TINT.teal);
    }
    if (now > c.n + 3.5) c.on = false;
  }

  function drawStamp(s: Stamp, dt: number): void {
    s.t += dt;
    const slam = 0.06;
    const life = s.full ? 0.4 : 0.26;
    if (s.t >= slam && !s.down) {
      s.down = true;
      if (s.dry) return void fx.dust("smoke", v.set(s.x, s.y + 0.6, s.z), { count: 3, size: 0.5, life: 0.7 });
      const g = world.heightAt(s.x, s.z);
      if (s.full) {
        words.ring(s.x, s.y > g + 2 ? s.y - 0.4 : g, s.z, 1.9 + s.hits * 0.12 + s.size * 0.5, s.tint, 0.36, 0.84, s.hits ? 0.3 : 0);
        fx.dust("snow", v.set(s.x, s.y + 0.25, s.z), { count: s.hits ? 15 : 8, speed: 3.6, spread: 0.7, size: 0.36 });
        if (s.y < g + 2) print(s);
        if (s.hits > 1) stage.shake(Math.min(0.3, 0.12 + s.hits * 0.03));
      } else if (s.hits) words.ring(s.x, g, s.z, 1.1, s.tint, 0.22, 0.86);
    }
    if (s.t >= life) return;
    const k = clamp(s.t / slam);
    const after = clamp((s.t - slam) / (life - slam));
    const big = (1 + (1 - k * k) * (calm || ink.dim ? 0 : ink.big ? 0.4 : 0.7)) * (after > 0.6 ? 1 + (after - 0.6) * 0.5 : 1);
    const flat = after > 0 ? 1 - 0.36 * Math.exp(-after * 7) * Math.cos(after * 16) : 1;
    const op = (0.35 + 0.65 * k) * (after > 0.45 ? 1 - (after - 0.45) / 0.55 : 1) * (s.dry ? 0.55 : 1);
    const cell = s.full ? atlas.stamp : cells.windu;
    ink.air(cell, s.x, s.y + 0.95 + (1 - k) * 2.4 + (s.full ? 0 : after * 0.8), s.z, s.size * big * flat, s.dry ? TINT.gray : s.tint, op, s.tint === TINT.gold ? EDGE.gold : EDGE.teal, s.tilt + (s.dry ? after * 0.6 : 0), 1 / flat, 1, 1.25);
  }
  /** The NO stays in the snow. On the street it is only ink, and it wears off. */
  function print(s: Stamp): void {
    const street = s.z > STREET.z0 - 0.7 && s.z < STREET.z1 + 0.7;
    if (!street) {
      // On a slope the letters break. The garden is flat enough.
      if (last.snow < 1.1 || s.z > 9 || Math.abs(s.x) > 12) return;
      last.snow = 0;
      world.stamp(made.w("word.you"), s.x, s.z, -ink.yaw + s.tilt, 2.5);
      return;
    }
    // 2 prints on each other cannot be read. The new one takes the place of the one that lies there.
    const p = prints.find((q) => q.t < 7 && Math.hypot(q.x - s.x, q.z - s.z) < 3) ?? oldest(prints);
    p.t = 0;
    p.x = s.x;
    p.z = s.z;
    p.y = world.heightAt(s.x, s.z);
    p.size = 1.5;
    p.turn = s.tilt;
  }

  const words: Words = {
    burst: () => {},
    word(seat, foe, tick) {
      // Now all of them say the same word, and nobody talks into it.
      if (vote.t < LONG) return;
      const s = foes.of(foe);
      const [x, z] = LOTS[seats.of(seat).lot]!;
      const f = (flights[seat] ??= { tick: -1, seconds: 0 });
      if (seat === "yoda") {
        // All jumps of 1 word come in the same step.
        let c = chains.find((q) => q.on && q.tick === tick);
        if (!c) {
          c = chains.find((q) => !q.on) ?? oldest(chains);
          Object.assign(c, { on: true, t: 0, n: 0, tick, hops: 0 });
          seats.mouth("yoda", c.at[0]!);
          seats.speak("yoda", foe.x, foe.z);
        }
        if (c.n >= 7) return;
        c.n++;
        c.who[c.n] = s;
        if (s) aim(s, c.at[c.n]!);
        else c.at[c.n]!.set(foe.x, foe.y + 0.8, foe.z);
        f.tick = tick;
        f.seconds = THROW.yoda.fly + (c.n - 1) * HOP;
        return;
      }
      seats.speak(seat, foe.x, foe.z, seat === "quigon" ? 0.6 : 1);
      last.count++;
      // Qui-Gon speaks 5 times per second. Each 3rd time you can read it, and never more than the screen can bear.
      const spark = (ink.dim && alive() > 0) || (seat === "quigon" && last.count % 3 !== 0) || (alive() >= (ink.big ? 6 : 7) && seat !== "windu" && seat !== "mothma");
      if (spark && ink.dim) return;
      // While somebody can hit The Cloud, no word lies over his face.
      const q = shot(seat, spark || (foe.kind === "cloud" && foe.open));
      q.who = s;
      q.id = foe.id;
      if (s) aim(s, q.to);
      else q.to.set(foe.x, foe.y + 0.8, foe.z);
      const far = Math.hypot(foe.x - x, foe.z - z);
      if (seat === "mothma") q.arc *= clamp(far / 14, 0.45, 1) * (foe.y > 3 ? 0.35 : 1);
      f.tick = tick;
      f.seconds = q.fly;
    },
    breathe(g) {
      const s = g.seat("cilghal");
      if (!s) return;
      const [x, z] = LOTS[s.lot]!;
      seats.speak("cilghal", x, z + 1);
      words.ring(x, world.heightAt(x, z), z, g.range(s), TINT.ice, 0.95, 0.95, 0.2, 0.75);
      if (last.breath++ % 3) return;
      const q = shot("cilghal", false);
      const n = THROW.cilghal;
      q.from.set(x, q.from.y + 1.7, z);
      q.to.set(x, q.from.y + 1.5, z);
      q.arc = 0;
      q.fly = 0.9;
      q.size = n.size;
      q.tilt = 0;
      q.landed = true;
    },
    flight(by, foe, tick) {
      if (by === "you") return 0.06;
      if (by === "vote") return vote.t === LONG ? 0 : Math.max(0, vote.seats.length * VOTE.gap + VOTE.join + Math.hypot(foe.x - 1.5, foe.z - 7) / VOTE.ring - vote.t);
      const f = flights[by];
      return f && f.tick === tick ? f.seconds : 0;
    },
    no(x, z, at, full, hits, dry, mult, wide) {
      // Behind the first page a bot plays, much faster than anybody could: only each NO that has room is shown.
      if (ink.dim && last.t < 1.1) return;
      const who = at ? foes.of(at) : null;
      if (who && (full || who.foe.y < 3)) {
        x = who.x;
        z = who.z;
      }
      // The stamp on The Cloud goes to the plug, over his eyes.
      const face = full && !!who && who.foe.kind === "cloud";
      const y = face ? who.y + 1.9 * who.size : who && who.foe.y > 3 ? who.y : world.heightAt(x, z);
      const s = oldest(stamps);
      s.t = 0;
      s.x = x;
      s.y = y;
      s.z = z;
      s.full = full;
      s.dry = dry;
      s.hits = hits;
      s.down = false;
      s.tint = mult >= 5 ? TINT.gold : TINT.teal;
      s.tilt = (Math.random() - 0.5) * 0.34;
      s.size = full ? ink.word(1.75, 40) * (1 + wide * 0.18) * (1 + Math.min(0.24, mult * 0.024)) * (dry || face ? 0.7 : 1) : ink.least(0.72, 15);
      if (!full) {
        // A finger that wipes leaves a line of light.
        if (last.t < 0.35 && Math.hypot(x - last.x, z - last.z) < 6) {
          const q = oldest(trails);
          q.t = 0;
          q.ax = last.x;
          q.ay = last.y;
          q.az = last.z;
          q.bx = x;
          q.by = y + 0.5;
          q.bz = z;
        }
      }
      last.x = x;
      last.y = y + 0.5;
      last.z = z;
      last.t = 0;
    },
    points(n, sign, x, y, z, tint, life = 0.9) {
      if (foes.bare(x, z)) y += 3.2;
      // A whole crowd falls at once: then 1 number tells the sum. It jumps again with each new one.
      for (const q of nums)
        if (q.t < 0.4 && q.sign === sign && q.tint === tint && Math.hypot(q.x - x, q.z - z) < ink.least(3.6, 64)) {
          q.n += n;
          q.t = Math.min(q.t, 0.06);
          return;
        }
      const q = oldest(nums);
      q.t = 0;
      q.n = n;
      q.sign = sign;
      q.x = x;
      q.y = y;
      q.z = z;
      q.tint = tint;
      q.life = life;
    },
    ring(x, y, z, r, tint, life = 0.5, from = THIN, fill = 0, strong = 1, wait = 0) {
      // While the council votes, there is only its own ring.
      if (vote.t < LONG && r !== VOTE.far) return;
      const q = oldest(rings);
      q.t = 0;
      q.life = life;
      q.x = x;
      q.y = y;
      q.z = z;
      q.r = r;
      q.tint = tint;
      q.from = from;
      q.fill = fill;
      q.strong = strong;
      q.wait = wait;
    },
    flare(x, y, z, size, tint) {
      const q = oldest(flares);
      q.t = 0;
      q.x = x;
      q.y = y;
      q.z = z;
      q.size = size;
      q.tint = tint;
      q.turn = Math.random() * 6;
    },
    vote(list, all) {
      vote.seats = [...list];
      vote.t = LONG;
      vote.next = 0;
      vote.all = all;
      vote.burst = false;
      vote.snow = 0;
      if (!calm) for (const id of list) {
        const [x, z] = LOTS[seats.of(id).lot]!;
        seats.flash(id);
        words.ring(x, world.heightAt(x, z), z, 3.4, TINT.teal, 0.45, 0.9, 0.12, 0.7);
      }
      vote.t = 0;
    },
    draw(dt) {
      last.t += dt;
      last.snow += dt;
      for (const p of prints) {
        p.t += dt;
        if (p.t < 0.05 || p.t > 7) continue;
        ink.ground(atlas.stamp, p.x, p.y + 0.12, p.z, p.size, TINT.deep, 0.62 * (1 - p.t / 7), EDGE.night, p.turn, 1, 0.55, 0.75);
      }
      for (const r of rings) {
        if (r.wait > 0) {
          r.wait -= dt;
          continue;
        }
        if (r.t > r.life) {
          r.t += dt;
          continue;
        }
        r.t += dt;
        const k = clamp(r.t / r.life);
        ink.ring(r.x, r.y + 0.15, r.z, Math.max(0.05, r.r * (1 - (1 - k) ** 3)), r.tint, (1 - k) * (ink.dim ? 0.45 : ink.big ? 0.5 : 0.95) * r.strong, r.from, r.fill * (1 - k), 0, 0, 1.6);
      }
      for (const q of trails) {
        q.t += dt;
        if (q.t < 0.28) ink.line(q.ax, q.ay, q.az, q.bx, q.by, q.bz, ink.least(0.55, 9) * (1 - q.t / 0.28), TINT.teal, 0.95 * (1 - q.t / 0.28), 2);
      }
      for (const s of shots) if (s.on) drawShot(s, dt);
      for (const c of chains) if (c.on) drawChain(c, dt);
      for (const f of flares) {
        f.t += dt;
        if (f.t > 0.17 || ink.dim || vote.t < LONG) continue;
        const k = f.t / 0.17;
        const h = ink.word(1.5 * f.size, 17 * Math.min(1.4, f.size), 2.4) * (0.5 + 0.75 * Math.sqrt(k));
        ink.glow(f.x, f.y, f.z, h * 2.1, f.tint, 0.55 * (1 - k), true);
        ink.air(atlas.star, f.x, f.y, f.z, h, TINT.white, 1 - k * k, f.tint, f.turn, 1, 0.6, 1.3);
      }
      for (const s of stamps) if (s.t < 1) drawStamp(s, dt);
        else s.t += dt;
      for (const n of nums) {
        n.t += dt;
        if (n.t > n.life) continue;
        const k = n.t / n.life;
        const size = 12.5 + Math.min(21, Math.log10(Math.max(1, n.n) / 10 + 1) * 11);
        const pop = n.t < 0.12 ? 0.5 + (n.t / 0.12) * 0.75 : 1.25 - Math.min(0.25, (n.t - 0.12) * 2);
        ink.number(n.n, n.sign, n.x, n.y + 0.7 + (1 - (1 - k) ** 2) * (1.1 + size * ink.meters), n.z, size * ink.meters * 1.35 * pop, n.tint, k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35, n.tint === TINT.gold ? EDGE.gold : n.tint === TINT.red ? EDGE.red : EDGE.teal);
      }
      voting(dt);
    },
    reset() {
      for (const s of shots) s.on = false;
      for (const c of chains) c.on = false;
      for (const list of [rings, flares, nums, stamps, prints, trails]) for (const x of list) x.t = LONG;
      for (const r of rings) r.wait = 0;
      for (const k of Object.keys(flights)) delete flights[k as By];
      vote.t = last.t = last.snow = LONG;
      vote.next = 99;
      vote.burst = true;
    },
  };

  /** One after the other, and then all together. */
  function voting(dt: number): void {
    if (vote.t === LONG) return;
    vote.t += dt;
    const { seats: list, all } = vote;
    while (vote.next < list.length && vote.t >= vote.next * VOTE.gap) {
      const id = list[vote.next++]!;
      const [x, z] = LOTS[seats.of(id).lot]!;
      seats.no(id);
      fx.dust("snow", v.set(x, world.heightAt(x, z) + 0.2, z + 0.6), { count: 9, spread: 1, speed: 3.4, up: 3.6, size: 0.4 });
    }
    const total = list.length * VOTE.gap;
    const tint = all ? TINT.gold : TINT.teal;
    const edge = all ? EDGE.gold : EDGE.teal;
    const mid = world.heightAt(1.5, 13) + 2.2;
    // Their NO stands over each of them. Then all of them fly to the street and become 1.
    const join = clamp((vote.t - total) / VOTE.join);
    for (let i = 0; i < vote.next && join < 1; i++) {
      const [x, z] = LOTS[seats.of(list[i]!).lot]!;
      const k = clamp((vote.t - i * VOTE.gap) / 0.13);
      const e = calm ? 0 : join ** 3;
      const h = ink.least(1.5 + i * 0.1, 22 + i * 1.8) * (1 + 1.7 * (k - 1) ** 2 + 2.7 * (k - 1) ** 3) * (1 + e * 0.6);
      if (h > 0.02) ink.air(cells.windu, lerp(x, 1.5, e), lerp(world.heightAt(x, z) + 4.7 * seats.zoom, mid, e) + Math.sin(e * Math.PI) * 1.6, lerp(z, 13, e), h, tint, calm ? 1 - join : 1, edge, (i % 2 ? -1 : 1) * 0.07 * (1 - e));
    }
    const big = vote.t - total - VOTE.join;
    if (big < 0) return;
    if (!vote.burst) {
      vote.burst = true;
      const y = world.heightAt(1.5, 7);
      words.ring(1.5, y + 0.3, 7, VOTE.far, tint, VOTE.far / VOTE.ring + 0.35, 0.93, 0.1);
      stage.shake(all ? 0.45 : 0.35);
      fx.dust("glint", v.set(1.5, y + 1.5, 7), { count: all ? 90 : 40, spread: 2, speed: 12, up: 7, size: 0.4, color: all ? PALETTE.amber : PALETTE.teal });
      words.burst(all);
    }
    // The snow jumps where the ring runs.
    for (; vote.snow <= big && vote.snow * VOTE.ring < 17; vote.snow += VOTE.snow) {
      const r = 2 + vote.snow * VOTE.ring;
      const n = Math.round(5 + r * 0.5);
      for (let i = 0; i < n; i++) {
        const q = ((i + Math.random() * 0.6) / n) * Math.PI * 2;
        const x = 1.5 + Math.cos(q) * r;
        const z = 7 + Math.sin(q) * r;
        fx.dust("snow", v.set(x, world.heightAt(x, z) + 0.2, z), { count: all ? 2 : 1, spread: 0.7, speed: 2.2, up: 4.6, size: 0.5 });
      }
    }
    // 1 word for the whole street. It comes down like a stamp. The upper part of the screen belongs to the big line of the buttons.
    const stay = all ? 0.95 : 0.7;
    if (big < stay + 0.45) {
      const k = clamp(big / 0.16);
      const op = big > stay ? 1 - (big - stay) / 0.45 : 1;
      const flat = big > 0.16 && !calm ? 1 - 0.16 * Math.exp(-(big - 0.16) * 8) * Math.cos((big - 0.16) * 16) : 1;
      const h = ink.least(all ? 6.4 : 4.4, all ? 116 : 80) * (1 + (calm ? 0 : 0.5) * (1 - k) ** 2) * (1 + big * 0.08);
      if (all && !calm) {
        // 7 of 7: a golden light that stays as long as the word.
        ink.glow(1.5, 4, 9, 38, TINT.gold, 0.2 * k * op, true);
      }
      ink.air(cells.windu, 1.5, mid, 13, h * flat, tint, op, edge, -0.05, 1 / flat, 1, 1.12);
    } else vote.t = LONG;
  }
  return words;
}
