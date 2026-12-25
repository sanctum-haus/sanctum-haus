// What the raid sounds like. Somebody who shuts his eyes must still know what happens, and on which side.
//
// - Yours is wood, skin, strings and voices. Theirs is square, tinny, and never quite in tune.
// - What you stop yourself plays the notes F G A C D, 1 step higher each time. The band plays the same notes.
// - Each recipe is made and measured 1 time (see audio.ts). After that it costs 1 voice.
import type { Band, GameAudio, Kit, Manner, Recipe, Ring } from "../audio";
import type { Cue, RaidSound } from "./parts";
import { WAY, type Raid } from "./sim";
import { TICKS, type Foe, type FoeKind, type News, type SeatId, type TwistId } from "./types";

// ---------------------------------------------------------------- the tools of the recipes

const into = (k: Kit, to: AudioNode, type: BiquadFilterType, f: number, q = 0.8): BiquadFilterNode => {
  const x = k.filter(type, f, q);
  x.connect(to);
  return x;
};
/** Noise through a door that moves: wind, paper, breath. */
function sweep(k: Kit, to: AudioNode, t: number, dur: number, vel: number, f0: number, f1: number, q = 1.2, attack = dur * 0.3): void {
  const x = into(k, k.env(to, t, vel, attack, dur - attack), "bandpass", f0, q);
  x.frequency.setValueAtTime(f0, t);
  x.frequency.exponentialRampToValueAtTime(f1, t + dur);
  k.noise(t, dur, x);
}
/** Paper: many small folds. */
function crumple(k: Kit, to: AudioNode, t: number, dur: number, n: number, vel: number, f = 3200): void {
  for (let i = 0; i < n; i++) k.burst(t + (dur * i) / n + Math.random() * 0.015, "bandpass", f * (0.6 + Math.random() * 0.9), 1.2, 0.03 + Math.random() * 0.03, vel * (0.4 + Math.random() * 0.6), to);
}
/** Wood, hit with a knuckle or a stick. */
function wood(k: Kit, to: AudioNode, t: number, f: number, vel: number): void {
  k.tone("sine", f, t, 0.07, k.env(to, t, vel, 0.001, 0.07), f * 0.82);
  k.burst(t, "bandpass", f * 1.9, 3, 0.025, vel * 0.9, to);
}
function zither(k: Kit, to: AudioNode, notes: readonly string[], t: number, gap: number, vel: number, dur = 0.7): void {
  notes.forEach((n, i) => k.pluck(k.hz(n), t + i * gap, vel, to, dur));
}
/** A warm tone of a bow, with a hand that trembles a little. */
function bow(k: Kit, to: AudioNode, f: number, t: number, dur: number, vel: number): void {
  const g = k.gain(0, to);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + Math.min(0.06, dur / 3));
  g.gain.linearRampToValueAtTime(vel * 0.75, t + dur * 0.75);
  g.gain.linearRampToValueAtTime(0, t + dur);
  const body = k.filter("peaking", 2500, 1.1, 6);
  body.connect(into(k, into(k, g, "highpass", 230), "lowpass", 4200));
  const hand = k.gain(0);
  hand.gain.setValueAtTime(0, t);
  hand.gain.linearRampToValueAtTime(f * 0.007, t + Math.min(0.3, dur));
  k.tone("sine", 5.4, t, dur, hand);
  for (const c of [0.9972, 1.0028]) hand.connect(k.tone("sawtooth", f * c, t, dur, body).frequency);
}
/** 2 horns that blow the same note. The harder they blow, the brighter they are. */
function brass(k: Kit, to: AudioNode, f: number, t: number, dur: number, vel: number, bright = 1900, slide = f): void {
  const x = into(k, k.held(to, t, vel, dur, 0.018), "lowpass", 400, 1.2);
  x.frequency.setValueAtTime(400, t);
  x.frequency.linearRampToValueAtTime(bright, t + Math.min(0.09, dur / 2));
  x.frequency.linearRampToValueAtTime(bright * 0.6, t + dur);
  for (const c of [0.997, 1.004]) k.tone("sawtooth", f * c, t, dur, x, slide * c);
}
/** 1 coin on a stone. */
function clink(k: Kit, to: AudioNode, t: number, f: number, vel: number): void {
  k.bell(f, t, vel * 0.8, to, 0.08);
  k.bell(f * 1.335, t + 0.03, vel, to, 0.14);
}
/** He is in front of somebody: C, F, A. */
function climb(k: Kit, to: AudioNode): void {
  for (const [i, n] of ["C5", "F5", "A5"].entries()) {
    const l = i === 2 ? 0.17 : 0.09;
    k.tone("triangle", k.hz(n), i * 0.09, l, k.held(to, i * 0.09, 0.5, l, 0.008));
    k.pluck(k.hz(n), i * 0.09, 0.5, to, 0.3);
    k.bell(k.hz(n), i * 0.09, 0.18, to, 0.25);
  }
}

/** Where the 3 loud places of a mouth lie, in hertz. */
const MOUTH = { n: [255, 1150, 2350], O: [600, 960, 2550], o: [450, 830, 2450], u: [330, 720, 2300], a: [740, 1180, 2650], e: [480, 1750, 2500], i: [290, 2150, 2950], m: [240, 900, 2100] } as const;
type Vowel = keyof typeof MOUTH;
interface Say {
  /** Pitch at the beginning and at the end. */
  f: readonly [number, number];
  dur: number;
  /** A bigger head has a lower voice, also on the same tone. */
  size?: number;
  vel?: number;
  /** When which vowel is reached: 0 to 1 of `dur`. */
  path: readonly (readonly [at: number, v: Vowel])[];
  /** How loud, on the same way. */
  open: readonly (readonly [at: number, vel: number])[];
  rough?: number;
}
/** A voice: 2 cords that swing, and a mouth with 3 rooms. */
function say(k: Kit, to: AudioNode, t: number, o: Say): void {
  const { dur, size = 1 } = o;
  const g = k.gain(0, to);
  g.gain.setValueAtTime(0, t);
  for (const [at, v] of o.open) g.gain.linearRampToValueAtTime(v * (o.vel ?? 1), t + Math.max(0.004, at * dur));
  g.gain.linearRampToValueAtTime(0, t + dur);
  const cords = o.rough ? k.shaper(o.rough) : k.gain(1);
  [1, 0.6, 0.28].forEach((loud, i) => {
    const x = into(k, k.gain(loud, g), "bandpass", 500, [4, 7, 9][i]!);
    x.frequency.setValueAtTime(MOUTH[o.path[0]![1]][i]! / size, t);
    for (const [at, v] of o.path) x.frequency.linearRampToValueAtTime(MOUTH[v][i]! / size, t + Math.max(0.002, at * dur));
    cords.connect(x);
  });
  k.tone("sawtooth", o.f[0], t, dur, k.gain(0.5, cords), o.f[1]);
  k.tone("sawtooth", o.f[0] * 1.008, t, dur, k.gain(0.4, cords), o.f[1] * 1.011);
}
const NO: Pick<Say, "path" | "open"> = {
  path: [[0, "n"], [0.13, "n"], [0.27, "O"], [0.62, "o"], [1, "u"]],
  open: [[0.04, 0.42], [0.14, 0.45], [0.26, 1], [0.62, 0.85], [0.8, 0.35]],
};
const no = (k: Kit, to: AudioNode, t: number, f: number, dur: number, size = 1.1, vel = 1, rough = 1.6): void => say(k, to, t, { ...NO, f: [f * 1.08, f * 0.8], dur, size, vel, rough });
/** The stamp under the word: a board, a skin, and the snow that jumps away from it. */
function stamp(k: Kit, to: AudioNode, t: number, vel: number): void {
  k.drum(t, 190, 48, 0.17, vel, to);
  k.burst(t, "bandpass", 780, 1.2, 0.045, vel * 0.9, to);
  k.burst(t, "bandpass", 2300, 1.5, 0.014, vel * 0.55, to);
  sweep(k, to, t + 0.03, 0.2, vel * 0.13, 5200, 2600, 0.6, 0.02);
}

// ---------------------------------------------------------------- your own things

/** Sizes of your council in the vote: the deepest first. All of them stand in the scale of the band. */
const CHAIRS = ["D2", "F2", "G2", "A2", "C3", "D3", "F3"];
/** The way up of a combo. */
const LADDER = ["F4", "G4", "A4", "C5", "D5", "F5", "G5", "A5", "C6", "D6", "F6", "G6", "A6"];

/** 1 bell for each thing that is at home in the morning, the deepest first. */
const MORNING = ["F4", "G4", "A4", "C5", "D5", "F5", "G5", "A5", "C6", "D6"];
/** The coins of a hot wave. */
const COINS = ["F5", "G5", "A5", "C6", "D6", "F6", "G6", "A6", "C7", "D7"];

