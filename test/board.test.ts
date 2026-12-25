// The race: the server that plays each run again, the links that dare a friend, and the names. Most of it thinks like a cheat.
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { check, getBoard, handle, isDay, LIMITS, pack, piece, postRun, stepOf, STEPS, takeOff, unpack, Wrong, type BoardAnswer, type Database, type PostAnswer, type Sent, type Statement } from "../functions/api/board.ts";
import { Bot, HABITS, type Habit } from "../src/game/raid/bots.ts";
import { createBoard, DAYS, makeBots, PACK, readAnswer, type RaceRow } from "../src/game/raid/board.ts";
import { botName, isBotName, isName, newName, parseName } from "../src/game/raid/callsign.ts";
import { RANKS, RULES } from "../src/game/raid/data.ts";
import type { Dare, Result, Row } from "../src/game/raid/parts.ts";
import { MOST, play, read, Recorder, round } from "../src/game/raid/replay.ts";
import { around, checked, coming, lesson, message, regret, story, withFriend } from "../src/game/raid/end.ts";
import { squares, words } from "../src/game/raid/postcard.ts";
import { row, time } from "../src/game/raid/print.ts";
import { dateOf, endOf, seedOf } from "../src/game/raid/rng.ts";
import { dareLink, goesOn, readDare } from "../src/game/raid/share.ts";
import { Raid } from "../src/game/raid/sim.ts";
import { RAID } from "../src/game/raid/words.ts";
import { speaker } from "../src/game/words.ts";

const DAY = "2026-12-25";
const NOW = new Date(`${DAY}T18:30:00Z`);
const now = (): Date => NOW;
const speak = speaker(RAID).w;

// ---------------------------------------------------------------- a pretend D1

