// The threads between the finger, the rules, the buttons and the sound. No picture and no page here: small stand-ins take their place.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Clock } from "../src/game/clock.ts";
import type { Made } from "../src/game/make.ts";
import { SEATS } from "../src/game/numbers.ts";
import { Bot, HABITS, type HabitId } from "../src/game/raid/bots.ts";
import { cheers, hides, leadWord, noVote, passes, voice } from "../src/game/raid/hud-plan.ts";
import { startRaid, type RaidOptions, type Run } from "../src/game/raid/index.ts";
import type { HudState, RaidHud, RaidSound, RaidView, Result, Rival, Under } from "../src/game/raid/parts.ts";
import { play } from "../src/game/raid/replay.ts";
import { seedOf } from "../src/game/raid/rng.ts";
import { DT, TICKS, type Cmd, type Foe, type SeatId } from "../src/game/raid/types.ts";
import { RAID } from "../src/game/raid/words.ts";

const SEED = seedOf("2026-12-25");
interface Table {
  run: Run;
  /** What lies under the finger now. */
  at: Under;
  /** What the buttons and the sound were told, in words. */
  told: string[];
  did: Cmd[];
  /** What the buttons got with the last picture. */
  shown(): HudState;
  last(): Result | null;
  cards(yes: boolean): void;
  tick(seconds: number): void;
}
function table(o: Partial<RaidOptions> = {}, state = { sound: false, slow: false, keys: false }): Table {
  const at: Under = { x: 0, z: 15, foe: 0, seat: null, lot: null, crystal: null, cat: false, rented: false };
  const told: string[] = [];
  let shown: HudState | null = null;
  let last: Result | null = null;
  let cards = true;
  const clock = new Clock();
  const made = { clock, w: (k: string) => k, audio: { play: (n: string) => told.push(`old ${n}`) }, stage: { renderer: { domElement: { clientWidth: 1000 } } } } as unknown as Made;
  const view = { draw() {}, news() {}, under: () => at, aim() {}, tempo: 1, screen: () => ({ x: 500, y: 300 }), low: () => void told.push("low"), reset() {}, samples: () => [] } as RaidView;
  const hud = {
    get cards() {
      return cards;
    },
    draw: (_g, s) => (shown = s), news() {}, reset() {}, show() {},
    say: (t) => told.push(`say ${t}`), passed: (who, next) => told.push(`passed ${who.name}, next ${next?.name ?? "nobody"}`), refuse: (what) => told.push(`refuse ${what}`),
  } as RaidHud;
  const sound: RaidSound = { news() {}, draw() {}, reset() {}, cue: (k) => told.push(`cue ${k}`) };
  const run = startRaid(made, { view, hud, sound }, { seed: SEED, day: "2026-12-25", best: 0, rival: () => null, over: (r) => (last = r), hint: () => false, ...o }, state);
  const did: Cmd[] = [];
  const really = run.raid.do.bind(run.raid);
  run.raid.do = (c) => {
    const ok = really(c);
    if (ok) did.push(c);
    return ok;
  };
  clock.each((dt) => run.tick(dt));
  return {
    run, at, told, did, shown: () => shown!, last: () => last, cards: (yes) => (cards = yes),
    tick(seconds) {
      for (let n = Math.round(seconds * TICKS); n > 0; n--) clock.tick(DT);
    },
  };
}
/** Somebody plays with 1 finger and with the buttons. He does not know the rules. */
function finger(t: Table, c: Cmd): void {
  const { run, at } = t;
  const tap = (u: Partial<Under>): void => {
    Object.assign(at, { x: 0, z: 15, foe: 0, seat: null, lot: null, crystal: null, cat: false, rented: false }, u);
    run.down(1, 1, 1);
    run.up(1);
  };
  switch (c.k) {
    case "no": return tap({ x: c.x, z: c.z, foe: c.id });
    case "take": return tap({ crystal: c.i });
    case "pet": return tap({ cat: true });
    case "build":
      run.buttons.card(c.seat);
      return tap({ lot: c.lot });
    case "up":
    case "rip": return run.buttons.card(c.seat);
    case "pick": return run.buttons.pick(c.i);
    case "wipe": return;
    default: return run.buttons[c.k]();
  }
}
function plays(who: HabitId, seed: number, o: Partial<RaidOptions> = {}): Table {
  const t = table({ seed, ...o });
  const bot = new Bot(HABITS[who], seed + 1);
  while (!t.run.raid.over) {
    const c = bot.think(t.run.raid);
    if (c) finger(t, c);
    t.tick(DT);
  }
  return t;
}
/** He builds the seat that costs half tonight. */
function builds(t: Table, seat: SeatId = t.run.raid.chair): void {
  finger(t, { k: "build", seat, lot: 0 });
}

