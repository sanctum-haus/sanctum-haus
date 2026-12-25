// The picture of the raid. The rules know numbers, this file makes them visible: it takes the news and hands them on to
// the seats, the foes, the words and the things that stand around. It also says what lies under a finger, and how fast
// the time runs. Each part has its own file: view-camera, view-seats, view-foes, view-words, view-props,
// view-pig, view-cables.
// All flat marks (rings, words, bars, light) go through view-ink: 2 draw calls for all of them.
import { Vector3 } from "three";
import { clamp, PALETTE } from "../kit";
import type { Made } from "../make";
import { GARDEN, GOOD, HOME, LOTS } from "../numbers";
import { CALM } from "../world";
import { DOOR, RENTED } from "./data.ts";
import type { RaidView, Under } from "./parts";
import { seen, type Raid } from "./sim.ts";
import type { Foe, FoeKind, News, SeatId, SeatState } from "./types.ts";
import { createUnits } from "./units";
import { createCables } from "./view-cables";
import { createEye } from "./view-camera";
import { createFoes, type Show } from "./view-foes";
import { Ink, TINT } from "./view-ink";
import { createPig } from "./view-pig";
import { createProps } from "./view-props";
import { createSeats } from "./view-seats";
import { createWords } from "./view-words";

/** So many seconds after the last plug only the camera, his last NO and the sun may speak. */
const FALL = 4;
/** Pixels. A finger is big, and nobody aims well while 20 of them run. */
const FINGER = { foe: 26, crystal: 24, cat: 26, seat: 8, lot: 46, rented: 6 } as const;
/** Seconds between 2 lines, and until somebody may say the same one again. must = a line that belongs to a joke of the rules. */
const LINE = { gap: 1.4, same: 15, must: 4 } as const;
/** Height of the letters of what they say, in meters. */
const LOUD: Partial<Record<FoeKind, number>> = { terms: 1.25, cloud: 1.35, truck: 0.95 };