interface Fake extends Database {
  sql: DatabaseSync;
  /** Requests to it. */
  asked: number;
}
function database(): Fake {
  const sql = new DatabaseSync(":memory:");
  sql.exec(fs.readFileSync(new URL("../db/board.sql", import.meta.url), "utf8"));
  const make = (text: string, values: (string | number)[] = []): Statement & { run(): { results: unknown[] } } => ({
    bind: (...v) => make(text, v),
    run: () => ({ results: sql.prepare(text).all(...values) }),
    all: () => (db.asked++, Promise.resolve(make(text, values).run() as { results: never[] })),
  });
  const db: Fake = {
    sql,
    asked: 0,
    prepare: (text) => make(text),
    async batch<T>(list: Statement[]) {
      db.asked++;
      sql.exec("BEGIN");
      try {
        const got = list.map((s) => (s as ReturnType<typeof make>).run());
        sql.exec("COMMIT");
        return got as { results: T[] }[];
      } catch (e) {
        sql.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return db;
}

// ---------------------------------------------------------------- runs

/** A bot plays, and somebody writes it down. leaves = he goes home after so many waves. */
function run(day: string, habit: Habit, salt: number, leaves = 99): Result {
  const seed = seedOf(day);
  const g = new Raid(seed, true);
  const bot = new Bot(habit, salt);
  const log = new Recorder();
  while (!g.over && g.tick < MOST.ticks) {
    const c = g.wave > leaves ? ({ k: "stop" } as const) : bot.think(g);
    if (c?.k === "no") {
      c.x = round(c.x);
      c.z = round(c.z);
    }
    const { tick } = g;
    if (c && g.do(c)) log.add(tick, c);
    g.step();
  }
  return { day, seed, score: g.score, wave: g.wave, dawns: 0, splits: [...g.splits], log: log.text(), feats: [], why: "empty", left: 0, times: 1, bonus: 0, pig: 0, missed: null, rent: 0, rentTook: 0, marks: "", cause: null };
}
/** The secret of a browser. Without another word each name has its own one. */
const keyOf = (who: string): string => Buffer.from(who.padEnd(16, ".")).toString("hex").slice(0, 32);
const sent = (r: Result, name = "RED FOX 42", who = name): Sent => ({ day: r.day, name, score: r.score, wave: r.wave, log: r.log, key: keyOf(who) });
/** Somebody who stands there already. */
const seat = (db: Fake, day: string, name: string, score: number, step = stepOf(score)): void => void db.sql.prepare("INSERT INTO runs VALUES (?, ?, ?, ?, ?, ?, ?, 9, '[]', 'x')").run(day, RULES, `o ${name}`, `r ${name}`, name, score, step);
/** The same as the browser: it comes back until the run is checked. */
async function whole(db: Database, s: Sent, work?: number): Promise<Extract<PostAnswer, { done: true }> & { pieces: number }> {
  for (let i = 1; ; i++) {
    const a = await postRun(db, s, work);
    if (a.done) return { ...a, pieces: i };
    s = { ...s, state: a.state, mark: a.mark };
  }
}
const short = run(DAY, HABITS.good, 1, 2);
const best = run(DAY, HABITS.best, 1);
const quick = (salt: number): Result => run(DAY, HABITS.good, salt, 2);
const wrong = (p: Promise<unknown>, text: RegExp): Promise<void> => assert.rejects(p, (e: unknown) => e instanceof Wrong && text.test(e.message));
const rowsOf = (db: Fake): { name: string; score: number }[] => db.sql.prepare("SELECT name, score FROM runs ORDER BY score DESC").all() as never;
const sumOf = (db: Fake): number => (db.sql.prepare("SELECT SUM(n) AS n FROM curve").get() as { n: number | null }).n ?? 0;

// ---------------------------------------------------------------- playing it again

test("a run that is checked in pieces ends exactly like a run in 1 piece", () => {
  for (const r of [short, best, run("2026-12-24", HABITS.first, 5), run("2026-12-22", HABITS.second, 6)]) {
    const list = read(r.log);
    const all = play(r.seed, r.log);
    for (const work of [700, 2_500, 1e9]) {
      let g = new Raid(r.seed, true);
      let p = { at: 0, done: false };
      while (!(p = piece(g, list, p.at, work)).done) g = unpack(r.seed, pack(g));
      assert.equal(g.digest(), all.digest());
      assert.deepEqual([g.score, g.splits], [r.score, r.splits]);
    }
  }
});

test("an honest run comes on the board, with its place, its splits and its wave", async () => {
  const db = database();
  assert.deepEqual(await whole(db, sent(short, "RED OWL 7"), 1e9), { ok: true, done: true, place: 1, players: 1, pieces: 1 });
  const a = await whole(db, sent(best), LIMITS.piece.least);
  assert.equal(a.place, 1);
  assert.ok(a.pieces > 1, "a long run needs more than 1 piece");
  const board = await getBoard(db, DAY);
  assert.deepEqual(board.rows, [
    { n: 1, name: "RED FOX 42", score: best.score, wave: best.wave, splits: best.splits },
    { n: 2, name: "RED OWL 7", score: short.score, wave: short.wave, splits: short.splits },
  ]);
  assert.equal(board.players, 2);
  assert.deepEqual(board.all.map((r) => [r.day, r.name]), [[DAY, "RED FOX 42"], [DAY, "RED OWL 7"]]);
});

test("cheating: another score, another seed, another day, a run without an end", async () => {
  const db = database();
  await wrong(whole(db, { ...sent(best), score: best.score + 1 }), /another score/);
  await wrong(whole(db, { ...sent(best), wave: best.wave + 1 }), /another score/);
  // The same presses on the raid of yesterday.
  await wrong(whole(db, { ...sent(best), day: "2026-12-24" }), /did not happen|not over|another score/);
  const cut = short.log.slice(0, Math.floor(short.log.length / 8) * 4);
  await wrong(whole(db, { ...sent(short), log: cut }), /not over|did not happen|read/);
  await wrong(whole(db, { ...sent(short), log: "AAAA" }), /read|happen|over/);
  await wrong(whole(db, { ...sent(short), log: "<script>" }), /read/);
  assert.equal(rowsOf(db).length, 0);
  assert.equal(sumOf(db), 0);
});

test("cheating: 60 minutes, and a run that nobody ever ends", async () => {
  const db = database();
  const long = new Recorder();
  long.add(60 * 60 * 20, { k: "stop" });
  await wrong(postRun(db, { ...sent(short), log: long.text() }), /read/);
  // 1 press at the start, and then nothing: the raid waits at the 3 cards.
  const lazy = new Recorder();
  lazy.add(1, { k: "no", x: 0, z: 14, id: 0 });
  await wrong(whole(db, { ...sent(short), log: lazy.text() }), /not over/);
});

test("cheating: a state that somebody has changed, or that belongs to another run", async () => {
  const db = database();
  const a = await postRun(db, sent(best), 2_000);
  assert.ok(!a.done);
  assert.equal(a.at > 0 && a.at < 1, true);
  const rich = a.state.replace(/"score":\d+/, '"score":900000');
  assert.notEqual(rich, a.state);
  await wrong(postRun(db, { ...sent(best), score: 900_000, state: rich, mark: a.mark }), /not from us/);
  await wrong(postRun(db, { ...sent(best), state: a.state, mark: "0".repeat(64) }), /not from us/);
  await wrong(postRun(db, { ...sent(short), state: a.state, mark: a.mark }), /not from us/);
  await wrong(postRun(db, { ...sent(best), day: "2026-12-24", state: a.state, mark: a.mark }), /not from us/);
  // Another server has another key.
  await wrong(postRun(database(), { ...sent(best), state: a.state, mark: a.mark }), /not from us/);
  assert.ok((await whole(db, { ...sent(best), state: a.state, mark: a.mark })).ok);
});

test("each field has to be right before anybody plays", () => {
  const good = sent(short);
  assert.deepEqual(check(good, NOW), good);
  assert.deepEqual(check({ ...good, more: "<b>", address: 1 }, NOW), good);
  assert.ok(check({ ...good, day: "2026-12-24" }, NOW));
  const bad: Record<string, unknown[]> = {
    day: ["2026-12-26", "2026-12-23", "2026-13-01", "today", 20261225, null, undefined, "2026-12-25' OR 1=1"],
    name: ["", "BAD WORD 1", "RED FOX", "RED FOX 0", "RED FOX 100", "RED FOX 042", "red fox 42", "RED FOX 42 ", "RED  FOX 42", "RED FOX 42<img>", "FOX RED 42", "BOT FOX 1", "BOT FOX", 42, null, ["RED FOX 42"], "constructor FOX 1"],
    score: [0, -5, 1.5, 1e300, Infinity, NaN, "9999", null, 1_000_000_001],
    wave: [0, 1e9, "3", null, 2.5],
    log: ["", null, 5, "A".repeat(LIMITS.body + 1), {}],
    key: ["", null, undefined, 5, "ab", "A".repeat(32), "g".repeat(32), "a".repeat(33)],
    state: ["1|{}"],
    mark: ["ab"],
  };
  for (const [field, values] of Object.entries(bad)) for (const v of values) assert.throws(() => check({ ...good, [field]: v }, NOW), Wrong, `${field} = ${String(v).slice(0, 40)}`);
  for (const v of [null, [], "x", 5, undefined]) assert.throws(() => check(v, NOW), Wrong);
});

// ---------------------------------------------------------------- what stays

test("the same run counts 1 time, also with 1,000 posts, and also behind place 200", async () => {
  const db = database();
  for (let i = 0; i < 1_000; i++) assert.equal((await whole(db, sent(short))).place, 1);
  assert.equal(rowsOf(db).length, 1);
  assert.equal(sumOf(db), 1);
  // 200 better ones push it off the board. Its number stays in the curve.
  for (let i = 0; i < 200; i++) seat(db, DAY, `GOLD BEAR ${i}`, 900_000 + i);
  db.sql.prepare("INSERT INTO curve VALUES (?, ?, ?, 200)").run(DAY, RULES, stepOf(900_000));
  for (let i = 0; i < 20; i++) assert.deepEqual(await whole(db, sent(quick(9), "TINY SEAL 3"), 1e9), { ok: true, done: true, place: 0, players: 202, pieces: 1 });
  assert.equal(rowsOf(db).length, LIMITS.kept);
  assert.equal(sumOf(db), 202);
  const board = await getBoard(db, DAY);
  assert.equal(board.rows.length, 65);
  assert.deepEqual(board.rows.slice(-3).map((r) => r.n), [180, 190, 200]);
  assert.equal(board.all.length, LIMITS.all);
});

test("1 browser has 1 row: its best run. A new name takes the row with it", async () => {
  const db = database();
  const [a, b] = [quick(3), short].sort((x, y) => x.score - y.score) as [Result, Result];
  assert.ok(a.score < b.score);
  await whole(db, sent(a));
  await whole(db, sent(b));
  assert.deepEqual(rowsOf(db).map((r) => ({ ...r })), [{ name: "RED FOX 42", score: b.score }]);
  assert.equal(sumOf(db), 1);
  // A worse run changes nothing, and it hears the place of the best one.
  const weak = run(DAY, HABITS.first, 8, 2);
  assert.ok(weak.score < b.score);
  assert.equal((await whole(db, sent(weak))).place, 1);
  assert.equal(sumOf(db), 1);
  await whole(db, sent(weak, "LUCKY DUCK 9", "RED FOX 42"));
  assert.deepEqual(rowsOf(db).map((r) => ({ ...r })), [{ name: "LUCKY DUCK 9", score: b.score }]);
  assert.equal(sumOf(db), 1);
  const curve = db.sql.prepare("SELECT step, n FROM curve WHERE n <> 0").all().map((r) => ({ ...r }));
  assert.deepEqual(curve, [{ step: stepOf(b.score), n: 1 }]);
});

test("the same score is the same place", async () => {
  const db = database();
  [900, 700, 700, 500].forEach((score, i) => seat(db, DAY, `RED BEAR ${i + 1}`, score));
  assert.deepEqual((await getBoard(db, DAY)).rows.map((r) => r.n), [1, 2, 2, 4]);
});

test("the presses go after 2 weeks, the score stays", async () => {
  const db = database();
  seat(db, "2026-12-10", "RED BEAR 1", 900);
  seat(db, "2026-12-12", "RED BEAR 1", 900);
  const empty = (d: Fake): unknown[] => d.sql.prepare("SELECT day FROM runs WHERE log = ''").all().map((r) => r.day);
  await whole(db, sent(short));
  assert.deepEqual(empty(db), ["2026-12-10"]);
  // In a quiet month nobody sends a run. Then somebody who only looks at the board does it.
  const quiet = database();
  seat(quiet, "2026-12-05", "RED BEAR 1", 900);
  const jobs: Promise<unknown>[] = [];
  const look = (dice: number): Promise<Response> => handle(get(), quiet, NOW, (p) => void jobs.push(p), () => dice);
  await look(0.5);
  await Promise.all(jobs);
  assert.deepEqual(empty(quiet), ["2026-12-05"], "the first one after the server has woken up");
  seat(quiet, "2026-12-06", "RED BEAR 1", 900);
  await look(0.5);
  await Promise.all(jobs);
  assert.equal(empty(quiet).length, 1, "not each time");
  await look(0.005);
  await Promise.all(jobs);
  assert.equal(empty(quiet).length, 2, "1 of 100 after that");
  assert.equal(rowsOf(quiet).length, 2);
});

test("a name belongs to 1 browser: a stranger hears that it is taken, and he changes nothing", async () => {
  const db = database();
  await whole(db, sent(best, "GOLD FOX 7", "anna"));
  const before = JSON.stringify(db.sql.prepare("SELECT * FROM runs").all());
  for (const r of [short, best, quick(5)]) {
    const a = await deliver(db, sent(r, "GOLD FOX 7", "ben"));
    assert.equal(a.status, 409);
    // The same run of a stranger is a copy. No other name would help him.
    assert.equal(((await a.json()) as { why?: string }).why, r === best ? undefined : "taken");
  }
  assert.equal((await deliver(db, sent(best, "GOLD FOX 8", "ben"))).status, 409);
  assert.equal(JSON.stringify(db.sql.prepare("SELECT * FROM runs").all()), before);
  assert.equal(sumOf(db), 1);
  // He stands there under his own name. Then he wants the one of Anna, with a worse run.
  await whole(db, sent(short, "RED OWL 7", "ben"));
  assert.equal((await deliver(db, sent(quick(5), "GOLD FOX 7", "ben"))).status, 409);
  assert.deepEqual(rowsOf(db).map((r) => r.name), ["GOLD FOX 7", "RED OWL 7"]);
  // Another day, another board. And nobody can see that it is the same browser.
  const old = run("2026-12-24", HABITS.good, 1, 2);
  await whole(db, sent(old, "GOLD FOX 7", "ben"));
  const owners = db.sql.prepare("SELECT owner FROM runs").all().map((r) => String(r.owner));
  assert.equal(new Set(owners).size, 3);
  assert.ok(owners.every((o) => /^[0-9a-f]{32}$/.test(o) && o !== keyOf("anna") && o !== keyOf("ben")), "never the secret itself");
});

test("1 run is 1 row: 8 names, 8 keys and a harmless NO more each time", async () => {
  const db = database();
  const list = read(short.log);
  let same = 0;
  for (let i = 0; i < 8; i++) {
    const log = new Recorder();
    let done = i === 0;
    for (const p of list) {
      if (!done && p.tick > 3 + i) {
        log.add(3 + i, { k: "no", x: 9, z: 20, id: 0 });
        done = true;
      }
      log.add(p.tick, p.c);
    }
    const g = play(short.seed, log.text());
    if (g.score === short.score) same++;
    else continue;
    const a = await deliver(db, { ...sent(short, `RED OWL ${20 + i}`), log: log.text() });
    assert.equal(a.status, i ? 409 : 200);
  }
  assert.ok(same > 3, "the trick itself works");
  assert.equal(rowsOf(db).length, 1);
  assert.equal(sumOf(db), 1);
});

test("a run below wave 3 is too early, and it costs nothing", async () => {
  const db = database();
  const tiny = run(DAY, HABITS.good, 3, 1);
  assert.equal(tiny.wave, 2);
  const a = await deliver(db, sent(tiny));
  assert.equal(a.status, 400);
  assert.equal(((await a.json()) as { why?: string }).why, "early");
  // To say another wave does not help.
  assert.equal((await deliver(db, { ...sent(tiny), wave: 3 })).status, 400);
  assert.equal(db.asked, 0);
  assert.equal(short.wave, 3);
});

test("behind place 200 only the curve grows, and an old board is kept 5 minutes", async () => {
  const db = database();
  for (let i = 0; i < 200; i++) seat(db, DAY, `GOLD BEAR ${i}`, 900_000 + i);
  const written = (): number => Number(db.sql.prepare("SELECT total_changes() AS n").get()!.n);
  const before = written();
  assert.equal((await whole(db, sent(short))).place, 0);
  assert.equal(written() - before, 1, "only 1 step of the curve");
  assert.equal(sumOf(db), 1);
  // Somebody better comes in, and the last one falls off.
  await whole(db, sent({ ...best }, "RED OWL 7"));
  if (best.score > 900_000) assert.equal(rowsOf(db).some((r) => r.name === "GOLD BEAR 0"), false);
  assert.equal(rowsOf(db).length, 200);
  seat(db, "2026-12-20", "RED BEAR 1", 900);
  const ask = async (day: string): Promise<[string | null, number, number]> => {
    const r = await handle(get(`?day=${day}`), db, NOW);
    const a = (await r.json()) as BoardAnswer;
    return [r.headers.get("cache-control"), a.rows.length, a.all.length];
  };
  assert.deepEqual(await ask("2026-12-20"), ["public, max-age=300", 1, 0]);
  assert.deepEqual(await ask("2026-12-24"), ["public, max-age=20", 0, LIMITS.all]);
});

test("the table holds nothing about the person", async () => {
  const db = database();
  await deliver(db, sent(short), { "content-type": "application/json", "user-agent": "SECRET", "cf-connecting-ip": "192.0.2.77", cookie: "SECRET" });
  const all = JSON.stringify(["runs", "curve", "seal", "gate", "banned"].map((t) => db.sql.prepare(`SELECT * FROM ${t}`).all()));
  assert.match(all, /RED FOX 42/);
  assert.doesNotMatch(all, /SECRET|192\.0\.2|18:30/);
});

// ---------------------------------------------------------------- who may come in, and who may go

const from = (address: string): Record<string, string> => ({ "content-type": "application/json", "cf-connecting-ip": address });
/** Real runs, each one another one: a program that wants to fill the board needs them. */
const many = Array.from({ length: 6 }, (_, i) => quick(40 + i));

test("1 network brings 40 new players a day. Then it hears why, and who stands there already may still get better", async () => {
  const db = database();
  assert.equal((await deliver(db, sent(many[0]!, "RED FOX 1"), from("192.0.2.77"))).status, 200);
  assert.deepEqual(db.sql.prepare("SELECT day, n FROM gate").all().map((r) => ({ ...r })), [{ day: DAY, n: 1 }]);
  db.sql.exec(`UPDATE gate SET n = ${LIMITS.many - 1}`);
  assert.equal((await deliver(db, sent(many[1]!, "RED FOX 2"), from("192.0.2.77"))).status, 200);
  const no = await deliver(db, sent(many[2]!, "RED FOX 3"), from("192.0.2.77"));
  assert.equal(no.status, 429);
  assert.equal(((await no.json()) as { why?: string }).why, "many");
  assert.equal(rowsOf(db).length, 2);
  assert.equal(sumOf(db), 2);
  // He has a row, so he is not new. And next door nobody hears of it.
  assert.equal((await deliver(db, sent(best, "RED FOX 1"), from("192.0.2.77"))).status, 200);
  assert.equal((await deliver(db, sent(many[2]!, "RED FOX 3"), from("198.51.100.4"))).status, 200);
  assert.equal(db.sql.prepare("SELECT SUM(n) AS n FROM gate").get()!.n, LIMITS.many + 1);
  // On a big day a big network may bring more.
  db.sql.exec(`UPDATE curve SET n = n + 1000 WHERE step = ${stepOf(best.score)}`);
  assert.equal((await deliver(db, sent(many[3]!, "RED FOX 4"), from("192.0.2.77"))).status, 200);
});

test("the addresses of 1 home count as 1, and no address at all is no reason to say no", async () => {
  const db = database();
  // 1 home has very many of the new addresses. Only the beginning counts.
  for (const [i, a] of ["2001:db8:7:1::5", "2001:db8:7:ffff:1:2:3:4", "2001:db8:7::"].entries()) await deliver(db, sent(many[i]!, `RED FOX ${i + 1}`), from(a));
  assert.deepEqual(db.sql.prepare("SELECT n FROM gate").all().map((r) => r.n), [3]);
  await deliver(db, sent(many[3]!, "RED FOX 4"), from("2001:db8:8::"));
  assert.equal(db.sql.prepare("SELECT COUNT(*) AS n FROM gate").get()!.n, 2);
  await deliver(db, sent(many[4]!, "RED FOX 5"));
  assert.equal(db.sql.prepare("SELECT SUM(n) AS n FROM gate").get()!.n, 4);
  // The numbers of the groups say nothing about another day, and tomorrow they are gone.
  db.sql.exec("INSERT INTO gate VALUES ('2026-12-24', 5, 9)");
  const jobs: Promise<unknown>[] = [];
  await handle(get(), db, NOW, (p) => void jobs.push(p));
  await Promise.all(jobs);
  assert.deepEqual(db.sql.prepare("SELECT DISTINCT day FROM gate").all().map((r) => r.day), [DAY]);
});

const bye = (body: unknown, headers: Record<string, string> = { "content-type": "application/json" }): Request => new Request("https://x.test/api/board", { method: "DELETE", headers, body: JSON.stringify(body) });

test("he takes himself off the board: his rows of all days, and nobody else's", async () => {
  const db = database();
  const old = run("2026-12-24", HABITS.good, 1, 2);
  await whole(db, sent(best, "GOLD FOX 7", "anna"));
  await whole(db, sent(old, "GOLD FOX 7", "anna"));
  await whole(db, sent(short, "RED OWL 7", "ben"));
  const days = [DAY, "2026-12-24", "2026-12-23"];
  // A wrong key is no error: he has nothing there. But it changes nothing.
  assert.equal((await handle(bye({ days, key: keyOf("carl") }), db, NOW)).status, 200);
  assert.equal(rowsOf(db).length, 3);
  for (const body of [null, 5, [], {}, { days }, { days, key: "x" }, { key: keyOf("anna") }, { days: [], key: keyOf("anna") }, { days: ["2026-12-26"], key: keyOf("anna") }, { days: ["' OR 1=1"], key: keyOf("anna") }, { days: Array(LIMITS.days + 1).fill(DAY), key: keyOf("anna") }])
    assert.equal((await handle(bye(body), db, NOW)).status, 400, JSON.stringify(body)?.slice(0, 60));
  assert.equal((await handle(bye({ days, key: keyOf("anna") }, { "content-type": "text/plain" }), db, NOW)).status, 415);
  assert.equal(rowsOf(db).length, 3);
  assert.deepEqual(await (await handle(bye({ days, key: keyOf("anna") }), db, NOW)).json(), { ok: true });
  assert.deepEqual(rowsOf(db).map((r) => r.name), ["RED OWL 7"]);
  assert.deepEqual(db.sql.prepare("SELECT day, step, n FROM curve WHERE n <> 0").all().map((r) => ({ ...r })), [{ day: DAY, step: stepOf(short.score), n: 1 }]);
  // He may come back with the same run, on the same server.
  assert.deepEqual(await whole(db, sent(best, "GOLD FOX 7", "anna"), 1e9), { ok: true, done: true, place: 1, players: 2, pieces: 1 });
});

test("to take somebody off, the database goes straight to his row: it never reads a whole board", async () => {
  const db = database();
  const texts: string[] = [];
  const spy: Database = { prepare: (text) => (texts.push(text), db.prepare(text)), batch: (list) => db.batch(list) };
  await takeOff(spy, { days: [DAY], key: keyOf("somebody") }, NOW);
  assert.equal(texts.length, 2);
  for (const text of texts) {
    const plan = (db.sql.prepare(`EXPLAIN QUERY PLAN ${text}`).all() as { detail: string }[]).map((r) => r.detail);
    assert.ok(plan.some((s) => /^SEARCH r .*\(day=\? AND rules=\? AND owner=\?\)/.test(s)), plan.join(" | "));
    assert.ok(!plan.some((s) => /^SCAN (runs|r|curve)\b/.test(s)), plan.join(" | "));
  }
});

test("the operator takes a cheat off the board with the 3 lines of the file, and he cannot come back today", async () => {
  const db = database();
  await whole(db, sent(best, "RED FOX 42", "cheat"));
  await whole(db, sent(short, "RED OWL 7", "ben"));
  const file = fs.readFileSync(new URL("../db/board.sql", import.meta.url), "utf8");
  const lines = file.split("\n").filter((l) => l.startsWith("--   ")).map((l) => l.slice(5));
  assert.equal(lines.length, 3);
  assert.ok(lines.every((l) => l.includes("'2026-12-25'") && l.includes("'RED FOX 42'") && l.endsWith(";")));
  for (const l of lines) db.sql.exec(l);
  assert.deepEqual(rowsOf(db).map((r) => r.name), ["RED OWL 7"]);
  assert.equal(sumOf(db), 1);
  for (const r of [best, many[0]!]) assert.equal((await deliver(db, sent(r, "GOLD FOX 9", "cheat"))).status, 409);
  assert.equal(rowsOf(db).length, 1);
  assert.equal(sumOf(db), 1);
  // Tomorrow is another day.
  assert.equal((await whole(db, sent(run("2026-12-24", HABITS.good, 1, 2), "GOLD FOX 9", "cheat"))).place, 1);
});

test("the steps of the curve", () => {
  assert.deepEqual(STEPS.slice(0, 5), [0, 500, 600, 700, 800]);
  assert.equal(stepOf(0), 0);
  assert.equal(stepOf(499), 0);
  assert.equal(stepOf(500), 1);
  assert.equal(stepOf(1e12), STEPS.length - 1);
  assert.ok(STEPS.length < 100);
});

// ---------------------------------------------------------------- the door

const post = (body: BodyInit | null, headers: Record<string, string> = { "content-type": "application/json" }): Request => new Request("https://x.test/api/board", { method: "POST", headers, body });
/** A server that has just woken up asks to come back. */
async function deliver(db: Database, s: Sent, headers?: Record<string, string>): Promise<Response> {
  const r = await handle(post(JSON.stringify(s), headers), db, NOW);
  if (r.status !== 202) return r;
  const { state, mark } = (await r.json()) as { state: string; mark: string };
  return deliver(db, { ...s, state, mark }, headers);
}
const get = (q = `?day=${DAY}`): Request => new Request(`https://x.test/api/board${q}`);

test("GET and POST speak JSON, with the right headers", async () => {
  const db = database();
  let r = await deliver(db, sent(short));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(await r.json(), { ok: true, done: true, place: 1, players: 1 });
  r = await handle(get(), db, NOW);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "public, max-age=20");
  assert.equal(r.headers.get("access-control-allow-origin"), null);
  assert.equal(((await r.json()) as BoardAnswer).rows[0]!.name, "RED FOX 42");
  assert.equal(((await (await handle(get(""), db, NOW)).json()) as BoardAnswer).day, DAY);
});

test("what he has just done stands on the board at once: the town forgets its old answer", async () => {
  const db = database();
  const kept = new Map<string, Response>();
  const world = globalThis as { caches?: unknown };
  const before = Object.getOwnPropertyDescriptor(world, "caches");
  let broken = false;
  const town = {
    match: (url: string) => Promise.resolve(kept.get(url)?.clone()),
    put: (url: string, r: Response) => Promise.resolve(void kept.set(url, r)),
    delete: (url: string) => (broken ? Promise.reject(new Error("no memory")) : Promise.resolve(kept.delete(url))),
  };
  Object.defineProperty(world, "caches", { value: { default: town }, configurable: true, writable: true });
  try {
    const names = async (day = DAY): Promise<string[]> => ((await (await handle(get(`?day=${day}`), db, NOW)).json()) as BoardAnswer).rows.map((r) => r.name);
    const mine = sent(short);
    assert.deepEqual(await names(), []);
    await postRun(db, sent(best, "RED OWL 7"));
    assert.deepEqual(await names(), [], "20 seconds old, and that is all right");
    assert.equal((await deliver(db, mine)).status, 200);
    assert.ok((await names()).includes("RED FOX 42"), "he has sent it, so he sees it");
    const old = run("2026-12-20", HABITS.good, 1, 3);
    await whole(db, sent(old));
    seat(db, "2026-12-21", "GOLD LYNX 5", 900);
    assert.deepEqual([await names("2026-12-20"), await names("2026-12-21")], [["RED FOX 42"], ["GOLD LYNX 5"]]);
    const off = (days: string[], key = mine.key): Promise<Response> => handle(new Request("https://x.test/api/board", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ days, key }) }), db, NOW);
    const has = (day: string): boolean => kept.has(`https://x.test/api/board?day=${day}`);
    assert.equal((await off([DAY, "2026-12-20", "2026-12-21"], keyOf("a stranger"))).status, 200);
    assert.ok(has(DAY) && has("2026-12-20") && has("2026-12-21"), "a stranger empties no memory");
    assert.equal((await off([DAY, "2026-12-20", "2026-12-21"])).status, 200);
    assert.ok(!(await names()).includes("RED FOX 42"));
    assert.equal(has("2026-12-20"), false, "the old board is asked again too");
    assert.equal(has("2026-12-21"), true, "he never stood there");
    // The rows are written before that. A town with a broken memory is no reason to say no.
    broken = true;
    assert.equal((await deliver(db, mine)).status, 200);
    assert.equal((await off([DAY])).status, 200);
  } finally {
    if (before) Object.defineProperty(world, "caches", before);
    else delete world.caches;
  }
});

