// What stands around and has a part in the raid: the mug and the cat, the coffee, the rented turret, the jar, the toboggan,
// the gnomes, the guard cat. And the light of the street: outage, storm, sunrise, the last 10 seconds.
import { Vector2, Vector3, type Object3D } from "three";
import { clamp, lerp } from "../kit";
import type { Made } from "../make";
import { rentedTurret, yourMac } from "../models/buildings";
import { cat, coffee, flood, jar, sled } from "../models/props";
import { HOME, LOTS, MAC, MUG } from "../numbers";
import type { Units } from "./parts";
import type { Raid } from "./sim.ts";
import { CAT, RENTED } from "./data.ts";
import { TICKS, type Foe, type SeatId } from "./types.ts";
import type { Foes, Show } from "./view-foes";
import { EDGE, Ink, TINT } from "./view-ink";
import { puppet, Puppets } from "./view-puppets";
import type { Seats } from "./view-seats";
import type { PigView } from "./view-pig";
import type { Words } from "./view-words";

/** Where the mug stands. On a tall screen the old place is outside of the picture, so it stands behind the garden there. */
const PLACES = {
  wide: { x: MUG.x, z: MUG.z, scale: MUG.scale, turn: Math.PI, from: [13.4, 3.6], to: [1.6, 8] },
  tall: { x: -11.6, z: -2.2, scale: 2.15, turn: 0, from: [-7.6, -0.6], to: [4.4, 7.4] },
} as const;
type Place = keyof typeof PLACES;
const JAR = [4.5, 1.7] as const;
const GUARD = [3.5, 3.5] as const;
const SECOND = [HOME[0] - 2.9, HOME[1] + 1] as const;
/** Seconds of the cat who has got what she wanted: she turns around, she jumps, she walks. Nobody hurries her. */
const PROUD = { turn: 0.7, jump: 0.75, walk: 1.9 } as const;
const GNOMES = [[-0.35, 10.1], [3.4, 9.2], [-0.4, 7.9], [3.4, 7], [-0.4, 5.9], [3.4, 5.1]] as const;

interface Bolt {
  t: number;
  life: number;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  red: boolean;
  seed: number;
}
interface Gnome {
  root: Object3D;
  /** 0 = nobody, 1 = he waits, 2 = somebody has tripped over him. */
  state: number;
  t: number;
  who: Show | null;
}
/** The windows that go on 1 after the other when the sun comes up: first your haus, then all the others. */
const WAKE: readonly (readonly [x: number, y: number, z: number, wide: number])[] = [
  [-1.15, 1.9, 0, 2.6], [4.15, 1.9, 0, 2.6], [-0.65, 4.85, 0, 2], [3.65, 4.85, 0, 2],
  [-14.6, 1.8, 4.6, 3.4], [-15.2, 1.8, -1.4, 3.4], [-10.6, 1.8, -14.4, 3.8], [-0.8, 1.8, -15.2, 3.8], [11.4, 1.8, -14.8, 3.8], [17.4, 1.8, -6.8, 3.8],
];
/** Seconds after the first light: your haus, the first neighbor, and the time between 2 windows. */
const MORNING = { haus: 0.7, next: 1.9, gap: 0.26 } as const;
export interface Props {
  draw(g: Raid, t: number, dt: number): void;
  /** 0 to 1: how much of the lawn is brown. */
  readonly flood: number;
  cat(step: "up" | "pet" | "push" | "dry" | "wet" | "down"): void;
  /** The place of the cat on the mug, or null. */
  readonly paw: Vector3 | null;
  bolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, red?: boolean, life?: number): void;
  /** The turret shoots at somebody. */
  shoot(at: Show): void;
  betray(id: SeatId): void;
  rent(step: "yes" | "bill" | "sure" | "really" | "gone" | "traitor"): void;
  jar(step: "bought" | "used" | "saved"): Vector3;
  gnomes(n: number): void;
  trip(f: Foe): void;
  /** The guard cat jumps on somebody. Returns the seconds until she is there. */
  pounce(at: Show): number;
  /** A crystal arrives at the toboggan. */
  bump(): void;
  sunrise(): void;
  readonly sledAt: Vector3;
  reset(): void;
}

