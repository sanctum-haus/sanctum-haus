// The rules of the raid, without a picture. The same seed and the same presses always give the same score, on each
// machine: whole steps, 1 own source of chance, and only + - * / and square roots. So the server can play a run again.
import { LOTS, SEATS } from "../numbers.ts";
import {
  ADS, BOSS, BREAK, CARDS, CAT, CHAIR, CLEAR, COMBO, crowd, DAWN, DOOR, DOORSTEP, EDGE, FOES, FRIEND, GARDEN, GATE_Z, GOLD, grow, growBoss, growCookie, hasten, HIDER, HOUSE_CAT, JAR, LANES, LAST_WAVE, LATER, LONGEST, MORE, nap, NIGHT, NO, OUTAGE,
  PLANS, PRICE, RENT, RENTED, SAVE, SEAT, SPECIAL, SPOTTED, START, TWISTS, VOICE, VOTE, WAVES_PER_NIGHT, worth, type Twist, type WavePlan,
} from "./data.ts";
import { hash, random } from "./rng.ts";
import { THINGS, TICKS, type By, type CardId, type Cmd, type Foe, type FoeKind, type LaneId, type News, type Phase, type SeatId, type SeatState, type Stats, type XZ } from "./types.ts";

const steps = (seconds: number): number => Math.round(seconds * TICKS);
const times = (combo: number): number => {
  let m = 1;
  for (const [n, k] of COMBO.steps) if (combo >= n) m = k;
  return m;
};

interface Lane {
  long: number;
  /** Start of each piece in meters, its first point and its direction. */
  parts: { from: number; long: number; x: number; z: number; dx: number; dz: number }[];
  /** Where the bill waits. */
  gate: number;
  /** Here it comes into the picture, and here it runs out of it. */
  edge: number;
}
export const WAY: Record<LaneId, Lane> = Object.fromEntries(
  Object.entries(LANES).map(([id, p]) => {
    const parts: Lane["parts"] = [];
    let long = 0;
    let gate = 0;
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1]!;
      const [bx, bz] = p[i]!;
      const l = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
      const part = { from: long, long: l, x: ax, z: az, dx: (bx - ax) / l, dz: (bz - az) / l };
      if (!gate && bz < GATE_Z && part.dz < 0) gate = long + (az - GATE_Z) / -part.dz;
      parts.push(part);
      long += l;
    }
    return [id, { long, parts, gate, edge: Math.abs(p[0]![0]) - EDGE }];
  }),
) as Record<LaneId, Lane>;

/** Meters from each place to the way that they take in the first waves. */
const FAR = LOTS.map(([x, z]) => {
  let best = 1e9;
  for (const p of [...WAY.west.parts, ...WAY.east.parts]) {
    const along = Math.max(0, Math.min(p.long, (x - p.x) * p.dx + (z - p.z) * p.dz));
    const dx = p.x + p.dx * along - x;
    const dz = p.z + p.dz * along - z;
    best = Math.min(best, Math.sqrt(dx * dx + dz * dz));
  }
  return best;
});

interface Arrival {
  tick: number;
  kind: FoeKind;
  lane: LaneId;
  off: number;
  renewed: boolean;
}

export class Raid {
  /** Steps since the start. In "pick" and "over" the clock stands still. */
  tick = 0;
  phase: Phase = "break";
  /** The wave that runs, or the one that comes next. The first one is 1. */
  wave = 1;
  /** He has asked for more of them. All points count 2 times until this wave is over. */
  hot = false;
  /** Steps until the wave comes by itself. */
  pause = steps(BREAK.first);
  score = 0;
  /** The piggy bank. All points of a hot wave go in here too. It is his when he does not ask for more, and it is gone when a thing is. */
  pig = 0;
  /** The score at the end of each wave. For the race against somebody else. */
  splits: number[] = [];
  /** Crystals that the haus can spend. */
  purse: number;
  garden: { on: boolean; age: number }[] = Array.from({ length: GARDEN.spots }, (_, i) => ({ on: i < GARDEN.first, age: 99 }));
  things: { at: "home" | "out" | "gone" }[] = THINGS.map(() => ({ at: "home" }));
  breath: number = NO.breath;
  /** 0 to 1. At 1 the council can vote. */
  vote = 0;
  combo = 0;
  /** Steps until half of the combo is gone. */
  comboWait = 0;
  seats: SeatState[] = [];
  foes: Foe[] = [];
  cards: Partial<Record<CardId, number>> = {};
  offer: CardId[] = [];
  rentOffer = false;
  rent = { on: false, ever: false, bills: 0, presses: 0, wait: 0 };
  jar = false;
  /** How often a backup has opened. */
  opened = 0;
  outage = 0;
  /** Steps until the mug falls. 0 = no cat on the mug. */
  cat = 0;
  pets = 0;
  /** Steps with nothing at home. */
  empty = 0;
  boss: Foe | null = null;
  /** What GO HOME has made of his points. */
  went = { times: 1, points: 0 };
  plan: WavePlan = PLANS.cookies!;
  stats: Stats = { noes: 0, down: 0, byHand: 0, stolen: 0, saved: 0, late: 0, best: 0, crystals: 0, votes: 0, early: 0, friends: 0, hurt: 0, phish: 0, renters: 0, perfect: 0, pets: 0, more: 0, pig: 0, rentPaid: 0, rentTook: 0 };
  /** What happened since somebody last looked. The picture empties this list. */
  news: News[] = [];
  readonly twist: Twist;
  /** Tonight this seat costs half, and this one comes later. */
  chair: SeatId;
  away: SeatId;

  /** Steps since the wave began. */
  clock = 0;
  private list: Arrival[] = [];
  private next = 0;
  private later: Arrival[] = [];
  private ids = 0;
  private lostHere = 0;
  private feeds = false;
  private outageWave = 0;
  private catWave = 0;
  private order: number[];
  private growing = 0;
  private sled = 0;
  private robot = 0;
  private house = 0;
  private gnomes = 0;
  private echoes: { tick: number; x: number; z: number; id: number }[] = [];
  private size = 1;
  private sizeBoss = 1;
  private sizeCookie = 1;
  private feet = 1;
  private nap = 1;

  readonly seed: number;
  /** The server needs no news. */
  private readonly quiet: boolean;

  constructor(seed: number, quiet = false, twist?: Twist) {
    this.seed = seed;
    this.quiet = quiet;
    const r = random(hash(`night|${seed}`));
    // Most nights have a twist. The board and the first page tell which one.
    this.twist = twist ?? TWISTS[Math.floor(r() * TWISTS.length)]!;
    this.purse = START + this.twist.start;
    const c = random(hash(`chair|${seed}`));
    const i = Math.floor(c() * SEATS.length);
    this.chair = SEATS[i]!;
    this.away = SEATS[(i + 1 + Math.floor(c() * (SEATS.length - 1))) % SEATS.length]!;
    this.order = THINGS.map((_, i) => i);
    for (let i = this.order.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [this.order[i], this.order[j]] = [this.order[j]!, this.order[i]!];
    }
    this.events();
    this.tell({ k: "break", wave: 1, seconds: BREAK.first });
  }

  // ---------------------------------------------------------------- what the picture asks

