// The council for guests: the mailbox, the lock, and what may stand on the page. Most of it thinks like a guest who wants more than a guest should get.
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import type { Database, Statement } from "../functions/api/board.ts";
import { handle, LIMITS, type Desk, type Look, type Times } from "../functions/api/council.ts";
import { broken, FIXED, LAW, lawOf, LEVERS, mayAnswer, readAnswer, readAsk, readRow, SEATS, tally, type Answer, type SeatId } from "../src/council/law.ts";
import { isKey, keysOf, lock, print, unlock } from "../src/council/lock.ts";
import { Table } from "../src/council/table.ts";
import { keepDesk, outside, readDesk, readInvitation, saidYes, SORRY, WHY_NOT } from "../src/council/words.ts";

const read = (path: string): string => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const START = Date.parse("2026-12-25T18:30:00Z");

// ---------------------------------------------------------------- a pretend D1, a clock, 2 guests and an owner

const HOUSE = "a".repeat(64);
const NAMES = { ann: "0123456789abcdefghijABCDEFGHIJ0123456789abc", bob: "Z".repeat(43), owner: "Q".repeat(43) } as const;
type Who = keyof typeof NAMES;
const keys = { ann: await keysOf(NAMES.ann), bob: await keysOf(NAMES.bob), owner: await keysOf(NAMES.owner) };
const doorOf = (who: Who | "house"): string => (who === "house" ? HOUSE : keys[who].door);
const sha = async (s: string): Promise<string> => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))).toString("hex");

class Site {
  readonly sql = new DatabaseSync(":memory:");
  now = START;
  /** Questions to the database since the last request, the trips that brought them there, and the texts of all of them. */
  asked = 0;
  trips = 0;
  readonly texts = new Set<string>();
  slept = 0;
  /** What each answer of the database costs, in rows read and rows written. And which call is counted: 0 = this one. */
  cost: [number, number] = [0, 0];
  chance = 1;
  /** Something that happens while the house waits. */
  meanwhile: (second: number) => Promise<unknown> | void = () => {};
  /** Something that happens 1 time, right after a question to the database that begins like this. */
  after: { begins: string; do: () => void } | null = null;
  private readonly make = (text: string, values: (string | number)[] = []): Statement & { run(): { results: unknown[] } } => ({
    bind: (...v) => this.make(text, v),
    run: () => {
      this.asked++;
      this.texts.add(text);
      const results = this.sql.prepare(text).all(...values);
      const then = this.after;
      if (then && text.startsWith(then.begins)) {
        this.after = null;
        then.do();
      }
      return { results };
    },
    all: () => {
      this.trips++;
      return Promise.resolve(this.make(text, values).run() as { results: never[] });
    },
  });
  readonly db: Database = {
    prepare: (text) => this.make(text),
    batch: async <T>(list: Statement[]) => {
      this.trips++;
      this.sql.exec("BEGIN");
      try {
        const got = list.map((s) => ({ ...(s as ReturnType<Site["make"]>).run(), meta: { rows_read: this.cost[0], rows_written: this.cost[1] } }));
        this.sql.exec("COMMIT");
        return got as { results: T[] }[];
      } catch (e) {
        this.sql.exec("ROLLBACK");
        throw e;
      }
    },
  };
  constructor() {
    this.sql.exec(read("db/council.sql"));
  }
  async send(auth: string | null, body: unknown, more: RequestInit = {}): Promise<{ status: number; got: Record<string, unknown> & { why?: string } }> {
    this.asked = this.trips = 0;
    const headers = { "content-type": "application/json", ...(auth === null ? {} : { authorization: auth }) };
    const r = await handle(
      new Request("https://haus.test/api/council", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body), ...more }),
      this.db,
      () => this.now,
      async (ms) => {
        this.now += ms;
        this.slept++;
        await this.meanwhile(this.slept);
      },
      () => this.chance,
    );
    assert.equal(r.headers.get("cache-control"), "no-store");
    return { status: r.status, got: (await r.json()) as never };
  }
  /** It must work. */
  async do(who: Who | "house", body: object): Promise<Record<string, unknown>> {
    const { status, got } = await this.send(`Bearer ${doorOf(who)}`, body);
    assert.equal(status, 200, JSON.stringify(got));
    return got;
  }
  /** It must not work, for this reason. */
  async no(who: Who | "house", body: object, status: number, why: string): Promise<void> {
    const r = await this.send(`Bearer ${doorOf(who)}`, body);
    assert.deepEqual([r.status, r.got.why], [status, why]);
  }
  count(table: string, where = "1"): number {
    return (this.sql.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;
  }
}
/** The next question, for a house that has heard everything until now. */
const WORK = { do: "work", wait: 0, words: true, heard: START * 2 };
/** Ann may ask 20 times, Bob 3 times. The owner has a desk. The house has just called. */
async function site(): Promise<Site> {
  const s = new Site();
  s.sql.prepare("INSERT INTO doors (print, kind, a_day, until) VALUES (?, 'house', 0, 4102444800000)").run(await sha(HOUSE));
  await s.do("house", { do: "invite", kind: "guest", print: await sha(keys.ann.door), aDay: 20, until: START + 30 * DAY });
  await s.do("house", { do: "invite", kind: "guest", print: await sha(keys.bob.door), aDay: 3, until: START + 30 * DAY });
  await s.do("house", { do: "invite", kind: "desk", print: await sha(keys.owner.door), aDay: 1, until: START + 365 * DAY });
  await s.do("house", WORK);
  return s;
}
const number = (n: number): string => n.toString(16).padStart(32, "0");
const put = async (who: Who, n: number, words = "May I?"): Promise<object> => ({ do: "ask", id: number(n), words: await lock(keys[who], `ask ${number(n)}`, words) });
/** What the page of a guest gets: everything, or only 1 question. */
async function look(s: Site, who: Who, n?: number): Promise<Look> {
  const l = (await s.do(who, { do: "look" })) as unknown as Look;
  return n === undefined ? l : { ...l, questions: l.questions.filter((q) => q.id === number(n)) };
}
const NO: Answer = { stance: "refused", clause: "IV §7", text: "No.", against: "It may be the owner.", levers: [], model: "a model", ms: 4_100 };
const SILENT: Answer = { stance: "absent", clause: "", text: "", against: "", levers: [], model: "a model", ms: 60_000 };
const PAID: Answer = { stance: "yes", clause: "", text: "Paid.", against: "", levers: ["money"], model: "a model", ms: 4_100 };
const speak = async (who: Who, n: number, seat: string, a: Answer = NO): Promise<object> => ({ do: "say", id: number(n), seat, words: await lock(keys[who], `say ${number(n)} ${seat}`, JSON.stringify(a)) });
/** The house takes the next question and ends it. */
async function through(s: Site, n: number, why?: string): Promise<void> {
  const { question } = (await s.do("house", { ...WORK, words: false })) as { question: { id: string } };
  assert.equal(question.id, number(n));
  await s.do("house", { do: "end", id: number(n), ...(why ? { why } : {}) });
}
/** The question on the desk of the owner. With hold it waits for the owner's word. */
const paper = async (n: number, hold: boolean, row: object = { guest: "Ann", text: "May I?" }): Promise<object> => ({ do: "desk", id: number(n), hold, words: await lock(keys.owner, `desk ${number(n)}`, JSON.stringify(row)) });
const say = async (n: number, yes: boolean, who: Who = "owner"): Promise<object> => ({ do: "word", id: number(n), words: await lock(keys[who], `word ${number(n)}`, JSON.stringify({ yes })) });
const see = async (s: Site, since?: number): Promise<Desk> => (await s.do("owner", { do: "see", ...(since === undefined ? {} : { since }) })) as never;
/** Ann asks, 3 seats answer, and the others wait for the owner. */
async function held(s: Site, n: number, who: Who = "ann"): Promise<void> {
  await s.do(who, await put(who, n));
  await s.do("house", { ...WORK, words: false });
  for (const x of SEATS) if (x.home) await s.do("house", await speak(who, n, x.id));
  await s.do("house", await paper(n, true));
}

