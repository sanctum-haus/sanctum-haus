// Every number of the raid. Distances in meters, times in seconds. Who changes a number here changes RULES too:
// the board plays old runs again, and they must give the old score.
import type { CardId, FoeKind, LaneId, SeatId, TwistId, XZ } from "./types.ts";

/** The number of these rules. Runs with another number stand on another board. */
export const RULES = 2;

export const WAVES_PER_NIGHT = 10;
/** The third sunrise is the end of the raid. Who sees it goes home by himself. */
export const LAST_WAVE = 3 * WAVES_PER_NIGHT;

/** The way of the feet. The last point is the door, the garden, or the other end of the street. */
export const LANES: Record<LaneId, readonly XZ[]> = {
  west: [[-23, 16.3], [-0.2, 16.3], [1.5, 14.6], [1.5, 2.9]],
  east: [[23.5, 15.8], [3.2, 15.8], [1.5, 14.2], [1.5, 2.9]],
  // Over the fence and across the yard, between the seats.
  fence: [[23.5, 14.7], [13.2, 14.7], [11.9, 11.8], [7.5, 8.4], [4.4, 6.7], [1.7, 3]],
  garden: [[-23, 14.9], [-12.8, 14.9], [-11.4, 11.6], [-9.7, 8.6]],
  sky: [[24, 5.4], [-24, 5.4]],
};
/** Where a truck stands with its bill: in front of the gate. Meters on its lane. */
export const GATE_Z = 12.6;
/** Everybody comes and goes here, so far from the middle: just outside of the picture. */
export const EDGE = 15;
export const DOOR: XZ = [1.5, 2.9];
/** The rented turret stands here, between the garden and the gate. */
export const RENTED: XZ = [-6.4, 10.4];

export interface FoeNumbers {
  hp: number;
  speed: number;
  /** Points without the combo, and crystals for the haus. */
  points: number;
  pay: number;
  /** How far 1 push moves it: 1 = as told, 0 = never. */
  push: number;
  /** Things that it takes at the door in the first night. In the second one it brings a second bag, and so on. */
  takes: number;
}
export const FOES: Record<FoeKind, FoeNumbers> = {
  cookie: { hp: 7, speed: 3, points: 10, pay: 2, push: 1.4, takes: 0 },
  tracker: { hp: 26, speed: 3.5, points: 50, pay: 9, push: 1, takes: 1 },
  truck: { hp: 110, speed: 2.6, points: 120, pay: 26, push: 0.6, takes: 0 },
  harvester: { hp: 160, speed: 2.6, points: 150, pay: 30, push: 0.5, takes: 0 },
  blimp: { hp: 90, speed: 2, points: 130, pay: 26, push: 0, takes: 0 },
  phisher: { hp: 60, speed: 2.4, points: 200, pay: 30, push: 0.8, takes: 2 },
  friend: { hp: 1, speed: 2.4, points: 0, pay: 0, push: 0, takes: 0 },
  hiker: { hp: 150, speed: 2.4, points: 180, pay: 34, push: 0.4, takes: 1 },
  box: { hp: 1, speed: 2.7, points: 30, pay: 0, push: 0, takes: 0 },
  terms: { hp: 2200, speed: 1.15, points: 2000, pay: 250, push: 0.12, takes: 0 },
  cloud: { hp: 7000, speed: 0, points: 5000, pay: 500, push: 0, takes: 0 },
};
/** Everybody gets stronger with each wave. The council has an end, this has none. */
export const GROW = [1.46, 1.5] as const;
export const grow = (wave: number): number => {
  let k = 1;
  for (let i = 1; i < wave; i++) k *= i < WAVES_PER_NIGHT ? GROW[0] : GROW[1];
  return k;
};
/** After the first sunrise more of them come, too. */
export const crowd = (wave: number): number => 1 + 0.12 * Math.max(0, wave - WAVES_PER_NIGHT);
/** Cookies stay cookies: 1 good NO breaks them, always. */
export const growCookie = (wave: number): number => 1 + 0.1 * (wave - 1);
/** Bosses have their own size. It grows only with the nights. */
export const growBoss = (wave: number): number => {
  let k = 1;
  for (let i = 0; i < Math.floor((wave - 1) / WAVES_PER_NIGHT); i++) k *= 16;
  return k;
};
/** Their feet get faster too, a little. */
export const hasten = (wave: number): number => 1 + 0.015 * (wave - 1) + 0.04 * Math.max(0, wave - WAVES_PER_NIGHT);
/** After the sunrise the cat and the robot need longer and longer naps. Without this, a run could go on for ever. */
export const nap = (wave: number): number => {
  let k = 1;
  for (let i = WAVES_PER_NIGHT; i < wave; i++) k *= i < 2 * WAVES_PER_NIGHT ? 1.12 : 1.35;
  return k;
};
/** Nobody plays longer. Who still has a thing at home then keeps the haus. */
export const LONGEST = 30 * 60;
/** Who holds out longer gets more for each of them. */
export const worth = (wave: number): number => 1 + 0.1 * (wave - 1);
/** Your voice and the seats reach to here on both sides. A phone and a big screen show the same piece of the street. */
export const VOICE = 14;