test("wrong questions get a clear answer, and never a crash", async () => {
  const db = database();
  const status = async (r: Request, d: Database | undefined = db): Promise<number> => {
    const a = await handle(r, d, NOW);
    const b = (await a.json()) as { ok: boolean; error: string };
    assert.equal(b.ok, false);
    assert.ok(b.error.length > 5);
    return a.status;
  };
  assert.equal(await status(post("{")), 400);
  assert.equal(await status(post("null")), 400);
  assert.equal(await status(post("[".repeat(50_000))), 400);
  assert.equal(await status(post('{"__proto__":{"score":9}}')), 400);
  assert.equal(await status(post(JSON.stringify(sent(short)), { "content-type": "text/plain" })), 415);
  assert.equal(await status(post("x".repeat(LIMITS.body + 1))), 413);
  assert.equal(await status(post(JSON.stringify({ ...sent(short), score: 5 }))), 400);
  assert.equal(await status(new Request("https://x.test/api/board", { method: "PUT", body: "{}" })), 405);
  assert.equal(await status(get("?day=2026-12-26")), 400);
  assert.equal(await status(get("?day=2026-02-31")), 400);
  assert.equal(await status(get("?day=' OR 1=1 --")), 400);
  // No body tells its size here, and it has no end.
  let read = 0;
  const endless = new ReadableStream<Uint8Array>({ pull: (c) => (read++, c.enqueue(new Uint8Array(10_000).fill(65))) });
  assert.equal(await status(new Request("https://x.test/api/board", { method: "POST", headers: { "content-type": "application/json" }, body: endless, duplex: "half" } as RequestInit)), 413);
  assert.ok(read < 20, `it has read ${read} parts`);
});

