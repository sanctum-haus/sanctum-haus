// Players made of code. They measure how hard a night is, they play behind the title, and they are the first rivals.
import { LOTS } from "../numbers.ts";
import { random } from "./rng.ts";
import { seen, type Raid } from "./sim.ts";
import { TICKS, type CardId, type Cmd, type Foe, type SeatId } from "./types.ts";

export interface Habit {
  /** Seconds between 2 presses, and how far beside the goal the finger lands (meters). */
  every: number;
  miss: number;
  /** Seconds until he sees something new. */
  slow: number;
  /** Does he know what each thing is for? 0 to 1. */
  wise: number;
  builds: boolean;
  says: boolean;
  votes: boolean;
  /** He calls the next wave early when he has so many seats. 0 = never. */
  early: number;
  rents: boolean;
  /** He knows that grandma is a friend, and who is not. */
  kind: boolean;
  /** He asks for more of them when so many things are at home, and when the last wave took nothing. 0 = never. */
  dares: number;
  /** So many waves he feeds the pig before he empties it. */
  feeds: number;
  /** After a sunrise he goes home when only so many things are his. 0 = he never goes. 10 = he counts what the next wave costs. */
  leaves: number;
}
export const HABITS = {
  nobody: { every: 99, miss: 0, slow: 9, wise: 0, builds: false, says: false, votes: false, early: 0, rents: false, kind: true, dares: 0, feeds: 0, leaves: 0 },
  onlyNo: { every: 0.5, miss: 0.5, slow: 0.4, wise: 0.5, builds: false, says: true, votes: false, early: 0, rents: false, kind: true, dares: 0, feeds: 0, leaves: 5 },
  onlyBuilds: { every: 0.6, miss: 0.3, slow: 0.6, wise: 0.6, builds: true, says: false, votes: false, early: 0, rents: false, kind: true, dares: 0, feeds: 0, leaves: 5 },
  first: { every: 0.95, miss: 0.9, slow: 1.1, wise: 0.15, builds: true, says: true, votes: true, early: 0, rents: true, kind: false, dares: 0, feeds: 0, leaves: 4 },
  second: { every: 0.6, miss: 0.6, slow: 0.7, wise: 0.5, builds: true, says: true, votes: true, early: 0, rents: false, kind: true, dares: 10, feeds: 1, leaves: 5 },
  good: { every: 0.38, miss: 0.4, slow: 0.4, wise: 0.85, builds: true, says: true, votes: true, early: 0, rents: false, kind: true, dares: 9, feeds: 2, leaves: 10 },
  best: { every: 0.24, miss: 0.2, slow: 0.25, wise: 1, builds: true, says: true, votes: true, early: 3, rents: false, kind: true, dares: 8, feeds: 3, leaves: 10 },
} satisfies Record<string, Habit>;
export type HabitId = keyof typeof HABITS;

const ORDER: readonly SeatId[] = ["windu", "mothma", "yoda", "jocasta", "mundi", "quigon", "cilghal"];
/** Good places for each seat, best first. */
export const PLACES: Record<SeatId, readonly number[]> = {
  windu: [0, 7, 8, 1, 5, 3, 4],
  mothma: [2, 6, 3, 4, 5],
  yoda: [3, 5, 0, 1, 7, 4, 8],
  jocasta: [8, 1, 0, 5, 3, 4, 7],
  mundi: [1, 8, 0, 5, 4, 3, 7],
  quigon: [7, 1, 0, 8, 5, 4, 3],
  cilghal: [5, 1, 7, 0, 8, 3, 4],
};
const LIKES: readonly CardId[] = ["loud", "coffee", "table", "streak", "memory", "tips", "quorum", "breath", "locks", "snow", "echo", "cat", "wide", "gnomes", "garden", "interest", "sled", "adblock", "print", "early", "doctor"];

export class Bot {
  private hand = 0;
  private seen = new Map<number, number>();
  private readonly r: () => number;
  private readonly order: SeatId[];
  /** How it stood after the wave before, and what the last wave took. */
  private last = { score: 0, home: 10 };
  private lost = 0;
  private fed = 0;
  readonly habit: Habit;

  constructor(habit: Habit, seed: number) {
    this.habit = habit;
    this.r = random(seed);
    this.order = [...ORDER];
    // Who does not know them yet takes any of them.
    if (this.r() > habit.wise) for (let i = this.order.length - 1; i > 0; i--) {
      const j = Math.floor(this.r() * (i + 1));
      [this.order[i], this.order[j]] = [this.order[j]!, this.order[i]!];
    }
  }

  /** What he presses in this step. */
  think(g: Raid): Cmd | null {
    const { habit, r } = this;
    if (g.phase === "pick") {
      if (g.homeBonus && this.enough(g)) return { k: "stop" };
      this.lost = Math.max(0, this.last.home - g.home);
      this.last = { score: g.score + g.pig, home: g.home };
      if (g.rentOffer && habit.rents) return { k: "rent" };
      let i = Math.floor(r() * g.offer.length);
      if (r() < habit.wise) for (let n = 0; n < g.offer.length; n++) if (LIKES.indexOf(g.offer[n]!) < LIKES.indexOf(g.offer[i]!)) i = n;
      return { k: "pick", i };
    }
    if (--this.hand > 0) return null;
    const c = this.want(g);
    if (c) this.hand = Math.max(1, Math.round(habit.every * (0.7 + r() * 0.6) * TICKS));
    return c;
  }