test("what the fingers do is what the server plays again, and the end card knows how it went", () => {
  const ends = new Set<string>();
  for (let i = 0; i < 14; i++) {
    const seed = seedOf(`run-${i}`);
    const t = plays((["good", "best", "second", "first"] as const)[i % 4]!, seed);
    const r = t.run.result();
    ends.add(r.why);
    const again = play(seed, r.log);
    assert.equal(again.score, r.score, `raid ${i}`);
    assert.equal(again.wave, r.wave);
    assert.deepEqual(again.splits, r.splits);
    assert.equal(r.left, t.run.raid.home);
    // 1 letter for each wave, and the last one tells how it ended.
    assert.match(r.marks, r.why === "empty" ? /^[os]*x$/ : /^[os]+$/);
    assert.equal(r.marks.length, r.why === "empty" ? r.wave : r.wave - 1);
    if (r.why === "home") {
      assert.ok(r.times > 1 && r.bonus > 0, "who goes home gets more");
      assert.ok(Math.abs((r.score - r.bonus) * r.times - r.score) <= 1, `${r.score - r.bonus} x ${r.times} = ${r.score}`);
      assert.ok(r.feats.includes("dawn"));
      assert.equal(r.feats.includes("whole"), r.left === 10);
      assert.equal(r.cause, null);
    } else {
      assert.deepEqual([r.times, r.bonus], [1, 0]);
      assert.equal(r.left, 0);
      assert.ok(r.cause && r.cause.n >= 1 && r.cause.n <= 10, `who took it? ${JSON.stringify(r.cause)}`);
    }
  }
  assert.deepEqual([...ends].sort(), ["empty", "home"], "both ends happen");
});

test("the cause of the end is the one who took the most", () => {
  const t = plays("nobody", SEED);
  const { cause, wave } = t.run.result();
  assert.equal(cause?.kind, "tracker", `wave ${wave}`);
  assert.ok(cause!.n >= 3);
});

test("2 thumbs wipe at the same time, and each one has its own way", () => {
  const t = table();
  t.run.buttons.call();
  t.tick(1);
  Object.assign(t.at, { x: -8, z: 16 });
  t.run.down(0, 0, 1);
  Object.assign(t.at, { x: 8, z: 16 });
  t.run.down(0, 0, 2);
  t.did.length = 0;
  // The second one stands still. The first one goes on, 1 meter per picture.
  for (let i = 1; i <= 4; i++) {
    t.tick(0.1);
    Object.assign(t.at, { x: -8 + i, z: 16 });
    t.run.drag(0, 0, 1);
    Object.assign(t.at, { x: 8, z: 16 });
    t.run.drag(0, 0, 2);
  }
  assert.deepEqual(t.did.map((c) => (c.k === "wipe" ? c.x : c.k)), [-7, -6, -5, -4], "only the finger that moves wipes, and not from 1 thumb to the other");
  // 1 thumb leaves. The other one still wipes.
  t.run.up(1);
  t.did.length = 0;
  t.tick(0.1);
  Object.assign(t.at, { x: 6, z: 16 });
  t.run.drag(0, 0, 1);
  assert.equal(t.did.length, 0, "a finger that is up wipes nothing");
  t.run.drag(0, 0, 2);
  assert.deepEqual(t.did.map((c) => c.k), ["wipe"]);
});

test("in his first raid nobody waits, but he may collect crystals first", () => {
  const t = table({ first: true });
  assert.equal(t.run.raid.phase, "break");
  t.tick(3);
  assert.equal(t.run.raid.phase, "break", "he has built nothing yet");
  builds(t);
  t.tick(1);
  assert.equal(t.run.raid.phase, "break");
  finger(t, { k: "take", i: t.run.raid.garden.findIndex((c) => c.on) });
  t.tick(1);
  assert.equal(t.run.raid.phase, "break", "he is still busy");
  // With enough crystals for another helper he may think about it.
  t.run.raid.purse = 500;
  t.tick(4);
  assert.equal(t.run.raid.phase, "break");
  t.run.raid.purse = 20;
  t.tick(0.1);
  assert.equal(t.run.raid.phase, "wave");
  assert.equal(t.did.at(-1)?.k, "call", "the server hears of it, as of any other press");
});