test("without a database, or with a broken one, the answer is 503", async () => {
  const broken: Database = { prepare: () => { throw new Error("D1_ERROR: SECRET"); }, batch: () => Promise.reject(new Error("no")) };
  for (const db of [undefined, broken]) {
    for (const r of [get(), post(JSON.stringify(sent(short))), bye({ days: [DAY], key: keyOf("anna") })]) {
      const a = await handle(r, db, NOW);
      assert.equal(a.status, 503);
      assert.doesNotMatch(await a.text(), /SECRET/);
    }
  }
});

test("a day is a real day, and not one that has not come yet", () => {
  assert.ok(isDay(DAY, NOW) && isDay("2026-12-01", NOW));
  for (const d of ["2026-11-30", "2026-12-26", "2026-12-32", "2026-1-1", "", null, 5]) assert.equal(isDay(d, NOW), false, String(d));
});

test("a wrong run costs the database nothing, and no piece is bigger than it may be", async () => {
  const db = database();
  for (let i = 0; i < 50; i++) await handle(post(JSON.stringify({ ...sent(short), score: 1_000 + i })), db, NOW);
  assert.equal(db.asked, 0);
  const a = await postRun(db, sent(best), 1_000);
  assert.ok(!a.done);
  assert.ok(JSON.stringify({ ...sent(best), state: a.state, mark: a.mark }).length < LIMITS.body);
});

// ---------------------------------------------------------------- names

test("a name is 2 words and a number of ours", () => {
  for (let i = 0; i < 10_000; i++) {
    const name = newName();
    assert.ok(isName(name) && !/ (14|18|69|88)$/.test(name), name);
  }
  for (const n of [14, 18, 69, 88]) assert.equal(isName(`GOLD FOX ${n}`), false);
  assert.ok(isName(newName(() => 0)) && isName(newName(() => 0.999999)));
  assert.deepEqual(parseName("RED FOX 42"), { look: 0, animal: 0, number: 42 });
  for (let i = 0; i < 12; i++) assert.ok(isBotName(botName(i)) && !isName(botName(i)));
  // 2 names belong to somebody else. Each word of them is fine alone.
  for (const n of ["GRUMPY BEAR 7", "BLUE OWL 7"]) assert.equal(parseName(n), null);
  for (const n of ["GRUMPY OWL 7", "BLUE BEAR 7", "RED OTTER 3", "TINY MARMOT 5"]) assert.ok(isName(n), n);
  for (let i = 0; i < 5_000; i++) assert.doesNotMatch(newName(), /GRUMPY BEAR|BLUE OWL/);
});

// ---------------------------------------------------------------- dares

const dare: Dare = { name: "GRUMPY TURTLE 99", day: DAY, seed: seedOf(DAY), score: best.score, splits: best.splits };
const code = (link: string): string => new URL(link).hash;

test("a dare goes into a link and comes back, below 200 letters", () => {
  const link = dareLink(best, dare.name, "https://sanctum.haus");
  assert.ok(link.startsWith("https://sanctum.haus/#beat=") && link.length < 200, `${link.length} letters`);
  assert.deepEqual(readDare(code(link), NOW), dare);
  // An old day still works, and points that go down too.
  const old = { day: "2026-12-02", seed: seedOf("2026-12-02"), score: 300, splits: [600, 300, 0, 300] };
  assert.deepEqual(readDare(code(dareLink(old, "RED FOX 1", "https://sanctum.haus")), NOW), { name: "RED FOX 1", ...old });
  // The longest night of all.
  const giant = { day: DAY, seed: seedOf(DAY), score: 9_900_000, splits: Array.from({ length: 200 }, (_, i) => i * 49_000) };
  const g = dareLink(giant, "SILVER MARMOT 99", "https://a-long-name-of-a-test.sanctum-haus.pages.dev");
  assert.ok(g.length < 200);
  const d = readDare(code(g), NOW)!;
  assert.equal(d.score, giant.score);
  assert.deepEqual(d.splits, giant.splits.slice(0, d.splits.length));
});

test("a link that somebody has changed is no dare, and never an error", () => {
  const good = code(dareLink(best, dare.name, "https://sanctum.haus"));
  for (let i = 1; i < good.length; i++) assert.equal(readDare(good.slice(0, i), NOW), null);
  // 1 letter is another one. 65,535 of 65,536 are found, and the rest is still a real name and a real raid.
  let through = 0;
  for (let i = 6; i < good.length; i++) for (const c of "AZaz09-_") {
    const d = readDare(good.slice(0, i) + c + good.slice(i + 1), NOW);
    if (d && JSON.stringify(d) !== JSON.stringify(dare)) through++;
  }
  assert.ok(through <= 1, `${through} came through`);
  for (const s of ["", "#", "#beat=", "#beat=<img src=x onerror=alert(1)>", "#beat=%00", "#beat=A", "#beat=" + "A".repeat(5_000), "#top"]) assert.equal(readDare(s, NOW), null, s.slice(0, 30));
  const other = (o: Partial<Dare>): string => code(dareLink({ ...dare, ...o }, dare.name, "https://sanctum.haus"));
  assert.equal(readDare(other({ seed: 5 }), NOW), null, "another seed than the day");
  assert.equal(readDare(other({ day: "2026-12-26", seed: seedOf("2026-12-26") }), NOW), null, "tomorrow");
  assert.equal(readDare(other({ score: 0 }), NOW), null, "nothing to beat");
  assert.ok(readDare(other({ score: 10_000_000 }), NOW));
  assert.equal(readDare(other({ score: 10_000_001 }), NOW), null, "nobody can make so many points");
});

// ---------------------------------------------------------------- the browser side

const store = (): Pick<Storage, "getItem" | "setItem"> & { text: string | null } => ({ text: null, getItem() { return this.text; }, setItem(_k, v) { this.text = v; } });
const rest = (): Promise<void> => Promise.resolve();
const dead = (() => Promise.reject(new Error("no network"))) as typeof fetch;
/** The real server, without a network between them. */
const wire = (db: Database): typeof fetch => ((url: string, init?: RequestInit) => handle(new Request(new URL(url, "https://x.test"), init), db, NOW)) as typeof fetch;

test("without a network bots run, and each one says so", async () => {
  const b = createBoard({ fetch: dead, storage: () => { throw new Error("private"); }, now, rest, wait: rest });
  assert.deepEqual(b.board, { day: DAY, rows: [], players: 0, live: false, all: [] });
  const board = await b.load(DAY);
  assert.equal(board.live, false);
  assert.ok(board.rows.length >= 6, `${board.rows.length} bots`);
  assert.ok(board.rows.every((r) => r.bot && r.n === 0 && isBotName(r.name)));
  assert.equal(new Set(board.rows.map((r) => r.name)).size, board.rows.length);
  assert.ok(board.rows.at(-1)!.score < 3_000, "a beginner needs somebody whom he can beat");
  // The next one in front of you is always a little better. Behind the last bot the ranks go on.
  let score = 0;
  const met: string[] = [];
  for (let r = b.rival(0, null); r; r = b.rival(score, null)) {
    assert.ok(r.score > score && (score = r.score));
    met.push(r.rank ? "rank" : isBotName(r.name) ? "bot" : r.name);
  }
  assert.equal(score, Math.max(RANKS.at(-1)![0], board.rows[0]!.score));
  assert.equal(met[0], "bot");
  assert.equal(met.filter((m) => m === "bot").length, board.rows.length);
  assert.equal(b.rival(score, null), null);
  assert.equal(b.beaten(5_000), null);
  // Your own best run is a rival too.
  assert.equal(b.keep({ ...short, score: 1 }), true);
  assert.equal(b.keep({ ...short, score: 1 }), false);
  assert.equal(b.rival(0, null)!.name, "YOU");
  assert.equal(b.best(DAY), 1);
  assert.equal((await b.send(short, "RED FOX 42")).ok, false);
});

test("the bots of a day are the same for everybody", async () => {
  assert.deepEqual(await makeBots(DAY, rest), await makeBots(DAY, rest));
  assert.notDeepEqual(await makeBots(DAY, rest), await makeBots("2026-12-24", rest));
});

test("a bot ends like a person: what it says is a score that its own raid can have", async () => {
  let home = 0;
  // On February 25 two of the 12 would stand too near to each other, if only their number counted.
  for (const day of [DAY, "2026-12-24", "2026-12-23", "2026-12-20", "2027-02-25"]) {
    const bots = await makeBots(day, rest);
    for (const r of bots) {
      const all = r.splits.length;
      const split = r.splits.at(-1) ?? 0;
      assert.ok(r.wave === all || r.wave === all + 1, `${day} ${r.name}: wave ${r.wave}, ${all} splits`);
      // They got it all: the last split is the score. He went home after a sunrise: the bonus is on top of it.
      if (r.wave === all) assert.equal(r.score, split);
      else assert.ok(r.score >= split, `${day} ${r.name}: ${r.score} after ${split}`);
      if (r.score > split && all === 10) home++;
    }
    assert.ok(isBotName(bots[0]!.name) && bots[0]!.bot);
    // The leader can be beaten: no bot stays for the second night.
    assert.ok(bots.every((r) => r.wave <= 11), `${day}: ${bots.map((r) => r.wave)}`);
    // And there is always somebody whom you can pass soon.
    assert.ok(bots.length >= 9 && bots.length <= PACK, `${day}: ${bots.length} bots`);
    assert.equal(new Set(bots.map((r) => r.name)).size, bots.length, "nobody meets the same animal 2 times");
    // Each of them is a step: nobody passes 2 of them with 1 cookie.
    for (let i = 1; i < bots.length; i++) assert.ok(bots[i - 1]!.score / bots[i]!.score >= 1.12, `${day}: ${bots.map((r) => r.score)}`);
    // Nobody stands in front of a wall: from 12,000 points on the next one has at most 4 times as many.
    for (let i = 1; i < bots.length; i++) assert.ok(bots[i - 1]!.score < 12_000 || bots[i - 1]!.score / bots[i]!.score < 4.2, `${day}: ${bots.map((r) => r.score)}`);
  }
  assert.ok(home > 0, "some of them go home with a bonus");
});