  get over(): boolean {
    return this.phase === "over";
  }
  get night(): number {
    return Math.floor((this.wave - 1) / WAVES_PER_NIGHT) + 1;
  }
  get home(): number {
    let n = 0;
    for (const t of this.things) if (t.at === "home") n++;
    return n;
  }
  get levels(): number {
    let n = 0;
    for (const s of this.seats) n += s.level + s.gold;
    return n;
  }
  get mult(): number {
    return times(this.combo);
  }
  get breathMost(): number {
    return NO.breath + 2 * this.has("breath");
  }
  get power(): number {
    return (NO.power + NO.perLevel * this.levels) * (1 + 0.4 * this.has("loud"));
  }
  get reach(): number {
    return NO.reach * (1 + 0.25 * this.has("wide"));
  }
  get rentPrice(): number {
    return PRICE.rent[Math.min(this.rent.bills, PRICE.rent.length - 1)]!;
  }
  has(c: CardId): number {
    return this.cards[c] ?? 0;
  }
  seat(id: SeatId): SeatState | null {
    for (const s of this.seats) if (s.id === id) return s;
    return null;
  }
  price(id: SeatId): number {
    const s = this.seat(id);
    const half = id === this.chair ? CHAIR.price : 1;
    if (!s) return Math.round((PRICE.seat + PRICE.more * this.seats.length) * half);
    return s.level < 3 ? Math.round(PRICE.up[s.level - 1]! * half) : PRICE.gold + PRICE.moreGold * s.gold;
  }
  /** May this seat sit there? Nobody sits there yet, and it reaches the way of the thieves. A place where it hits nobody would be a trap. */
  fits(id: SeatId, lot: number): boolean {
    return (FAR[lot] ?? 1e9) <= SEAT[id].range && !this.seats.some((s) => s.lot === lot);
  }
  /** Is this seat not here yet? */
  isAway(id: SeatId): boolean {
    return id === this.away && this.wave < CHAIR.away;
  }
  /** May he ask for more of them now? */
  get canMore(): boolean {
    return this.phase === "break" && this.wave >= MORE.from;
  }
  get jarPrice(): number {
    return PRICE.jar * (1 << this.opened);
  }
  /** Who goes home now gets his score so many times. 1 = it is not the time for it. */
  get homeTimes(): number {
    return this.phase === "pick" ? 1 + DAWN.home * (this.night - 1) * this.home : 1;
  }
  /** The points of that. */
  get homeBonus(): number {
    return Math.round((this.score + this.pig) * (this.homeTimes - 1));
  }
  /** Thieves of this wave who are on the street or still come. Grandma does not count. */
  get left(): number {
    if (this.phase !== "wave") return 0;
    let n = this.later.length;
    for (const f of this.foes) if (f.kind !== "friend" && f.mode !== "gone") n++;
    for (let i = this.next; i < this.list.length; i++) if (this.list[i]!.kind !== "friend") n++;
    return n;
  }
  /** What the last NO is worth now, for a boss who waits for it. */
  prize(f: Foe): number {
    return Math.round(FOES[f.kind].points * times(this.combo + 1) * worth(this.wave) * NO.hand * this.twist.score);
  }
  range(s: SeatState): number {
    return (SEAT[s.id].range + SPECIAL.range * (s.level - 1)) * (1 + 0.12 * this.has("table"));
  }
  /** Who needs a NO first: a thief with a thing, then the one that is nearest to the door. For the keyboard, and for players who do not see. */
  first(): Foe | null {
    let best: Foe | null = null;
    let most = -1;
    for (const f of this.foes) {
      // A false grandma with a thing in her bag has shown who she is.
      if (f.mode === "gone" || (!f.shown && !f.carry.length) || f.kind === "friend" || !seen(f)) continue;
      const l = WAY[f.lane].long;
      const n = f.kind === "box" ? 1.6 : f.mode === "flee" && f.carry.length ? 3 - f.way / l : f.kind === "cloud" || f.kind === "terms" ? (f.open ? 2.5 : 0.3) : f.way / l;
      if (n > most) {
        most = n;
        best = f;
      }
    }
    return best;
  }
  /** What comes in a wave, for a small list on the screen. */
  planOf(wave: number): WavePlan {
    const w = (wave - 1) % WAVES_PER_NIGHT;
    const night = Math.floor((wave - 1) / WAVES_PER_NIGHT);
    const order: string[] = [];
    const r = random(hash(`order|${this.seed}|${night}`));
    let from = night === 0 ? NIGHT : LATER;
    while (order.length < WAVES_PER_NIGHT) {
      for (const group of from) {
        const g = [...group];
        while (g.length) order.push(g.splice(Math.floor(r() * g.length), 1)[0]!);
      }
      from = LATER;
    }
    return PLANS[order[w]!]!;
  }

  // ---------------------------------------------------------------- what the player does

  /** true = it happened. Only then it belongs in the list of presses. */
  do(c: Cmd): boolean {
    if (this.over) return false;
    switch (c.k) {
      case "no":
        return this.no(c.x, c.z, c.id);
      case "wipe":
        return this.wipe(c.x, c.z);
      case "take":
        return this.take(c.i, "you");
      case "build": {
        const price = this.price(c.seat);
        if (this.seat(c.seat) || this.isAway(c.seat) || !this.fits(c.seat, c.lot) || this.purse < price) return false;
        this.purse -= price;
        this.seats.push({ id: c.seat, lot: c.lot, level: 1, gold: 0, wait: 4, stun: 0, ad: 0 });
        this.tell({ k: "built", seat: c.seat, lot: c.lot });
        this.near();
        return true;
      }
      case "up": {
        const s = this.seat(c.seat);
        const price = this.price(c.seat);
        if (!s || this.purse < price) return false;
        this.purse -= price;
        if (s.level < 3) s.level++;
        else s.gold++;
        this.tell({ k: "up", seat: s.id, level: s.level, gold: s.gold });
        this.near();
        return true;
      }
      case "rip": {
        const s = this.seat(c.seat);
        if (!s || !s.ad) return false;
        if (--s.ad === 0) {
          s.stun = 0;
          this.points(30);
          this.tell({ k: "ad", seat: s.id, on: false });
        }
        return true;
      }
      case "vote":
        return this.council();
      case "more":
      case "call": {
        if (this.phase !== "break" || (c.k === "more" && !this.canMore)) return false;
        const n = Math.round((this.pause / TICKS) * BREAK.early * this.wave * (this.has("early") ? 3 : 1));
        this.stats.early++;
        this.points(n);
        this.pause = 0;
        this.hot = c.k === "more";
        this.begin();
        return true;
      }
      case "pick": {
        const id = this.offer[c.i];
        if (this.phase !== "pick" || !id) return false;
        this.cards[id] = this.has(id) + 1;
        if (id === "doctor") this.bring(2, 60);
        this.offer = [];
        this.rentOffer = false;
        this.tell({ k: "card", id });
        this.near();
        this.rest();
        return true;
      }
      case "rent":
        if (!this.rentOffer || this.phase !== "pick") return false;
        this.rentOffer = false;
        this.rent = { on: true, ever: true, bills: 0, presses: 0, wait: 0 };
        this.stats.renters++;
        this.tell({ k: "rent", step: "yes", price: 0 });
        return true;
      case "cancel":
        if (!this.rent.on) return false;
        if (++this.rent.presses < 3) {
          this.tell({ k: "rent", step: this.rent.presses === 1 ? "sure" : "really", price: this.rentPrice });
          return true;
        }
        this.rent.on = false;
        this.tell({ k: "rent", step: "gone", price: 0 });
        return true;
      case "jar":
        if (this.jar || this.purse < this.jarPrice) return false;
        this.purse -= this.jarPrice;
        this.jar = true;
        this.tell({ k: "jar", step: "bought" });
        return true;
      case "pet":
        if (!this.cat) return false;
        this.pets++;
        this.stats.pets++;
        this.points(CAT.points);
        // She has what she wanted.
        this.cat = this.pets < CAT.pets ? this.cat + steps(CAT.pet) : 0;
        this.tell({ k: "cat", step: this.cat ? "pet" : "down" });
        return true;
      case "stop": {
        // Nobody saves his pig with this button while the thieves are in the yard.
        if (this.phase !== "wave") this.empties();
        const n = this.homeBonus;
        this.went = { times: this.homeTimes, points: n };
        this.score += n;
        this.phase = "over";
        this.tell({ k: "over", why: n ? "home" : "stop" });
        return true;
      }
    }
  }

