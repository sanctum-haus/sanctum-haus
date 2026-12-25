// Puts all parts together. Every part of the game gets 1 object with everything in it.
import { createAudio, type Sfx } from "./audio";
import { Cast } from "./actors";
import { Clock } from "./clock";
import { createFx } from "./fx";
import { panOf, playShot, snowTurn, type Game } from "./game";
import { createHud, UPRIGHT } from "./hud";
import { openStudio, photograph } from "./icons";
import type { InputEvents } from "./input";
import { kinds } from "./kinds";
import { clamp } from "./kit";
import { createLawn } from "./lawn";
import { createLoop, type Loop } from "./loop";
import { councilSeat } from "./models/council";
import { GARDEN, type SeatId } from "./numbers";
import { createShouts } from "./shout";
import { createStage, type Insets, type Quality } from "./stage";
import { EN, speaker } from "./words";
import { CALM, createWorld } from "./world";
import { Vector3, type Object3D } from "three";

export interface Made extends Game {
  /** Builds all shaders of the game, while the page goes on. After that, no picture has to wait for one. */
  warm(more?: Object3D[]): Promise<unknown>;
  /** 1 step of game time, without a picture. */
  step(dt: number): void;
  /** Draws 1 picture. */
  frame(dt: number): void;
  /** An empty street, a new clock. Everything that still waits on the old clock ends. */
  reset(): void;
  input: InputEvents;
  /** How much of the picture the words and the buttons of this part cover. null = nothing. */
  room: (() => Insets) | null;
  loop: Loop;
  resize(): void;
}

/** With the sound off, these sounds are a word in the picture: the ones that carry a joke. */
const WORD: Partial<Record<Sfx, string>> = {
  clack: "snd.clack", pfft: "snd.pfft", place: "snd.thud",
};
interface SoundWord {
  text: string;
  at: Vector3;
  /** It may not appear before this second. */
  from: number;
  moved?: boolean;
}
/** Seconds between 2 such words. */
const WORD_GAP = 0.4;
/** Seconds until a new bubble stands still. */
const BUBBLE = 0.35;
/** Everything on the screen that somebody has to read or to press. A word of a sound never lies on it. */
const TEXTS = ".g-say.on p, .g-act, .g-tag, .g-pop, .g-word > *, .g-tools button";
/** Then it stands higher or lower, in pixels. */
const ASIDE = [0, -44, 44, -88, 88, -132, 132];
/** The whole picture is free. */
const FREE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