test("the friend who dared you comes when it is his turn", async () => {
  const b = createBoard({ fetch: dead, storage: store, now, rest });
  const { rows } = await b.load(DAY);
  const giant = { ...dare, score: 1_500_000 };
  assert.equal(b.rival(0, giant)!.name, rows.at(-1)!.name, "first the one whom he can pass now");
  assert.deepEqual(b.rival(rows[0]!.score, { ...dare, score: rows[0]!.score + 5 }), { name: dare.name, score: rows[0]!.score + 5, splits: dare.splits, dare: true });
  const low = { ...dare, score: 1 };
  assert.equal(b.rival(0, low)!.dare, true);
  assert.equal(b.rival(0, low), b.rival(0, low), "nothing new in each picture");
  assert.notEqual(b.rival(1, low)!.name, dare.name);
});

test("who leads runs against himself, and then against the next rank", async () => {
  // Tonight nobody is in front of him but the ranks: a person who is better than all bots has sent them home, or stands above them.
  const top = Math.round((await makeBots(DAY, rest))[0]!.score * 1.1);
  const rows = [{ n: 1, name: "RED OWL 7", score: top, wave: 9, splits: [] }, ...["FOX", "BEAR", "WOLF", "HARE", "LYNX", "DUCK", "OTTER"].map((a, i) => ({ n: i + 2, name: `RED ${a} 7`, score: 50 - i, wave: 3, splits: [] }))];
  const b = createBoard({ fetch: () => Promise.resolve(new Response(JSON.stringify({ day: DAY, rules: RULES, players: 8, rows, curve: [], all: [] }))), storage: store, now, rest });
  await b.load(DAY);
  b.keep({ ...short, day: "2026-12-23", score: top + 1_000 });
  b.keep({ ...short, day: "2026-12-24", score: 50 });
  assert.deepEqual([b.rival(top, null)!.name, b.rival(top, null)!.score, b.rival(top, null)!.old], ["YOU", top + 1_000, true]);
  const rank = b.rival(top + 1_000, null)!;
  assert.ok(rank.rank && rank.score > top + 1_000 && RANKS.some(([n]) => n === rank.score));
  assert.equal(b.rival(RANKS.at(-1)![0], null), null);
  // Come back tomorrow.
  assert.deepEqual([b.other(DAY), b.streak(DAY)], [top + 1_000, 0]);
  b.keep({ ...short, score: 70 });
  assert.deepEqual([b.streak(DAY), b.streak("2026-12-24"), b.streak("2026-12-20"), b.other("2026-12-23")], [3, 2, 0, 70]);
});

test("a whole evening: 2 players, 1 server", async () => {
  const db = database();
  const a = createBoard({ fetch: wire(db), storage: store, now, rest });
  a.name = "RED OWL 7";
  await a.load(DAY);
  a.keep(short);
  assert.deepEqual(a.board.rows.filter((r) => r.me).map((r) => [r.n, r.name, r.sent]), [[1, "RED OWL 7", undefined]]);
  assert.deepEqual(await a.send(short, "RED OWL 7"), { ok: true, place: 1, players: 1 });
  assert.equal(a.board.rows.find((r) => r.me)!.sent, true);

  const disk = store();
  const b = createBoard({ fetch: wire(db), storage: () => disk, now, rest });
  b.name = "RED FOX 42";
  const board = await b.load(DAY);
  assert.equal(board.live, true);
  assert.ok(board.rows.some((r) => r.name === "RED OWL 7" && !r.bot && r.n === 1));
  b.keep(best);
  const seen: number[] = [];
  assert.deepEqual(await b.send(best, "RED FOX 42", (k) => seen.push(k)), { ok: true, place: 1, players: 2 });
  assert.ok(seen.every((k, i) => k > 0 && k <= 1 && k >= (seen[i - 1] ?? 0)));
  assert.deepEqual(b.board.rows.filter((r) => !r.bot).map((r) => [r.n, r.name, !!r.me]), [[1, "RED FOX 42", true], [2, "RED OWL 7", false]]);
  // Another name: the row goes with it, and nobody stands there 2 times.
  b.name = "GOLD LYNX 5";
  assert.deepEqual(b.board.rows.filter((r) => !r.bot).map((r) => [r.name, !!r.sent]), [["GOLD LYNX 5", false], ["RED OWL 7", true]]);
  await b.send(best, "GOLD LYNX 5");
  assert.deepEqual((await b.load(DAY)).rows.filter((r) => !r.bot).map((r) => [r.n, r.name]), [[1, "GOLD LYNX 5"], [2, "RED OWL 7"]]);
  assert.equal(rowsOf(db).length, 2);
  // Tomorrow he comes back: the name and the best run are still there, and nothing else.
  assert.deepEqual(Object.keys(JSON.parse(disk.text!)).sort(), ["best", "key", "name", "sent"]);
  const again = createBoard({ fetch: dead, storage: () => disk, now, rest });
  assert.deepEqual([again.name, again.best(DAY)], ["GOLD LYNX 5", best.score]);
  // An old raid is for friends only.
  assert.equal((await b.send({ ...best, day: "2026-12-20" }, "RED FOX 42")).ok, false);
});

test("2 people roll the same name: nobody gets the row of the other one", async () => {
  const db = database();
  const a = createBoard({ fetch: wire(db), storage: store, now, rest });
  a.name = "GOLD FOX 7";
  await a.load(DAY);
  a.keep(best);
  assert.ok((await a.send(best, a.name)).ok);
  const b = createBoard({ fetch: wire(db), storage: store, now, rest });
  b.name = "GOLD FOX 7";
  await b.load(DAY);
  b.keep(short);
  assert.deepEqual(b.board.rows.filter((r) => !r.bot).map((r) => [r.score, !!r.me, !!r.sent]), [[best.score, false, true], [short.score, true, false]]);
  assert.deepEqual(await b.send(short, b.name), { ok: false, place: 0, players: 0, why: "taken" });
  b.roll();
  assert.notEqual(b.name, "GOLD FOX 7");
  assert.deepEqual(await b.send(short, b.name), { ok: true, place: 2, players: 2 });
  assert.deepEqual((await b.load(DAY)).rows.filter((r) => r.me).map((r) => [r.name, r.n]), [[b.name, 2]]);
  assert.deepEqual(await b.send({ ...short, wave: 2 }, b.name), { ok: false, place: 0, players: 0, why: "early" });
  // Another name, and the old answer of the server is still on its way: nobody stands there 2 times.
  assert.equal(rowsOf(db).length, 2);
});

test("the server has said yes, and its next answer is 20 seconds old: you stay on the board", async () => {
  const db = database();
  await whole(db, sent(quick(4), "RED OWL 7"));
  let stale: string | null = null;
  const lazy = (async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return wire(db)(url, init);
    stale ??= await (await wire(db)(url, init)).text();
    return new Response(stale);
  }) as typeof fetch;
  const b = createBoard({ fetch: lazy, storage: store, now, rest });
  b.name = "RED FOX 42";
  await b.load(DAY);
  b.keep(best);
  await b.send(best, b.name);
  for (let i = 0; i < 2; i++) {
    const board = await b.load(DAY);
    assert.deepEqual(board.rows.filter((r) => !r.bot).map((r) => [r.n, r.name, !!r.me, !!r.sent]), [[1, "RED FOX 42", true, true], [2, "RED OWL 7", false, true]]);
    assert.equal(board.players, 2);
  }
});

test("an answer gets lost, or the door is shut for a moment: the same piece goes out again, and he counts 1 time", async () => {
  const db = database();
  let posts = 0;
  const waits: number[] = [];
  /** The fourth request finds a shut door. The last one arrives, but its answer does not. */
  const shaky = (async (url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return wire(db)(url, init);
    if (++posts === 4) return new Response("{}", { status: 503 });
    const r = await wire(db)(url, init);
    if (r.status !== 200 || waits.length > 1) return r;
    throw new TypeError("the network is gone");
  }) as typeof fetch;
  const b = createBoard({ fetch: shaky, storage: store, now, rest, wait: (ms) => Promise.resolve(void waits.push(ms)) });
  await b.load(DAY);
  b.keep(best);
  assert.deepEqual(await b.send(best, b.name), { ok: true, place: 1, players: 1 });
  assert.equal(waits.length, 2);
  assert.equal(rowsOf(db).length, 1);
  assert.equal(sumOf(db), 1);
  // A clear no is no reason to knock again, and a door that stays shut has an end.
  waits.length = posts = 0;
  const shut = createBoard({ fetch: (() => Promise.resolve(new Response("{}", { status: 503 }))) as typeof fetch, storage: store, now, rest, wait: (ms) => Promise.resolve(void waits.push(ms)) });
  assert.deepEqual(await shut.send(best, "RED FOX 42"), { ok: false, place: 0, players: 0 });
  assert.equal(waits.length, 3);
  const many = createBoard({ fetch: (() => Promise.resolve(new Response('{"ok":false,"why":"many"}', { status: 429 }))) as typeof fetch, storage: store, now, rest, wait: (ms) => Promise.resolve(void waits.push(ms)) });
  assert.deepEqual(await many.send(best, "RED FOX 42"), { ok: false, place: 0, players: 0, why: "many" });
  assert.equal(waits.length, 3);
});

test("he takes himself off the board with the button, and no old answer of the server brings him back", async () => {
  const db = database();
  await whole(db, sent(quick(4), "RED OWL 7"));
  const disk = store();
  let stale: string | null = null;
  const lazy = (async (url: string, init?: RequestInit) => {
    if (init?.method) return wire(db)(url, init);
    return new Response((stale ??= await (await wire(db)(url, init)).text()));
  }) as typeof fetch;
  const b = createBoard({ fetch: lazy, storage: () => disk, now, rest });
  assert.equal(await b.off(), true, "nothing to do");
  assert.equal(b.stands(), false);
  b.name = "RED FOX 42";
  b.keep(best);
  await b.send(best, b.name);
  b.name = "TINY LYNX 3";
  assert.equal(b.stands(), true, "the button stays, also when he has rolled another name since");
  b.name = "RED FOX 42";
  await b.load(DAY);
  assert.deepEqual(b.board.rows.filter((r) => !r.bot).map((r) => [r.n, r.name, !!r.sent]), [[1, "RED FOX 42", true], [2, "RED OWL 7", true]]);
  assert.equal(await b.off(), true);
  assert.deepEqual(rowsOf(db).map((r) => r.name), ["RED OWL 7"]);
  for (let i = 0; i < 2; i++) {
    // His best run is still on this computer, and it still races against the others. It only is not on the board.
    assert.deepEqual(b.board.rows.filter((r) => !r.bot).map((r) => [r.n, r.name, !!r.me, !!r.sent]), [[1, "RED FOX 42", true, false], [2, "RED OWL 7", false, true]]);
    assert.equal(b.board.players, 1);
    assert.deepEqual(b.board.all.map((r) => r.name), ["RED OWL 7"], "the best of all nights too");
    await b.load(DAY);
  }
  assert.deepEqual((JSON.parse(disk.text!) as { sent: object }).sent, {});
  assert.equal(b.stands(), false);
  assert.deepEqual(await b.send(best, b.name), { ok: true, place: 1, players: 2 });
  assert.equal(b.board.rows.find((r) => r.me)!.sent, true);
  // He is really back: the next answer of the server counts him, and somebody new.
  await whole(db, sent(quick(5), "GOLD LYNX 5"));
  stale = null;
  assert.equal((await b.load(DAY)).players, 3);
  // Without the server nothing is forgotten.
  const later = createBoard({ fetch: dead, storage: () => disk, now, rest });
  assert.equal(await later.off(), false);
  assert.equal(later.mine(DAY, "RED FOX 42"), true);
});

