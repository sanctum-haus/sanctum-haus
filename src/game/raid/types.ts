// The contract of the raid. The rules (sim.ts) write it. The picture, the sound, the buttons and the board read it.
// No 3D and no page in this file: the server uses it too, when it plays a run again.
import type { SeatId, XZ } from "../numbers.ts";
export type { SeatId, XZ };

/** Steps per second. Everything in the rules happens in whole steps, so the same presses always give the same score. */
export const TICKS = 20;
export const DT = 1 / TICKS;

/** What the haus holds. They want all 10. */
export const THINGS = ["photos", "mail", "calendar", "contacts", "diary", "health", "money", "voice", "places", "keys"] as const;
export type ThingId = (typeof THINGS)[number];

export type FoeKind =
  | "cookie" // small, many. A finger that moves over them breaks them.
  | "tracker" // an eye on wheels. Takes 1 thing and runs.
  | "truck" // Réjean, collector. Stops at the gate and sends bills. Renews himself 1 time.
  | "harvester" // eats the crystals in your garden
  | "blimp" // flies. Drops an ad on a seat: the seat is quiet until you tear it off.
  | "phisher" // looks like a friend. Your seats do not see it.
  | "friend" // grandma with a cake. Do not say NO to her.
  | "hiker" // the price hike. Everybody near it is faster.
  | "box" // a ticked box of the terms monster
  | "terms" // boss: Terry N. Conditions
  | "cloud"; // boss: the cloud itself. There is no cloud, it is somebody else's computer.

export type LaneId = "west" | "east" | "fence" | "garden" | "sky";
export type Mode = "come" | "work" | "flee" | "gone";

export interface Foe {
  id: number;
  kind: FoeKind;
  lane: LaneId;
  /** Where it is now. y = meters above the ground (blimp and cloud). */
  x: number;
  z: number;
  y: number;
  /** Where it was 1 step before. The picture goes from there to here. */
  px: number;
  pz: number;
  py: number;
  /** Where it looks, 1 meter long. */
  dx: number;
  dz: number;
  hp: number;
  full: number;
  /** Meters on its lane. */
  way: number;
  mode: Mode;
  /** Steps since this mode began. */
  t: number;
  /** Which things it carries: numbers in `things`. */
  carry: number[];
  /** Crystals in its belly. */
  loot: number;
  /** Steps that it still stands still: a vote, the cat, an outage. */
  stun: number;
  /** Cilghal is near: 1 = normal speed. */
  pace: number;
  /** Jocasta remembers it: 1 = normal, 1.25 = it takes a quarter more. */
  mark: number;
  /** A price hike is near. */
  hurry: boolean;
  /** A phisher that somebody has looked through. Every other kind is always shown. */
  shown: boolean;
  /** A truck that came back: AUTO-RENEWED. */
  renewed: boolean;
  /** The weak spot is open: a NO counts 3 times. */
  open: boolean;
  /** Bosses count their own steps. A blimp counts the ads that it has dropped. */
  beat: number;
  /** Meters beside the middle of its lane. */
  off: number;
  /** You have said NO to it before. */
  known: boolean;
  /** How often it has done its work: bills, acts of the cloud. */
  done: number;
  /** Until this step nobody can push it again. */
  firm: number;
  /** The Cloud hangs on so many cables. His strength ends at each of them, until a NO pulls it out. 0 for all others. */
  plugs: number;
  /** Until this step nobody can hurt it: the Cloud starts again. */
  shield: number;
  /** The council leaves this one to you, until he is nearly gone. */
  yours: boolean;
}

export interface SeatState {
  id: SeatId;
  lot: number;
  level: 1 | 2 | 3;
  /** After level 3: so many times golden. */
  gold: number;
  /** Steps until it speaks again. */
  wait: number;
  /** Steps that it cannot speak. */
  stun: number;
  /** An ad lies on it. So many taps tear it off. */
  ad: number;
}

export type CardId =
  | "loud" | "wide" | "breath" | "echo" | "streak" | "quorum"
  | "table" | "coffee" | "memory"
  | "snow" | "locks" | "gnomes" | "cat"
  | "garden" | "sled" | "tips" | "interest" | "early"
  | "adblock" | "print" | "doctor";

/** pick: 3 cards lie there and the clock of the raid stands still. break: you build, and a wave comes soon. */
export type Phase = "pick" | "break" | "wave" | "over";

export type TwistId = "calm" | "cookies" | "ice" | "rich" | "visitors" | "ads";

