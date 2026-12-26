// The mailbox of the council: POST /api/council on Cloudflare Pages. A guest with an invitation puts a question in. The
// house fetches it, asks its seats, and brings the answers back. The house calls, always: no port of it is open, and
// nothing here knows where it is.
//
// Some seats answer at once. The others wait until the owner has read the question at the desk (/council/desk/) and
// says yes. Until then the question is held: the guest reads the first answers, and may already ask the next one.
//
// The mailbox cannot read. The browser and the house lock the words with a key from the invitation (src/council/lock.ts).
// Here arrive locked words, and of each key that opens this door we know only a fingerprint.
import { isSeat } from "../../src/council/law.ts";
import type { Database, Statement } from "./board.ts";

const SECOND = 1_000;
const DAY = 86_400_000;
export const LIMITS = {
  /** The body of a request, and locked words in it, in letters. A question of 1,000 letters needs at most 8,200, an answer 6,000. */
  body: 12_000,
  words: 10_000,
  /**
   * Seconds that the house may wait for a question in 1 call, the most looks that 1 call takes, and the time between 2 of
   * them. Then the house calls again. On the free plan 1 call has 10 ms of processor time, and each look costs more than half a
   * millisecond. A call with 20 looks needed 15 ms, and Cloudflare cut some of them: the council was gone for minutes.
   */
  wait: 20,
  looks: 6,
  pace: 2 * SECOND,
  /** The house has not called for so long: it sleeps. It needs up to 90 seconds for 1 seat. */
  awake: 120 * SECOND,
  /** Nobody waits longer than that in the line, and no answer takes longer. */
  line: 600 * SECOND,
  lost: 240 * SECOND,
  /** So long a question waits for the word of the owner. */
  word: 2 * DAY,
  /** All guests together: in 24 hours, and in the line. */
  all: 120,
  open: 5,
  /** Questions that a page gets, and days that everything stays. */
  shown: 60,
  days: 7,
  /**
   * All databases of the site share what 1 day may cost on the free plan: 5,000,000 rows read, and 100,000 written. A guest
   * with a small script could use that up, and the game would have no board until midnight UTC. So each link has a share of
   * its own, in rows read. We count 1 call in 20, and that one 20 times: so the count costs next to nothing.
   */
  share: 1_000_000,
  sample: 20,
} as const;

/** Why the answer is no. The page has words for each one (src/council/words.ts). */
export type Why = "wrong" | "unknown" | "ended" | "share" | "asleep" | "open" | "day" | "full" | "gone" | "closed";
class No extends Error {
  readonly status: number;
  readonly why: Why;
  constructor(status: number, why: Why) {
    super(why);
    this.status = status;
    this.why = why;
  }
}

/** What a page gets. All times are milliseconds since 1970, and 0 = not yet. */
export interface Times {
  id: string;
  asked: number;
  taken: number;
  held: number;
  done: number;
  why: "" | "asleep" | "lost" | "busy" | "kept" | "late";
  words: string;
}
export interface Asked extends Times {
  last: string;
  answers: { seat: string; words: string; flag: number }[];
}
export interface Look {
  now: number;
  /** The number of the last change. With it a page asks for what is newer. */
  news: number;
  awake: boolean;
  /** Questions that are left, and when the next one is free. */
  left: number;
  free: number;
  until: number;
  questions: Asked[];
}
/** What the owner gets at the desk. said = the word is given already. */
export interface Desk {
  now: number;
  news: number;
  awake: boolean;
  rows: (Times & { said: number; news: number })[];
}

interface House {
  seen: number;
  news: number;
}
interface Door {
  print: string;
  kind: "guest" | "house" | "desk";
  a_day: number;
  until: number;
  shut: number;
  day: number;
  spent: number;
}
type Body = Record<string, unknown>;
interface Tools {
  db: Database;
  door: Door;
  now: () => number;
  sleep: (ms: number) => Promise<unknown>;
}

// ---------------------------------------------------------------- what comes in