test("he takes himself off after 100 nights: each row goes, and what the server has not taken off is not forgotten", async () => {
  assert.equal(DAYS, LIMITS.days);
  const disk = store();
  const night = (i: number): string => dateOf(new Date(Date.UTC(2026, 11, 25 - i)));
  const key = "a".repeat(32);
  disk.text = JSON.stringify({ name: "RED FOX 42", key, best: {}, sent: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [night(i), "RED FOX 42"])) });
  const asked: number[] = [];
  let works = 2;
  const server = (async (_url: string, init?: RequestInit) => {
    const { days } = JSON.parse(String(init?.body)) as { days: string[] };
    asked.push(days.length);
    return works-- > 0 ? new Response('{"ok":true}') : new Response("{}", { status: 503 });
  }) as typeof fetch;
  const b = createBoard({ fetch: server, storage: () => disk, now, rest });
  // Each change of anything else keeps all of them.
  b.name = "RED OWL 7";
  assert.equal(b.mine(night(99), "RED FOX 42"), true);
  assert.equal(await b.off(), false);
  assert.deepEqual(asked, [40, 40, 20]);
  assert.equal(b.stands(), true, "the button stays for the last 20");
  assert.equal(Object.keys((JSON.parse(disk.text!) as { sent: object }).sent).length, 20);
  works = 1;
  assert.equal(await b.off(), true);
  assert.deepEqual([asked.at(-1), b.stands()], [20, false]);
});

test("2 tabs: he takes himself off in 1 of them, and the other one does not make a stranger of him", async () => {
  const db = database();
  await whole(db, sent(quick(4), "RED OWL 7"));
  const disk = store();
  const heard: (() => void)[] = [];
  let clock = now().getTime();
  const tab = () => createBoard({ fetch: wire(db), storage: () => disk, now: () => new Date(clock), rest, changed: (f) => void heard.push(f) });
  const [a, b] = [tab(), tab()];
  a.name = "TINY DUCK 1";
  a.keep(best);
  await a.load(DAY);
  assert.ok((await a.send(best, a.name)).ok);
  heard.forEach((f) => f());
  const people = (x: typeof a) => x.board.rows.filter((r) => !r.bot).map((r) => [r.n, r.name, !!r.me, !!r.sent]);
  await b.load(DAY);
  assert.deepEqual(people(b), [[1, "TINY DUCK 1", true, true], [2, "RED OWL 7", false, true]]);
  assert.equal(await a.off(), true);
  heard.forEach((f) => f());
  assert.equal(b.stands(), false);
  assert.deepEqual(people(b), [[1, "TINY DUCK 1", true, false], [2, "RED OWL 7", false, true]]);
  // He comes back in the first one, with the same name. The second one hears it, and with the next answer of the server it shows him again.
  assert.ok((await a.send(best, a.name)).ok);
  heard.forEach((f) => f());
  clock += 60_000;
  await b.load(DAY);
  assert.deepEqual(people(b), [[1, "TINY DUCK 1", true, true], [2, "RED OWL 7", false, true]]);
  assert.equal(await a.off(), true);
  heard.forEach((f) => f());
  // And now with another name: the new row is not the old one.
  a.name = "GOLD LYNX 5";
  assert.ok((await a.send(best, a.name)).ok);
  heard.forEach((f) => f());
  assert.equal(b.stands(), true);
  const later = tab();
  await later.load(DAY);
  assert.deepEqual(people(later), [[1, "GOLD LYNX 5", true, true], [2, "RED OWL 7", false, true]]);
});

test("off the board, and on it again with another name, while the server still tells the old list: nobody stands there 2 times", async () => {
  const db = database();
  let stale: string | null = null;
  const lazy = (async (url: string, init?: RequestInit) => {
    if (init?.method) return wire(db)(url, init);
    return new Response((stale ??= await (await wire(db)(url, init)).text()));
  }) as typeof fetch;
  const b = createBoard({ fetch: lazy, storage: store, now, rest });
  b.name = "RED FOX 42";
  b.keep(best);
  assert.ok((await b.send(best, b.name)).ok);
  await b.load(DAY);
  assert.equal(await b.off(), true);
  b.name = "TINY LYNX 3";
  assert.ok((await b.send(best, b.name)).ok);
  await b.load(DAY);
  assert.deepEqual(b.board.rows.filter((r) => !r.bot).map((r) => [r.n, r.name, !!r.me]), [[1, "TINY LYNX 3", true]]);
});

test("somebody else takes the name that he has given back: that row is not his", async () => {
  const db = database();
  const b = createBoard({ fetch: wire(db), storage: store, now, rest });
  b.name = "RED FOX 42";
  b.keep(short);
  assert.ok((await b.send(short, b.name)).ok);
  await b.load(DAY);
  assert.equal(await b.off(), true);
  b.name = "TINY LYNX 3";
  assert.ok((await b.send(short, b.name)).ok);
  assert.ok(best.score > short.score);
  await whole(db, sent(best, "RED FOX 42", "somebody else"));
  await b.load(DAY);
  assert.deepEqual(b.board.rows.filter((r) => !r.bot).map((r) => [r.n, r.name, !!r.me]), [[1, "RED FOX 42", false], [2, "TINY LYNX 3", true]]);
});

test("others have come since he has seen the list: no place stands there 2 times, and the next answer brings them", async () => {
  const db = database();
  const [low, mid, high] = [quick(4), quick(5), quick(6)].sort((x, y) => x.score - y.score) as [Result, Result, Result];
  assert.ok(low.score < mid.score && mid.score < high.score && high.score < best.score, "4 different runs");
  await whole(db, sent(best, "RED OWL 7", "b".repeat(32)));
  await whole(db, sent(low, "BLUE BEAR 9", "c".repeat(32)));
  const b = createBoard({ fetch: wire(db), storage: store, now, rest });
  b.name = "TINY DUCK 1";
  b.keep(mid);
  const people = () => b.board.rows.filter((r) => !r.bot).map((r) => [r.n, r.name]);
  await b.load(DAY);
  assert.deepEqual(people(), [[1, "RED OWL 7"], [2, "TINY DUCK 1"], [3, "BLUE BEAR 9"]]);
  await whole(db, sent(high, "GOLD FOX 1", "d".repeat(32)));
  assert.deepEqual(await b.send(mid, b.name), { ok: true, place: 3, players: 4 });
  assert.deepEqual(people(), [[1, "RED OWL 7"], [3, "TINY DUCK 1"], [4, "BLUE BEAR 9"]]);
  // After a send it asks at once, also inside of the 20 seconds.
  await b.load(DAY);
  assert.deepEqual(people(), [[1, "RED OWL 7"], [2, "GOLD FOX 1"], [3, "TINY DUCK 1"], [4, "BLUE BEAR 9"]]);
});

test("2 tabs with 2 names: his old name does not come back as a stranger", async () => {
  const db = database();
  const disk = store();
  const heard: (() => void)[] = [];
  let clock = now().getTime();
  const tab = () => createBoard({ fetch: wire(db), storage: () => disk, now: () => new Date(clock), rest, changed: (f) => void heard.push(f) });
  const [a, b] = [tab(), tab()];
  const people = (x: typeof a) => x.board.rows.filter((r) => !r.bot).map((r) => [r.n, r.name, !!r.me, !!r.sent]);
  a.name = "TINY DUCK 1";
  a.keep(short);
  await a.load(DAY);
  assert.ok((await a.send(short, a.name)).ok);
  heard.forEach((f) => f());
  b.name = "GOLD LYNX 5";
  b.keep(best);
  await b.load(DAY);
  assert.ok((await b.send(best, b.name)).ok);
  heard.forEach((f) => f());
  assert.deepEqual(rowsOf(db).map((r) => r.name), ["GOLD LYNX 5"]);
  assert.deepEqual(people(a), [[1, "GOLD LYNX 5", true, false]]);
  clock += 60_000;
  await a.load(DAY);
  assert.deepEqual(people(a), [[1, "GOLD LYNX 5", true, true]]);
  // 1 tab has not heard of the other one yet, and sends under the name that it shows. The last press counts.
  for (const name of ["GOLD LYNX 5", "RED OWL 7"]) {
    const [c, d] = [tab(), tab()];
    await Promise.all([c.load(DAY), d.load(DAY)]);
    assert.ok((await c.send(best, "BLUE BEAR 9")).ok);
    assert.ok((await d.send(best, name)).ok);
    assert.deepEqual(people(d), [[1, name, true, true]]);
    assert.deepEqual([d.name, d.mine(DAY, name)], [name, true]);
  }
});

test("far down the list has holes: who comes in there moves the others by 1", async () => {
  // Number 1 to 50, and then each 10th one.
  const rows = [...Array.from({ length: 50 }, (_, i) => i + 1), 60, 70].map((n) => ({ n, name: `${n % 2 ? "RED FOX" : "GOLD LYNX"} ${20 + (n >> 1)}`, score: 100_000 - n * 1_000, wave: 5, splits: [] }));
  for (const [place, behind] of [[51, [61, 71]], [55, [61, 71]], [60, [61, 71]], [65, [71]]] as const) {
    const server = (async (_url: string, init?: RequestInit) => new Response(JSON.stringify(init?.method ? { ok: true, done: true, place, players: 76 } : { day: DAY, rules: RULES, players: 75, rows, curve: [], all: [] }))) as typeof fetch;
    const b = createBoard({ fetch: server, storage: store, now, rest });
    b.name = "TINY DUCK 1";
    const his = { ...short, score: 100_500 - place * 1_000 };
    b.keep(his);
    await b.load(DAY);
    assert.ok((await b.send(his, b.name)).ok);
    const all = b.board.rows.filter((r) => !r.bot);
    const at = all.findIndex((r) => r.me);
    assert.deepEqual([all[at]!.n, ...all.slice(at + 1).map((r) => r.n)], [place, ...behind], `place ${place}`);
  }
});

test("the raid of last week: he plays beside its board, and nobody on it moves", async () => {
  const old = "2026-12-18";
  const rows = [9_000, 5_000, 2_000].map((score, i) => ({ n: i + 1, name: `RED ${["OWL", "FOX", "BEAR"][i]} 7`, score, wave: 5, splits: [] }));
  const b = createBoard({ fetch: () => Promise.resolve(new Response(JSON.stringify({ day: old, rules: RULES, players: 3, rows, curve: [], all: [] }))), storage: store, now, rest });
  await b.load(old);
  b.keep({ ...short, day: old, score: 6_000 });
  assert.equal(b.open(old), false);
  assert.deepEqual(b.board.rows.filter((r) => !r.bot).map((r) => [r.n, r.score, !!r.me]), [[1, 9_000, false], [0, 6_000, true], [2, 5_000, false], [3, 2_000, false]]);
});