export function make(root: HTMLElement, o: { calm?: boolean; quality?: Quality; words?: Record<string, string>; cells?: number; flakes?: number; shadow?: number } = {}): Made {
  const canvas = root.querySelector("canvas")!;
  const calm = o.calm ?? false;
  const world = createWorld({ cells: o.cells, flakes: o.flakes, shadow: o.shadow });
  const stage = createStage(canvas, world.scene, { quality: o.quality, still: calm });
  const fx = createFx({ calm });
  const words = speaker(o.words ?? EN);
  const hud = createHud(root, calm);
  const audio = createAudio();
  const shouts = createShouts((text, x, z, size) => world.stamp(text, x, z, snowTurn(g.phone) + (Math.random() - 0.5) * 0.5, size), calm);
  const lawn = createLawn(GARDEN.length, world.heightAt);
  world.scene.add(fx.group, shouts.group, lawn.group);
  const icons = new Map<SeatId, HTMLCanvasElement>();
  /** A photograph lies in a corner of the canvas. The street must be there again before the browser shows it. */
  let dirty = false;
  const redraw = () => {
    if (dirty) g.frame(0);
  };
  let lastWord = -WORD_GAP;
  /** It waits for the picture: then all bubbles stand on their place, and it can find a free one. */
  let word: SoundWord | null = null;
  /** The words that stand in the picture now. */
  let shown: { word: SoundWord; node: Element }[] = [];
  function drawWord(w: SoundWord): void {
    const p = stage.toScreen(w.at);
    const edge = g.room?.() ?? FREE;
    const box = root.getBoundingClientRect();
    const half = w.text.length * 5.5 + 8;
    const x = clamp(p.x, edge.left + half, box.width - edge.right - half);
    const texts = [...root.querySelectorAll(TEXTS)].map((n) => n.getBoundingClientRect()).filter((b) => b.width && b.right - box.left > x - half && b.left - box.left < x + half);
    // It is 12 px high to both sides, and it goes up 46 px while it melts.
    const y = ASIDE.map((d) => clamp(p.y + d, edge.top + 60, box.height - edge.bottom - 14)).find((y) => texts.every((b) => b.bottom - box.top < y - 58 || b.top - box.top > y + 12));
    if (y === undefined) return;
    shown.push({ word: w, node: hud.pop(x, y, w.text) });
    lastWord = g.clock.t;
  }
  /** A bubble that comes later takes the place of the word. The word comes back beside it, but only 1 time: it must not jump around. */
  function giveWay(): void {
    shown = shown.filter((s) => s.node.isConnected);
    if (!shown.length) return;
    const bubbles = [...root.querySelectorAll(".g-tag")].map((n) => n.getBoundingClientRect());
    for (const { word: w, node } of shown) {
      const a = node.getBoundingClientRect();
      if (!bubbles.some((b) => b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top)) continue;
      node.remove();
      if (!w.moved) word ??= { ...w, from: g.clock.t + BUBBLE, moved: true };
    }
  }

  const g: Made = {
    world, stage, fx, shouts, lawn, hud, audio, calm,
    clock: new Clock(),
    cast: null as unknown as Cast,
    w: words.w,
    phone: false,
    on: {},
    room: null,
    sfx(name, at, s = {}) {
      if (audio.on) return audio.play(name, { gain: s.gain, pitch: s.pitch, pan: panOf(g, at, Math.max(1, canvas.clientWidth)) });
      const key = s.word ?? WORD[name];
      if (!key || !at || word || g.clock.t - lastWord < WORD_GAP) return;
      word = { text: words.w(key), at: new Vector3(at.x, 2.4, at.z), from: g.clock.t };
    },
    icon(seat) {
      let c = icons.get(seat);
      if (!c) {
        if (!dirty) queueMicrotask(redraw);
        dirty = true;
        const m = councilSeat(seat);
        m.update(0.4, 0.016, { awake: 1, act: 0.4 });
        icons.set(seat, (c = photograph(stage.renderer, m.root)));
      }
      return c;
    },
    shot: (_name, seconds = 0) => stage.look(playShot(g.phone), calm ? Math.min(seconds, 0.01) : seconds),
    warm: (more = []) => Promise.all([stage.warm(more.length ? kinds().add(...more) : kinds()), openStudio(stage.renderer, stage.camera)]),
    step(dt) {
      g.clock.tick(dt);
      hud.tick(dt);
    },
    reset() {
      const t = g.clock.t;
      g.clock.stop();
      g.clock = new Clock();
      // The time goes on, so that nothing in the picture jumps.
      g.clock.t = t;
      g.cast.clock = g.clock;
      g.on = {};
      g.cast.clear();
      fx.clear();
      shouts.clear();
      lawn.range(0, 0, 0);
      GARDEN.forEach((_, i) => lawn.crystal(i, 0, 0, 0, 0));
      hud.reset();
      audio.reset();
      word = null;
      world.clearMarks();
      world.gate(0);
      world.sun(0);
      Object.assign(world.mood, CALM);
      canvas.style.cssText = "";
    },
    frame(dt) {
      dirty = false;
      const t = g.clock.t;
      g.cast.update(t, dt);
      lawn.update(t);
      shouts.update(dt);
      fx.update(t, dt);
      world.eye = stage.camera.position.length();
      world.update(t, dt);
      fx.scale(canvas.height / (2 * Math.tan((stage.camera.fov * Math.PI) / 360)));
      stage.frame(t, dt);
      giveWay();
      if (!word || t < word.from) return;
      drawWord(word);
      word = null;
    },
    input: {
      tap: (x, y) => g.on.tap?.(x, y),
      key: (k) => g.on.key?.(k),
    },
    loop: null as unknown as Loop,
    resize() {
      stage.resize();
      g.phone = matchMedia(UPRIGHT).matches;
      stage.setInsets(g.room?.() ?? FREE);
    },
  };
  g.cast = new Cast(world, stage, fx, hud, g.clock, (a) => g.sfx("place", a));
  g.loop = createLoop(canvas, (dt, real) => {
    g.step(dt);
    g.frame(real);
  });
  g.resize();
  return g;
}