/** All recipes. The first ones are ready first, so the NO is there before anybody can press. */
export const SOUNDS = {
  /** The best sound of the game: deep, short, a stamp and a word. */
  no: { secs: 0.4, db: 4, takes: 3, gap: 0.04, most: 3, rank: 3, make: (k, to, n) => { stamp(k, to, 0, 0.8); no(k, to, 0, [104, 98, 110][n]!, [0.3, 0.33, 0.28][n]!, 1.12, 1.5); } },
  /** It has met 3 or more. */
  noBig: { secs: 0.75, db: 5.5, takes: 2, gap: 0.04, most: 2, rank: 3, make: (k, to, n) => { const h = k.hall(to, 0.16); stamp(k, h, 0, 1); k.drum(0.01, 88, 34, 0.34, 0.7, to); no(k, h, 0, [87, 82][n]!, 0.38, 1.18, 1.7, 2.4); } },
  /** No breath left: only air comes out. */
  dry: { secs: 0.26, db: -6, gap: 0.18, rank: 2, make: (k, to) => { sweep(k, to, 0, 0.2, 0.6, 900, 480, 2.5, 0.03); sweep(k, to, 0, 0.16, 0.25, 2400, 1500, 3, 0.02); k.drum(0.02, 120, 80, 0.05, 0.2, to); } },
  /** A brush over snow. */
  wipe: { secs: 0.2, db: -8, takes: 4, gap: 0.05, most: 3, rank: 1, make: (k, to, n) => { sweep(k, to, 0, 0.17, 0.6, 2100 + n * 420, 4200 + n * 500, 0.9, 0.05); k.burst(0.02, "bandpass", 620 + n * 60, 2, 0.05, 0.2, to); } },
  /** 1 step of the ladder: a wooden key, a small bell above it. */
  rung: { secs: 0.5, db: -3, takes: LADDER.length, gap: 0.04, most: 5, rank: 2, make: (k, to, n) => { const f = k.hz(LADDER[n]!); k.tone("sine", f, 0, 0.4, k.env(to, 0, 0.8, 0.002, 0.4)); k.tone("triangle", f / 2, 0, 0.16, k.env(to, 0, 0.35, 0.002, 0.16)); k.tone("sine", Math.min(4700, f * 3.96), 0, 0.09, k.env(to, 0, 0.3, 0.001, 0.09)); k.burst(0, "bandpass", 1900, 2, 0.012, 0.5, to); } },
  /** The combo counts double, 3 times, ... 10 times. */
  mult: { secs: 1, db: -1, takes: 7, gap: 0.2, rank: 2, wide: true, make: (k, to, n) => { const h = k.hall(to, 0.3); for (let i = 0; i < 3 + Math.min(3, n); i++) k.bell(k.hz(LADDER[Math.min(12, 3 + n + i)]!), i * 0.045, 0.3, h, 0.4); } },
  slip: { secs: 0.34, db: -8, gap: 0.5, rank: 1, make: (k, to) => { for (const [d, f] of [[0, 440], [0.09, 349.2], [0.18, 293.7]] as const) wood(k, to, d, f, 0.6); } },
  crystal: { secs: 0.7, db: -5, takes: 5, gap: 0.05, most: 3, rank: 2, make: (k, to, n) => { const f = k.hz(["A5", "C6", "D6", "F6", "G6"][n]!); k.bell(f, 0, 0.5, to, 0.5); k.bell(f * 1.4983, 0.05, 0.3, to, 0.45); k.burst(0, "highpass", 6000, 1, 0.02, 0.3, to); } },
  coin: { secs: 0.24, db: -10, takes: 3, gap: 0.09, most: 2, rank: 0, make: (k, to, n) => { const f = [1760, 2093, 2349][n]!; k.bell(f, 0, 0.4, to, 0.09); k.bell(f * 1.335, 0.055, 0.5, to, 0.15); } },
  built: { secs: 0.75, db: 0, gap: 0.05, rank: 2, make: (k, to) => { const h = k.hall(to, 0.15); k.drum(0, 130, 42, 0.26, 0.9, h); wood(k, h, 0, 260, 0.7); wood(k, h, 0.09, 330, 0.4); zither(k, h, ["D4", "A4", "D5"], 0.1, 0.035, 0.5, 0.45); } },
  /** Stronger: the higher the level, the longer the run. */
  up: { secs: 1.1, db: 0, takes: 2, gap: 0.05, rank: 2, make: (k, to, n) => { const h = k.hall(to, 0.2); k.drum(0, 120, 50, 0.16, 0.6, h); const run = n ? ["D4", "F4", "A4", "C5", "D5", "F5", "A5"] : ["D4", "F4", "A4", "D5"]; zither(k, h, run, 0, 0.05, 0.6, 0.5); k.bell(k.hz(n ? "D6" : "A5"), run.length * 0.05, 0.3, h, 0.5); } },

  // -------------------------------------------------------------- the race, and what a button says
  pass: { secs: 0.75, db: 1, gap: 0.6, rank: 3, wide: true, make: (k, to) => climb(k, k.hall(to, 0.2)) },
  /** The same, and a horn answers: nobody is in front of him any more. */
  lead: { secs: 1.8, db: 2.5, gap: 1, rank: 3, wide: true, make: (k, to) => { const h = k.hall(to, 0.3); climb(k, h); k.drum(0.4, 140, 50, 0.3, 0.8, h); for (const [n, d, l] of [["C4", 0.4, 0.12], ["C4", 0.54, 0.1], ["F4", 0.66, 0.62]] as const) { brass(k, h, k.hz(n), d, l, 0.4, 2400); brass(k, h, k.hz(n) * 0.7492, d, l, 0.26, 1500); } k.bell(k.hz("A5"), 0.68, 0.25, h, 0.8); } },
  /** 2 knocks on wood. It says no, and it is not angry. */
  deny: { secs: 0.3, db: -1, gap: 0.14, most: 1, rank: 3, make: (k, to) => { const x = into(k, to, "lowpass", 900); wood(k, x, 0, 247, 0.9); wood(k, x, 0.1, 208, 0.8); } },
  /** 1 bell. All 7 have heard it. */
  ready: { secs: 2.8, db: 0, gap: 1, most: 1, rank: 3, wide: true, make: (k, to) => { const h = k.hall(to, 0.35); const f = k.hz("F5"); k.bell(f, 0, 0.6, h, 2.2); k.bell(f * 1.002, 0, 0.3, h, 2.4); k.tone("sine", f / 2, 0, 1.8, k.env(h, 0, 0.25, 0.004, 1.8)); k.burst(0, "bandpass", 2400, 2, 0.015, 0.5, h); } },

  // -------------------------------------------------------------- the pig
  /** Coins fall into a jar, and somebody inside likes it. */
  pigFed: { secs: 1.15, db: 0, takes: 2, gap: 0.5, rank: 3, make: (k, to, n) => { [0, 0.07, 0.13, 0.2, 0.25].forEach((d, i) => { clink(k, to, d, [1568, 1319, 1760, 1480, 1976][(i + n) % 5]!, 0.45); k.burst(d, "bandpass", 700, 4, 0.05, 0.3, to); }); for (const [d, f, l] of [[0.42, 175, 0.16], [0.63, 220, 0.24]] as const) say(k, to, d, { f: [f, f * 1.35], dur: l, size: 0.86, vel: 1.5, rough: 3, path: [[0, "o"], [0.4, "e"], [1, "i"]], open: [[0.12, 1], [0.5, 0.9]] }); } },
  /** The lever, 3 wheels that stop, and then it pays. The more points, the more coins. */
  pigYours: { secs: 1.6, db: 2, takes: 3, gap: 0.8, rank: 3, wide: true, make: (k, to, n) => { const h = k.hall(to, 0.12); wood(k, h, 0, 300, 0.9); k.drum(0, 170, 70, 0.1, 0.6, h); for (let i = 0; i < 9; i++) k.burst(0.05 + i * 0.03, "bandpass", 1900 + (i % 3) * 300, 5, 0.012, 0.5, h); for (const [i, m] of ["F5", "A5", "C6"].entries()) { k.bell(k.hz(m), 0.3 + i * 0.09, 0.5, h, 0.4); wood(k, h, 0.3 + i * 0.09, 420, 0.4); } const all = [9, 15, 21][n]!; for (let i = 0; i < all; i++) clink(k, h, 0.58 + (i / all) * [0.5, 0.7, 0.82][n]! + Math.random() * 0.012, k.hz(COINS[2 + ((i * 3) % 5) + (i > all / 2 ? 1 : 0)]!), 0.28 + 0.1 * Math.random()); } },
  /** It runs away to the right, and 1 coin falls out. */
  pigGone: { secs: 1.7, db: 1.5, gap: 0.8, rank: 3, wide: true, make: (k, to) => { const far = k.gain(1, k.move(to, -0.2, 1, 0, 0.95)); far.gain.setValueAtTime(1, 0.3); far.gain.linearRampToValueAtTime(0.12, 0.95); for (const [d, a, b, l] of [[0, 620, 980, 0.3], [0.33, 900, 640, 0.2], [0.56, 840, 560, 0.34]] as const) say(k, far, d, { f: [a, b], dur: l, size: 0.7, rough: 1.5, vel: 1.1, path: [[0, "e"], [0.3, "i"], [1, "e"]], open: [[0.08, 1], [0.6, 0.9]] }); for (let i = 0; i < 11; i++) wood(k, far, 0.06 + i * 0.08, i % 2 ? 330 : 280, 0.5); [1, 1.2, 1.32, 1.39, 1.43].forEach((d, i) => clink(k, to, d, 1760 - i * 25, 0.6 - i * 0.11)); } },
  /** 1 more for the pig: quiet, and a little higher each time. */
  pigCoin: { secs: 0.22, db: -12, takes: COINS.length, gap: 0.09, most: 2, rank: 1, make: (k, to, n) => clink(k, to, 0, k.hz(COINS[n]!), 0.5) },

  /** 7 chairs, from the deepest to the highest. */
  chair: { secs: 0.55, db: 2, takes: 7, gap: 0, most: 7, rank: 3, make: (k, to, n) => { const f = k.hz(CHAIRS[n]!); k.drum(0, 150, 46, 0.14, 0.8, to); wood(k, to, 0, 210 + n * 30, 0.5); no(k, to, 0, f, 0.42, 1.24 - n * 0.045, 1.6, 2); } },
  chord: { secs: 1.9, db: 3, wide: true, gap: 0.5, rank: 3, make: (k, to) => { const h = k.hall(to, 0.35); k.drum(0, 105, 33, 0.6, 1, h); for (const n of ["F2", "C3", "F3", "A3", "C4"]) { const x = into(k, k.env(h, 0, 0.3, 0.012, 1.3), "lowpass", 1700); k.tone("sawtooth", k.hz(n), 0, 1.35, x); k.tone("sawtooth", k.hz(n) * 1.005, 0, 1.35, x); } k.bell(k.hz("C5"), 0, 0.3, h, 0.9); } },
  /** All 7 agree. Nobody expects it, so it may be a little too much. */
  choir: {
    secs: 3.6, db: 2.5, wide: true, gap: 0.5, rank: 3,
    make: (k, to) => {
      const h = k.hall(to, 0.6);
      k.drum(0, 105, 31, 0.9, 1.1, h);
      k.drum(0.24, 105, 33, 0.7, 0.6, h);
      for (const [n, size] of [["F2", 1.2], ["C3", 1.15], ["F3", 1.08], ["A3", 1], ["C4", 1], ["F4", 0.92], ["A4", 0.9]] as const)
        for (const c of [0.994, 1.004]) say(k, h, Math.random() * 0.03, { f: [k.hz(n) * c, k.hz(n) * c], dur: 2.5, size, vel: 0.5, path: [[0, "o"], [0.12, "a"], [0.7, "a"], [1, "o"]], open: [[0.05, 0.8], [0.3, 1], [0.65, 0.8]] });
      for (const [i, n] of ["F5", "A5", "C6", "F6"].entries()) k.bell(k.hz(n), 0.06 + i * 0.07, 0.25, h, 1.4);
    },
  },

  // -------------------------------------------------------------- what they take
  /** A hand that snatches, and a string that breaks. */
  theft: { secs: 0.62, db: 3, gap: 0.12, most: 2, rank: 3, make: (k, to) => { sweep(k, to, 0, 0.1, 0.9, 700, 3600, 1.4, 0.05); k.drum(0.08, 230, 70, 0.12, 0.8, to); const x = into(k, to, "lowpass", 3600); for (const [d, f] of [[0.1, 1244.5], [0.27, 880], [0.4, 1244.5]] as const) for (const c of [1, 1.012]) k.tone("square", f * c, d, 0.11, k.held(x, d, 0.22, 0.12, 0.004)); } },
  /** 2 tones that do not belong to the scale of the song. So it stands out, as an alarm has to. */
  alarm: { secs: 0.19, db: -1, takes: 4, gap: 0.06, most: 2, rank: 3, make: (k, to, n) => { const f = [1244.5, 932.3, 1661.2, 1244.5][n]!; const x = into(k, to, "bandpass", 1700, 0.7); for (const c of [1, 1.01]) k.tone("square", f * c, 0, 0.13, k.held(x, 0, 0.4, 0.14, 0.005)); k.tone("sine", f * 2, 0, 0.1, k.env(to, 0, 0.2, 0.003, 0.1)); } },
  /** Home again: 2 warm notes. */
  back: { secs: 1.1, db: 1, gap: 0.14, most: 2, rank: 3, make: (k, to) => { const h = k.hall(to, 0.25); for (const [d, n, l] of [[0, "C5", 0.2], [0.15, "F5", 0.6]] as const) { bow(k, h, k.hz(n) / 2, d, l, 0.55); k.tone("triangle", k.hz(n), d, l, k.env(h, d, 0.6, 0.012, l)); k.pluck(k.hz(n), d, 0.4, h, l); } k.drum(0.15, 110, 58, 0.18, 0.4, h); } },
  /** In the last moment: the wheels stand, a bell, and it pays. */
  late: { secs: 1.5, db: 2, gap: 0.2, rank: 3, wide: true, make: (k, to) => { const h = k.hall(to, 0.25); const x = into(k, k.held(h, 0, 0.5, 0.26, 0.03), "bandpass", 1500, 1.4); for (const c of [1, 1.06]) k.tone("sawtooth", 1180 * c, 0, 0.26, x, 640 * c); sweep(k, h, 0, 0.26, 0.5, 2300, 900, 2, 0.04); k.drum(0.25, 160, 60, 0.14, 0.8, h); k.bell(k.hz("A5"), 0.3, 0.6, h, 0.9); k.bell(k.hz("D6"), 0.38, 0.5, h, 0.9); [0.52, 0.58, 0.65, 0.71, 0.79, 0.9].forEach((d, i) => clink(k, h, d, k.hz(COINS[4 + (i % 4)]!), 0.36)); } },
  /** Gone: the floor falls away. */
  lost: { secs: 1.2, db: 2, gap: 0.2, most: 2, rank: 3, make: (k, to) => { const h = k.hall(to, 0.3); const x = into(k, k.env(h, 0, 0.7, 0.01, 0.75), "lowpass", 900); k.tone("sawtooth", 146.8, 0, 0.8, x, 49); k.tone("sawtooth", 155.6, 0, 0.8, x, 51); k.tone("triangle", 587.3, 0, 0.8, k.env(h, 0, 0.45, 0.01, 0.75), 196); k.drum(0.02, 92, 30, 0.6, 0.9, h); k.burst(0.02, "bandpass", 300, 1.2, 0.2, 0.5, h); } },
  /** 1 beat of a heart. There is skin on it, because small speakers cannot play 50 Hz. */
  heart: { secs: 0.5, db: 3, gap: 0.2, rank: 3, make: (k, to) => { for (const [d, v] of [[0, 1], [0.17, 0.65]] as const) { k.drum(d, 88, 42, 0.17, v * 0.8, to); k.drum(d, 290, 190, 0.12, v * 0.55, to); k.burst(d, "bandpass", 300, 1.6, 0.11, v * 2, to, 0.006); k.burst(d, "bandpass", 540, 2, 0.05, v * 0.8, to, 0.004); } } },
  bill: { secs: 0.45, db: -4, takes: 2, gap: 0.2, most: 2, rank: 1, make: (k, to, n) => { k.burst(0, "bandpass", 4700, 2, 0.04, 0.5, to); for (const [d, f] of [[0.03, 1174.7], [0.11, 1108.7 - n * 60]] as const) { const x = into(k, to, "lowpass", 4200); k.tone("square", f, d, 0.09, k.env(x, d, 0.25, 0.002, 0.14)); k.bell(f, d, 0.2, to, 0.16); } crumple(k, to, 0.2, 0.16, 5, 0.4); } },
  /** Somebody eats your garden. */
  eat: { secs: 0.4, db: -5, takes: 3, gap: 0.12, most: 2, rank: 1, make: (k, to, n) => { for (let i = 0; i < 4; i++) { k.burst(i * 0.07, "bandpass", 1500 + n * 260 + i * 220, 2.5, 0.04, 0.8, to); k.bell(2300 + Math.random() * 1600, i * 0.07, 0.12, to, 0.09); } k.drum(0.27, 170, 90, 0.07, 0.5, to); } },

  // -------------------------------------------------------------- the 7 voices
  /** A gong that speaks. */
  windu: { secs: 1.1, db: -7, gap: 1, most: 1, rank: 1, make: (k, to) => { no(k, to, 0, 82, 0.34, 1.2, 1.4, 2.2); for (const [r, v, d] of [[1, 0.5, 0.9], [1.51, 0.35, 0.8], [2.17, 0.28, 0.6], [2.93, 0.18, 0.45], [4.3, 0.1, 0.25]] as const) k.tone("sine", 146.8 * r, 0.01, d, k.env(to, 0.01, v, 0.012, d), 145 * r); } },
  /** 4 quick keys of an old machine. */
  quigon: { secs: 0.2, db: -7, takes: 3, gap: 0.7, most: 1, rank: 0, make: (k, to, n) => { for (let i = 0; i < 4; i++) { k.burst(i * 0.038, "bandpass", 2500 + n * 250 + i * 330, 7, 0.014, 0.9, to); k.tone("triangle", 1250 + i * 140, i * 0.038, 0.012, k.env(to, i * 0.038, 0.25, 0.001, 0.012)); } } },
  /** The drawer opens, the bell rings: money that stays here. */
  mundi: { secs: 0.65, db: -7, gap: 0.7, most: 1, rank: 0, make: (k, to) => { k.burst(0, "bandpass", 1500, 2, 0.03, 0.8, to); k.burst(0.045, "bandpass", 2600, 3, 0.02, 0.7, to); k.bell(2093, 0.07, 0.4, to, 0.42); k.bell(2637, 0.075, 0.25, to, 0.3); } },
  /** Somebody breathes out. */
  cilghal: { secs: 0.62, db: -8, takes: 2, gap: 0.9, most: 1, rank: 0, make: (k, to, n) => { sweep(k, to, 0, 0.56, 0.7, 1050 + n * 160, 520, 2.4, 0.16); sweep(k, to, 0.02, 0.5, 0.25, 2700, 1700, 3, 0.16); k.tone("sine", 349.2, 0.05, 0.4, k.env(to, 0.05, 0.12, 0.15, 0.28), 293.7); } },
  /** She turns a page. */
  jocasta: { secs: 0.32, db: -7, takes: 2, gap: 0.8, most: 1, rank: 0, make: (k, to, n) => { sweep(k, to, 0, 0.18, 0.7, 1700 + n * 300, 5200, 1, 0.13); k.burst(0.17, "bandpass", 1400, 1.4, 0.05, 0.9, to); k.burst(0.19, "highpass", 5000, 0.8, 0.05, 0.3, to); } },
  /** A mortar that throws a word: the thump, and what flies away. */
  mothma: { secs: 0.7, db: -5, gap: 0.9, most: 1, rank: 1, make: (k, to) => { k.drum(0, 155, 40, 0.26, 1, to); k.burst(0, "bandpass", 360, 2, 0.09, 1, to); k.tone("sine", 392, 0, 0.08, k.env(to, 0, 0.45, 0.002, 0.08), 240); sweep(k, to, 0.07, 0.45, 0.22, 700, 2600, 2.5, 0.12); } },
  /** 3 quick knocks. */
  yoda: { secs: 0.3, db: -6, takes: 2, gap: 0.7, most: 1, rank: 0, make: (k, to, n) => { [0, 0.075, 0.135].forEach((d, i) => wood(k, to, d, [523, 587, 784][i]! * (n ? 0.891 : 1), 0.6 + i * 0.2)); } },

  // -------------------------------------------------------------- how they fall
  crunch: { secs: 0.18, db: -7, takes: 5, gap: 0.045, most: 3, rank: 0, make: (k, to, n) => { for (let i = 0; i < 5; i++) k.burst(i * 0.014 + Math.random() * 0.012, "bandpass", 1300 + n * 230 + Math.random() * 2400, 2, 0.022, 0.9 - i * 0.12, to); k.drum(0, 240, 140, 0.04, 0.4, to); } },
  /** The eye on wheels: a spring, and a small screw that rolls away. */
  spring: { secs: 0.5, db: -5, takes: 2, gap: 0.08, most: 2, rank: 1, make: (k, to, n) => { const o = k.tone("triangle", 420, 0, 0.32, k.env(to, 0, 0.7, 0.003, 0.34)); for (let i = 1; i < 9; i++) o.frequency.linearRampToValueAtTime((i % 2 ? 660 : 360) * (1 - i * 0.045) * (n ? 1.15 : 1), i * 0.036); k.burst(0, "bandpass", 1700, 1.5, 0.05, 0.8, to); k.bell(3100 + n * 300, 0.2, 0.14, to, 0.14); } },
  /** The horn of a truck that runs out of air. */
  honk: { secs: 0.85, db: -2, gap: 0.2, most: 2, rank: 2, make: (k, to) => { const x = into(k, k.held(to, 0, 0.7, 0.65, 0.02), "lowpass", 1300, 2); x.frequency.setValueAtTime(1500, 0); x.frequency.linearRampToValueAtTime(260, 0.65); for (const f of [311, 370]) k.tone("sawtooth", f, 0, 0.65, x, f * 0.42); k.drum(0.02, 130, 45, 0.2, 0.9, to); for (const d of [0.5, 0.62, 0.7]) k.bell(900 + d * 900, d, 0.14, to, 0.1); } },
  clatter: { secs: 0.7, db: -3, gap: 0.2, most: 2, rank: 2, make: (k, to) => { k.drum(0, 140, 48, 0.2, 0.9, to); [0, 0.08, 0.15, 0.24, 0.3, 0.41, 0.46].forEach((d, i) => { const v = 0.6 - i * 0.06; const f = [430, 610, 520, 850, 700, 960, 760][i]!; for (const r of [1, 2.32]) k.tone("square", f * r, d, 0.06, k.env(into(k, to, "lowpass", 3000), d, v * 0.35, 0.001, 0.06)); k.burst(d, "bandpass", f * 3, 2, 0.03, v, to); }); } },
  /** A balloon that nobody holds any more. */
  balloon: { secs: 1.1, db: -3, gap: 0.3, most: 1, rank: 2, make: (k, to) => { k.burst(0, "bandpass", 900, 0.8, 0.05, 1, to); const lip = k.gain(0.5, k.held(to, 0.03, 0.5, 0.95, 0.02)); const flap = k.gain(0.5); flap.connect(lip.gain); k.tone("square", 36, 0.03, 0.95, flap, 15); const o = k.tone("sawtooth", 180, 0.03, 0.95, lip, 70); o.frequency.setValueAtTime(180, 0.03); o.frequency.linearRampToValueAtTime(250, 0.3); o.frequency.linearRampToValueAtTime(150, 0.6); o.frequency.linearRampToValueAtTime(70, 0.98); sweep(k, lip, 0.03, 0.95, 0.8, 900, 300, 1, 0.02); } },
  /** Paper tears 1 time, a tick rolls away. */
  tear: { secs: 0.28, db: -7, takes: 3, gap: 0.05, most: 3, rank: 0, make: (k, to, n) => { crumple(k, to, 0, 0.13, 8, 0.8, 2700 + n * 350); k.tone("triangle", 900 + n * 120, 0.12, 0.06, k.env(to, 0.12, 0.3, 0.002, 0.08), 500); } },
  /** The price hike goes down again. */
  hike: { secs: 0.8, db: -2, gap: 0.3, most: 1, rank: 2, make: (k, to) => { ["D5", "C5", "A4", "G4", "F4", "D4"].forEach((n, i) => { k.tone("square", k.hz(n), i * 0.07, 0.07, k.env(into(k, to, "lowpass", 2600), i * 0.07, 0.3, 0.002, 0.09)); }); k.drum(0.44, 120, 40, 0.24, 1, to); } },
  /** It lies on its back and does not know what has happened. */
  bossFall: {
    secs: 3, db: 4, takes: 2, wide: true, rank: 3,
    make: (k, to, n) => {
      const h = k.hall(to, 0.5);
      k.drum(0, 110, 26, 1.1, 1.1, h);
      if (n) {
        // The Cloud: a hall full of fans stops, then it rains 1 last time.
        const x = into(k, k.env(h, 0, 0.6, 0.02, 1.9), "lowpass", 2200, 4);
        x.frequency.setValueAtTime(2200, 0);
        x.frequency.exponentialRampToValueAtTime(90, 1.7);
        for (const f of [349.2, 440, 523.3]) k.tone("sawtooth", f, 0, 1.9, x, f / 9);
        sweep(k, h, 0.1, 1.9, 0.5, 3600, 300, 0.7, 0.2);
        for (let i = 0; i < 12; i++) k.bell(1400 + Math.random() * 2000, 1.1 + i * 0.07, 0.05, h, 0.12);
      } else {
        // Terry: 1 ton of paper.
        crumple(k, h, 0.02, 1.1, 34, 0.7, 2300);
        for (const d of [0.32, 0.6, 0.78]) k.drum(d, 130, 50, 0.16, 0.6, h);
        for (let i = 0; i < 7; i++) sweep(k, h, 1 + i * 0.13, 0.2, 0.16, 3800 - i * 250, 1500, 1, 0.08);
      }
      // And somebody at home is glad.
      for (const [d, m, l] of [[1.02, "A4", 0.14], [1.17, "C5", 0.14], [1.32, "D5", 0.14], [1.47, "F5", 0.9]] as const) bow(k, h, k.hz(m), d, l, 0.6);
    },
  },

  // -------------------------------------------------------------- who comes
  /** Wheels that need oil. */
  squeak: { secs: 0.36, db: -13, takes: 3, gap: 0.5, most: 2, rank: 0, make: (k, to, n) => { for (const d of [0, 0.16]) { const f = 1500 + n * 170 + d * 700; k.tone("sawtooth", f, d, 0.11, k.held(into(k, to, "bandpass", 2200, 2), d, 0.4, 0.11, 0.02), f * 1.22); } } },
  toot: { secs: 0.5, db: -9, gap: 0.8, most: 1, rank: 1, make: (k, to) => { const x = into(k, to, "lowpass", 1300); for (const d of [0, 0.19]) for (const f of [311, 370]) k.tone("square", f, d, 0.14 + d * 0.5, k.held(x, d, 0.3, 0.15 + d * 0.5, 0.008)); } },
  /** Jaws that open and shut. */
  jaws: { secs: 0.5, db: -9, gap: 0.8, most: 1, rank: 1, make: (k, to) => { for (const d of [0, 0.2]) { k.burst(d, "bandpass", 1100, 2, 0.05, 0.9, to); k.drum(d, 160, 80, 0.08, 0.6, to); k.tone("sawtooth", 95, d + 0.05, 0.14, k.held(into(k, to, "lowpass", 700), d + 0.05, 0.4, 0.14, 0.03), 130); } } },
  propeller: { secs: 1, db: -12, gap: 1, most: 1, rank: 0, make: (k, to) => { const g = k.gain(0.5, k.held(to, 0, 0.8, 0.95, 0.25)); const d = k.gain(0.5); d.connect(g.gain); k.tone("sine", 17, 0, 0.95, d); k.tone("sawtooth", 104, 0, 0.95, into(k, g, "lowpass", 800), 112); sweep(k, g, 0, 0.95, 0.4, 700, 900, 1, 0.3); } },
  /** The bell of a visitor. Grandma's is in tune. The other one is not: a good ear can save you 2 things. */
  visitor: { secs: 0.9, db: -8, takes: 2, gap: 0.3, most: 2, rank: 1, make: (k, to, n) => { k.bell(k.hz("A5"), 0, 0.4, to, 0.5); k.bell(k.hz("F5") * (n ? 1.05 : 1), 0.18, 0.4, to, 0.65); } },
  ladder: { secs: 0.5, db: -8, gap: 0.8, most: 1, rank: 1, make: (k, to) => { ["D4", "F4", "G4", "A4", "C5"].forEach((n, i) => k.tone("square", k.hz(n), i * 0.075, 0.06, k.env(into(k, to, "lowpass", 2400), i * 0.075, 0.3, 0.002, 0.08))); } },

  // -------------------------------------------------------------- what happens at night
  /** You must want it to stop. It is in the wrong key, too fast, and very happy. */
  jingle: { secs: 1.5, db: -3, gap: 0.3, most: 2, rank: 2, make: (k, to) => { const x = into(k, into(k, to, "highpass", 500), "lowpass", 5200); [["B5", 0], ["D#6", 0.09], ["B5", 0.18], ["F#6", 0.27], ["E6", 0.45], ["D#6", 0.54], ["E6", 0.63], ["C#6", 0.72], ["B5", 0.9], ["B5", 1.02], ["F#6", 1.14]].forEach(([n, d]) => { const t = d as number; const f = k.hz(n as string); for (const c of [1, 1.018]) k.tone("square", f * c, t, 0.075, k.held(x, t, 0.22, 0.085, 0.004)); if (Math.round(t * 100) % 27 === 0) k.burst(t, "highpass", 6500, 0.8, 0.03, 0.4, x); }); } },
  /** An ad is off, in 1 pull, and the seat can breathe again. */
  torn: { secs: 0.95, db: 0, takes: 2, gap: 0.08, rank: 2, make: (k, to, n) => { k.burst(0, "bandpass", 2400, 1, 0.03, 1, to); k.drum(0, 240, 120, 0.05, 0.5, to); sweep(k, to, 0, 0.2, 0.8, 1100 + n * 200, 4600, 0.9, 0.16); crumple(k, to, 0, 0.2, 12, 0.7, 2600); wood(k, to, 0.2, 392, 0.8); zither(k, to, ["A4", "D5"], 0.26, 0.08, 0.6, 0.45); } },
  /** The contract of the turret. */
  rip: { secs: 0.4, db: 0, takes: 2, gap: 0.08, rank: 2, make: (k, to, n) => { k.burst(0, "bandpass", 2400, 1, 0.03, 1, to); k.drum(0, 240, 120, 0.05, 0.5, to); sweep(k, to, 0, 0.2, 0.8, 1100 + n * 200, 4800, 0.9, 0.16); crumple(k, to, 0, 0.2, 12, 0.7, 2600); wood(k, to, 0.2, 392, 0.7); } },
  fizz: { secs: 0.5, db: -6, takes: 2, gap: 0.15, most: 2, rank: 1, make: (k, to) => { for (let i = 0; i < 9; i++) k.burst(Math.random() * 0.36, "highpass", 4600, 1, 0.016, 0.8, to); k.tone("square", 98, 0, 0.34, k.env(into(k, to, "lowpass", 900), 0, 0.4, 0.004, 0.36), 55); } },
  /** The mask falls: aha. */
  unmask: { secs: 0.75, db: -1, gap: 0.2, rank: 2, make: (k, to) => { k.tone("sine", 330, 0, 0.24, k.held(to, 0, 0.5, 0.24, 0.02), 1050); say(k, to, 0.27, { f: [196, 262], dur: 0.36, vel: 1.3, path: [[0, "a"], [1, "a"]], open: [[0.1, 0.8], [0.28, 0.15], [0.42, 1], [0.75, 0.8]] }); } },
  gift: { secs: 1.5, db: 0, gap: 0.3, rank: 2, wide: true, make: (k, to) => { const h = k.hall(to, 0.3); zither(k, h, ["F4", "A4", "C5", "F5", "A5"], 0, 0.07, 0.5, 0.8); bow(k, h, k.hz("F4"), 0.32, 0.7, 0.4); bow(k, h, k.hz("A4"), 0.32, 0.7, 0.35); } },
  /** Oh dear. You have said NO to a grandma. */
  hurt: { secs: 1, db: 0, gap: 0.3, rank: 2, make: (k, to) => { say(k, to, 0, { f: [523, 311], dur: 0.8, size: 0.86, path: [[0, "O"], [0.4, "o"], [1, "u"]], open: [[0.08, 1], [0.5, 0.8], [0.8, 0.4]] }); } },
  /** AUTO-RENEWED: the same stamp 2 times, and the horn is back. */
  renew: { secs: 0.9, db: -2, gap: 0.3, rank: 2, make: (k, to) => { for (const d of [0, 0.17]) { k.drum(d, 210, 70, 0.1, 0.9, to); k.burst(d, "bandpass", 900, 1.4, 0.04, 0.9, to); } const x = into(k, to, "lowpass", 1500); for (const f of [311, 370, 466]) k.tone("square", f, 0.38, 0.32, k.held(x, 0.38, 0.22, 0.34, 0.01)); } },
  /** Everything of theirs runs down. The feet and the bass of the band go on. */
  outage: { secs: 2.5, db: 3, wide: true, gap: 1, rank: 3, make: (k, to) => { const h = k.hall(to, 0.2); k.burst(0, "bandpass", 1500, 1, 0.05, 1, h); k.drum(0, 160, 50, 0.2, 0.8, h); const x = into(k, k.env(h, 0, 0.6, 0.01, 2.1), "lowpass", 2600, 5); x.frequency.setValueAtTime(2600, 0); x.frequency.exponentialRampToValueAtTime(70, 1.9); for (const f of [466, 622, 311]) k.tone("sawtooth", f, 0, 2.1, x, f / 16); k.tone("square", 1244, 0, 0.8, k.env(h, 0, 0.12, 0.01, 0.8), 90); } },
  power: { secs: 1.2, db: -2, gap: 1, rank: 2, make: (k, to) => { const x = into(k, k.env(to, 0, 0.5, 0.55, 0.5), "lowpass", 200, 4); x.frequency.setValueAtTime(180, 0); x.frequency.exponentialRampToValueAtTime(2600, 0.7); for (const f of [78, 104]) k.tone("sawtooth", f, 0, 1.05, x, f * 3); k.burst(0.66, "bandpass", 1700, 2, 0.04, 0.8, to); } },
  /** The cat asks if this mug belongs to somebody. */
  meow: { secs: 0.8, db: -2, takes: 2, gap: 0.3, rank: 2, make: (k, to, n) => { const s = n ? 0.36 : 0.62; say(k, to, 0, { f: n ? [620, 760] : [540, 430], dur: s, size: 0.62, vel: 1.2, path: [[0, n ? "i" : "m"], [0.18, "i"], [0.45, "a"], [1, "u"]], open: [[0.03, n ? 0.9 : 0.3], [0.3, 1], [0.7, 0.7]] }); } },
  /** She has had enough love, and jumps down: a word of thanks, and 4 paws. */
  jump: { secs: 0.75, db: -1, gap: 0.3, rank: 2, make: (k, to) => { say(k, to, 0, { f: [420, 640], dur: 0.24, size: 0.66, rough: 1.4, vel: 1.1, path: [[0, "m"], [0.4, "e"], [1, "a"]], open: [[0.15, 0.7], [0.6, 1]] }); for (const [d, v] of [[0.36, 0.8], [0.41, 0.6], [0.5, 0.7], [0.54, 0.5]] as const) { k.drum(d, 260, 110, 0.06, v, to); k.burst(d, "bandpass", 520, 2, 0.04, v * 0.7, to); } } },
  /** 1 breath of a purr. The next one begins before this one ends. */
  purr: { secs: 0.86, db: -6, takes: 2, gap: 0.4, most: 2, rank: 2, make: (k, to, n) => { const g = k.held(into(k, to, "highpass", 110), 0, 1, 0.84, 0.12); const x = into(k, g, "lowpass", n ? 620 : 480, 1.5); for (let i = 0; i < 21; i++) k.burst(i * 0.04, "bandpass", n ? 300 : 230, 1.4, 0.03, 1 - Math.random() * 0.3, x, 0.005); k.tone("sawtooth", 25, 0, 0.84, k.gain(0.5, x)); } },
  /** The mug: stone on wood, slower and slower, then nothing for a moment. */
  slide: { secs: 0.75, db: 1, gap: 0.5, rank: 3, make: (k, to) => { sweep(k, to, 0, 0.42, 0.8, 900, 2300, 5, 0.1); sweep(k, to, 0, 0.42, 0.5, 260, 420, 3, 0.1); k.tone("sine", 700, 0.4, 0.3, k.held(to, 0.4, 0.3, 0.3, 0.05), 330); } },
  /** 1 mug less, 1 pond more. */
  splash: { secs: 1.4, db: 3, wide: true, gap: 0.5, rank: 3, make: (k, to) => { const h = k.hall(to, 0.2); k.drum(0, 200, 70, 0.1, 0.8, h); for (let i = 0; i < 8; i++) k.bell(1700 + Math.random() * 2800, 0.01 + Math.random() * 0.16, 0.12, h, 0.14); sweep(k, h, 0.02, 0.5, 1, 1500, 500, 0.7, 0.03); for (let i = 0; i < 9; i++) { const f = 420 + Math.random() * 500; const t = 0.3 + i * 0.075; k.tone("sine", f, t, 0.06, k.env(h, t, 0.25, 0.004, 0.06), f * 1.9); } } },
  /** A friend at the door: he wipes his boots, and knocks 3 times. */
  knock: { secs: 1, db: 0, gap: 0.5, rank: 2, make: (k, to) => { const h = k.hall(to, 0.2); for (const d of [0, 0.1]) sweep(k, h, d, 0.08, 0.25, 1500, 900, 1.5, 0.03); for (const [d, v] of [[0.26, 0.9], [0.4, 0.7], [0.5, 1]] as const) { wood(k, h, d, 311, v); k.drum(d, 170, 90, 0.08, v * 0.7, h); } for (const [d, n] of [[0.62, "C5"], [0.7, "F5"]] as const) k.pluck(k.hz(n), d, 0.4, h, 0.28); } },
  /** The glass jar holds. */
  jar: { secs: 1.1, db: 0, gap: 0.3, rank: 3, make: (k, to) => { const h = k.hall(to, 0.2); for (const [r, v] of [[1, 0.6], [2.31, 0.35], [4.1, 0.15]] as const) k.tone("sine", 1046.5 * r, 0, 0.8 / r, k.env(h, 0, v, 0.002, 0.8 / r)); wood(k, h, 0, 300, 0.7); } },
  /** Nothing was left, and then the backup opens by itself: the lid jumps, and it all comes up again. */
  saved: { secs: 2.3, db: 2, gap: 1, rank: 3, wide: true, make: (k, to) => { const h = k.hall(to, 0.35); k.drum(0, 420, 110, 0.1, 1, h); k.burst(0, "bandpass", 1200, 1.5, 0.05, 0.9, h); sweep(k, h, 0.03, 0.5, 0.3, 700, 3200, 1.5, 0.3); for (const [i, notes] of [["D4", "F4"], ["F4", "A4"], ["A4", "C5"], ["C5", "F5"]].entries()) for (const n of notes) { bow(k, h, k.hz(n), 0.12 + i * 0.13, i === 3 ? 1.1 : 0.15, 0.4); k.pluck(k.hz(n), 0.12 + i * 0.13, 0.35, h, 0.5); } k.bell(k.hz("C6"), 0.53, 0.3, h, 1.1); k.drum(0.51, 120, 48, 0.3, 0.7, h); } },
  gnome: { secs: 0.5, db: -2, gap: 0.2, rank: 2, make: (k, to) => { k.drum(0, 420, 170, 0.09, 1, to); k.bell(1300, 0.005, 0.3, to, 0.2); say(k, to, 0.12, { f: [392, 330], dur: 0.24, size: 0.75, path: [[0, "e"], [1, "i"]], open: [[0.15, 1], [0.6, 0.8]] }); } },

  // -------------------------------------------------------------- the 2 big ones
  /** The weak spot is open. Now! */
  open: { secs: 0.7, db: 1, gap: 0.3, rank: 3, make: (k, to) => { const h = k.hall(to, 0.2); for (const [d, n] of [[0, "D6"], [0.09, "D6"], [0.18, "A6"]] as const) k.bell(k.hz(n), d, 0.5, h, 0.32); } },
  shut: { secs: 0.24, db: -6, gap: 0.3, rank: 1, make: (k, to) => { k.drum(0, 190, 80, 0.1, 0.8, to); k.burst(0, "bandpass", 700, 2, 0.05, 0.9, to); } },
  /** A NO that lands right in it. */
  weak: { secs: 0.7, db: 1, takes: 2, gap: 0.08, most: 2, rank: 3, make: (k, to, n) => { const h = k.hall(to, 0.2); const f = n ? 523.3 : 587.3; for (const [r, v] of [[1, 0.5], [1.59, 0.35], [2.76, 0.25], [4.07, 0.12]] as const) k.tone("sine", f * r, 0, 0.45 / Math.sqrt(r), k.env(h, 0, v, 0.001, 0.45 / Math.sqrt(r))); k.drum(0, 170, 45, 0.2, 0.9, h); } },
  /** He walks on 80 pages. */
  pages: { secs: 0.5, db: -3, takes: 3, gap: 0.2, most: 2, rank: 1, make: (k, to, n) => { k.drum(0.05, 98 - n * 7, 40, 0.24, 0.8, to); crumple(k, to, 0, 0.26, 12, 0.7, 2100 + n * 250); k.burst(0.05, "bandpass", 480, 1.4, 0.07, 0.6, to); } },
  rustle: { secs: 0.6, db: -9, takes: 2, gap: 0.5, most: 1, rank: 0, make: (k, to) => crumple(k, to, 0, 0.5, 14, 0.7, 3000) },
  /** 4 boxes, all ticked already. */
  ticks: { secs: 0.55, db: -2, gap: 0.3, rank: 2, make: (k, to) => { for (let i = 0; i < 4; i++) { k.burst(i * 0.1, "bandpass", 2500 + i * 200, 5, 0.02, 0.9, to); k.tone("triangle", 700 + i * 90, i * 0.1, 0.05, k.env(to, i * 0.1, 0.5, 0.002, 0.06), 1100 + i * 90); } } },
  /** A small bell, and the doors open. It has come to help you. */
  dingdong: { secs: 1.6, db: 0, wide: true, gap: 1, rank: 3, make: (k, to) => { const h = k.hall(to, 0.4); k.bell(k.hz("A5"), 0, 0.5, h, 0.8); k.bell(k.hz("F5"), 0.32, 0.5, h, 1); sweep(k, h, 0.5, 0.7, 0.12, 400, 900, 1, 0.3); } },
  rain: { secs: 1, db: -4, wide: true, gap: 0.5, rank: 1, make: (k, to) => { for (let i = 0; i < 20; i++) { const t = Math.pow(i / 20, 0.8) * 0.8; k.burst(t, "bandpass", 900 + Math.random() * 1700, 2.5, 0.03, 0.8, to); if (i % 3 === 0) k.tone("sine", 900, t, 0.07, k.env(to, t, 0.25, 0.003, 0.07), 420); } } },
  bolt: { secs: 1.5, db: 2, wide: true, gap: 0.5, rank: 2, make: (k, to) => { const h = k.hall(to, 0.4); for (let i = 0; i < 6; i++) k.burst(i * 0.018, "highpass", 2600, 0.7, 0.025, 1 - i * 0.1, h); k.burst(0.06, "lowpass", 1300, 0.6, 0.7, 0.9, h); k.drum(0.05, 100, 28, 0.7, 0.8, h); } },
  /** A vacuum cleaner that thinks it is a friend. */
  suck: { secs: 0.9, db: 0, gap: 0.5, rank: 2, make: (k, to) => { sweep(k, to, 0, 0.75, 0.8, 380, 3000, 4, 0.5); const x = into(k, k.env(to, 0, 0.4, 0.5, 0.25), "lowpass", 1700); k.tone("sawtooth", 110, 0, 0.75, x, 330); k.tone("sine", 900, 0.74, 0.08, k.env(to, 0.74, 0.5, 0.002, 0.08), 260); } },
  angry: { secs: 1.6, db: 3, wide: true, gap: 1, rank: 3, make: (k, to) => { const h = k.hall(to, 0.35); const rough = k.shaper(5); rough.connect(into(k, k.env(h, 0, 0.7, 0.2, 1.1), "lowpass", 1100)); for (const f of [77.8, 82.4, 116.5]) k.tone("sawtooth", f, 0, 1.3, rough, f * 0.6); k.burst(0, "lowpass", 700, 0.7, 1, 0.5, h, 0.2); } },

  /** 1 of his cables is out of the wall. Then the hum of his big hall falls. */
  plug: { secs: 2.4, db: 3, wide: true, gap: 0.6, rank: 3, make: (k, to) => { const h = k.hall(to, 0.3); sweep(k, h, 0, 0.13, 0.6, 420, 1300, 6, 0.1); k.drum(0.13, 360, 62, 0.16, 1, h); k.burst(0.13, "bandpass", 950, 1.2, 0.05, 1, h); for (const d of [0.15, 0.19, 0.21, 0.28]) k.burst(d, "bandpass", 2600 + d * 3000, 2, 0.014, 0.5, h); const x = into(k, k.env(h, 0.2, 0.75, 0.02, 1.8), "lowpass", 2000, 3); x.frequency.setValueAtTime(2000, 0.2); x.frequency.exponentialRampToValueAtTime(160, 1.9); for (const [f, v] of [[233, 1], [466, 0.6], [349, 0.7]] as const) k.tone("sawtooth", f, 0.2, 1.8, k.gain(v, x), f / 8); k.drum(1.75, 120, 45, 0.3, 0.7, h); k.burst(1.75, "bandpass", 420, 1.6, 0.08, 0.6, h); } },
  /** While he starts again: an old disk looks for something. */
  disk: { secs: 0.36, db: -9, takes: 5, gap: 0.12, most: 2, rank: 1, make: (k, to, n) => { [[0, 0.05, 0.1], [0, 0.03, 0.06, 0.2], [0, 0.09, 0.12, 0.15, 0.27], [0, 0.16], [0, 0.04, 0.08, 0.12, 0.16, 0.2]][n]!.forEach((d, i) => { k.burst(d, "bandpass", 1500 + ((i * 7 + n) % 4) * 260, 5, 0.018, 0.9, to); k.tone("triangle", 330 + ((i + n) % 3) * 60, d, 0.02, k.env(to, d, 0.4, 0.001, 0.025)); }); } },
  /** He is back: a beep, 3 friendly notes, and the last one is wrong by half a tone. */
  reboot: { secs: 2.1, db: 1, wide: true, gap: 1, rank: 3, make: (k, to) => { const h = k.hall(to, 0.3); k.tone("square", 740, 0, 0.09, k.held(into(k, h, "lowpass", 2200), 0, 0.3, 0.09, 0.005)); for (const [n, d, l] of [["A#3", 0.2, 1.5], ["F4", 0.36, 1.35], ["A#4", 0.52, 1.2], ["B4", 0.7, 1.1]] as const) { const f = k.hz(n); k.tone("triangle", f, d, l, k.env(h, d, 0.45, 0.02, l)); k.tone("sine", f * 2, d, l * 0.6, k.env(h, d, 0.14, 0.02, l * 0.6)); } k.tone("square", k.hz("B5"), 0.7, 0.7, k.env(into(k, h, "lowpass", 1900), 0.7, 0.18, 0.01, 0.7), k.hz("B5") * 0.96); } },

  // -------------------------------------------------------------- the rented one
  /** Free! Free! And 1 tone that does not fit. */
  free: { secs: 1.1, db: -2, gap: 0.3, rank: 2, make: (k, to) => { for (const [d, n] of [[0, "C5"], [0.1, "E5"], [0.2, "G5"], [0.3, "C6"]] as const) k.tone("square", k.hz(n), d, 0.12, k.env(into(k, to, "lowpass", 2600), d, 0.35, 0.003, 0.2)); k.tone("square", k.hz("F#5"), 0.66, 0.16, k.env(into(k, to, "lowpass", 1400), 0.66, 0.3, 0.003, 0.24)); } },
  /** "Are you sure?" It asks with its voice going up. */
  sure: { secs: 0.45, db: -3, takes: 2, gap: 0.05, rank: 2, make: (k, to, n) => { const s = n ? 1.19 : 1; for (const [d, f] of [[0, 370], [0.14, 494]] as const) k.tone("square", f * s, d, 0.13, k.held(into(k, to, "lowpass", 1800), d, 0.35, 0.14, 0.006), f * s * (d ? 1.12 : 1)); } },
  traitor: { secs: 0.9, db: 1, gap: 0.5, rank: 2, make: (k, to) => { for (const f of [233, 247, 349]) k.tone("sawtooth", f, 0, 0.6, k.env(into(k, to, "lowpass", 1700), 0, 0.35, 0.004, 0.65), f * 0.94); k.burst(0, "bandpass", 1100, 1, 0.06, 0.8, to); } },
  /** Its own small noise when it works: a stapler. */
  staple: { secs: 0.13, db: -14, gap: 0.38, most: 1, rank: 0, make: (k, to) => { k.burst(0, "bandpass", 2100, 4, 0.02, 0.9, to); k.burst(0.05, "bandpass", 1500, 4, 0.02, 0.7, to); } },

  // -------------------------------------------------------------- the night goes on
  /** Skins roll, a horn calls: they come. */
  wave: { secs: 1.5, db: 1, wide: true, gap: 0.5, rank: 3, make: (k, to) => { const h = k.hall(to, 0.3); for (let i = 0; i < 9; i++) k.drum(i * 0.055, 150, 62, 0.1, 0.25 + i * 0.07, h); k.drum(0.5, 130, 38, 0.4, 1, h); for (const [d, n, l] of [[0.5, "D3", 0.24], [0.74, "D3", 0.12], [0.86, "A3", 0.45]] as const) for (const r of [1, 1.4983]) { const x = into(k, k.held(h, d, 0.3, l, 0.02), "lowpass", 1500); k.tone("sawtooth", k.hz(n) * r, d, l, x); k.tone("sawtooth", k.hz(n) * r * 1.006, d, l, x); } } },
  /** BRING MORE: his own horn calls them, with its nose in the air. Then it laughs. */
  dare: { secs: 1.8, db: 2.5, wide: true, gap: 0.5, rank: 3, make: (k, to) => { const h = k.hall(to, 0.25); for (const [d, n] of [[0, "A3"], [0.13, "D4"], [0.26, "F4"]] as const) { brass(k, h, k.hz(n), d, 0.11, 0.45, 2400); k.drum(d, 150, 60, 0.1, 0.5, h); } brass(k, h, k.hz("G4"), 0.39, 0.62, 0.5, 3000, k.hz("A4")); brass(k, h, k.hz("D4"), 0.39, 0.62, 0.35, 2000); k.drum(0.39, 135, 38, 0.45, 1.1, h); k.burst(0.39, "bandpass", 600, 1, 0.09, 0.8, h); for (const [d, n] of [[1.08, "F4"], [1.2, "D4"], [1.32, "D4"]] as const) { brass(k, h, k.hz(n), d, 0.075, 0.42, 2200, k.hz(n) * 0.94); k.drum(d, 170, 80, 0.08, 0.5, h); } } },
  /** Something heavy opens the gate. */
  boss: { secs: 2.4, db: 3, wide: true, gap: 1, rank: 3, make: (k, to) => { const h = k.hall(to, 0.5); for (const d of [0, 0.62, 1.24]) { k.drum(d, 92, 28, 0.55, 0.8 + d * 0.2, h); k.burst(d, "bandpass", 520, 1.2, 0.09, 0.5, h); } for (const [d, n, l] of [[0, "D2", 0.5], [0.62, "D#2", 0.5], [1.24, "D2", 0.9]] as const) for (const r of [1, 1.4983, 2]) { const x = into(k, k.held(h, d, 0.28, l, 0.03), "lowpass", 1100); k.tone("sawtooth", k.hz(n) * r, d, l, x); k.tone("sawtooth", k.hz(n) * r * 1.007, d, l, x); } } },
  /** It is over for now. The second one is for a night in which nothing was stolen. */
  clear: { secs: 1.8, db: 1, takes: 2, wide: true, gap: 0.5, rank: 3, make: (k, to, n) => { const h = k.hall(to, 0.3); const all = n ? ([["F4", 0, 0.12], ["A4", 0.12, 0.12], ["C5", 0.24, 0.12], ["F5", 0.36, 0.22], ["D5", 0.58, 0.12], ["F5", 0.7, 0.12], ["A5", 0.82, 0.6]] as const) : ([["A4", 0, 0.12], ["C5", 0.12, 0.12], ["D5", 0.24, 0.12], ["F5", 0.36, 0.55]] as const); for (const [m, d, l] of all) { bow(k, h, k.hz(m), d, l * 1.05, 0.6); k.burst(d, "bandpass", 420, 2.2, 0.06, 0.5, h); k.drum(d, 130, 60, 0.09, 0.4, h); } if (n) for (const [i, m] of ["F5", "A5", "C6"].entries()) k.bell(k.hz(m), 0.82 + i * 0.05, 0.22, h, 0.7); } },
  /** 3 cards fall on the table. */
  cards: { secs: 0.6, db: -4, gap: 0.3, rank: 2, make: (k, to) => { for (let i = 0; i < 3; i++) { sweep(k, to, i * 0.13, 0.1, 0.5, 1900 + i * 350, 4300, 1, 0.07); wood(k, to, i * 0.13 + 0.09, 300 + i * 50, 0.6); } } },
  card: { secs: 0.9, db: 0, gap: 0.2, rank: 2, make: (k, to) => { const h = k.hall(to, 0.2); wood(k, h, 0, 262, 0.9); k.drum(0, 130, 55, 0.14, 0.7, h); zither(k, h, ["A4", "C5", "F5"], 0.05, 0.04, 0.5, 0.6); } },
  /** 1 thing that is still at home. */
  bell: { secs: 1.7, db: -1, takes: MORNING.length, gap: 0.05, most: 6, rank: 3, make: (k, to, n) => { const h = k.hall(to, 0.3); const f = k.hz(MORNING[n]!); k.bell(f, 0, 0.6, h, 1.4); k.tone("triangle", f, 0, 0.3, k.env(h, 0, 0.25, 0.003, 0.3)); } },
  /** The sun behind the last bell. */
  sunup: { secs: 4.4, db: 2, wide: true, gap: 2, rank: 3, make: (k, to) => { const h = k.hall(to, 0.5); for (const [i, n] of ["F3", "C4", "F4", "A4", "C5", "F5"].entries()) bow(k, h, k.hz(n), i * 0.05, 3.6 - i * 0.1, [0.4, 0.34, 0.3, 0.3, 0.24, 0.16][i]!); k.tone("triangle", k.hz("F2"), 0, 3.2, k.env(h, 0, 0.6, 0.15, 3)); k.drum(0, 110, 43, 0.6, 0.6, h); for (const [i, n] of ["C5", "F5", "A5", "C6"].entries()) k.bell(k.hz(n), 0.05 + i * 0.06, 0.2, h, 2); } },
  /** The morning: 1 bird, and the fiddle without anybody else. */
  dawn: {
    secs: 9, db: 1, wide: true, gap: 2, rank: 3,
    make: (k, to) => {
      const h = k.hall(to, 0.5);
      for (const [n, t, l, v] of [["F3", 0.5, 4.2, 0.13], ["C4", 0.6, 4.1, 0.1], ["A#3", 4.4, 1.7, 0.1], ["F3", 5.9, 2.4, 0.14], ["C4", 5.9, 2.4, 0.11], ["A4", 6, 2.3, 0.07]] as const) bow(k, h, k.hz(n), t, l, v);
      for (const [n, t, l] of [["C5", 0.9, 0.42], ["F5", 1.3, 0.85], ["A5", 2.12, 0.3], ["G5", 2.4, 0.28], ["F5", 2.66, 0.3], ["G5", 2.94, 0.62], ["C5", 3.54, 0.86], ["D5", 4.4, 0.32], ["F5", 4.7, 0.32], ["A5", 5, 0.3], ["G5", 5.28, 0.62], ["F5", 5.9, 2.1]] as const) bow(k, h, k.hz(n), t, l + 0.04, 0.42);
      // Fee bee: a small bird of each morning in Québec.
      for (const [t, v] of [[0.05, 0.2], [3.4, 0.13], [6.9, 0.16]] as const) for (const [d, f, l] of [[0, 3900, 0.36], [0.44, 3400, 0.4]] as const) k.tone("sine", f, t + d, l, k.held(h, t + d, v, l, 0.04));
    },
  },
  /** Nothing is left. The strings go down 1 last time, and the door falls shut. */
  empty: { secs: 3, db: 2, wide: true, gap: 1, rank: 3, make: (k, to) => { const h = k.hall(to, 0.5); for (const [n, t, l] of [["A4", 0, 0.42], ["G4", 0.4, 0.42], ["F4", 0.8, 0.42], ["D4", 1.2, 1.1]] as const) { bow(k, h, k.hz(n), t, l, 0.5); bow(k, h, k.hz(n) / 2, t, l, 0.3); } k.drum(1.2, 90, 30, 0.8, 1, h); k.burst(1.2, "bandpass", 380, 1.3, 0.16, 0.8, h); } },
  /** GO HOME: the door closes behind him, and 3 warm chords. */
  home: { secs: 3, db: 2, wide: true, gap: 1, rank: 3, make: (k, to) => { const h = k.hall(to, 0.35); k.drum(0, 150, 46, 0.28, 1, h); k.burst(0, "bandpass", 420, 1.3, 0.1, 0.9, h); k.burst(0.11, "bandpass", 1500, 4, 0.02, 0.7, h); for (const [t, l, notes] of [[0.34, 0.42, ["A#2", "F3", "D4", "F4"]], [0.76, 0.42, ["C3", "G3", "E4", "G4"]], [1.18, 1.6, ["F3", "C4", "F4", "A4", "C5"]]] as const) { for (const n of notes) { bow(k, h, k.hz(n), t, l + 0.04, 0.34); k.pluck(k.hz(n), t, 0.3, h, 0.6); } k.tone("triangle", k.hz(notes[0]), t, l, k.held(h, t, 0.3, l, 0.03)); } k.bell(k.hz("F5"), 1.18, 0.22, h, 1.2); } },
  /** He stops in the middle of a night. Nobody makes a speech. */
  bye: { secs: 0.8, db: -1, gap: 1, rank: 3, make: (k, to) => { k.pluck(k.hz("A4"), 0, 0.6, to, 0.2); k.pluck(k.hz("D4"), 0.14, 0.7, to, 0.4); k.tone("triangle", k.hz("D4"), 0.14, 0.3, k.env(to, 0.14, 0.4, 0.004, 0.32)); wood(k, to, 0.14, 247, 0.7); } },
} satisfies Record<string, Recipe>;
const S = SOUNDS;