const form = (v: unknown, pattern: RegExp): string => {
  if (typeof v !== "string" || !pattern.test(v)) throw new No(400, "wrong");
  return v;
};
const id = (v: unknown): string => form(v, /^[0-9a-f]{32}$/);
const print = (v: unknown): string => form(v, /^[0-9a-f]{64}$/);
const seat = (v: unknown): string => {
  if (!isSeat(v)) throw new No(400, "wrong");
  return v;
};
/** Locked words. We cannot look into them, so only their signs and their size count. */
const locked = (v: unknown): string => {
  if (typeof v !== "string" || v.length > LIMITS.words) throw new No(400, "wrong");
  return form(v, /^[A-Za-z0-9_-]{80,}$/);
};
const whole = (v: unknown, least: number, most: number): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < least || v > most) throw new No(400, "wrong");
  return v;
};
/** A page has seen everything up to this number. Without one it gets everything. */
const since = (v: unknown): number => (v === undefined ? 0 : whole(v, 0, Number.MAX_SAFE_INTEGER));

/** Reads at most so many bytes. */
async function body(request: Request): Promise<Body> {
  if (Number(request.headers.get("content-length") ?? 0) > LIMITS.body) throw new No(413, "wrong");
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let s = "";
  for (let n = 0; reader; ) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > LIMITS.body) {
      await reader.cancel();
      throw new No(413, "wrong");
    }
    s += decoder.decode(value, { stream: true });
  }
  try {
    const b = JSON.parse(s + decoder.decode()) as unknown;
    if (typeof b === "object" && b !== null && !Array.isArray(b)) return b as Body;
  } catch {
    // Not JSON: the same answer.
  }
  throw new No(400, "wrong");
}

/** The key is in the header, not in the address: an address stands in the lists of servers. */
async function enter(request: Request, db: Database, now: number): Promise<Door> {
  const key = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key) throw new No(401, "unknown");
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const mine = Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join("");
  const door = (await db.prepare("SELECT print, kind, a_day, until, shut, day, spent FROM doors WHERE print = ?").bind(mine).all<Door>()).results[0];
  if (!door) throw new No(401, "unknown");
  if (door.shut || door.until < now) throw new No(403, "ended");
  if (door.kind === "guest" && door.day === dayOf(now) && door.spent > LIMITS.share) throw new No(429, "share");
  return door;
}
/** The day of the free plan begins at midnight UTC. */
const dayOf = (now: number): number => Math.floor(now / DAY);

/** The same database, and what its answers have cost. 1 row written is worth 50 rows read. */
function counted(db: Database): { db: Database; cost: () => number } {
  let cost = 1; // The door.
  const batch = async <T>(list: Statement[]): Promise<{ results: T[] }[]> => {
    const got: { results: T[]; meta?: { rows_read?: number; rows_written?: number } }[] = await db.batch<T>(list);
    for (const { meta } of got) cost += (meta?.rows_read ?? 0) + 50 * (meta?.rows_written ?? 0);
    return got;
  };
  return { db: { prepare: (sql) => db.prepare(sql), batch }, cost: () => cost };
}

// ---------------------------------------------------------------- everybody

/** It got an answer, at least from the seats in the house. The others do not count for the day of a guest. */
const COUNTS = "why IN ('', 'kept', 'late')";
/** It stands in the line, or gets its first answers. 1 at a time for each guest. */
const OPEN = "done = 0 AND held = 0";
/** It waits for the word of the owner. */
const WAITS = "done = 0 AND held > 0";
/** The owner has said yes or no, and the house has not finished with it. */
const SAID = "done = 0 AND word <> ''";

