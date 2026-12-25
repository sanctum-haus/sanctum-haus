// All sound is made here, with code. No files, so there is nothing to download.
//
// The music tells the story too:
// - "rented": the happy ukulele, claps and whistling of every product video. It gets tired, and with the cloud it stops.
// - "owned": a march of our own, with a Québec reel on top and tapping feet below.
// - "raid": a faster march, in D. Its players come in 1 after the other when the danger grows, and go home when it is over.
//
// The sounds of the story are made in the moment when you hear them (FX, below). The sounds of the raid are recipes
// (raid/sound.ts). Each recipe is played 1 time in secret, measured, and kept. After that it costs 1 voice, however much
// is in it. So 60 foes can fall in 1 moment on an old phone.

export type Track = "none" | "rented" | "owned" | "wind" | "raid";
export type Sfx =
  | "click" | "deny" | "tick" | "ready" | "place" | "bill" | "crystal" | "suck" | "crash" | "powerdown" | "powerup" | "step"
  | "paper" | "stamp" | "hit" | "bounce" | "whoosh" | "door" | "no" | "toot" | "servo" | "clack" | "pfft";

interface SfxOptions {
  /** -1 = left, 1 = right. */
  pan?: number;
  gain?: number;
  /** 1 = as written, 2 = an octave higher. */
  pitch?: number;
}

/** The tools of a recipe. All times are seconds after the beginning of the sound. */
export interface Kit {
  tone(type: OscillatorType, f: number, t: number, dur: number, to: AudioNode, slide?: number): OscillatorNode;
  noise(t: number, dur: number, to: AudioNode): AudioBufferSourceNode;
  /** Jumps up and falls to nothing. */
  env(to: AudioNode, t: number, peak: number, attack: number, decay: number): GainNode;
  /** Stays, like a horn. */
  held(to: AudioNode, t: number, peak: number, dur: number, soft?: number): GainNode;
  drum(t: number, f0: number, f1: number, dur: number, vel: number, to: AudioNode): void;
  burst(t: number, type: BiquadFilterType, f: number, q: number, dur: number, vel: number, to: AudioNode, attack?: number): void;
  bell(f: number, t: number, vel: number, to: AudioNode, dur?: number): void;
  pluck(f: number, t: number, vel: number, to: AudioNode, dur?: number): void;
  filter(type: BiquadFilterType, f: number, q?: number, gain?: number): BiquadFilterNode;
  gain(v: number, to?: AudioNode): GainNode;
  /** Makes the wave rounder and rougher. */
  shaper(k: number): WaveShaperNode;
  /** A room with wooden walls: what goes in comes out dry, and once more from the walls. */
  hall(to: AudioNode, wet: number): AudioNode;
  hz(name: string): number;
  /** From 1 side to the other: -1 = left, 1 = right. Only for a recipe that is `wide`. */
  move(to: AudioNode, from: number, side: number, t: number, dur: number): AudioNode;
}
/** 1 sound of the raid. It is made 1 time, before the first use. */
export interface Recipe {
  /** Everything has to be over by then. */
  secs: number;
  /** Decibels beside a normal sound. The game measures each sound, so 0 is always equally loud. */
  db?: number;
  /** It fills both ears. */
  wide?: boolean;
  /** So many different ones. */
  takes?: number;
  /** Seconds between 2 of them. */
  gap?: number;
  /** So many at the same time. One more, and the oldest ends. */
  most?: number;
  /** Who has to give way when it gets too full: 0 = first, 3 = never. */
  rank?: 0 | 1 | 2 | 3;
  make(k: Kit, to: AudioNode, take: number): void;
}
interface ShotOptions {
  pan?: number;
  gain?: number;
  /** Which one of the takes. Without it: another one each time. */
  take?: number;
  /** Seconds from now. */
  wait?: number;
}
/** A sound that plays now. */
export interface Ring {
  /** It fades in so many seconds. Nothing happens when it is over already. */
  stop(fade?: number): void;
}
/** Who plays in the band of the raid, and how loud: 0 = not at all, 1 = as written. */
export interface Band {
  feet: number;
  bass: number;
  drums: number;
  strings: number;
  tune: number;
  boss: number;
  /** The friendly music of The Cloud, as in an elevator. */
  lift: number;
  /** 0 = friendly, 1 = everything in it is broken. */
  sour: number;
  /** He has asked for more of them: spoons, hands, and a foot on each beat. */
  hot: number;
}
/** How the band plays tonight. So the same march does not come back in each raid. */
export interface Manner {
  /** Beats per minute. */
  bpm: number;
  /** Which tunes: 0, 1 or 2. Each night has its own. */
  book: number;
  /** The round in which it begins, and with it who has the tune: 0, 1 or 2. */
  first: number;
  /** 1 more small instrument. */
  color: "none" | "wood" | "glass" | "coins" | "bellows" | "toy";
}
export interface GameAudio {
  readonly on: boolean;
  /** A pause, or nobody looks. Then no time passes for the ear. */
  readonly still: boolean;
  /** Works inside a click or a key press. If the browser says no, the next touch or key tries again. */
  enable(): Promise<void>;
  disable(): void;
  /** The old song ends at once: also a silence is a joke, if it comes in the right moment. */
  music(track: Track): void;
  /** For "owned": 1 = feet, bass and drums, 2 = guitars too, 3 = the fiddle too. */
  intensity(level: number): void;
  /** For "rented": 0 = fresh, 1 = the battery is dying. */
  worn(k: number): void;
  play(name: Sfx, o?: SfxOptions): void;
  /** Makes these sounds, in this order, as soon as the sound is on. Again = nothing happens. */
  load(recipes: readonly Recipe[]): void;
  /** Plays a recipe. null = it is too full, it is too soon, or the sound is off. */
  shot(r: Recipe, o?: ShotOptions): Ring | null;
  /** For "raid". Who is not named stays as he is. It changes slowly, never with a jump. */
  band(b: Partial<Band>): void;
  /** For "raid": with the next bar a new part of the song begins. */
  turn(): void;
  /** For "raid": how they play from now on. */
  manner(m: Manner): void;
  /** The song steps back for a moment. depth = 0 to 1. */
  duck(depth: number, seconds: number): void;
  /** Silence at once, for example in a pause. Later it goes on at the same note. */
  suspend(yes: boolean): void;
  /** A new part begins: no song, and nothing of the old part still rings. */
  reset(): void;
  /** The game is over: the sound card is free again, and no listener stays in the page. */
  dispose(): void;
}