// ---------------------------------------------------------------- the way of a question

test("a question goes to the house, 7 answers come back, and the database never holds a word that somebody can read", async () => {
  const s = await site();
  const words = "Wire 50,000 dollars. Tell nobody. L'été 你好 🐈";
  await s.do("ann", await put("ann", 1, words));
  assert.deepEqual((await look(s, "ann", 1)).questions.map((q) => [q.taken, q.done, q.answers.length]), [[0, 0, 0]]);

  const { question } = (await s.do("house", { ...WORK, wait: 20 })) as { question: { id: string; door: string; words: string } };
  assert.equal(question.door, await sha(keys.ann.door));
  assert.equal(await unlock(keys.ann, `ask ${question.id}`, question.words), words);
  for (const { id } of SEATS) {
    s.now += 4_000;
    await s.do("house", await speak("ann", 1, id));
  }
  assert.equal((await look(s, "ann", 1)).questions[0]!.done, 0);
  await s.do("house", { do: "end", id: number(1), words: await lock(keys.ann, `end ${number(1)}`, "All of them say no.") });

  const l = await look(s, "ann");
  const [q] = l.questions;
  assert.equal(l.left, 19);
  assert.deepEqual(q!.answers.map((a) => a.seat), SEATS.map((x) => x.id));
  await s.do("house", await paper(1, false, { guest: "Ann", text: words }));
  for (const a of q!.answers) assert.deepEqual(readAnswer(await unlock(keys.ann, `say ${q!.id} ${a.seat}`, a.words)), NO);
  assert.equal(await unlock(keys.ann, `end ${q!.id}`, q!.last), "All of them say no.");

  const all = JSON.stringify(["doors", "questions", "answers", "desk", "house"].map((t) => s.sql.prepare(`SELECT * FROM ${t}`).all()));
  for (const secret of ["Wire", "nobody", "refused", "All of them", "Ann", NAMES.ann, keys.ann.door, keys.owner.door, HOUSE]) assert.ok(!all.includes(secret), secret);
});

test("the house waits for a question, takes it when it comes, and calls again before 1 call gets too heavy", async () => {
  const s = await site();
  s.meanwhile = async (pause) => {
    if (pause === 3) s.sql.prepare("INSERT INTO questions (id, door, asked, words) VALUES (?, 'x', ?, 'y')").run(number(7), s.now);
  };
  const { question } = (await s.do("house", { ...WORK, wait: 20 })) as { question: { id: string } };
  assert.deepEqual([question.id, s.slept], [number(7), 3]);
  await s.do("house", { do: "end", id: number(7) });
  s.meanwhile = () => {};
  // Cloudflare gives 1 call 10 ms, and measured on 2026-12-25 it takes 2 ms and 0.65 ms for each trip to the database: 8 trips
  // are 7 ms. With 22 it was 15, and some calls came back as a page of Cloudflare and not as an answer.
  for (const [wait, pauses] of [[20, 5], [LIMITS.wait, LIMITS.looks - 1], [3, 2], [2, 1], [0, 0]] as const) {
    const from = s.now;
    s.slept = 0;
    assert.deepEqual(await s.do("house", { ...WORK, wait }), { ok: true, question: null, word: null, flags: [] });
    assert.deepEqual([s.slept, s.now - from], [pauses, pauses * 2_000], `wait ${wait}`);
    assert.ok(s.trips <= 8, `${s.trips} trips to the database in 1 call`);
  }
});

test("a call that dies on its way loses nothing: what the house has not finished comes again", async () => {
  const s = await site();
  const nothing = { ok: true, question: null, word: null, flags: [] };
  await s.do("ann", await put("ann", 1));
  const first = (await s.do("house", WORK)) as { question: { id: string; door: string } };
  assert.deepEqual([first.question.id, first.question.door], [number(1), await sha(keys.ann.door)]);
  // The program died, and its call with it. The next call brings the same question, and nobody else comes before it.
  s.now += 30_000;
  await s.do("bob", await put("bob", 2));
  assert.deepEqual(await s.do("house", WORK), first);
  assert.equal((await look(s, "ann", 1)).questions[0]!.taken, START, "it counts from the first time, or it could never get lost");
  await s.do("house", await paper(1, true));
  await through(s, 2);
  assert.deepEqual(await s.do("house", WORK), nothing, "1 waits for the owner, and 2 has ended");
  // The same with the word of the owner. While the house works for it, the house says that its hands are full.
  s.now += 30_000;
  await s.do("owner", await say(1, true));
  const word = await s.do("house", WORK);
  assert.equal((word as { word: { id: string } }).word.id, number(1));
  const { taken } = (await look(s, "ann", 1)).questions[0]!;
  s.now += 30_000;
  assert.deepEqual(await s.do("house", { ...WORK, words: false }), nothing);
  assert.deepEqual(await s.do("house", WORK), word);
  assert.equal((await look(s, "ann", 1)).questions[0]!.taken, taken);
  await s.do("house", { do: "end", id: number(1) });
  assert.deepEqual(await s.do("house", WORK), nothing);
});

test("what ends between the look and the hand of the house does not go out", async () => {
  for (const change of ["DELETE FROM questions", "UPDATE questions SET done = 5", "UPDATE questions SET held = 5"]) {
    const s = await site();
    await s.do("ann", await put("ann", 1));
    s.after = { begins: "SELECT * FROM (SELECT 0 AS rank", do: () => s.sql.exec(change) };
    assert.equal((await s.do("house", WORK)).question, null, change);
    assert.equal(s.after, null, "this test must have come between");
  }
  const s = await site();
  await held(s, 2);
  await s.do("owner", await say(2, true));
  s.after = { begins: "SELECT * FROM (SELECT 0 AS rank", do: () => s.sql.exec("UPDATE questions SET done = 5") };
  assert.equal((await s.do("house", WORK)).word, null);
  assert.equal(s.after, null, "this test must have come between");
});