  private no(x: number, z: number, id: number): boolean {
    if (this.phase !== "wave" && this.phase !== "break") return false;
    if (this.breath < 1) {
      this.tell({ k: "no", x, z, full: true, hits: 0, dry: true });
      return false;
    }
    this.breath -= 1;
    this.stats.noes++;
    const hits = this.stamp(x, z, id, 1, this.reach);
    if (this.has("echo")) this.echoes.push({ tick: this.tick + steps(0.4), x, z, id });
    this.tell({ k: "no", x, z, full: true, hits, dry: false });
    return true;
  }
  /** id = the foe under the finger. What flies, a friend and a phisher are met only when he taps exactly on them. share: 1 = a full NO. */
  private stamp(x: number, z: number, id: number, share: number, reach: number): number {
    let aim: Foe | null = null;
    if (id) for (const f of this.foes) if (f.id === id && f.mode !== "gone") aim = f;
    if (aim?.kind === "friend") {
      this.shoo(aim);
      return 1;
    }
    if (aim && !aim.shown) this.unmask(aim, "you");
    const high = aim !== null && aim.y > 3;
    if (aim) {
      x = aim.x;
      z = aim.z;
    }
    const met: Foe[] = [];
    let d = reach * reach;
    for (const f of this.foes) {
      if (f.mode === "gone" || f.kind === "friend" || !f.shown || f.y > 3 !== high || !seen(f)) continue;
      const q = (f.x - x) * (f.x - x) + (f.z - z) * (f.z - z);
      if (q > reach * reach && f !== aim) continue;
      met.push(f);
      // Nobody lies under the finger? Then he means the nearest one.
      if (q < d && (!aim || !id)) {
        d = q;
        aim = f;
      }
    }
    for (const f of met) {
      f.known = true;
      this.push(f, NO.push);
      const weak = f.open && f === aim;
      const least = f.full * (f === this.boss ? NO.leastBoss : NO.least);
      this.hurt(f, Math.max(this.power, least) * share * (weak ? NO.weak : f === aim || f.kind === "cookie" ? 1 : NO.beside), "you", weak);
    }
    return met.length;
  }
  private wipe(x: number, z: number): boolean {
    if (this.phase !== "wave" || this.breath < NO.wipe.cost) return false;
    this.breath -= NO.wipe.cost;
    const hits = this.stamp(x, z, 0, NO.wipe.power, NO.wipe.reach * (1 + 0.25 * this.has("wide")));
    this.tell({ k: "no", x, z, full: false, hits, dry: false });
    return true;
  }
  private take(i: number, by: "you" | "sled"): boolean {
    const c = this.garden[i];
    if (!c?.on || this.phase === "pick") return false;
    c.on = false;
    c.age = 0;
    const n = by === "you" ? GARDEN.byHand : GARDEN.bySled;
    this.purse += n;
    this.stats.crystals++;
    this.tell({ k: "crystal", i, by, n });
    return true;
  }
  /** All seats say NO, one after the other. */
  private council(): boolean {
    if (this.vote < 1 || !this.seats.length || this.phase !== "wave") return false;
    // Nobody is there to hear it? Then the vote waits. Nobody loses it by a tap that came too early.
    if (!this.foes.some((f) => f.mode !== "gone" && f.kind !== "friend" && seen(f))) return false;
    this.vote = 0;
    this.stats.votes++;
    const all = this.seats.length === SEATS.length;
    this.tell({ k: "vote", seats: this.seats.map((s) => s.id), all });
    const power = (VOTE.base + VOTE.perLevel * this.levels) * (all ? VOTE.all : 1);
    for (const f of [...this.foes]) {
      if (f.mode === "gone" || f.kind === "friend" || !seen(f)) continue;
      if (!f.shown) this.unmask(f, "vote");
      this.push(f, VOTE.push);
      f.stun = Math.max(f.stun, steps(VOTE.stun));
      this.drop(f);
      this.hurt(f, power, "vote", false);
    }
    return true;
  }

  // ---------------------------------------------------------------- 1 step

  step(): void {
    if (this.phase === "over" || this.phase === "pick") return;
    if (++this.tick >= LONGEST * TICKS) {
      this.do({ k: "stop" });
      return;
    }
    for (const f of this.foes) {
      f.px = f.x;
      f.pz = f.z;
      f.py = f.y;
    }
    this.breath = Math.min(this.breathMost, this.breath + (1 + 0.2 * this.has("breath")) / (NO.back * TICKS));
    this.crystals();
    if (this.phase === "break") {
      if (--this.pause <= 0) this.begin();
      return;
    }
    this.clock++;
    this.happen();
    while (this.next < this.list.length && this.list[this.next]!.tick <= this.clock) this.arrive(this.list[this.next++]!);
    for (let i = this.later.length - 1; i >= 0; i--) if (this.later[i]!.tick <= this.clock) this.arrive(this.later.splice(i, 1)[0]!);
    if (this.echoes.length && this.echoes[0]!.tick <= this.tick) {
      const e = this.echoes.shift()!;
      this.stamp(e.x, e.z, e.id, 0.5, this.reach);
    }
    if (this.tick % 4 === 0) this.near();
    for (const f of [...this.foes]) if (f.mode !== "gone") this.move(f);
    if (this.over) return;
    if (!this.cat || this.cat > 0) for (const s of this.seats) this.speak(s);
    this.rented();
    this.helpers();
    // Who is gone leaves the list here, 1 time per step, so nobody else has to look out for it.
    if (this.foes.some((f) => f.mode === "gone")) this.foes = this.foes.filter((f) => f.mode !== "gone");
    this.count();
    if (!this.over && this.next >= this.list.length && !this.later.length && !this.foes.length && !this.cat) this.clear();
  }