const VOICE: Record<SeatId, Recipe> = { windu: S.windu, quigon: S.quigon, mundi: S.mundi, cilghal: S.cilghal, jocasta: S.jocasta, mothma: S.mothma, yoda: S.yoda };
/** How each one falls. */
const FALL: Partial<Record<FoeKind, Recipe>> = { cookie: S.crunch, tracker: S.spring, truck: S.honk, harvester: S.clatter, blimp: S.balloon, phisher: S.spring, hiker: S.hike, box: S.tear, terms: S.bossFall, cloud: S.bossFall };
const COMES: Partial<Record<FoeKind, Recipe>> = { tracker: S.squeak, truck: S.toot, harvester: S.jaws, blimp: S.propeller, hiker: S.ladder, friend: S.visitor, phisher: S.visitor };
/** The steps of the combo that make it count more. See COMBO in data.ts. */
const MULTS = [2, 3, 4, 5, 6, 8, 10];
type Step = Extract<News, { k: "boss" }>["step"];
/** What the 2 big ones do. Only `angry` is angry. */
const BIG: Record<Step, Recipe> = { open: S.open, shut: S.shut, boxes: S.ticks, rain: S.rain, bolt: S.bolt, suck: S.suck, angry: S.angry, plug: S.plug, back: S.reboot, yours: S.open };
const CUES: Record<Cue, Recipe> = { pass: S.pass, lead: S.lead, deny: S.deny, ready: S.ready };
const ENDS = { empty: S.empty, home: S.home, stop: S.bye };
/** The band knows which day it is. */
const DAY: Record<TwistId, Pick<Manner, "bpm" | "color">> = {
  calm: { bpm: 121, color: "none" }, cookies: { bpm: 129, color: "wood" }, ice: { bpm: 124, color: "glass" }, rich: { bpm: 126, color: "coins" },
  visitors: { bpm: 122, color: "bellows" }, ads: { bpm: 127, color: "toy" },
};