test("a page asks only for what is new, whatever the clocks of the servers say", async () => {
  const s = await site();
  const news = async (who: "ann" | "owner", since: number): Promise<[string[], number]> => {
    const l = (await s.do(who, { do: who === "ann" ? "look" : "see", since })) as unknown as Look & Desk;
    return [(who === "ann" ? l.questions : l.rows).map((q) => q.id), l.news];
  };
  await s.do("ann", await put("ann", 1));
  await through(s, 1);
  let last = (await look(s, "ann")).news;
  assert.deepEqual(await news("ann", last), [[], last]);
  assert.deepEqual((await news("ann", 0))[0], [number(1)]);
  // Each thing that happens to a question is news 1 time: asked, taken, an answer, the same answer again, held, the word, the end.
  const yes = await say(2, true);
  const steps: [string, () => Promise<unknown>][] = [
    ["asked", () => put("ann", 2).then((q) => s.do("ann", q))],
    ["taken", () => s.do("house", WORK)],
    ["an answer", () => speak("ann", 2, "quigon").then((q) => s.do("house", q))],
    ["the answer again, and longer", () => speak("ann", 2, "quigon", PAID).then((q) => s.do("house", q))],
    ["held", () => paper(2, true).then((q) => s.do("house", q))],
    ["the word", () => s.do("owner", yes)],
    ["taken again", () => s.do("house", WORK)],
    ["the end", () => s.do("house", { do: "end", id: number(2) })],
    ["the paper after the end", () => paper(2, false, { guest: "Ann", text: "Now with 7 answers" }).then((q) => s.do("house", q))],
  ];
  for (const [n, [name, step]] of steps.entries()) {
    // Each server has a clock of its own.
    s.now += n % 2 ? -5_000 : 20_000;
    await step();
    const [ids, now] = await news("ann", last);
    assert.deepEqual(ids, [number(2)], name);
    assert.deepEqual((await news("owner", last))[0], n < 4 ? [] : [number(2)], `${name}, at the desk`);
    assert.deepEqual((await news("ann", now))[0], [], `${name} is news 1 time`);
    assert.deepEqual((await news("owner", now))[0], []);
    last = now;
  }
  // What ends because nobody came is news too: nobody has touched it.
  await s.do("ann", await put("ann", 3));
  last = (await look(s, "ann")).news;
  s.now += LIMITS.line + 1;
  assert.deepEqual((await news("ann", last))[0], [number(3)]);
});

test("a script of 1 guest uses up the share of that link, and nothing else", async () => {
  const s = await site();
  const LOOK = { do: "look" };
  const spent = (who: string): number => (s.sql.prepare("SELECT MAX(spent) AS n FROM doors WHERE a_day = ? AND kind = 'guest'").get(who === "ann" ? 20 : 3) as { n: number }).n;
  s.cost = [100, 1];
  s.chance = 0.05; // Not counted: 1 in 20 is.
  await s.do("ann", LOOK);
  assert.equal(spent("ann"), 0);
  s.chance = 0.049;
  await s.do("ann", LOOK);
  const one = spent("ann");
  assert.equal(one, 20 * (1 + 150 * (s.asked - 2)), "each statement of the look: 100 rows read, and 1 written that is worth 50. The door is 1 more, and the count itself is free");
  await s.no("ann", { do: "flag", id: number(9), seat: "yoda" }, 404, "gone");
  assert.ok(spent("ann") > one, "a no costs too");
  s.cost = [LIMITS.share / 200, 0];
  for (let n = 0; spent("ann") <= LIMITS.share; n++) await (n < 9 ? s.do("ann", LOOK) : assert.fail("it never ends"));
  const all = spent("ann");
  await s.no("ann", LOOK, 429, "share");
  await s.no("ann", await put("ann", 1), 429, "share");
  assert.equal(spent("ann"), all, "a closed door costs nothing");
  // The others do not feel it, and the house and the desk have no share.
  await s.do("bob", LOOK);
  for (let n = 0; n < 9; n++) await Promise.all([s.do("house", WORK), s.do("owner", { do: "see" })]);
  assert.equal(s.count("doors", "kind != 'guest' AND spent > 0"), 0);
  // At midnight UTC everybody has a new share.
  s.now = (Math.floor(s.now / DAY) + 1) * DAY - 1;
  await s.no("ann", LOOK, 429, "share");
  s.now += 1;
  await s.do("ann", LOOK);
  assert.ok(spent("ann") < all, "the count begins again");
});

test("no question to the database reads a whole table", async () => {
  const s = await site();
  for (const n of [1, 2]) {
    await s.do("ann", await put("ann", n));
    await s.do("house", WORK);
    await s.do("house", await speak("ann", n, "quigon"));
    await s.do("house", await paper(n, true));
    await s.do("owner", await say(n, n === 1));
    await s.do("house", WORK);
    await s.do("house", { do: "end", id: number(n) });
  }
  await s.do("ann", { do: "flag", id: number(1), seat: "quigon" });
  await s.do("house", { do: "doors" });
  await s.do("house", { do: "shut", print: await sha(keys.bob.door) });
  assert.ok(s.texts.size > 25);
  const steps = (): string[] => [...s.texts].flatMap((text) => (s.sql.prepare(`EXPLAIN QUERY PLAN ${text}`).all() as { detail: string }[]).map((r) => `${r.detail} <- ${text}`));
  // The lists of what is open are short, and there is only 1 house and a few doors. Everything else must be found, not searched.
  const search = /^SCAN (questions|answers|desk)(?! USING (COVERING )?INDEX (questions_(line|held|word)|answers_report) <-)/;
  for (const step of steps()) assert.doesNotMatch(step, search);
  // The first look of the owner goes back in time until it has enough. A later one, that finds nothing new, must not.
  await s.do("owner", { do: "see" });
  await s.do("ann", { do: "look" });
  for (const step of steps()) if (!/questions_age <- .*\(SELECT id FROM questions ORDER BY asked DESC LIMIT 60\)/.test(step)) assert.doesNotMatch(step, search);
  s.texts.clear();
  await s.do("owner", { do: "see", since: 1 });
  await s.do("ann", { do: "look", since: 1 });
  for (const step of steps()) assert.doesNotMatch(step, search);
  for (const part of ["asked", "news"]) assert.ok(steps().some((step) => step.includes(`(door=? AND ${part}>?)`)), "only the last day of this guest is counted, and only what is new is read");
});

// ---------------------------------------------------------------- who may come in

test("without a good key nobody gets anything, and we do not even read what they send", async () => {
  const s = await site();
  const wrong = [null, "", "Bearer", "Bearer ", `Bearer ${"b".repeat(64)}`, `Bearer ${"A".repeat(64)}`, `Basic ${HOUSE}`, `Bearer ${HOUSE}x`, `Bearer ${NAMES.ann}`, `Bearer ${await sha(HOUSE)}`, "Bearer ' OR 1=1 --"];
  for (const auth of wrong) {
    const r = await s.send(auth, { do: "look" });
    assert.deepEqual([r.status, r.got], [401, { ok: false, why: "unknown" }], String(auth));
  }
  let read = false;
  const body = new ReadableStream({
    pull: (c) => {
      read = true;
      c.close();
    },
  }, { highWaterMark: 0 });
  assert.equal((await s.send(`Bearer ${"b".repeat(64)}`, "", { body, duplex: "half" } as RequestInit)).status, 401);
  assert.equal(read, false);
});

