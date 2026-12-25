// What the parts of the raid owe each other. The rules (sim.ts) know nobody. index.ts holds the threads:
//   finger -> touch.ts -> index.ts -> Raid.do()      (and the recorder writes it down)
//   Raid.step() -> news -> view, hud, sound
//   each picture -> view.draw, hud.draw, sound.draw
import type { Object3D, Vector3 } from "three";
import type { Insets } from "../stage";
import type { Raid } from "./sim.ts";
import type { CardId, Foe, FoeKind, News, SeatId, ThingId } from "./types.ts";

// ---------------------------------------------------------------- units.ts: the models

/** How a foe looks right now. The view fills it in, the model shows it. */
export interface UnitPose {
  /** Meters per second over the ground. Wheels and feet follow it. */
  speed: number;
  /** 0 = stands still for a moment (an outage, a vote, the cat), 1 = awake. */
  awake: number;
  /** 0 to 1: it works (bills, eats, steals). For bosses: the weak spot is open. */
  act: number;
  /** 1 = whole, 0 = beaten. Models may show wear. */
  health: number;
  /** Seconds since the last hit. Below 0.12 it is squashed and bright. */
  hit: number;
  /** It carries something and runs. */
  flee: boolean;
  /** A phisher without its mask, a truck that renewed itself. */
  bare: boolean;
}
/** A text for a key of words.ts. */
export type Speak = (key: string, values?: Record<string, string | number>) => string;
/** 1 model for 1 foe. Cookies, trackers and boxes are many: they come from a Swarm instead. */
export interface Unit {
  root: Object3D;
  /** Where a bar, a word or a carried thing belongs, in meters above the ground. */
  height: number;
  /** For fingers and shadows. */
  radius: number;
  pose(t: number, dt: number, p: UnitPose): void;
  /** The place of the weak spot (bosses). It writes into `out`. */
  weak?(out: Vector3): Vector3;
}
/** Many of the same kind, drawn with 1 call per material. */
export interface Swarm {
  root: Object3D;
  height: number;
  radius: number;
  /** Before the first `set` of a picture. */
  begin(): void;
  /** turn = angle around y. squash: 1 = normal, less = flat. glow: 0 to 1, right after a hit. */
  set(x: number, y: number, z: number, turn: number, t: number, id: number, p: UnitPose): void;
  /** After the last one. */
  end(): void;
}
export type SwarmKind = "cookie" | "tracker" | "box";
export type BigKind = Exclude<FoeKind, SwarmKind>;
export interface Units {
  /** A new model, or one that somebody has given back. */
  take(kind: BigKind): Unit;
  give(kind: BigKind, u: Unit): void;
  swarm: Record<SwarmKind, Swarm>;
  /** A small model of a thing that they carry away, about 0.7 m high. */
  thing(id: ThingId): Object3D;
  gnome(): Object3D;
  /** 1 mesh of each material, for the warm-up. Without it a phone stands still when the first one appears. */
  samples(): Object3D[];
}

// ---------------------------------------------------------------- view.ts: the picture

export interface Under {
  /** The point on the ground. */
  x: number;
  z: number;
  /** The id of a foe, or 0. */
  foe: number;
  seat: SeatId | null;
  lot: number | null;
  crystal: number | null;
  cat: boolean;
  rented: boolean;
}
export interface RaidView {
  /** k = 0 to 1: where between the last step and this one the picture is. */
  draw(g: Raid, k: number, t: number, dt: number): void;
  news(n: News, g: Raid): void;
  /** What lies under a finger. Pixels of the canvas. A finger is big: the nearest thing within 26 px counts. */
  under(x: number, y: number, g: Raid): Under;
  /** The player wants to put this seat down. All free places glow. lot = the one under the finger. */
  aim(seat: SeatId | null, lot: number | null, g: Raid): void;
  /**
   * How fast the time runs now: 1 = normal, 0 = it stands still for some hundredths after a big hit, 0.3 = slow motion
   * when a boss falls. index.ts reads it for each picture. Always 1 with `calm`.
   */
  readonly tempo: number;
  /** Where something stands on the screen, in pixels. For words of the hud. */
  screen(x: number, y: number, z: number): { x: number; y: number };
  /** For this run nobody plays: the camera stands low in the street. */
  low(): void;
  /** Everything of the last run is gone. */
  reset(): void;
  /** 1 mesh of each material that the raid can show. The warm-up needs them. */
  samples(): Object3D[];
}

