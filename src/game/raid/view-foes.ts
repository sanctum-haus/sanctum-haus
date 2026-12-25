// Everybody who comes for your things: how they walk, how a hit shows, what they carry, and how they fall.
// The rules know only 20 moments per second, and they forget a foe at once when it is beaten. The picture needs more:
// it moves smoothly between 2 steps, and a beaten foe stands until the word that beats it has arrived.
import { Vector3, type Object3D } from "three";
import { clamp, lerp } from "../kit";
import type { Made } from "../make";
import type { SwarmKind, Unit, Units } from "./parts";
import type { CloudPose } from "./models/foes";
import { WAY, type Raid } from "./sim.ts";
import { DOORSTEP, EDGE } from "./data.ts";
import { THINGS, TICKS, type By, type Foe, type FoeKind } from "./types.ts";
import { EDGE as RIM, Ink, TINT } from "./view-ink";

const enum End {
  None,
  /** Beaten. */
  Fall,
  /** It went through your door. */
  Door,
  /** Your real grandma walks home. You have said NO to her. */
  Shame,
}
export interface Show {
  foe: Foe;
  on: boolean;
  unit: Unit | null;
  swarm: SwarmKind | null;
  /** Where it is in the picture. */
  x: number;
  y: number;
  z: number;
  turn: number;
  /** Size of the model in this picture, and its height with that. */
  size: number;
  tall: number;
  age: number;
  /** Where it stood at first. */
  sx: number;
  sz: number;
  /** The last goal, and how far the picture is behind it after a push. */
  tx: number;
  tz: number;
  ox: number;
  oz: number;
  vx: number;
  vz: number;
  speed: number;
  awake: number;
  act: number;
  /** Seconds since the last hit, and until the next one lands. */
  hit: number;
  due: number;
  bar: number;
  /** How much the bar showed a moment ago. */
  was: number;
  left: number;
  end: End;
  /** Seconds until the end begins, and since then. */
  wait: number;
  gone: number;
  step: number;
  spin: number;
  by: By;
  points: number;
  pay: number;
  /** It has said its line. */
  said: boolean;
  /** It is still in the deep snow at the end of the street. */
  deep: boolean;
  /** It comes out of the sky or out of a pocket: meters at the start. */
  drop: number;
}
interface Thing {
  model: Object3D;
  state: "home" | "out" | "back" | "sunk";
  t: number;
  wait: number;
  who: Show | null;
  from: Vector3;
  late: boolean;
  /** Which one of several on the same back. */
  n: number;
}
export interface Foes {
  readonly shows: readonly Show[];
  readonly things: readonly Thing[];
  draw(g: Raid, k: number, t: number, dt: number): void;
  of(f: Foe): Show | null;
  /** Somebody can hit The Cloud now, and he hangs here: no word may lie over his face. */
  bare(x: number, z: number): boolean;
  come(f: Foe): void;
  /** Something hits it, in so many seconds. */
  hurt(f: Foe, wait: number): void;
  fall(f: Foe, wait: number, by: By, points: number, pay: number): void;
  door(f: Foe): void;
  shame(f: Foe): void;
  steal(f: Foe, thing: number): void;
  /** from = where it comes from when nobody has carried it. */
  back(thing: number, f: Foe | null, late: boolean, from: Vector3 | null, wait?: number): void;
  lost(thing: number, drowned: boolean): void;
  /** Called when the word has arrived and somebody falls. */
  fell: (s: Show) => void;
  /** A thing is home again. */
  home: (thing: number, late: boolean) => void;
  zoom: number;
  /** What The Cloud hangs on: the middle of a ring around the plug that somebody can pull now, and how far he leans. */
  cables: { spot(out: Vector3, r: number): boolean; readonly lean: number };
  reset(): void;
}

/** How wide the bar is, in meters. 0 = no bar: a cookie breaks at once, and a boss has his bar at the top of the screen. */
const BAR: Record<FoeKind, number> = { cookie: 0, box: 0, friend: 0, tracker: 1.1, phisher: 1.3, truck: 2, harvester: 2.2, blimp: 2.2, hiker: 1.7, terms: 0, cloud: 0 };
/** Small ones are drawn bigger on a small screen. */
const GROW: Record<FoeKind, number> = { cookie: 1, box: 0.9, tracker: 1, phisher: 0.8, friend: 0.8, hiker: 0.7, truck: 0.4, harvester: 0.4, blimp: 0.3, terms: 0.15, cloud: 0 };
/** These take 1 thing at the door. The others have something else to do there. */
const GRABS: Partial<Record<FoeKind, true>> = { tracker: true, phisher: true, hiker: true };
const LIFE: Record<FoeKind, number> = { cookie: 0.2, box: 0.45, tracker: 0.62, phisher: 1, friend: 1.9, hiker: 1.2, truck: 1.7, harvester: 1.5, blimp: 1.5, terms: 2.8, cloud: 3.4 };
/** Meters before the end of the way. There they come up out of the snow. */
const DEEP = 1.7;
/** The thief that belongs to the player alone. He jumps out of the snow, looks at you, and only then he runs. Seconds: until he is up, until he runs, until he is where the rules have him. */
const POP = { up: 0.13, look: 0.36, run: 0.8 } as const;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const bounce = (k: number): number => (k < 0.62 ? (k / 0.62) ** 2 : 1 - Math.sin(((k - 0.62) / 0.38) * Math.PI) * 0.12);