  private crystals(): void {
    this.growing += (1 + 0.35 * this.has("garden") + this.has("sled")) / TICKS;
    for (const c of this.garden) c.age++;
    if (this.growing >= GARDEN.every) {
      this.growing = 0;
      for (const c of this.garden)
        if (!c.on) {
          c.on = true;
          c.age = 0;
          break;
        }
    }
    this.sled += (this.has("sled") ? 2 : 1) / TICKS;
    if (this.sled >= GARDEN.sled) {
      const i = this.garden.findIndex((c) => c.on && c.age > TICKS);
      if (i >= 0) {
        this.sled = 0;
        this.take(i, "sled");
      }
    }
  }

  /** Which waves of this night get the outage, and which one gets the cat. */
  private events(): void {
    const night = this.night - 1;
    const r = random(hash(`events|${this.seed}|${night}`));
    this.outageWave = night * WAVES_PER_NIGHT + 6 + Math.floor(r() * 3);
    // Never on the Friday of the night: that wave is full enough.
    do this.catWave = night * WAVES_PER_NIGHT + 6 + Math.floor(r() * 3);
    while (this.catWave === this.outageWave);
  }

  private begin(): void {
    const { wave } = this;
    if (!this.hot) this.empties();
    this.phase = "wave";
    this.clock = 0;
    this.next = 0;
    this.lostHere = 0;
    this.feeds = this.hot;
    this.size = grow(wave) * this.twist.hp;
    this.sizeBoss = growBoss(wave) * this.twist.hp * (this.hot ? MORE.boss : 1);
    this.sizeCookie = growCookie(wave);
    this.feet = hasten(wave) * this.twist.speed;
    this.nap = nap(wave);
    this.gnomes = 3 * this.has("gnomes");
    const plan = (this.plan = this.planOf(wave));
    const r = random(hash(`wave|${this.seed}|${wave}`));
    const side: LaneId = r() < 0.5 ? "west" : "east";
    const other: LaneId = side === "west" ? "east" : "west";
    const list: Arrival[] = [];
    const add = (kind: FoeKind, n: number, at: number, every: number, lane: LaneId) => {
      for (let i = 0; i < n; i++) list.push({ tick: steps(at + i * every), kind, lane, off: kind === "cookie" ? (r() - 0.5) * 2 : (r() - 0.5) * 0.8, renewed: false });
    };
    const many = crowd(wave) * (this.night > 1 ? (plan.later ?? 1) : 1) * (this.hot ? MORE.crowd : 1);
    for (const g of plan.groups) {
      const few = g.kind === "terms" || g.kind === "cloud" || g.kind === "friend";
      const n = Math.round(g.n * (few ? 1 : many) * (g.kind === "cookie" && this.twist.id === "cookies" ? 1.6 : 1));
      add(g.kind, n, g.at, few ? g.every : g.every * (g.n / n), g.lane === "side" ? side : g.lane === "other" ? other : g.lane);
    }
    if (this.twist.id === "visitors" && wave > 1) {
      add("friend", 1, 3 + r() * 6, 1, other);
      add("phisher", 1, 2 + r() * 8, 1, side);
    }
    if (this.twist.id === "ads" && wave > 2) add("blimp", 1, 2 + r() * 6, 1, "sky");
    this.list = list.map((a, i) => ({ a, i })).sort((p, q) => p.a.tick - q.a.tick || p.i - q.i).map((x) => x.a);
    this.tell({ k: "wave", wave, title: plan.title, boss: plan.boss ?? null, hot: this.hot });
    if (this.rent.on) this.pay();
  }
  /** FREE was the first word. */
  private pay(): void {
    const price = this.rentPrice;
    this.rent.bills++;
    if (!price) return;
    this.tell({ k: "rent", step: "bill", price });
    this.stats.rentPaid += Math.min(this.purse, price);
    if (this.purse >= price) this.purse -= price;
    else {
      this.purse = 0;
      const i = this.pickThing();
      if (i >= 0) this.stats.rentTook++;
      this.lose(i);
    }
  }
  /** He was there before the fight. He takes the first thing and runs. */
  private hider(): void {
    const i = this.pickThing();
    if (i < 0) return;
    const lane: LaneId = random(hash(`hider|${this.seed}`))() < 0.5 ? "west" : "east";
    const f = this.arrive({ tick: 0, kind: "tracker", lane, off: 0, renewed: false }, WAY[lane].long);
    f.hp = f.full = HIDER.hp;
    f.yours = true;
    f.mode = "flee";
    this.things[i]!.at = "out";
    f.carry.push(i);
    this.tell({ k: "theft", foe: f, thing: i });
  }

  private happen(): void {
    if (this.wave === this.outageWave && this.clock === steps(OUTAGE.at)) {
      this.outage = steps(OUTAGE.seconds);
      this.tell({ k: "outage", on: true });
    } else if (this.outage && --this.outage === 0) this.tell({ k: "outage", on: false });
    if (this.wave === HIDER.wave && this.clock === steps(HIDER.at)) this.hider();
    if (this.wave === this.catWave && this.clock === steps(CAT.at)) {
      this.cat = steps(CAT.wait);
      this.pets = 0;
      this.tell({ k: "cat", step: "up" });
    } else if (this.cat && --this.cat === 0) this.spill();
  }
  private spill(): void {
    this.tell({ k: "cat", step: "push" });
    const wet = !this.jar;
    for (const s of this.seats) s.stun = Math.max(s.stun, steps(wet ? CAT.wet : CAT.dry));
    if (wet) {
      for (let i = 0; i < CAT.drowned && this.home > 1; i++) this.lose(this.pickThing());
      this.tell({ k: "cat", step: "wet" });
      return;
    }
    this.jar = false;
    this.opened++;
    this.tell({ k: "jar", step: "used" });
    this.bring(JAR.back, 0);
    this.tell({ k: "cat", step: "dry" });
  }

  private arrive(a: Arrival, way = WAY[a.lane].edge, x = 0): Foe {
    const n = FOES[a.kind];
    const boss = a.kind === "terms" || a.kind === "cloud";
    const small = a.kind === "friend" || a.kind === "box";
    let hp = small ? n.hp : n.hp * (boss ? this.sizeBoss : a.kind === "cookie" ? this.sizeCookie : this.size) * (a.renewed ? 0.6 : 1);
    if (a.kind === "terms" && this.has("print")) hp *= 0.85;
    const f: Foe = {
      id: ++this.ids, kind: a.kind, lane: a.lane, x, z: 0, y: a.kind === "blimp" ? 7.4 : a.kind === "cloud" ? BOSS.cloud.y : 0, px: 0, pz: 0, py: 0, dx: 1, dz: 0,
      hp, full: hp, way, mode: "come", t: 0, carry: [], loot: 0, stun: 0, pace: 1, mark: 1, hurry: false, shown: a.kind !== "phisher", renewed: a.renewed, open: false, beat: 0, off: a.off, known: false, done: 0, firm: 0, shield: 0,
      plugs: a.kind === "cloud" ? BOSS.cloud.plugs : 0, yours: false,
    };
    if (a.kind === "cloud") {
      f.x = BOSS.cloud.x0;
      f.z = BOSS.cloud.z;
      f.dx = -1;
    } else this.stand(f);
    f.px = f.x;
    f.pz = f.z;
    f.py = f.y;
    if (boss) this.boss = f;
    this.foes.push(f);
    this.tell({ k: "come", foe: f });
    return f;
  }
  private stand(f: Foe): void {
    const { parts } = WAY[f.lane];
    let p = parts[0]!;
    for (const q of parts) if (f.way >= q.from) p = q;
    const l = Math.min(f.way - p.from, p.long);
    f.dx = p.dx;
    f.dz = p.dz;
    f.x = p.x + p.dx * l - p.dz * f.off;
    f.z = p.z + p.dz * l + p.dx * f.off;
  }