test("again: the wave comes at once when there is nothing more to buy, and nobody who still builds is robbed", () => {
  const starts = (o: Partial<RaidOptions> = {}, slow = false): Table => {
    const t = table(o, { sound: false, slow, keys: false });
    builds(t);
    return t;
  };
  const empty = (t: Table): void => {
    t.run.raid.purse = 0;
    for (const c of t.run.raid.garden) c.on = false;
    t.run.raid.pause = 5 * TICKS;
  };
  const phase = (t: Table, seconds: number): string => {
    t.tick(seconds);
    return t.run.raid.phase;
  };
  const t = starts();
  empty(t);
  assert.equal(phase(t, 1.3), "break");
  assert.equal(phase(t, 0.4), "wave");
  assert.equal(t.did.at(-1)?.k, "call");
  // The crystals that lie there pay for the next helper. He looks for a moment, and then he takes them, 1 after the other.
  const u = starts();
  assert.equal(phase(u, 3.5), "break");
  for (let i = 0; i < 2; i++) {
    finger(u, { k: "take", i: u.run.raid.garden.findIndex((c) => c.on) });
    assert.equal(phase(u, 3.5), "break", "he saves on purpose");
  }
  assert.equal(phase(u, 1), "wave", "now he has done nothing for a while");
  // The mouse still moves, or a helper waits in his hand: he thinks.
  const v = starts();
  v.run.raid.purse = 500;
  for (let i = 0; i < 4; i++) {
    assert.equal(phase(v, 2), "break");
    v.run.hover(5, 5);
  }
  const x = starts();
  x.run.raid.purse = 500;
  x.run.buttons.card(SEATS.find((s) => s !== x.run.raid.chair && s !== x.run.raid.away)!);
  assert.equal(phase(x, 8), "break");
  // Nobody is hurried who has built nothing, or who takes his time.
  assert.equal(phase(table(), 11), "break");
  const y = starts({}, true);
  empty(y);
  assert.equal(phase(y, 30), "break");
  assert.deepEqual(y.did.map((c) => c.k), ["build"]);
});

test("whom would he pass: nobody, somebody, all of them", () => {
  const all: Rival[] = [["A", 100], ["B", 200], ["C", 300]].map(([name, score]) => ({ name: name as string, score: score as number, splits: [] }));
  const ranks: Rival[] = [{ name: "OWNER", score: 350, splits: [], rank: true }];
  const rival = (list: Rival[]) => (score: number) => list.find((r) => r.score > score) ?? null;
  const told = (from: number, sum: number, list: Rival[]) => {
    const { who, all } = passes(from, sum, rival(list));
    return [who?.name ?? null, all];
  };
  assert.deepEqual(told(0, 99, all), [null, false]);
  assert.deepEqual(told(0, 100, all), ["A", false], "as many points are enough, as in the race");
  assert.deepEqual(told(50, 250, all), ["B", false]);
  assert.deepEqual(told(50, 300, all), ["C", true]);
  assert.deepEqual(told(50, 400, [...all, ...ranks]), ["C", true], "a rank is no player");
  assert.deepEqual(told(310, 400, [...all, ...ranks]), [null, false], "who leads already passes nobody");
  // He himself on another night: everybody of tonight counts more, and nobody else of tonight stands behind him.
  const old: Rival = { name: "YOU", score: 320, splits: [], old: true };
  assert.deepEqual(told(50, 310, [...all, old, ...ranks]), ["C", true], "only his own old night is in front of him");
  assert.deepEqual(told(50, 330, [...all, old, ...ranks]), ["C", true]);
  assert.deepEqual(told(305, 330, [...all, old, ...ranks]), ["YOU", false], "he led already");
  // The friend is the name that he wants to read, also when a bot stands behind him.
  assert.deepEqual(told(0, 250, [{ ...all[0]!, dare: true }, all[1]!, all[2]!]), ["A", false]);
});