export const NO = {
  power: 9,
  /** The council stands behind you: each level of a seat makes your NO heavier. */
  perLevel: 0.8,
  reach: 1.7,
  breath: 6,
  /** Seconds until 1 breath is back. */
  back: 0.55,
  wipe: { power: 0.45, reach: 1.25, cost: 0.34 },
  weak: 3,
  push: 0.7,
  /** Who stands beside the one that you mean gets so much of it. Cookies always get all. */
  beside: 0.35,
  /** Seconds in which nobody can push the same one again. */
  firm: 1.6,
  /** What you stop with your own finger counts so many times. */
  hand: 2,
  /** A NO is never small: it takes this part of anybody, also in wave 20. A boss notices less. */
  least: 0.03,
  leastBoss: 0.004,
} as const;

export interface SeatNumbers {
  /** For level 1, 2 and 3. */
  power: readonly [number, number, number];
  every: number;
  range: number;
}
export const SEAT: Record<SeatId, SeatNumbers> = {
  // 1 heavy NO, and a push. At level 3 it hits all that stand close together.
  windu: { power: [34, 62, 110], every: 1.5, range: 8 },
  // Many small ones. At level 3 a robot brings things back that are gone.
  quigon: { power: [5, 9, 16], every: 0.3, range: 7 },
  // Money: 2.5 times as strong against trucks, harvesters and price hikes. Nobody renews himself.
  mundi: { power: [14, 26, 46], every: 0.8, range: 8 },
  // Slows everybody down. At level 3, 1 thing comes back after each wave.
  cilghal: { power: [4, 7, 12], every: 0.8, range: 6.5 },
  // Remembers everybody: they take more from all. Sees through phishers.
  jocasta: { power: [10, 18, 32], every: 0.9, range: 8.5 },
  // Reaches the whole street and the sky, and hits a group.
  mothma: { power: [40, 75, 130], every: 2.6, range: 16 },
  // His word jumps from one to the next. Seats beside him speak faster.
  yoda: { power: [12, 22, 38], every: 1, range: 8 },
};
export const SPECIAL = {
  windu: { push: [1, 1.5, 2] as const, splash: 2 },
  quigon: { robot: 20 },
  mundi: { times: 2.5, tip: [0.4, 0.7, 1] as const },
  cilghal: { pace: [0.72, 0.62, 0.52] as const, gold: 0.03, least: 0.4 },
  jocasta: { mark: [1.25, 1.4, 1.6] as const },
  mothma: { splash: 2.4, beside: 0.6, air: 2 },
  yoda: { jumps: [3, 4, 6] as const, hop: 4.5, near: 5.6, faster: [1.2, 1.3, 1.4] as const },
  /** Each level reaches so much further. */
  range: 0.5,
} as const;