test("the browser may not answer from its own memory", async () => {
  const how: (string | undefined)[] = [];
  const b = createBoard({ fetch: (async (_url: string, init?: RequestInit) => (how.push(init?.cache), new Response("{}"))) as typeof fetch, storage: store, now, rest });
  await b.load(DAY);
  assert.deepEqual(how, ["reload"]);
});

test("2 tabs: none of them writes over a better run, the name or its key", async () => {
  const db = database();
  const disk = store();
  const heard: (() => void)[] = [];
  const tab = () => createBoard({ fetch: wire(db), storage: () => disk, now, rest, changed: (f) => void heard.push(f) });
  const [a, b] = [tab(), tab()];
  await a.load(DAY);
  a.name = "GOLD FOX 7";
  a.keep(best);
  assert.ok((await a.send(best, a.name)).ok);
  // The other one was opened before, and it knows nothing of all that.
  assert.equal(b.best(DAY), 0);
  b.keep(short);
  const kept = JSON.parse(disk.text!) as { name: string; key: string; best: Record<string, { score: number }>; sent: Record<string, string> };
  assert.equal(kept.best[DAY]!.score, best.score);
  assert.deepEqual([kept.name, kept.sent[DAY], kept.key.length], ["GOLD FOX 7", "GOLD FOX 7", 32]);
  assert.deepEqual([b.name, b.best(DAY)], ["GOLD FOX 7", best.score]);
  // With the same key he is the same person: a worse run is no second row.
  await b.load(DAY);
  assert.deepEqual(await b.send(short, b.name), { ok: true, place: 1, players: 1 });
  assert.equal(rowsOf(db).length, 1);
  // And without a write the browser tells it.
  a.name = "RED OWL 7";
  heard.forEach((f) => f());
  assert.equal(b.name, "RED OWL 7");
  // The disk is full. Then his best run lives in this tab, and no old one comes back over it.
  const full = createBoard({ fetch: dead, storage: () => ({ getItem: () => disk.text, setItem: () => { throw new Error("full"); } }), now, rest });
  full.keep({ ...best, score: best.score + 5 });
  full.name = "RED LYNX 9";
  assert.equal(full.best(DAY), best.score + 5);
  full.keep({ ...best, score: best.score + 6 });
  assert.equal(full.name, "RED LYNX 9", "the old name on the disk does not come back");
});

test("a row with your name and more points than you ever had is not yours", async () => {
  const disk = store();
  disk.text = JSON.stringify({ name: "RED FOX 42", key: "", best: { [DAY]: { score: 500, wave: 3, splits: [] } }, sent: { [DAY]: "RED FOX 42" } });
  const rows = [{ n: 1, name: "RED FOX 42", score: 9_000, wave: 9, splits: [] }];
  const b = createBoard({ fetch: () => Promise.resolve(new Response(JSON.stringify({ day: DAY, rules: RULES, players: 1, rows, curve: [], all: [] }))), storage: () => disk, now, rest });
  await b.load(DAY);
  assert.deepEqual(b.board.rows.filter((r) => !r.bot).map((r) => [r.score, !!r.me]), [[9_000, false], [500, true]]);
});

test("the page asks 1 time in 20 seconds, and it shows the bots before the server has answered", async () => {
  let t = NOW.getTime();
  let asked = 0;
  const slow = (async () => (asked++, new Response(JSON.stringify({ day: DAY, rules: RULES, players: 0, rows: [], curve: [], all: [] })))) as typeof fetch;
  const b = createBoard({ fetch: slow, storage: store, now: () => new Date(t), rest });
  const soon: [number, boolean][] = [];
  await b.load(DAY, () => void soon.push([b.board.rows.length, b.board.live]));
  await b.load(DAY, () => void soon.push([0, true]));
  assert.equal(asked, 1);
  t += 21_000;
  await b.load(DAY);
  assert.equal(asked, 2);
  await b.load("2026-12-24");
  assert.equal(asked, 3);
  const mute = createBoard({ fetch: dead, storage: store, now, rest });
  await mute.load(DAY, () => void soon.push([mute.board.rows.length, mute.board.live]));
  assert.ok(soon.length >= 1 && soon.every(([n, live]) => n >= 9 && !live), JSON.stringify(soon));
});

test("you beat 83 percent: near the top it is exact, further down the curve knows it", async () => {
  const rows = Array.from({ length: 65 }, (_, i) => ({ n: i < 50 ? i + 1 : (i - 44) * 10, name: `RED ${["FOX", "BEAR", "OWL"][i % 3]} ${1 + Math.floor(i / 3)}`, score: 100_000 - i * 1_000, wave: 9, splits: [] }));
  const reply = { day: DAY, rules: RULES, players: 1_000, rows, curve: [[0, 10_000, 500], [10_000, 40_000, 300], [40_000, 200_000, 200]], all: [] };
  const b = createBoard({ fetch: () => Promise.resolve(new Response(JSON.stringify(reply))), storage: store, now, rest });
  // Without this line his name is rolled, and 1 time in 288 it is 1 of the 65 above.
  b.name = "SALTY OTTER 99";
  await b.load(DAY);
  assert.equal(b.beaten(100_001), 100);
  assert.equal(b.beaten(99_500), 99);
  assert.equal(b.beaten(5_000), 25);
  assert.equal(b.beaten(10_000), 50);
  assert.equal(b.beaten(25_000), 65);
  // Between place 60 and place 70 nobody knows the place yet.
  b.keep({ ...short, score: rows[50]!.score - 500 });
  assert.equal(b.board.rows.find((r) => r.me)!.n, 0);
  const bots = b.board.rows.filter((r) => r.bot);
  assert.ok(bots.length > 0 && bots.every((r) => !rows.some((p) => p.score > r.score * 0.75 && p.score < r.score * 1.33)), "where people are, there is no bot");
});

test("a broken answer is no answer, and a strange row is left out", () => {
  const row = { n: 1, name: "RED FOX 42", score: 5, wave: 1, splits: [5] };
  const good = { rules: RULES, players: 1, rows: [row], curve: [[0, 500, 1]], all: [] };
  assert.equal(readAnswer(good)!.rows.length, 1);
  for (const v of [null, 5, "x", [], {}, { ...good, rules: RULES + 1 }, { ...good, rows: 5 }, { ...good, players: "1" }]) assert.equal(readAnswer(v), null);
  assert.equal(readAnswer({ ...good, rows: [null, 5, { ...row, name: "<img src=x>" }, { ...row, score: "9" }, { ...row, splits: ["<b>"] }] })!.rows.length, 0);
});

test("what somebody has written into the storage by hand does no harm", () => {
  for (const text of ["{", "5", "[]", '{"name":"<b>","best":5}', `{"best":{"${DAY}":{"score":"9"}}}`]) {
    const b = createBoard({ fetch: dead, storage: () => ({ getItem: () => text, setItem: () => {} }), now, rest });
    assert.ok(isName(b.name));
    assert.equal(b.best(DAY), 0);
  }
  const disk = store();
  const b = createBoard({ fetch: dead, storage: () => disk, now, rest });
  for (let i = 1; i < 45; i++) b.keep({ ...short, day: dateOf(new Date(Date.UTC(2026, 11, i))) });
  // Each night stays, or "your best of all nights" would be a lie after a month. The points after each wave stay for 30 nights.
  const nights = Object.values((JSON.parse(disk.text!) as { best: Record<string, { splits: number[] }> }).best);
  assert.deepEqual([nights.length, nights.filter((n) => n.splits.length).length, nights[0]!.splits.length], [44, 30, 0]);
  assert.equal(b.best("2027-01-13"), short.score);
  assert.equal(b.streak("2027-01-13"), 44);
});

// ---------------------------------------------------------------- what somebody reads

const END: Result = { ...best, why: "empty", dawns: 0, wave: 9, left: 0, times: 1, bonus: 0, pig: 0, marks: "oososossx", cause: null };
/** The title and the line of the end card, as he reads them. */
const card = (o: Partial<Result>): string[] => story({ ...END, ...o }).map(([key, values]) => {
  const text = speak(key, values);
  assert.doesNotMatch(text, /[[\]{}]|undefined/, key);
  return text;
});

test("the end card: he goes home, and something is missing", () => {
  assert.deepEqual(card({ why: "home", dawns: 1, wave: 14, left: 8, times: 1.8, bonus: 486_000 }), ["Good morning. The haus is still yours.", "At home: 8 of 10. That made it x1.8: +486,000."]);
});
test("the end card: he goes home, and nothing is missing", () => {
  assert.equal(card({ why: "home", dawns: 1, wave: 11, left: 10, times: 2, bonus: 5 })[0], "Good morning. You still own everything.");
  // This sentence belongs only to him.
  for (const why of ["empty", "stop", "home"] as const) for (const dawns of [0, 1, 2, 3]) for (const left of [0, 9]) assert.doesNotMatch(card({ why, dawns, left }).join(), /everything/);
});
test("the end card: the third sunrise", () => assert.equal(card({ why: "home", dawns: 3, wave: 31, left: 10, times: 4, bonus: 5 })[0], "3 sunrises. They gave up."));
test("the end card: they got it all, and who took the most", () => {
  assert.deepEqual(card({ cause: { kind: "tracker", n: 4 } }), ["They got it all.", "Trackers took the most in wave 9. Tap the ones that carry something first."]);
  // Not everybody has a sentence of his own.
  assert.deepEqual(card({ cause: { kind: "cookie", n: 4 } }), ["They got it all.", "You held the haus for 8 waves."]);
  assert.deepEqual([card({ wave: 1 })[1], card({ wave: 2 })[1]], ["They were quick. You will be quicker.", "You held the haus for 1 wave."]);
  for (const kind of ["cookie", "tracker", "truck", "harvester", "blimp", "phisher", "friend", "hiker", "box", "terms", "cloud", "cat", "rent"] as const) card({ cause: { kind, n: 1 } });
});
test("the end card: a sunrise, and then they got it all", () => assert.equal(card({ dawns: 1, wave: 13 })[0], "You saw the sunrise. Then they got it all."));
test("the end card: he stops in the middle of a night", () => {
  assert.deepEqual(card({ why: "stop" }), ["You left as the owner.", "You held the haus for 8 waves."]);
  assert.equal(card({ why: "stop", dawns: 1, wave: 13 })[1], "You held the haus for 12 waves and saw the sunrise.");
  assert.equal(card({ why: "stop", wave: 1 })[1], "The next one will be longer.");
});

test("the message to a friend: 3 lines, and the link behind them", () => {
  const text = message(speak, END);
  assert.deepEqual(text.split("\n"), ["They came for my haus. Dec 25", row(END.marks), `I scored ${best.score.toLocaleString("en-US")}. Beat it:`]);
  assert.equal(message(speak, { ...END, marks: "" }).split("\n").length, 2);
});