  private speed(f: Foe): number {
    let v = FOES[f.kind].speed * this.feet * f.pace * (1 - 0.1 * this.has("snow"));
    if (f.hurry && f.kind !== "hiker") v *= 1.4;
    if (f.mode === "flee") v *= DOORSTEP.flee;
    if (f.kind === "box" && this.has("print")) v *= 0.6;
    // Who rents tells them everything. They know the way already.
    if (f.kind === "tracker" && this.rent.on) v *= 1.1;
    return v / TICKS;
  }

  private move(f: Foe): void {
    f.t++;
    if (f.kind === "cloud") return this.weather(f);
    if (this.outage && f.kind !== "friend") return;
    if (f.stun > 0) {
      f.stun--;
      return;
    }
    if (f.kind === "terms") this.terry(f);
    const lane = WAY[f.lane];
    if (f.mode === "come") {
      const goal = f.kind === "truck" ? lane.gate - this.queue(f) : lane.long;
      f.way = Math.min(goal, f.way + this.speed(f));
      this.stand(f);
      if (this.gnomes && (f.kind === "tracker" || f.kind === "hiker") && f.way >= lane.gate && f.way - this.speed(f) < lane.gate && lane.gate) {
        this.gnomes--;
        f.stun = steps(3);
        this.tell({ k: "gnome", foe: f });
      }
      if (f.kind === "blimp" && f.beat < 2) this.advert(f);
      if (f.way < goal - 1e-6) return;
      f.mode = "work";
      f.t = 0;
      return this.reached(f);
    }
    if (f.mode === "work") return this.work(f);
    // It runs home with its thing.
    f.way -= this.speed(f);
    if (f.way > lane.edge) {
      this.stand(f);
      f.dx = -f.dx;
      f.dz = -f.dz;
      return;
    }
    f.mode = "gone";
    for (const i of f.carry) this.lose(i);
    f.carry = [];
  }
  /** Trucks wait behind each other. */
  private queue(f: Foe): number {
    let n = 0;
    for (const o of this.foes) if (o !== f && o.kind === "truck" && o.mode === "work" && o.lane === f.lane) n++;
    return n * 3.6;
  }
  private reached(f: Foe): void {
    switch (f.kind) {
      case "cookie":
      case "box": {
        const n = Math.min(this.purse, DOORSTEP.bite[f.kind]);
        f.mode = "gone";
        this.purse -= n;
        this.tell({ k: "bill", foe: f, n });
        return;
      }
      case "blimp":
        f.mode = "gone";
        return;
      case "friend": {
        f.mode = "gone";
        this.stats.friends++;
        const i = this.things.findIndex((t) => t.at === "gone");
        if (i >= 0) this.things[i]!.at = "home";
        else this.purse += FRIEND.crystals;
        this.tell({ k: "friend", foe: f, how: "gift", thing: i, n: i >= 0 ? 0 : FRIEND.crystals });
        return;
      }
    }
  }
  private work(f: Foe): void {
    switch (f.kind) {
      case "truck":
        if (f.t % steps(DOORSTEP.bill.every)) return;
        if (this.purse <= 0) {
          // No crystals? Then he takes something else.
          const i = this.pickThing();
          if (i >= 0) this.grab(f, i);
          f.mode = "flee";
          f.t = 0;
          return;
        }
        {
          const n = Math.min(this.purse, DOORSTEP.bill.crystals);
          this.purse -= n;
          this.tell({ k: "bill", foe: f, n });
        }
        if (++f.done >= DOORSTEP.bill.times) f.mode = "flee";
        return;
      case "harvester": {
        if (f.t % steps(DOORSTEP.eat.every) === 0) {
          const i = this.garden.findIndex((c) => c.on);
          if (i >= 0) {
            this.garden[i]!.on = false;
            this.garden[i]!.age = 0;
            f.loot++;
            this.tell({ k: "eat", foe: f, i });
          }
        }
        if (f.loot >= DOORSTEP.eat.most || f.t > steps(DOORSTEP.eat.seconds)) f.mode = "flee";
        return;
      }
      case "terms":
        // He does not run. He puts everything into his pockets, and he stays.
        if (f.t % steps(BOSS.terms.take)) return;
        {
          const i = this.pickThing();
          if (i >= 0) this.grab(f, i);
        }
        return;
      default: {
        if (f.t < steps(DOORSTEP.grab + 1.5 * this.has("locks"))) return;
        for (let n = 0; n < FOES[f.kind].takes * this.night; n++) {
          const i = this.pickThing();
          if (i >= 0) this.grab(f, i);
        }
        // Nothing there? He waits at the door until something comes home.
        if (!f.carry.length) return;
        f.mode = "flee";
        f.t = 0;
      }
    }
  }
  /** The next thing that they want, or -1. */
  private pickThing(): number {
    for (const i of this.order) if (this.things[i]!.at === "home") return i;
    return -1;
  }
  private grab(f: Foe, i: number): void {
    this.things[i]!.at = "out";
    f.carry.push(i);
    this.tell({ k: "theft", foe: f, thing: i });
    // Nobody counts on while his diary walks away.
    if (this.combo) {
      this.combo = Math.floor(this.combo / 2);
      this.tell({ k: "slip", count: this.combo });
    }
  }
  private lose(i: number): void {
    if (i < 0) return;
    this.things[i]!.at = "gone";
    this.stats.stolen++;
    this.lostHere++;
    if (this.feeds) {
      this.feeds = false;
      this.tell({ k: "pig", step: "gone", n: this.pig });
      this.pig = 0;
    }
    this.tell({ k: "lost", thing: i });
    if (this.combo) this.tell({ k: "slip", count: 0 });
    this.combo = 0;
  }
  /** What it carries flies home. */
  private drop(f: Foe): void {
    if (!f.carry.length) return;
    const late = f.mode === "flee" && f.way < WAY[f.lane].edge + DOORSTEP.late;
    for (const i of f.carry) {
      this.things[i]!.at = "home";
      this.stats.saved++;
      if (late) this.stats.late++;
      this.points(late ? SAVE.late * this.mult : SAVE.points);
      this.tell({ k: "back", thing: i, foe: f, late });
    }
    f.carry = [];
    // Without the thing he comes back for it.
    if (f.mode === "flee") {
      f.mode = "come";
      f.t = 0;
    }
  }
  /** Gone things come back, or crystals when nothing is missing. */
  private bring(n: number, crystals: number): void {
    let some = false;
    for (let i = 0; i < this.things.length && n > 0; i++) {
      if (this.things[i]!.at !== "gone") continue;
      this.things[i]!.at = "home";
      some = true;
      n--;
      this.tell({ k: "back", thing: i, foe: null, late: false });
    }
    if (!some) this.purse += crystals;
  }

  // ---------------------------------------------------------------- the 2 bosses