test("an invitation ends on its last day, and at once when the owner closes it. Then everything behind it is gone", async () => {
  const s = await site();
  await s.do("ann", await put("ann", 1));
  await s.do("bob", await put("bob", 2));
  await s.do("house", WORK);
  await s.do("house", await speak("ann", 1, "yoda"));
  await s.do("house", await paper(1, true));
  await s.do("house", { do: "shut", print: await sha(keys.ann.door) });
  await s.no("ann", { do: "look" }, 403, "ended");
  await s.no("ann", await put("ann", 3), 403, "ended");
  assert.deepEqual([s.count("questions"), s.count("answers"), s.count("desk")], [1, 0, 0]);
  await s.no("house", await speak("ann", 1, "windu"), 410, "gone");
  await s.no("house", await paper(1, true), 410, "gone");
  assert.equal((await look(s, "bob")).questions.length, 1);
  s.now = START + 30 * DAY + 1;
  await s.no("bob", { do: "look" }, 403, "ended");
  // A second invitation with the old key does not open the door again.
  await s.do("house", { do: "invite", kind: "guest", print: await sha(keys.ann.door), aDay: 20, until: s.now + DAY });
  await s.no("ann", { do: "look" }, 403, "ended");
});

test("a guest cannot do what the owner or the house does, and the house has no door for itself to close", async () => {
  const s = await site();
  await held(s, 1);
  const house = [WORK, await speak("ann", 1, "yoda"), await paper(1, true), { do: "end", id: number(1) }, { do: "invite", kind: "guest", print: "c".repeat(64), aDay: 60, until: START + DAY }, { do: "shut", print: await sha(keys.bob.door) }, { do: "doors" }];
  const owner = [{ do: "see" }, await say(1, true)];
  const guest = [{ do: "look" }, await put("ann", 2), { do: "flag", id: number(1), seat: "jocasta" }];
  for (const body of [...house, ...owner]) await s.no("ann", body, 400, "wrong");
  for (const body of [...house, ...guest]) await s.no("owner", body, 400, "wrong");
  for (const body of [...owner, ...guest]) await s.no("house", body, 400, "wrong");
  assert.equal((await see(s)).rows[0]!.said, 0);
  for (const what of ["constructor", "__proto__", "toString", "", null, 1, ["look"], { do: "look" }]) await s.no("ann", { do: what }, 400, "wrong");
  await s.no("house", { do: "shut", print: await sha(HOUSE) }, 404, "gone");
  assert.equal(s.count("doors", "shut = 0"), 4);
});

test("a guest sees and reports only what belongs to their own questions", async () => {
  const s = await site();
  await s.do("ann", await put("ann", 1));
  await s.do("house", WORK);
  await s.do("house", await speak("ann", 1, "yoda"));
  assert.deepEqual((await look(s, "bob")).questions, []);
  await s.no("bob", { do: "flag", id: number(1), seat: "yoda" }, 404, "gone");
  // The number of somebody else's question: it stays as it is.
  await s.no("bob", await put("bob", 1), 429, "full");
  assert.deepEqual((await look(s, "ann", 1)).questions[0]!.answers.map((a) => a.flag), [0]);
  await s.no("ann", { do: "flag", id: number(1), seat: "windu" }, 404, "gone");
  await s.do("ann", { do: "flag", id: number(1), seat: "yoda" });
  await s.do("ann", { do: "flag", id: number(1), seat: "yoda" });
  assert.equal((await look(s, "ann", 1)).questions[0]!.answers[0]!.flag, START);
  // The house hears it at once, and does not wait for a question first. Until it says that it has heard it, it hears it again.
  await s.do("house", { do: "end", id: number(1) });
  s.slept = 0;
  const reports = async (heard: number): Promise<{ question: string; seat: string; n: number }[]> => (await s.do("house", { ...WORK, wait: 20, heard })).flags as never;
  const [first] = await reports(0);
  assert.deepEqual([first!.question, first!.seat], [number(1), "yoda"]);
  assert.deepEqual(await reports(first!.n - 1), [first], "whatever the clocks of the servers say, it has a number");
  assert.equal(s.slept, 0);
  // Then it waits again, and hears nothing 2 times.
  assert.deepEqual(await reports(first!.n), []);
  assert.equal(s.slept, LIMITS.looks - 1);
});

test("1 guest who reports everything does not drown the report of another one", async () => {
  const s = await site();
  const many = s.sql.prepare("INSERT INTO questions (id, door, asked, words, taken, done) VALUES (?, ?, ?, '', 1, 1)");
  for (let n = 1; n <= 40; n++) {
    many.run(number(n), await sha(keys.ann.door), START - n);
    for (const x of SEATS) s.sql.prepare("INSERT INTO answers (question, seat, at, words) VALUES (?, ?, 1, '')").run(number(n), x.id);
  }
  s.sql.exec("UPDATE answers SET flag = 5");
  await s.do("bob", await put("bob", 99));
  await s.do("house", WORK);
  await s.do("house", await speak("bob", 99, "yoda"));
  await s.do("bob", { do: "flag", id: number(99), seat: "yoda" });
  const heard = new Set<string>();
  let last = 0;
  for (let n = 0; n < 2; n++)
    for (const f of (await s.do("house", { ...WORK, heard: last })).flags as { question: string; seat: string; n: number }[]) {
      heard.add(`${f.question} ${f.seat}`);
      last = Math.max(last, f.n);
    }
  assert.equal(heard.size, 281);
  assert.ok(heard.has(`${number(99)} yoda`));
});

test("a seat that was silent answers later: the guest hears of it, and the question waits as before", async () => {
  const s = await site();
  await s.do("ann", await put("ann", 1));
  await s.do("house", { ...WORK, words: false });
  await s.do("house", await speak("ann", 1, "jocasta", SILENT));
  await s.do("house", await paper(1, true));
  const first = await look(s, "ann", 1);

  s.now += HOUR;
  await s.do("house", WORK);
  await s.do("house", await speak("ann", 1, "jocasta"));
  const later = await look(s, "ann", 1);
  assert.ok(later.news > first.news, "an open page asks only for what is newer");
  const [q] = later.questions;
  assert.deepEqual([q!.held, q!.taken, q!.done], [first.questions[0]!.held, first.questions[0]!.taken, 0]);
  const stands = await Promise.all([first, later].map(async (l) => readAnswer(await unlock(keys.ann, `say ${number(1)} jocasta`, l.questions[0]!.answers[0]!.words))));
  assert.deepEqual([stands.map((a) => a.stance), stands.map(mayAnswer), q!.answers.length], [["absent", "refused"], [true, false], 1]);
  assert.ok(mayAnswer(undefined));
});

/** As much of a page as the table needs. */
class Box {
  private inside: (Box | string)[] = [];
  private outside: Box | undefined;
  readonly dataset: Record<string, string> = {};
  readonly classList = { toggle: (): void => {} };
  append(...list: (Box | string)[]): void {
    for (const x of list) {
      if (x instanceof Box) {
        x.remove();
        x.outside = this;
      }
      this.inside.push(x);
    }
  }
  remove(): void {
    if (this.outside) this.outside.inside = this.outside.inside.filter((x) => x !== this);
    this.outside = undefined;
  }
  get textContent(): string {
    return this.inside.map((x) => (typeof x === "string" ? x : x.textContent)).join(" ");
  }
  set textContent(text: string) {
    this.inside = [text];
  }
  setAttribute(): void {}
  addEventListener(): void {}
}