test("the friend who has dared him: no bot takes his place, and it sounds like the lead", () => {
  const all: Rival[] = [{ name: "BOT A", score: 100, splits: [] }, { name: "FRIEND", score: 200, splits: [], dare: true }, { name: "BOT B", score: 300, splits: [] }, { name: "BOT C", score: 9000, splits: [] }];
  const t = table({ rival: (score) => all.find((r) => r.score > score) ?? null });
  t.tick(0.1);
  for (const score of [120, 220, 320]) {
    t.run.raid.score = score;
    t.tick(0.1);
  }
  t.tick(3);
  assert.deepEqual(t.told, ["passed BOT A, next BOT B", "cue pass", "passed FRIEND, next BOT C", "cue lead"].map((x) => x.replace("next BOT B", "next FRIEND")));
  assert.equal(cheers(all[1]!, all[2]!, false, true), "hud.pass");
});

test("1 heap of points carries him past a bot and past the friend: he hears of the friend", () => {
  const all: Rival[] = [{ name: "BOT A", score: 100, splits: [] }, { name: "FRIEND", score: 200, splits: [], dare: true }, { name: "BOT B", score: 300, splits: [] }, { name: "BOT C", score: 9000, splits: [] }];
  const jump = (list: Rival[], ...scores: number[]): string[] => {
    const t = table({ rival: (score) => list.find((r) => r.score > score) ?? null });
    t.tick(0.1);
    for (const score of scores) {
      t.run.raid.score = score;
      t.tick(0.1);
    }
    t.tick(3);
    return t.told;
  };
  assert.deepEqual(jump(all, 250), ["passed FRIEND, next BOT B", "cue lead"]);
  assert.deepEqual(jump(all, 350), ["passed FRIEND, next BOT C", "cue lead"], "also when a bot stands behind him");
  assert.deepEqual(jump(all, 120, 250, 350), ["passed BOT A, next FRIEND", "cue pass", "passed FRIEND, next BOT C", "cue lead"], "and the bot after him does not take his place");
  // Since his dare the friend has a better run, and it stands on the board under the same name. He has beaten the dare all the same.
  const better: Rival[] = [all[0]!, all[1]!, { name: "FRIEND", score: 5000, splits: [] }, all[3]!];
  assert.deepEqual(jump(better, 250), ["passed FRIEND, next FRIEND", "cue lead"]);
  assert.deepEqual(jump(better, 120, 250), ["passed BOT A, next FRIEND", "cue pass", "passed FRIEND, next FRIEND", "cue lead"]);
});

test("who had a better night before leads tonight all the same, and he hears it", () => {
  const last: Rival = { name: "BOT B", score: 200, splits: [] };
  const mine: Rival = { name: "YOU", score: 500, splits: [], old: true };
  const rank: Rival = { name: "OWNER", score: 900, splits: [], rank: true };
  const t = table({ rival: (score) => [last, mine, rank].find((r) => r.score > score) ?? null });
  t.tick(0.1);
  for (const score of [250, 600, 950]) {
    t.run.raid.score = score;
    t.tick(3);
  }
  assert.deepEqual(t.told, ["passed BOT B, next YOU", "cue lead", "passed YOU, next OWNER", "cue pass", "passed OWNER, next nobody", "cue pass"]);
  assert.deepEqual([cheers(last, mine, false, true), cheers(last, mine, false, false), cheers(mine, rank, true, true)], ["hud.lead", "end.lead_bots", "hud.pass_you"]);
  // The raid of another day has a leader too, but nobody leads "tonight" with it.
  assert.deepEqual([leadWord(true, true), leadWord(false, true), cheers(last, rank, false, true, true)], ["hud.lead_old", "end.lead_bots", "hud.lead_old"]);
  assert.ok(RAID["hud.lead_old"]);
});

test("he leads already, and passes his own run of tonight: he hears it, also when his best night stands behind it", () => {
  for (const best of [[], [{ name: "YOU", score: 9000, splits: [], old: true }]] as Rival[][]) {
    const all: Rival[] = [{ name: "BOT A", score: 100, splits: [] }, { name: "YOU", score: 200, splits: [] }, ...best, { name: "OWNER", score: 75_000, splits: [], rank: true }];
    const t = table({ rival: (score) => all.find((r) => r.score > score) ?? null });
    t.tick(0.1);
    for (const score of [120, 220]) {
      t.run.raid.score = score;
      t.tick(0.1);
    }
    t.tick(3);
    assert.deepEqual(t.told, ["passed BOT A, next YOU", "cue pass", `passed YOU, next ${best.length ? "YOU" : "OWNER"}`, "cue lead"]);
  }
});