// ---------------------------------------------------------------- hud.ts: the buttons and the words

export interface Rival {
  /** "RED FOX 42", or "YOU" for your own best run, or the word for a rank. */
  name: string;
  score: number;
  /** The score after each wave. For the race. */
  splits: readonly number[];
  /** Nobody is in front of him any more. So the next rank is his goal. */
  rank?: boolean;
  /** This is the friend who has dared him. */
  dare?: boolean;
  /** His own best run of another night. Nobody of tonight is in front of him any more. */
  old?: boolean;
}
export interface Face {
  x: number;
  y: number;
  r: number;
}
export interface HudState {
  /** The seat that waits for a place. */
  aim: SeatId | null;
  sound: boolean;
  /** "Take your time": they wait until he says BRING IT, and a wave runs slower. */
  slow: boolean;
  /** The last thing that he has touched was a key. Then the texts name keys. */
  keys: boolean;
  /** The very first raid of this visitor. The buttons explain themselves. */
  first: boolean;
  paused: boolean;
  /** Who is next. null = nobody is better today. */
  rival: Rival | null;
  /** The server has answered. Without it he can lead only the bots. */
  live: boolean;
  /** The raid of another day. He can lead it, but he does not lead tonight. */
  shut?: boolean;
  /** The best score of this player, before this run. */
  best: number;
  /** The thief who is his alone, in pixels, and the number of the thing that he carries. late: he is nearly gone. */
  chase?: { x: number; y: number; thing: number; late: boolean } | null;
  /** The face of The Cloud, in pixels. The score turns pale while it lies over it: nobody can hit what he cannot see. */
  face?: Face | null;
}
export interface HudEvents {
  /** A card of a seat: "I want to place it", or "make it stronger". Again = never mind. */
  card(seat: SeatId): void;
  vote(): void;
  call(): void;
  /** BRING MORE: 2 times the thieves, and all their points go into the pig too. Works when raid.canMore. */
  more(): void;
  pick(i: number): void;
  rent(): void;
  cancel(): void;
  jar(): void;
  /** He ends the raid. On the 3 cards after a sunrise this is GO HOME: his score counts raid.homeTimes times. */
  stop(): void;
  pause(yes: boolean): void;
  sound(): void;
  /** "Take your time", on or off. */
  slow(): void;
  again(): void;
  /** Without a score there is nothing to show: back to the first page. */
  leave(): void;
}
/** What somebody can press at a moment when it does not work. */
export type Refused = SeatId | "vote" | "jar";
export interface RaidHud {
  root: HTMLElement;
  /** The 3 cards lie there, and a press on them counts. */
  readonly cards: boolean;
  /** He reads now what a card does. Nobody calls the thieves in that moment. */
  readonly reads?: boolean;
  /** Each picture. It writes to the page only what has changed. */
  draw(g: Raid, s: HudState, dt: number): void;
  /** at = where it happened, in pixels, or null. */
  news(n: News, g: Raid, at: { x: number; y: number } | null): void;
  /** The free part of the screen for the picture. */
  insets(): Insets;
  /** He has more points than this one now. next = who is in front of him now. A rank or null: he leads, and nobody but himself is left. */
  passed(who: Rival, next: Rival | null): void;
  /** He has pressed this, and it does not work now. The button shakes and says why. */
  refuse(what: Refused): void;
  /** 1 calm line at the lower edge, also for a screen reader. */
  say(text: string, seconds?: number): void;
  show(yes: boolean): void;
  reset(): void;
}

// ---------------------------------------------------------------- sound.ts