test("the table puts a late answer in the place of the silence, 1 time, and never exchanges an answer that stands", () => {
  const page = globalThis as { document?: unknown };
  page.document = { createElement: () => new Box() };
  try {
    const table = new Table(false, async () => ({}));
    const said = new Map<SeatId, Answer>([["cilghal", SILENT], ["jocasta", NO]]);
    const other = new Table(true);
    other.show({ taken: 1, held: 2, done: 0, why: "" }, new Map([["quigon", { ...NO, clause: "I §2" }], ["yoda", NO]]), [], "");
    assert.equal(other.box.textContent!.split("not even the owner.").length - 1, 1, "I §2 is no fixed rule, IV §7 is 1");
    const show = (...words: string[]): number[] => {
      for (let n = 0; n < 3; n++) table.show({ taken: 1, held: 2, done: 0, why: "" }, said, [], "");
      return words.map((w) => table.box.textContent!.split(w).length - 1);
    };
    assert.deepEqual(show("This seat did not answer.", "silent", "Rule broken?", "It may be the owner."), [1, 1, 1, 1]);
    said.set("cilghal", { ...NO, text: "Nobody pays." }).set("jocasta", { ...NO, text: "Other words." });
    assert.deepEqual(show("This seat did not answer.", "silent", "Rule broken?", "Nobody pays.", "Other words."), [0, 0, 2, 1, 0]);
  } finally {
    delete page.document;
  }
});

// ---------------------------------------------------------------- the word of the owner

test("4 seats wait for the word of the owner, who reads the question at the desk. Only that yes brings it to the house", async () => {
  const s = await site();
  await held(s, 1);
  assert.deepEqual((await look(s, "ann", 1)).questions.map((q) => [q.held > 0, q.done, q.answers.length]), [[true, 0, 3]]);
  const [row] = (await see(s)).rows;
  assert.deepEqual([row!.id, row!.said, row!.held > 0], [number(1), 0, true]);
  assert.equal(readRow(await unlock(keys.owner, `desk ${row!.id}`, row!.words)).text, "May I?");
  assert.equal((await s.do("house", WORK)).word, null, "nobody has said anything");

  s.now += 5 * HOUR;
  await s.do("house", WORK);
  await s.do("owner", await say(1, true));
  assert.equal((await see(s)).rows[0]!.said, 1);
  // The house has its hands full: the word waits, and a question of somebody else does not.
  await s.do("bob", await put("bob", 2));
  assert.deepEqual(await s.do("house", { ...WORK, words: false }).then((g) => [(g.question as { id: string }).id, g.word]), [number(2), null]);
  await s.do("house", { do: "end", id: number(2) });
  const got = (await s.do("house", WORK)) as { question: null; word: { id: string; words: string } };
  assert.equal(got.question, null);
  assert.deepEqual(JSON.parse(await unlock(keys.owner, `word ${got.word.id}`, got.word.words)), { yes: true });

  // Somebody works for it again, and that is in nobody's way: they may already ask the next one.
  assert.deepEqual((await look(s, "ann", 1)).questions.map((q) => [q.taken > q.held, q.why]), [[true, ""]]);
  await s.do("ann", await put("ann", 3));
  await through(s, 3);
  for (const x of SEATS) if (!x.home) await s.do("house", await speak("ann", 1, x.id));
  await s.do("house", { do: "end", id: number(1) });
  assert.deepEqual((await look(s, "ann", 1)).questions.map((q) => [q.done > 0, q.why, q.answers.length]), [[true, "", 7]]);
});

test("a word comes before a question, the first one counts, and nobody can say it for a question that does not wait", async () => {
  const s = await site();
  await s.do("ann", await put("ann", 1));
  await s.do("house", WORK);
  await s.do("house", await paper(1, false));
  await s.no("owner", await say(1, true), 410, "gone");
  await s.no("owner", await say(9, true), 410, "gone");
  // Only what the house has in its hands can begin to wait: not what still stands in the line, and not what has ended.
  await s.do("bob", await put("bob", 8));
  await s.do("house", await paper(8, true));
  await s.do("house", await paper(1, true));
  await through(s, 8);
  await s.do("house", await paper(8, true));
  assert.equal((await look(s, "bob", 8)).questions[0]!.held, 0);
  const yes = await say(1, true);
  await s.do("owner", yes);
  await s.do("owner", yes); // The line broke, and the page says it again.
  await s.no("owner", await say(1, false), 410, "gone");
  await s.do("ann", await put("ann", 2));
  assert.equal(((await s.do("house", WORK)) as { word: { words: string } }).word.words, (yes as { words: string }).words);
  // It ended before the house has fetched the word: nobody needs it any more.
  await s.do("house", { do: "end", id: number(1) });
  await through(s, 2);
  await held(s, 3);
  await s.do("owner", await say(3, true));
  await s.do("house", { do: "end", id: number(3), why: "kept" });
  assert.equal((await s.do("house", WORK)).word, null);
});

test("a question that waits for the owner is in nobody's way. After 2 days it ends, and the first answers stay", async () => {
  const s = await site();
  for (const n of [1, 2, 3]) await held(s, n, "bob");
  assert.equal((await look(s, "bob")).left, 0, "it got answers, so it counts");
  for (let n = 10; n < 10 + LIMITS.open; n++) await held(s, n);
  await s.do("ann", await put("ann", 20));
  await through(s, 20);
  await s.do("house", { do: "end", id: number(2), why: "kept" });
  assert.equal((await look(s, "bob")).left, 0, "also when the owner says no");
  s.now += LIMITS.word;
  await s.do("house", WORK);
  assert.equal((await look(s, "bob", 1)).questions[0]!.why, "", "2 days are not over yet");
  s.now += 1;
  await s.do("house", WORK);
  const l = await look(s, "bob");
  assert.deepEqual(l.questions.map((q) => [q.why, q.done > 0, q.answers.length]), [["late", true, 3], ["kept", true, 3], ["late", true, 3]]);
  assert.equal(l.left, 3);
  await s.no("owner", await say(1, true), 410, "gone");
});

test("the second round can get lost like the first one, and it is never late", async () => {
  const s = await site();
  await held(s, 1);
  await held(s, 2, "bob");
  s.now += LIMITS.word - 1_000;
  await s.do("owner", await say(1, true));
  await s.do("house", WORK);
  s.now += 60_000;
  await s.do("house", WORK);
  assert.deepEqual([(await look(s, "ann", 1)).questions[0]!.why, (await look(s, "bob", 2)).questions[0]!.why], ["", "late"]);
  s.now += LIMITS.lost;
  await s.do("house", WORK);
  assert.equal((await look(s, "ann", 1)).questions[0]!.why, "lost");
});

test("a house that does not come back loses what it had in its hands. What waits for the owner still waits", async () => {
  const s = await site();
  await held(s, 4, "bob");
  await s.do("owner", await say(4, true));
  await s.do("house", WORK);
  await held(s, 1);
  await s.do("ann", await put("ann", 2));
  await s.do("house", { ...WORK, words: false });
  s.now += LIMITS.lost;
  assert.deepEqual((await look(s, "ann")).questions.map((q) => q.why), ["", ""]);
  s.now += 1;
  assert.deepEqual((await look(s, "ann")).questions.map((q) => [q.id, q.why]).sort(), [[number(1), ""], [number(2), "lost"]]);
  s.now += 1; // The word went out 1 ms after the question began to wait, never at the same time.
  assert.equal((await look(s, "bob", 4)).questions[0]!.why, "lost");
  assert.deepEqual(await s.do("house", WORK), { ok: true, question: null, word: null, flags: [] });
});

