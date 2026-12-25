// 1 raid: the finger goes into the rules, the news of the rules go to the picture, the buttons and the sound.
import { side } from "../clock.ts";
import type { Made } from "../make";
import { GOOD, LOTS, SEATS } from "../numbers.ts";
import type { Bot } from "./bots.ts";
import { BOSS, DOOR, DOORSTEP, GARDEN } from "./data.ts";
import { nobody, passes } from "./hud-plan.ts";
import type { HudEvents, HudState, RaidHud, RaidSound, RaidView, Refused, Result, Rival, Taker } from "./parts";
import { Recorder, round } from "./replay.ts";
import { Raid, WAY } from "./sim.ts";
import type { RaidKey, TouchEvents } from "./touch";
import { DT, THINGS, TICKS, type Cmd, type News, type SeatId } from "./types.ts";

export interface RaidOptions {
  seed: number;
  day: string;
  /** Somebody made of code plays. */
  bot?: Bot;
  /** Only the picture: no buttons, no sound. It plays behind the first page. */
  quiet?: boolean;
  /** For a bot: the whole council sits there already, and this wave runs since so many seconds. */
  from?: { wave: number; second: number };
  best: number;
  /** The very first raid of this visitor. Nobody has to wait in it. */
  first?: boolean;
  /** Who is the next one in front of this score? */
  rival(score: number): Rival | null;
  /** Has the server answered? */
  live?(): boolean;
  /** The raid of another day: not of tonight. */
  shut?: boolean;
  over(r: Result): void;
  /** A hint that this player has not seen yet? Each one comes 1 time. */
  hint(key: string): boolean;
}
export interface Run extends TouchEvents {
  readonly raid: Raid;
  /** What the buttons do. The page adds pause, sound, again and leave. */
  readonly buttons: Pick<HudEvents, "card" | "vote" | "call" | "more" | "pick" | "rent" | "cancel" | "jar" | "stop">;
  aim: SeatId | null;
  paused: boolean;
  /** 1 picture. The game calls it with the seconds that have passed. */
  tick(dt: number): void;
  result(): Result;
  end(): void;
}
/** Meters from the middle of The Cloud's face to its edge. */
const FACE = 2.6;
/** While the finger is down, a light NO falls after so many seconds and so many meters. */
const WIPE = { every: 0.07, meters: 0.9 } as const;
/** So many side by side are a heap: time to wipe. In the middle of the street, where he sees them. Not in the first seconds: a NO for each one comes first. */
const HEAP = { foes: 5, near: 3, x: 12, second: 5 } as const;
/** Before the first wave: so many seconds after his last press they come, when there is nothing more to build. And so many when he still could, but does nothing. */
const SOON = { done: 1.5, thinks: 4 } as const;
/** "Take your time": then a wave runs only so fast. */
const SLOW = 0.75;
/** Seconds between 2 cheers. Points come in heaps, and then he passes 3 others at once. */
const CHEER = 2.5;
/** The points of the pig fly to him first. */
const FLIGHT = 1.6;
/** Seconds between the end and the card. The last thing walks away, or the sun is up, and the picture stands. */
const LAST = { empty: 1.8, home: 1.8, stop: 0.4 } as const;
/** These hints say something else to somebody who plays with keys. */
const KEYED: readonly string[] = ["build", "crystal", "up", "thief", "vote", "ad", "phisher"];