export const PRICE = {
  seat: 100,
  /** Each seat that you have makes the next one so much dearer. */
  more: 25,
  up: [130, 260] as const,
  /** After level 3 a seat turns golden, as often as you can pay for it. Each time on the same seat is dearer. */
  gold: 400,
  moreGold: 200,
  /** A backup. Each one that you have needed makes the next one 2 times as dear. */
  jar: 150,
  /** The rented turret, wave after wave. FREE is only the first word. */
  rent: [0, 40, 80, 160, 320, 640] as const,
};
/** Each time in gold makes a seat so much stronger. */
export const GOLD = 0.5;
export const START = 150;
/**
 * Each night 1 seat has the chair: its price is half. And 1 seat is away until this wave. So the best plan of yesterday is
 * not the best plan of tonight.
 */
export const CHAIR = { price: 0.5, away: 5 } as const;

export const GARDEN = {
  spots: 8,
  first: 4,
  every: 3,
  sled: 4,
  bySled: 7,
  byHand: 10,
} as const;

export const COMBO = {
  /** Seconds without a hit until half of it is gone. */
  wait: 2.5,
  steps: [[6, 2], [15, 3], [28, 4], [45, 5], [70, 6], [100, 8], [140, 10]] as const,
} as const;

export const VOTE = {
  need: 700,
  perWave: 120,
  base: 60,
  perLevel: 30,
  all: 1.5,
  push: 2.5,
  stun: 1.2,
} as const;

export const DOORSTEP = {
  /** Seconds until a thief has his thing. */
  grab: 1,
  /** With a thing in his hands he runs a little faster. */
  flee: 1.12,
  /** Nothing left at home: so many seconds to get 1 thing back. */
  last: 10,
  bill: { every: 1.5, crystals: 12, times: 8 },
  eat: { every: 0.9, most: 6, seconds: 11 },
  /** A cookie or a box that gets in costs crystals. */
  bite: { cookie: 5, box: 20 },
  /** Who saves a thing in the last meters before the edge gets much more. */
  late: 6,
} as const;
/**
 * In wave 2 one of them has waited in the snow beside the door. So he has a thing before anybody can stop him, and the council
 * leaves him to you: everybody learns the chase in the first minute. 2 good NOs are enough.
 */
export const HIDER = { wave: 2, at: 2.5, hp: 19 } as const;

export const BOSS = {
  terms: { boxes: 5, count: 4, take: 3, open: 7, stay: 2 },
  /** turn: so far from the middle he flies back, or a phone shows only half of his face. plugs: he hangs on 3 cables. reboot: seconds that he needs after each of them, and he is not in a good mood. */
  cloud: { plugs: 3, reboot: 5, act: 6.5, cookies: 9, open: 6, stay: 3, take: 7, angry: 70, bolt: 3, x0: 17, turn: 10.5, z: 13.6, y: 8.5, speed: 1.7 },
} as const;

export const RENT = { every: 0.4, power: 30, range: 11, stun: 2.5, traitor: 4 } as const;
export const OUTAGE = { at: 8, seconds: 8, times: 2 } as const;
/** The cat sits on the mug, and then she does what cats do. Each tap makes her wait a little, and after 5 she jumps down. */
export const CAT = { at: 7, wait: 4.5, pet: 0.8, pets: 5, points: 50, wet: 8, dry: 2, drowned: 3 } as const;
/** So many things come back out of the backup. It opens when the coffee falls, or when nothing is left at home. */
export const JAR = { back: 3 } as const;
/** The house cat, 1 or 2 cards: seconds between 2 thieves. */
export const HOUSE_CAT = [11, 7] as const;
export const ADS = { taps: 2, seconds: 9 } as const;
export const FRIEND = { crystals: 80, hurt: 300 } as const;
export const BREAK = { first: 12, usual: 5, early: 15 } as const;
/**
 * He asks for more: 2 times as many of them, a bigger boss, and all points of this wave go into the pig too. He may ask again and
 * again, and the pig grows. When 1 thing is gone for good, the pig is gone too. Not in the first waves.
 */