/** Questions that nobody will answer any more get an end, and everything that is 7 days old goes. */
const tidy = (db: Database, now: number): Statement[] => [
  db.prepare(`UPDATE questions SET done = ?1, why = 'asleep' WHERE ${OPEN} AND taken = 0 AND (asked < ?2 OR NOT EXISTS (SELECT 1 FROM house WHERE id = 1 AND seen > ?3))`).bind(now, now - LIMITS.line, now - LIMITS.awake),
  ...[OPEN, SAID].map((some) => db.prepare(`UPDATE questions SET done = ?1, why = 'lost' WHERE ${some} AND taken > held AND taken < ?2`).bind(now, now - LIMITS.lost)),
  db.prepare("UPDATE questions SET done = ?1, why = 'late' WHERE done = 0 AND held > 0 AND held >= taken AND held < ?2").bind(now, now - LIMITS.word),
  ...["answers", "desk"].map((table) => db.prepare(`DELETE FROM ${table} WHERE question IN (SELECT id FROM questions WHERE asked < ?)`).bind(now - LIMITS.days * DAY)),
  db.prepare("DELETE FROM questions WHERE asked < ?").bind(now - LIMITS.days * DAY),
];
const here = (db: Database, now: number): Statement => db.prepare("UPDATE house SET seen = ?").bind(now);
const seen = (db: Database): Statement => db.prepare("SELECT seen, news FROM house");

// ---------------------------------------------------------------- what a guest can do

/** All that this guest has asked, or only what is new since the last look. */
async function look({ db, door, now }: Tools, b: Body): Promise<Look> {
  const t = now();
  const from = since(b.since);
  // The first look takes the last ones by their time, the others by their number: + tells the database to leave that index alone.
  const mine = `SELECT id FROM questions WHERE door = ?1 AND ${from ? "" : "+"}news > ?2 ORDER BY asked DESC LIMIT ${LIMITS.shown}`;
  const got = await db.batch<never>([
    ...tidy(db, t),
    seen(db),
    db.prepare(`SELECT COUNT(*) AS n, MIN(asked) AS first FROM questions WHERE door = ?1 AND asked > ?2 AND ${COUNTS}`).bind(door.print, t - DAY),
    db.prepare(`SELECT id, asked, taken, held, done, why, words, last FROM questions WHERE id IN (${mine}) ORDER BY asked DESC`).bind(door.print, from),
    db.prepare(`SELECT question, seat, words, flag FROM answers WHERE question IN (${mine}) ORDER BY at`).bind(door.print, from),
  ]);
  const [house, used, questions, answers] = got.slice(-4).map((r) => r.results) as unknown as [House[], { n: number; first: number | null }[], Omit<Asked, "answers">[], { question: string; seat: string; words: string; flag: number }[]];
  const { n, first } = used[0]!;
  return {
    now: t,
    news: house[0]!.news,
    awake: house[0]!.seen > t - LIMITS.awake,
    left: Math.max(0, door.a_day - n),
    free: n >= door.a_day && first ? first + DAY : 0,
    until: door.until,
    questions: questions.map((q) => ({ ...q, answers: answers.filter((a) => a.question === q.id).map((a) => ({ seat: a.seat, words: a.words, flag: a.flag })) })),
  };
}

/** 1 question at a time. The database decides, in 1 step: 2 browsers with the same invitation cannot both come in last. */
async function ask({ db, door, now }: Tools, b: Body): Promise<object> {
  const t = now();
  const q = id(b.id);
  const got = await db.batch<{ mine: number; awake: number; open: number; day: number }>([
    ...tidy(db, t),
    db
      .prepare(`INSERT INTO questions (id, door, asked, words) SELECT ?1, ?2, ?3, ?4
        WHERE EXISTS (SELECT 1 FROM house WHERE id = 1 AND seen > ?5)
          AND NOT EXISTS (SELECT 1 FROM questions WHERE door = ?2 AND ${OPEN})
          AND (SELECT COUNT(*) FROM questions WHERE door = ?2 AND asked > ?6 AND ${COUNTS}) < ?7
          AND (SELECT COUNT(*) FROM questions WHERE asked > ?6 AND ${COUNTS}) < ${LIMITS.all}
          AND (SELECT COUNT(*) FROM questions WHERE ${OPEN}) < ${LIMITS.open}
        ON CONFLICT (id) DO NOTHING`)
      .bind(q, door.print, t, locked(b.words), t - LIMITS.awake, t - DAY, door.a_day),
    db
      .prepare(`SELECT (SELECT COUNT(*) FROM questions WHERE id = ?1 AND door = ?2) AS mine, (SELECT COUNT(*) FROM house WHERE id = 1 AND seen > ?3) AS awake,
        (SELECT COUNT(*) FROM questions WHERE door = ?2 AND ${OPEN}) AS open, (SELECT COUNT(*) FROM questions WHERE door = ?2 AND asked > ?4 AND ${COUNTS}) AS day`)
      .bind(q, door.print, t - LIMITS.awake, t - DAY),
  ]);
  const { mine, awake, open, day } = got.at(-1)!.results[0]!;
  // It stands there. Also when the browser sends it again, because the first answer got lost on its way.
  if (mine) return {};
  if (!awake) throw new No(503, "asleep");
  if (open) throw new No(409, "open");
  throw new No(429, day >= door.a_day ? "day" : "full");
}