export type Cmd =
  /** A tap: a full NO. id = the foe that he has tapped (0 = the ground). */
  | { k: "no"; x: number; z: number; id: number }
  /** The finger moves: a light NO, cheap and small. */
  | { k: "wipe"; x: number; z: number }
  | { k: "take"; i: number }
  | { k: "build"; seat: SeatId; lot: number }
  | { k: "up"; seat: SeatId }
  | { k: "rip"; seat: SeatId }
  | { k: "vote" }
  /** He does not wait for the next wave. */
  | { k: "call" }
  /** The same, but many more of them come, and all points of this wave go into the pig too. */
  | { k: "more" }
  | { k: "pick"; i: number }
  | { k: "rent" }
  /** The third press ends the contract. */
  | { k: "cancel" }
  | { k: "jar" }
  | { k: "pet" }
  /** He ends the raid. On the 3 cards after a sunrise he goes home as the owner. */
  | { k: "stop" };

export type By = SeatId | "you" | "vote" | "rented" | "cat" | "gnomes";

export type News =
  | { k: "break"; wave: number; seconds: number }
  /** hot: he asked for more of them, and the points feed the pig. */
  | { k: "wave"; wave: number; title: string; boss: "terms" | "cloud" | null; hot: boolean }
  | { k: "come"; foe: Foe }
  /** A seat speaks to somebody. Quick seats make many of these. */
  | { k: "word"; seat: SeatId; foe: Foe; power: number }
  | { k: "hit"; foe: Foe; power: number; by: By; weak: boolean }
  | { k: "down"; foe: Foe; by: By; points: number; pay: number }
  /** full = a tap, not a wipe. hits = how many it has met. dry = no breath left, so nothing happened. */
  | { k: "no"; x: number; z: number; full: boolean; hits: number; dry: boolean }
  | { k: "combo"; mult: number; count: number }
  | { k: "slip"; count: number }
  /** It has taken something, and it runs. */
  | { k: "theft"; foe: Foe; thing: number }
  /** by null = without a fight: the jar, grandma, the doctor. */
  | { k: "back"; thing: number; foe: Foe | null; late: boolean }
  | { k: "lost"; thing: number }
  | { k: "bill"; foe: Foe | null; n: number }
  | { k: "eat"; foe: Foe; i: number }
  | { k: "crystal"; i: number; by: "you" | "sled"; n: number }
  | { k: "built"; seat: SeatId; lot: number }
  | { k: "up"; seat: SeatId; level: number; gold: number }
  | { k: "vote"; seats: SeatId[]; all: boolean }
  | { k: "ad"; seat: SeatId; on: boolean }
  | { k: "stun"; seat: SeatId; ticks: number }
  | { k: "shown"; foe: Foe; by: By }
  | { k: "friend"; foe: Foe; how: "gift" | "hurt"; thing: number; n: number }
  | { k: "renew"; foe: Foe }
  | { k: "outage"; on: boolean }
  /** down: she had enough pets. She leaves the mug alone. */
  | { k: "cat"; step: "up" | "pet" | "push" | "dry" | "wet" | "down" }
  | { k: "gnome"; foe: Foe }
  /** plug: 1 of his cables is out, and he starts again. back: now he can be hurt again. yours: only your NO can take his last point. */
  | { k: "boss"; foe: Foe; step: "open" | "shut" | "boxes" | "rain" | "bolt" | "suck" | "angry" | "plug" | "back" | "yours" }
  | { k: "rent"; step: "yes" | "bill" | "sure" | "really" | "gone" | "traitor"; price: number }
  /** used: the coffee fell. saved: nothing was left at home, and the backup has opened by itself. */
  | { k: "jar"; step: "bought" | "used" | "saved" }
  /** The piggy bank. fed: the wave is over, and nothing is gone. yours: n points come out of it, because he does not ask for more. gone: a thing is gone, and the pig with it. */
  | { k: "pig"; step: "fed" | "yours" | "gone"; n: number }
  /** This seat was away, and now it can come. */
  | { k: "arrived"; seat: SeatId }
  | { k: "last"; seconds: number }
  | { k: "clear"; wave: number; points: number; perfect: boolean }
  | { k: "pick"; offer: CardId[]; rent: boolean }
  | { k: "card"; id: CardId }
  | { k: "dawn"; night: number; points: number }
  /** home: he went home after a sunrise, with a bonus for each thing. stop: he gave up in the middle of a night. */
  | { k: "over"; why: "empty" | "stop" | "home" };

export interface Stats {
  noes: number;
  down: number;
  byHand: number;
  stolen: number;
  saved: number;
  /** Saved in the last 5 meters that a player can see. */
  late: number;
  best: number;
  crystals: number;
  votes: number;
  early: number;
  friends: number;
  hurt: number;
  phish: number;
  renters: number;
  perfect: number;
  pets: number;
  /** Waves that he has made bigger, and in which he has lost nothing. */
  more: number;
  /** Points out of the pig. */
  pig: number;
  /** What the free turret has cost: crystals, and things for a bill that he could not pay. */
  rentPaid: number;
  rentTook: number;
}