export const MORE = { from: 3, crowd: 2, boss: 1.5 } as const;
/** Points for a wave that is over: for each thing at home, and more when nothing was stolen. */
export const CLEAR = { perThing: 10, perfect: 100 } as const;
/**
 * home: who goes home after a sunrise gets this part of his score for each thing that is still his. 10 things = 2 times the score.
 * After the second sunrise each thing counts 2 times. So what you own is what your night is worth.
 */
export const DAWN = { points: 5000, perThing: 500, back: 2, owner: 0.1, home: 0.1 } as const;
export const SAVE = { points: 60, late: 300 } as const;
export const SPOTTED = 150;

export interface Card {
  id: CardId;
  /** So many of the same card count. */
  most: number;
  /** 1 = often, less = seldom. */
  weight: number;
}
export const CARDS: readonly Card[] = [
  { id: "loud", most: 3, weight: 1 },
  { id: "wide", most: 2, weight: 0.8 },
  { id: "breath", most: 3, weight: 1 },
  { id: "echo", most: 1, weight: 0.5 },
  { id: "streak", most: 2, weight: 0.8 },
  { id: "quorum", most: 2, weight: 0.8 },
  { id: "table", most: 2, weight: 0.9 },
  { id: "coffee", most: 3, weight: 1 },
  { id: "memory", most: 2, weight: 0.8 },
  { id: "snow", most: 2, weight: 0.9 },
  { id: "locks", most: 2, weight: 0.8 },
  { id: "gnomes", most: 2, weight: 0.8 },
  { id: "cat", most: 2, weight: 0.8 },
  { id: "garden", most: 2, weight: 0.9 },
  { id: "sled", most: 1, weight: 0.7 },
  { id: "tips", most: 2, weight: 0.9 },
  { id: "interest", most: 1, weight: 0.7 },
  { id: "early", most: 1, weight: 0.6 },
  { id: "adblock", most: 1, weight: 0.5 },
  { id: "print", most: 1, weight: 0.5 },
  { id: "doctor", most: 4, weight: 0.6 },
];

