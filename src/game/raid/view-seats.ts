// The council in the raid: how a seat arrives, speaks, grows, and how it looks when somebody has hushed it.
// Level 1, 2 and 3 must be told apart from far away: rings on the snow, crystals around the stone, and a crown of light.
import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, SRGBColorSpace, Vector3, type Object3D } from "three";
import { clamp, crystal, lerp, noise, PALETTE, Shape } from "../kit";
import type { Made } from "../make";
import { councilSeat, type SeatModel } from "../models/council";
import { LOTS, SEATS } from "../numbers";
import type { Raid } from "./sim.ts";
import type { SeatId } from "./types.ts";
import { Ink, TINT } from "./view-ink";
import { puppet, Puppets, type Puppet } from "./view-puppets";

interface Stand {
  id: SeatId;
  model: SeatModel;
  puppet: Puppet;
  /** What it holds in its hands. An ad hides it. */
  held: Object3D;
  crown: Group;
  collar: Group;
  few: Group;
  many: Group;
  lot: number;
  level: number;
  gold: number;
  /** It stands there. Without it, it is only a wish that hangs over a free place. */
  here: boolean;
  /** Seconds since it left the sky. */
  fall: number;
  landed: boolean;
  /** Seconds since the last new level. */
  grown: number;
  act: number;
  lit: number;
  gray: number;
  wet: number;
  turn: number;
  goal: number;
  size: number;
  hop: number;
  /** Steps that this silence had at its start. For the small clock. */
  hush: number;
  /** Seconds since lightning, since it has said NO in a vote, and since the light at the start of that vote. */
  shock: number;
  no: number;
  flash: number;
  poster: Mesh;
  peel: number;
  /** Seconds since the ad was torn off, or -1. */
  torn: number;
}
export interface Seats {
  readonly all: readonly Stand[];
  draw(g: Raid, t: number, dt: number, wet: number): void;
  of(id: SeatId): Stand;
  built(id: SeatId, lot: number): void;
  up(id: SeatId, level: number, gold: number): void;
  /** It speaks to somebody who stands there. */
  speak(id: SeatId, x: number, z: number, power?: number): void;
  ad(id: SeatId, on: boolean): void;
  shock(id: SeatId, ticks: number): void;
  /** Its turn in a vote: it jumps. */
  no(id: SeatId): void;
  /** All seats of a vote light up, 1 time and in the same moment. */
  flash(id: SeatId): void;
  /** The place of its hands: there a word begins. */
  mouth(id: SeatId, out: Vector3): Vector3;
  /** Somebody wants to put it here. null = nobody does. */
  wish(id: SeatId | null, lot: number | null): void;
  /** How big everything is drawn: more on a small screen. */
  zoom: number;
  readonly poster: MeshBasicMaterial;
  reset(): void;
}

/** Seconds of the fall, and its height. */
const FALL = { seconds: 0.34, height: 17 };
const SIZE = [1, 1, 1.13, 1.27];
const LAMP = [0.4, 0.4, 0.5, 0.62];

function crownOf(): Group {
  const s = new Shape();
  s.aoFloor = 1;
  s.glow(1.5).lathe([[0.6, 0], [0.68, 0.05], [0.68, 0.14], [0.6, 0.18]], 21, PALETTE.amber);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    s.at(Math.cos(a) * 0.65, 0.14, Math.sin(a) * 0.65, -a, 0, -0.16).cyl(0.13, 0.004, i % 2 ? 0.42 : 0.6, 4, PALETTE.amber).end();
    s.glow(2.2).at(Math.cos(a) * (i % 2 ? 0.72 : 0.75), i % 2 ? 0.62 : 0.8, Math.sin(a) * (i % 2 ? 0.72 : 0.75)).blob(0.075, 0.075, 0.075, 0xfff3d0, 0, 1, 4, 6).end().glow(1.5);
  }
  return s.build();
}
function collarOf(): Group {
  const s = new Shape();
  s.aoFloor = 1;
  s.glow(1.7).lathe([[0.58, 0], [0.66, 0.045], [0.58, 0.09]], 24, PALETTE.teal);
  return s.build();
}
function gems(n: number, h: number): Group {
  const s = new Shape();
  s.aoFloor = 1;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    s.at(Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5, a, 0, 0.12);
    crystal(s, h, 0.17, PALETTE.teal, 1.5);
    s.end();
  }
  return s.build();
}