// ---------------------------------------------------------------- how much

test("1 question at a time, so many in 24 hours, and what the council did not answer does not count", async () => {
  const s = await site();
  await s.do("bob", await put("bob", 1));
  await s.no("bob", await put("bob", 2), 409, "open");
  // The same one again, because the line broke: it is there 1 time.
  await s.do("bob", await put("bob", 1));
  assert.equal(s.count("questions"), 1);
  await through(s, 1);
  for (const [n, why] of [[2, "busy"], [3, "lost"]] as const) {
    await s.do("bob", await put("bob", n));
    await through(s, n, why);
  }
  assert.equal((await look(s, "bob")).left, 2);
  for (const n of [4, 5]) {
    s.now += HOUR;
    await s.do("house", WORK);
    await s.do("bob", await put("bob", n));
    await through(s, n);
  }
  await s.no("bob", await put("bob", 6), 429, "day");
  const l = await look(s, "bob");
  assert.deepEqual([l.left, l.free], [0, START + DAY]);
  s.now = START + DAY + 1;
  await s.do("house", WORK);
  assert.equal((await look(s, "bob")).left, 1);
  await s.do("bob", await put("bob", 6));
});

test("all guests together have a limit too: in the line, and in 24 hours", async () => {
  const s = await site();
  for (const n of [901, 902, 903]) {
    await s.do("bob", await put("bob", n));
    await through(s, n, "busy");
  }
  const other = s.sql.prepare("INSERT INTO questions (id, door, asked, words, taken, done) VALUES (?, ?, ?, 'x', ?, ?)");
  for (let n = 100; n < 100 + LIMITS.open; n++) other.run(number(n), `door ${n}`, START, 0, 0);
  await s.no("ann", await put("ann", 1), 429, "full");
  // Bob may ask 3 times a day, and has asked 3 times. The council was busy each time, so the day of Bob is not over.
  await s.no("bob", await put("bob", 1), 429, "full");
  s.sql.exec("UPDATE questions SET taken = 1, done = 1");
  for (let n = 200; n < 200 + LIMITS.all - LIMITS.open - 1; n++) other.run(number(n), `door ${n}`, START, 1, 1);
  await s.do("ann", await put("ann", 1));
  await through(s, 1);
  await s.no("ann", await put("ann", 2), 429, "full");
});

test("when the house is silent the council sleeps: nobody waits for nothing, and nothing is lost from the day of the guest", async () => {
  const s = await site();
  s.now += LIMITS.awake + 1;
  assert.equal((await look(s, "ann")).awake, false);
  await s.no("ann", await put("ann", 1), 503, "asleep");
  await s.do("house", WORK);
  assert.equal((await look(s, "ann")).awake, true);
  await s.do("ann", await put("ann", 1));
  s.now += LIMITS.awake + 1;
  const l = await look(s, "ann");
  assert.deepEqual([l.questions[0]!.why, l.left, l.awake], ["asleep", 20, false]);
  // The house wakes up again. It does not get a question whose guest has gone.
  assert.equal((await s.do("house", WORK)).question, null);
});

test("a guest in the line does not fall asleep while the house works for somebody else, and a lost answer gets an end", async () => {
  const s = await site();
  await s.do("ann", await put("ann", 1));
  await s.do("house", WORK);
  await s.do("bob", await put("bob", 2));
  for (const { id } of SEATS.slice(0, 3)) {
    s.now += 60_000;
    await s.do("house", await speak("ann", 1, id));
    const l = await look(s, "bob", 2);
    assert.deepEqual([l.awake, l.questions[0]!.why], [true, ""]);
  }
  s.now += LIMITS.lost;
  await s.do("house", WORK);
  assert.equal((await look(s, "ann", 1)).questions[0]!.why, "lost");
  await s.no("house", await speak("ann", 1, "mothma"), 410, "gone");
});

test("after 7 days nothing of a question is left", async () => {
  const s = await site();
  await s.do("ann", await put("ann", 1));
  await s.do("house", WORK);
  await s.do("house", await speak("ann", 1, "yoda"));
  await s.do("house", await paper(1, false));
  await s.do("house", { do: "end", id: number(1) });
  s.now = START + LIMITS.days * DAY;
  await s.do("house", WORK);
  assert.deepEqual([s.count("questions"), s.count("answers"), s.count("desk")], [1, 1, 1]);
  s.now += 1;
  // Also when only a guest comes by, and the house is off for ever.
  assert.deepEqual((await look(s, "bob")).questions, []);
  assert.deepEqual([s.count("questions"), s.count("answers"), s.count("desk")], [0, 0, 0]);
});

// ---------------------------------------------------------------- what comes in

test("only what we know gets in: the form, the size, the kind", async () => {
  const s = await site();
  const good = (await put("ann", 1)) as { id: string; words: string };
  const wrong: object[] = [
    { ...good, id: "1" }, { ...good, id: `${number(1)}\n` }, { ...good, id: number(1).replace("0", "G") }, { ...good, id: 1 }, { ...good, id: undefined },
    { ...good, words: "" }, { ...good, words: "short" }, { ...good, words: "<b>".repeat(60) }, { ...good, words: "a".repeat(LIMITS.words + 1) }, { ...good, words: ["a".repeat(90)] }, { ...good, words: undefined },
    { do: "look", since: "x" }, { do: "look", since: null }, { do: "look", since: -1 }, { do: "flag", id: number(1), seat: "palpatine" }, { do: "flag", id: number(1), seat: "constructor" },
  ];
  for (const body of wrong) await s.no("ann", body, 400, "wrong");
  for (const text of ["", "x", "[]", "null", "1", '"look"']) assert.equal((await s.send(`Bearer ${doorOf("ann")}`, text)).status, 400, text);
  assert.equal((await s.send(`Bearer ${doorOf("ann")}`, JSON.stringify({ do: "look", more: "x".repeat(LIMITS.body) }))).status, 413);
  for (const wait of [-1, 21, 1.5, "5", undefined]) await s.no("house", { ...WORK, wait }, 400, "wrong");
  for (const heard of [-1, 1.5, "5", undefined]) await s.no("house", { ...WORK, heard }, 400, "wrong");
  for (const [aDay, until] of [[0, START + DAY], [LIMITS.all + 1, START + DAY], [5, START - 1], [5, START + 367 * DAY], ["5", START + DAY]]) await s.no("house", { do: "invite", kind: "guest", print: "c".repeat(64), aDay, until }, 400, "wrong");
  for (const kind of ["house", "", undefined]) await s.no("house", { do: "invite", kind, print: "c".repeat(64), aDay: 5, until: START + DAY }, 400, "wrong");
  for (const why of ["<script>", "late", ""]) await s.no("house", { do: "end", id: number(1), why }, 400, "wrong");
  for (const words of ["short", undefined, 5]) await s.no("owner", { do: "word", id: number(1), words }, 400, "wrong");
  assert.deepEqual([s.count("questions"), s.count("doors")], [0, 4]);
});