export interface Group {
  kind: FoeKind;
  n: number;
  /** Seconds after the start of the wave, and between 2 of them. */
  at: number;
  every: number;
  lane: LaneId | "side" | "other";
}
export interface WavePlan {
  title: string;
  boss?: "terms" | "cloud";
  /** After the first sunrise so many times as many of them come: the light waves of the first night must not be a rest in the second one. */
  later?: number;
  groups: readonly Group[];
}
/** "side" = the street end that the night has chosen for this wave, "other" = the other one. */
const g = (kind: FoeKind, n: number, at: number, every: number, lane: Group["lane"] = "side"): Group => ({ kind, n, at, every, lane });
export const PLANS: Record<string, WavePlan> = {
  cookies: { title: "cookies", groups: [g("cookie", 12, 0, 0.5), g("cookie", 10, 8, 0.45, "other")] },
  trackers: { title: "trackers", groups: [g("tracker", 3, 0, 2.2), g("cookie", 8, 4, 0.4, "other"), g("tracker", 3, 8, 1.8, "other")] },
  harvest: { title: "harvest", later: 1.8, groups: [g("harvester", 2, 0, 6, "garden"), g("cookie", 12, 3, 0.4), g("tracker", 3, 9, 1.6, "other")] },
  trial: { title: "trial", later: 1.6, groups: [g("truck", 3, 0, 3.6), g("tracker", 5, 4, 1.7, "other"), g("cookie", 8, 12, 0.35)] },
  terms: { title: "terms", boss: "terms", later: 2.2, groups: [g("terms", 1, 0, 1, "east"), g("cookie", 12, 5, 0.6, "west"), g("tracker", 3, 14, 2.4, "west")] },
  ads: { title: "ads", later: 0.9, groups: [g("blimp", 3, 0, 5, "sky"), g("tracker", 6, 2, 1.8), g("cookie", 14, 9, 0.35, "other"), g("friend", 1, 6, 1, "other")] },
  parcel: { title: "parcel", later: 0.8, groups: [g("phisher", 3, 0, 5.5), g("friend", 2, 3, 6, "other"), g("truck", 2, 6, 4, "other"), g("tracker", 5, 10, 1.4, "fence")] },
  hike: { title: "hike", later: 0.8, groups: [g("hiker", 2, 0, 7), g("tracker", 8, 1, 1.5), g("harvester", 2, 5, 5, "garden"), g("cookie", 16, 8, 0.3, "fence")] },
  friday: {
    title: "friday", later: 0.6,
    groups: [g("cookie", 28, 0, 0.3), g("truck", 4, 2, 4, "other"), g("tracker", 8, 6, 1.3, "fence"), g("blimp", 2, 8, 6, "sky"), g("phisher", 2, 11, 6), g("friend", 1, 14, 1, "other"), g("harvester", 2, 9, 6, "garden"), g("hiker", 1, 16, 1)],
  },
  cloud: {
    title: "cloud", later: 1.8,
    boss: "cloud",
    groups: [g("cloud", 1, 0, 1, "sky"), g("tracker", 4, 6, 3), g("truck", 2, 16, 6, "other"), g("tracker", 4, 24, 2.4, "fence"), g("harvester", 1, 20, 1, "garden"), g("cookie", 14, 32, 0.4), g("phisher", 1, 36, 1, "other"), g("tracker", 6, 44, 2)],
  },
  storm: { title: "storm", later: 1.3, groups: [g("cookie", 40, 0, 0.22), g("cookie", 24, 6, 0.25, "other"), g("cookie", 20, 11, 0.22, "fence"), g("hiker", 2, 4, 6)] },
  rush: { title: "rush", later: 1.2, groups: [g("tracker", 8, 0, 0.9), g("tracker", 8, 3, 0.9, "other"), g("tracker", 6, 8, 0.8, "fence")] },
};
/** The order of the first night. The night mixes the ones in the same bracket. */
export const NIGHT: readonly (readonly string[])[] = [["cookies"], ["trackers"], ["harvest", "trial"], ["terms"], ["ads", "parcel", "hike"], ["friday"], ["cloud"]];
/**
 * The second night and all after it. The hard ones come first. So 1 more wave after the sunrise is worth about as much as it costs.
 * Measured: with the easy ones first, going home at once was never the best plan. Now each wave is the best one on some days.
 */
export const LATER: readonly (readonly string[])[] = [["harvest", "trial"], ["ads", "parcel", "hike"], ["terms"], ["storm", "rush"], ["friday"], ["cloud"]];

export interface Twist {
  id: TwistId;
  /** Points of the whole night are multiplied with this. */
  score: number;
  /** Speed of everybody who comes. */
  speed: number;
  hp: number;
  start: number;
}
export const TWISTS: readonly Twist[] = [
  { id: "calm", score: 1, speed: 1, hp: 1, start: 0 },
  { id: "cookies", score: 1.1, speed: 1, hp: 1, start: 0 },
  { id: "ice", score: 1.2, speed: 1.15, hp: 1, start: 0 },
  { id: "rich", score: 1.1, speed: 1, hp: 1.2, start: 250 },
  { id: "visitors", score: 1.1, speed: 1, hp: 1, start: 0 },
  { id: "ads", score: 1.1, speed: 1, hp: 1, start: 0 },
];

/** Your rank. The names stand in the table of words. */
export const RANKS: readonly [score: number, id: string][] = [
  [0, "guest"],
  [5000, "tenant"],
  [20000, "keys"],
  [75000, "owner"],
  [200000, "guard"],
  [500000, "commander"],
  [1000000, "council"],
  [2000000, "legend"],
];
export const rankOf = (score: number): number => {
  let i = 0;
  while (i + 1 < RANKS.length && score >= RANKS[i + 1]![0]) i++;
  return i;
};