  private terry(f: Foe): void {
    f.beat++;
    const b = BOSS.terms;
    if (f.beat % steps(b.boxes) === 0) {
      this.tell({ k: "boss", foe: f, step: "boxes" });
      for (let i = 0; i < b.count; i++) this.arrive({ tick: 0, kind: "box", lane: f.lane, off: (i - (b.count - 1) / 2) * 0.9, renewed: false }, Math.max(WAY[f.lane].edge, f.way - 0.4 * i));
    }
    this.spot(f, steps(b.open), steps(b.stay));
  }
  private spot(f: Foe, every: number, stay: number): void {
    const k = f.beat % every;
    if (k === every - stay) {
      f.open = true;
      this.tell({ k: "boss", foe: f, step: "open" });
    } else if (k === 0 && f.open) {
      f.open = false;
      this.tell({ k: "boss", foe: f, step: "shut" });
    }
  }
  private weather(f: Foe): void {
    if (this.outage) return;
    const b = BOSS.cloud;
    f.beat++;
    const angry = f.beat > steps(b.angry);
    if (f.beat === steps(b.angry)) this.tell({ k: "boss", foe: f, step: "angry" });
    if (f.stun > 0) f.stun--;
    else {
      f.x += (f.dx * b.speed * (angry ? 1.6 : 1)) / TICKS;
      if (f.x < -b.turn) f.dx = 1;
      if (f.x > b.turn && f.dx > 0) f.dx = -1;
    }
    if (f.shield > this.tick) {
      if (f.shield - this.tick === steps(b.reboot - 1)) this.strike(f);
    } else {
      if (f.shield === this.tick) this.tell({ k: "boss", foe: f, step: "back" });
      // At a cable he glows until somebody pulls it.
      if (f.hp > cable(f) || !f.open) this.spot(f, steps(b.open), steps(b.stay));
    }
    if (f.beat % steps(angry ? b.take / 2 : b.take) === 0) {
      const i = this.pickThing();
      if (i >= 0) {
        this.tell({ k: "boss", foe: f, step: "suck" });
        this.grab(f, i);
      }
    }
    if (f.beat % steps(angry ? b.act * 0.6 : b.act) === 0) this.strike(f);
  }
  /** Rain, then a bolt, then rain. */
  private strike(f: Foe): void {
    const b = BOSS.cloud;
    if (++f.done % 2) {
      this.tell({ k: "boss", foe: f, step: "rain" });
      const lane: LaneId = f.x > DOOR[0] ? "east" : "west";
      const way = lane === "east" ? 23.5 - f.x : f.x + 23;
      for (let i = 0; i < b.cookies; i++) this.arrive({ tick: 0, kind: "cookie", lane, off: ((i * 7) % b.cookies) / b.cookies * 2 - 1, renewed: false }, Math.max(WAY[lane].edge, way - 1.6 + i * 0.4));
    } else {
      this.tell({ k: "boss", foe: f, step: "bolt" });
      const r = random(hash(`bolt|${this.seed}|${this.wave}|${f.done}`));
      for (let i = 0; i < 2 && this.seats.length; i++) this.hush(this.seats[Math.floor(r() * this.seats.length)]!, b.bolt);
    }
  }
  private hush(s: SeatState, seconds: number): void {
    s.stun = Math.max(s.stun, steps(seconds));
    this.tell({ k: "stun", seat: s.id, ticks: s.stun });
  }
  private advert(f: Foe): void {
    if (this.has("adblock") || f.t % 5) return;
    for (const s of this.seats) {
      const [x, z] = LOTS[s.lot]!;
      if (s.ad || s.stun || Math.abs(x - f.x) > 1.2 || Math.abs(z - f.z) > 6) continue;
      s.ad = ADS.taps;
      s.stun = steps(ADS.seconds);
      f.beat++;
      this.tell({ k: "ad", seat: s.id, on: true });
      return;
    }
  }

  // ---------------------------------------------------------------- the council