export function createProps(made: Made, ink: Ink, units: Units, seats: Seats, foes: Foes, words: Words, pig: PigView): Props {
  const { world, fx, stage, calm } = made;
  const { scene, mood } = world;
  const v = new Vector3();
  const at = (x: number, z: number): number => world.heightAt(x, z);

  const mug = coffee({ mug: made.w("sign.mug") });
  const label = mug.root.getObjectByName("sign")!;
  const beast = cat(2.5);
  const guard = cat(1.35);
  const pot = jar();
  const gun = rentedTurret();
  const slide = sled();
  /** The second one, from the card. */
  const other = sled();
  /** Your own Mac. The council lives in it, so it glows more the closer a vote is. */
  const mac = yourMac();
  mac.root.position.set(MAC[0], at(...MAC), MAC[1]);
  mac.root.rotation.y = 0.72;
  const dolls = { mug: puppet(mug.root, true), beast: puppet(beast.root), guard: puppet(guard.root), pot: puppet(pot.root), gun: puppet(gun.root), slide: puppet(slide.root, true), other: puppet(other.root), mac: puppet(mac.root, true) };
  const puppets = new Puppets(Object.values(dolls));
  scene.add(puppets.group);
  const free = made.w("rent.label");
  const crowd: Gnome[] = GNOMES.map(([x, z], i) => {
    const root = units.gnome();
    root.position.set(x, at(x, z), z);
    root.rotation.y = (i % 2 ? -1 : 1) * 0.5;
    root.visible = false;
    scene.add(root);
    return { root, state: 0, t: 0, who: null };
  });
  const bolts: Bolt[] = Array.from({ length: 8 }, () => ({ t: 9, life: 0.3, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, red: false, seed: 0 }));

  let place: Place = "wide";
  // Both are there from the start: nobody waits for a shader in the moment when the mug falls.
  const pour = (n: (typeof PLACES)[Place]) => {
    const f = flood(new Vector2(...n.from), new Vector2(...n.to), world.heightAt);
    f.set(0);
    scene.add(f.root);
    return f;
  };
  const lawns = { wide: pour(PLACES.wide), tall: pour(PLACES.tall) };
  let brown = lawns.wide;
  const sledAt = new Vector3(HOME[0], at(...HOME) + 0.8, HOME[1]);
  const paw = new Vector3();
  const S = {
    /** The cat: 0 = away, 1 = on the mug, 2 = she has pushed and flees, 3 = she is content and goes. */
    cat: 0, catT: 0, pet: 9, wobble: 0,
    /** The mug: how far it has fallen, and seconds since the push. */
    tip: 0, spill: -1, wet: 0, soak: 0,
    gun: 0, gunT: 0, gunTurn: 0.4, gunGoal: 0.4, gunShake: 9, muzzle: 9, traitor: -1, traitorAt: "yoda" as SeatId,
    pot: 0, potT: 9,
    guard: 9, guardAt: new Vector3(), bump: 9, load: 0,
    gate: 0, sun: 0, dawn: false, morning: 0, trembling: 0, dark: 0, hot: 0,
  };
  let guardWho: Show | null = null;

  /** Can this screen show the old place of the mug? The cards at the side do not count as free: nobody could pet the cat behind them. */
  function choose(): void {
    const p = PLACES.wide;
    const q = stage.toScreen(v.set(p.x + 2.8, 2.5, p.z), spot);
    stage.renderer.getSize(size);
    const next: Place = q.x < size.x - (made.room?.().right ?? 0) - 6 && q.x > 0 ? "wide" : "tall";
    place = next;
    brown = lawns[place];
  }
  const spot = { x: 0, y: 0 };
  const size = new Vector2();
  let look = 0;
  let looks = 0;

  function drawMug(g: Raid, t: number, dt: number): void {
    const n = PLACES[place];
    const y = at(n.x, n.z);
    S.catT += dt;
    S.pet += dt;
    const left = g.cat / TICKS;
    // The nearer the push, the more the mug shakes. So you see how much time is left.
    const danger = S.cat === 1 && g.cat ? clamp(1 - left / CAT.wait) : 0;
    S.wobble += ((S.pet < 0.7 ? 0 : danger) - S.wobble) * Math.min(1, dt * 6);
    if (S.spill >= 0) {
      S.spill += dt;
      const k = clamp(S.spill / 0.5);
      S.tip = k * k;
      if (k >= 1 && !S.wet) {
        S.wet = 1e-3;
        stage.shake(0.75);
        const [x, z] = n.from;
        fx.dust("drop", v.set(x, at(x, z) + 1, z), { count: 70, spread: 1.6, speed: 7, up: 6.5, size: 0.42 });
        fx.dust("smoke", v.set(x, at(x, z) + 0.6, z), { count: 8, spread: 1.4, color: 0x9a86a0 });
      }
      // Later somebody puts it back. Nobody says who.
      if (S.spill > 6.6) S.tip = 1 - clamp((S.spill - 6.6) / 0.8);
      if (S.spill > 7.4) {
        S.spill = -1;
        S.tip = 0;
      }
    }
    if (S.wet) {
      S.wet = Math.min(1, S.wet + dt / 1.5);
      if (S.spill > 5.6 || S.spill < 0) S.soak += dt / 1.8;
      brown.set(1 - (1 - S.wet) ** 3);
      brown.root.position.y = -0.34 * clamp(S.soak) ** 2;
      if (S.soak >= 1) {
        S.wet = S.soak = 0;
        brown.set(0);
        brown.root.position.y = 0;
      }
    }
    const lean = Math.sin(t * 15) * 0.05 * S.wobble + S.wobble * 0.07;
    mug.root.position.set(n.x, y, n.z);
    mug.root.rotation.set(0, n.turn, -lean);
    mug.root.scale.setScalar(n.scale);
    label.rotation.y = ink.yaw - n.turn;
    mug.update(t, dt, { act: S.tip });
    ink.pool(n.x, y + 0.07, n.z, 3.6 * n.scale, 3.6 * n.scale, TINT.shade, 0.6, 1);
    if (S.tip < 0.1)
      for (let i = 0; i < 3; i++) {
        const k = (i / 3 + t * 0.24) % 1;
        ink.glow(n.x + Math.sin(t * 1.3 + i * 9) * 0.6, y + (2.3 + k * 1.7) * n.scale, n.z, (1 + k * 1.5) * n.scale, TINT.ice, 0.13 * Math.sin(k * Math.PI));
      }

    dolls.beast.on = S.cat > 0;
    if (!S.cat) return;
    const rim = y + 2.3 * n.scale;
    // She sits on the edge that looks at you.
    const ex = n.x + Math.sin(ink.yaw) * 0.85 * n.scale;
    const ez = n.z + Math.cos(ink.yaw) * 0.85 * n.scale;
    const { root } = beast;
    if (S.cat === 1) {
      const k = clamp(S.catT / 0.55);
      root.position.set(lerp(n.x - 3, ex, k), lerp(y, rim, k) + Math.sin(k * Math.PI) * 2.6, lerp(n.z - 5, ez, k));
      if (k >= 1 && S.catT - dt < 0.55) {
        fx.dust("drop", v.set(n.x, rim, n.z), { count: 12, speed: 2.4, up: 3 });
        stage.shake(0.2);
      }
      const settle = S.catT - 0.55;
      const flat = settle > 0 && settle < 0.5 ? 1 - Math.sin((settle / 0.5) * Math.PI * 2) * 0.14 * (1 - settle / 0.5) : 1;
      const happy = S.pet < 0.6 ? Math.sin(S.pet * 34) * 0.05 * (1 - S.pet / 0.6) : 0;
      root.rotation.set(0.1 + S.wobble * 0.16, ink.yaw + Math.sin(t * 0.9) * 0.1, happy);
      root.scale.set(2.5 / Math.sqrt(flat), 2.5 * flat, 2.5 / Math.sqrt(flat));
      // First she looks at you. Then she looks at the mug. You know what comes.
      beast.look(S.pet < 0.8 ? 0 : S.wobble > 0.5 ? 0.35 : 0.05, S.pet < 0.8 ? 0.4 : lerp(0.2, -0.95, S.wobble));
    } else if (S.cat === 3) {
      // To the side of the mug, where you see her, and then away with her tail up.
      const side = 2.1 * n.scale;
      const [rx, rz] = [Math.cos(ink.yaw), -Math.sin(ink.yaw)];
      const turned = clamp(S.catT / PROUD.turn);
      const j = clamp((S.catT - PROUD.turn) / PROUD.jump);
      const walk = Math.max(0, S.catT - PROUD.turn - PROUD.jump);
      const [lx, lz] = [ex + rx * side, ez + rz * side];
      const gx = lx - Math.sin(ink.yaw) * walk * 2.1;
      const gz = lz - Math.cos(ink.yaw) * walk * 2.1;
      root.position.set(lerp(ex, gx, j), lerp(rim, at(gx, gz), j * j) + Math.sin(j * Math.PI) * 1.1 + Math.abs(Math.sin(walk * 7)) * 0.1, lerp(ez, gz, j));
      root.rotation.set(-0.06, ink.yaw + (walk ? Math.PI - Math.max(0, 1 - walk * 3) * 1.3 : 1.85 * turned), walk ? Math.sin(walk * 7) * 0.06 : 0);
      root.scale.setScalar(2.5 * (1 - clamp((walk - PROUD.walk + 0.35) / 0.35)));
      // At the last moment she looks back at you. Then she has forgotten you.
      beast.look(walk > 0.5 && walk < 1.2 ? 1.1 : 0, 0.5);
      if (j >= 1 && S.catT - dt < PROUD.turn + PROUD.jump) fx.dust("snow", v.set(lx, at(lx, lz) + 0.2, lz), { count: 12 });
      if (walk > PROUD.walk) S.cat = 0;
    } else {
      const k = clamp(S.catT / 0.8);
      root.position.set(ex - Math.cos(n.turn) * k * 4, rim * (1 - k * k) + Math.sin(k * Math.PI) * 2.4, ez - k * 5);
      root.rotation.set(0, ink.yaw + Math.PI * k, 0);
      root.scale.setScalar(2.5 * (1 - clamp((k - 0.75) / 0.25)));
      if (k >= 1) S.cat = 0;
    }
    beast.update(t, dt, {});
    paw.set(root.position.x, root.position.y + 1.5, root.position.z);
    if (S.cat === 1 && S.catT > 0.55) {
      // A clock beside her: so long the mug stands. Not over her head: on many screens that is outside of the picture.
      const aside = ink.least(2.1, 28) * 1.07 + ink.least(0.6, 12) + 0.25;
      ink.clock(paw.x + Math.cos(ink.yaw) * aside, paw.y, paw.z - Math.sin(ink.yaw) * aside, ink.least(0.6, 12), clamp(left / CAT.wait), danger > 0.6 ? TINT.red : TINT.gold);
      const beat = 0.5 + 0.5 * Math.sin(t * 7);
      ink.hoop(paw.x, paw.y, paw.z, ink.least(2.1, 28) * (1 + beat * 0.07), TINT.gold, 0.55 + beat * 0.4, 0.93, 10, t * 0.1);
    }
    if (S.pet < 1 && S.cat !== 2)
      for (let i = 0; i < 4; i++) {
        const k = clamp(S.pet * 1.15 - i * 0.07);
        if (k > 0 && k < 1) ink.air(ink.atlas.heart, paw.x + Math.sin(i * 2.2 + k * 3) * 1.4, paw.y + 0.8 + k * 3, paw.z, ink.least(0.75, 13), TINT.red, 1 - k * k, EDGE.red, Math.sin(k * 5 + i) * 0.3);
      }
  }

  function drawGun(g: Raid, t: number, dt: number): void {
    S.gunT += dt;
    S.gunShake += dt;
    S.muzzle += dt;
    if (g.rent.on && S.gun === 0) S.gun = 1;
    if (S.gun === 2 && S.gunT > 0.9) S.gun = 0;
    dolls.gun.on = S.gun > 0;
    if (!S.gun) return;
    const [x, z] = RENTED;
    const y = at(x, z);
    const d = Math.atan2(Math.sin(S.gunGoal - S.gunTurn), Math.cos(S.gunGoal - S.gunTurn));
    S.gunTurn += d * Math.min(1, dt * 13);
    const dark = g.outage ? 0 : 1;
    const size = 1.08 * Math.min(1.25, seats.zoom);
    // 2 times it says no before it goes.
    const no = S.gunShake < 0.6 ? Math.sin(S.gunShake * 36) * 0.22 * (1 - S.gunShake / 0.6) : 0;
    gun.root.position.set(x, y, z);
    gun.root.rotation.y = S.gunTurn + no;
    gun.root.scale.setScalar(size);
    gun.update(t, dt, { power: dark, built: S.gun === 1 ? clamp(S.gunT / 0.5) : 1, phase: S.gun === 2 ? clamp(S.gunT / 0.85) : 0 });
    dolls.gun.lit = lerp(dolls.gun.lit, dark, Math.min(1, dt * 9));
    ink.pool(x, y + 0.07, z, 3.4 * size, 3.4 * size, TINT.shade, 0.5, 1);
    ink.pool(x, y + 0.12, z, 5, 5, TINT.hot, 0.3 * dark);
    const out = S.gun === 2 ? 1 - clamp(S.gunT / 0.5) : clamp(S.gunT / 0.5);
    const h = ink.least(0.92, 15.5);
    // The word is too big for what it says.
    ink.air(ink.atlas.word(free), x, y + 3.6 * size + Math.sin(t * 2.2) * 0.1, z, h * (0.2 + 0.8 * out), TINT.hot, out * (dark ? 1 : 0.5), EDGE.red, Math.sin(t * 1.7) * 0.06);
    const mx = x + Math.sin(S.gunTurn) * 1.7 * size;
    const mz = z + Math.cos(S.gunTurn) * 1.7 * size;
    if (S.muzzle < 0.1) ink.air(ink.atlas.star, mx, y + 2.1 * size, mz, ink.least(1.2, 13) * (1 - S.muzzle * 4), TINT.white, 1, TINT.hot, S.muzzle * 20, 1, 0.5, 1.5);
    if (S.traitor >= 0) {
      S.traitor += dt;
      const [sx, sz] = LOTS[seats.of(S.traitorAt).lot]!;
      S.gunGoal = Math.atan2(sx - x, sz - z);
      const top = at(sx, sz) + 2 * seats.zoom;
      // First it turns to your seat. You have a moment to understand.
      if (S.traitor < 0.35) ink.line(mx, y + 2.1 * size, mz, sx, top, sz, ink.least(0.16, 2), TINT.hot, 0.9, 1.6);
      else {
        S.traitor = -1;
        S.muzzle = 0;
        props.bolt(mx, y + 2.1 * size, mz, sx, top, sz, true, 0.32);
        words.flare(sx, top, sz, 1.8, TINT.hot);
        fx.dust("spark", v.set(sx, top, sz), { count: 14, color: 0xff5164 });
        stage.shake(0.3);
      }
    }
  }

  function drawRest(g: Raid, t: number, dt: number): void {
    // The jar with your backup.
    S.potT += dt;
    if (g.jar && !S.pot) S.pot = 1;
    dolls.pot.on = S.pot > 0;
    if (S.pot) {
      const [x, z] = JAR;
      const y = at(x, z);
      const used = S.pot === 2;
      const k = clamp(S.potT / (used ? 1.5 : 0.45));
      const pop = used ? 1 - clamp((k - 0.7) / 0.3) : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
      pot.root.position.set(x, y + (used ? Math.sin(clamp(k * 2.4) * Math.PI) * 1.4 : 0), z);
      pot.root.rotation.y = ink.yaw + (used ? k * 8 : 0);
      pot.root.scale.setScalar(Math.max(0.01, pop) * 0.78);
      pot.update(t, dt, { act: used ? 0.2 : clamp((S.potT - 0.3) / 0.4) });
      ink.pool(x, y + 0.07, z, 2.6, 2.6, TINT.shade, 0.5, 1);
      ink.glow(x, y + 0.9, z, used ? 6 : 3, TINT.deep, used ? 0.9 * (1 - k) : 0.3);
      if (used && k >= 1) S.pot = 0;
    }

    // The toboggan. More in your purse, more on the boards.
    S.bump += dt;
    S.load += (clamp(g.purse / 320, 0, 1.25) - S.load) * Math.min(1, dt * 5);
    const hop = S.bump < 0.25 ? Math.sin((S.bump / 0.25) * Math.PI) : 0;
    slide.root.position.set(HOME[0], at(...HOME) + hop * 0.22, HOME[1]);
    slide.root.rotation.set(0, 0.55, hop * 0.08);
    slide.root.scale.setScalar(Math.min(1.35, seats.zoom) * (1 + hop * 0.1));
    slide.update(t, dt, { load: S.load });
    ink.pool(HOME[0], at(...HOME) + 0.07, HOME[1], 2.6, 2.6, TINT.shade, 0.5, 1);
    ink.glow(HOME[0], at(...HOME) + 0.8, HOME[1], 2.2 + hop * 3, TINT.deep, 0.25 * S.load + hop * 0.5);

    dolls.other.on = g.has("sled") > 0;
    if (dolls.other.on) {
      const [x, z] = SECOND;
      const hop2 = S.bump > 0.12 && S.bump < 0.37 ? Math.sin(((S.bump - 0.12) / 0.25) * Math.PI) : 0;
      other.root.position.set(x, at(x, z) + hop2 * 0.22, z);
      other.root.rotation.set(0, 0.95, hop2 * 0.08);
      other.root.scale.setScalar(Math.min(1.35, seats.zoom) * (1 + hop2 * 0.1));
      // It was bought to carry something, so it is never quite empty.
      other.update(t, dt, { load: Math.max(0.35, S.load * 0.8) });
      ink.pool(x, at(x, z) + 0.07, z, 2.6, 2.6, TINT.shade, 0.5, 1);
    }

    // The guard cat sits beside the door, and she sees everything.
    dolls.guard.on = g.has("cat") > 0;
    if (dolls.guard.on) {
      S.guard += dt;
      const y = at(...GUARD);
      const { root } = guard;
      const go = clamp(S.guard / 0.28);
      const back = clamp((S.guard - 0.5) / 0.5);
      root.position.set(GUARD[0], y, GUARD[1]);
      root.rotation.set(0, ink.yaw, 0);
      if (S.guard < 1) {
        if (guardWho?.on) S.guardAt.set(guardWho.x, guardWho.y + guardWho.tall * 0.8, guardWho.z);
        const k = go < 1 ? go : 1 - back;
        root.position.lerp(S.guardAt, k);
        root.position.y += Math.sin(k * Math.PI) * 3;
        root.rotation.y = Math.atan2(S.guardAt.x - GUARD[0], S.guardAt.z - GUARD[1]) + (back > 0 ? Math.PI : 0);
        root.rotation.x = -0.5 * Math.cos(k * Math.PI);
        if (go >= 1 && S.guard - dt < 0.28) {
          words.flare(S.guardAt.x, S.guardAt.y, S.guardAt.z, 1.5, TINT.gold);
          fx.dust("snow", S.guardAt, { count: 10 });
        }
        if (S.guard >= 1 - dt) guardWho = null;
      }
      root.scale.setScalar(1.35 * Math.min(1.3, seats.zoom));
      guard.look(Math.sin(t * 0.7) * 0.8, 0.1);
      guard.update(t, dt, {});
      ink.pool(root.position.x, y + 0.07, root.position.z, 1.5, 1.5, TINT.shade, 0.5, 1);
    }

    for (const n of crowd) {
      if (!n.state) continue;
      n.t += dt;
      const { root } = n;
      const i = crowd.indexOf(n);
      const [x, z] = GNOMES[i]!;
      const base = Math.min(1.5, seats.zoom * 1.1);
      if (n.state === 1) {
        const k = clamp(n.t / 0.35);
        root.position.set(x, at(x, z) + Math.sin(k * Math.PI) * 0.8, z);
        root.rotation.set(0, (i % 2 ? -1 : 1) * 0.5 + Math.sin(t * 0.8 + i) * 0.2, 0);
        root.scale.setScalar(base * Math.max(0.01, k));
      } else {
        // He rolls into the way. That was the plan.
        const k = clamp(n.t / 0.2);
        const s = n.who;
        const gx = s?.on ? s.x : x;
        const gz = s?.on ? s.z : z;
        const out = clamp((n.t - 2.6) / 0.5);
        root.position.set(lerp(x, gx, k * 0.8), at(gx, gz) + Math.sin(k * Math.PI) * 0.6 - out * 0.9, lerp(z, gz + 0.5, k * 0.8));
        root.rotation.set(0, ink.yaw, k * 1.5 + Math.sin(n.t * 9) * 0.1 * (1 - out));
        if (out >= 1) {
          n.state = 0;
          root.visible = false;
        }
      }
    }

    for (const b of bolts) {
      b.t += dt;
      if (b.t > b.life) continue;
      const k = b.t / b.life;
      // It jumps to another way 2 times, as lightning does.
      const seed = b.seed + (calm ? 0 : Math.floor(k * 3) * 17);
      const op = (1 - k) * (ink.dim ? 0.15 : ink.big ? 0.6 : 1);
      let [px, py, pz] = [b.ax, b.ay, b.az];
      const n = 7;
      for (let i = 1; i <= n; i++) {
        const q = i / n;
        const j = i < n ? 0.9 : 0;
        const x = lerp(b.ax, b.bx, q) + Math.sin(seed + i * 12.9) * j;
        const y = lerp(b.ay, b.by, q) + Math.sin(seed * 1.3 + i * 7.7) * j * 0.5;
        const z = lerp(b.az, b.bz, q) + Math.sin(seed * 1.7 + i * 4.1) * j;
        ink.line(px, py, pz, x, y, z, ink.least(0.75, 9), b.red ? TINT.hot : TINT.bolt, op * 0.5, 1.6);
        ink.line(px, py, pz, x, y, z, ink.least(0.26, 3.6), TINT.white, op, 2.2);
        [px, py, pz] = [x, y, z];
      }
      ink.glow(b.bx, b.by, b.bz, 7, b.red ? TINT.hot : TINT.bolt, op * 0.8, true);
      ink.glow(b.ax, b.ay, b.az, 5, b.red ? TINT.hot : TINT.bolt, op * 0.5, true);
    }
  }

  /** Good morning: a window goes on, it is bright for a moment, and then it stays warm. */
  function drawMorning(sun: number): void {
    WAKE.forEach(([x, y, z, wide], i) => {
      const k = S.morning - (i < 4 ? MORNING.haus + i * MORNING.gap : MORNING.next + (i - 4) * MORNING.gap);
      if (k < 0) return;
      const pop = Math.exp(-k * 5);
      ink.glow(x, y, z, wide * (1.5 + pop * 1.6), TINT.gold, 0.4 + pop * 0.6, true);
      if (k < 0.45) ink.air(ink.atlas.star, x, y, z + 0.2, wide * Math.sin((k / 0.45) * Math.PI), TINT.white, 1, TINT.gold, k * 2, 1, 0, 1.5);
      // Its light lies on the snow in front of the wall.
      ink.pool(x, at(x, z + 2.4) + 0.12, z + 2.4, wide * 2.4, wide * 1.5, TINT.gold, (0.24 + pop * 0.3) * clamp(k * 4));
    });
    // And the sun lies on everything else. Its light comes from behind the haus, so it wanders to you.
    const far = lerp(-16, 3, sun);
    ink.pool(-4, 0.2, far, 46, 30, TINT.gold, 0.2 * sun);
  }

  /** A hot wave: the street glows like a stove, and the storm blows more snow through its light. */
  function drawHot(g: Raid, t: number, dt: number): void {
    S.hot += ((g.hot && g.phase === "wave" ? 1 : 0) - S.hot) * Math.min(1, dt * 1.8);
    if (S.hot < 0.02) return;
    const breath = calm ? 1 : 1 + Math.sin(t * 2.6) * 0.16;
    ink.pool(0, 0.16, 15.5, 44, 13, TINT.gold, 0.26 * S.hot * breath);
    ink.pool(1.5, 0.17, 8, 22, 17, TINT.gold, 0.18 * S.hot * breath);
    const n = calm ? 12 : 34;
    for (let i = 0; i < n; i++) {
      // Each flake has its own way over the picture, and it never ends.
      const quick = 0.13 + ((i * 0.37) % 1) * 0.1;
      const k = (t * quick * (calm ? 0.5 : 1) + i * 0.618) % 1;
      const x = 17 - k * 34;
      const z = 2 + ((i * 7.3) % 15);
      const warm = i % 3 === 0;
      ink.air(ink.atlas.flake, x, 7.5 - k * 6 + Math.sin(t * 2 + i * 1.7) * 0.5, z, ink.least(0.26 + ((i * 0.23) % 1) * 0.22, 5), warm ? TINT.gold : TINT.white, S.hot * 0.85 * Math.sin(k * Math.PI), warm ? EDGE.gold : EDGE.night, t * 2 + i, 1, 0, warm ? 1.6 : 1.1);
    }
  }

  function light(g: Raid, t: number, dt: number): void {
    const ease = (now: number, goal: number, speed: number): number => now + (goal - now) * Math.min(1, dt * speed);
    const dark = g.outage > 0;
    S.dark = dark ? S.dark + dt : 0;
    // The lamps of the others are smart: no internet, no light. Before they go out they flicker.
    const flick = dark && !calm && S.dark < 0.5 ? (Math.sin(S.dark * 26) > 0 ? 0.8 : 0.1) : dark ? 0 : 1;
    // In the morning the others are awake too. The internet of somebody else does not matter any more.
    S.morning = S.dawn ? S.morning + dt : 0;
    const awake = clamp((S.morning - MORNING.next) / (6 * MORNING.gap));
    mood.next = ease(mood.next, S.dawn ? awake : flick * (1 - S.sun), 14);
    mood.street = ease(mood.street, flick * (1 - S.sun), 14);
    mood.city = ease(mood.city, dark ? 0 : 0.6 * (1 - S.sun), 6);
    // A dark street, and only your windows and your council are bright. Above 0.6 the sky begins to flash.
    const storm = g.boss?.kind === "cloud" ? (g.boss.beat > 1400 && !calm ? 0.68 : 0.5) : dark ? 0.58 : g.boss ? 0.2 : 0;
    mood.storm = ease(mood.storm, storm, dark ? 5 : 1.6);
    mood.aurora = ease(mood.aurora, (g.seats.length / 7) * 0.85 * (1 - S.sun), 1.5);
    // Nothing is left at home: the light of the haus trembles. After the end it goes out.
    let haus = 1;
    if (g.over && g.home === 0) haus = 0;
    else if (g.home === 0) {
      S.trembling += dt;
      const beat = Math.sin(S.trembling * 7) * 0.5 + Math.sin(S.trembling * 17.3) * 0.3 + Math.sin(S.trembling * 41) * 0.2;
      haus = calm ? 0.45 : 0.42 + beat * 0.38;
    } else S.trembling = 0;
    if (S.dawn) haus = 0.3 + 0.7 * clamp((S.morning - MORNING.haus) / (4 * MORNING.gap));
    mood.haus = ease(mood.haus, haus, g.over ? 2 : 18);
    // The sun comes up only for somebody who has held the haus.
    const up = S.dawn && g.phase === "pick" ? 1 : 0;
    if (S.dawn && g.phase === "wave") S.dawn = false;
    S.sun = up > S.sun ? Math.min(1, S.sun + dt / 3.4) : Math.max(0, S.sun - dt / 3);
    const e = S.sun * S.sun * (3 - 2 * S.sun);
    mood.dawn = e * 0.94;
    world.sun(e * 0.86);
    if (S.dawn) drawMorning(e);

    // The gate opens for everybody who comes through it. It is only a gate.
    let open = 0;
    for (const s of foes.shows) if (s.on && s.foe.y < 3 && s.z > 9.2 && s.z < 14.6 && Math.abs(s.x - 1.5) < 2.4) open = 1;
    if (pig.runner && pig.runner.z > 6 && pig.runner.z < 14.6) open = 1;
    S.gate += (open - S.gate) * Math.min(1, dt * (open ? 13 : 3.4));
    world.gate(S.gate < 0.004 ? 0 : S.gate);
  }

  const props: Props = {
    sledAt,
    get flood() {
      return S.wet * (1 - clamp(S.soak));
    },
    get paw() {
      return S.cat === 1 ? paw : null;
    },
    cat(step) {
      if (step === "up") {
        S.cat = 1;
        S.catT = 0;
        S.pet = 9;
      } else if (step === "pet") S.pet = 0;
      else if (step === "down") {
        // She has what she wanted, and she goes. The mug stands.
        S.cat = 3;
        S.catT = S.pet = 0;
      } else if (step === "push") {
        S.cat = 2;
        S.catT = 0;
        S.spill = 0;
        S.soak = 0;
      }
    },
    bolt(ax, ay, az, bx, by, bz, red = false, life = 0.38) {
      let b = bolts[0]!;
      for (const q of bolts) if (q.t > b.t) b = q;
      Object.assign(b, { t: 0, life, ax, ay, az, bx, by, bz, red, seed: Math.random() * 90 });
    },
    shoot(s) {
      const [x, z] = RENTED;
      S.gunGoal = Math.atan2(s.x - x, s.z - z);
      S.muzzle = 0;
      const k = 1.7 * 1.08;
      const y = at(x, z) + 2.2;
      fx.beam(v.set(x + Math.sin(S.gunGoal) * k, y, z + Math.cos(S.gunGoal) * k), new Vector3(s.x, s.y + s.tall * 0.6, s.z), 0xff5164, 0.5, 0.14);
      words.flare(s.x, s.y + s.tall * 0.6, s.z, 0.8, TINT.hot);
    },
    betray(id) {
      S.traitor = 0;
      S.traitorAt = id;
    },
    rent(step) {
      const [x, z] = RENTED;
      if (step === "yes") {
        S.gun = 1;
        S.gunT = 0;
        fx.dust("snow", v.set(x, at(x, z) + 0.4, z), { count: 16 });
        words.ring(x, at(x, z), z, 3.6, TINT.hot, 0.6);
      } else if (step === "sure" || step === "really") S.gunShake = 0;
      else if (step === "bill") {
        S.gunShake = 0;
        fx.paper(v.set(x, at(x, z) + 2.4, z), 5, 0.6);
      } else if (step === "gone") {
        S.gun = 2;
        S.gunT = 0;
        fx.paper(v.set(x, at(x, z) + 2, z), 16, 0.8);
        fx.dust("smoke", v.set(x, at(x, z) + 1, z), { count: 8 });
      }
    },
    jar(step) {
      const [x, z] = JAR;
      const y = at(x, z);
      const open = step !== "bought";
      S.pot = open ? 2 : 1;
      S.potT = 0;
      fx.dust("glint", v.set(x, y + 1.2, z), { count: open ? 34 : 14 });
      words.ring(x, y, z, open ? 5 : 2.6, TINT.teal, 0.6);
      return v.set(x, y + 2, z);
    },
    gnomes(n) {
      crowd.forEach((q, i) => {
        const on = i < n;
        q.who = null;
        if (on && q.state !== 1) q.t = 0;
        q.state = on ? 1 : 0;
        q.root.visible = on;
      });
    },
    trip(f) {
      const s = foes.of(f);
      let best: Gnome | null = null;
      let d = 1e9;
      for (const n of crowd) {
        if (n.state !== 1) continue;
        const q = Math.hypot(n.root.position.x - f.x, n.root.position.z - f.z);
        if (q < d) {
          d = q;
          best = n;
        }
      }
      if (best) Object.assign(best, { state: 2, t: 0, who: s });
      words.flare(f.x, at(f.x, f.z) + 0.6, f.z, 1.3, TINT.gold);
      fx.dust("snow", v.set(f.x, at(f.x, f.z) + 0.3, f.z), { count: 12 });
    },
    pounce(s) {
      S.guard = 0;
      guardWho = s;
      S.guardAt.set(s.x, s.y + s.tall * 0.8, s.z);
      return 0.28;
    },
    bump: () => void (S.bump = 0),
    sunrise: () => void (S.dawn = true),
    draw(g, t, dt) {
      // Only while nobody looks at it, the mug may change its place. At sunrise everybody looks, and the camera stands elsewhere.
      if ((look -= dt) <= 0 && !S.dawn && S.sun === 0 && !S.cat && S.spill < 0 && !S.wet) {
        // At the first pictures the camera may still be on its way.
        look = looks++ < 3 ? 0 : 1;
        choose();
      }
      drawMug(g, t, dt);
      drawGun(g, t, dt);
      drawRest(g, t, dt);
      mac.update(t, dt, { act: g.vote });
      light(g, t, dt);
      drawHot(g, t, dt);
      puppets.update();
    },
    reset() {
      Object.assign(S, { cat: 0, catT: 0, pet: 9, wobble: 0, tip: 0, spill: -1, wet: 0, soak: 0, gun: 0, gunTurn: 0.4, gunGoal: 0.4, gunShake: 9, muzzle: 9, traitor: -1, pot: 0, potT: 9, guard: 9, bump: 9, load: 0, gate: 0, sun: 0, dawn: false, morning: 0, trembling: 0, hot: 0 });
      guardWho = null;
      look = looks = 0;
      brown.set(0);
      brown.root.position.y = 0;
      for (const b of bolts) b.t = 9;
      for (const n of crowd) {
        n.state = 0;
        n.who = null;
        n.root.visible = false;
      }
      for (const [k, d] of Object.entries(dolls)) d.on = k === "mug" || k === "slide" || k === "mac";
      world.gate(0);
      world.sun(0);
    },
  };
  return props;
}