/** A wet poster that hangs over a hood. part = which one of the 4 texts. */
function sheet(part: number): BufferGeometry {
  const [nx, ny] = [12, 12];
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1;
      const v = j / ny;
      const turn = u * 1.2;
      const wave = (noise(i * 0.7 + part * 9, j * 0.5) - 0.5) * 0.16;
      if (v < 0.76) {
        const k = v / 0.76;
        const r = lerp(1.22, 0.7, k) + wave * (1.4 - k);
        // The paper is wet: its lower edge hangs down on both sides.
        pos.push(Math.sin(turn) * r, lerp(0.95 - Math.abs(u) * 0.3 + wave * 1.6, 3.02, k), Math.cos(turn) * r + 0.12);
      } else {
        const k = (v - 0.76) / 0.24;
        pos.push(Math.sin(turn) * 0.7 * (1 - k * 0.35), 3.02 + Math.sin(k * 1.5) * 0.3 + wave * 0.4, lerp(Math.cos(turn) * 0.7 + 0.12, -0.5, k));
      }
      uv.push((part + 0.01 + (i / nx) * 0.98) / 4, v);
      if (i < nx && j < ny) {
        const a = j * (nx + 1) + i;
        index.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
      }
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  return g;
}
const PAPER: readonly (readonly [paper: string, ink: string, burst: string])[] = [["#ff3448", "#ffffff", "#ff6b3d"], ["#ffc93c", "#c4122a", "#ffe58a"], ["#ff5fa8", "#ffffff", "#ff8fc4"], ["#5a34d6", "#ffe45c", "#7f5cf0"]];
function paint(texts: readonly string[]): MeshBasicMaterial {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d")!;
  texts.forEach((text, n) => {
    const [paper, ink, burst] = PAPER[n % PAPER.length]!;
    g.save();
    g.beginPath();
    g.rect(n * 256, 0, 256, 256);
    g.clip();
    g.translate(n * 256 + 128, 128);
    g.fillStyle = paper;
    g.fillRect(-128, -128, 256, 256);
    g.fillStyle = burst;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * 260, Math.sin(a) * 260);
      g.lineTo(Math.cos(a + 0.26) * 260, Math.sin(a + 0.26) * 260);
      g.fill();
    }
    const lines = text.split(" ");
    if (lines.length === 3) lines.splice(0, 2, `${lines[0]} ${lines[1]}`);
    g.fillStyle = ink;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const size = Math.min(92, ...lines.map((l) => {
      g.font = '900 100px "Avenir Next", system-ui, sans-serif';
      return (100 * 216) / Math.max(1, g.measureText(l).width);
    }));
    g.font = `900 ${size}px "Avenir Next", system-ui, sans-serif`;
    lines.forEach((l, i) => g.fillText(l, 0, 14 + (i - (lines.length - 1) / 2) * size * 1.02, 236));
    // Water runs down on it.
    g.globalAlpha = 0.16;
    g.fillStyle = "#10122a";
    for (let i = 0; i < 9; i++) g.fillRect(-124 + i * 29 + ((i * 37) % 17), -128 + ((i * 71) % 90), 5 + (i % 3) * 3, 256);
    g.restore();
  });
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const m = new MeshBasicMaterial({ map, side: DoubleSide, forceSinglePass: true });
  m.color.setScalar(0.96);
  return m;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export function createSeats(made: Made, ink: Ink): Seats {
  const { world, fx, stage, calm } = made;
  const v = new Vector3();
  const paper = paint([1, 2, 3, 4].map((i) => made.w(`ad.${i}`)));
  const sheets = [0, 1, 2, 3].map(sheet);
  const all: Stand[] = SEATS.map((id, i) => {
    const model = councilSeat(id);
    const [crown, collar, few, many] = [crownOf(), collarOf(), gems(3, 0.75), gems(5, 0.95)];
    model.root.add(crown, collar, few, many);
    const poster = new Mesh(sheets[i % 4]!, paper);
    poster.visible = false;
    world.scene.add(poster);
    return {
      id, model, held: model.root.children[1]!.children[1]!, puppet: puppet(model.root), crown, collar, few, many, poster, lot: 0, level: 1, gold: 0, here: false, fall: 9, landed: true, grown: 9, act: 0, lit: 1, gray: 0, wet: 0, turn: 0, goal: 0, size: 1, hop: 9, hush: 1, shock: 9, no: 9, flash: 9, peel: 0, torn: -1,
    };
  });
  const puppets = new Puppets(all.map((s) => s.puppet), true);
  world.scene.add(puppets.group);
  const of = (id: SeatId): Stand => all[SEATS.indexOf(id)]!;
  const wish: { id: SeatId | null; lot: number | null } = { id: null, lot: null };

  function thud(s: Stand, x: number, y: number, z: number): void {
    s.landed = true;
    fx.dust("snow", v.set(x, y + 0.15, z), { count: 26, spread: 1.2, speed: 4.4, up: 3.4, size: 0.42 });
    fx.dust("glint", v.set(x, y + 0.6, z), { count: 12, spread: 0.8, speed: 3.4 });
    fx.ring(v.set(x, y, z), 4.2, PALETTE.teal, 0.55);
    stage.shake(0.34);
  }

  /** What hushes it: an ad, lightning, coffee. And a small clock that tells how long. */
  function trouble(g: Raid, s: Stand, x: number, y: number, z: number, k: number, t: number, dt: number, wet: boolean) {
    const state = g.seat(s.id);
    const { poster } = s;
    if (state?.ad || s.torn >= 0) {
      const held = state?.ad ?? 0;
      s.peel += ((held === 1 ? 1 : 0) - s.peel) * Math.min(1, dt * 14);
      poster.visible = true;
      poster.rotation.set(-s.peel * 0.16, s.turn, s.peel * 0.22 + Math.sin(t * 1.7 + s.lot) * 0.015);
      poster.position.set(x, y + s.peel * 0.3, z);
      poster.scale.setScalar(k * 1.04);
      if (s.torn >= 0) {
        // Torn off: it sails away over the street.
        s.torn += dt;
        const q = s.torn / 0.75;
        poster.position.set(x + q * 3.4, y + 0.3 + Math.sin(q * 2.4) * 3.2, z + q * 4.5);
        poster.rotation.set(q * 3.4, s.turn + q * 2, q * 2.2);
        poster.scale.setScalar(Math.max(0.01, k * (1 - q * 0.55)));
        if (q >= 1) {
          s.torn = -1;
          poster.visible = false;
        }
      }
    } else poster.visible = false;
    if (!state || state.stun <= 0) {
      s.hush = 1;
      return;
    }
    s.hush = Math.max(s.hush, state.stun);
    const top = y + 4.15 * k;
    ink.clock(x, top, z, ink.least(0.42, 9), state.stun / s.hush, wet ? TINT.ice : state.ad ? TINT.red : TINT.bolt);
    // A finger can help here, and only here.
    if (state.ad) ink.air(ink.atlas.arrow, x, top + ink.least(0.75, 15) + Math.abs(Math.sin(t * 5)) * 0.3, z, ink.least(0.6, 13), TINT.red);
    else if (wet) {
      const q = (t * 1.2 + s.lot * 0.37) % 1;
      ink.air(ink.atlas.drop, x + Math.sin(s.lot * 7) * 0.7 * k, y + (2.9 - q * 2.2) * k, z + 0.8 * k, ink.least(0.3, 7), TINT.ice, 1 - q * q);
    } else if (s.shock < 2.4 && !calm && !ink.dim) {
      for (let i = 0; i < 2; i++) {
        const a = Math.floor(t * 17 + i * 3) * 2.4 + i * 2;
        const h = y + (0.9 + ((Math.floor(t * 13 + i) * 0.37) % 1) * 2) * k;
        ink.line(x + Math.cos(a) * 0.9, h, z + Math.sin(a) * 0.9, x + Math.cos(a + 1.1) * 1.05, h + 0.6, z + Math.sin(a + 1.1) * 1.05, 0.22, TINT.bolt, 0.9 * (1 - s.shock / 2.4), 2);
      }
    }
  }

  const seats: Seats = {
    all,
    of,
    zoom: 1,
    poster: paper,
    built(id, lot) {
      Object.assign(of(id), { lot, level: 1, gold: 0, here: true, fall: calm ? FALL.seconds : 0, landed: false, grown: 9, act: 0, size: 1, turn: 0, goal: 0, lit: 1, gray: 0, wet: 0, peel: 0, torn: -1, hush: 1, shock: 9, no: 9, flash: 9, hop: 9 });
    },
    up(id, level, times) {
      const s = of(id);
      s.level = level;
      s.gold = times;
      s.grown = 0;
      s.hop = 0;
      const [x, z] = LOTS[s.lot]!;
      const y = world.heightAt(x, z);
      const gold = level === 3;
      fx.dust("glint", v.set(x, y + 1.6, z), { count: gold ? 34 : 20, spread: 1, speed: 3.6, up: 4.6, color: gold ? PALETTE.amber : PALETTE.teal, size: 0.3 });
      fx.ring(v.set(x, y, z), gold ? 6.2 : 4.4, gold ? PALETTE.amber : PALETTE.teal, 0.7);
      if (gold) stage.shake(0.3);
    },
    speak(id, x, z, power = 1) {
      const s = of(id);
      s.act = Math.max(s.act, 0.24 * power);
      const [sx, sz] = LOTS[s.lot]!;
      s.goal = clamp(wrap(Math.atan2(x - sx, z - sz)), -1.1, 1.1);
    },
    ad(id, on) {
      const s = of(id);
      s.peel = 0;
      if (on) {
        s.torn = -1;
        s.hop = 0;
        s.poster.visible = true;
        const [x, z] = LOTS[s.lot]!;
        fx.dust("drop", v.set(x, world.heightAt(x, z) + 2.4, z), { count: 10, color: 0x9fb8ff, size: 0.2, speed: 2.4, up: 2.4 });
      } else {
        s.torn = 0;
        s.hop = 0;
        const [x, z] = LOTS[s.lot]!;
        fx.paper(v.set(x, world.heightAt(x, z) + 2.6, z), 7, 0.5);
      }
    },
    shock(id, ticks) {
      const s = of(id);
      s.shock = 0;
      s.hush = Math.max(1, ticks);
    },
    no(id) {
      const s = of(id);
      s.no = 0;
      s.hop = 0;
    },
    flash(id) {
      const s = of(id);
      s.flash = 0;
      s.act = 0.2;
    },
    mouth(id, out) {
      const s = of(id);
      const [x, z] = LOTS[s.lot]!;
      const k = s.size * seats.zoom;
      return out.set(x + Math.sin(s.turn) * 0.9 * k, world.heightAt(x, z) + 2.2 * k, z + Math.cos(s.turn) * 0.9 * k);
    },
    wish(id, lot) {
      wish.id = id;
      wish.lot = lot;
    },
    draw(g, t, dt, flood) {
      // 7 lights beside each other make 1 white fog. So each one of them gives less.
      const share = Math.sqrt(Math.min(1, 3 / g.seats.length));
      for (const s of all) {
        const state = g.seat(s.id);
        const ghost = !state && wish.id === s.id && wish.lot !== null;
        // It sat there before anybody looked, so no news has said where: behind the first page the battle is on already.
        if (state && !s.here) Object.assign(s, { lot: state.lot, level: state.level, gold: state.gold });
        s.here = !!state;
        s.puppet.on = !!state || ghost;
        if (!s.puppet.on) {
          s.poster.visible = false;
          continue;
        }
        if (ghost) s.lot = wish.lot!;
        const [x, z] = LOTS[s.lot]!;
        const y = world.heightAt(x, z);
        const { root } = s.model;
        s.fall += dt;
        s.grown += dt;
        s.hop += dt;
        s.shock += dt;
        s.no += dt;
        s.flash += dt;
        s.act = Math.max(0, s.act - dt);
        const level = ghost ? 1 : s.level;
        // Golden: a bigger crown, golden rings and more light. After the fifth time it stays as it is.
        const gold = ghost ? 0 : Math.min(5, s.gold);
        const quiet = !!state && state.stun > 0;
        const wet = quiet && flood > 0.02 && !state.ad;

        // Where it stands: it falls from the sky, or it hangs over a place that somebody looks at.
        const f = ghost ? 1 : clamp(s.fall / FALL.seconds);
        const lift = ghost ? 0.55 + Math.sin(t * 3) * 0.14 : FALL.height * (1 - f * f);
        if (f >= 1 && !s.landed) thud(s, x, y, z);
        const since = s.fall - FALL.seconds;
        let squash = since > 0 && since < 0.5 ? 1 - Math.exp(-since * 9) * Math.cos(since * 24) * 0.34 : 1;
        if (s.hop < 0.4) squash *= 1 + Math.sin((s.hop / 0.4) * Math.PI * 2) * 0.13 * (1 - s.hop / 0.4);
        const jump = s.hop < 0.3 ? Math.sin((s.hop / 0.3) * Math.PI) * (s.no < 0.3 ? 0.9 : 0.45) : 0;
        s.size += ((ghost ? 0.94 : SIZE[level]! * (1 + 0.025 * gold)) - s.size) * Math.min(1, dt * 9);
        const k = s.size * seats.zoom * (1 + (s.no < 0.34 ? Math.sin((s.no / 0.34) * Math.PI) * 0.26 : 0));
        s.goal *= Math.exp(-dt * 0.5);
        s.turn += wrap(s.goal + ink.yaw * 0.55 - s.turn) * Math.min(1, dt * 9);
        root.position.set(x, y + lift + (calm ? 0 : jump), z);
        root.rotation.y = s.turn;
        root.scale.set(k / Math.sqrt(squash), k * squash, k / Math.sqrt(squash));

        // Awake or a stone, dry or wet. In an outage it is as bright as always: your council needs nobody.
        const awake = quiet ? 0 : 1;
        s.lit += (awake * (g.outage ? 1.16 : 1) - s.lit) * Math.min(1, dt * 8);
        s.gray += ((quiet && !wet && !state.ad ? 1 : 0) - s.gray) * Math.min(1, dt * 8);
        s.wet += ((wet ? 1 : 0) - s.wet) * Math.min(1, dt * (wet ? 6 : 1.4));
        const p = s.puppet;
        p.lit = s.lit;
        p.gray = s.gray;
        p.wet = s.wet;
        p.flash = (ink.dim ? 0.5 : 1) * Math.max(calm ? 0 : Math.max(0, 1 - s.grown / 0.35), s.flash < 0.3 ? 0.7 * (1 - s.flash / 0.3) : 0, s.shock < 0.22 && !calm && !ink.dim ? 0.9 * (1 - s.shock / 0.22) : 0);
        s.model.update(t, dt, { awake: Math.min(1, s.lit), act: s.act > 0 ? 1 : 0 });

        // What the levels bring.
        const pop = clamp(s.grown / 0.45);
        const spring = pop >= 1 ? 1 : 1 + 2.7 * Math.pow(pop - 1, 3) + 1.7 * Math.pow(pop - 1, 2);
        const on = Math.min(1, s.lit);
        const bare = !state?.ad;
        s.held.scale.setScalar(bare ? 1 : 1e-3);
        s.collar.visible = level === 2 && bare;
        s.crown.visible = level === 3;
        s.few.visible = level === 2;
        s.many.visible = level === 3;
        const float = 3.32 + Math.sin(t * 1.9 + s.lot) * 0.06 - (1 - on) * 0.5;
        if (level === 2) {
          s.collar.position.y = float;
          s.collar.scale.setScalar(Math.max(0.01, spring));
          s.few.scale.setScalar(Math.max(0.01, spring));
          s.few.position.y = 0.42 + on * (0.18 + Math.sin(t * 1.6 + s.lot) * 0.09);
          s.few.rotation.y += dt * 0.7 * on;
        } else if (level === 3) {
          s.crown.position.y = float + 0.02;
          s.crown.rotation.y += dt * (0.5 + s.act * 9) * on;
          s.crown.rotation.z = (1 - on) * 0.3;
          s.crown.scale.setScalar(Math.max(0.01, spring) * (1.05 + 0.09 * gold));
          s.many.scale.setScalar(Math.max(0.01, spring));
          s.many.position.y = 0.42 + on * (0.3 + Math.sin(t * 1.6 + s.lot) * 0.12);
          s.many.rotation.y += dt * (1 + s.act * 7) * on;
        }

        // Light and shade on the snow.
        const near = 1 - clamp(lift / 9);
        ink.pool(x, y + 0.06, z, 4.1 * k * near, 4.1 * k * near, TINT.shade, 0.62 * near, 1);
        const act = s.act * (ink.dim ? 0.3 : 1);
        const lamp = LAMP[level]! * on * (1 + act * 2) * share;
        const color = level === 3 ? TINT.gold : TINT.deep;
        ink.pool(x, y + 0.12, z, 5.6 * k, 5.6 * k, TINT.deep, lamp * near);
        const hx = x + Math.sin(s.turn) * 0.95 * k;
        const hz = z + Math.cos(s.turn) * 0.95 * k;
        ink.glow(hx, y + lift + 1.95 * k, hz, (2.1 + act * 7 + level * 0.25) * k, TINT.deep, 0.3 * on * (1 + act * 3) * share);
        if (!ghost && since > 0) {
          const grow = clamp(since / 0.4);
          const turn = t * 0.035;
          for (let i = 1; i <= level; i++) {
            const fresh = i === level && s.grown < 0.6 ? 1 + (1 - s.grown / 0.6) * 0.9 : 1;
            ink.ring(x, y + 0.13, z, (1.42 + i * 0.36) * k * grow * fresh, i === 3 || gold ? TINT.gold : TINT.teal, (0.36 + level * 0.14) * (0.25 + 0.75 * on), i === 3 ? 0.88 : 0.91, 0, i === 1 ? 0 : i * 8, (i % 2 ? 1 : -1) * turn, 1.15);
          }
          // Level 3: a pillar of light over the crown, visible from the end of the street. The robe itself stays dark.
          if (level > 1) {
            const h = level === 3 ? 5.5 : 4.2;
            const strong = (level === 3 ? 0.3 + 0.07 * gold : 0.14) * on * (0.85 + Math.sin(t * 2.3 + s.lot) * 0.15) * share + Math.max(0, 1 - s.grown / 0.5) * 0.5;
            const from = level === 3 ? 3.5 * k : 1;
            ink.line(x, y + from, z, x, y + from + h * k, z, (level === 3 ? 1.9 + 0.2 * gold : 1.6) * k, color, strong, 1, false);
          }
          if (level === 3) ink.glow(x, y + lift + 3.7 * k, z, 2.7 * k, TINT.gold, 0.15 * on);
        }
        // The way down from the sky.
        if (!ghost && f < 1) ink.line(x, y + lift, z, x, y + lift + 9, z, 1.7, TINT.teal, 0.85, 1.8);

        trouble(g, s, x, y, z, k, t, dt, wet);
      }
      puppets.update();
    },
    reset() {
      wish.id = wish.lot = null;
      for (const s of all) {
        s.here = s.puppet.on = s.poster.visible = false;
        Object.assign(s, { level: 1, gold: 0, act: 0, torn: -1, peel: 0, wet: 0, gray: 0, lit: 1, hush: 1, shock: 9, no: 9, flash: 9, grown: 9, hop: 9, fall: 9, landed: true, size: 1 });
      }
      puppets.update();
    },
  };
  return seats;
}
export type { Stand };