  /** Who stands near whom. 5 times per second is enough. */
  private near(): void {
    const c = this.seat("cilghal");
    const j = this.seat("jocasta");
    const rc = c && !c.stun ? sq(this.range(c)) : 0;
    const rj = j && !j.stun ? sq(this.range(j)) : 0;
    for (const f of this.foes) {
      f.pace = 1;
      f.mark = f.known && this.has("memory") ? 1 + 0.25 * this.has("memory") : 1;
      f.hurry = false;
      if (rc && far(LOTS[c!.lot]!, f) <= rc) f.pace = Math.max(SPECIAL.cilghal.least, SPECIAL.cilghal.pace[c!.level - 1]! - SPECIAL.cilghal.gold * c!.gold);
      if (rj && far(LOTS[j!.lot]!, f) <= rj) {
        f.mark *= SPECIAL.jocasta.mark[j!.level - 1]!;
        if (!f.shown) this.unmask(f, "jocasta");
      }
    }
    for (const h of this.foes) {
      if (h.kind !== "hiker" || h.mode === "gone") continue;
      for (const f of this.foes) if (f !== h && (f.x - h.x) * (f.x - h.x) + (f.z - h.z) * (f.z - h.z) < 25) f.hurry = true;
    }
  }
  private speak(s: SeatState): void {
    if (s.stun > 0) {
      if (--s.stun === 0 && s.ad) {
        s.ad = 0;
        this.tell({ k: "ad", seat: s.id, on: false });
      }
      return;
    }
    if (--s.wait > 0) return;
    const at = LOTS[s.lot]!;
    const r = this.range(s);
    const l = s.level - 1;
    const power = SEAT[s.id].power[l]! * (1 + GOLD * s.gold) * (this.outage ? OUTAGE.times : 1);
    let best: Foe | null = null;
    let most = -Infinity;
    let any = false;
    for (const f of this.foes) {
      if (f.mode === "gone" || f.kind === "friend" || !f.shown || f.shield > this.tick || !seen(f) || far(at, f) > r * r || this.leaves(f)) continue;
      any = true;
      if (s.id === "cilghal") {
        this.hurt(f, power, s.id, false);
        continue;
      }
      const run = f.mode === "flee" && f.carry.length ? 1000 : 0;
      const way = f.kind === "cloud" ? 0.5 : f.way / WAY[f.lane].long;
      const n =
        s.id === "windu" ? run + f.hp : s.id === "mothma" ? (f.y > 3 ? 500 : 0) + this.crowd(f) * 10 + way : s.id === "yoda" ? run - f.hp : run + way + (s.id === "mundi" && rich(f) ? 5 : 0);
      if (n > most) {
        most = n;
        best = f;
      }
    }
    if (!any) return;
    let faster = 1 + 0.12 * this.has("coffee");
    const y = this.seat("yoda");
    if (y && y !== s && !y.stun) {
      const [x, z] = LOTS[y.lot]!;
      if ((x - at[0]) * (x - at[0]) + (z - at[1]) * (z - at[1]) <= SPECIAL.yoda.near * SPECIAL.yoda.near) faster *= SPECIAL.yoda.faster[y.level - 1]!;
    }
    s.wait = Math.max(1, Math.round((SEAT[s.id].every * TICKS) / faster));
    if (!best) return;
    this.tell({ k: "word", seat: s.id, foe: best, power });
    switch (s.id) {
      case "windu":
        this.push(best, SPECIAL.windu.push[l]!);
        if (s.level === 3) this.around(best, SPECIAL.windu.splash, power * 0.6, s.id);
        this.hurt(best, power, s.id, false);
        return;
      case "mothma":
        this.around(best, SPECIAL.mothma.splash, power * SPECIAL.mothma.beside, s.id);
        this.hurt(best, power * (best.y > 3 ? SPECIAL.mothma.air : 1), s.id, false);
        return;
      case "mundi":
        this.hurt(best, power * (rich(best) ? SPECIAL.mundi.times : 1), s.id, false);
        return;
      case "yoda": {
        const done = new Set<Foe>([best]);
        let last = best;
        this.hurt(best, power, s.id, false);
        for (let i = 1; i < SPECIAL.yoda.jumps[l]!; i++) {
          let next: Foe | null = null;
          let d = SPECIAL.yoda.hop * SPECIAL.yoda.hop;
          for (const f of this.foes) {
            if (done.has(f) || f.mode === "gone" || f.kind === "friend" || !f.shown || this.leaves(f)) continue;
            const q = (f.x - last.x) * (f.x - last.x) + (f.z - last.z) * (f.z - last.z);
            if (q < d) {
              d = q;
              next = f;
            }
          }
          if (!next) return;
          done.add(next);
          this.tell({ k: "word", seat: "yoda", foe: next, power });
          this.hurt(next, power, s.id, false);
          last = next;
        }
        return;
      }
      default:
        this.hurt(best, power, s.id, false);
    }
  }
  /** The council looks away, and the whole chase is yours. In the last meters they help. */
  private leaves(f: Foe): boolean {
    return f.yours && f.way > WAY[f.lane].edge + DOORSTEP.late;
  }
  private crowd(f: Foe): number {
    let n = 0;
    for (const o of this.foes) if ((o.x - f.x) * (o.x - f.x) + (o.z - f.z) * (o.z - f.z) < SPECIAL.mothma.splash * SPECIAL.mothma.splash) n++;
    return n;
  }
  private around(f: Foe, r: number, power: number, by: By): void {
    for (const o of [...this.foes]) {
      if (o === f || o.mode === "gone" || o.kind === "friend" || !o.shown || o.y > 3 !== f.y > 3 || this.leaves(o)) continue;
      if ((o.x - f.x) * (o.x - f.x) + (o.z - f.z) * (o.z - f.z) <= r * r) this.hurt(o, power, by, false);
    }
  }
  /** The turret that belongs to somebody else. */
  private rented(): void {
    const { rent } = this;
    if (!rent.on || this.outage || --rent.wait > 0) return;
    if (this.boss?.kind === "cloud") {
      // His real boss has come. Whose turret was it?
      rent.wait = steps(RENT.traitor);
      if (!this.seats.length) return;
      const s = this.seats[Math.floor(random(hash(`traitor|${this.seed}|${this.clock}`))() * this.seats.length)]!;
      this.tell({ k: "rent", step: "traitor", price: 0 });
      this.hush(s, RENT.stun);
      return;
    }
    let best: Foe | null = null;
    let d = RENT.range * RENT.range;
    for (const f of this.foes) {
      if (f.mode === "gone" || f.kind === "friend" || !f.shown || !seen(f) || this.leaves(f)) continue;
      const q = far(RENTED, f);
      if (q < d) {
        d = q;
        best = f;
      }
    }
    if (!best) return;
    rent.wait = steps(RENT.every);
    this.hurt(best, RENT.power * Math.sqrt(this.size), "rented", false);
  }
  private helpers(): void {
    const q = this.seat("quigon");
    if (q?.level === 3 && !q.stun && ++this.robot >= steps(SPECIAL.quigon.robot * this.nap)) {
      this.robot = 0;
      this.bring(1, 0);
    }
    const n = this.has("cat");
    if (!n || ++this.house < steps(HOUSE_CAT[n > 1 ? 1 : 0] * this.nap)) return;
    let best: Foe | null = null;
    for (const f of this.foes) if (f.mode === "flee" && f.carry.length && seen(f) && (!best || f.way < best.way)) best = f;
    if (!best) return;
    this.house = 0;
    best.stun = steps(1.5);
    this.tell({ k: "hit", foe: best, power: 0, by: "cat", weak: false });
    this.drop(best);
    // Who has met this cat does not come back.
    best.mode = "flee";
  }

  // ---------------------------------------------------------------- hits, points and the end

  private push(f: Foe, meters: number): void {
    const m = meters * FOES[f.kind].push;
    if (!m || f.kind === "cloud" || f.firm > this.tick) return;
    f.firm = this.tick + steps(NO.firm);
    // A push goes back to the street. Who runs away is held up, not helped.
    if (f.mode === "flee") f.stun = Math.max(f.stun, Math.round(m * 6));
    else if (f.mode === "come") f.way = Math.max(WAY[f.lane].edge, f.way - m);
    this.stand(f);
  }
  private unmask(f: Foe, by: By): void {
    f.shown = true;
    if (f.kind !== "phisher") return;
    this.stats.phish++;
    if (by === "you") this.points(SPOTTED * this.mult);
    this.tell({ k: "shown", foe: f, by });
  }
  private shoo(f: Foe): void {
    f.mode = "gone";
    this.stats.hurt++;
    this.score = Math.max(0, this.score - FRIEND.hurt);
    this.combo = 0;
    this.tell({ k: "friend", foe: f, how: "hurt", thing: -1, n: FRIEND.hurt });
  }
  private hurt(f: Foe, power: number, by: By, weak: boolean): void {
    if (f.mode === "gone" || f.shield > this.tick) return;
    const p = power * f.mark;
    const yours = by === "you" || by === "vote";
    let rest = f.hp - p;
    if (f.plugs) {
      const end = cable(f);
      if (f.hp <= end && yours) {
        // Out with it. The last one was his life.
        rest = --f.plugs ? f.hp : 0;
        f.open = false;
        f.shield = this.tick + steps(BOSS.cloud.reboot);
        this.tell({ k: "boss", foe: f, step: "plug" });
      } else if (rest <= end) {
        rest = end;
        if (!f.open) this.tell({ k: "boss", foe: f, step: "open" });
        f.open = true;
      }
    } else if (f === this.boss && !yours && rest < 1) {
      // The last point of a boss belongs to you.
      if (f.hp > 1) this.tell({ k: "boss", foe: f, step: "yours" });
      rest = 1;
    }
    f.hp = rest;
    this.tell({ k: "hit", foe: f, power: p, by, weak });
    if (f.hp > 0) return;
    this.down(f, by);
  }
  private down(f: Foe, by: By): void {
    const n = FOES[f.kind];
    f.hp = 0;
    this.drop(f);
    f.mode = "gone";
    this.stats.down++;
    if (by === "you") this.stats.byHand++;
    const was = this.mult;
    this.combo++;
    this.stats.best = Math.max(this.stats.best, this.combo);
    this.comboWait = steps(COMBO.wait + this.has("streak"));
    if (this.mult > was) this.tell({ k: "combo", mult: this.mult, count: this.combo });
    const points = this.points(n.points * this.mult * worth(this.wave) * (by === "you" ? NO.hand : 1));
    this.vote = Math.min(1, this.vote + (n.points * (1 + 0.35 * this.has("quorum"))) / (VOTE.need + VOTE.perWave * this.wave));
    let pay = n.pay * (1 + 0.35 * this.has("tips"));
    const m = this.seat("mundi");
    if (m && !m.stun && far(LOTS[m.lot]!, f) <= sq(this.range(m))) pay *= 1 + SPECIAL.mundi.tip[m.level - 1]!;
    // More of them bring more points, not more crystals.
    if (this.hot && f !== this.boss) pay /= MORE.crowd;
    pay = Math.round(pay) + f.loot * GARDEN.byHand;
    this.purse += pay;
    this.tell({ k: "down", foe: f, by, points, pay });
    if (f.kind === "box" && this.boss?.kind === "terms") this.hurt(this.boss, this.boss.full * 0.012, by, false);
    if (f.kind === "truck" && !f.renewed && by !== "you" && !m) {
      this.later.push({ tick: this.clock + steps(5), kind: "truck", lane: f.lane, off: f.off, renewed: true });
      this.tell({ k: "renew", foe: f });
    }
    if (f !== this.boss) return;
    this.boss = null;
    // Without him the others have no job.
    if (f.kind === "cloud") {
      this.later = [];
      this.next = this.list.length;
      for (const o of [...this.foes]) if (o.mode !== "gone" && o.kind !== "friend") this.hurt(o, o.hp + 1, "vote", false);
    }
  }
  private points(n: number): number {
    const p = Math.round(n * this.twist.score);
    this.score += p;
    if (this.feeds) this.pig += p;
    return p;
  }
  /** He does not ask for more now. So the pig is his. */
  private empties(): void {
    if (!this.pig) return;
    this.score += this.pig;
    this.stats.pig += this.pig;
    this.tell({ k: "pig", step: "yours", n: this.pig });
    this.pig = 0;
  }