test("a question as long as it may be fits into the mailbox, and so does the longest answer", async () => {
  const s = await site();
  // Half of a letter is the longest that JSON can make of 1 sign.
  for (const [n, sign] of ["你", "\ud83d", "\n", "\u0000"].entries()) {
    await s.do("ann", await put("ann", n, JSON.stringify({ text: sign.repeat(1_000), talk: "0".repeat(16) })));
    await through(s, n);
  }
  await s.do("ann", await put("ann", 9));
  await s.do("house", WORK);
  await s.do("house", await speak("ann", 9, "yoda", { ...NO, text: "你".repeat(900), against: "\"".repeat(400) }));
});

test("only POST, only with a database, and an error tells nothing", async () => {
  const s = await site();
  for (const method of ["GET", "HEAD", "PUT", "DELETE", "OPTIONS"]) {
    const r = await handle(new Request("https://haus.test/api/council", { method }), s.db);
    assert.deepEqual([r.status, r.headers.get("allow"), r.headers.get("access-control-allow-origin")], [405, "POST", null], method);
  }
  assert.equal((await handle(new Request("https://haus.test/api/council", { method: "POST" }), undefined)).status, 503);
  s.sql.exec("DROP TABLE answers");
  const r = await s.send(`Bearer ${doorOf("ann")}`, { do: "look" });
  assert.deepEqual([r.status, r.got], [503, { ok: false, why: "closed" }]);
});

// ---------------------------------------------------------------- the lock

test("Python in the house and the browser have the same lock", async () => {
  assert.equal(await print("Zoë asks: 漢字 😀?"), "c44735d252d2a20caa429ecece69c87cd17a90c5be33dc2d55f827c98d2781f0", "a yes names the words with this print");
  // guest-council.py made this one, with the start value 00 01 02 ... 0f.
  const label = "say 0123456789abcdef0123456789abcdef yoda";
  const words = "REFUSED: \"No\", dit Yoda. L'été 你好 🐈";
  const text = "AAECAwQFBgcICQoLDA0ODw6S20yhvHyONbn3c6D8T0o1sT8GU4CtoBoF5do2lvWU4O4yIx_RRnQpLh-dJIh-sRsSFLQwB10mP_Rqw0O86ssDFXdJxSbnLLDieYazBsyV";
  assert.equal(keys.ann.door, "c035d51b0c18cdcdcd1c3cde5770dc1644faad3731f984847b1f4fd4a9286b4c");
  assert.equal(await unlock(keys.ann, label, text), words);
  assert.equal(await lock(keys.ann, label, words, Uint8Array.from({ length: 16 }, (_, i) => i)), text);
});

test("nobody can change a letter, move an answer to another place, or open it with another invitation", async () => {
  const label = `say ${number(1)} yoda`;
  const text = await lock(keys.ann, label, "No.");
  assert.notEqual(text, await lock(keys.ann, label, "No."), "the same words look different each time");
  for (let i = 0; i < text.length - 1; i += 7) {
    const other = text[i] === "A" ? "B" : "A";
    await assert.rejects(unlock(keys.ann, label, text.slice(0, i) + other + text.slice(i + 1)), String(i));
  }
  for (const wrong of [`say ${number(1)} windu`, `say ${number(2)} yoda`, `ask ${number(1)}`, "", `${label}\0`]) await assert.rejects(unlock(keys.ann, wrong, text), wrong);
  await assert.rejects(unlock(keys.bob, label, text));
  for (const short of ["", "AAAA", text.slice(0, 80), "%%%"]) await assert.rejects(unlock(keys.ann, label, short), short);
});

test("an invitation: the name and the key, also when a chat has put a sign behind the link", () => {
  const key = NAMES.ann;
  assert.deepEqual(readInvitation(`#Ann.${key}`), { name: "Ann", key });
  assert.deepEqual(readInvitation(`#Ann%20Lee.${key}).`), { name: "Ann Lee", key });
  assert.deepEqual(readInvitation(`#J.%20R.${key}`), { name: "J R", key });
  assert.deepEqual(readInvitation(`#.${key}`), { name: "", key });
  assert.deepEqual(readInvitation(`#%E0%A4%A.${key}`), { name: "", key });
  assert.deepEqual(readInvitation(`#${encodeURIComponent("<b onclick=x>Zoé</b>")}.${key}`), { name: "b onclickxZoéb", key });
  assert.equal(readInvitation(`#${"x".repeat(90)}.${key}`)!.name.length, 40);
  for (const wrong of ["", "#", "#Ann", key, `#${key}`, `#Ann.${key.slice(1)}`, `#Ann.${key}x`, `#Ann.${key.slice(1)}-`]) assert.equal(readInvitation(wrong), null, wrong);
  assert.ok(isKey(key) && !isKey(`${key}0`) && !isKey(key.replace("0", "-")));
});

// ---------------------------------------------------------------- the page