export function createFoes(made: Made, ink: Ink, units: Units): Foes {
  const { world, fx, stage, calm } = made;
  const { scene } = world;
  const what = made.w("word.empty");
  const swarms = Object.values(units.swarm);
  for (const s of swarms) scene.add(s.root);
  const shows: Show[] = [];
  const byId = new Map<number, Show>();
  const v = new Vector3();
  const pose: CloudPose = { speed: 0, awake: 1, act: 0, health: 1, hit: 9, flee: false, bare: false };
  const things: Thing[] = THINGS.map((id) => {
    const model = units.thing(id);
    model.visible = false;
    scene.add(model);
    return { model, state: "home", t: 0, wait: 0, who: null, from: new Vector3(), late: false, n: 0 };
  });

  function take(f: Foe): Show {
    let s = shows.find((q) => !q.on);
    if (!s) shows.push((s = { foe: f } as Show));
    const swarm = f.kind === "cookie" || f.kind === "tracker" || f.kind === "box" ? f.kind : null;
    Object.assign(s, {
      foe: f, on: true, unit: swarm ? null : units.take(f.kind as Parameters<Units["take"]>[0]), swarm, x: f.x, y: 0, z: f.z, turn: Math.atan2(f.dx, f.dz), size: 1, tall: 1, age: 0, sx: f.x, sz: f.z, tx: f.x, tz: f.z, ox: 0, oz: 0, vx: 0, vz: 0,
      speed: 0, awake: 1, act: 0, hit: 9, due: -1, bar: 0, was: 1, left: 1, end: End.None, wait: 0, gone: 0, step: 0, spin: (f.id * 0.618) % 1, by: "you", points: 0, pay: 0, said: false, deep: false, drop: f.way > 1 && f.kind === "cookie" ? 7 : f.way > 1 && f.kind === "box" ? 2.4 : 0,
    } satisfies Show);
    if (s.unit) scene.add(s.unit.root);
    byId.set(f.id, s);
    if (f.yours) {
      const at = v.set(f.x, world.heightAt(f.x, f.z) + 0.2, f.z);
      fx.dust("snow", at, { count: 34, spread: 0.7, speed: 3.6, up: 6, size: 0.46 });
      fx.ring(at, 3, 0xffc24d, 0.5);
    }
    return s;
  }
  function free(s: Show): void {
    s.on = false;
    if (byId.get(s.foe.id) === s) byId.delete(s.foe.id);
    if (!s.unit) return;
    const { root } = s.unit;
    root.removeFromParent();
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    root.scale.setScalar(1);
    units.give(s.foe.kind as Parameters<Units["give"]>[0], s.unit);
    s.unit = null;
  }

  // ---------------------------------------------------------------- walking

  function walk(s: Show, k: number, dt: number, still: boolean): void {
    const f = s.foe;
    const gx = lerp(f.px, f.x, k);
    const gz = lerp(f.pz, f.z, k);
    const dx = gx - s.tx;
    const dz = gz - s.tz;
    s.tx = gx;
    s.tz = gz;
    const d = Math.sqrt(dx * dx + dz * dz);
    // A push moves it 1 meter in 1 step. The picture is quick, but it does not jump.
    if (d > 0.12 + 14 * dt) {
      s.ox -= dx;
      s.oz -= dz;
    } else if (dt > 0) {
      const q = Math.min(1, dt * 10);
      s.vx += (dx / dt - s.vx) * q;
      s.vz += (dz / dt - s.vz) * q;
    }
    const rest = Math.exp(-dt * 13);
    s.ox *= rest;
    s.oz *= rest;
    s.x = gx + s.ox;
    s.z = gz + s.oz;
    if (f.yours && s.age < POP.run) {
      const far = clamp((s.age - POP.look) / (POP.run - POP.look));
      s.x = lerp(s.sx, s.x, far * far * (3 - 2 * far));
      s.z = lerp(s.sz, s.z, far * far * (3 - 2 * far));
      if (s.age < POP.look) {
        s.turn = ink.yaw;
        s.speed = 0;
        return;
      }
    }
    s.speed = still ? 0 : Math.sqrt(s.vx * s.vx + s.vz * s.vz);
    const goal = Math.atan2(f.dx, f.dz);
    if (f.kind !== "cloud") s.turn += wrap(goal - s.turn) * Math.min(1, dt * 9);
    else s.turn += wrap(ink.yaw * 0.7 + f.dx * 0.25 - s.turn) * Math.min(1, dt * 2);
  }

  /** At the end of their way they come up out of the deep snow, and there they dive into it again. 0 = nobody sees it. */
  const rise = (s: Show): number => {
    const k = clamp((EDGE - Math.abs(s.x)) / DEEP);
    return k * k * (3 - 2 * k);
  };
  /** The snow flies when somebody comes up or dives. */
  function dig(s: Show): void {
    const near = Math.abs(s.x) > EDGE - DEEP;
    if (near === s.deep) return;
    s.deep = near;
    if (s.foe.y > 3) return fx.dust("smoke", v.set(s.x, s.y + 1, s.z), { count: 5, color: 0xb9c6f0 });
    fx.dust("snow", v.set(s.x, world.heightAt(s.x, s.z) + 0.3, s.z), { count: s.unit ? 14 : 5, spread: s.unit ? 0.9 : 0.4, speed: 2.6 });
  }

  // ---------------------------------------------------------------- falling

  /** Puts a beaten one in its pose. true = nobody sees it any more. */
  function falling(s: Show, t: number, dt: number): boolean {
    const f = s.foe;
    const q = s.gone;
    const life = LIFE[f.kind];
    const y0 = world.heightAt(s.x, s.z);
    const melt = clamp((q - life * 0.62) / (life * 0.38));
    pose.speed = 0;
    pose.awake = 0;
    pose.act = 0;
    pose.health = 0;
    pose.hit = q;
    pose.flee = false;
    pose.bare = f.kind === "truck" ? f.renewed : true;
    pose.gray = 0;
    if (s.end === End.Door) {
      // In through the door, or a bite and gone.
      const k = clamp(q / 0.28);
      s.y = y0 + Math.sin(k * Math.PI) * 0.5;
      pose.hit = 9;
      pose.health = 1;
      place(s, t, dt, 1 - k * k, 1, 0, 0, s.turn);
      return k >= 1;
    }
    if (s.end === End.Shame) {
      // She goes home, slowly. Somebody said NO to a cake.
      const k = clamp(q / life);
      pose.awake = 1;
      pose.health = 1;
      pose.hit = 9;
      pose.speed = 1.3;
      const back = wrap(Math.atan2(-f.dx, -f.dz) - s.turn);
      s.turn += back * Math.min(1, dt * 5);
      s.x += Math.sin(s.turn) * 1.3 * dt;
      s.z += Math.cos(s.turn) * 1.3 * dt;
      s.y = y0;
      place(s, t, dt, 1 - clamp((k - 0.8) / 0.2), 0.94, 0.16, 0, s.turn);
      const c = ink.atlas.spot;
      ink.air(c, s.x, s.y + s.tall + 0.9, s.z, 1.5, TINT.gray, 0.75, RIM.night, 0, 1.5, 1, 0.5);
      if (k >= 1) fx.dust("smoke", v.set(s.x, s.y + 0.5, s.z), { count: 4, size: 0.7 });
      return k >= 1;
    }
    // Away from the haus, in an arc.
    const kick = Math.max(0, 1 - q * 1.6) * dt;
    s.x += s.vx * kick;
    s.z += s.vz * kick;
    const side = s.spin > 0.5 ? 1 : -1;
    switch (f.kind) {
      case "cookie":
        s.y = y0;
        place(s, t, dt, 1, 1, 0, 0, s.turn);
        return q >= life;
      case "box":
      case "tracker": {
        const up = f.kind === "box" ? 1.3 : 1.8;
        const k = clamp(q / life);
        s.y = y0 + Math.sin(k * Math.PI) * up * (calm ? 0.3 : 1);
        s.turn += dt * side * 13 * (calm ? 0 : 1);
        place(s, t, dt, 1, 1, 0, 0, s.turn);
        if (k < 1) return false;
        fx.dust("snow", v.set(s.x, y0 + 0.2, s.z), { count: 7, size: 0.3 });
        fx.dust("smoke", v.set(s.x, y0 + 0.4, s.z), { count: 3, size: 0.6, life: 0.9 });
        return true;
      }
      case "blimp": {
        const h = Math.max(0, f.y - 5.4 * q * q - q * 1.5);
        const down = h <= 0;
        if (down && !s.step) {
          s.step = 1;
          s.gone = Math.max(s.gone, life * 0.62);
          fx.dust("snow", v.set(s.x, y0 + 0.2, s.z), { count: 22, spread: 1.4, speed: 3.4 });
          fx.paper(v.set(s.x, y0 + 0.7, s.z), 14, 0.7);
          stage.shake(0.22);
        }
        s.y = y0 + h;
        s.turn += dt * side * (down ? 0 : 5.5);
        s.x += Math.sin(q * 9 + s.spin * 6) * 2.4 * (down ? 0 : 1) * dt;
        if (!down && Math.random() < dt * 20) fx.dust("smoke", v.set(s.x, s.y + 1, s.z), { count: 1, size: 0.6, life: 0.8 });
        place(s, t, dt, 1 - melt * 0.25, down ? lerp(0.45, 0.06, melt) : 1 - q * 0.2, down ? 0 : 0.45, down ? 0 : side * 0.35, s.turn);
        break;
      }
      case "harvester": {
        // Too full. It gets round, and then it is flat.
        const swell = clamp(q / 0.3);
        const flat = clamp((q - 0.3) / 0.22);
        if (flat > 0 && !s.step) {
          s.step = 1;
          fx.dust("snow", v.set(s.x, y0 + 0.5, s.z), { count: 20, spread: 1.2, speed: 4 });
        }
        s.y = y0;
        const shake = Math.sin(t * 70) * 0.05 * swell * (1 - flat);
        place(s, t, dt, (1 + swell * 0.16 + flat * 0.28) * (1 - melt * 0.3), lerp(1 + swell * 0.1, 0.16, flat * flat) * (1 - melt * 0.8), 0, shake, s.turn);
        break;
      }
      case "truck":
      case "phisher":
      case "hiker": {
        // Over it goes, and it jumps 1 time when it lands.
        const long = f.kind === "truck" ? 0.6 : 0.46;
        const k = clamp(q / long);
        if (k > 0.62 && !s.step) {
          s.step = 1;
          fx.dust("snow", v.set(s.x, y0 + 0.2, s.z), { count: f.kind === "truck" ? 24 : 12, spread: 1, speed: 3.2 });
          if (f.kind === "truck") {
            fx.paper(v.set(s.x, y0 + 1, s.z), 12, 0.7);
            stage.shake(0.24);
          }
        }
        s.y = y0 + Math.sin(k * Math.PI) * (f.kind === "truck" ? 0.7 : 0.9) + (f.kind === "truck" ? k * 0.35 : 0);
        const over = bounce(k) * 1.5;
        place(s, t, dt, 1 - melt * 0.2, 1 - melt * 0.93, f.kind === "truck" ? 0 : -over, f.kind === "truck" ? over * side : 0, s.turn);
        break;
      }
      case "terms": {
        // 47 pages lose their balance.
        const k = clamp((q - 0.7) / 0.7);
        if (q < 1.4 && Math.random() < dt * 9) fx.paper(v.set(s.x, y0 + s.tall * 0.7, s.z), 4, 0.8);
        if (k > 0.62 && !s.step) {
          s.step = 1;
          stage.shake(0.8);
          fx.dust("snow", v.set(s.x, y0 + 0.3, s.z), { count: 60, spread: 2.6, speed: 6, up: 4, size: 0.5 });
          fx.paper(v.set(s.x, y0 + 1.4, s.z), 60, 1.2);
          fx.ring(v.set(s.x, y0, s.z), 8, 0xffc24d, 0.8);
        }
        s.y = y0;
        place(s, t, dt, 1 - melt * 0.15, 1 - melt * 0.95, -bounce(k) * 1.5, Math.sin(t * 60) * 0.05 * (1 - k) + Math.sin(q * 7) * 0.12 * (1 - k), s.turn);
        break;
      }
      case "cloud": {
        // There is no cloud. Nobody holds it any more, and it comes down like wet washing.
        const k = clamp(q / 1.35);
        if (q < 1.5 && Math.random() < dt * 14) fx.dust("spark", v.set(s.x + (Math.random() - 0.5) * 4, s.y + 1 + Math.random() * 2, s.z), { count: 8 });
        s.y = y0 + f.y * (1 - k * k);
        if (k >= 1 && !s.step) {
          s.step = 1;
          stage.shake(0.9);
          fx.dust("snow", v.set(s.x, y0 + 0.4, s.z), { count: 90, spread: 3.4, speed: 7, up: 5, size: 0.6 });
          fx.dust("smoke", v.set(s.x, y0 + 1, s.z), { count: 6, spread: 2.6, size: 1.4 });
          fx.ring(v.set(s.x, y0, s.z), 11, 0x34d9c7, 1);
        }
        // In the air it hangs long and swings to both sides. On the snow it is a wet rag, and it shivers 1 time.
        const rag = clamp((q - 1.35) / 0.16);
        const jelly = Math.sin((q - 1.35) * 26) * Math.exp(-(q - 1.35) * 6) * rag;
        const long = clamp(q * 3) * (1 - rag);
        const sway = Math.sin(q * 5.2) * (1 - k * k);
        s.x += Math.cos(q * 5.2) * 3.2 * (1 - k) * dt;
        pose.gray = clamp(q * 2) * 0.7;
        place(s, t, dt, lerp(1, 0.74, long) * lerp(1, 1.42, rag) * (1 + jelly * 0.1) * (1 - melt * 0.35), lerp(1, 1.34, long) * lerp(1, 0.26, rag) * (1 - jelly * 0.35) * (1 - melt * 0.85), 0, sway * 0.42, s.turn);
        break;
      }
      default:
        return true;
    }
    return s.gone >= life;
  }

  function place(s: Show, t: number, dt: number, wide: number, high: number, pitch: number, roll: number, turn: number): void {
    const { unit, size } = s;
    if (!unit) {
      const w = units.swarm[s.swarm!];
      // The root carries the size. So 1 list of small ones can be bigger on a phone.
      if (wide > 0.05) w.set(s.x / size, s.y / size, s.z / size, turn, t, s.foe.id, pose);
      return;
    }
    const { root } = unit;
    root.position.set(s.x, s.y, s.z);
    root.rotation.set(pitch, turn, roll, "YXZ");
    root.scale.set(Math.max(0.01, wide) * size, Math.max(0.01, high) * size, Math.max(0.01, wide) * size);
    root.visible = wide > 0.02;
    unit.pose(t, dt, pose);
  }

  // ---------------------------------------------------------------- what the rules do to them, for the eye

  function signs(s: Show, t: number): void {
    const f = s.foe;
    const y = world.heightAt(s.x, s.z);
    const r = (s.unit?.radius ?? units.swarm[s.swarm!].radius) * s.size;
    const high = f.y > 3;
    const top = s.y + s.tall;
    // A soft shade, so that nobody floats.
    if (Math.abs(s.x) < EDGE - 0.6) ink.pool(s.x, y + 0.07, s.z, r * (high ? 2.6 : 3), r * (high ? 2.6 : 3), TINT.shade, high ? 0.4 : 0.55, 1);
    // Cilghal is near: it walks through deep, quiet snow.
    if (f.pace < 1) ink.ring(s.x, y + 0.14, s.z, r * 1.3 + 0.18, TINT.ice, 0.55, 0.86, 0.12, 9, t * 0.12, 0.9);
    // Jocasta knows its face.
    if (f.mark > 1 && f.kind !== "cloud") ink.ground(ink.atlas.mark, s.x, y + 0.15, s.z, Math.max(r * 2.7, 1.1) * (1 + Math.sin(t * 4 + f.id) * 0.03), TINT.teal, 0.85, RIM.teal, 0, 1, 0.6);
    // A price hike is near: arrows push it from behind.
    if (f.hurry && f.mode !== "work") {
      const a = Math.atan2(f.dx, f.dz);
      for (let i = 0; i < 2; i++) {
        const q = (t * 1.9 + i * 0.5) % 1;
        const d = r + 0.95 - q * 0.75;
        ink.ground(ink.atlas.arrow, s.x - f.dx * d, y + 0.16, s.z - f.dz * d, ink.least(0.6, 9), TINT.gold, Math.sin(q * Math.PI), RIM.gold, a - ink.yaw);
      }
    }
    // It has your thing, and it runs.
    const thief = f.carry.length > 0 && f.kind !== "cloud" && f.kind !== "terms";
    if (thief) {
      const { edge } = WAY[f.lane];
      const late = f.mode === "flee" && f.way < edge + DOORSTEP.late;
      const beat = 0.5 + 0.5 * Math.sin(t * (late ? 22 : 11));
      const tight = r * 1.35 + 0.3;
      const tint = late || f.yours ? TINT.gold : TINT.hot;
      ink.ring(s.x, y + 0.15, s.z, tight * (1 + beat * 0.16), tint, 0.65 + beat * 0.35, 0.8, 0.35, 0, 0, 1.7);
      ink.glow(s.x, top + 0.6, s.z, 3.2 + beat, tint, late || f.yours ? 0.25 : 0.5);
      if (f.yours) {
        // Among all the others, this one is for you: a golden spot goes with him, and an arrow over his head.
        ink.pool(s.x, y + 0.1, s.z, tight * 5, tight * 5, TINT.gold, 0.3);
        ink.ring(s.x, y + 0.16, s.z, tight * 2 + 0.2, TINT.gold, 0.8, 0.88, 0, 12, t * 0.25, 1.3);
        ink.air(ink.atlas.arrow, s.x, top + 1.75 * Math.max(1, s.size * 0.8) + ink.least(0.75, 14) + Math.abs(Math.sin(t * 7)) * 0.4, s.z, ink.least(0.85, 17), TINT.gold, 1, RIM.gold);
      }
      if (late) {
        // LAST SECOND: a golden ring closes around him. When it is closed, he and your thing are gone.
        const k = clamp((f.way - edge) / DOORSTEP.late);
        const wide = Math.max(Math.min(tight, 1.5), ink.least(1, 17)) * (0.95 + k * 1.35);
        const mid = s.y + s.tall * 0.5;
        ink.hoop(s.x, mid, s.z, wide, TINT.gold, 1, 0.87, 0, 0, 1.15);
        ink.hoop(s.x, mid, s.z, wide * 0.85, TINT.white, 0.3 + beat * 0.6, 0.95, 0, 0, 1);
      }
    }
    // The weak spot is open: a NO counts 3 times.
    if (f.open) {
      const beat = Math.sin(t * 14) * 0.08;
      const big = f.kind === "cloud" ? ink.least(1.05, 18) : ink.least(1.25, 21);
      if (s.unit?.weak) s.unit.weak(v);
      else if (f.kind !== "cloud" || !foes.cables.spot(v, big)) v.set(s.x, s.y + s.tall * 0.5, s.z);
      ink.hoop(v.x, v.y, v.z, big * (1.05 + beat), TINT.gold, 1, 0.8, 4, t * 0.35, 1.5);
      // At The Cloud the plug itself glows, and nothing may lie over it.
      if (f.kind !== "cloud") ink.hoop(v.x, v.y, v.z, big * (0.66 - beat), TINT.white, 0.9, 0.78, 0, 0, 1.3);
      ink.glow(v.x, v.y, v.z, big * 3.4, TINT.gold, f.kind === "cloud" ? 0.12 : 0.3, true);
      ink.number(3, 12, v.x + ink.right.x * big * 1.55, v.y + big * 0.9, v.z + ink.right.z * big * 1.55, ink.least(0.95, 17) * (1 + beat), TINT.gold, 1);
    }
    // It has been stopped for a moment: stars.
    if (f.stun > 4 && !high) {
      for (let i = 0; i < 3; i++) {
        const a = t * 5 + (i / 3) * Math.PI * 2;
        ink.air(ink.atlas.star, s.x + Math.cos(a) * (r + 0.15), top + 0.3 + Math.sin(a * 2) * 0.06, s.z + Math.sin(a) * (r + 0.15), ink.least(0.34, 6), TINT.gold, 0.95, RIM.gold, a);
      }
    }
    if (s.bar <= 0) return;
    const wide = BAR[f.kind];
    if (!wide) return;
    const above = top + (thief ? 1.75 : 0.35) * Math.max(1, s.size * 0.8);
    const k = s.left;
    ink.bar(s.x, above, s.z, ink.least(wide * (0.8 + s.size * 0.2), 25), ink.least(0.22, 5.5), k, Math.max(k, s.was), k > 0.5 ? TINT.gold : TINT.red, 0, Math.min(1, s.bar * 3));
  }

  /** He has come for your things, and somebody was here before him. */
  const idle = (s: Show, g: Raid): boolean => g.home === 0 && s.foe.mode === "work" && !s.foe.carry.length && s.foe.t > TICKS * 1.2 && GRABS[s.foe.kind] === true;
  /** He looks to the left, he looks to the right, and then his shoulders go up. 0 to 1. */
  function shrug(s: Show, t: number): number {
    const k = (t * 0.55 + s.spin) % 1;
    const up = k > 0.62 ? Math.sin(((k - 0.62) / 0.38) * Math.PI) : 0;
    ink.air(ink.atlas.word(what), s.x, s.y + s.tall + 0.55 + up * 0.35, s.z, ink.least(0.75, 13), TINT.white, 0.95, RIM.night, Math.sin(t * 2.6 + s.foe.id) * 0.22);
    return Math.max(0.01, up);
  }

  // ---------------------------------------------------------------- the 10 things

  function drawThings(t: number, dt: number): void {
    const size = Math.max(1.35, (24 * ink.meters) / 0.7);
    for (let i = 0; i < things.length; i++) {
      const o = things[i]!;
      const m = o.model;
      if (o.state === "home") {
        m.visible = false;
        continue;
      }
      m.visible = true;
      o.t += dt;
      if (o.state === "out") {
        const s = o.who;
        if (!s?.on) {
          m.visible = false;
          continue;
        }
        // Out of the door and up over his head.
        const k = clamp(o.t / 0.35);
        const pop = 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);
        const { kind } = s.foe;
        const big = kind === "cloud" || kind === "terms";
        const a = t * 1.3 + o.n * 2.1;
        const r = kind === "cloud" ? 2.4 : kind === "terms" ? 1.9 : o.n ? 0.5 : 0;
        const h = kind === "cloud" ? -1.15 : kind === "terms" ? s.tall * 0.62 : s.tall + 0.25;
        m.position.set(s.x + Math.cos(a) * r, s.y + h * pop + Math.sin(t * 6 + i) * 0.09 + (big ? 0 : o.n * 0.35), s.z + Math.sin(a) * r);
        // The Cloud sucks it out of the roof.
        if (kind === "cloud" && o.t < 1) m.position.lerp(v.set(1.5, 4.5, -1.5), (1 - o.t) ** 2);
        m.rotation.set(0, ink.yaw + Math.sin(t * 2.4 + i) * 0.5, Math.sin(t * 7 + i) * 0.12);
        m.scale.setScalar(size * Math.max(0.01, pop) * (big ? 0.85 : 1));
        continue;
      }
      if (o.state === "back") {
        if (o.wait > 0) {
          o.wait -= dt;
          const s = o.who;
          if (s) m.position.set(s.x, s.y + s.tall + 0.25, s.z);
          else m.visible = false;
          o.from.copy(m.position);
          o.t = 0;
          continue;
        }
        const far = Math.hypot(o.from.x - 1.5, o.from.z - 2.6);
        const long = clamp(far * 0.035 + 0.45, 0.5, 1.05);
        const k = clamp(o.t / long);
        const e = k * k * (3 - 2 * k);
        m.position.lerpVectors(o.from, v.set(1.5, 1.7, 2.3), e);
        m.position.y += Math.sin(e * Math.PI) * (2.2 + far * 0.2);
        m.rotation.set(calm ? 0 : e * Math.PI * 4, ink.yaw, 0);
        m.scale.setScalar(size * (k > 0.82 ? 1 - (k - 0.82) / 0.26 : 1 + Math.sin(k * Math.PI) * 0.45));
        const color = o.late ? TINT.gold : TINT.teal;
        ink.glow(m.position.x, m.position.y + 0.3, m.position.z, 3.4, color, 0.85, true);
        // A tail of light.
        for (let j = 1; j < 6; j++) {
          const q = clamp((o.t - j * 0.035) / long);
          const w = q * q * (3 - 2 * q);
          v.set(1.5, 1.7, 2.3).sub(o.from).multiplyScalar(w).add(o.from);
          ink.glow(v.x, v.y + Math.sin(w * Math.PI) * (2.2 + far * 0.2) + 0.3, v.z, 1.9 - j * 0.24, color, 0.75 - j * 0.12, true);
        }
        if (k >= 1) {
          o.state = "home";
          m.visible = false;
          foes.home(i, o.late);
        }
        continue;
      }
      // It drowned in coffee. The coffee needs a moment until it is there.
      if (o.wait > 0) {
        o.wait -= dt;
        o.t = 0;
        m.visible = false;
        continue;
      }
      const k = clamp(o.t / 2.6);
      const a = i * 2.4;
      const x = o.from.x + Math.cos(a) * (1 + k * 2.2);
      const z = o.from.z + 1.4 + k * 3 + Math.sin(a);
      m.position.set(x, world.heightAt(x, z) + 0.25 + Math.sin(t * 3 + i) * 0.08 - k * k * 1.1, z);
      m.rotation.set(0.5, ink.yaw + t * 0.7, Math.sin(t * 2 + i) * 0.4);
      m.scale.setScalar(size);
      if (k >= 1) {
        o.state = "home";
        m.visible = false;
      }
    }
  }

  const foes: Foes = {
    shows,
    things,
    zoom: 1,
    cables: { spot: () => false, lean: 0 },
    fell: () => {},
    home: () => {},
    of: (f) => byId.get(f.id) ?? null,
    bare: (x, z) => shows.some((s) => s.on && s.foe.kind === "cloud" && s.foe.open && Math.hypot(s.x - x, s.z - z) < 3),
    come: (f) => void (byId.has(f.id) || take(f)),
    hurt(f, wait) {
      const s = byId.get(f.id);
      if (s && !(s.due >= 0 && s.due <= wait)) s.due = wait;
    },
    fall(f, wait, by, points, pay) {
      const s = byId.get(f.id);
      if (!s || s.end !== End.None) return;
      Object.assign(s, { end: End.Fall, wait, gone: 0, step: 0, by, points, pay });
    },
    door(f) {
      const s = byId.get(f.id);
      if (s && s.end === End.None) Object.assign(s, { end: End.Door, wait: 0, gone: 0, step: 0 });
    },
    shame(f) {
      const s = byId.get(f.id);
      if (s && s.end === End.None) Object.assign(s, { end: End.Shame, wait: 0, gone: 0, step: 0 });
    },
    steal(f, thing) {
      const o = things[thing]!;
      const who = byId.get(f.id) ?? null;
      let n = 0;
      for (const q of things) if (q !== o && q.state === "out" && q.who === who) n++;
      Object.assign(o, { state: "out", t: 0, wait: 0, who, late: false, n });
    },
    back(thing, f, late, from, wait = 0) {
      const o = things[thing]!;
      const who = f ? (byId.get(f.id) ?? null) : null;
      Object.assign(o, { state: "back", t: 0, wait, who, late });
      if (who) o.from.set(who.x, who.y + who.tall + 0.25, who.z);
      else if (from) o.from.copy(from);
      else o.from.set(1.5, 14, 6);
      o.model.position.copy(o.from);
    },
    lost(thing, drowned) {
      const o = things[thing]!;
      o.who = null;
      o.state = drowned ? "sunk" : "home";
      o.wait = drowned ? 1.15 : 0;
      o.t = 0;
      o.from.set(1.5, 0, 3);
    },
    draw(g, k, t, dt) {
      const { zoom } = foes;
      for (const kind of ["cookie", "tracker", "box"] as const) {
        const w = units.swarm[kind];
        w.begin();
        w.root.scale.setScalar(1 + (zoom - 1) * GROW[kind]);
      }
      for (const f of g.foes) if (!byId.has(f.id)) take(f);
      for (const s of shows) {
        if (!s.on) continue;
        const f = s.foe;
        const model = s.unit ?? units.swarm[s.swarm!];
        s.size = 1 + (zoom - 1) * GROW[f.kind];
        s.tall = model.height * s.size;
        s.age += dt;
        s.hit += dt;
        s.bar -= dt;
        if (s.due >= 0 && (s.due -= dt) < 0) {
          s.hit = 0;
          s.bar = 2.4;
          s.left = clamp(f.hp / f.full);
        }
        s.was += (s.left - s.was) * Math.min(1, dt * 5);
        // The rules have let it go, and no news told why: it has left the picture.
        if (f.mode === "gone" && s.end === End.None) {
          free(s);
          continue;
        }
        if (s.end !== End.None) {
          if (s.wait > 0) {
            // The word is still in the air. Until it lands, he walks on and knows nothing.
            s.wait -= dt;
            if (f.stun <= 0) {
              s.x += s.vx * dt;
              s.z += s.vz * dt;
            }
          } else {
            if (!s.gone && s.end === End.Fall) foes.fell(s);
            s.gone += Math.max(dt, 1e-4);
            if (falling(s, t, dt)) free(s);
            continue;
          }
        }
        /** The Cloud has lost a cable, and he starts again. */
        const boots = f.shield > g.tick;
        const still = f.stun > 0 || boots || (g.outage > 0 && f.kind !== "friend");
        if (s.end === End.None) walk(s, k, dt, still);
        const limp = still ? 0 : 1;
        s.awake += (limp - s.awake) * Math.min(1, dt * (limp ? 6 : 12));
        const works = f.kind === "terms" || f.kind === "cloud" ? f.open : f.mode === "work";
        s.act += ((works ? 1 : 0) - s.act) * Math.min(1, dt * 7);
        const fall = f.kind === "cloud" ? (1 - clamp(s.age / 1.5)) ** 2 * 11 : 0;
        const up = f.kind === "cloud" ? 1 : rise(s);
        if (f.kind !== "cloud") dig(s);
        s.y = world.heightAt(s.x, s.z) * (f.y > 3 ? 0 : 1) + lerp(f.py, f.y, k) + fall - (f.y > 3 ? 0 : (1 - up) * s.tall * 1.1) + (s.age < 0.42 ? s.drop * (1 - (s.age / 0.42) ** 2) : 0);
        // Out of the snow, higher than he is tall, and down on his feet.
        if (f.yours && s.age < POP.look) s.y += s.tall * (s.age < POP.up ? 1.7 * (s.age / POP.up) - 1 : 0.7 * (1 - ((s.age - POP.up) / (POP.look - POP.up)) ** 2));
        pose.speed = s.speed / s.size;
        pose.awake = s.awake;
        pose.act = s.act;
        pose.health = clamp(f.hp / f.full);
        // Behind the first page nobody shines or jumps when a word hits it.
        const hit = ink.dim ? 9 : s.hit;
        pose.hit = hit;
        pose.flee = f.mode === "flee";
        pose.bare = f.kind === "truck" ? f.renewed : f.shown;
        pose.gray = boots ? 1 - s.awake : 0;
        // Flying ones come out of a small cloud at one end and leave into it at the other.
        const haze = f.y > 3 ? up : 1;
        const lost = idle(s, g) ? shrug(s, t) : 0;
        // A hit pushes it flat for a moment, and it springs back.
        const flat = s.unit && hit < 0.3 ? 1 - Math.sin((hit / 0.3) * Math.PI * 1.5) * 0.13 * (1 - hit / 0.3) : 1;
        const shake = hit < 0.25 && s.unit ? Math.sin(hit * 60) * 0.07 * (1 - hit / 0.25) : 0;
        place(s, t, dt, haze / Math.sqrt(flat), haze * flat * (1 + lost * 0.07), 0, shake + (f.kind === "cloud" ? foes.cables.lean : 0), s.turn + (lost ? Math.sin(t * 2.6 + f.id) * 0.95 : 0));
        if (up > 0.05) signs(s, t);
      }
      for (const w of swarms) w.end();
      drawThings(t, dt);
    },
    reset() {
      for (const s of shows) if (s.on) free(s);
      byId.clear();
      for (const o of things) Object.assign(o, { state: "home", who: null, wait: 0 }).model.visible = false;
      for (const w of swarms) {
        w.begin();
        w.end();
      }
    },
  };
  return foes;
}