/** Sounds that are no news of the rules. pass: he is in front of the next one. lead: in front of all. deny: that does not work now. ready: the vote is full. */
export type Cue = "pass" | "lead" | "deny" | "ready";
export interface RaidSound {
  /** pan = -1 (left) to 1 (right). */
  news(n: News, g: Raid, pan: number): void;
  cue(k: Cue): void;
  /** The music follows the danger. */
  draw(g: Raid, dt: number): void;
  reset(): void;
}

// ---------------------------------------------------------------- end.ts and board.ts: the race

/** Who can take a thing. cat = the coffee, rent = the bill of the rented turret. */
export type Taker = FoeKind | "cat" | "rent";
export interface Result {
  day: string;
  seed: number;
  score: number;
  wave: number;
  /** Sunrises that he has seen. */
  dawns: number;
  splits: number[];
  /** The run as a text. See replay.ts. */
  log: string;
  feats: string[];
  /** Why it ended. home = after a sunrise, with a bonus. stop = in the middle of a night. empty = they got it all. */
  why: "empty" | "stop" | "home";
  /** Things that were at home at the end. */
  left: number;
  /** What GO HOME has made of the points: so many times, and so many points more. They are in `score` already. */
  times: number;
  bonus: number;
  /** So many points came out of the pig. They are in `score` already. */
  pig: number;
  /** The best that GO HOME has offered him, and after which wave. He did not take it. null = he never had the choice, or he has more now. */
  missed: { score: number; wave: number } | null;
  /** What the free turret has cost him: crystals, and things. */
  rent: number;
  rentTook: number;
  /** 1 letter for each wave: o = nothing was stolen, s = something was, x = they got it all in this one. */
  marks: string;
  /** Who took the most things in the last wave. Only when they got it all. */
  cause: { kind: Taker; n: number } | null;
}
/** What your best run on this computer needs of a result. */
export type Points = Pick<Result, "day" | "score" | "wave" | "splits">;
export interface Row {
  /** Place on the board, 1 = best. */
  n: number;
  name: string;
  score: number;
  wave: number;
  /** This is the player. */
  me?: boolean;
  /** Made of code. We always say so. */
  bot?: boolean;
  splits: readonly number[];
}
export interface Board {
  day: string;
  rows: Row[];
  /** How many people played today. */
  players: number;
  /** false = no network: only bots and your own best. */
  live: boolean;
}

/** Somebody has sent a link: "beat this". Everything stands in the link itself, no server keeps it. */
export interface Dare {
  name: string;
  day: string;
  seed: number;
  score: number;
  splits: number[];
}
export interface BoardClient {
  /** What we know now. Before the first answer: bots and your own best. */
  readonly board: Board;
  /** Asks the server for the board of this day. Never throws: without a network the bots stay. */
  load(day: string): Promise<Board>;
  /** The next one in front of this score: somebody of the board, the friend who dared you, your own best run, the next rank. null = nobody. */
  rival(score: number, dare: Dare | null): Rival | null;
  /** The server plays the run again. Then it stands on the board. taken: this name is of somebody else tonight. early: the run was too short. */
  send(r: Result, name: string): Promise<{ ok: boolean; place: number; players: number; why?: "taken" | "early" | "many" }>;
  /** Takes all rows of this browser off the board, of tonight and of the nights that it remembers. false = the server did not answer. */
  off(): Promise<boolean>;
  /** Your best run of this day, on this computer only (localStorage). 0 = none. */
  best(day: string): number;
  /** Keeps it if it is better. true = a new record. */
  keep(r: Points): boolean;
  /** Your name on the board, on this computer only. */
  name: string;
}
export interface EndOptions {
  /** The best score before this run. */
  best: number;
  board: BoardClient;
  dare: Dare | null;
  calm: boolean;
  again(): void;
  /** This was the raid of another day, and somebody had sent him. Now he can play the one of tonight. null = it was the one of tonight. */
  tonight: (() => void) | null;
  facts(): void;
  /** He clicks beside it, or presses Escape: back to the first page. */
  leave(): void;
}
/** The end card. It stands over the picture, and the picture goes on behind it. */
export interface End {
  root: HTMLElement;
  /** The free part of the screen for the picture. */
  insets(): Insets;
  close(): void;
}

export type { CardId, Foe };
