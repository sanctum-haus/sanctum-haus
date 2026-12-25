// Is the raid fair, does each run end, and does the server get the same score as the player?
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { GOOD, LOTS, SEATS } from "../src/game/numbers.ts";
import { Bot, HABITS, type HabitId } from "../src/game/raid/bots.ts";
import {
  BOSS, BREAK, CARDS, CAT, CHAIR, COMBO, DAWN, DOORSTEP, EDGE, FOES, GOLD, HIDER, JAR, LAST_WAVE, MORE, NO, PLANS, PRICE, SAVE, SEAT, SPECIAL, TWISTS, VOICE, WAVES_PER_NIGHT,
} from "../src/game/raid/data.ts";
import { MOST, play, read, Recorder, round } from "../src/game/raid/replay.ts";
import { dayOf, endOf, hash, random, seedOf } from "../src/game/raid/rng.ts";
import { cable, Raid, seen, WAY } from "../src/game/raid/sim.ts";
import { THINGS, TICKS, type Cmd, type Foe, type FoeKind, type LaneId, type News, type SeatId } from "../src/game/raid/types.ts";

/** Somebody plays a whole raid. */
function run(who: HabitId, seed: number, dice = seed + 1): { g: Raid; tape: Recorder } {
  const g = new Raid(seed, true);
  const bot = new Bot(HABITS[who], dice);
  const tape = new Recorder();
  while (!g.over && g.tick < MOST.ticks) {
    let c = bot.think(g);
    if (c && (c.k === "no" || c.k === "wipe")) c = { ...c, x: round(c.x), z: round(c.z) };
    const { tick } = g;
    if (c && g.do(c)) tape.add(tick, c);
    else if (g.phase === "pick") throw new Error(`wave ${g.wave}: the cards lie there, and he can take none`);
    if (g.phase !== "pick") g.step();
  }
  return { g, tape };
}
const seeds = (n: number, from = 0) => Array.from({ length: n }, (_, i) => seedOf(`test-${from + i}`));
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!;

test("the same seed and the same presses give the same score, everywhere", () => {
  for (const [i, seed] of seeds(12).entries()) {
    const who = (["first", "second", "good", "best"] as const)[i % 4]!;
    const { g, tape } = run(who, seed);
    const again = play(seed, tape.text());
    assert.equal(again.score, g.score, `${who} on ${seed}`);
    assert.equal(again.wave, g.wave);
    assert.equal(again.digest(), g.digest());
    assert.deepEqual(again.splits, g.splits);
    assert.deepEqual(again.stats, g.stats);
  }
});