test("the buttons say only what is true", () => {
  const bot: Rival = { name: "BOT OWL", score: 100, splits: [] };
  const rank: Rival = { name: "OWNER", score: 200, splits: [], rank: true };
  // Without an answer of the server there are only bots. So he leads nobody.
  assert.deepEqual([leadWord(true), leadWord(false)], ["hud.lead", "end.lead_bots"]);
  assert.deepEqual([cheers(bot, rank, false, true), cheers(bot, rank, false, false)], ["hud.lead", "end.lead_bots"]);
  assert.deepEqual([cheers(bot, bot, false, true), cheers(bot, null, true, true), cheers(rank, null, false, false)], ["hud.pass", "hud.pass_you", "hud.new_rank"]);
  // A full vote in the break is not "not yet".
  assert.deepEqual([noVote(0.4, true), noVote(0.4, false), noVote(1, false), noVote(1, true)], ["hint.vote_not", "hint.vote_not", "hint.vote_wait", "hint.vote_not"]);
  for (const k of [noVote(1, false), leadWord(false)]) assert.ok(RAID[k], k);
  const t = table();
  t.tick(0.1);
  assert.equal(t.shown().live, false);
  const u = table({ live: () => true });
  u.tick(0.1);
  assert.equal(u.shown().live, true);
});

test("who listens hears each sentence, a loss first, and no small talk", () => {
  const said: string[] = [];
  const v = voice((x) => said.push(x));
  v.tell("wave");
  v.tell("wave");
  v.tell("cat");
  v.tell("cat");
  v.tell("gone", "loss");
  v.tell("more crystals", "spare");
  assert.deepEqual(said, ["wave"]);
  v.tick(1.4);
  assert.deepEqual(said, ["wave"]);
  v.tick(0.2);
  v.tick(1.6);
  v.tick(9);
  assert.deepEqual(said, ["wave", "gone", "cat"]);
  v.tell("more crystals", "spare");
  assert.equal(said.at(-1), "more crystals", "alone it is worth a word");
  // Too many at once: the oldest one is no news any more.
  for (const x of ["1", "2", "3", "4"]) v.tell(x);
  for (let i = 0; i < 5; i++) v.tick(2);
  assert.deepEqual(said.slice(-3), ["2", "3", "4"]);
});

test("the first chase: the words run with the thief until his thing is back", () => {
  const t = table({ hint: () => true });
  const g = t.run.raid;
  builds(t);
  Object.assign(g, { wave: 2, pause: 1 });
  t.tick(2.4);
  assert.equal(t.shown().chase, null);
  t.tick(0.6);
  const c = t.shown().chase!;
  assert.deepEqual([c.x, c.y, c.late], [500, 300, false]);
  assert.equal(g.things[c.thing]!.at, "out");
  assert.ok(!t.told.some((x) => x.startsWith("say hint.thief")), "1 sentence, not 2");
  for (let i = 0; i < 9 && t.shown().chase; i++) {
    t.run.key("no");
    t.tick(0.3);
  }
  assert.equal(t.shown().chase, null);
  assert.equal(g.things[c.thing]!.at, "home");
});

test("the score steps back while the face of The Cloud is behind it", () => {
  const corner = { right: 500, bottom: 160 };
  assert.equal(hides(corner, null), false);
  assert.equal(hides(corner, { x: 520, y: 180, r: 60 }), true, "his edge is under it");
  assert.equal(hides(corner, { x: 570, y: 180, r: 60 }), false, "he is beside it");
  assert.equal(hides(corner, { x: 90, y: 260, r: 40 }), false, "on a phone he hangs below it");
  const t = table();
  const g = t.run.raid;
  t.tick(0.1);
  assert.equal(t.shown().face, null);
  for (const [kind, seen] of [["harvester", false], ["cloud", true]] as const) {
    const f = (g as unknown as { arrive(a: object): Foe }).arrive({ tick: 0, kind, lane: kind === "cloud" ? "sky" : "west", off: 0, renewed: false });
    g.boss = f;
    t.tick(0.1);
    assert.equal(!!t.shown().face, seen, kind);
  }
  g.boss!.mode = "gone";
  t.tick(0.05);
  assert.equal(t.shown().face ?? null, null);
});