  /** The next wave takes a little more than the last one did. Is it worth it? */
  private enough(g: Raid): boolean {
    if (this.habit.leaves < 10) return g.home <= this.habit.leaves;
    const all = g.score + g.pig;
    const gain = all - this.last.score;
    const lost = Math.max(0, this.last.home - g.home) * 1.3 + 0.7;
    const k = g.homeTimes - 1;
    return (all + gain) * (1 + (k * Math.max(0, g.home - lost)) / Math.max(1, g.home)) < all * (1 + k);
  }
  private want(g: Raid): Cmd | null {
    const { habit, r } = this;
    if (habit === HABITS.nobody) return null;
    const goal = habit.says ? this.goal(g) : null;
    const hurry = goal !== null && goal.mode === "flee" && goal.carry.length > 0;
    if (habit.votes && g.vote >= 1 && g.phase === "wave" && g.seats.length && (g.foes.length >= (habit.wise > 0.7 ? 6 : 3) || g.boss || hurry)) return { k: "vote" };
    if (hurry && g.breath >= 1) return this.no(goal!);
    if (g.cat && habit.wise > 0.6 && r() < 0.5) return { k: "pet" };
    if (habit.builds) {
      const c = this.build(g);
      if (c) return c;
      for (const s of g.seats) if (s.ad && r() < 0.6) return { k: "rip", seat: s.id };
    }
    if (goal && g.breath >= (habit.wise > 0.6 && !goal.open && goal.kind === "cookie" ? 2 : 1)) return this.no(goal);
    const i = g.garden.findIndex((x) => x.on && x.age > habit.slow * TICKS);
    if (i >= 0 && habit.builds) return { k: "take", i };
    if (!g.pig) this.fed = 0;
    // Nobody asks for more on a Friday.
    if (g.canMore && habit.dares && g.home >= habit.dares && this.lost === 0 && this.fed < habit.feeds && g.planOf(g.wave).title !== "friday") {
      this.fed++;
      return { k: "more" };
    }
    if (g.phase === "break" && habit.early && g.seats.length >= habit.early && g.home >= 8) return { k: "call" };
    return null;
  }
  private goal(g: Raid): Foe | null {
    let best: Foe | null = null;
    let most = -1;
    for (const f of g.foes) {
      if (f.mode === "gone" || !seen(f)) continue;
      if (!this.seen.has(f.id)) this.seen.set(f.id, g.tick);
      if (g.tick - this.seen.get(f.id)! < this.habit.slow * TICKS) continue;
      if (f.kind === "friend" && (this.habit.kind || this.r() < 0.97)) continue;
      if (!f.shown && this.r() > this.habit.wise * 0.3) continue;
      const near = f.lane === "sky" ? 0.4 : Math.min(1, f.way / 32);
      const n = f.mode === "flee" && f.carry.length ? 5 : f.shield > g.tick ? -2 : f === g.boss && f.hp <= 1 ? 4 : f.open ? 3 : f.kind === "box" ? 2 : f.kind === "tracker" || f.kind === "hiker" ? 1 + near : f.kind === "terms" || f.kind === "cloud" ? 0.4 : f.kind === "cookie" ? 0.5 + near : 0.8 + near * 0.5;
      if (n > most) {
        most = n;
        best = f;
      }
    }
    return best;
  }
  private no(f: Foe): Cmd {
    const { miss } = this.habit;
    const dx = (this.r() - 0.5) * 2 * miss;
    const dz = (this.r() - 0.5) * 2 * miss;
    // Near enough, and the finger lies on it.
    const on = dx * dx + dz * dz < 0.6;
    return { k: "no", x: f.x + dx, z: f.z + dz, id: on || f.y > 3 ? f.id : 0 };
  }
  private build(g: Raid): Cmd | null {
    const { habit, r } = this;
    const open = this.order.filter((s) => !g.seat(s) && !g.isAway(s));
    // Who knows the rules takes the seat that costs half tonight before the others.
    const next = habit.wise > 0.4 && open.includes(g.chair) ? g.chair : open[0];
    if (!g.jar && habit.wise > 0.7 && g.wave >= 5 && g.seats.length >= 4 && g.purse >= g.jarPrice + 40) return { k: "jar" };
    // Good players make 1 seat strong before they buy the last ones.
    const up = [...g.seats].sort((a, b) => a.level + a.gold - b.level - b.gold || this.order.indexOf(a.id) - this.order.indexOf(b.id))[0];
    if (up && g.purse >= g.price(up.id) && (!next || g.price(next) > g.price(up.id) || r() < 0.3)) return { k: "up", seat: up.id };
    if (!next || g.purse < g.price(next)) return null;
    const free = (l: number): boolean => g.fits(next, l);
    let lot = PLACES[next].find(free) ?? -1;
    if (lot < 0 || r() > habit.wise + 0.3) {
      const all = LOTS.map((_, i) => i).filter(free);
      lot = all[Math.floor(r() * all.length)]!;
    }
    return { k: "build", seat: next, lot };
  }
}