const line = (name: string, score: number, o: Partial<Row> = {}): Row => ({ n: 0, name, score, wave: 9, splits: [], ...o });
const LADDER = [line("BOT OWL", 900, { bot: true }), line("RED FOX 42", 700), line("BLUE HARE 7", 500), line("SNOWY OWL 5", 300, { me: true })];
const said = (l: [string, Record<string, string | number>] | null): string => (l ? speak(...l) : "");

test("number 1 of the people is not the leader while a bot has more points", () => {
  assert.equal(said(checked(1, 750, LADDER)), "Checked. Best human. Bots still ahead: 1.");
  assert.equal(said(checked(1, 950, LADDER)), "Checked. You are number 1.");
  assert.equal(said(checked(2, 550, LADDER)), "Checked. You are number 2.");
  assert.equal(said(checked(0, 5, LADDER)), "Checked. Your score counts.");
  // The next one in front of him is not always the leader.
  assert.doesNotMatch(RAID["end.not_yet"]!, /lead/);
});

test("the end card tells what GO HOME had offered, and whom he would have passed", () => {
  const r = { ...END, score: 300, missed: { score: 800, wave: 12 } };
  const text = (...a: Parameters<typeof regret>): string => regret(...a).map((l) => said(l)).join(" ").replaceAll("\u00a0", " ");
  assert.equal(text(r, LADDER, null), "GO HOME after wave 12 was 800. That passes RED FOX 42.");
  // His friend is more to him than a better stranger. But only when he would have passed him.
  const friend: Dare = { name: "LOUD WOLF 3", day: DAY, seed: 1, score: 400, splits: [] };
  assert.match(text(r, LADDER, friend), /passes LOUD WOLF 3/);
  assert.match(text(r, LADDER, { ...friend, score: 801 }), /passes RED FOX 42/);
  assert.equal(text({ ...r, missed: { score: 450, wave: 11 } }, LADDER, null), "GO HOME after wave 11 was 450.");
  // To have the same points is not to pass.
  assert.equal(regret({ ...r, missed: { score: 500, wave: 11 } }, LADDER, null).length, 1);
  assert.deepEqual([regret({ ...r, missed: null }, LADDER, null), regret({ ...r, score: 800 }, LADDER, null)], [[], []]);
});

test("the end card teaches 1 thing: the pig, or the bill of the free turret", () => {
  const log = (...all: ("more" | "call")[]): string => {
    const l = new Recorder();
    all.forEach((k, i) => l.add(i * 100, { k }));
    return l.text();
  };
  const r = { ...END, wave: 6, log: log("call", "call"), rent: 1_310, rentTook: 0 };
  let asked = 0;
  const yes = (): boolean => !!++asked;
  assert.equal(said(lesson(r, yes)), "The leaders feed the pig. Try BRING MORE.");
  assert.equal(asked, 1);
  // He has fed it, and then it was gone: r.pig is 0, but he knows the pig.
  assert.equal(said(lesson({ ...r, log: log("call", "more") }, yes)), "Your free turret cost 1,310 crystals.");
  assert.equal(said(lesson({ ...r, wave: 5 }, yes)), "Your free turret cost 1,310 crystals.");
  assert.equal(said(lesson({ ...r, log: "?" }, yes)), "Your free turret cost 1,310 crystals.");
  assert.equal(asked, 1, "the day counts only when he sees the line");
  assert.equal(said(lesson({ ...r, rentTook: 2 }, () => false)), "Your free turret cost 1,310 crystals and 2 of your things.");
  assert.equal(lesson({ ...r, rent: 0 }, () => false), null);
});

test("the end card knows the next raid", () => {
  const at = (day: string, hours: number): Date => new Date(endOf(day).getTime() - hours * 3_600_000);
  const seen = new Set<string>();
  for (let i = 1; i <= 30; i++) {
    const day = dateOf(new Date(Date.UTC(2026, 11, i)));
    const g = new Raid(seedOf(dateOf(new Date(Date.UTC(2026, 11, i + 1)))), true);
    const text = coming(speak, day, at(day, 30));
    assert.match(text, /^Tomorrow, \d+:\d\d.[AP]M: .*costs half\.$/);
    assert.ok(text.includes(speak(`seat.${g.chair}`)));
    assert.equal(text.includes(speak(`twist.${g.twist.id}`)), g.twist.id !== "calm");
    seen.add(g.twist.id);
  }
  assert.ok(seen.has("calm") && seen.size > 3);
  // 1 minute before it begins it is no longer "tomorrow", and after that it is there.
  assert.match(coming(speak, DAY, at(DAY, 1 / 60)), /^Today, /);
  assert.equal(coming(speak, DAY, endOf(DAY)), "A new raid has begun. Everybody starts at 0.");
});

test("the end card shows the friend who has dared him, wherever he stands", () => {
  const rows = Array.from({ length: 20 }, (_, i): RaceRow => ({ n: i + 1, name: i === 12 ? "RED FOX 42" : `GOLD BEAR ${i + 1}`, score: 20_000 - i * 1_000, wave: 5, splits: [], sent: true, ...(i === 12 ? { me: true } : {}) }));
  const dare = (name: string, score: number): Dare => ({ name, score, day: DAY, seed: 1, splits: [] });
  const seen = (list: RaceRow[], friend?: string) => around(list, 8, friend).map(({ row: r, gap }) => `${gap ? "... " : ""}${r.n || "-"} ${r.name}`);
  // Nobody has dared him: the leader, and 7 around him.
  assert.deepEqual(withFriend(rows, null), rows);
  assert.deepEqual(seen(rows), ["1 GOLD BEAR 1", "... 10 GOLD BEAR 10", "11 GOLD BEAR 11", "12 GOLD BEAR 12", "13 RED FOX 42", "14 GOLD BEAR 14", "15 GOLD BEAR 15", "16 GOLD BEAR 16"]);
  // The friend is not on the board: he gets a line at the place of his score, and no number, because nobody has checked it.
  const with1 = withFriend(rows, dare("TINY DUCK 1", 9_500));
  assert.deepEqual([with1.length, with1[11]!.name, with1[11]!.n, with1[11]!.me], [21, "TINY DUCK 1", 0, undefined]);
  assert.ok(seen(with1, "TINY DUCK 1").includes("- TINY DUCK 1"));
  // Far above, far below, and better than everybody.
  assert.deepEqual(seen(withFriend(rows, dare("TINY DUCK 1", 17_500)), "TINY DUCK 1").slice(0, 3), ["1 GOLD BEAR 1", "... - TINY DUCK 1", "... 11 GOLD BEAR 11"]);
  assert.deepEqual(seen(withFriend(rows, dare("TINY DUCK 1", 5)), "TINY DUCK 1").slice(-2), ["15 GOLD BEAR 15", "... - TINY DUCK 1"]);
  assert.equal(seen(withFriend(rows, dare("TINY DUCK 1", 90_000)), "TINY DUCK 1")[0], "- TINY DUCK 1");
  // He stands on the board already: 1 line is enough, with his number.
  assert.equal(withFriend(rows, dare("GOLD BEAR 3", 5)).length, 20);
  assert.deepEqual(seen(rows, "GOLD BEAR 3").slice(0, 3), ["1 GOLD BEAR 1", "... 3 GOLD BEAR 3", "... 11 GOLD BEAR 11"]);
  // He stands there with less than he has dared with. The better run counts, as in the sentence above the list.
  const with2 = withFriend(rows, dare("GOLD BEAR 15", 9_500));
  assert.deepEqual([with2.length, with2.filter((x) => x.name === "GOLD BEAR 15").map((x) => [x.n, x.score]), with2[11]!.name], [20, [[0, 9_500]], "GOLD BEAR 15"]);
  // His name is yours tonight. You stay who you are.
  assert.deepEqual(withFriend(rows, dare("RED FOX 42", 90_000)), rows);
  // Each line comes 1 time, in the right order, and the player is always there.
  for (let i = 0; i < 20; i++)
    for (let f = 0; f < 20; f++) {
      const list = rows.map((r, j): RaceRow => ({ ...r, me: j === i }));
      const n = around(list, 8, list[f]!.name).map((x) => x.row.n);
      assert.deepEqual(n, [...new Set(n)].sort((x, y) => x - y), `player ${i}, friend ${f}`);
      assert.ok(n.length === 8 && n.includes(1) && n.includes(i + 1) && n.includes(f + 1), `player ${i}, friend ${f}: ${n}`);
    }
});

test("a dare goes on until he has won. The raid of another day goes on only when he plays it again", () => {
  assert.deepEqual([goesOn(false, false, true), goesOn(false, false, false)], [true, true], "tonight, and he has lost: again, or first the facts");
  assert.deepEqual([goesOn(false, true, true), goesOn(false, true, false)], [false, false], "tonight, and he has won");
  assert.deepEqual([goesOn(true, true, true), goesOn(true, false, true)], [true, true], "an old day and Again: the same thieves, also after he has won");
  assert.deepEqual([goesOn(true, true, false), goesOn(true, false, false)], [false, false], "an old day, and he goes away");
});

test("the picture of a dare: its words, and a place for each wave", () => {
  assert.deepEqual(words(speak, { ...END, score: 194_741 }, "RED FOX 42"), { beat: ["BEAT", "THIS"], name: "RED FOX 42", score: "194,741", rank: "OWNER", raid: "The raid of Dec 25", same: "Same thieves for you. Free. 5 minutes.", home: "sanctum.haus" });
  assert.deepEqual(squares(""), []);
  for (const marks of ["x", "oosoossoox", "o".repeat(10), "o".repeat(13), "o".repeat(29) + "x", "s".repeat(47)]) {
    const all = squares(marks);
    assert.equal(all.filter((s) => s.kind !== "sun").map((s) => s.kind).join(""), marks);
    assert.equal(all.filter((s) => s.kind === "sun").length, row(marks).split("|").length - 1);
    for (const s of all) assert.ok(s.x >= 60 && s.x + s.w <= 1020.001 && s.y >= 872 && s.y + s.h <= 1006.001 && s.w > 10, `${marks}: ${JSON.stringify(s)}`);
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) assert.ok(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y, marks);
  }
  // The middle of a short night is the middle of the picture.
  const [a, b] = [squares("oso")[0]!, squares("oso")[2]!];
  assert.ok(Math.abs(a.x + b.x + b.w - 1080) < 0.001);
});

test("the row of the night: 1 sign for each wave, a bar for each sunrise", () => {
  assert.equal(row("oosoooooooox"), "\u25a0\u25a0\u25a1\u25a0\u25a0\u25a0\u25a0\u25a0\u25a0\u25a0|\u25a0\u00d7");
  assert.equal(row(""), "");
  assert.equal(row("ooooooooox"), "\u25a0".repeat(9) + "\u00d7", "no sunrise for who loses in wave 10");
  assert.equal(row("o".repeat(30)).split("|").length, 4);
  assert.equal(time(endOf(DAY), "America/New_York"), "5:00\u00a0AM");
  assert.equal(time(endOf(DAY), "Europe/Paris"), "11:00\u00a0AM");
});