export function createView(made: Made): RaidView {
  const { world, stage, lawn, fx, shouts, calm, w } = made;
  const { scene } = world;
  const units = createUnits(w);
  const ink = new Ink(w("word.you"), made.phone);
  scene.add(ink.group);
  const eye = createEye(made);
  const seats = createSeats(made, ink);
  const foes = createFoes(made, ink, units);
  const words = createWords(made, ink, seats, foes);
  const cables = createCables(made, ink, units, foes, words);
  foes.cables = cables;
  const pig = createPig(made, ink, units, foes, words);
  const props = createProps(made, ink, units, seats, foes, words, pig);
  const v = new Vector3();
  const a = new Vector3();
  const p = { x: 0, y: 0 };
  const q = { x: 0, y: 0 };
  const at = (x: number, z: number): number => world.heightAt(x, z);

  // ---------------------------------------------------------------- how fast the time runs
  const time = { stop: 0, slow: 0, since: 9 };
  /** It stands still for some hundredths. Only the first of many big hits may do that. */
  function freeze(seconds: number, must = false): void {
    if (calm || (time.since < 0.5 && !must)) return;
    time.stop = Math.max(time.stop, seconds);
    time.since = 0;
  }

  // ---------------------------------------------------------------- what they say
  const lines = new Map<string, number>();
  const last = { x: 0, z: 0, t: -99 };
  let quiet = 0;
  let now = 0;
  function say(key: string, x: number, y: number, z: number, size = 0.8, must = false, yours = false): void {
    if (foes.bare(x, z)) return;
    const since = now - (lines.get(key) ?? -99);
    if (must ? since < LINE.must : quiet > 0 || since < LINE.same) return;
    lines.set(key, now);
    const text = w(key);
    const high = ink.least(size, 11.5);
    // The line stays inside of the picture, also when its speaker has just come in.
    const { room } = eye;
    const wide = Math.max(0, room.wide - text.length * high * 0.29);
    x = clamp(x, room.x - wide, room.x + wide);
    // Two lines at the same time stand above each other.
    if (now - last.t < 1.7 && Math.abs(x - last.x) < 9 && Math.abs(z - last.z) < 5) y += high * 1.5;
    // Behind the first page, the title lies over the sky. Nobody shouts into it.
    if (eye.low && stage.toScreen(v.set(x, y + 2.4, z)).y < (made.room?.().top ?? 0)) return;
    Object.assign(last, { x, z, t: now });
    quiet = LINE.gap;
    shouts.rise(text, v.set(x, y, z), yours ? "yours" : "theirs", high / 1.38, size > 1 ? 2.1 : 1.6);
  }
  /** Your real grandma speaks in your color. The false one does that too, until somebody has seen her wheels. */
  const trusted = (s: Show): boolean => s.foe.kind === "friend" || (s.foe.kind === "phisher" && !s.foe.shown);
  /** Over his head. Only The Cloud hangs so high that his words stand below him: above him are the numbers of the page. */
  const speak = (s: Show, key: string, must = false): void => say(key, s.x, s.foe.kind === "cloud" ? s.y - 2.9 : s.y + s.tall + 0.5, s.z, LOUD[s.foe.kind] ?? 0.72, must, trusted(s));

  // ---------------------------------------------------------------- what somebody wants to build
  const wish = { seat: null as SeatId | null, lot: null as number | null, show: 0, last: "yoda" as SeatId };
  /** A circle on the snow tells how far a seat can be heard. It stays for a moment after the seat has landed. */
  const circle = { lot: -1, r: 0, left: 0, key: 0 };
  const probe: SeatState = { id: "yoda", lot: 0, level: 1, gold: 0, wait: 0, stun: 0, ad: 0 };
  /** The rules know how far each seat can be heard. */
  function reach(g: Raid, id: SeatId, level: number): number {
    probe.id = id;
    probe.level = level as SeatState["level"];
    return g.range(probe);
  }
  function range(lot: number, r: number): void {
    const key = r > 0 ? lot * 100 + r : 0;
    if (key === circle.key) return;
    circle.key = key;
    const [x, z] = LOTS[lot] ?? [0, 0];
    lawn.range(x, z, r);
  }
  let good = -1;
  /** The best place for this seat, or the nearest one that is still free. */
  function best(g: Raid, seat: SeatId): number {
    const [x, z] = LOTS[GOOD[seat]]!;
    let n = -1;
    let d = 1e9;
    for (let i = 0; i < LOTS.length; i++) {
      if (!g.fits(seat, i)) continue;
      const [px, pz] = LOTS[i]!;
      const q = (px - x) ** 2 + (pz - z) ** 2;
      if (q < d) {
        d = q;
        n = i;
      }
    }
    return n;
  }
  function drawWish(g: Raid, t: number, dt: number): void {
    wish.show += ((wish.seat ? 1 : 0) - wish.show) * Math.min(1, dt * 12);
    const { seat, lot } = wish;
    seats.wish(seat, lot);
    if (!seat) {
      circle.left -= dt;
      range(circle.lot, circle.left > 0 ? circle.r : 0);
      if (wish.show < 0.03) return;
    } else {
      wish.last = seat;
      good = best(g, seat);
      const spot = lot ?? good;
      const r = reach(g, seat, 1);
      range(spot, spot >= 0 ? r : 0);
      if (spot >= 0) ink.ground(ink.atlas.spot, LOTS[spot]![0], at(...LOTS[spot]!) + 0.1, LOTS[spot]![1], r * 2.1, TINT.deep, 0.16 * wish.show, TINT.deep, 0, 1, 0);
    }
    for (let i = 0; i < LOTS.length; i++) {
      if (!g.fits(wish.last, i)) continue;
      const [x, z] = LOTS[i]!;
      const y = at(x, z);
      const hot = i === lot;
      const hint = i === good && lot === null;
      const beat = 0.5 + 0.5 * Math.sin(t * 6 - i * 0.6);
      const r = Math.max(1.12, 17 * ink.meters) * (hot ? 1.2 : hint ? 1.12 + beat * 0.1 : 0.94 + beat * 0.08);
      const tint = hot || hint ? TINT.gold : TINT.teal;
      ink.ring(x, y + 0.14, z, r, tint, wish.show * (hot || hint ? 1 : 0.65 + beat * 0.3), hint ? 0.78 : 0.84, hot ? 0.7 : hint ? 0.5 : 0.22, 0, 0, hot ? 1.5 : hint ? 1.2 : 1.1);
      ink.glow(x, y + 0.4, z, r * 3.4, tint, wish.show * (hot || hint ? 0.4 : 0.14), true);
      if (!hot) ink.air(ink.atlas.arrow, x, y + 1.35 + Math.abs(Math.sin(t * 4 + i)) * 0.55, z, ink.least(hint ? 0.95 : 0.62, hint ? 17 : 11), tint, wish.show);
    }
  }

  // ---------------------------------------------------------------- crystals
  const gems = GARDEN.map(() => ({ on: false, k: 0, t: 9 }));
  function drawGarden(g: Raid, t: number, dt: number): void {
    const size = Math.max(1.3, (19 * ink.meters) / 0.72);
    for (let i = 0; i < GARDEN.length; i++) {
      const c = g.garden[i]!;
      const s = gems[i]!;
      s.t += dt;
      if (c.on !== s.on) {
        s.on = c.on;
        s.t = 0;
      }
      const grown = clamp(s.t / 0.5);
      s.k = c.on ? 1 + 2.7 * (grown - 1) ** 3 + 1.7 * (grown - 1) ** 2 : Math.max(0, s.k - dt * 9);
      const [x, z] = GARDEN[i]!;
      const y = at(x, z);
      lawn.crystal(i, x, y, z, s.k < 0.02 ? 0 : s.k * size);
      if (s.k < 0.02) continue;
      const beat = 0.5 + 0.5 * Math.sin(t * 3 + i * 1.9);
      ink.glow(x, y + 0.45 * size, z, (2 + beat * 0.5) * size, TINT.deep, 0.55 * s.k);
      // A glint wanders over it: "take me".
      const glint = (t * 0.5 + i * 0.31) % 1;
      if (glint < 0.16) ink.air(ink.atlas.star, x + 0.16 * size, y + 0.72 * size, z, ink.least(0.5, 10) * Math.sin((glint / 0.16) * Math.PI), TINT.white, 1, TINT.teal, glint * 9, 1, 0, 1.4);
    }
  }

  // ---------------------------------------------------------------- the news
  const S = {
    /** Cilghal reaches everybody in the same step: 1 ring is enough. */
    breath: -1,
    /** Who has just done it, so that the next news know where they come from. */
    bolt: null as Foe | null, boltTick: -1, traitor: false, pushed: false, jar: false, cleared: false, dawn: false, billed: false,
    suck: 9, sucker: null as Show | null, tapped: 0,
    /** Seconds until the camera looks at the sun. */
    look: 0,
    /** Seconds until the time runs slowly: everybody is in the air then. */
    hang: 0,
    /** The Cloud comes down, and the sun comes up. For so many seconds nothing else may flash and shake: together they can hurt somebody with epilepsy. */
    fall: 0,
  };
  const pan = { x: 0, z: 0 };
  /** Whom has this NO met? The rules only tell the place. */
  function met(x: number, z: number): Foe | null {
    let best: Foe | null = null;
    let d = 0.36;
    for (const s of foes.shows) {
      if (!s.on) continue;
      const f = s.foe;
      const n = (f.x - x) ** 2 + (f.z - z) ** 2;
      if (f.id === S.tapped && n < 9) return f;
      if (n < d) {
        d = n;
        best = f;
      }
    }
    return best;
  }
  /** The Cloud, as long as nobody has beaten him. */
  const hangs = (s: Show): boolean => s.on && s.foe.kind === "cloud" && s.foe.hp > 0;
  const isBoss = (k: FoeKind): boolean => k === "terms" || k === "cloud";

  function hit(n: Extract<News, { k: "hit" }>, g: Raid): void {
    const { foe, by } = n;
    foes.come(foe);
    const s = foes.of(foe)!;
    if (by === "cat") return foes.hurt(foe, props.pounce(s));
    if (by === "cilghal" && S.breath !== g.tick) {
      S.breath = g.tick;
      words.breathe(g);
    }
    if (by === "rented") props.shoot(s);
    foes.hurt(foe, words.flight(by, foe, g.tick));
    if (!n.weak) return;
    // The weak spot: 3 times as strong, and everybody must feel that.
    // At The Cloud it happens at the plug: his face shall show what he thinks of it.
    const y = s.y + s.tall * (foe.kind === "cloud" ? 1.25 : 0.55);
    words.flare(s.x, y, s.z, foe.kind === "cloud" ? 1.8 : 2.6, TINT.gold);
    words.ring(s.x, at(s.x, s.z), s.z, 4.6, TINT.gold, 0.5, 0.82, 0.3);
    fx.dust("spark", v.set(s.x, y, s.z), { count: 26, color: PALETTE.amber, speed: 7 });
    fx.paper(v.set(s.x, y, s.z), foe.kind === "terms" ? 10 : 0, 0.8);
    stage.shake(0.5);
    freeze(0.07, true);
  }

  /** The word has arrived, and somebody falls. */
  foes.fell = (s) => {
    const f = s.foe;
    pig.feed(s, raid!);
    const y = s.y;
    const mid = y + s.tall * 0.5;
    const mine = s.by === "you";
    const pay = Math.min(14, Math.round(s.pay / 3));
    if (pay > 0) fx.dust("glint", v.set(s.x, mid, s.z), { count: 2 + pay, color: PALETTE.amber, speed: 3.4, up: 5, spread: 0.4, size: 0.34 });
    switch (f.kind) {
      case "cookie":
        fx.dust("snow", v.set(s.x, y + 0.4, s.z), { count: mine ? 7 : 4, color: 0xb9763e, size: 0.26, speed: 3.4, up: 3 });
        if (mine) words.flare(s.x, mid, s.z, 0.55, TINT.gold);
        return;
      case "tracker":
      case "box":
        words.flare(s.x, mid, s.z, 1.05, mine ? TINT.gold : TINT.teal);
        fx.dust("spark", v.set(s.x, mid, s.z), { count: 5, color: 0xff8a7a });
        return;
      case "harvester":
        words.flare(s.x, mid, s.z, 2, TINT.gold);
        for (let i = 0; i < Math.min(5, f.loot); i++) fx.fly(a.set(s.x + (i - 2) * 0.4, mid, s.z).clone(), sled, { color: PALETTE.teal, seconds: 0.6 + i * 0.08, arc: 4, size: 0.5, done: props.bump });
        freeze(0.045);
        return;
      case "terms":
      case "cloud":
        words.flare(s.x, mid, s.z, 4, TINT.white);
        words.ring(s.x, at(s.x, s.z), s.z, 16, TINT.gold, 0.9, 0.88, 0.3);
        fx.dust("glint", v.set(s.x, mid, s.z), { count: 70, color: PALETTE.amber, speed: 10, up: 8, size: 0.42 });
        stage.shake(0.95);
        freeze(0.08, true);
        if (!calm) time.slow = 0.6;
        eye.lean(s.x, s.z, 0.8, 2.4);
        speak(s, `say.${f.kind}_down`, true);
        return;
      default:
        words.flare(s.x, mid, s.z, 1.9, mine ? TINT.gold : TINT.teal);
        words.ring(s.x, at(s.x, s.z), s.z, 2.6, mine ? TINT.gold : TINT.teal, 0.35, 0.84);
        fx.dust("spark", v.set(s.x, mid, s.z), { count: 10, color: PALETTE.amber, speed: 5 });
        freeze(0.045);
    }
  };
  foes.home = (_thing, late) => {
    const y = at(1.5, 3);
    words.ring(1.5, y, 3, late ? 4.4 : 3, late ? TINT.gold : TINT.teal, 0.5, 0.84, 0.35);
    words.flare(1.5, y + 1.6, 2.6, late ? 2.2 : 1.5, late ? TINT.gold : TINT.teal);
    fx.dust("glint", v.set(1.5, y + 1.6, 2.8), { count: late ? 30 : 12, color: late ? PALETTE.amber : PALETTE.teal });
  };
  words.burst = (all) => {
    freeze(all ? 0.08 : 0.06, true);
    if (!all) return;
    eye.lean(1.5, 9, 0.9, 1.3);
    // Not at once: the ring must arrive at the thieves together with the snow.
    S.hang = calm ? 0 : 0.34;
  };
  const sled = (): Vector3 => props.sledAt;

  let raid: Raid | null = null;
  function news(n: News, g: Raid): void {
    raid = g;
    switch (n.k) {
      case "wave":
        world.clearMarks();
        props.gnomes(3 * g.has("gnomes"));
        S.cleared = S.dawn = S.pushed = S.billed = false;
        return;
      case "come":
        foes.come(n.foe);
        if (isBoss(n.foe.kind)) {
          S.sucker = null;
          eye.lean(n.foe.x * 0.5, 13, 0.88, 2.6);
        }
        return;
      case "word":
        foes.come(n.foe);
        return words.word(n.seat, n.foe, g.tick);
      case "hit":
        return hit(n, g);
      case "down": {
        foes.come(n.foe);
        const wait = n.by === "cat" ? 0.28 : words.flight(n.by, n.foe, g.tick);
        return foes.fall(n.foe, wait, n.by, n.points, n.pay);
      }
      case "no": {
        const f = n.full ? met(n.x, n.z) : null;
        S.tapped = 0;
        words.no(n.x, n.z, f, n.full, n.hits, n.dry, g.mult, g.has("wide"));
        if (n.dry || !n.full) return;
        pan.x = n.x;
        pan.z = n.z;
        // The echo comes back, 0.4 seconds later and half as big.
        if (g.has("echo")) words.ring(n.x, at(n.x, n.z), n.z, 2.4, TINT.white, 0.35, 0.88, 0.2, 0.9, 0.4);
        return;
      }
      case "combo":
        words.ring(pan.x, at(pan.x, pan.z), pan.z, 3.6, TINT.gold, 0.5, 0.92);
        fx.dust("glint", v.set(pan.x, at(pan.x, pan.z) + 1, pan.z), { count: 6 + n.mult * 2, color: PALETTE.amber, up: 5 });
        return;
      case "theft": {
        foes.come(n.foe);
        foes.steal(n.foe, n.thing);
        // He was in the snow all the time, and he brings his own light.
        if (n.foe.yours) return;
        const s = foes.of(n.foe)!;
        words.flare(s.x, s.y + s.tall, s.z, 1.5, TINT.hot);
        words.ring(1.5, at(1.5, 3.2), 3.2, 2.8, TINT.hot, 0.6, 0.84, 0.3);
        if (n.foe.kind === "tracker") speak(s, "say.tracker_out");
        else if (n.foe.kind === "truck") speak(s, "say.truck_out");
        if (!isBoss(n.foe.kind)) stage.shake(0.16);
        return;
      }
      case "back":
        return back(n, g);
      case "lost": {
        const s = foes.things[n.thing]!.who;
        if (S.billed) {
          // The turret takes a thing when there are no crystals for it.
          fx.fly(new Vector3(DOOR[0], 1.6, DOOR[1]), () => a.set(RENTED[0], 2, RENTED[1]), { color: PALETTE.red, seconds: 0.8, arc: 3, size: 0.9 });
        } else if (s?.on) {
          words.flare(s.x, s.y + 1, s.z, 2, TINT.hot);
          words.ring(s.x, at(clamp(s.x, -19, 19), s.z), s.z, 3.4, TINT.hot, 0.5, 0.86, 0.3);
        }
        return foes.lost(n.thing, S.pushed);
      }
      case "bill":
        if (n.foe) bill(n.foe, n.n);
        return;
      case "eat": {
        const s = foes.of(n.foe);
        const [x, z] = GARDEN[n.i]!;
        fx.fly(new Vector3(x, at(x, z) + 0.5, z), () => (s?.on ? a.set(s.x, s.y + s.tall * 0.4, s.z) : a.set(n.foe.x, 1, n.foe.z)), { color: PALETTE.teal, seconds: 0.35, arc: 0.8, size: 0.6 });
        return;
      }
      case "crystal": {
        const [x, z] = GARDEN[n.i]!;
        const y = at(x, z) + 0.5;
        const mine = n.by === "you";
        fx.fly(new Vector3(x, y, z), sled, { color: PALETTE.teal, seconds: 0.45, arc: 3, size: mine ? 0.75 : 0.5, done: props.bump });
        if (!mine) return;
        fx.dust("glint", v.set(x, y, z), { count: 9, speed: 2.8 });
        words.points(n.n, 10, x, y, z, TINT.teal, 0.75);
        return;
      }
      case "built":
        seats.built(n.seat, n.lot);
        Object.assign(circle, { lot: n.lot, r: reach(g, n.seat, 1), left: 1.5 });
        return;
      case "up": {
        seats.up(n.seat, n.level, n.gold);
        Object.assign(circle, { lot: seats.of(n.seat).lot, r: reach(g, n.seat, n.level), left: 1.3 });
        return;
      }
      case "vote":
        return words.vote(n.seats, n.all);
      case "ad": {
        if (n.on) {
          const [x, z] = LOTS[seats.of(n.seat).lot]!;
          for (const s of foes.shows) if (s.on && s.foe.kind === "blimp" && Math.abs(s.x - x) < 3) fx.beam(new Vector3(s.x, s.y, s.z), new Vector3(x, at(x, z) + 3, z), PALETTE.red, 1.4, 0.25);
          say("say.blimp", x, at(x, z) + 6, z);
        }
        return seats.ad(n.seat, n.on);
      }
      case "stun":
        if (S.traitor) props.betray(n.seat);
        else if (S.bolt && S.boltTick === g.tick) {
          const s = foes.of(S.bolt);
          const [x, z] = LOTS[seats.of(n.seat).lot]!;
          if (s) props.bolt(s.x, s.y + 0.4, s.z, x, at(x, z) + 2.6, z);
          fx.dust("spark", v.set(x, at(x, z) + 2.6, z), { count: 18, color: 0xc9d8ff, speed: 6 });
          stage.shake(0.45);
        }
        S.traitor = false;
        return seats.shock(n.seat, n.ticks);
      case "shown": {
        const s = foes.of(n.foe);
        if (!s) return;
        words.flare(s.x, s.y + s.tall * 0.8, s.z, 1.7, TINT.gold);
        fx.dust("smoke", v.set(s.x, s.y + s.tall * 0.7, s.z), { count: 5, size: 0.7 });
        fx.dust("glint", v.set(s.x, s.y + s.tall * 0.7, s.z), { count: 10 });
        speak(s, "say.phisher_bare", true);
        return;
      }
      case "friend":
        return friend(n);
      case "renew": {
        const s = foes.of(n.foe);
        if (s) speak(s, "say.renew", true);
        return;
      }
      case "outage":
        stage.shake(n.on ? 0.35 : 0.2);
        if (n.on) for (const s of g.seats) words.ring(LOTS[s.lot]![0], at(...LOTS[s.lot]!), LOTS[s.lot]![1], 3.6, TINT.teal, 0.8, 0.9, 0.25, 1, 0.3);
        return;
      case "cat":
        S.pushed = n.step === "push";
        return props.cat(n.step);
      case "gnome":
        return props.trip(n.foe);
      case "boss":
        return boss(n.foe, n.step, g);
      case "rent":
        S.traitor = n.step === "traitor";
        S.billed = n.step === "bill";
        return n.step === "traitor" ? undefined : props.rent(n.step);
      case "pig":
        return pig.news(n.step, n.n, g.foes.find((f) => f.carry.length && f.mode === "gone")?.x ?? -15);
      case "jar":
        S.jar = n.step === "used";
        props.jar(n.step);
        return;
      case "last":
        words.ring(1.5, at(1.5, 3), 3, 7, TINT.hot, 0.8, 0.93, 0.18);
        if (!calm) stage.shake(0.12);
        return;
      case "clear":
        S.cleared = true;
        words.ring(1.5, at(1.5, 3), 3, n.perfect ? 13 : 9, n.perfect ? TINT.gold : TINT.teal, 1.1, 0.95, 0.12);
        fx.dust("glint", v.set(1.5, 6, 1), { count: n.perfect ? 70 : 26, spread: 4, speed: 5, up: 6, color: n.perfect ? PALETTE.amber : PALETTE.teal, life: 1.6 });
        return;
      case "dawn":
        S.dawn = true;
        props.sunrise();
        // The camera looks up while he still falls. Who wants calm sees the light from where he is.
        S.look = calm ? 0 : 0.6;
        return;
      case "over":
        if (n.why === "empty") {
          stage.shake(0.7);
          eye.lean(1.5, 4, 0.86, 6);
        }
    }
  }

  function back(n: Extract<News, { k: "back" }>, g: Raid): void {
    if (n.foe) {
      foes.come(n.foe);
      const s = foes.of(n.foe)!;
      foes.back(n.thing, n.foe, n.late, null, Math.max(0, s.due));
      if (n.late) {
        // In the last meters. This is the moment that they tell somebody about.
        words.flare(s.x, s.y + s.tall, s.z, 2.6, TINT.gold);
        freeze(0.06);
      }
      return;
    }
    // Nobody has carried it: a jar, a robot, a sunrise has brought it.
    const by: SeatId = S.cleared && g.seat("cilghal")?.level === 3 ? "cilghal" : "quigon";
    if (S.jar) a.set(4.5, 2, 1.7);
    else if (S.dawn) a.set(4 - n.thing, 15, -6);
    else if (g.seat(by)) seats.mouth(by, a);
    else a.set(1.5, 12, 4);
    foes.back(n.thing, null, false, a, (n.thing % 5) * 0.12);
  }
  function bill(foe: Foe, n: number): void {
    foes.come(foe);
    const s = foes.of(foe)!;
    if (n) words.points(n, 11, s.x, s.y + s.tall, s.z, TINT.red, 1);
    if (foe.kind !== "truck") {
      foes.door(foe);
      return fx.dust("spark", v.set(s.x, s.y + 0.8, s.z), { count: 5, color: 0xff5164 });
    }
    // The crystals of your toboggan fly to him. He gives you paper for them.
    fx.paper(v.set(s.x, s.y + 1.6, s.z), 5, 0.6);
    for (let i = 0; i < 2; i++) fx.fly(new Vector3(HOME[0] + i * 0.3, at(...HOME) + 0.9, HOME[1]), () => a.set(s.on ? s.x : foe.x, s.on ? s.y + s.tall * 0.6 : 1, s.on ? s.z : foe.z), { color: PALETTE.red, seconds: 0.55 + i * 0.12, arc: 3.4, size: 0.55 });
    speak(s, "say.truck");
  }
  function friend(n: Extract<News, { k: "friend" }>): void {
    foes.come(n.foe);
    const s = foes.of(n.foe)!;
    const y = s.y + s.tall;
    if (n.how === "hurt") {
      foes.shame(n.foe);
      speak(s, "say.friend_hurt", true);
      fx.dust("drop", v.set(s.x, y, s.z), { count: 6, color: 0x9fd8ff, size: 0.18 });
      return;
    }
    foes.door(n.foe);
    words.flare(s.x, y, s.z, 1.6, TINT.gold);
    fx.dust("glint", v.set(s.x, y, s.z), { count: 26, color: PALETTE.amber, up: 5 });
    if (n.thing >= 0) foes.back(n.thing, n.foe, false, null);
    // Beside her, because her own words stand over her head.
    else words.points(n.n, 10, s.x + 2.2, y, s.z, TINT.gold, 1.1);
  }
  function boss(foe: Foe, step: Extract<News, { k: "boss" }>["step"], g: Raid): void {
    foes.come(foe);
    const s = foes.of(foe)!;
    // Who sleeps says nothing.
    const say = (key: string) => void (foe.shield > g.tick || speak(s, `say.${foe.kind}_${key}`, step !== "boxes" || now - (lines.get("say.terms_boxes") ?? -99) > 12));
    switch (step) {
      case "open":
        words.ring(s.x, at(s.x, s.z), s.z, 5, TINT.gold, 0.6, 0.86, 0.2);
        fx.dust("glint", v.set(s.x, s.y + s.tall * 0.6, s.z), { count: 16, color: PALETTE.amber });
        return;
      case "boxes":
        fx.paper(v.set(s.x, s.y + s.tall * 0.8, s.z), 16, 1);
        stage.shake(0.3);
        return say("boxes");
      case "rain":
        for (let i = 0; i < 6; i++) fx.dust("drop", v.set(s.x + (i - 2.5) * 0.8, s.y - 0.3, s.z), { count: 3, color: 0xb9763e, up: -4, speed: 1.4, size: 0.3 });
        return say("rain");
      case "bolt":
        S.bolt = foe;
        S.boltTick = g.tick;
        return say("bolt");
      case "suck":
        S.suck = 0;
        S.sucker = s;
        fx.dust("snow", v.set(1.5, 7.4, -2), { count: 24, up: 7, speed: 3, spread: 1.4 });
        return say("suck");
      case "plug":
        if (!foe.plugs) {
          S.fall = FALL;
          stage.steady = true;
        }
        cables.pull();
        speak(s, foe.plugs ? "say.cloud_plug" : "say.cloud_down", true);
        return;
      case "back":
        // He is there again, and he has learned nothing.
        words.flare(s.x, s.y + 0.6, s.z + 1.5, 2.6, TINT.bolt);
        words.ring(s.x, at(s.x, s.z), s.z, 8, TINT.bolt, 0.6, 0.9, 0.2);
        return say("back");
      case "angry":
        stage.shake(0.7);
        words.ring(s.x, at(s.x, s.z), s.z, 14, TINT.hot, 0.9, 0.9, 0.3);
        return say("angry");
    }
  }

  /** Light that pulls things out of your roof. */
  function drawSuck(t: number, dt: number): void {
    S.suck += dt;
    const s = S.sucker;
    if (S.suck > 1.1 || !s?.on) return;
    const op = Math.sin(clamp(S.suck / 1.1) * Math.PI);
    ink.line(1.5, 5, -1.5, s.x, s.y, s.z, 3.4, TINT.bolt, op * 0.4, 1.4);
    ink.line(1.5, 5, -1.5, s.x, s.y, s.z, 1.1, TINT.white, op * 0.6, 1.6);
    for (let i = 0; i < 4; i++) {
      const k = (t * 1.6 + i / 4) % 1;
      const k2 = 1 - k;
      ink.hoop(1.5 * k2 + s.x * k, 5 * k2 + s.y * k, -1.5 * k2 + s.z * k, 1.7 - k * 0.7, TINT.bolt, op * 0.8, 0.86);
    }
  }
  /** Each one says 1 line when it walks into the picture. */
  function drawLines(dt: number): void {
    quiet -= dt;
    for (const s of foes.shows) {
      if (!s.on || s.said || Math.abs(s.x) > 12.4) continue;
      s.said = true;
      const { kind } = s.foe;
      if (kind === "cookie" || kind === "box" || s.foe.stun > 0) continue;
      speak(s, `say.${kind}`, isBoss(kind) || kind === "friend" || kind === "phisher");
    }
  }

  // ---------------------------------------------------------------- what lies under a finger
  const U: Under = { x: 0, z: 0, foe: 0, seat: null, lot: null, crystal: null, cat: false, rented: false };
  /** Pixels from the finger to something that stands there: from its foot to its head, r meters wide. */
  function near(x: number, y: number, px: number, py: number, pz: number, high: number, r: number): number {
    stage.toScreen(v.set(px, py, pz), p);
    stage.toScreen(v.set(px, py + high, pz), q);
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const k = clamp(((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy || 1));
    return Math.hypot(x - p.x - dx * k, y - p.y - dy * k) - r / ink.meters;
  }
  function ground(x: number, y: number): void {
    const { camera } = stage;
    v.set((x / eye.size.x) * 2 - 1, 1 - (y / eye.size.y) * 2, 0.5).unproject(camera).sub(camera.position);
    const { x: cx, y: cy, z: cz } = camera.position;
    let k = -cy / Math.min(-1e-4, v.y);
    // Once more with the height of the snow at that place.
    k = (at(clamp(cx + v.x * k, -20, 20), clamp(cz + v.z * k, -20, 20)) - cy) / Math.min(-1e-4, v.y);
    U.x = cx + v.x * k;
    U.z = cz + v.z * k;
  }
  function under(x: number, y: number, g: Raid): Under {
    ground(x, y);
    U.foe = 0;
    U.seat = U.lot = U.crystal = null;
    U.cat = U.rented = false;
    let best = 1e9;
    for (const s of foes.shows) {
      const f = s.foe;
      if (!s.on || f.mode === "gone" || !seen(f)) continue;
      const boss = isBoss(f.kind);
      const wide = (s.unit?.radius ?? units.swarm[s.swarm!].radius) * s.size * 0.8;
      const d = near(x, y, s.x, s.y, s.z, s.tall, wide);
      if (d > FINGER.foe) continue;
      // Who carries your things comes first. Your real grandma comes last: nobody wants to hit her by accident.
      const n = Math.max(0, d) + (d + wide / ink.meters) * 0.15 + (boss ? 7 : 0) + (f.kind === "friend" ? 13 : 0) - (f.mode === "flee" && f.carry.length ? 10 : 0);
      if (n >= best) continue;
      best = n;
      U.foe = f.id;
      U.x = f.x;
      U.z = f.z;
    }
    let d: number = FINGER.crystal;
    for (let i = 0; i < GARDEN.length; i++) {
      if (!g.garden[i]!.on) continue;
      const [cx, cz] = GARDEN[i]!;
      const n = near(x, y, cx, at(cx, cz), cz, 0.9, 0.2);
      if (n < d) {
        d = n;
        U.crystal = i;
      }
    }
    const { paw } = props;
    U.cat = !!paw && near(x, y, paw.x, paw.y - 3.4, paw.z, 5.4, 1.5) < FINGER.cat;
    d = FINGER.seat;
    for (const s of g.seats) {
      const [sx, sz] = LOTS[s.lot]!;
      const n = near(x, y, sx, at(sx, sz), sz, 3.2 * seats.zoom, 0.95 * seats.zoom);
      if (n < d) {
        d = n;
        U.seat = s.id;
      }
    }
    // Beside a seat a place counts only when the finger is really on it.
    d = U.seat ? FINGER.lot * 0.45 : FINGER.lot;
    for (let i = 0; wish.seat && i < LOTS.length; i++) {
      if (!g.fits(wish.seat, i)) continue;
      const [sx, sz] = LOTS[i]!;
      const n = near(x, y, sx, at(sx, sz), sz, 1, 0);
      if (n < d) {
        d = n;
        U.lot = i;
      }
    }
    S.tapped = U.foe;
    U.rented = g.rent.on && near(x, y, RENTED[0], at(RENTED[0], RENTED[1]), RENTED[1], 4, 1) < FINGER.rented;
    return U;
  }

  const view: RaidView & { free(): void } = {
    get tempo() {
      return time.stop > 0 ? 0 : time.slow > 0 ? 0.3 : 1;
    },
    draw(g, k, t, dt) {
      now = t;
      const slow = dt * view.tempo;
      time.since += dt;
      if (time.stop > 0) time.stop -= dt;
      else if (time.slow > 0) time.slow -= dt;
      if (S.look > 0 && (S.look -= dt) <= 0 && g.phase === "pick") eye.dawn(true);
      if (S.hang > 0 && (S.hang -= dt) <= 0) time.slow = 0.55;
      eye.update(dt, g.phase);
      // On a small screen everybody is drawn a little bigger. A finger must be able to meet a tracker.
      foes.zoom = clamp(eye.meters / 0.046, 1, 1.8);
      seats.zoom = 1 + (foes.zoom - 1) * 0.28;
      ink.begin(stage.camera, eye.meters);
      if (S.fall > 0 && (S.fall -= dt) <= 0) stage.steady = eye.low;
      ink.dim = eye.low || S.fall > 0;
      drawWish(g, t, dt);
      drawGarden(g, t, dt);
      props.draw(g, t, dt);
      seats.draw(g, t, dt, props.flood);
      foes.draw(g, k, t, slow);
      cables.draw(foes.shows.find(hangs) ?? null, g.tick, t, slow);
      pig.draw(g, t, slow);
      drawSuck(t, dt);
      drawLines(dt);
      words.draw(dt);
      ink.end();
    },
    news,
    under,
    aim(seat, lot) {
      wish.seat = seat;
      wish.lot = seat ? lot : null;
    },
    screen: (x, y, z) => stage.toScreen(v.set(x, y, z)),
    low() {
      eye.low = stage.steady = true;
      eye.update(0, "wave");
      // The battle has begun long ago. So The Cloud does not say hello.
      lines.set("say.cloud", made.clock.t);
    },
    reset() {
      Object.assign(wish, { seat: null, lot: null, show: 0 });
      Object.assign(circle, { lot: -1, r: 0, left: 0, key: 0 });
      Object.assign(time, { stop: 0, slow: 0, since: 9 });
      Object.assign(S, { breath: -1, bolt: null, boltTick: -1, traitor: false, pushed: false, jar: false, cleared: false, dawn: false, billed: false, suck: 9, sucker: null, tapped: 0, look: 0, hang: 0, fall: 0 });
      stage.steady = false;
      lines.clear();
      last.t = -99;
      quiet = 0;
      foes.reset();
      words.reset();
      seats.reset();
      props.reset();
      pig.reset();
      cables.reset();
      fx.clear();
      shouts.clear();
      lawn.range(0, 0, 0);
      GARDEN.forEach((_, i) => {
        Object.assign(gems[i]!, { on: false, k: 0, t: 9 });
        lawn.crystal(i, 0, 0, 0, 0);
      });
      world.clearMarks();
      Object.assign(world.mood, CALM);
      ink.begin(stage.camera, eye.meters);
      ink.end();
      eye.reset();
    },
    samples: () => units.samples(),
    free: () => units.free(),
  };
  return view;
}