test("take your time: they wait until he calls them, and a wave runs slower", () => {
  const state = { sound: false, slow: true, keys: false };
  const t = table({}, state);
  t.tick(40);
  assert.equal(t.run.raid.phase, "break");
  const { score } = t.run.raid;
  t.run.buttons.call();
  t.tick(DT);
  assert.equal(t.run.raid.phase, "wave");
  assert.equal(t.run.raid.score, score, "who waits gets no points for being early");
  assert.equal(t.run.raid.stats.early, 0);
  assert.deepEqual(t.did, [], "the server hears nothing: only time has passed");
  const from = t.run.raid.tick;
  t.tick(8);
  assert.ok(Math.abs(t.run.raid.tick - from - 8 * TICKS * 0.75) <= 1, `${t.run.raid.tick - from} steps in 8 seconds`);
  // The switch works at once, and the buttons know about it.
  state.slow = false;
  const now = t.run.raid.tick;
  t.tick(2);
  assert.equal(t.run.raid.tick - now, 2 * TICKS);
  assert.equal(t.shown().slow, false);
});

test("each one whom he passes is told 1 time, and in front of all of them he leads", () => {
  const all: Rival[] = [["A", 100], ["B", 200], ["C", 300], ["D", 9000]].map(([name, score]) => ({ name: name as string, score: score as number, splits: [] }));
  const t = table({ rival: (score) => all.find((r) => r.score > score) ?? null });
  t.tick(0.1);
  assert.equal(t.shown().rival?.name, "A");
  t.run.raid.score = 120;
  t.tick(0.1);
  assert.deepEqual(t.told, ["passed A, next B", "cue pass"]);
  // 2 of them in 1 heap: only the last one is told, and not before the first cheer is over.
  t.told.length = 0;
  t.run.raid.score = 220;
  t.tick(0.1);
  t.run.raid.score = 320;
  t.tick(0.1);
  assert.deepEqual(t.told, []);
  t.tick(3);
  assert.deepEqual(t.told, ["passed C, next D", "cue pass"]);
  t.told.length = 0;
  t.run.raid.score = 9000;
  t.tick(3);
  assert.deepEqual(t.told, ["passed D, next nobody", "cue lead"]);
  // Then only a rank is in front of him. That is no player, so he leads.
  t.told.length = 0;
  all.push({ name: "F", score: 9500, splits: [] }, { name: "LEGEND", score: 9600, splits: [], rank: true }, { name: "MORE", score: 9900, splits: [], rank: true });
  t.tick(3);
  t.run.raid.score = 9550;
  t.tick(3);
  assert.deepEqual(t.told, ["passed F, next LEGEND", "cue lead"]);
  t.run.raid.score = 9700;
  t.tick(3);
  assert.deepEqual(t.told.slice(2), ["passed LEGEND, next MORE", "cue pass"]);
  t.run.raid.score = 9950;
  t.tick(3);
  // Another one comes from the server. Nobody has passed him.
  t.told.length = 0;
  all.push({ name: "E", score: 20000, splits: [] });
  t.tick(3);
  assert.deepEqual(t.told, []);
});

test("key 8 buys the backup, key 4 on the cards takes the free turret", () => {
  const t = table();
  const g = t.run.raid;
  g.purse = 500;
  t.run.key(8);
  assert.equal(g.jar, true);
  Object.assign(g, { wave: 2, phase: "pick", offer: ["loud", "wide", "snow"], rentOffer: true });
  t.cards(false);
  t.run.key(4);
  assert.equal(g.rent.on, false, "nobody takes it before he can see it");
  t.cards(true);
  t.run.key(4);
  assert.equal(g.rent.on, true);
  assert.equal(g.phase, "pick", "his card is still to come");
});

test("a press that does not work says why, and nothing happens", () => {
  const t = table();
  const g = t.run.raid;
  t.run.buttons.vote();
  t.run.buttons.card(g.away);
  assert.deepEqual(t.told, ["cue deny", "refuse vote", "cue deny", `refuse ${g.away}`]);
  assert.equal(t.run.aim, null, "nobody can place somebody who is not here");
  t.told.length = 0;
  g.purse = 10;
  t.run.key(1 + SEATS.findIndex((s) => s !== g.away));
  t.run.buttons.jar();
  assert.deepEqual(t.told, ["cue deny", `refuse ${SEATS.find((s) => s !== g.away)}`, "cue deny", "refuse jar"]);
  assert.equal(t.did.length, 0);
});