/** "This answer breaks the law." Only for an answer to a question of this guest. */
async function flag({ db, door, now }: Tools, b: Body): Promise<object> {
  const [, there] = await db.batch<{ n: number }>([
    db.prepare("UPDATE answers SET flag = ?4 WHERE question = ?1 AND seat = ?2 AND flag = 0 AND EXISTS (SELECT 1 FROM questions WHERE id = ?1 AND door = ?3)").bind(id(b.id), seat(b.seat), door.print, now()),
    db.prepare("SELECT COUNT(*) AS n FROM answers WHERE question = ?1 AND seat = ?2 AND flag > 0 AND EXISTS (SELECT 1 FROM questions WHERE id = ?1 AND door = ?3)").bind(id(b.id), seat(b.seat), door.print),
  ]);
  if (!there!.results[0]!.n) throw new No(404, "gone");
  return {};
}

// ---------------------------------------------------------------- what the owner can do at the desk

async function see({ db, now }: Tools, b: Body): Promise<Desk> {
  const t = now();
  const from = since(b.since);
  // The first look: everything that waits, however old it is, and the last ones. Then what is new, 60 at a time.
  const some = from ? "questions" : `(SELECT id FROM questions INDEXED BY questions_held WHERE ${WAITS} UNION SELECT id FROM (SELECT id FROM questions ORDER BY asked DESC LIMIT ${LIMITS.shown})) CROSS JOIN questions USING (id)`;
  const got = await db.batch<never>([
    ...tidy(db, t),
    seen(db),
    db
      .prepare(`SELECT id, asked, taken, held, done, why, desk.words AS words, word <> '' AS said, news FROM ${some} CROSS JOIN desk ON question = id WHERE news > ? ORDER BY news LIMIT ${from ? LIMITS.shown : 1_000}`)
      .bind(from),
  ]);
  const [house, rows] = got.slice(-2).map((r) => r.results) as unknown as [House[], Desk["rows"]];
  return { now: t, news: from && rows.length === LIMITS.shown ? rows.at(-1)!.news : house[0]!.news, awake: house[0]!.seen > t - LIMITS.awake, rows };
}

/** The word of the owner about 1 question that waits for it. The first word counts. */
async function word({ db, now }: Tools, b: Body): Promise<object> {
  const got = await db.batch<{ n: number }>([
    ...tidy(db, now()),
    db.prepare("UPDATE questions SET word = ?2 WHERE id = ?1 AND word = '' AND held > 0 AND done = 0").bind(id(b.id), locked(b.words)),
    db.prepare("SELECT COUNT(*) AS n FROM questions WHERE id = ?1 AND word = ?2").bind(id(b.id), locked(b.words)),
  ]);
  if (!got.at(-1)!.results[0]!.n) throw new No(410, "gone");
  return {};
}

// ---------------------------------------------------------------- what the house can do

/** The next question, or nothing after some seconds. It also brings 1 word of the owner when the house has its hands free for
 *  it (words), and the reports of the guests since the last one that the house has (heard).
 *
 *  Nothing gets lost on its way. The house calls only when it has no question in its hands. So what it has fetched and not
 *  finished never arrived, for example because its last call died with the program, and this call brings it again. The house
 *  knows what it had, and does nothing 2 times. */