/** Seconds between 2 voices of the council: about 6 in a second, never more. */
const SPEAK = 0.17;
const NOBODY: Band = { feet: 0, bass: 0, drums: 0, strings: 0, tune: 0, boss: 0, lift: 0, sour: 0, hot: 0 };

const between = (x: number, a: number, b: number): number => Math.max(0, Math.min(1, (x - a) / (b - a)));
/** The same side as in the picture, for sounds that have no news of their own. */
const side = (x: number): number => Math.max(-0.7, Math.min(0.7, (x / 19) * 0.7));

export function createSound(audio: GameAudio): RaidSound {
  audio.load(Object.values(S));

  /** The next step on the ladder. */
  let rung = 0;
  /** Seconds until the next step may sound: many stops in 1 moment become a quick run, not a heap. */
  let queue = 0;
  /** Seconds until a seat may speak again. */
  let speak = 0;
  /** The seat that has spoken last. The others go first. */
  let spoke: SeatId | null = null;
  /** Seconds in which the band is silent. */
  let quiet = 0;
  /** Many NOs behind each other: each one a little softer, so the ear stays fresh. 0 to 1. */
  let used = 0;
  let heart = 0;
  let purr = 0;
  let foot = 0;
  let pulse = 0;
  /** The 2 thieves that are nearest to the edge, and the seconds until each one is heard again. */
  const chase: { foe: Foe | null; wait: number; high: boolean; ring: Ring | null }[] = [
    { foe: null, wait: 0, high: false, ring: null },
    { foe: null, wait: 0, high: false, ring: null },
  ];
  const ads = new Map<SeatId, Ring | null>();
  /** What sings at the end of a wave. The next thing may end it. */
  let cleared: Ring | null = null;
  /** The chord and the fiddle of the morning. */
  let morning: (Ring | null)[] = [];
  /** The sunrise: so many bells, so many of them have sounded, and the seconds until the next one. */
  const sun = { bells: 0, rung: 0, wait: 0 };
  /** The points of this wave go into the pig too. */
  let feeds = false;
  /** The pig has just paid: whoever comes now waits until the wheels have turned. */
  let paid = 0;
  let disk = 0;
  let breath = 0;
  /** So many raids he has played here. The band begins each one with something else. */
  let raids = 0;
  let night = 0;
  let song: "none" | "raid" | "over" = "none";
  const band: Band = { ...NOBODY };
  /** Notes and falls of this moment. */
  let falls = 0;
  let stolen = false;

  function step(by: boolean, pan: number, after: number): void {
    const n = rung++;
    if (queue + after > 0.42) return;
    // Above the ladder the last 5 steps go round and round. It still sounds as if it climbs.
    const take = n < LADDER.length ? n : LADDER.length - 5 + ((n - LADDER.length) % 5);
    audio.shot(S.rung, { take, pan, gain: by ? 1.15 : 0.62, wait: queue + after });
    queue += 0.055;
  }

  /** The alarm of a thief: 2 tones, on his side, faster and faster until he is out. */
  function thieves(g: Raid, dt: number): void {
    let first: Foe | null = null;
    let second: Foe | null = null;
    let slow: Foe | null = null;
    for (const f of g.foes) {
      if (f.mode === "gone" || !f.carry.length) continue;
      if (f.mode !== "flee") slow = f;
      else if (!first || f.way < first.way) {
        second = first;
        first = f;
      } else if (!second || f.way < second.way) second = f;
    }
    for (let i = 0; i < 2; i++) {
      const c = chase[i]!;
      const f = i ? second : first;
      c.wait -= dt;
      if (!f) {
        // It is back, or gone. The last tone ends with it.
        if (c.foe) c.ring?.stop(0.04);
        c.foe = c.ring = null;
        c.wait = 0;
        continue;
      }
      if (c.foe !== f) {
        // The snatch has just told it. The alarm comes behind that.
        if (!c.foe && f.t < 6) c.wait = 0.55;
        c.foe = f;
      }
      if (c.wait > 0) continue;
      const near = 1 - between(f.way / WAY[f.lane].long, 0.05, 0.8);
      c.high = !c.high;
      c.ring = audio.shot(S.alarm, { take: (i ? 2 : 0) + (c.high ? 0 : 1), pan: side(f.x), gain: (i ? 0.5 : 0.85) + near * 0.3 });
      c.wait = (i ? 0.44 : 0.36) - near * 0.17;
    }
    // A boss does not run. What he has in his pockets still calls, but calmly.
    pulse -= dt;
    if (!slow || first || pulse > 0) return;
    pulse = 1.9;
    audio.shot(S.alarm, { take: 1, pan: side(slow.x), gain: 0.4 });
  }

  /** The boss has 1 point left, and it belongs to the player. */
  const lastPoint = (g: Raid): boolean => !!g.boss && g.boss.hp <= 1 && g.boss.shield <= g.tick;
  /** A plug is out, and The Cloud starts again. */
  const starts = (g: Raid): boolean => !!g.boss && g.boss.shield > g.tick;

  /** The bells of the morning, 1 for each thing. Then the chord, the bird and the fiddle. */
  function rise(dt: number): void {
    if (!sun.bells) return;
    sun.wait -= dt;
    if (sun.wait > 0) return;
    if (sun.rung < sun.bells) {
      audio.shot(S.bell, { take: sun.rung, pan: (sun.rung / 9 - 0.5) * 0.9, gain: 0.8 + sun.rung / 30 });
      sun.wait = ++sun.rung < sun.bells ? 0.15 : 0.2;
      return;
    }
    sun.bells = 0;
    morning = [audio.shot(S.sunup, { gain: 0.7 + sun.rung / 33 }), audio.shot(S.dawn, { wait: 2 })];
  }

  /** What goes on and on: the heart, the cat, the feet of a boss. */
  function rhythm(g: Raid, dt: number): void {
    heart -= dt;
    purr -= dt;
    foot -= dt;
    disk -= dt;
    const live = g.phase === "wave";
    if (live && g.empty > 0) {
      const left = 1 - g.empty / (10 * TICKS);
      if (heart <= 0) {
        heart = 0.4 + 0.45 * Math.max(0, left);
        audio.shot(S.heart, { gain: 1.25 - 0.4 * left });
      }
    } else if (live && lastPoint(g)) {
      if (heart <= 0) {
        heart = 0.58;
        audio.shot(S.heart);
      }
    } else heart = 0;
    if (live && starts(g) && disk <= 0) {
      disk = 0.34 + Math.random() * 0.36;
      audio.shot(S.disk, { pan: side(g.boss!.x) });
    }
    if (live && g.cat > 0) {
      if (purr <= 0) {
        purr = 0.72;
        audio.shot(S.purr, { pan: 0.62 });
      }
    } else purr = 0.5;
    const b = g.boss;
    if (live && b?.kind === "terms" && !b.stun && !g.outage && foot <= 0) {
      const walks = b.mode === "come";
      foot = walks ? 0.68 : 2.2;
      audio.shot(walks ? S.pages : S.rustle, { pan: side(b.x) });
    }
  }

  /** Who plays in the band now. */
  function conduct(g: Raid, dt: number): void {
    breath += dt;
    let near = 0;
    for (const f of g.foes) if (f.mode === "come" && f.kind !== "friend" && f.kind !== "blimp") near = Math.max(near, between(f.way / WAY[f.lane].long, 0.45, 0.95));
    let out = 0;
    for (const t of g.things) if (t.at === "out") out++;
    const lost = 1 - (g.home + out) / g.things.length;
    const many = between(g.foes.length, 3, 22);
    const hot = between(g.combo, 6, 28);
    const danger = 0.3 * between(g.wave, 1, 9) + 0.25 * near + 0.25 * Math.min(1, out / 2) + 0.2 * lost + 0.2 * many;
    Object.assign(band, NOBODY);
    if (quiet > 0) return void audio.band(band);
    if (g.phase !== "wave") {
      // Between 2 waves the band breathes: 1 foot, and strings that come and go.
      band.feet = g.phase === "pick" ? 0.25 : 0.45;
      band.strings = 0.6 + 0.3 * Math.sin(breath * 1.6);
      band.bass = g.phase === "break" && g.pause < 3 * TICKS ? 0.5 : 0;
    } else if (g.empty > 0) {
      // The last 10 seconds belong to the heart.
      band.strings = 0.12;
    } else if (lastPoint(g)) {
      // The same for his last point.
      band.strings = 0.15;
      band.drums = 0.2;
      if (g.boss!.plugs) band.lift = band.sour = 0.7;
    } else if (starts(g)) {
      // His hall is dark. 1 foot, and somebody who plucks 1 string.
      band.feet = 0.3;
      band.strings = 0.25;
    } else if (g.outage) {
      band.feet = 1;
      band.bass = 0.9;
    } else {
      const boss = g.boss?.kind;
      band.feet = 0.95;
      band.bass = 0.85;
      band.drums = 0.3 + 0.7 * between(danger, 0.1, 0.5);
      band.tune = Math.max(between(danger, 0.34, 0.62), hot) * 0.95;
      band.strings = Math.max(0.8 * between(danger, 0.14, 0.42), band.tune * 0.6);
      if (g.hot) {
        band.hot = 0.9;
        band.drums = Math.max(0.75, band.drums);
      }
      if (boss) band.boss = boss === "terms" ? 0.95 : 0.6;
      if (boss === "cloud") {
        band.lift = 1;
        band.sour = between(1 - g.boss!.hp / g.boss!.full, 0.05, 0.85);
        band.tune *= 0.35;
        band.strings *= 0.5;
      }
    }
    audio.band(band);
  }
  /** Each night, each day and each new raid begins with another tune, and somebody else has it. */
  function book(g: Raid): void {
    if (g.night === night) return;
    night = g.night;
    const { bpm, color } = DAY[g.twist.id];
    audio.manner({ bpm: bpm + (night - 1) * 3, color, book: night - 1, first: (raids - 1) % 3 });
  }

  function council(seats: number, all: boolean): void {
    // The big one asks for its place first. All others may be missing, but not this one.
    audio.shot(all ? S.choir : S.chord, { wait: seats * 0.12 + 0.05 });
    // From low to high, in the same rhythm as in the picture. Fewer seats stand in the middle of the scale.
    const low = Math.floor((CHAIRS.length - seats) / 2);
    for (let i = 0; i < seats; i++) audio.shot(S.chair, { take: low + i, wait: i * 0.12, pan: seats > 1 ? (i / (seats - 1) - 0.5) * 0.9 : 0 });
    audio.duck(0.8, seats * 0.12 + (all ? 2.6 : 1.1));
  }

  function down(n: Extract<News, { k: "down" }>, g: Raid, pan: number): void {
    const { foe, by } = n;
    const boss = foe.kind === "terms" || foe.kind === "cloud";
    // After a vote the notes run up when the last chair has spoken.
    const after = by === "vote" ? g.seats.length * 0.12 : 0;
    step(by === "you", pan, after);
    if (boss) {
      quiet = 2.6;
      audio.duck(0.9, 2.2);
      return void audio.shot(S.bossFall, { take: foe.kind === "cloud" ? 1 : 0 });
    }
    if (falls++ < 3 && by !== "vote") audio.shot(FALL[foe.kind] ?? S.crunch, { pan, gain: by === "you" ? 1 : 0.7 });
    if (feeds) audio.shot(S.pigCoin, { take: Math.min(COINS.length, Math.max(1, g.combo)) - 1, pan: pan * 0.5, wait: 0.05 });
    else if (n.pay >= 9) audio.shot(S.coin, { pan: pan * 0.5, wait: 0.12 + after });
  }

  function news(n: News, g: Raid, pan: number): void {
    switch (n.k) {
      case "no":
        if (n.dry) audio.shot(S.dry, { pan });
        else if (!n.full) audio.shot(S.wipe, { pan, gain: n.hits ? 1.25 : 0.85 });
        else {
          audio.shot(n.hits > 2 ? S.noBig : S.no, { pan: pan * 0.6, gain: (n.hits ? 1 : 0.8) * (1 - 0.3 * used) });
          used = Math.min(1, used + 0.3);
          audio.duck(n.hits > 2 ? 0.45 : 0.3, 0.16);
        }
        return;
      case "down":
        return down(n, g, pan);
      case "hit":
        if (n.weak) audio.shot(S.weak, { pan });
        else if (n.by === "rented") audio.shot(S.staple, { pan: -0.3 });
        else if (n.by === "cat") audio.shot(S.meow, { take: 1, pan });
        return;
      case "word": {
        if (speak > 0) return;
        // Who has just spoken waits a little longer, when others are there too.
        if (spoke === n.seat && g.seats.length > 2 && speak > -0.12) return;
        if (!audio.shot(VOICE[n.seat], { pan })) return;
        spoke = n.seat;
        speak = SPEAK;
        return;
      }
      case "combo":
        return void audio.shot(S.mult, { take: Math.max(0, MULTS.indexOf(n.mult)), wait: 0.1 });
      case "slip":
        if (rung > 5 && !stolen) audio.shot(S.slip);
        rung = 0;
        return;
      case "theft":
        stolen = true;
        audio.shot(S.theft, { pan });
        audio.duck(0.4, 0.5);
        return;
      case "back":
        // The bells of the morning count this one already.
        if (!n.foe && sun.bells) return;
        if (n.late) audio.shot(S.late);
        audio.shot(S.back, { pan: pan * 0.5, wait: n.late ? 0.3 : 0.04 });
        return;
      case "lost":
        stolen = true;
        audio.shot(S.lost, { pan });
        audio.duck(0.55, 0.6);
        return;
      case "bill":
        return void audio.shot(S.bill, { pan, gain: n.foe?.kind === "truck" ? 1 : 0.7 });
      case "eat":
        return void audio.shot(S.eat, { pan });
      case "crystal":
        return void audio.shot(S.crystal, { pan: -0.35, gain: n.by === "you" ? 1 : 0.4 });
      case "come": {
        const r = COMES[n.foe.kind];
        // Everybody wears the same bell. Only 1 of them is out of tune.
        if (r) audio.shot(r, { pan, take: r === S.visitor ? (n.foe.kind === "phisher" ? 1 : 0) : undefined });
        return;
      }
      case "built":
        audio.shot(S.built, { pan });
        audio.shot(VOICE[n.seat], { pan, gain: 2, wait: 0.34 });
        return;
      case "up":
        audio.shot(S.up, { pan, take: n.level === 3 ? 1 : 0 });
        audio.shot(VOICE[n.seat], { pan, gain: 2, wait: n.level === 3 ? 0.5 : 0.36 });
        return;
      case "vote":
        return council(n.seats.length, n.all);
      case "ad":
        ads.get(n.seat)?.stop(0.03);
        ads.delete(n.seat);
        if (n.on) ads.set(n.seat, audio.shot(S.jingle, { pan }));
        else {
          audio.shot(S.torn, { pan });
          audio.shot(VOICE[n.seat], { pan, gain: 1.8, wait: 0.5 });
        }
        return;
      case "arrived":
        // Somebody knocks, and says who it is.
        audio.shot(S.knock, { pan: 0.05, wait: 0.55 });
        audio.shot(VOICE[n.seat], { pan: 0.05, gain: 2, wait: 1.35 });
        return;
      case "stun":
        return void audio.shot(S.fizz, { pan });
      case "shown":
        return void audio.shot(S.unmask, { pan });
      case "friend":
        return void audio.shot(n.how === "gift" ? S.gift : S.hurt, { pan: pan * 0.5 });
      case "renew":
        return void audio.shot(S.renew, { pan, wait: 0.3 });
      case "outage":
        audio.shot(n.on ? S.outage : S.power);
        if (!n.on) return;
        for (const r of ads.values()) r?.stop(0.4);
        ads.clear();
        return void audio.duck(0.4, 0.7);
      case "cat":
        if (n.step === "up") audio.shot(S.meow, { take: 0, pan: 0.62 });
        else if (n.step === "pet") audio.shot(S.meow, { take: 1, pan: 0.62 });
        else if (n.step === "push") audio.shot(S.slide, { pan: 0.62 });
        else if (n.step === "wet") audio.shot(S.splash, { wait: 0.68 });
        else if (n.step === "down") audio.shot(S.jump, { pan: 0.62 });
        if (n.step === "push") audio.duck(0.6, 1.1);
        return;
      case "jar":
        if (n.step === "saved") {
          audio.duck(0.6, 1.4);
          return void audio.shot(S.saved);
        }
        return void audio.shot(S.jar, { pan: 0.4, wait: n.step === "used" ? 0.68 : 0 });
      case "pig":
        return pig(n.step, n.n);
      case "gnome":
        return void audio.shot(S.gnome, { pan });
      case "boss":
        return boss(n.step, n.foe, pan);
      case "rent":
        if (n.step === "yes") audio.shot(S.free, { pan: -0.3 });
        else if (n.step === "bill") audio.shot(S.bill, { pan: -0.3, gain: 1.3 });
        else if (n.step === "sure" || n.step === "really") audio.shot(S.sure, { pan: -0.3, take: n.step === "sure" ? 0 : 1 });
        else audio.shot(n.step === "gone" ? S.rip : S.traitor, { pan: -0.3 });
        return;
      case "last":
        // The heart beats in draw(): it gets faster between these seconds, too.
        return;
      case "wave":
        hush();
        feeds = n.hot;
        rung = 0;
        audio.turn();
        return comes(n.boss, n.hot);
      case "clear":
        audio.duck(0.7, 1.3);
        cleared = audio.shot(S.clear, { take: n.perfect ? 1 : 0, wait: g.boss || quiet > 0 ? 0.9 : 0 });
        return;
      case "pick":
        return void (quiet > 3 || audio.shot(S.cards, { wait: 0.7 }));
      case "card":
        return void audio.shot(S.card);
      case "dawn":
        // The night is over. Everybody is quiet, except for the bells, 1 bird and 1 fiddle.
        cleared?.stop(0.1);
        // The Cloud falls first.
        Object.assign(sun, { bells: g.home, rung: 0, wait: quiet > 0 ? 2.4 : 0.6 });
        quiet = sun.wait + g.home * 0.15 + 10.8;
        return;
      case "over":
        hush();
        audio.duck(0.95, 2);
        return void audio.shot(ENDS[n.why], { wait: paid });
      case "break":
        return;
    }
  }
  /** A wave begins. Did he ask for more? Then his own horn calls first. */
  function comes(boss: "terms" | "cloud" | null, hot: boolean): void {
    if (hot) audio.shot(S.dare);
    else if (!boss) audio.shot(S.wave, { wait: paid });
    const wait = hot ? 1.2 : paid;
    if (boss === "cloud") audio.shot(S.dingdong, { wait });
    if (boss) audio.shot(S.boss, boss === "cloud" ? { wait: wait + 1.3, gain: 0.8 } : { wait });
    audio.duck(0.55, (boss ? 2 : 1) + (hot ? 0.6 : 0));
  }
  function boss(s: Step, foe: Foe, pan: number): void {
    // The third plug is his end. The big fall tells it.
    if (s === "plug" && !foe.plugs) return;
    const r = BIG[s];
    audio.shot(r, r.wide ? {} : { pan });
    if (s === "angry" || s === "plug" || s === "back") audio.duck(0.5, s === "plug" ? 1.6 : 1);
  }
  function pig(step: Extract<News, { k: "pig" }>["step"], n: number): void {
    feeds = false;
    // The fanfare of the wave sings first, or a boss falls.
    if (step === "fed") return void audio.shot(S.pigFed, { wait: quiet > 0 ? 1.6 : 0.75, pan: -0.2 });
    audio.duck(0.5, 1.3);
    if (step === "gone") return void audio.shot(S.pigGone, { wait: 0.12 });
    paid = 0.4;
    // 1,000 points are nice. 200,000 have to be a party.
    const big = between(Math.log10(Math.max(1, n)), 3, 5.3);
    audio.shot(S.pigYours, { take: Math.floor(big * 2.99), gain: 0.75 + 0.4 * big });
  }
  /** Something new begins, so the morning is over. */
  function hush(): void {
    for (const r of morning) r?.stop(0.5);
    morning = [];
    sun.bells = quiet = 0;
  }

  function cue(k: Cue): void {
    if (audio.shot(CUES[k]) && k !== "deny") audio.duck(0.35, k === "lead" ? 1.1 : 0.5);
  }

  function reset(): void {
    rung = queue = speak = quiet = used = heart = purr = foot = pulse = falls = paid = disk = breath = night = sun.bells = 0;
    spoke = cleared = null;
    morning = [];
    stolen = feeds = false;
    ads.clear();
    for (const c of chase) Object.assign(c, { foe: null, wait: 0, ring: null });
    // Behind the first page a bot plays without a sound. Then there is nothing to end.
    if (song !== "none") audio.reset();
    song = "none";
  }

  return {
    news,
    cue,
    draw(g, dt) {
      // In a pause nothing can sound, so nothing may count as heard.
      if (audio.still) return;
      queue = Math.max(0, queue - dt);
      speak -= dt;
      quiet -= dt;
      used = Math.max(0, used - dt * 0.6);
      falls = paid = 0;
      stolen = false;
      if (g.over) {
        if (song === "over") return;
        song = "over";
        for (const c of chase) c.ring?.stop(0.05);
        // The band goes home. The wind stays.
        return audio.music("wind");
      }
      if (song !== "raid") {
        song = "raid";
        raids++;
        audio.music("raid");
      }
      book(g);
      thieves(g, dt);
      rhythm(g, dt);
      rise(dt);
      conduct(g, dt);
    },
    reset,
  };
}