  private count(): void {
    // The clock of the combo runs only while somebody is there who can get a NO.
    if (this.combo && this.foes.some((f) => f.kind !== "friend" && seen(f)) && --this.comboWait <= 0) {
      this.combo = Math.floor(this.combo / 2);
      this.comboWait = steps(COMBO.wait + this.has("streak"));
      this.tell({ k: "slip", count: this.combo });
    }
    if (this.home) {
      this.empty = 0;
      return;
    }
    if (!this.things.some((t) => t.at === "out")) return this.open() ? undefined : this.finish();
    if (this.empty % TICKS === 0) this.tell({ k: "last", seconds: DOORSTEP.last - this.empty / TICKS });
    if (++this.empty > steps(DOORSTEP.last) && !this.open()) this.finish();
  }
  /** Nothing is left. That is what a backup is for. */
  private open(): boolean {
    if (!this.jar || !this.things.some((t) => t.at === "gone")) return false;
    this.jar = false;
    this.opened++;
    this.empty = 0;
    this.tell({ k: "jar", step: "saved" });
    this.bring(JAR.back, 0);
    return true;
  }
  private finish(): void {
    this.phase = "over";
    this.splits.push(this.score);
    this.tell({ k: "over", why: "empty" });
  }
  private clear(): void {
    const { wave, home } = this;
    const perfect = this.lostHere === 0;
    this.boss = null;
    this.outage = 0;
    this.echoes = [];
    if (perfect) this.stats.perfect++;
    const p = this.points(CLEAR.perThing * wave * home + (perfect ? CLEAR.perfect * wave : 0));
    this.tell({ k: "clear", wave, points: p, perfect });
    if (this.feeds) {
      // The sun is no thief. Its points go only to him.
      this.feeds = false;
      this.stats.more++;
      this.tell({ k: "pig", step: "fed", n: this.pig });
    }
    if (this.seat("cilghal")?.level === 3) this.bring(1, 0);
    if (this.has("interest")) this.purse += Math.min(80, Math.floor(this.purse * 0.08));
    if (wave % WAVES_PER_NIGHT === 0) {
      let d = DAWN.points * (wave / WAVES_PER_NIGHT) + DAWN.perThing * this.home;
      // Who never rented owns the morning.
      if (!this.rent.ever) d += Math.floor(this.score * DAWN.owner);
      this.tell({ k: "dawn", night: this.night, points: this.points(d) });
      this.bring(DAWN.back, 0);
    }
    this.hot = false;
    this.splits.push(this.score);
    this.wave++;
    if (wave === LAST_WAVE) {
      // The third sunrise. There is nothing left to win here.
      this.phase = "pick";
      this.do({ k: "stop" });
      return;
    }
    if (wave % WAVES_PER_NIGHT === 0) this.events();
    this.offer = this.draw(wave);
    this.rentOffer = !this.rent.on && (wave === 1 || wave === 3 || wave === 6);
    // He has them all.
    if (!this.offer.length) return this.rest();
    this.phase = "pick";
    this.tell({ k: "pick", offer: this.offer, rent: this.rentOffer });
  }
  private rest(): void {
    this.phase = "break";
    this.pause = steps(BREAK.usual);
    this.tell({ k: "break", wave: this.wave, seconds: BREAK.usual });
    if (this.wave === CHAIR.away) this.tell({ k: "arrived", seat: this.away });
  }
  /** 3 different cards, fewer when he has nearly all of them. Everybody who plays this night sees the same ones, as long as he has not got too many of one. The doctor comes only when something is gone. */
  private draw(wave: number): CardId[] {
    const r = random(hash(`cards|${this.seed}|${wave}`));
    const rows = CARDS.map((c) => ({ id: c.id, n: r() / c.weight, free: this.has(c.id) < c.most && (c.id !== "print" || wave < 5 || wave > 9) && (c.id !== "doctor" || this.home < this.things.length) }));
    return rows.filter((x) => x.free).sort((a, b) => a.n - b.n).slice(0, 3).map((x) => x.id);
  }

  private tell(n: News): void {
    if (!this.quiet) this.news.push(n);
  }
  /** Everything that happened, 1 time. */
  drain(): News[] {
    const n = this.news;
    this.news = [];
    return n;
  }
  /** 1 number for the whole state. 2 machines that played the same run have the same one. */
  digest(): number {
    let s = `${this.tick}|${this.score}|${this.pig}|${this.purse}|${this.wave}|${this.phase}|${this.combo}|${this.breath.toFixed(6)}|${this.vote.toFixed(6)}`;
    for (const f of this.foes) s += `|${f.id},${f.x.toFixed(4)},${f.z.toFixed(4)},${f.hp.toFixed(4)}`;
    return hash(s);
  }
}

/** The Cloud: here his strength ends until somebody pulls the next cable. */
export const cable = (f: Foe): number => Math.max(1, (f.full * (f.plugs - 1)) / BOSS.cloud.plugs);
/** Inside of the picture. Nobody is hit before he can be seen. */
export const seen = (f: Foe): boolean => f.x > -VOICE && f.x < VOICE;
const sq = (n: number): number => n * n;
const far = (p: XZ, f: Foe): number => (p[0] - f.x) * (p[0] - f.x) + (p[1] - f.z) * (p[1] - f.z);
const rich = (f: Foe): boolean => f.kind === "truck" || f.kind === "harvester" || f.kind === "hiker";