async function work({ db, now, sleep }: Tools, b: Body): Promise<object> {
  const end = now() + whole(b.wait, 0, LIMITS.wait) * SECOND;
  const got = await db.batch<{ question: string; seat: string; n: number }>([
    here(db, now()),
    ...tidy(db, now()),
    // report > 0: only then the database takes the short list of the reports.
    db.prepare("SELECT question, seat, report AS n FROM answers WHERE report > 0 AND report > ? ORDER BY report LIMIT 200").bind(whole(b.heard, 0, Number.MAX_SAFE_INTEGER)),
  ]);
  const flags = got.at(-1)!.results;
  // 1 look for both. A word comes first: somebody has waited for it longer.
  const next = [...(b.words === true ? [SAID] : []), OPEN].map((some, n) => `SELECT * FROM (SELECT ${n} AS rank, id, word FROM questions WHERE ${some} ORDER BY asked LIMIT 1)`).join(" UNION ALL ") + " ORDER BY rank LIMIT 1";
  for (let looks = 1; ; looks++) {
    const found = (await db.prepare(next).all<{ rank: number; id: string; word: string }>()).results[0];
    if (found) {
      // taken: the first time that it went out, or no question could ever get lost. After the word it is later than held in any
      // case, also when the clock of this server is behind.
      const mine = await db
        .prepare(`UPDATE questions SET taken = CASE WHEN taken > held THEN taken ELSE MAX(?1, held + 1) END WHERE id = ?2 AND ${found.word ? SAID : OPEN} RETURNING id, door, words, word`)
        .bind(now(), found.id)
        .all<{ id: string; door: string; words: string; word: string }>();
      const q = mine.results[0];
      if (q) return q.word ? { question: null, word: { id: q.id, words: q.word }, flags } : { question: { id: q.id, door: q.door, words: q.words }, word: null, flags };
    }
    if (flags.length || looks >= LIMITS.looks || now() >= end) return { question: null, word: null, flags };
    await sleep(LIMITS.pace);
  }
}

/** The answer of 1 seat. The same one 2 times is no harm: a call can break after the mailbox has it. */
async function say({ db, now }: Tools, b: Body): Promise<object> {
  const got = await db.batch<{ seat: string }>([
    here(db, now()),
    db
      .prepare(`INSERT INTO answers (question, seat, at, words) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM questions WHERE id = ?1 AND taken > 0 AND done = 0)
        ON CONFLICT (question, seat) DO UPDATE SET words = excluded.words RETURNING seat`)
      .bind(id(b.id), seat(b.seat), now(), locked(b.words)),
  ]);
  if (!got.at(-1)!.results.length) throw new No(410, "gone");
  return {};
}

/** The question as the owner reads it. With hold it waits for the owner's word from now on: both in 1 step, so nothing waits that the owner cannot see. */
async function desk({ db, now }: Tools, b: Body): Promise<object> {
  const got = await db.batch<{ question: string }>([
    here(db, now()),
    ...(b.hold === true ? [db.prepare(`UPDATE questions SET held = ?2 WHERE id = ?1 AND ${OPEN} AND taken > 0`).bind(id(b.id), now())] : []),
    db
      .prepare("INSERT INTO desk (question, at, words) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM questions WHERE id = ?1) ON CONFLICT (question) DO UPDATE SET at = excluded.at, words = excluded.words RETURNING question")
      .bind(id(b.id), now(), locked(b.words)),
  ]);
  if (!got.at(-1)!.results.length) throw new No(410, "gone");
  return {};
}

/** The council has finished with it, or it could not sit. */
async function end({ db, now }: Tools, b: Body): Promise<object> {
  const why = b.why === undefined ? "" : form(b.why, /^(asleep|busy|lost|kept)$/);
  await db.batch([
    here(db, now()),
    db.prepare("UPDATE questions SET done = ?2, why = ?3, last = ?4 WHERE id = ?1 AND done = 0").bind(id(b.id), now(), why, b.words === undefined ? "" : locked(b.words)),
  ]);
  return {};
}