export function startRaid(made: Made, parts: { view: RaidView; hud: RaidHud; sound: RaidSound }, o: RaidOptions, state: Pick<HudState, "sound" | "slow" | "keys">): Run {
  const { view, hud, sound } = parts;
  const raid = new Raid(o.seed);
  const log = new Recorder();
  if (o.bot && o.from) {
    // To play 9 waves would stop a phone for a second. So the council simply sits down.
    raid.wave = o.from.wave;
    for (const seat of SEATS)
      for (const c of [{ k: "build", seat, lot: GOOD[seat] }, { k: "up", seat }, { k: "up", seat }] as const) {
        raid.purse = 1000;
        raid.do(c);
      }
    raid.do({ k: "call" });
    for (let i = 0; i < o.from.second * TICKS; i++) {
      const c = o.bot.think(raid);
      if (c) raid.do(c);
      raid.step();
    }
    raid.drain();
    view.low();
  }
  let rest = 0;
  let over = false;
  /** Seconds since his last press. */
  let idle = 0;
  /** "Take your time": the break is over, and they stand still until he says BRING IT. */
  let waits = false;
  let called = false;
  /** Where the last light NO of each finger fell. Not in the list = this finger is up. */
  const wipes = new Map<number, { x: number; z: number; t: number }>();
  let lot: number | null = null;

  // ---------------------------------------------------------------- what the end card wants to know
  let why: Result["why"] = "stop";
  /** 1 letter for each wave: o = nothing was stolen, s = something was, x = they got it all. */
  let marks = "";
  /** Who has a thing in his hands, and what was lost in this wave to whom. */
  const holds = new Map<number, Taker>();
  let lost = new Map<Taker, number>();
  let spilled = false;
  /** His own NO has pulled the last cable out of The Cloud. */
  let plug = false;
  /** The best that GO HOME has offered him. */
  let missed: Result["missed"] = null;
  function note(n: News): void {
    if (n.k === "wave") {
      lost = new Map();
      spilled = false;
    } else if (n.k === "theft") holds.set(n.thing, n.foe.kind);
    else if (n.k === "back") holds.delete(n.thing);
    else if (n.k === "cat") spilled = n.step === "push";
    else if (n.k === "lost") {
      // A thing that nobody has carried away: the coffee, or the bill of the turret.
      const who = holds.get(n.thing) ?? (spilled ? "cat" : "rent");
      holds.delete(n.thing);
      lost.set(who, (lost.get(who) ?? 0) + 1);
    } else if (n.k === "pig" && n.step === "yours") cheer = Math.max(cheer, FLIGHT);
    else if (n.k === "down") plug ||= n.foe.kind === "cloud" && n.by === "you";
    else if (n.k === "clear") marks += n.perfect ? "o" : "s";
    else if (n.k === "pick") {
      const all = raid.score + raid.pig + raid.homeBonus;
      if (raid.homeBonus && all > (missed?.score ?? 0)) missed = { score: all, wave: raid.wave - 1 };
    } else if (n.k === "over") {
      why = n.why;
      if (why === "empty") marks += "x";
    }
  }
  /** Who took the most in the last wave. */
  function cause(): Result["cause"] {
    const all = new Map(lost);
    for (const who of holds.values()) all.set(who, (all.get(who) ?? 0) + 1);
    let best: Result["cause"] = null;
    for (const [kind, n] of all) if (!best || n > best.n) best = { kind, n };
    return best;
  }

  // ---------------------------------------------------------------- what he presses
  const press = (c: Cmd): boolean => {
    if (run.paused || over) return false;
    const { tick } = raid;
    if (!raid.do(c)) return false;
    idle = 0;
    if (!o.bot) log.add(tick, c);
    return true;
  };
  /** That does not work now. The button says why. */
  const refuse = (what: Refused): void => {
    if (run.paused || raid.over) return;
    idle = 0;
    sound.cue("deny");
    hud.refuse(what);
  };
  const drop = (): void => {
    run.aim = lot = null;
    view.aim(null, null, raid);
  };
  /** Somebody can tap a card at any time, also without the crystals for it. Then the card says how much is missing. */
  const card = (seat: SeatId): void => {
    const sits = raid.seat(seat);
    if (sits) {
      drop();
      return void (press(sits.ad ? { k: "rip", seat } : { k: "up", seat }) || refuse(seat));
    }
    if (run.aim === seat) {
      drop();
      return made.audio.play("click");
    }
    drop();
    idle = 0;
    if (raid.isAway(seat) || raid.purse < raid.price(seat)) return refuse(seat);
    run.aim = seat;
    made.audio.play("click");
    view.aim(seat, null, raid);
  };
  const build = (at: number): boolean => {
    const { aim } = run;
    if (!aim || !press({ k: "build", seat: aim, lot: at })) return false;
    drop();
    return true;
  };
  const call = (): void => {
    // They have waited for him. Then he is not early, and there is nothing to tell the server.
    if (waits && !run.paused) waits = false;
    else press({ k: "call" });
  };
  const no = (x: number, z: number, id: number): void => {
    press({ k: "no", x: round(x), z: round(z), id });
    // "Out of breath" is news too, but it is no press.
    if (!o.bot) spread();
  };

  // ---------------------------------------------------------------- hints: at the moment when somebody needs them, and only 1 time
  const hint = (key: string, values?: Record<string, string>): void => {
    if (!o.bot && o.hint(key)) hud.say(made.w(state.keys && KEYED.includes(key) ? `hint.${key}_keys` : `hint.${key}`, values), 4);
  };
  function heap(): boolean {
    // 1 order at a time: first the thief.
    if (raid.foes.some((f) => f.yours)) return false;
    const all = raid.foes.filter((f) => f.kind === "cookie" && f.mode !== "gone" && Math.abs(f.x) < HEAP.x);
    return all.some((a) => all.filter((b) => Math.hypot(a.x - b.x, a.z - b.z) < HEAP.near).length >= HEAP.foes);
  }
  function hints(n: News): void {
    if (n.k === "break") {
      // In the first raid the big words say this one.
      if (n.wave === 1 && !o.first) hint("build");
      else if (n.wave === 3) hint("up");
      else if (n.wave === 4) hint("call");
    } else if (n.k === "come") {
      if (n.foe.kind === "phisher") hint("phisher");
      else if (n.foe.kind === "cookie" && !state.keys && raid.clock > HEAP.second * TICKS && heap()) hint("wipe");
    } else if (n.k === "down") {
      if (raid.vote >= 1 && raid.seats.length > 1 && raid.phase === "wave") hint("vote");
    } else if (n.k === "theft") {
      // The one who runs away with the words over his head needs no other ones.
      if (n.foe.mode !== "gone" && !n.foe.yours) hint("thief", { thing: made.w(`thing.${THINGS[n.thing]}`) });
    } else if (n.k === "ad") {
      if (n.on) hint("ad");
    } else if (n.k === "built" && raid.seats.length === 1) hint("crystal");
  }

  // ---------------------------------------------------------------- the news go to the others
  /** Where something happened. */
  const place = (n: News): { x: number; y: number; z: number } | null => {
    if ("foe" in n && n.foe) return { x: n.foe.x, y: n.foe.y + 1, z: n.foe.z };
    if (n.k === "no") return { x: n.x, y: 0.4, z: n.z };
    if ("lot" in n) return { x: LOTS[n.lot]![0], y: 1.6, z: LOTS[n.lot]![1] };
    if ("seat" in n) {
      const s = raid.seat(n.seat);
      return s ? { x: LOTS[s.lot]![0], y: 1.6, z: LOTS[s.lot]![1] } : null;
    }
    return n.k === "lost" || n.k === "back" ? { x: DOOR[0], y: 2, z: DOOR[1] } : null;
  };
  const wide = made.stage.renderer.domElement;
  function spread(): void {
    for (const n of raid.drain()) {
      note(n);
      const p = place(n);
      const at = p ? view.screen(p.x, p.y, p.z) : null;
      view.news(n, raid);
      if (o.quiet) continue;
      hud.news(n, raid, at);
      const pan = at ? (at.x / Math.max(1, wide.clientWidth)) * 2 - 1 : 0;
      sound.news(n, raid, Math.max(-0.7, Math.min(0.7, pan * 0.7)));
      hints(n);
    }
  }

  // ---------------------------------------------------------------- what the time brings
  /** The next one in front of him, and somebody whom he has passed and who has not heard it yet. */
  let next: Rival | null = null;
  let passed: Rival | null = null;
  let cheer = 0;
  /** His points in the picture before this one. */
  let had = 0;
  function race(dt: number): void {
    const was = next;
    next = o.rival(raid.score);
    // Points come in heaps: 1 of them can carry him past a bot and past the friend who has dared him. The friend may also stand on the board with a better run, and then he is still the next one.
    const over = raid.score > had ? passes(had, raid.score, o.rival).who : null;
    had = raid.score;
    if (over?.dare) passed = over;
    // Nobody takes the place of the friend. His run of tonight and his run of another night have the same name.
    else if (was && raid.score >= was.score && (was.name !== next?.name || !!was.old !== !!next?.old) && !passed?.dare) passed = was;
    cheer -= dt;
    if (!passed || cheer > 0) return;
    hud.passed(passed, next);
    sound.cue(passed.dare || (!passed.rank && !passed.old && nobody(next)) ? "lead" : "pass");
    passed = null;
    cheer = CHEER;
  }
  let full = false;
  function listen(): void {
    const was = full;
    full = raid.vote >= 1 && raid.seats.length > 0;
    if (full && !was) sound.cue("ready");
  }
  /** Nothing more to build? Then nobody has to wait for his first thief. */
  function hurry(dt: number): void {
    idle += dt;
    if (raid.wave > 1 || raid.phase !== "break" || !raid.seats.length || run.aim || idle < SOON.done) return;
    const least = Math.min(...SEATS.filter((s) => !raid.isAway(s)).map((s) => raid.price(s)), raid.jar ? Infinity : raid.jarPrice);
    if (o.first) return void (least > raid.purse && call());
    // Who saves for the next helper knows what still grows in this break. That is no idle player.
    const grows = raid.garden.filter((c) => c.on).length + Math.ceil((raid.pause * DT) / GARDEN.every);
    if (least > raid.purse + grows * GARDEN.byHand || (idle >= SOON.thinks && !hud.reads)) call();
  }
  /** The thief of the first chase, where the eye sees him, also between 2 steps of the rules. */
  function chase(): HudState["chase"] {
    const f = raid.foes.find((f) => f.yours && f.mode === "flee" && f.carry.length);
    if (!f) return null;
    const k = rest / DT;
    const at = view.screen(f.px + (f.x - f.px) * k, 3.1, f.pz + (f.z - f.pz) * k);
    return { x: at.x, y: at.y, thing: f.carry[0]!, late: f.way < WAY[f.lane].edge + DOORSTEP.late };
  }

  /** The Cloud hangs in front of everything, also in front of the place where the score stands. */
  function face(): HudState["face"] {
    const f = raid.boss;
    if (!f || f.kind !== "cloud" || f.mode === "gone") return null;
    const { y } = BOSS.cloud;
    const { x, y: middle } = view.screen(f.x, y, f.z);
    return { x, y: middle, r: Math.abs(middle - view.screen(f.x, y + FACE, f.z).y) };
  }

  const run: Run = {
    raid,
    aim: null,
    paused: false,
    buttons: {
      card,
      vote: () => void (press({ k: "vote" }) || refuse("vote")),
      call,
      more: () => void press({ k: "more" }),
      pick: (i) => void press({ k: "pick", i }),
      rent: () => void press({ k: "rent" }),
      cancel: () => void press({ k: "cancel" }),
      jar: () => void (press({ k: "jar" }) || refuse("jar")),
      stop: () => void press({ k: "stop" }),
    },
    down(x, y, finger) {
      if (o.bot || run.paused || raid.phase === "pick" || raid.over) return;
      const u = view.under(x, y, raid);
      wipes.set(finger, { x: u.x, z: u.z, t: made.clock.t });
      // Who fights comes first: a NO may never be lost because a glowing place lies under it.
      if (u.foe) return no(u.x, u.z, u.foe);
      if (run.aim) {
        if (u.lot === null || !build(u.lot)) drop();
        return;
      }
      if (u.crystal !== null) return void press({ k: "take", i: u.crystal });
      if (u.cat) return void press({ k: "pet" });
      if (u.seat) return card(u.seat);
      if (u.rented) return void press({ k: "cancel" });
      no(u.x, u.z, 0);
    },
    drag(x, y, finger) {
      const from = wipes.get(finger);
      if (!from || o.bot || run.paused) return;
      const u = view.under(x, y, raid);
      if (u.crystal !== null) press({ k: "take", i: u.crystal });
      const far = Math.hypot(u.x - from.x, u.z - from.z);
      if (far < WIPE.meters || made.clock.t - from.t < WIPE.every) return;
      wipes.set(finger, { x: u.x, z: u.z, t: made.clock.t });
      press({ k: "wipe", x: round(u.x), z: round(u.z) });
    },
    up: (finger) => void wipes.delete(finger),
    hover(x, y) {
      // A mouse that moves belongs to somebody who thinks. But it stops nobody who has nothing more to buy.
      idle = Math.min(idle, SOON.done);
      if (!run.aim) return;
      const u = view.under(x, y, raid);
      if (u.lot === lot) return;
      lot = u.lot;
      view.aim(run.aim, lot, raid);
    },
    leave() {
      if (lot === null) return;
      lot = null;
      view.aim(run.aim, null, raid);
    },
    key(k: RaidKey) {
      if (o.bot) return;
      if (typeof k === "number") {
        // Nobody takes a card with a key before he can see it.
        if (raid.phase === "pick") return !hud.cards ? undefined : k <= raid.offer.length ? run.buttons.pick(k - 1) : k === 4 ? run.buttons.rent() : undefined;
        const seat = SEATS[k - 1];
        return seat ? card(seat) : k === 8 ? run.buttons.jar() : undefined;
      }
      const { aim } = run;
      const free = LOTS.map((_, i) => i).filter((i) => aim && raid.fits(aim, i));
      if (k === "no") {
        const f = raid.first();
        if (f) no(f.x, f.z, f.id);
      } else if (k === "vote") run.buttons.vote();
      else if (k === "more") run.buttons.more();
      else if (k === "home") {
        // Only on the 3 cards after a sunrise. Nobody ends his raid with 1 letter by mistake.
        if (raid.homeTimes > 1 && hud.cards) run.buttons.stop();
      } else if (k === "crystal") {
        if (raid.cat) return void press({ k: "pet" });
        const i = raid.garden.findIndex((c) => c.on);
        if (i >= 0) press({ k: "take", i });
      } else if (k === "escape") drop();
      else if (k === "enter") {
        if (aim) build(lot ?? (raid.fits(aim, GOOD[aim]) ? GOOD[aim] : free[0]!));
        else run.buttons.call();
      } else if (aim) {
        const step = k === "left" || k === "up" ? -1 : 1;
        const i = lot === null ? -1 : free.indexOf(lot);
        lot = free[(i + step + free.length) % free.length]!;
        view.aim(aim, lot, raid);
      }
    },
    tick(dt) {
      if (!run.paused && !over) {
        const slow = state.slow && !o.bot;
        rest = Math.min(rest + dt * view.tempo * (slow && raid.phase === "wave" ? SLOW : 1), 0.25);
        while (rest >= DT && !raid.over) {
          const last = raid.phase === "break" && raid.pause <= 1;
          if (slow && last && !called) waits = called = true;
          if (!last || !slow) waits = false;
          if (waits) {
            rest = 0;
            break;
          }
          if (!last) called = false;
          rest -= DT;
          if (o.bot) {
            const c = o.bot.think(raid);
            if (c) press(c);
          }
          raid.step();
          // Nobody can build with crystals that a bill has just taken.
          if (run.aim && raid.purse < raid.price(run.aim)) drop();
        }
        if (!o.bot && !state.slow) hurry(dt);
        spread();
        if (!o.quiet) {
          race(dt);
          listen();
        }
      }
      view.draw(raid, raid.over || raid.phase === "pick" ? 1 : rest / DT, made.clock.t, dt);
      if (!o.quiet) {
        hud.draw(raid, { ...state, aim: run.aim, paused: run.paused, first: !!o.first, rival: next, best: o.best, live: o.live?.() ?? false, shut: o.shut, chase: chase(), face: face() }, dt);
        sound.draw(raid, dt);
      }
      if (!raid.over || over) return;
      over = true;
      side(made.clock.wait(o.quiet ? 1 : LAST[why]).then(() => o.over(run.result())));
    },
    result() {
      const s = raid.stats;
      const dawns = Math.floor((raid.wave - 1) / 10);
      const all: [string, boolean][] = [
        ["whole", why === "home" && raid.home === THINGS.length], ["dawn", dawns > 0], ["never", dawns > 0 && !raid.rent.ever], ["plug", plug], ["more", s.more >= 3], ["all7", raid.seats.length === SEATS.length],
        ["perfect", s.perfect >= 5], ["late", s.late > 0], ["cat", s.pets >= 5], ["grandma", s.friends > 0 && !s.hurt], ["eyes", s.phish >= 3], ["combo", s.best >= 100], ["early", s.early >= 5],
      ];
      return {
        day: o.day, seed: o.seed, score: raid.score, wave: raid.wave, dawns, splits: [...raid.splits], log: log.text(), feats: all.filter(([, yes]) => yes).map(([id]) => id),
        why, left: raid.home, times: raid.went.times, bonus: raid.went.points, pig: s.pig, missed: missed && missed.score > raid.score ? missed : null, rent: s.rentPaid, rentTook: s.rentTook, marks, cause: why === "empty" ? cause() : null,
      };
    },
    end() {
      over = true;
      view.reset();
      hud.reset();
      sound.reset();
    },
  };
  return run;
}