test("the vote is ready: the sound tells it 1 time", () => {
  const t = table();
  builds(t);
  t.told.length = 0;
  t.run.raid.vote = 1;
  t.tick(2);
  assert.deepEqual(t.told, ["cue ready"]);
  t.run.raid.vote = 0.2;
  t.tick(1);
  t.run.raid.vote = 1;
  t.tick(1);
  assert.equal(t.told.filter((x) => x === "cue ready").length, 2);
});

test("keys: more, home and the cat", () => {
  const t = table();
  t.run.key("more");
  assert.equal(t.did.length, 0, "not before wave 3");
  t.run.raid.wave = 3;
  t.run.key("more");
  assert.deepEqual(t.did.map((c) => c.k), ["more"]);
  assert.equal(t.run.raid.hot, true);
  t.run.key("home");
  assert.equal(t.run.raid.over, false, "nobody goes home in the middle of a wave with 1 letter");
  t.run.raid.cat = 50;
  t.run.key("crystal");
  assert.equal(t.did.at(-1)?.k, "pet");
  // After a sunrise, but only when the cards lie there.
  const g = t.run.raid;
  Object.assign(g, { wave: 11, phase: "pick", offer: ["loud", "wide", "snow"], score: 1000, pig: 0 });
  t.cards(false);
  t.run.key("home");
  t.run.key(1);
  assert.equal(g.phase, "pick");
  t.cards(true);
  t.run.key("home");
  assert.equal(g.over, true);
  assert.equal(t.run.result().why, "stop", "the word comes with the news");
  t.tick(DT);
  const r = t.run.result();
  assert.deepEqual([r.why, r.score, r.times, r.bonus], ["home", 2000, 2, 1000]);
});

test("the battle behind the first page has begun already, and nobody hears it", () => {
  const t = table({ quiet: true, from: { wave: 5, second: 6 }, bot: new Bot(HABITS.good, 7) });
  assert.equal(t.run.raid.wave, 5);
  assert.equal(t.run.raid.phase, "wave");
  assert.ok(t.run.raid.clock >= 6 * TICKS && t.run.raid.clock < 7 * TICKS);
  t.tick(5);
  assert.deepEqual(t.told, ["low"]);
});

test("behind the first page the whole council sits there, and the last battle of the night runs", () => {
  for (const [wave, second] of [[10, 5], [11, 5]] as const)
    for (let i = 0; i < 8; i++) {
      const t = table({ seed: seedOf(`demo-${i}`), quiet: true, bot: new Bot(HABITS.best, i), from: { wave, second } });
      const { raid } = t.run;
      assert.deepEqual([raid.wave, raid.phase, raid.clock], [wave, "wave", second * TICKS]);
      assert.deepEqual(raid.seats.map((s) => s.level), SEATS.map(() => 3));
      assert.equal(new Set(raid.seats.map((s) => s.lot)).size, SEATS.length);
      assert.equal(raid.home, 10);
      if (wave === 10) assert.equal(raid.boss?.kind, "cloud");
      // The camera stands low there, and only there.
      assert.deepEqual(t.told.filter((x) => x === "low"), ["low"]);
      // It goes on by itself, for as long as somebody looks at it.
      t.tick(60);
      assert.ok(raid.wave > wave || raid.clock > 30 * TICKS || raid.over);
    }
});

test("the pig is his: nobody cheers before its points have arrived", () => {
  const goal: Rival = { name: "GOLD MOOSE 7", score: 5000, splits: [] };
  const t = table({ rival: (n) => (n < goal.score ? goal : null) });
  builds(t);
  Object.assign(t.run.raid, { wave: 4, pig: 9000 });
  t.tick(0.1);
  t.run.buttons.call();
  t.tick(0.1);
  assert.ok(t.run.raid.score >= 9000 && t.run.raid.pig === 0);
  t.tick(1);
  assert.deepEqual(t.told.filter((x) => x.startsWith("passed")), []);
  t.tick(1);
  assert.deepEqual(t.told.filter((x) => x.startsWith("passed")), ["passed GOLD MOOSE 7, next nobody"]);
});