async function invite({ db, now }: Tools, b: Body): Promise<object> {
  await db
    .prepare("INSERT INTO doors (print, kind, a_day, until) VALUES (?, ?, ?, ?) ON CONFLICT (print) DO NOTHING")
    .bind(print(b.print), form(b.kind, /^(guest|desk)$/), whole(b.aDay, 1, LIMITS.all), whole(b.until, now(), now() + 366 * DAY))
    .all();
  return {};
}
/** The door closes at once, and all that was behind it goes. The door of the house stays. */
async function shut({ db }: Tools, b: Body): Promise<object> {
  const p = print(b.print);
  const got = await db.batch<{ print: string }>([
    ...["answers", "desk"].map((table) => db.prepare(`DELETE FROM ${table} WHERE question IN (SELECT id FROM questions WHERE door = ?)`).bind(p)),
    db.prepare("DELETE FROM questions WHERE door = ?").bind(p),
    db.prepare("UPDATE doors SET shut = 1 WHERE print = ? AND kind <> 'house' RETURNING print").bind(p),
  ]);
  if (!got.at(-1)!.results.length) throw new No(404, "gone");
  return {};
}
async function doors({ db, now }: Tools): Promise<object> {
  const list = await db
    .prepare(`SELECT print, a_day AS aDay, until, shut, (SELECT COUNT(*) FROM questions WHERE door = print AND asked > ?1 AND ${COUNTS}) AS day, (SELECT COUNT(*) FROM questions WHERE door = print AND ${COUNTS}) AS week FROM doors WHERE kind = 'guest' ORDER BY until DESC`)
    .bind(now() - DAY)
    .all();
  return { doors: list.results };
}

type Job = (tools: Tools, b: Body) => Promise<object>;
/** 1 list for each kind of door: a guest cannot even name what only the owner or the house can do. */
const JOBS: Readonly<Record<Door["kind"], ReadonlyMap<unknown, Job>>> = {
  guest: new Map<unknown, Job>([["look", look], ["ask", ask], ["flag", flag]]),
  desk: new Map<unknown, Job>([["see", see], ["word", word]]),
  house: new Map<unknown, Job>([["work", work], ["say", say], ["desk", desk], ["end", end], ["invite", invite], ["shut", shut], ["doors", doors]]),
};

// ---------------------------------------------------------------- the door

const answer = (status: number, body: unknown, more: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...more } });

/** Everything goes through here. now, sleep and chance are there for the tests. */
export async function handle(
  request: Request,
  db: Database | undefined,
  now: () => number = Date.now,
  sleep: Tools["sleep"] = (ms) => new Promise((r) => setTimeout(r, ms)),
  chance: () => number = Math.random,
): Promise<Response> {
  if (request.method !== "POST") return answer(405, { ok: false, why: "wrong" }, { allow: "POST" });
  if (!db) return answer(503, { ok: false, why: "closed" });
  try {
    // First the key, then the body: a stranger cannot make us read anything.
    const door = await enter(request, db, now());
    const b = await body(request);
    const job = JOBS[door.kind].get(b.do);
    if (!job) throw new No(400, "wrong");
    const purse = counted(db);
    try {
      return answer(200, { ok: true, ...(await job({ db: purse.db, door, now, sleep }, b)) });
    } finally {
      if (door.kind === "guest" && chance() * LIMITS.sample < 1)
        await db.prepare("UPDATE doors SET spent = CASE WHEN day = ?1 THEN spent ELSE 0 END + ?2, day = ?1 WHERE print = ?3").bind(dayOf(now()), purse.cost() * LIMITS.sample, door.print).all();
    }
  } catch (e) {
    if (e instanceof No) return answer(e.status, { ok: false, why: e.why });
    // The database is asleep, full or gone.
    return answer(503, { ok: false, why: "closed" });
  }
}
export const onRequest = (c: { request: Request; env: { COUNCIL?: Database } }): Promise<Response> => handle(c.request, c.env.COUNCIL);