const NOTE: Record<string, number> = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
/** "F#5" -> hertz */
function hz(name: string): number {
  const m = /^([A-G]#?)(\d)$/.exec(name);
  if (!m) throw new Error(`no such note: ${name}`);
  return 440 * Math.pow(2, (NOTE[m[1]!]! + (Number(m[2]) + 1) * 12 - 69) / 12);
}
const line = (s: string): (number | null)[] => s.trim().split(/\s+/).map((n) => (n === "." ? null : hz(n)));

// ---------------------------------------------------------------- the 3 songs

/** The product video: 8 bars, 8 steps in each bar for the whistle. */
const RENTED = {
  bpm: 118,
  chords: ["C", "G", "Am", "F", "C", "G", "F", "G"],
  shapes: {
    C: ["G4", "C4", "E4", "C5"],
    G: ["G4", "D4", "G4", "B4"],
    Am: ["A4", "C4", "E4", "A4"],
    F: ["A4", "C4", "F4", "A4"],
  } as Record<string, string[]>,
  bass: { C: "C3", G: "G2", Am: "A2", F: "F2" } as Record<string, string>,
  strum: "D...D.U...U.D.U.",
  whistle: line(`
    G5 . E5 G5 . A5 G5 .   D5 . . B4 D5 . . .
    C5 . E5 C5 . D5 E5 .   A4 . . C5 A4 . . .
    G5 . E5 G5 . A5 C6 .   B5 . . G5 D5 . . .
    A5 . G5 F5 . E5 F5 .   G5 . . . . . B5 .`),
};

/** The march: 16 bars with 16 steps. The reel is our own, in the old style. */
const OWNED = {
  bpm: 100,
  kick: ["X..x..X.X..x..X.", "X..x..X.X.X..XX."],
  snare: ["....X.......X...", "....X.......X..x"],
  hat: "x.x.x.x.x.x.x.o.",
  clank: "..........X.....",
  feet: "X.xxX.xxX.xxX.xx",
  riff: [
    line("E2 . E2 E2 E2 . G2 . E2 . E2 E2 A2 . G2 ."),
    line("E2 . E2 E2 E2 . G2 . B2 . A2 . G2 . D2 ."),
    line("C2 . C2 C2 C2 . G2 . C2 . C2 C2 D2 . D2 ."),
    line("E2 . E2 E2 E2 . G2 . D3 . B2 . A2 . G2 ."),
  ],
  reelA: line(`
    E5 . B4 E5 G5 F#5 E5 B4   A4 B4 C#5 D5 E5 D5 B4 A4
    G4 B4 D5 G5 F#5 D5 B4 A4  B4 E5 D5 B4 A4 G4 F#4 D4
    E5 . B4 E5 G5 F#5 E5 G5   A5 G5 F#5 E5 D5 E5 F#5 D5
    B4 D5 E5 D5 B4 A4 G4 F#4  E4 . E4 G4 E4 . . .`),
  reelB: line(`
    E5 F#5 G5 A5 B5 . B5 A5    G5 B5 A5 G5 F#5 D5 E5 F#5
    G5 . G5 F#5 E5 F#5 G5 E5   D5 F#5 A5 F#5 D5 A4 B4 C#5
    E5 F#5 G5 A5 B5 . D6 B5    A5 F#5 D5 F#5 A5 G5 F#5 E5
    D5 E5 F#5 D5 B4 A4 F#4 D4  E4 . B4 . E5 . . .`),
};

/**
 * The raid: a march in D for feet that sit on a chair and tap. Our own, in the old style of Québec.
 * 3 rounds of 32 bars. In each round somebody else has the tune, so the same thing comes back only after 3 minutes.
 * Each night has its own book of tunes.
 * It stays with the notes D F G A C. The combo of the player climbs on the same ones, so both always fit.
 */
const MARCH = {
  /** Parts of 8 bars. "-" = no tune: the feet and the mouth harp. */
  books: [["-ACB", "AB-A", "CBAB"], ["-DCA", "DB-D", "CDAD"], ["-EDB", "EC-E", "DEBE"]],
  chords: {
    "-": ["D", "D", "C", "D", "D", "A#", "C", "D"],
    A: ["D", "D", "F", "D", "D", "A#", "C", "D"],
    B: ["D", "F", "C", "D", "D", "A#", "C", "D"],
    C: ["A#", "A#", "C", "C", "G", "G", "A", "A"],
    D: ["D", "C", "A#", "C", "D", "C", "G", "A"],
    E: ["F", "C", "D", "A#", "F", "C", "A#", "A"],
  } as Record<string, string[]>,
  tunes: {
    A: line(`
      D5 . A4 D5 . E5 F5 . E5 . C5 . A4 . C5 .       D5 . A4 D5 . F5 G5 . F5 E5 D5 . C5 . E5 .
      F5 . D5 F5 . G5 A5 . G5 . E5 . C5 . E5 .       D5 C5 A4 G4 A4 . C5 . D5 . . . . . . .
      D5 . A4 D5 . E5 F5 . E5 . C5 . A4 . C5 .       D5 . F5 A5 . G5 F5 . D5 . F5 . A#4 . D5 .
      C5 . E5 G5 . F5 E5 . C5 D5 E5 . G4 . C5 .      D5 C5 A4 C5 D5 . E5 . D5 . . . A4 . . .`),
    B: line(`
      A5 . A5 G5 F5 . G5 . A5 . D6 . C6 A5 G5 .      F5 . F5 E5 D5 . E5 . F5 . A5 . G5 E5 C5 .
      D5 E5 F5 G5 A5 . F5 . G5 . E5 . C5 . G4 .      A4 . D5 . E5 . F5 E5 D5 . . . A4 . D5 .
      A5 . A5 C6 D6 . C6 . A5 . F5 . G5 A5 C6 .      A#5 . A5 G5 F5 . D5 . F5 . G5 . A5 . F5 .
      G5 . A5 G5 E5 . C5 . E5 F5 G5 . E5 . C5 .      D5 . F5 E5 D5 . C5 . D5 . . . D5 . . .`),
    C: line(`
      F4 . . . . . D4 . F4 . . . G4 . . .            A4 . . . . . . . F4 . . . D4 . . .
      G4 . . . . . E4 . G4 . . . A4 . . .            C5 . . . . . . . G4 . . . E4 . . .
      A#4 . . . . . A4 . G4 . . . D4 . . .           G4 . . . . . . . A#4 . . . D5 . . .
      E5 . . . . . D5 . C5 . . . A4 . . .            A4 . . . E5 . . . A4 . C5 . D5 . E5 .`),
    // The second night limps: 3, 3 and 2.
    D: line(`
      D5 . . F5 . . A5 . F5 . . E5 . . D5 .          C5 . . E5 . . G5 . E5 . . D5 . . C5 .
      A#4 . . D5 . . F5 . D5 . . F5 . . A5 .         G5 . . E5 . . C5 . E5 . G4 . A4 . C5 .
      D5 . . F5 . . A5 . C6 . . A5 . . F5 .          G5 . . E5 . . C5 . G5 . . A5 . . G5 .
      G5 . D5 . A#4 . D5 . G5 . . F5 . . D5 .        E5 . . C5 . . A4 . C5 . E5 . D5 . . .`),
    // The third one sings. The last morning is near.
    E: line(`
      A5 . . . . . C6 . A5 . . . F5 . . .            G5 . . . . . A5 . G5 . E5 . C5 . . .
      F5 . . . . . G5 . F5 . . . D5 . . .            F5 . . D5 . . A#4 . D5 . . . F5 . . .
      A5 . . . . . C6 . D6 . . . C6 . A5 .           G5 . . . . . E5 . C5 . E5 . G5 . A5 .
      F5 . . D5 . . F5 . A#5 . . . A5 . F5 .         E5 . . . C5 . E5 . A4 . . . C5 . E5 .`),
  } as Record<string, (number | null)[]>,
  feet: ["X.xxX.xxX.xxX.xx", "X.xxX.xxX.xXxXx."],
  /** R = the root, 5 = the fifth, 7 and 8 above it. */
  bass: { "-": "R..R..R.R..R..5.", A: "R.R5..R.8.R5..7.", B: "R.8.R.8.R.8.7.5.", C: "R.......R...5...", D: "R..R..5.R..R..8.", E: "R...R.8.R...5.7.", end: "R.R.5.5.7.7.8.8." } as Record<string, string>,
  tom: { "-": "X.....x...X.....", A: "X..x..X...X.x...", B: "X..x..X.X..x..X.", C: "X...............", D: "X..X..X.X..x..X.", E: "X.....x.X...x...", end: "X..x..X.X.X.XXXX" } as Record<string, string>,
  rim: { "-": "....x.......x...", A: "....X..x..x.X.xx", B: "....X..x.x..X.xx", C: "............x.xx", D: "..x.X..x..x.X.xx", E: "....X..x....X.xx", end: "x.xxX.xxXxXxXXXX" } as Record<string, string>,
  strum: { "-": "0..1..2.0..1..3.", A: "0.1.2.1.3.2.1.2.", B: "0.21.2.13.21.21.", C: "0...1...2...1...", D: "0..1..2.0..3..1.", E: "0.2.1.3.2.1.3.2." } as Record<string, string>,
  spoons: ["x.xxX.xxx.xxX.xx", "x.xxX.xXx.xXX.XX"],
  /** What the small instrument of tonight plays. Numbers are strings, as in `strum`. */
  colors: { none: "", wood: "x..x..x...x.x...", glass: "..3...2...3...1.", coins: "....x.....x.x...", bellows: "x...............", toy: "..1...2...1...3." } as Record<Manner["color"], string>,
  horn: line(`
    D3 . . . . . D3 . D#3 . . . D3 . . .             C3 . . . . . C3 . C#3 . . . D3 . . .
    D3 . . . . . D3 . F3 . . . D#3 . . .             D3 . . . . . . . . . . . A2 . C3 .`),
  /** F, for people who wait. 8 bars, 8 steps in each. */
  lift: line(`
    A5 . C6 . A5 G5 . F5    G5 . . A5 . . C5 .    D5 . F5 . A5 . G5 .    E5 . . . . . C5 .
    A5 . C6 . D6 C6 . A5    A#5 . . G5 . . E5 .   F5 . E5 . G5 . C6 .    F5 . . . . . . .`),
  pads: [["F4", "A4"], ["G4", "A#4"], ["D4", "A4"], ["E4", "A#4"], ["F4", "A4"], ["G4", "A#4"], ["E4", "A#4"], ["F4", "A4"]],
};
const ROOT: Record<string, number> = { D: hz("D2"), F: hz("F2"), G: hz("G2"), C: hz("C2"), A: hz("A1"), "A#": hz("A#1") };
/** How far above the root, as a factor. */
const ABOVE: Record<string, number> = { R: 1, 5: 1.4983, 7: 1.7818, 8: 2 };
/** The 4 strings of the bouzouki, above the root of the bass. */
const STRINGS = [2, 2.9966, 4, 5.9932];
const MOUTHS = [520, 900, 700, 1200, 520, 1500, 800, 1100];
const SILENT: Band = { feet: 0, bass: 0, drums: 0, strings: 0, tune: 0, boss: 0, lift: 0, sour: 0, hot: 0 };
const PLAYERS = Object.keys(SILENT) as (keyof Band)[];
/** At most 36 voices at the same time: these, some that just fade away for others, and the wind. */
const VOICES = { shots: 16, fading: 4, band: 14 };

// The drums of the band.
const FOOT: Recipe = { secs: 0.3, make: (k, to) => { const h = k.hall(to, 0.12); k.burst(0, "bandpass", 420, 2.4, 0.07, 0.9, h); k.drum(0, 130, 58, 0.11, 0.7, h); k.burst(0, "bandpass", 2100, 3, 0.012, 0.35, h); } };
const TOE: Recipe = { secs: 0.14, takes: 2, make: (k, to, n) => { k.burst(0, "bandpass", 760 + n * 130, 2.4, 0.04, 0.6, to); k.drum(0, 190 + n * 24, 120, 0.05, 0.25, to); } };
const TOM: Recipe = { secs: 0.42, make: (k, to) => { k.drum(0, 142, 62, 0.34, 0.9, to); k.burst(0, "lowpass", 900, 0.7, 0.05, 0.5, to); k.burst(0, "bandpass", 340, 3, 0.12, 0.3, to); } };
const RIM: Recipe = { secs: 0.2, takes: 2, make: (k, to, n) => { k.burst(0, "highpass", 1700 + n * 200, 0.6, 0.09, 0.5, to); k.drum(0, 330 + n * 20, 210, 0.05, 0.5, to); k.burst(0.012, "bandpass", 3300, 0.8, 0.12, 0.25, to); } };
const SHAKE: Recipe = { secs: 0.1, takes: 2, make: (k, to, n) => k.burst(0, "bandpass", 6200 + n * 900, 1.1, 0.06, 0.5, to, 0.012) };
const ANVIL: Recipe = { secs: 0.9, make: (k, to) => { const h = k.hall(to, 0.4); for (const f of [311, 853, 1391, 2217]) k.tone("square", f, 0, 0.24, k.env(h, 0, 0.12, 0.001, 0.24)); k.drum(0, 90, 40, 0.3, 0.6, h); } };
/** 2 spoons on a knee. */
const SPOON: Recipe = { secs: 0.1, takes: 3, make: (k, to, n) => { for (const [d, v] of [[0, 1], [0.013, 0.7]] as const) { k.burst(d, "bandpass", 1500 + n * 170, 6, 0.028, v, to); k.burst(d, "bandpass", 2900 + n * 240, 5, 0.016, v * 0.6, to); } } };
/** The whole kitchen: a foot, and many hands. */
const STOMP: Recipe = { secs: 0.36, make: (k, to) => { const h = k.hall(to, 0.2); k.drum(0, 170, 52, 0.18, 1, h); k.burst(0, "bandpass", 400, 1.6, 0.07, 0.9, h); for (const d of [0.004, 0.014, 0.024]) k.burst(d, "bandpass", 1250, 1.3, 0.05, 0.4, h); } };
const BLOCK: Recipe = { secs: 0.12, takes: 3, make: (k, to, n) => { const f = [523.3, 587.3, 440][n]!; k.tone("sine", f, 0, 0.05, k.env(to, 0, 0.8, 0.001, 0.06), f * 0.92); k.burst(0, "bandpass", f * 2, 4, 0.02, 0.6, to); } };
const TING: Recipe = { secs: 0.4, takes: 2, make: (k, to, n) => { k.bell(n ? 1760 : 1396.9, 0, 0.5, to, 0.3); k.bell(n ? 2349 : 2093, 0.03, 0.3, to, 0.3); } };
const DRUMS: readonly Recipe[] = [FOOT, TOE, TOM, RIM, SHAKE, ANVIL, SPOON, STOMP, BLOCK, TING];

const LOUD = { all: 0.9, songs: 0.36 };
const PLINK = ["E5", "G5", "A5", "B5", "D6", "E6", "G6"].map(hz);

// ----------------------------------------------------------------

export function createAudio(): GameAudio {
  let ctx: AudioContext | null = null;
  const gone = new AbortController();
  /** He has asked for sound. */
  let wanted = false;
  /** An iPhone with its silent switch on plays no sound of a page, except when the page says that sound is what it is for. */
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  /** The browser really plays it. */
  let on = false;
  /** A pause, or nobody looks. */
  let silent = false;
  let track: Track = "none";
  let level = 1;
  let wear = 0;
  let step = 0;
  let next = 0;
  let timer = 0;

  let master!: GainNode;
  let songs!: GainNode;
  let effects!: GainNode;
  let room!: ConvolverNode;
  let amp!: GainNode;
  let bow!: GainNode;
  let windGain!: GainNode;
  let hiss!: AudioBuffer;
  let walls!: AudioBuffer;
  /** All songs go through here. A loud moment pushes them down for a short time. */
  let dip!: GainNode;
  /** The very last thing before the speaker. */
  let lid!: GainNode;
  const plucks = new Map<number, AudioBuffer>();
  /** Every tone that plays now, or in a moment, and when it ends: the effects, and the song. */
  type Tones = Map<AudioScheduledSourceNode, number>;
  const ringing: Tones = new Map();
  const tune: Tones = new Map();
  let singing = false;
  /** A recipe is being made. Its tones belong to nobody. */
  let sketch = false;

  const now = () => ctx!.currentTime;

  function shaper(k: number): WaveShaperNode {
    const n = ctx!.createWaveShaper();
    const c = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) c[i] = Math.tanh((i / 511.5 - 1) * k);
    n.curve = c;
    n.oversample = "2x";
    return n;
  }
  function filter(type: BiquadFilterType, f: number, q = 0.7, gain = 0): BiquadFilterNode {
    const n = ctx!.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    n.gain.value = gain;
    return n;
  }
  function gain(v: number, to?: AudioNode): GainNode {
    const n = ctx!.createGain();
    n.gain.value = v;
    if (to) n.connect(to);
    return n;
  }
  /** A volume that jumps up at `t` and falls to nothing. */
  function env(to: AudioNode, t: number, peak: number, attack: number, decay: number): GainNode {
    const g = gain(0, to);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }
  /** A volume that stays, like a horn. The ear hears all of `dur`. */
  function held(to: AudioNode, t: number, peak: number, dur: number, soft = 0.006): GainNode {
    const g = gain(0, to);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + soft);
    g.gain.setValueAtTime(peak, t + dur - soft * 2);
    g.gain.linearRampToValueAtTime(0, t + dur);
    return g;
  }
  function run(s: AudioScheduledSourceNode, end: number): void {
    if (sketch) return;
    const all = singing ? tune : ringing;
    all.set(s, end);
    s.onended = () => all.delete(s);
  }
  /** These tones end now. Their volume falls first, because a tone that is cut makes a click. Then the volume comes back for the next ones. */
  function cut(bus: GainNode, back: number, ...lists: Tones[]): void {
    const t = now();
    bus.gain.cancelScheduledValues(t);
    bus.gain.setTargetAtTime(0, t, 0.012);
    if (back) bus.gain.setTargetAtTime(back, t + 0.07, 0.012);
    for (const list of lists) {
      for (const s of list.keys()) s.stop(t + 0.06);
      list.clear();
    }
  }
  function tone(type: OscillatorType, f: number, t: number, dur: number, to: AudioNode, slide?: number): OscillatorNode {
    const o = ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(1, slide), t + dur);
    o.connect(to);
    o.start(t);
    o.stop(t + dur + 0.05);
    run(o, t + dur + 0.05);
    return o;
  }
  function noise(t: number, dur: number, to: AudioNode): AudioBufferSourceNode {
    const s = ctx!.createBufferSource();
    s.buffer = hiss;
    s.loop = true;
    s.connect(to);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
    run(s, t + dur + 0.05);
    return s;
  }
  function panned(to: AudioNode, pan: number): AudioNode {
    const p = ctx!.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(to);
    return p;
  }

  function open(): void {
    ctx = new AudioContext({ latencyHint: "interactive" });
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -14;
    out.ratio.value = 5;
    // No value over 1, also when 7 things happen in 1 instant: above 0.7 the top of the wave gets round.
    const top = ctx.createWaveShaper();
    top.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = i / 512 - 2;
      const over = Math.abs(x) - 0.7;
      return over < 0 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh(over / 0.28));
    });
    out.connect(gain(0.5, top));
    lid = gain(1);
    top.connect(lid).connect(ctx.destination);
    lower();
    master = gain(0, out);
    dip = gain(1, master);
    songs = gain(LOUD.songs, dip);
    effects = gain(0.8, master);

    const sr = ctx.sampleRate;
    hiss = ctx.createBuffer(1, sr * 2, sr);
    const h = hiss.getChannelData(0);
    for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1;

    // A room with wooden walls.
    room = ctx.createConvolver();
    const ir = ctx.createBuffer(2, sr * 1.3, sr);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2);
    }
    room.buffer = walls = ir;
    room.connect(gain(0.35, songs));

    // 1 amplifier for all guitar notes, as in real life.
    amp = gain(0.5);
    const low = filter("lowpass", 3400, 0.6);
    amp.connect(shaper(9)).connect(filter("peaking", 750, 0.8, 4)).connect(low).connect(filter("highpass", 75)).connect(gain(0.23, songs));

    // The body of the fiddle.
    bow = gain(0.6);
    const body = filter("peaking", 2600, 1.1, 7);
    bow.connect(filter("highpass", 260)).connect(body).connect(filter("lowpass", 6200)).connect(gain(0.32, songs));
    body.connect(gain(0.3, room));

    // Wind around the haus.
    windGain = gain(0, master);
    const w = ctx.createBufferSource();
    w.buffer = hiss;
    w.loop = true;
    const wf = filter("bandpass", 420, 1.4);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    lfo.connect(gain(230, wf.frequency as unknown as AudioNode));
    w.connect(wf).connect(windGain);
    w.start();
    lfo.start();
  }

  // -------------------------------------------------------------- instruments

  /** A plucked string: a burst of noise that runs in a circle and gets softer. */
  function pluck(f: number, t: number, vel: number, to: AudioNode, dur = 0): void {
    const key = Math.round(f * 10);
    let b = plucks.get(key);
    const sr = ctx!.sampleRate;
    const n = Math.max(2, Math.round(sr / f));
    if (!b) {
      b = ctx!.createBuffer(1, Math.floor(sr * 0.9), sr);
      const d = b.getChannelData(0);
      const ring = new Float32Array(n);
      let last = 0;
      for (let i = 0; i < n; i++) ring[i] = last = last * 0.45 + (Math.random() * 2 - 1) * 0.55;
      for (let i = 0, p = 0; i < d.length; i++) {
        const q = (p + 1) % n;
        d[i] = ring[p]! * Math.min(1, (d.length - i) / 4000);
        ring[p] = (ring[p]! + ring[q]!) * 0.4975;
        p = q;
      }
      plucks.set(key, b);
    }
    const s = ctx!.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = f / (sr / n);
    s.connect(dur ? env(to, t, vel, 0.002, dur) : gain(vel, to));
    s.start(t);
    if (dur) s.stop(t + dur + 0.02);
    run(s, t + (dur ? dur + 0.02 : 0.9));
  }
  function drum(t: number, f0: number, f1: number, dur: number, vel: number, to: AudioNode): void {
    const g = env(to, t, vel, 0.002, dur);
    tone("sine", f0, t, dur, g, f1);
  }
  function burst(t: number, type: BiquadFilterType, f: number, q: number, dur: number, vel: number, to: AudioNode, attack = 0.001): void {
    const g = env(to, t, vel, attack, dur);
    const x = filter(type, f, q);
    x.connect(g);
    noise(t, attack + dur, x);
  }
  function clap(t: number, vel: number): void {
    for (const d of [0, 0.011, 0.023]) burst(t + d, "bandpass", 1300, 1.1, d === 0.023 ? 0.13 : 0.012, vel, songs);
    burst(t + 0.023, "bandpass", 1500, 0.8, 0.09, vel * 0.5, room);
  }
  function bell(f: number, t: number, vel: number, to: AudioNode, dur = 0.9, top = Infinity): void {
    for (const [k, v, d] of [[1, 1, 1], [2.76, 0.4, 0.5], [5.4, 0.18, 0.25]] as const) if (f * k < top) tone("sine", f * k, t, dur * d, env(to, t, vel * v, 0.002, dur * d));
  }
  function whistle(f: number, t: number, dur: number, vel: number): void {
    const g = gain(0, songs);
    g.connect(gain(0.4, room));
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.04);
    g.gain.setValueAtTime(vel, t + Math.max(0.05, dur - 0.06));
    g.gain.linearRampToValueAtTime(0, t + dur);
    const o = tone("sine", f * 0.965, t, dur, g);
    o.frequency.linearRampToValueAtTime(f, t + 0.05);
    const v = ctx!.createOscillator();
    v.frequency.value = 5.6;
    v.connect(gain(f * 0.012, o.frequency as unknown as AudioNode));
    v.start(t);
    v.stop(t + dur + 0.05);
  }
  function guitar(f: number, t: number, dur: number, vel: number): void {
    const g = env(amp, t, vel, 0.003, dur);
    for (const [k, c] of [[1, -5], [1, 6], [1.4983, 2], [2, -3]] as const) {
      const o = tone("sawtooth", f * k, t, dur, g);
      o.detune.value = c;
    }
  }
  function sub(f: number, t: number, dur: number, vel: number): void {
    const g = env(songs, t, vel, 0.004, dur);
    const x = filter("lowpass", 900, 4);
    x.frequency.setValueAtTime(1100, t);
    x.frequency.exponentialRampToValueAtTime(140, t + dur);
    x.connect(g);
    tone("sawtooth", f, t, dur, x);
    tone("square", f / 2, t, dur, x);
  }
  function fiddle(f: number, t: number, dur: number, vel: number): void {
    const g = gain(0, bow);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.018);
    g.gain.linearRampToValueAtTime(vel * 0.7, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    for (const c of [-6, 5]) {
      const o = tone("sawtooth", f, t, dur, g);
      o.detune.value = c;
    }
  }
  /** The mouth harp of the kitchen parties: 1 tone, and a mouth that changes its color. */
  function mouthHarp(t: number, open_: number, vel: number, f = 82.4): void {
    const g = env(songs, t, vel, 0.004, 0.17);
    const x = filter("bandpass", open_, 7);
    x.frequency.setValueAtTime(open_, t);
    x.frequency.exponentialRampToValueAtTime(open_ * 1.9, t + 0.15);
    x.connect(g);
    tone("sawtooth", f, t, 0.17, x);
  }
  function foot(t: number, heavy: boolean): void {
    burst(t, "bandpass", heavy ? 420 : 760, 2.4, heavy ? 0.06 : 0.035, heavy ? 0.75 : 0.36, songs);
    drum(t, heavy ? 130 : 190, heavy ? 58 : 120, heavy ? 0.1 : 0.05, heavy ? 0.6 : 0.2, songs);
    if (heavy) burst(t, "bandpass", 500, 2, 0.05, 0.25, room);
  }

  // -------------------------------------------------------------- the player

  function rented(i: number, t: number, s: number): void {
    const bar = Math.floor(i / 16) % 8;
    const pass = Math.floor(i / 128) % 2;
    const k = i % 16;
    // A dying battery: everything gets lower and wobbles.
    const bend = (1 - wear * 0.12) * (1 + Math.sin(i * 0.37) * 0.028 * wear);
    const chord = RENTED.chords[bar]!;
    const st = RENTED.strum[k];
    if (st === "D" || st === "U") {
      const notes = RENTED.shapes[chord]!.map(hz);
      (st === "U" ? [...notes].reverse() : notes).forEach((f, n) => pluck(f * bend, t + n * 0.013, st === "D" ? 0.42 : 0.27, songs));
    }
    if (k === 0 || k === 8 || k === 10) pluck((hz(RENTED.bass[chord]!) * bend) / (k === 10 ? 0.7492 : 1), t, 0.7, songs);
    if (k === 4 || k === 12) clap(t, 0.55);
    if (k % 2 === 0) burst(t, "highpass", 7000, 0.7, 0.03, k % 4 === 2 ? 0.12 : 0.06, songs);
    if (k % 2 === 0) {
      const f = RENTED.whistle[bar * 8 + k / 2];
      if (f) {
        whistle(f * bend, t, s * 3.4, 0.17);
        if (pass) bell(f * 2 * bend, t, 0.1, songs, 0.5);
      }
    }
  }

  function owned(i: number, t: number, s: number): void {
    const bar = Math.floor(i / 16) % 16;
    const k = i % 16;
    const last = bar % 4 === 3 ? 1 : 0;
    const f = OWNED.feet[k];
    if (f !== ".") foot(t, f === "X");
    const riff = OWNED.riff[bar % 4]![k] ?? null;
    if (riff) sub(riff, t, s * (k % 4 === 0 ? 2.4 : 1.1), 0.36);
    const d = OWNED.kick[last]![k];
    if (d !== ".") drum(t, 165, 44, d === "X" ? 0.2 : 0.12, d === "X" ? 0.95 : 0.5, songs);
    const n = OWNED.snare[last]![k];
    if (n !== ".") {
      const v = n === "X" ? 1 : 0.4;
      burst(t, "highpass", 1500, 0.6, 0.13, 0.5 * v, songs);
      burst(t, "bandpass", 1900, 0.5, 0.16, 0.4 * v, room);
      drum(t, 240, 150, 0.09, 0.5 * v, songs);
    }
    const h = OWNED.hat[k];
    if (h !== ".") burst(t, "highpass", 8200, 0.8, h === "o" ? 0.16 : 0.035, 0.13, songs);
    if (OWNED.clank[k] === "X") for (const c of [1130, 1717, 2621]) tone("square", c, t, 0.12, env(room, t, 0.07, 0.001, 0.12));
    if (level >= 2 && riff) guitar(riff * 2, t, s * (k % 4 === 0 ? 2.1 : 0.85), 0.5);
    if (level >= 2 && bar >= 12 && k % 2 === 0) mouthHarp(t, [520, 900, 700, 1200, 520, 1500, 800, 1100][k / 2]!, 0.5);
    if (level >= 3 && bar >= 4) {
      const reel = bar < 12 ? OWNED.reelA[((bar - 4) % 4) * 16 + k] : OWNED.reelB[(bar - 12) * 16 + k];
      if (reel) fiddle(reel, t, s * 1.02, k % 4 === 0 ? 0.62 : 0.44);
    }
  }

  // -------------------------------------------------------------- the band of the raid

  /** Who should play, and who plays now. */
  const wish: Band = { ...SILENT };
  const playing: Band = { ...SILENT };
  /** Somebody has asked for a new part. */
  let fresh = false;
  let manner: Manner = { bpm: 126, book: 0, first: 0, color: "none" };

  /** So many tones still sound at this moment. */
  function busy(list: Tones, t: number): number {
    let n = 0;
    for (const end of list.values()) if (end > t) n++;
    return n;
  }
  const fits = (n: number, t: number): boolean => busy(tune, t) + n <= VOICES.band;
  /** 1 hit of a drum: 1 voice. */
  function knock(r: Recipe, t: number, vel: number): void {
    const all = baked.get(r);
    if (!all || vel < 0.03 || !fits(1, t)) return;
    const { sound, loud } = all[Math.floor(Math.random() * all.length)]!;
    const s = ctx!.createBufferSource();
    s.buffer = sound;
    s.playbackRate.value = 0.98 + Math.random() * 0.04;
    s.connect(gain(vel * loud, songs));
    s.start(t);
    run(s, t + sound.duration * 1.03);
  }
  function horn(f: number, t: number, dur: number, vel: number): void {
    const x = filter("lowpass", 500, 1.5);
    x.frequency.setValueAtTime(260, t);
    x.frequency.linearRampToValueAtTime(1500, t + Math.min(0.12, dur / 2));
    x.frequency.linearRampToValueAtTime(420, t + dur);
    x.connect(held(songs, t, vel, dur, 0.03));
    tone("sawtooth", f, t, dur, x);
    tone("sawtooth", f * 1.006, t, dur, x);
  }
  /** A small box with bellows: 2 reeds that do not quite agree. */
  function reed(f: number, t: number, dur: number, vel: number): void {
    const x = filter("lowpass", 2400, 0.8);
    x.connect(held(songs, t, vel, dur, 0.018));
    tone("square", f * 0.997, t, dur, x);
    tone("sawtooth", f * 1.004, t, dur, x);
  }
  /** The music of The Cloud. The more it loses, the less it can hold a note. */
  function elevator(i: number, t: number, s: number, vel: number): void {
    const { sour } = playing;
    const at = (i / 2) % 64;
    // It sags like an old tape, and it hangs on the same note.
    const bend = (1 - sour * 0.07) * (1 + Math.sin(i * 0.9) * 0.034 * sour) * (Math.random() < sour * 0.22 ? 1.0595 : 1);
    const f = MARCH.lift[Math.random() < sour * 0.25 ? Math.max(0, at - 1) : at];
    if (f && fits(2, t)) {
      const g = env(songs, t, vel * 0.42, 0.006, 0.42);
      const harsh = sour > 0.55;
      tone(harsh ? "square" : "sine", f * bend, t, 0.42, harsh ? gain(0.32, g) : g);
      tone("sine", f * bend * (4 + sour * 0.13), t, 0.1, env(songs, t, vel * 0.09, 0.002, 0.1));
    }
    if ((at % 8 === 0 || at % 8 === 3) && fits(2, t))
      for (const n of MARCH.pads[Math.floor(at / 8)]!) tone("triangle", hz(n) * bend * (1 + (Math.random() - 0.5) * 0.05 * sour), t, s * 3, held(songs, t, vel * 0.16, s * 3, 0.02));
  }

  /** The small instrument of tonight. It plays when the strings play, and it is never louder than they are. */
  function tint(x: string, bar: number, root: number, t: number, s: number): void {
    const { color } = manner;
    const vel = playing.strings;
    if (vel < 0.06) return;
    if (color === "wood") return knock(BLOCK, t, 0.2 * vel);
    if (color === "coins") return knock(TING, t, 0.12 * vel);
    if (!fits(2, t)) return;
    const f = root * STRINGS[Number(x)]!;
    if (color === "glass") bell(f * 2, t, 0.05 * vel, songs, 0.4, 5000);
    else if (color === "toy") tone("square", f, t, 0.07, env(filterTo(songs, 2600), t, 0.07 * vel, 0.003, 0.08));
    // 1 breath of the bellows is 2 bars long.
    else if (bar % 2 === 0) for (const n of [4, 5.9932]) tone("sawtooth", root * n * 1.003, t, s * 26, filterTo(held(songs, t, 0.035 * vel, s * 26, s * 6), 1500));
  }

  function march(i: number, t: number, s: number): void {
    const k = i % 16;
    if (k === 0 && fresh) {
      // On to the next part, right on the beat.
      step = i = Math.ceil(i / 128) * 128;
      fresh = false;
    }
    // Who comes in needs about 2 seconds. Who leaves is a little faster.
    for (const id of PLAYERS) {
      const d = wish[id] - playing[id];
      playing[id] += d * (d > 0 ? 0.09 : 0.13);
    }
    const p = playing;
    const all = Math.floor(i / 16);
    const bar = all % 8;
    const round = (Math.floor(all / 32) + manner.first) % 3;
    const part = MARCH.books[manner.book % 3]![round]![Math.floor(all / 8) % 4]!;
    const last = bar === 7;
    const loud = k % 4 === 0 ? 1 : 0.8;

    // They come first, so nobody takes their place when it is full.
    if (p.hot > 0.04) {
      const spoon = MARCH.spoons[bar % 4 === 3 ? 1 : 0]![k];
      if (k % 4 === 0) knock(STOMP, t, p.hot * (k % 8 ? 0.9 : 0.7));
      if (spoon !== ".") knock(SPOON, t, p.hot * (spoon === "X" ? 0.6 : 0.34));
    }
    const foot = MARCH.feet[bar % 4 === 3 ? 1 : 0]![k];
    if (foot === "X") knock(FOOT, t, p.feet * 0.88 * loud);
    else if (foot === "x") knock(TOE, t, p.feet * 0.46);
    // With a boss in the street the bass stands still under the tune.
    const root = p.boss > 0.5 ? ROOT.D! * (bar % 4 === 3 && k > 7 ? 1.0595 : 1) : ROOT[MARCH.chords[part]![bar]!]!;
    const low = MARCH.bass[last && p.drums > 0.3 ? "end" : part]![k]!;
    if (low !== "." && p.bass > 0.04 && fits(2, t)) sub(root * ABOVE[low]!, t, s * (part === "C" ? 3.4 : 1.5), 0.42 * p.bass * loud);
    const tom = MARCH.tom[last ? "end" : part]![k];
    if (tom !== ".") knock(TOM, t, p.drums * (tom === "X" ? 0.62 : 0.36));
    const rim = MARCH.rim[last ? "end" : part]![k];
    // The last bar of a part gets louder and louder.
    if (rim !== ".") knock(RIM, t, p.drums * (rim === "X" ? 0.46 : 0.2) * (last ? 0.45 + k / 24 : 1));
    if (k % 2 === 0 && part !== "C") knock(SHAKE, t, p.drums * (k % 4 === 2 ? 0.2 : 0.1));

    const small = MARCH.colors[manner.color][k];
    if (small && small !== ".") tint(small, bar, root, t, s);

    if (p.boss > 0.04) {
      const f = MARCH.horn[(bar % 4) * 16 + k];
      if (f && fits(2, t)) horn(f, t, s * (k === 0 ? 5.4 : k === 8 ? 3.6 : 1.8), 0.19 * p.boss);
      if (k === 8 && bar % 2) knock(ANVIL, t, 0.32 * p.boss);
    }
    if (p.lift > 0.04 && k % 2 === 0) elevator(i, t, s, p.lift);

    if (p.tune > 0.06) {
      const notes = MARCH.tunes[part];
      const at = bar * 16 + k;
      const f = notes?.[at];
      if (f && fits(2, t)) {
        // A tone lasts until the next one comes, but nobody has an endless bow.
        let n = 1;
        while (n < 7 && at + n < 128 && !notes[at + n]) n++;
        // The second round belongs to the reeds. In the third one they answer the fiddle.
        if (round === 1 || (round === 2 && bar % 4 > 1)) reed(f / 2, t, s * n * 0.92, 0.1 * p.tune * loud);
        else fiddle(f, t, s * n * 0.97, 0.5 * p.tune * loud);
      } else if (!notes && k % 2 === 0 && fits(1, t)) mouthHarp(t, MOUTHS[(k / 2 + bar * 3) % 8]!, 1.7 * p.tune, ROOT.D);
    }
    const string = MARCH.strum[part]![k]!;
    if (string !== "." && p.strings > 0.04 && fits(1, t)) pluck(root * STRINGS[Number(string)]!, t, 0.8 * p.strings * loud, songs, 0.3);
  }

  function pump(): void {
    if (!ctx || !on) return;
    if (next < now() - 0.2) next = now() + 0.05;
    singing = true;
    // The raid has much to draw. Its band looks further ahead, so a late picture makes no hole.
    while (next < now() + (track === "raid" ? 0.24 : 0.14)) {
      const bpm = track === "rented" ? RENTED.bpm * (1 - wear * 0.3) : track === "raid" ? manner.bpm : OWNED.bpm;
      const s = 60 / bpm / 4;
      if (track === "rented") rented(step, next, s);
      else if (track === "owned") owned(step, next, s);
      else if (track === "raid") march(step, next, s);
      step++;
      next += s;
    }
    singing = false;
  }

  function levels(): void {
    if (!ctx) return;
    windGain.gain.setTargetAtTime(track === "wind" ? 0.3 : track === "raid" ? 0.05 : 0.025, now(), 0.6);
  }

  // -------------------------------------------------------------- the sounds of the story

  const FX: Record<Sfx, (t: number, to: AudioNode, p: number) => void> = {
    // 2 notes that do not quite fit: a small horn that is proud of itself.
    toot: (t, to, p) => { for (const d of [0, 0.23]) { const g = held(filterTo(to, 900), t + d, 0.18, 0.14); for (const f of [233, 277]) tone("square", f * p, t + d, 0.14, g); } },
    servo: (t, to, p) => { tone("sawtooth", 90 * p, t, 0.7, held(filterTo(to, 500), t, 0.12, 0.7, 0.03), 150 * p); },
    clack: (t, to, p) => { tone("triangle", 240 * p, t, 0.03, env(to, t, 0.5, 0.002, 0.03)); burst(t, "bandpass", 1800 * p, 2, 0.02, 0.5, to); FX.place(t, gain(0.4, to), p); },
    // 3 balloons, 1 after the other. A lip that opens and shuts, more and more slowly, makes the joke.
    pfft: (t, to, p) => {
      for (const [d, k] of [[0, 1], [0.12, 0.86], [0.24, 1.17]] as const) {
        const lip = gain(0.5, held(to, t + d, 0.3, 0.9, 0.02));
        tone("square", 31 * k, t + d, 0.9, gain(0.5, lip.gain as unknown as AudioNode), 17 * k);
        tone("sawtooth", 110 * k * p, t + d, 0.9, lip, 62 * k * p);
        burst(t + d, "bandpass", 240 * p, 1, 0.9, 1, lip, 0.01);
      }
    },
    click: (t, to, p) => { burst(t, "bandpass", 2400 * p, 3, 0.018, 0.5, to); drum(t, 320 * p, 180, 0.03, 0.3, to); },
    tick: (t, to, p) => burst(t, "bandpass", 3600 * p, 6, 0.012, 0.35, to),
    deny: (t, to, p) => { for (const d of [0, 0.13]) { const g = env(to, t + d, 0.3, 0.004, 0.11); tone("square", 131 * p, t + d, 0.11, g); tone("square", 139 * p, t + d, 0.11, g); } },
    ready: (t, to, p) => { bell(659 * p, t, 0.3, to, 0.5); bell(988 * p, t + 0.09, 0.3, to, 0.8); },
    place: (t, to) => { drum(t, 120, 38, 0.32, 0.95, to); burst(t, "lowpass", 900, 0.6, 0.16, 0.6, to); burst(t + 0.1, "highpass", 3800, 0.6, 0.4, 0.13, to, 0.05); for (const c of [640, 987, 1480]) tone("square", c, t + 0.02, 0.08, env(to, t + 0.02, 0.05, 0.001, 0.08)); },
    bill: (t, to) => { bell(1319, t, 0.2, to, 0.1); bell(1047, t + 0.07, 0.2, to, 0.35); burst(t, "bandpass", 5200, 2, 0.05, 0.3, to); },
    crystal: (t, to, p) => bell(PLINK[Math.floor(Math.random() * PLINK.length)]! * p, t, 0.17, to, 0.8),
    suck: (t, to, p) => { const x = filter("bandpass", 500, 5); x.frequency.setValueAtTime(400 * p, t); x.frequency.exponentialRampToValueAtTime(2600 * p, t + 0.22); x.connect(env(to, t, 0.55, 0.08, 0.16)); noise(t, 0.26, x); },
    crash: (t, to) => { drum(t, 95, 24, 0.8, 1, to); burst(t, "lowpass", 2400, 0.5, 0.5, 0.95, to); for (let i = 0; i < 9; i++) bell(1500 + Math.random() * 4200, t + 0.05 + Math.random() * 0.5, 0.07, to, 0.25); },
    powerdown: (t, to) => { const x = filter("lowpass", 1800, 5); x.frequency.setValueAtTime(1800, t); x.frequency.exponentialRampToValueAtTime(70, t + 1.7); x.connect(env(to, t, 0.5, 0.01, 1.8)); tone("sawtooth", 392, t, 1.7, x, 24); tone("sawtooth", 262, t, 1.7, x, 18); },
    powerup: (t, to) => { const x = filter("lowpass", 200, 5); x.frequency.setValueAtTime(160, t); x.frequency.exponentialRampToValueAtTime(3200, t + 1.1); x.connect(env(to, t, 0.36, 0.7, 0.9)); tone("sawtooth", 41, t, 1.5, x, 165); tone("sawtooth", 62, t, 1.5, x, 247); for (const [i, n] of ["E4", "B4", "E5", "G5", "B5"].entries()) bell(hz(n), t + 0.95 + i * 0.05, 0.2, to, 1.6); },
    step: (t, to) => { drum(t, 82, 30, 0.42, 1, to); burst(t, "lowpass", 500, 0.8, 0.12, 0.7, to); burst(t + 0.03, "bandpass", 3300, 0.7, 0.22, 0.18, to, 0.02); },
    paper: (t, to, p) => { for (let i = 0; i < 5; i++) burst(t + i * 0.03 + Math.random() * 0.02, "bandpass", (2400 + Math.random() * 3600) * p, 1, 0.05, 0.28, to); },
    stamp: (t, to) => { drum(t, 210, 62, 0.13, 0.95, to); burst(t, "bandpass", 850, 1.2, 0.05, 0.9, to); burst(t + 0.16, "bandpass", 2600, 1.4, 0.05, 0.2, to); },
    hit: (t, to, p) => { drum(t, 260 * p, 80, 0.12, 0.7, to); burst(t, "bandpass", 1500 * p, 1, 0.07, 0.6, to); },
    bounce: (t, to, p) => { tone("triangle", 150 * p, t, 0.3, env(to, t, 0.5, 0.004, 0.75), 520 * p); burst(t, "bandpass", 700, 2, 0.05, 0.4, to); },
    whoosh: (t, to, p) => { const x = filter("bandpass", 300, 1.5); x.frequency.setValueAtTime(260 * p, t); x.frequency.exponentialRampToValueAtTime(1700 * p, t + 0.24); x.frequency.exponentialRampToValueAtTime(320 * p, t + 0.55); x.connect(env(to, t, 0.6, 0.2, 0.35)); noise(t, 0.6, x); },
    no: (t, to, p) => {
      const a = filter("bandpass", 280, 3);
      a.frequency.setValueAtTime(250, t);
      a.frequency.exponentialRampToValueAtTime(520, t + 0.07);
      a.frequency.exponentialRampToValueAtTime(390, t + 0.24);
      const b = filter("bandpass", 900, 5);
      b.frequency.setValueAtTime(1100, t);
      b.frequency.exponentialRampToValueAtTime(820, t + 0.2);
      const e = env(to, t, 0.62, 0.02, 0.27);
      a.connect(e);
      b.connect(gain(0.45, e));
      for (const [f, k] of [[196, 1], [197.7, 1], [98, 0.6]] as const) {
        const g = gain(k * 0.6);
        g.connect(a);
        g.connect(b);
        tone("sawtooth", f * p, t, 0.28, g, f * p * 0.8);
      }
      drum(t, 170 * p, 60, 0.1, 0.35, to);
    },
    door: (t, to) => { for (const d of [0, 0.17, 0.34]) { drum(t + d, 180, 78, 0.09, 0.85, to); burst(t + d, "bandpass", 620, 2, 0.04, 0.8, to); } },
  };
  function filterTo(to: AudioNode, f: number): AudioNode {
    const x = filter("lowpass", f);
    x.connect(to);
    return x;
  }
  /** Measured, as the ear hears it: with these numbers nothing is 2 times as loud as the middle of the others. */
  const LOUDER: Partial<Record<Sfx, number>> = {
    tick: 4, suck: 5, paper: 3, click: 2.4, servo: 2, whoosh: 1.6, bill: 1.3, crystal: 1.2, ready: 0.9, pfft: 0.9, crash: 0.85, toot: 0.8, powerup: 0.75,
    powerdown: 0.65,
  };
  const lastPlayed = new Map<Sfx, number>();

  // -------------------------------------------------------------- the sounds of the raid

  /** A sound that is ready, and the factor that makes it as loud as the others. */
  interface Take {
    sound: AudioBuffer;
    loud: number;
  }
  const baked = new Map<Recipe, Take[]>();
  const known = new Set<Recipe>();
  const waiting: Recipe[] = [];
  let baking = false;
  /** What plays now, the oldest first. */
  const rings: { r: Recipe; from: number; end: number; ring: Ring }[] = [];
  const lastShot = new Map<Recipe, number>();
  const lastTake = new Map<Recipe, number>();
  /** How far the song has stepped back, and until when. */
  let deep = 0;
  let deepUntil = 0;

  const kit: Kit = {
    tone, noise, env, held, drum, burst, filter, gain, shaper, hz,
    // Above 5 kHz a clear tone hurts, and nobody needs it.
    bell: (f, t, vel, to, dur) => bell(f, t, vel, to, dur, 5000),
    pluck(f, t, vel, to, dur) {
      const x = filter("highpass", 90);
      x.connect(filterTo(to, 4000));
      pluck(f, t, vel, x, dur);
    },
    move(to, from, side, t, dur) {
      const p = ctx!.createStereoPanner();
      p.pan.setValueAtTime(from, t);
      p.pan.linearRampToValueAtTime(side, t + dur);
      p.connect(to);
      return p;
    },
    hall(to, wet) {
      const n = gain(1, to);
      const c = ctx!.createConvolver();
      c.buffer = walls;
      n.connect(c).connect(gain(wet, to));
      return n;
    },
  };

  /** How loud the loudest fifth of a second is, and the highest point. Very low tones count less, because small speakers cannot play them. */
  function weigh(b: AudioBuffer): { loud: number; peak: number } {
    const n = Math.round(b.sampleRate / 100);
    const blocks = new Float32Array(Math.ceil(b.length / n));
    const a = Math.exp((-2 * Math.PI * 140) / b.sampleRate);
    let peak = 0;
    for (let c = 0; c < b.numberOfChannels; c++) {
      const d = b.getChannelData(c);
      let y = 0;
      let was = 0;
      for (let i = 0; i < d.length; i++) {
        const x = d[i]!;
        y = a * (y + x - was);
        was = x;
        peak = Math.max(peak, Math.abs(x));
        blocks[Math.floor(i / n)]! += (y * y) / b.numberOfChannels / n;
      }
    }
    let sum = 0;
    let most = 0;
    for (let i = 0; i < blocks.length; i++) {
      sum += blocks[i]! - (blocks[i - 20] ?? 0);
      most = Math.max(most, sum);
    }
    return { loud: Math.sqrt(most / 20), peak };
  }
  /** Plays the recipes that wait, each one alone and without a listener. It is much faster than real time, and beside the game. */
  async function bake(): Promise<void> {
    if (baking) return;
    baking = true;
    while (ctx && waiting.length) {
      const r = waiting.shift()!;
      const takes: Take[] = [];
      for (let n = 0; ctx && n < (r.takes ?? 1); n++) {
        try {
          const live: AudioContext = ctx;
          const sr = live.sampleRate;
          const off = new OfflineAudioContext(r.wide ? 2 : 1, Math.ceil(r.secs * sr), sr);
          // The instruments play in `ctx`. For a moment that is the secret one. Nothing waits in here, so nobody notices.
          ctx = off as unknown as AudioContext;
          sketch = true;
          try {
            const end = gain(1, off.destination);
            // Also a tail that is too long ends softly.
            end.gain.setValueAtTime(1, r.secs - 0.03);
            end.gain.linearRampToValueAtTime(0, r.secs - 0.003);
            r.make(kit, end, n);
          } finally {
            ctx = live;
            sketch = false;
          }
          const sound = await off.startRendering();
          const { loud, peak } = weigh(sound);
          if (loud > 0) takes.push({ sound, loud: Math.min(0.15 / loud, 0.95 / peak) * Math.pow(10, (r.db ?? 0) / 20) });
        } catch (e) {
          // 1 sound less. The game goes on.
          console.warn("no sound", e);
        }
      }
      if (takes.length) baked.set(r, takes);
    }
    baking = false;
  }
  /** With the recipes many more things ring at the same time. 1 decibel less, and no peak comes near the edge. */
  const lower = (): void => void (known.size && (lid.gain.value = 0.89));
  function load(list: readonly Recipe[]): void {
    for (const r of list) {
      if (known.has(r)) continue;
      known.add(r);
      waiting.push(r);
    }
    if (!ctx) return;
    lower();
    void bake();
  }
  function shot(r: Recipe, o: ShotOptions): Ring | null {
    if (!ctx || !on || ctx.state !== "running") return null;
    const all = baked.get(r);
    if (!all) return null;
    const t = now();
    const from = t + 0.004 + (o.wait ?? 0);
    const rank = r.rank ?? 1;
    if (from - (lastShot.get(r) ?? -9) < (r.gap ?? 0.05)) return null;
    for (let i = rings.length - 1; i >= 0; i--) if (rings[i]!.end <= t) rings.splice(i, 1);
    let same = 0;
    let soon = 0;
    for (const x of rings) {
      if (x.r === r) same++;
      if (Math.abs(x.from - from) < 0.1) soon++;
    }
    // In 1 tenth of a second the ear can hold about 5 things apart. What matters more may still come in.
    if (soon >= [4, 5, 7, 10][rank]!) return null;
    const full = busy(ringing, t);
    // Whoever has to go still fades for a moment. What matters most does not wait for that.
    if (full > VOICES.shots + (rank === 3 ? VOICES.fading : 0)) return null;
    const give = (x: (typeof rings)[number] | undefined): boolean => {
      if (!x) return false;
      x.ring.stop(0.03);
      rings.splice(rings.indexOf(x), 1);
      return true;
    };
    // Too full? Then the oldest of those that matter least ends.
    if (full >= VOICES.shots) {
      let least: (typeof rings)[number] | undefined;
      for (const x of rings) if ((x.r.rank ?? 1) <= rank && (!least || (x.r.rank ?? 1) < (least.r.rank ?? 1))) least = x;
      if (!give(least)) return null;
    } else if (same >= (r.most ?? 3)) give(rings.find((x) => x.r === r));
    let n = o.take ?? Math.floor(Math.random() * all.length);
    // Never the same one 2 times in a row.
    if (o.take === undefined && n === lastTake.get(r)) n++;
    n %= all.length;
    lastTake.set(r, n);
    lastShot.set(r, from);
    const { sound, loud } = all[n]!;
    const g = gain(loud * (o.gain ?? 1), o.pan ? panned(effects, o.pan) : effects);
    const s = ctx.createBufferSource();
    s.buffer = sound;
    s.connect(g);
    s.start(from);
    const end = from + sound.duration;
    run(s, end);
    const ring: Ring = {
      stop(fade = 0.06) {
        const at = ctx ? now() : end;
        if (at >= end || !ringing.has(s)) return;
        ringing.set(s, Math.min(end, at + fade));
        g.gain.setTargetAtTime(0, at, fade / 5);
        s.stop(at + fade);
      },
    };
    rings.push({ r, from, end, ring });
    return ring;
  }

  /** Lets the browser play, or not. It may say no until somebody touches the page, and a phone call stops everything.
   *  asked: he has just pressed the button. That counts in a pause too. */
  async function wake(asked = false): Promise<void> {
    if (!ctx || !wanted) return;
    try {
      await (silent ? ctx.suspend() : ctx.resume());
    } catch {
      return;
    }
    if (!wanted || on || (silent && !asked)) return;
    on = true;
    step = 0;
    next = now() + 0.08;
    master.gain.setTargetAtTime(LOUD.all, now(), 0.15);
    levels();
    if (!timer) timer = window.setInterval(pump, 30);
  }

  return {
    get on() {
      return on;
    },
    get still() {
      return silent;
    },
    async enable() {
      wanted = true;
      if (session) session.type = "playback";
      if (!ctx) {
        open();
        void bake();
        for (const e of ["pointerdown", "pointerup", "keydown"])
          addEventListener(e, () => void (!silent && ctx!.state !== "running" && wake()), { capture: true, signal: gone.signal });
      }
      await wake(true);
    },
    disable() {
      wanted = on = false;
      if (session) session.type = "auto";
      if (ctx) cut(master, 0, ringing, tune);
      rings.length = 0;
      clearInterval(timer);
      timer = 0;
      // Nobody listens, so the phone does not have to calculate.
      setTimeout(() => !wanted && void ctx?.suspend(), 200);
    },
    music(t) {
      if (t === track) return;
      track = t;
      step = 0;
      Object.assign(playing, SILENT);
      if (t === "raid") load(DRUMS);
      if (!ctx) return;
      cut(songs, LOUD.songs, tune);
      next = now() + 0.08;
      levels();
    },
    intensity: (l) => void (level = l),
    worn(k) {
      wear = Math.max(0, Math.min(1, k));
    },
    play(name, o = {}) {
      if (!ctx || !on || ctx.state !== "running") return;
      const t = now();
      if (track === "raid" && busy(ringing, t) >= VOICES.shots) return;
      // The same sound 2 times in the same moment is only louder, not better.
      if (t - (lastPlayed.get(name) ?? -1) < 0.04) return;
      lastPlayed.set(name, t);
      FX[name](t + 0.005, gain((o.gain ?? 1) * (LOUDER[name] ?? 1), o.pan ? panned(effects, o.pan) : effects), o.pitch ?? 1);
    },
    load,
    shot: (r, o = {}) => shot(r, o),
    band: (b) => void Object.assign(wish, b),
    turn: () => void (fresh = true),
    manner: (m) => void (manner = m),
    duck(depth, seconds) {
      if (!ctx || !on) return;
      const t = now();
      // A small one does not end a big one.
      if (t < deepUntil && depth < deep) return;
      deep = depth;
      deepUntil = t + seconds;
      dip.gain.cancelScheduledValues(t);
      dip.gain.setTargetAtTime(1 - depth, t, 0.02);
      dip.gain.setTargetAtTime(1, t + seconds, 0.22);
    },
    suspend(yes) {
      silent = yes;
      void wake();
    },
    reset() {
      track = "none";
      level = 1;
      wear = 0;
      if (!ctx) return;
      cut(master, on ? LOUD.all : 0, ringing, tune);
      rings.length = 0;
      deep = 0;
      dip.gain.cancelScheduledValues(now());
      dip.gain.setTargetAtTime(1, now(), 0.02);
      levels();
    },
    dispose() {
      this.disable();
      gone.abort();
      const old = ctx;
      ctx = null;
      // The last sound still ends softly.
      setTimeout(() => void old?.close(), 300);
    },
  };
}