test("another day is another raid, and nothing in it comes from outside", () => {
  assert.notEqual(seedOf("2026-12-25"), seedOf("2026-12-26"));
  assert.equal(dayOf(new Date("2026-12-25T23:30:00-05:00")), "2026-12-25", "nobody's evening is cut in 2");
  assert.equal(dayOf(new Date("2026-12-26T04:59:59-05:00")), "2026-12-25");
  assert.equal(dayOf(new Date("2026-12-26T05:00:00-05:00")), "2026-12-26", "the next raid begins at the same moment for everybody");
  assert.equal(endOf("2026-12-25").toISOString(), "2026-12-26T10:00:00.000Z");
  const plans = new Set(seeds(30).map((s) => Array.from({ length: 10 }, (_, w) => new Raid(s, true).planOf(w + 1).title).join()));
  assert.ok(plans.size > 8, `${plans.size} different orders in 30 days`);
  // Each machine must count the same: no sine, no power, no chance and no clock of the machine.
  for (const f of ["sim", "data", "rng", "replay"]) {
    const code = fs.readFileSync(new URL(`../src/game/raid/${f}.ts`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(code, /\*\*|Math\.(?:random|sin|cos|tan|atan2?|pow|exp|log\w*|hypot|cbrt)\b|Date\.now|new Date\(\)|performance\./, `${f}.ts`);
  }
});

test("chance is spread evenly", () => {
  const r = random(hash("dice"));
  const box = Array.from({ length: 10 }, () => 0);
  for (let i = 0; i < 20_000; i++) box[Math.floor(r() * 10)]!++;
  for (const n of box) assert.ok(n > 1800 && n < 2200, `${n}`);
});

test("a tape that somebody has written by hand is refused", () => {
  const seed = seedOf("2026-12-25");
  assert.throws(() => read("not a run!"), /no run/);
  assert.throws(() => read("A".repeat(MOST.bytes * 2)), /no run/);
  // Presses that cannot have happened: a seat without crystals, a vote without votes, a crystal 2 times.
  for (const list of [
    [{ k: "vote" }],
    [{ k: "take", i: 0 }, { k: "take", i: 0 }],
    [{ k: "up", seat: "windu" }],
    [{ k: "build", seat: "windu", lot: 0 }, { k: "build", seat: "windu", lot: 1 }],
    [{ k: "stop" }, { k: "call" }],
    [{ k: "pick", i: 0 }],
    [{ k: "more" }],
  ] as Cmd[][]) {
    const tape = new Recorder();
    for (const c of list) tape.add(5, c);
    assert.throws(() => play(seed, tape.text()), /did not happen/, JSON.stringify(list));
  }
  // Nobody can say NO faster than the breath comes back.
  const fast = new Recorder();
  for (let i = 0; i < 60; i++) fast.add(1 + Math.floor(i / 20), { k: "no", x: 0, z: 0, id: 0 });
  assert.throws(() => play(seed, fast.text()), /did not happen/);
});

test("the council votes only when it is ready, and grandma never gets a NO from it", () => {
  const g = new Raid(seedOf("vote"));
  assert.ok(g.do({ k: "build", seat: "windu", lot: 0 }));
  assert.equal(g.do({ k: "vote" }), false, "nobody has come yet");
  assert.ok(g.do({ k: "call" }));
  while (!g.foes.length) g.step();
  g.vote = 1;
  assert.equal(g.do({ k: "vote" }), false, "somebody comes, but nobody can hear it yet");
  while (!g.foes.some(seen)) g.step();
  g.vote = 0.99;
  assert.equal(g.do({ k: "vote" }), false, "99 percent are not enough");
  g.vote = 1;
  const { down } = g.stats;
  assert.ok(g.do({ k: "vote" }));
  assert.ok(g.stats.down > down && g.vote < 1 && g.stats.votes === 1);
  assert.equal(g.do({ k: "vote" }), false, "not 2 times");
});

test("each press comes back out of the tape as it went in", () => {
  const list: [number, Cmd][] = [
    [0, { k: "no", x: -24.9, z: 25, id: 0 }], [3, { k: "no", x: 0.1, z: -0.1, id: 70_000 }], [18, { k: "wipe", x: 12.3, z: -4.5 }], [40, { k: "take", i: 7 }],
    [400, { k: "build", seat: "mothma", lot: LOTS.length - 1 }], [400, { k: "up", seat: "yoda" }], [2000, { k: "rip", seat: "cilghal" }], [2000, { k: "vote" }],
    [2001, { k: "call" }], [9000, { k: "pick", i: 2 }], [9000, { k: "rent" }], [9001, { k: "cancel" }], [9001, { k: "jar" }], [9002, { k: "pet" }], [9003, { k: "stop" }], [9004, { k: "more" }],
  ];
  const tape = new Recorder();
  for (const [t, c] of list) tape.add(t, c);
  assert.deepEqual(read(tape.text()).map((p) => [p.tick, p.c]), list);
});

test("each run ends, the numbers stay whole, and nothing is ever at 2 places", () => {
  for (const seed of seeds(6, 100))
    for (const who of Object.keys(HABITS) as HabitId[]) {
      const g = new Raid(seed);
      const bot = new Bot(HABITS[who], 3);
      let score = 0;
      let hurt = 0;
      while (!g.over && g.tick < MOST.ticks) {
        const c = bot.think(g);
        if (c) g.do(c);
        if (g.phase !== "pick") g.step();
        assert.ok(g.purse >= 0 && Number.isInteger(g.purse), `${who}: crystals ${g.purse}`);
        assert.ok(g.breath >= 0 && g.breath <= g.breathMost + 1e-9);
        assert.ok(g.vote >= 0 && g.vote <= 1);
        // Only somebody who shouts at his own grandma loses points.
        if (g.score < score) assert.ok(g.stats.hurt > hurt, `${who}: the score fell`);
        score = g.score;
        hurt = g.stats.hurt;
        const out = g.foes.flatMap((f) => (f.mode === "gone" ? [] : f.carry));
        assert.equal(new Set(out).size, out.length, "2 thieves carry the same thing");
        for (const i of out) assert.equal(g.things[i]!.at, "out");
        assert.equal(out.length, g.things.filter((t) => t.at === "out").length, `${who}: a thing is out, and nobody has it`);
        g.drain();
      }
      assert.ok(g.over, `${who} still plays after ${g.tick / TICKS / 60} minutes`);
      assert.equal(new Set(g.seats.map((s) => s.lot)).size, g.seats.length);
    }
});

test("no run goes on for ever, also when somebody is lucky with his cards", () => {
  for (const who of ["second", "good", "best"] as const)
    for (const seed of seeds(40, 300)) {
      const { g } = run(who, seed);
      assert.ok(g.wave <= 32 && g.tick < 25 * 60 * TICKS, `${who} on ${seed}: wave ${g.wave}, ${(g.tick / TICKS / 60).toFixed(1)} minutes`);
    }
  // Also somebody who never goes home comes to an end.
  for (const seed of seeds(20, 340)) {
    const g = new Raid(seed, true);
    const bot = new Bot({ ...HABITS.best, leaves: 0 }, 7);
    while (!g.over && g.tick < MOST.ticks) {
      const c = bot.think(g);
      if (c) g.do(c);
      if (g.phase !== "pick") g.step();
    }
    assert.ok(g.over && g.wave <= LAST_WAVE + 1 && g.tick < 20 * 60 * TICKS, `wave ${g.wave}, ${(g.tick / TICKS / 60).toFixed(1)} minutes`);
  }
  // All cards taken: the raid goes on without a choice.
  const g = new Raid(seedOf("full"), true);
  for (const c of CARDS) g.cards[c.id] = c.most;
  while (!g.over && g.wave < 3) {
    g.things.forEach((t) => (t.at = "home"));
    g.step();
    assert.notEqual(g.phase, "pick");
  }
  assert.equal(g.wave, 3);
});

test("the last minute: who still owns something keeps the haus", () => {
  const g = new Raid(seedOf("long"));
  g.tick = MOST.ticks - 2;
  g.step();
  assert.equal(g.over, false);
  g.step();
  assert.ok(g.over);
  assert.deepEqual(g.drain().at(-1), { k: "over", why: "stop" });
});

test("who does nothing loses soon, and who does half of it does not see the sun", () => {
  const list = seeds(20, 200);
  const waves = (who: HabitId) => list.map((s) => run(who, s).g.wave);
  assert.ok(Math.max(...waves("nobody")) <= 6, "nobody at the keys");
  assert.ok(middle(waves("nobody")) >= 3, "he sees what happens before he loses");
  assert.ok(Math.max(...waves("onlyNo")) <= WAVES_PER_NIGHT, "only NO, no council");
});

test("a first player gets far, a good one sees the sunrise, and skill pays", () => {
  const list = seeds(30, 300);
  const all = (who: HabitId) => list.map((s) => run(who, s).g);
  const first = all("first");
  const second = all("second");
  const good = all("good");
  const best = all("best");
  const waves = (r: Raid[]) => middle(r.map((g) => g.wave));
  const score = (r: Raid[]) => middle(r.map((g) => g.score));
  const dawn = (r: Raid[]) => r.filter((g) => g.wave > WAVES_PER_NIGHT).length / r.length;
  assert.ok(waves(first) >= 7 && waves(first) <= 11, `the first run ends in wave ${waves(first)}`);
  assert.ok(dawn(first) < 0.35, "the first run is not a gift");
  assert.ok(dawn(second) > 0.4, "the second run can do it");
  assert.ok(dawn(good) > 0.7);
  assert.ok(score(second) > 1.5 * score(first), `${score(first)} and ${score(second)}`);
  assert.ok(score(best) > score(second), `${score(second)} and ${score(best)}`);
});

test("each card, each foe and each twist can come", () => {
  const cards = new Set<string>();
  const foes = new Set<string>();
  const twists = new Set<string>();
  for (const seed of seeds(40, 400)) {
    const g = new Raid(seed);
    twists.add(g.twist.id);
    const bot = new Bot(HABITS.good, 5);
    while (!g.over && g.tick < 14 * 60 * TICKS) {
      const c = bot.think(g);
      if (c) g.do(c);
      if (g.phase !== "pick") g.step();
      for (const n of g.drain()) {
        if (n.k === "come") foes.add(n.foe.kind);
        if (n.k === "pick") {
          assert.equal(n.offer.length, 3);
          assert.equal(new Set(n.offer).size, 3, "3 different cards");
          for (const o of n.offer) cards.add(o);
        }
      }
    }
  }
  assert.deepEqual([...cards].sort(), CARDS.map((c) => c.id).sort());
  assert.deepEqual([...foes].sort(), Object.keys(FOES).sort());
  assert.deepEqual([...twists].sort(), TWISTS.map((t) => t.id).sort());
});

test("the bosses stand where they should, and everybody has a way to the door", () => {
  for (const seed of seeds(10, 500)) {
    const g = new Raid(seed, true);
    for (const night of [1, 2, 3]) assert.equal(g.planOf(night * WAVES_PER_NIGHT).boss, "cloud", `the last wave of night ${night} is the cloud`);
    assert.ok(Array.from({ length: 9 }, (_, i) => g.planOf(i + 1).boss).includes("terms"));
    for (let w = 1; w <= 30; w++) assert.ok(PLANS[Object.keys(PLANS).find((k) => PLANS[k] === g.planOf(w))!]);
  }
  for (const way of Object.values(WAY)) assert.ok(way.long > 15 && way.parts.length >= 1);
});

test("the free turret tells the truth about rent", () => {
  // Take it, and the bills come: 0, then more each time. 3 presses end it.
  const seed = seedOf("rent");
  const g = new Raid(seed);
  const news: News[] = [];
  const bot = new Bot(HABITS.good, 9);
  while (!g.over && !(g.phase === "pick" && g.rentOffer)) {
    const c = bot.think(g);
    if (c) g.do(c);
    if (g.phase !== "pick") g.step();
  }
  assert.ok(g.rentOffer, "the offer comes after wave 1");
  assert.ok(g.do({ k: "rent" }));
  while (!g.over && g.wave < 6) {
    const c = bot.think(g);
    if (c) g.do(c);
    if (g.phase !== "pick") g.step();
    news.push(...g.drain());
  }
  const bills = news.flatMap((n) => (n.k === "rent" && n.step === "bill" ? [n.price] : []));
  assert.ok(bills.length >= 2);
  for (let i = 1; i < bills.length; i++) assert.ok(bills[i]! > bills[i - 1]!, `${bills}`);
  // The end card says what FREE has cost: crystals, and a thing for the bill that he cannot pay.
  assert.ok(g.stats.rentPaid > 0 && g.stats.rentPaid <= bills.reduce((a, b) => a + b, 0));
  for (const purse of [9_000, 7]) {
    while (g.phase !== "break") {
      if (g.phase === "pick") g.do({ k: "pick", i: 0 });
      g.step();
    }
    const { rentPaid, rentTook } = g.stats;
    const price = g.rentPrice;
    g.purse = purse;
    assert.ok(g.do({ k: "call" }));
    const enough = purse > price;
    assert.deepEqual([g.stats.rentPaid - rentPaid, g.stats.rentTook - rentTook, g.purse], enough ? [price, 0, purse - price] : [purse, 1, 0]);
  }
  assert.ok(g.do({ k: "cancel" }) && g.do({ k: "cancel" }) && g.rent.on, "2 presses are not enough");
  assert.ok(g.do({ k: "cancel" }) && !g.rent.on);
  assert.equal(g.do({ k: "cancel" }), false);
});

test("after level 3 a seat turns golden: dearer each time, and stronger", () => {
  /** A raid with 1 rich player and 1 seat, that is so many times golden. */
  const golden = (times: number): Raid => {
    const g = new Raid(seedOf("gold"));
    g.purse = 100_000;
    assert.ok(g.do({ k: "build", seat: "windu", lot: 0 }));
    for (let n = 0; n < 2 + times; n++) assert.ok(g.do({ k: "up", seat: "windu" }));
    return g;
  };
  /** How hard is the first word that it says? */
  const word = (g: Raid): number => {
    while (!g.over) {
      g.step();
      for (const n of g.drain()) if (n.k === "word") return n.power;
    }
    return 0;
  };
  const plain = golden(0);
  assert.deepEqual([plain.seats[0]!.level, plain.seats[0]!.gold, plain.price("windu")], [3, 0, PRICE.gold]);
  const g = golden(2);
  assert.deepEqual([g.seats[0]!.level, g.seats[0]!.gold, g.price("windu")], [3, 2, PRICE.gold + 2 * PRICE.moreGold]);
  assert.equal(plain.purse - g.purse, 2 * PRICE.gold + PRICE.moreGold, "he pays for each time");
  assert.ok(g.power > plain.power, "your own NO grows with your council");
  g.purse = g.price("windu") - 1;
  assert.equal(g.do({ k: "up", seat: "windu" }), false, "not without the crystals");
  assert.ok(Math.abs(word(g) / word(plain) - (1 + 2 * GOLD)) < 1e-9);
});

test("a good player always finds something to buy", () => {
  const heap: number[] = [];
  for (const seed of seeds(12, 600)) {
    const g = new Raid(seed, true);
    const bot = new Bot({ ...HABITS.best, leaves: 0 }, 4);
    let wave = 1;
    while (!g.over && g.tick < MOST.ticks) {
      const c = bot.think(g);
      if (c) g.do(c);
      if (g.phase !== "pick") g.step();
      if (g.wave !== wave) {
        wave = g.wave;
        if (wave > WAVES_PER_NIGHT + 1) heap.push(g.purse);
      }
    }
  }
  assert.ok(heap.length > 20 && middle(heap) < PRICE.gold, `${middle(heap)} crystals lie around`);
});

test("the numbers fit together", () => {
  assert.equal(THINGS.length, 10);
  assert.equal(SEATS.length, 7);
  assert.ok(SEATS.length < 16 && LOTS.length < 16, "a seat and a place share 1 byte on the tape");
  assert.equal(new Set(CARDS.map((c) => c.id)).size, CARDS.length);
});

// ---------------------------------------------------------------- 1 rule at a time

/** A raid in the middle of a wave, with nobody in it. */
function field(name = "field", wave = 1, seats: readonly [SeatId, number][] = []): Raid {
  const g = new Raid(seedOf(name), false, TWISTS[0]);
  g.purse = 100_000;
  // All of them are here from this wave on.
  g.wave = CHAIR.away;
  for (const [seat, lot] of seats) assert.ok(g.do({ k: "build", seat, lot }));
  g.wave = wave;
  g.do({ k: "call" });
  while (g.foes.length < 1) g.step();
  g.foes = [];
  (g as unknown as { next: number }).next = 1e9;
  g.drain();
  return g;
}
/** Somebody comes, and stands so far on his way. */
function put(g: Raid, kind: FoeKind, lane: LaneId, way?: number): Foe {
  const f = (g as unknown as { arrive(a: object, way?: number): Foe }).arrive({ tick: 0, kind, lane, off: 0, renewed: false }, way);
  if (f.kind === "terms" || f.kind === "cloud") g.boss = f;
  return f;
}
const walk = (g: Raid, seconds: number, each?: () => void): void => {
  for (let i = 0; i < seconds * TICKS && !g.over; i++) {
    g.step();
    each?.();
  }
};
const tap = (g: Raid, f: Foe): boolean => {
  g.breath = 6;
  return g.do({ k: "no", x: f.x, z: f.z, id: f.id });
};
/** It is the morning after a night: 3 cards lie there. */
function morning(night = 1, home = 10): Raid {
  const g = field("morning", night * WAVES_PER_NIGHT);
  g.score = 100_000;
  g.things.forEach((t, i) => (t.at = i < home ? "home" : "gone"));
  g.step();
  assert.equal(g.phase, "pick");
  g.score = 100_000;
  g.things.forEach((t, i) => (t.at = i < home ? "home" : "gone"));
  return g;
}

test("who goes home after a sunrise gets 10 percent more for each thing that is still his", () => {
  for (const [night, home, times] of [[1, 10, 2], [1, 4, 1.4], [2, 10, 3], [2, 5, 2]] as const) {
    const g = morning(night, home);
    assert.ok(Math.abs(g.homeTimes - times) < 1e-9, `${g.homeTimes} times`);
    assert.equal(g.homeBonus, Math.round(100_000 * (times - 1)));
    assert.ok(g.do({ k: "stop" }));
    assert.equal(g.score, Math.round(100_000 * times));
    assert.deepEqual(g.drain().at(-1), { k: "over", why: "home" });
  }
  // The third sunrise sends him home.
  const end = field("end", LAST_WAVE);
  end.score = 100_000;
  end.things.forEach((x, i) => (x.at = i < 6 ? "home" : "gone"));
  end.step();
  assert.ok(end.over && end.home === 6 + DAWN.back);
  assert.deepEqual(end.drain().at(-1), { k: "over", why: "home" });
  assert.equal(end.score, Math.round(end.splits.at(-1)! * (1 + 3 * DAWN.home * end.home)));
  // Not before the sunrise, and not when he has chosen to stay.
  const early = field("early", 5);
  early.step();
  assert.deepEqual([early.phase, early.homeTimes, early.homeBonus], ["pick", 1, 0]);
  const late = morning();
  assert.ok(late.do({ k: "pick", i: 0 }));
  const { score } = late;
  assert.equal(late.homeTimes, 1);
  assert.ok(late.do({ k: "stop" }));
  assert.equal(late.score, score);
  assert.deepEqual(late.drain().at(-1), { k: "over", why: "stop" });
});

test("to stay is a real question: 1, 2 or 3 more waves are worth nearly the same, and who never goes loses a lot", () => {
  let [first, best, never] = [0, 0, 0];
  /** What is it worth to go home before wave 11, 12, 13, 14? */
  const plan = [0, 0, 0, 0];
  const days = new Set<number>();
  for (const seed of seeds(24, 700)) {
    const g = new Raid(seed, true);
    const bot = new Bot({ ...HABITS.good, leaves: 0 }, 11);
    let [wave, top, one, when] = [0, 0, 0, 0];
    const at: number[] = [];
    while (!g.over && g.wave <= 30) {
      if (g.phase === "pick" && g.homeBonus && g.wave !== wave) {
        wave = g.wave;
        const all = g.score + g.pig + g.homeBonus;
        one ||= all;
        at[wave - 11] = all;
        if (all > top) [top, when] = [all, wave];
      }
      const c = bot.think(g);
      if (c) g.do(c);
      if (g.phase !== "pick") g.step();
    }
    first += Math.log(one || g.score);
    best += Math.log(top || g.score);
    never += Math.log(g.score);
    plan.forEach((_, i) => (plan[i]! += at[i] ?? g.score));
    days.add(when);
  }
  for (const n of plan) assert.ok(n / plan[0]! > 0.75 && n / plan[0]! < 1.33, `${plan.map((x) => (x / plan[0]!).toFixed(2))}`);
  assert.ok(days.size >= 5, `the best moment: before wave ${[...days].sort((a, b) => a - b)}`);
  assert.ok(best - first > 24 * Math.log(1.3), "who finds the right moment wins");
  assert.ok(best - never > 24 * Math.log(1.2), "to stay for ever is no plan");
});

test("the Cloud stays in the picture: he turns before the edge of a phone, on both sides", () => {
  const g = field("cloud", 10);
  const f = put(g, "cloud", "sky");
  assert.equal(f.x, BOSS.cloud.x0, "he comes from outside");
  const [came, been] = [walk(g, 5), { least: 99, most: -99 }];
  assert.equal(came, undefined);
  walk(g, 40, () => Object.assign(been, { least: Math.min(been.least, f.x), most: Math.max(been.most, f.x) }));
  assert.ok(been.least < -10 && been.least > -10.8 && been.most > 10 && been.most < 10.8, JSON.stringify(been));
});

test("the Cloud hangs on 3 cables, and only your NO pulls them out", () => {
  const all = SEATS.map((s, i) => [s, i] as [SeatId, number]);
  const g = field("cloud", 10, all);
  for (const s of SEATS) for (let i = 0; i < 6; i++) g.do({ k: "up", seat: s });
  const f = put(g, "cloud", "sky");
  assert.equal(f.plugs, BOSS.cloud.plugs);
  walk(g, 45, () => (f.hp <= cable(f) ? undefined : assert.ok(f.hp > cable(f))));
  assert.deepEqual([f.mode, f.plugs, f.open], ["come", 3, true], "the council alone does not get past the first cable");
  assert.ok(Math.abs(f.hp - cable(f)) < 1e-6 && Math.abs(f.hp / f.full - 2 / 3) < 1e-3);
  for (const left of [2, 1]) {
    while (f.hp > cable(f) || !seen(f)) g.step();
    const { hp } = f;
    assert.ok(tap(g, f));
    assert.equal(f.plugs, left);
    assert.equal(f.open, false);
    // Now he starts again. Nobody can hurt him.
    tap(g, f);
    walk(g, BOSS.cloud.reboot - 0.2);
    assert.equal(f.hp, hp, "nothing hurts him while he starts again");
    assert.equal(f.plugs, left);
    walk(g, 6);
    assert.ok(f.hp < hp, "then it goes on");
  }
  while (f.hp > cable(f) || !seen(f)) g.step();
  assert.equal(g.boss, f);
  assert.equal(f.hp, 1);
  // With this one the combo goes up 1 step. The button knows that.
  g.combo = COMBO.steps[0][0] - 1;
  const prize = g.prize(f);
  const { score } = g;
  g.drain();
  assert.ok(tap(g, f));
  const down = g.drain().find((n) => n.k === "down" && n.foe === f);
  assert.ok(down?.k === "down" && down.by === "you" && down.points === prize, "the button has told the truth");
  assert.ok(g.score >= score + prize && g.boss === null);
});

test("the last point of Terry belongs to you, or to all of you together", () => {
  for (const by of ["you", "vote"] as const) {
    const g = field("terry", 5, SEATS.map((s, i) => [s, i]));
    for (const s of SEATS) for (let i = 0; i < 4; i++) g.do({ k: "up", seat: s });
    const f = put(g, "terms", "east", 14);
    f.hp = 40;
    walk(g, 5);
    assert.deepEqual([f.hp, f.mode === "gone"], [1, false], "the council stops at the last point");
    assert.equal(g.drain().filter((n) => n.k === "boss" && n.step === "yours").length, 1, "it says so 1 time");
    if (by === "you") assert.ok(tap(g, f));
    else {
      g.vote = 1;
      assert.ok(g.do({ k: "vote" }));
    }
    assert.equal(f.mode, "gone");
  }
});

test("a thing that you save in the last meters counts more, and only there", () => {
  for (const [way, late] of [[WAY.west.edge + DOORSTEP.late - 0.5, true], [WAY.west.edge + DOORSTEP.late + 2, false]] as const) {
    const g = field("late", 3);
    const f = put(g, "tracker", "west", way);
    f.mode = "flee";
    f.carry = [2];
    f.hp = 1;
    g.things[2]!.at = "out";
    g.combo = 20;
    const { score } = g;
    assert.ok(seen(f), "somebody can see him there");
    assert.ok(tap(g, f));
    const back = g.drain().find((n) => n.k === "back");
    assert.ok(back?.k === "back" && back.late === late);
    const kill = Math.round(FOES.tracker.points * 3 * 1.2 * NO.hand);
    assert.equal(g.score - score, (late ? SAVE.late * 3 : SAVE.points) + kill);
    assert.equal(g.stats.late, late ? 1 : 0);
  }
});

test("everybody starts just outside of the picture, and who runs away is gone there", () => {
  for (const lane of ["west", "east", "fence", "garden"] as const) {
    const g = field(`edge ${lane}`, 1);
    const f = put(g, "tracker", lane);
    assert.ok(Math.abs(Math.abs(f.x) - EDGE) < 1e-6 && !seen(f), `${lane}: ${f.x}`);
    walk(g, 0.6);
    assert.ok(seen(f), `${lane}: he must be there at once`);
    f.mode = "flee";
    walk(g, 1.2);
    assert.equal(f.mode, "gone");
  }
  assert.ok(EDGE > VOICE && EDGE < VOICE + 2);
  // In a real raid somebody is there nearly all the time.
  let [quiet, all] = [0, 0];
  for (const seed of seeds(6, 800)) {
    const g = new Raid(seed, true);
    const bot = new Bot(HABITS.first, 3);
    while (!g.over) {
      const c = bot.think(g);
      if (c) g.do(c);
      if (g.phase !== "pick") g.step();
      if (g.phase !== "wave") continue;
      all++;
      if (!g.foes.some((f) => f.kind !== "friend" && seen(f))) quiet++;
    }
  }
  assert.ok(quiet / all < 0.2, `${Math.round((100 * quiet) / all)} percent of the time nobody is there`);
});

test("the clock of the combo waits while nobody is there", () => {
  const g = field("combo", 3);
  g.cat = 1e6;
  g.combo = 30;
  g.comboWait = 10;
  walk(g, 5);
  assert.equal(g.combo, 30);
  put(g, "blimp", "sky");
  walk(g, COMBO.wait);
  assert.equal(g.combo, 15, "now it runs");
});

test("thieves who find nothing wait at the door", () => {
  const g = field("empty", 4);
  g.things.forEach((t, i) => (t.at = i ? "gone" : "home"));
  const a = put(g, "tracker", "west", WAY.west.long - 1);
  const b = put(g, "tracker", "west", WAY.west.long - 1.4);
  walk(g, 2.5);
  assert.deepEqual([a.mode, a.carry, b.mode, b.carry], ["flee", [0], "work", []]);
  a.hp = 1;
  assert.ok(tap(g, a));
  assert.equal(g.things[0]!.at, "home");
  walk(g, 0.2);
  assert.deepEqual([b.mode, b.carry], ["flee", [0]], "it was home for 1 moment");
});

test("the backup opens when nothing is left, and the next one is 2 times as dear", () => {
  const g = field("jar", 4);
  g.purse = 1000;
  assert.equal(g.jarPrice, PRICE.jar);
  assert.ok(g.do({ k: "jar" }));
  assert.equal(g.do({ k: "jar" }), false, "1 at a time");
  g.cat = 1e6;
  g.things.forEach((t) => (t.at = "gone"));
  g.step();
  assert.deepEqual([g.over, g.home, g.jar, g.jarPrice], [false, JAR.back, false, 2 * PRICE.jar]);
  assert.ok(g.drain().some((n) => n.k === "jar" && n.step === "saved"));
  g.things.forEach((t) => (t.at = "gone"));
  g.step();
  assert.ok(g.over, "without a backup it is over");
});

test("the cat: 5 times is enough, and she leaves the mug alone", () => {
  const g = field("cat", 7);
  g.cat = CAT.wait * TICKS;
  g.pets = 0;
  for (let i = 1; i <= CAT.pets; i++) {
    assert.ok(g.do({ k: "pet" }));
    assert.equal(g.drain().at(-1)!.k === "cat" && g.cat === 0, i === CAT.pets);
  }
  assert.equal(g.do({ k: "pet" }), false, "she is gone");
  g.drain();
  put(g, "blimp", "sky");
  walk(g, 6);
  assert.ok(!g.drain().some((n) => n.k === "cat"), "nothing falls");
  assert.equal(g.home, 10);
});

/** Everybody of this wave is gone, and nobody else comes. */
function sweep(g: Raid): void {
  g.foes = [];
  Object.assign(g, { next: 1e9, later: [], cat: 0, boss: null });
  while (g.phase === "wave") g.step();
}
/** The break before this wave. */
function rest(wave: number, name = "more"): Raid {
  const g = new Raid(seedOf(name), false, TWISTS[0]);
  g.wave = wave;
  g.drain();
  return g;
}
const steal = (g: Raid, thing = 0): void => (g as unknown as { lose(i: number): void }).lose(thing);
const pigs = (g: Raid): string[] => g.drain().flatMap((n) => (n.k === "pig" ? [`${n.step} ${n.n}`] : []));

test("no card makes a finger that beats everybody for ever", () => {
  // In wave 25 only the smallest part of a NO counts, and "Louder NO" does not change that part.
  const part = (loud: number, boss = false): number => {
    const g = field("least", 25);
    g.cards.loud = loud;
    const f = put(g, boss ? "terms" : "hiker", "west", 12);
    const { hp } = f;
    tap(g, f);
    return (hp - f.hp) / hp;
  };
  for (const loud of [0, 1, 3]) {
    assert.ok(Math.abs(part(loud) - NO.least) < 1e-9, `${loud} cards: ${part(loud)}`);
    assert.ok(Math.abs(part(loud, true) - NO.leastBoss) < 1e-9);
  }
});

test("BRING MORE: 2 times as many, and all their points go into the pig too", () => {
  assert.equal(rest(1).do({ k: "more" }), false);
  assert.equal(rest(MORE.from - 1).do({ k: "more" }), false, "not in the first waves");
  const list = (g: Raid) => (g as unknown as { list: { kind: string }[] }).list;
  for (const wave of [3, 6, 9]) {
    const [a, b] = (["call", "more"] as const).map((k) => {
      const g = rest(wave);
      g.pause = 0;
      assert.ok(g.do({ k }));
      return g;
    }) as [Raid, Raid];
    const count = (g: Raid) => list(g).filter((x) => x.kind !== "friend" && x.kind !== "terms" && x.kind !== "cloud").length;
    assert.ok(Math.abs(count(b) / count(a) - MORE.crowd) < 0.05, `${count(a)} and ${count(b)}`);
    const [usual, hot] = [a, b].map((g) => {
      const f = put(g, "tracker", "west", 12);
      f.hp = 1;
      const { purse } = g;
      assert.ok(tap(g, f));
      return { score: g.score, pig: g.pig, pay: g.purse - purse };
    }) as [{ score: number; pig: number; pay: number }, { score: number; pig: number; pay: number }];
    assert.equal(hot.score, usual.score, "1 thief is worth the same");
    assert.deepEqual([usual.pig, hot.pig], [0, hot.score]);
    assert.ok(hot.pay < usual.pay, "more points, not more crystals");
    sweep(b);
    // Nothing is gone: he keeps the pig, and the next wave is a usual one again.
    assert.deepEqual([b.hot, b.stats.more, b.pig], [false, 1, b.score]);
    assert.deepEqual(pigs(b), [`fed ${b.pig}`]);
  }
});

test("the pig is his as soon as he does not ask for more", () => {
  for (const how of ["call", "wait", "more"] as const) {
    const g = rest(4);
    g.do({ k: "more" });
    g.score = g.pig = 5000;
    sweep(g);
    const { score, pig } = g;
    assert.ok(pig > 5000, "a wave without a loss feeds it too");
    g.do({ k: "pick", i: 0 });
    pigs(g);
    assert.equal(g.pig, pig, "it stands there and waits");
    g.pause = 1;
    if (how === "wait") g.step();
    else assert.ok(g.do({ k: how }));
    assert.equal(g.phase, "wave");
    const early = how === "wait" ? 0 : Math.round((1 / TICKS) * BREAK.early * g.wave);
    if (how === "more") {
      assert.deepEqual([g.score, g.pig], [score + early, pig], "it goes on growing");
      assert.deepEqual(pigs(g), []);
      put(g, "tracker", "west", 12).hp = 1;
      tap(g, g.foes[0]!);
      assert.ok(g.pig > pig);
    } else {
      assert.deepEqual([g.score, g.pig], [score + early + pig, 0]);
      assert.deepEqual(pigs(g), [`yours ${pig}`]);
      assert.equal(g.stats.pig, pig);
    }
  }
});

test("1 thing is gone, and the pig is gone too", () => {
  const g = rest(4);
  g.do({ k: "more" });
  g.score = g.pig = 5000;
  // Somebody only carries it: the pig still stands there.
  g.things[2]!.at = "out";
  g.step();
  assert.equal(g.pig, 5000);
  steal(g, 2);
  assert.deepEqual([g.pig, g.score], [0, 5000], "what he has, he has");
  assert.deepEqual(pigs(g), ["gone 5000"]);
  const f = put(g, "tracker", "west", 12);
  f.hp = 1;
  tap(g, f);
  assert.ok(g.score > 5000);
  assert.equal(g.pig, 0, "nobody feeds a pig that is not there");
  steal(g, 3);
  sweep(g);
  assert.deepEqual(pigs(g), [], "and nobody loses it 2 times");
  assert.equal(g.stats.more, 0, "he has not held this one");
  // In a usual wave there is no pig, and nothing to lose but the thing.
  const h = rest(4);
  h.do({ k: "call" });
  steal(h);
  assert.deepEqual(pigs(h), []);
});

test("going home counts the pig too, but nobody saves it with STOP in the middle of a wave", () => {
  const g = morning();
  g.pig = 20_000;
  assert.equal(g.homeBonus, 120_000);
  g.do({ k: "stop" });
  assert.equal(g.score, 240_000);
  assert.deepEqual([g.went.times, g.went.points], [2, 120_000]);
  for (const [phase, score] of [["break", 7000], ["wave", 5000]] as const) {
    const h = rest(4);
    if (phase === "wave") h.do({ k: "more" });
    Object.assign(h, { score: 5000, pig: 2000 });
    h.do({ k: "stop" });
    assert.equal(h.score, score, phase);
  }
  // The points of the sun are no thieves. They do not go into the pig.
  const m = field("sun", WAVES_PER_NIGHT);
  Object.assign(m, { hot: true, feeds: true, score: 1000, pig: 1000 });
  sweep(m);
  const n = m.drain().find((x) => x.k === "clear")!;
  assert.equal(m.pig, 1000 + (n as { points: number }).points);
  assert.ok(m.score > m.pig + DAWN.points);
});

test("each night another seat has the chair, and another one comes later", () => {
  const [chairs, away] = [new Set<string>(), new Set<string>()];
  for (const seed of seeds(60, 900)) {
    const g = new Raid(seed);
    chairs.add(g.chair);
    away.add(g.away);
    assert.notEqual(g.chair, g.away);
    g.purse = 10_000;
    assert.equal(g.price(g.chair), PRICE.seat * CHAIR.price);
    assert.equal(g.do({ k: "build", seat: g.away, lot: 0 }), false, "it is not here yet");
    assert.ok(g.do({ k: "build", seat: g.chair, lot: 0 }));
    assert.equal(g.price(g.chair), PRICE.up[0] * CHAIR.price);
    g.wave = CHAIR.away - 1;
    g.do({ k: "call" });
    while (!g.foes.length) g.step();
    g.foes = [];
    (g as unknown as { next: number }).next = 1e9;
    while (g.phase === "wave") g.step();
    g.do({ k: "pick", i: 0 });
    assert.ok(g.drain().some((n) => n.k === "arrived" && n.seat === g.away));
    assert.ok(g.do({ k: "build", seat: g.away, lot: 1 }));
  }
  assert.deepEqual([chairs.size, away.size], [SEATS.length, SEATS.length]);
});

test("a NO is never small, also in wave 20", () => {
  const g = field("small", 20);
  const f = put(g, "tracker", "west", 14);
  let n = 0;
  while (f.mode !== "gone" && n < 100) {
    f.way = 14;
    tap(g, f);
    n++;
  }
  assert.ok(n <= Math.ceil(1 / NO.least) && n > 10, `${n} times`);
});

test("cards and seats do what they say", () => {
  // The second toboggan brings 2 times as many crystals.
  const grown = (sled: number): number => {
    const g = field("sled", 1);
    g.cat = 1e6;
    if (sled) g.cards.sled = 1;
    const { crystals } = g.stats;
    walk(g, 120);
    return g.stats.crystals - crystals;
  };
  assert.ok(grown(1) > 1.8 * grown(0), `${grown(0)} and ${grown(1)}`);
  // The doctor only comes when somebody is ill.
  for (const seed of seeds(40, 1000)) {
    const g = new Raid(seed);
    while (g.wave < 9) {
      g.do({ k: "call" });
      while (!g.foes.length) g.step();
      g.foes = [];
      (g as unknown as { next: number }).next = 1e9;
      g.cat = 0;
      while (g.phase === "wave") {
        g.cat = 0;
        g.step();
      }
      assert.ok(!g.offer.includes("doctor"));
      g.do({ k: "pick", i: 0 });
    }
  }
  // Cilghal in gold slows more, but nobody stands still.
  const pace = (gold: number): number => {
    const g = field("slow", 5, [["cilghal", 0]]);
    for (let i = 0; i < 2 + gold; i++) assert.ok(g.do({ k: "up", seat: "cilghal" }));
    const f = put(g, "terms", "west", 20);
    walk(g, 0.4);
    return f.pace;
  };
  assert.equal(pace(0), SPECIAL.cilghal.pace[2]);
  assert.ok(pace(2) < pace(0));
  assert.equal(pace(20), SPECIAL.cilghal.least);
});

test("no place is a trap: a seat finds thieves in the first waves from each place that it may take", () => {
  /** So often does this seat alone hit somebody in the waves 1 and 2, and nobody helps it. */
  const hits = (seat: SeatId, lot: number): number => {
    let n = 0;
    for (const name of ["a", "b", "c"]) {
      const g = new Raid(seedOf(`trap-${name}`), false, TWISTS[0]);
      g.away = SEATS[(SEATS.indexOf(seat) + 1) % SEATS.length]!;
      assert.ok(g.do({ k: "build", seat, lot }), `${seat} may sit on ${lot}`);
      while (g.wave < 3 && !g.over) {
        if (g.phase === "pick") g.do({ k: "pick", i: 0 });
        g.step();
        for (const x of g.drain()) if (x.k === "hit" && x.by === seat) n++;
      }
    }
    return n;
  };
  const g = new Raid(1);
  for (const seat of SEATS) {
    const list = LOTS.map((_, i) => i).filter((i) => g.fits(seat, i));
    // 7 seats, and each one finds a place, also as the last one.
    assert.ok(list.length >= 7, `${seat} finds only ${list}`);
    const n = list.map((lot) => hits(seat, lot));
    const most = Math.max(...n);
    for (const [i, lot] of list.entries()) assert.ok(n[i]! > most * 0.55, `${seat} on place ${lot}: ${n[i]} hits, and ${most} on its best one`);
    // The golden one is one of the best.
    assert.ok(n[list.indexOf(GOOD[seat])]! > most * 0.8, `${seat} on its golden place: ${n[list.indexOf(GOOD[seat])]} of ${most}`);
  }
  assert.equal(new Set(SEATS.map((s) => GOOD[s])).size, SEATS.length, "nobody takes the golden place of somebody else");
  for (let lot = 0; lot < LOTS.length; lot++) assert.ok(SEATS.some((s) => g.fits(s, lot)), `place ${lot} is for nobody`);
  // Nobody sits where the haus hides him.
  for (const [i, [, z]] of LOTS.entries()) assert.ok(z > 1, `place ${i} is behind the haus`);
  // And the rules say no, not only the picture.
  assert.equal(g.fits("quigon", 6), false);
  const h = new Raid(seedOf("trap-a"));
  h.away = "yoda";
  assert.equal(h.do({ k: "build", seat: "quigon", lot: 6 }), false);
  assert.equal(h.do({ k: "build", seat: "quigon", lot: 99 }), false);
  assert.ok(h.do({ k: "build", seat: "quigon", lot: 7 }));
  assert.equal(h.fits("windu", 7), false, "somebody sits there");
});

test("in wave 2 one of them has a thing from the start, and the council leaves him to you", () => {
  for (const seed of seeds(20, 900)) {
    const g = new Raid(seed);
    g.wave = HIDER.wave;
    g.purse = 9_000;
    for (const [s, lot] of [["windu", 0], ["mothma", 2], ["yoda", 3], ["jocasta", 8], ["quigon", 7]] as const) g.do({ k: "build", seat: s, lot });
    Object.assign(g, { combo: 7, comboWait: 1e6 });
    assert.ok(g.do({ k: "call" }));
    g.drain();
    while (g.clock < HIDER.at * TICKS) g.step();
    const f = g.foes.find((x) => x.yours)!;
    const [thing] = f.carry;
    assert.ok(f.kind === "tracker" && f.mode === "flee" && g.things[thing!]!.at === "out");
    assert.equal(g.drain().filter((n) => n.k === "theft").length, 1, "everybody hears it");
    assert.equal(g.combo >= 7, true, "nobody could stop that, so it costs no combo");
    const edge = WAY[f.lane].edge;
    walk(g, 4);
    assert.ok(f.hp === HIDER.hp && f.way > edge + DOORSTEP.late, "nobody of the council touches him");
    assert.equal(g.first(), f, "the space bar finds him");
    if (seed % 2) {
      assert.ok(tap(g, f) && tap(g, f));
      assert.deepEqual([f.mode, g.things[thing!]!.at], ["gone", "home"], "2 taps");
    } else {
      g.vote = 1;
      assert.ok(g.do({ k: "vote" }));
      assert.equal(g.things[thing!]!.at, "home", "a vote is your word too");
    }
  }
  // In the last meters the council helps: 1 seat at the end of the street is enough for some of them.
  let helped = 0;
  for (const seed of seeds(20, 900)) {
    const g = new Raid(seed, true);
    g.wave = HIDER.wave;
    g.purse = 9_000;
    for (const [s, lot] of [["windu", 0], ["mothma", 2], ["yoda", 3], ["jocasta", 8], ["quigon", 7]] as const) g.do({ k: "build", seat: s, lot });
    g.do({ k: "call" });
    walk(g, HIDER.at + 0.1);
    const f = g.foes.find((x) => x.yours)!;
    walk(g, 9);
    if (f.hp < HIDER.hp) helped++;
  }
  assert.ok(helped > 5, `${helped} of 20`);
  // Who only looks and has nobody: the thing is gone.
  const g = new Raid(seedOf("look"), true);
  g.wave = HIDER.wave;
  assert.ok(g.do({ k: "call" }));
  walk(g, HIDER.at + 9);
  assert.equal(g.things.filter((x) => x.at === "gone").length, 1);
});

test("the cat never comes on the Friday, and not in the dark", () => {
  for (const seed of seeds(200, 1200)) {
    const g = new Raid(seed, true) as unknown as { catWave: number; outageWave: number };
    for (const wave of [g.catWave, g.outageWave]) assert.ok(wave >= 6 && wave <= 8, `${wave}`);
    assert.notEqual(g.catWave, g.outageWave);
  }
});

test("the space bar meets a false grandma as soon as she has a thing", () => {
  const g = field("bag", 4);
  const f = put(g, "phisher", "west", 20);
  assert.equal(g.first(), null, "nobody knows her yet");
  f.mode = "flee";
  f.carry = [1];
  g.things[1]!.at = "out";
  assert.equal(g.first(), f);
  assert.ok(tap(g, f) && f.shown);
});