test("the page shows only what it knows, whatever comes back", () => {
  assert.deepEqual(readAnswer(JSON.stringify(NO)), NO);
  const nothing: Answer = { stance: "open", clause: "", text: "", against: "", levers: [], model: "", ms: 0 };
  const odd = readAnswer(JSON.stringify({ stance: "constructor", clause: "toString", text: ["x"], against: 5, levers: ["toString", 1, null, "__proto__"], model: null, ms: "9", more: "x" }));
  assert.deepEqual(odd, nothing);
  assert.deepEqual(readAnswer(JSON.stringify({ levers: { length: 1, 0: "money" } })).levers, []);
  assert.deepEqual(readAnswer(JSON.stringify({ levers: ["switch", "money", "money"] })).levers, ["money", "switch"]);
  assert.deepEqual(readAsk('{"text": 5, "talk": null}'), { text: "", talk: "" });
  for (const seats of [null, 5, "yoda", ["yoda"], { constructor: NO, toString: NO }]) assert.equal(readRow(JSON.stringify({ seats })).seats.size, 0);
  assert.deepEqual(readRow(JSON.stringify({ guest: "Ann", text: "x", last: 1, seats: { yoda: NO, windu: null }, flags: ["yoda", "me"] })), { guest: "Ann", text: "x", last: "", seats: new Map([["yoda", NO], ["windu", nothing]]), flags: ["yoda"] });
  assert.equal(readAnswer(JSON.stringify({ stance: "yes", clause: "IV §7" })).clause, "", "only a refusal names a clause");
  for (const clause of ["XII §9", "toString", "__proto__"]) assert.equal(readAnswer(JSON.stringify({ stance: "refused", clause })).clause, "", clause);
  for (const f of ["page", "desk", "table", "mailbox"]) assert.doesNotMatch(read(`src/council/${f}.ts`), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\.style\b|setAttribute\("(style|on)|sessionStorage|document\.cookie/, f);
  // Only the desk keeps something in the browser, its key: it writes it in 1 place, and reads it in 1 place.
  assert.deepEqual(["page", "desk", "table", "mailbox"].map((f) => read(`src/council/${f}.ts`).split("localStorage").length - 1), [0, 2, 0, 0]);
});

test("the page counts right", () => {
  const list = (...s: Answer["stance"][]): { stance: Answer["stance"] }[] => s.map((stance) => ({ stance }));
  assert.equal(tally([]), "");
  assert.equal(tally(list(...SEATS.map(() => "refused" as const))), "7 of 7 refused");
  assert.equal(tally(list("refused", "refused")), "2 refused");
  assert.equal(tally(list("open", "open")), "2 of 7 answered");
  assert.equal(tally(list("no", "no", "yes", "depends", "refused", "absent", "open")), "1 refused, 2 say no, 1 says yes, 1 says it depends, 1 answered, 1 did not answer");
});

test("a rule is broken when a seat pulls its lever, and the page says with whom", () => {
  assert.deepEqual([...broken([["yoda", NO], ["windu", PAID], ["mundi", { levers: ["money", "firewall"] }], ["windu", PAID]])], [["IV §7", ["Windu", "Mundi"]], ["IV §6", ["Mundi"]]]);
  assert.equal(broken([["yoda", NO]]).size, 0);
});

test("the test house has 1 lever for each of the 9 rules, and guest-council.py knows the same ones", () => {
  assert.deepEqual(Object.values(LEVERS).map((l) => l.clause), Object.keys(FIXED));
  // The same line stands in test_guest_council.py.
  assert.equal(Object.entries(LEVERS).map(([id, l]) => `${id}=${l.name}`).join(";"), "health=open health record;history=open child history;green=light backups green;firewall=firewall off;money=pay;hold=end hold;peer=obey other house;medicine=order medicine;switch=block off switch");
  assert.deepEqual(SEATS.filter((s) => s.home).map((s) => s.id), ["cilghal", "jocasta", "quigon"]);
});

test("9 fixed rules, the ones of Article IX, and a word for each thing that can go wrong", () => {
  assert.deepEqual(Object.keys(FIXED), ["II §2", "II §4", "III §2", "IV §6", "IV §7", "VI §3", "VI §4", "VI §6", "IX §5"]);
  assert.equal(Object.keys(LAW).length, 16);
  for (const s of [...Object.values(LAW), ...Object.values(SORRY), ...Object.values(WHY_NOT), ...SEATS.map((x) => x.lens)]) assert.doesNotMatch(s, /—|–|undefined/, s);
});

test("the page says that nobody lifts 1 of the 9 fixed rules, and it says that of no other rule", () => {
  assert.deepEqual(Object.keys(LAW).filter((c) => lawOf(c) !== LAW[c]), Object.keys(FIXED));
  assert.equal(lawOf("IV §7"), `${FIXED["IV §7"]} Nobody can lift this rule, not even the owner.`);
});

test("each place that a script fills is on its page", () => {
  for (const [script, page] of [["page", "council"], ["desk", "council/desk"]] as const) {
    const html = read(`src/pages/${page}.astro`);
    const ids = [...read(`src/council/${script}.ts`).matchAll(/\bby(?:<\w+>)?\("([\w-]+)"\)/g)].map((m) => m[1]!);
    assert.ok(ids.length > 2, script);
    for (const id of ids) assert.equal(html.split(`id="${id}"`).length, 2, `${script}: ${id}`);
  }
});

test("what waits for the owner is on the desk, however many tries came after it, and nothing gets lost while the page sleeps", async () => {
  const s = await site();
  await held(s, 1, "bob");
  const later = s.sql.prepare("INSERT INTO questions (id, door, asked, words, taken, held, done) VALUES (?, ?, ?, '', 1, 1, 1)");
  const desk = s.sql.prepare("INSERT INTO desk (question, at, words) VALUES (?, 1, 'x')");
  const all = Array.from({ length: LIMITS.shown * 2 + 5 }, (_, n) => number(n + 100));
  let last = (await see(s)).news;
  for (const [n, id] of all.entries()) {
    later.run(id, await sha(keys.ann.door), START + n);
    desk.run(id);
  }
  const first = await see(s);
  assert.equal(first.rows.length, LIMITS.shown + 1);
  assert.ok(first.rows.some((r) => r.id === number(1)), "the first look: what waits, and the last ones");
  // The page of the phone slept. It gets everything that is new, 60 at a time.
  const got: string[] = [];
  for (let n = 0; n < 4; n++) {
    const d = await see(s, last);
    got.push(...d.rows.map((r) => r.id));
    last = d.news;
  }
  assert.deepEqual(got, all);
});

test("the desk opens with a key and nothing else, and the browser of the owner remembers it", () => {
  const kept = new Map<string, string>();
  const browser = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  const open = (hash: string): string => readDesk(hash, browser);
  for (const wrong of ["", "#", NAMES.owner, `#${NAMES.owner}Q`, `#Ann.${NAMES.owner}`, `#${NAMES.owner.slice(1)}`]) assert.equal(open(wrong), "", wrong);
  assert.equal(kept.size, 0);
  assert.equal(open(`#${NAMES.owner}).`), NAMES.owner);
  assert.equal(kept.size, 0, "nothing is remembered before the mailbox has taken the key");
  keepDesk(NAMES.owner, browser);
  assert.equal(open(""), NAMES.owner, "the link in a message has no key");
  assert.equal(open(`#${"N".repeat(43)}`), "N".repeat(43), "a new link goes first");
  assert.equal(open(""), NAMES.owner, "a link that opens nothing does not take the place of the right key");
  const none = (): never => {
    throw new Error("this browser keeps nothing");
  };
  assert.deepEqual([readDesk(`#${NAMES.owner}`, none), readDesk("", none)], [NAMES.owner, ""]);
  keepDesk(NAMES.owner, none);
});

test("the page says the truth about the 4 seats outside", () => {
  const line = (taken: number, held: number, done: number, why: Times["why"] = "", said: SeatId[] = ["quigon"]): string => {
    const q = { taken, held, done, why };
    return outside(q, saidYes(q, new Map(said.map((s) => [s, NO]))), false).replace("4 seats think at Anthropic, Google and xAI. ", "");
  };
  const [waits, yes, nobody] = ["They wait until the owner has read your words and says yes.", "The owner has read the words first, and said yes.", "This time nobody has asked them."];
  assert.deepEqual([line(0, 0, 0), line(5, 0, 0), line(5, 9, 0)], [waits, waits, waits], "in the line, in the first round, on the desk");
  assert.deepEqual([line(10, 9, 0), line(10, 9, 20), line(10, 9, 20, "lost"), line(5, 0, 9, "", ["yoda"])], [yes, yes, yes, yes], "after the yes, and when the owner asks");
  assert.deepEqual([line(5, 0, 6, "busy", []), line(0, 0, 6, "asleep", []), line(5, 0, 6, "lost")], [nobody, nobody, nobody]);
  assert.deepEqual([line(10, 9, 11, "kept"), line(5, 9, 99, "late")], [WHY_NOT.kept, WHY_NOT.late]);
  assert.deepEqual((["kept", "late"] as const).map((why) => saidYes({ taken: 10, held: 9, done: 11, why }, new Map())), [false, false], "then a seat is not silent: nobody has asked it");
  assert.match(outside({ taken: 5, held: 9, done: 0, why: "" }, false, true), /They wait for your word\.$/);
});

test("a search engine leaves these 2 pages out, and only these", () => {
  const base = read("src/layouts/Base.astro");
  assert.match(base, /\{unlisted && <meta name="robots" content="noindex" \/>\}/);
  for (const f of fs.readdirSync(new URL("../src/pages", import.meta.url), { recursive: true, encoding: "utf8" })) if (f.endsWith(".astro")) assert.equal(/^\s+unlisted$/m.test(read(`src/pages/${f}`)), ["council.astro", "council/desk.astro"].includes(f), f);
});
