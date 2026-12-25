// The board of the raid: GET, POST and DELETE /api/board on Cloudflare Pages. It believes no score. It plays the run again
// with the same rules as the browser, and only then it writes it down.
//
// The free plan gives 10 ms of processor time for 1 request. A whole run needs more, above all on a server that has just
// woken up. So a long run is checked in pieces: the answer 202 carries the state of the raid, signed with a key that
// only the server knows, and the browser brings it back for the next piece. Nothing is written until the run is checked.
import { isName } from "../../src/game/raid/callsign.ts";
import { RULES } from "../../src/game/raid/data.ts";
import { MOST, read, type Press } from "../../src/game/raid/replay.ts";
import { dateOf, dayOf, seedOf } from "../../src/game/raid/rng.ts";
import { Raid } from "../../src/game/raid/sim.ts";

/** What we use of Cloudflare D1. A test makes the same thing from node:sqlite. */
export interface Statement {
  bind(...values: (string | number)[]): Statement;
  all<T>(): Promise<{ results: T[] }>;
}
export interface Database {
  prepare(sql: string): Statement;
  /** All of them or none of them, 1 after the other. */
  batch<T>(list: Statement[]): Promise<{ results: T[] }[]>;
}
interface Context {
  request: Request;
  env: { DB?: Database };
  waitUntil(p: Promise<unknown>): void;
}

export const LIMITS = {
  /** The body of a POST, in bytes. */
  body: 60_000,
  /** Rows that the page gets, rows that stay, and rows of the board of all days. */
  shown: 50,
  kept: 200,
  all: 10,
  /** Days that the presses of a run stay. After that only the score is left. */
  logs: 14,
  /** 1 of so many questions for the board also throws away the old presses. A quiet month has no POST that does it. */
  clean: 100,
  /** A run that ends before this wave is no race. A small script could send 1,000 of them. */
  wave: 3,
  /** New players from 1 group of networks per day, and 1 more for each 100 who play. A school can play, and no program can fill the board. */
  many: 40,
  /** All networks of the world in so many groups: 1 of them says next to nothing about an address. */
  groups: 1_024,
  /** Somebody who takes himself off the board may name so many days. */
  days: 40,
  /**
   * 1 piece of a check. 1 = a step of the raid, and 1 more for each foe on the street. A server that has just woken up is
   * about 10 times slower than one that has seen this code often, so the pieces grow with the work that it has done.
   * Measured on Cloudflare: 2 to 8 ms for most of them. A run of 5 minutes needs 13 requests, the first one on a cold server about 25.
   */
  piece: { least: 500, most: 4_000, part: 0.12 },
} as const;

/** Somebody has sent something that cannot be. */
export class Wrong extends Error {
  readonly status: number;
  /** A reason that the page can do something about. */
  readonly why: "taken" | "early" | "many" | undefined;
  constructor(message: string, status = 400, why?: Wrong["why"]) {
    super(message);
    this.status = status;
    this.why = why;
  }
}

// ---------------------------------------------------------------- the curve of all scores

/** Where 1 step of the curve ends and the next one begins: 0, 500, 600, 700 ... Each one is about 15 percent wider. */
export const STEPS: readonly number[] = (() => {
  const list = [0];
  for (let v = 500; v < 20_000_000; v = Math.max(v + 100, Math.round((v * 1.15) / 100) * 100)) list.push(v);
  return list;
})();
export function stepOf(score: number): number {
  let i = 0;
  while (i + 1 < STEPS.length && score >= STEPS[i + 1]!) i++;
  return i;
}

// ---------------------------------------------------------------- GET: the board of a day

export interface BoardRow {
  n: number;
  name: string;
  score: number;
  wave: number;
  splits: number[];
}
export interface BoardAnswer {
  day: string;
  rules: number;
  players: number;
  /** The best 50, and then each 10th one down to place 200: so everybody finds somebody who is a little better. */
  rows: BoardRow[];
  /** [from, to, how many]. Only the steps where somebody is. */
  curve: [number, number, number][];
  /** The best of all days. Only on the boards of today and yesterday: an old board never changes. */
  all: { day: string; name: string; score: number; wave: number }[];
}
const FIRST_DAY = "2026-12-01";
const DAY = 86_400_000;

/** A real day, not after today. */
export function isDay(day: unknown, now: Date): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day) || day < FIRST_DAY || day > dayOf(now)) return false;
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) && dateOf(new Date(t)) === day;
}

/** The server takes runs of today and yesterday. After that a board is finished. */
const isOpen = (day: unknown, now: Date): boolean => day === dayOf(now) || day === dayOf(new Date(now.getTime() - DAY));

interface Stored {
  name: string;
  score: number;
  wave: number;
  splits: string;
}
export async function getBoard(db: Database, day: string, nights = true): Promise<BoardAnswer> {
  const [rows, curve, all] = (await db.batch([
    db.prepare("SELECT name, score, wave, splits FROM runs WHERE day = ? AND rules = ? ORDER BY score DESC, rowid LIMIT ?").bind(day, RULES, LIMITS.kept),
    db.prepare("SELECT step, n FROM curve WHERE day = ? AND rules = ? AND n > 0 ORDER BY step").bind(day, RULES),
    db.prepare("SELECT day, name, score, wave FROM runs WHERE rules = ? ORDER BY score DESC, rowid LIMIT ?").bind(RULES, nights ? LIMITS.all : 0),
  ])) as unknown as [{ results: Stored[] }, { results: { step: number; n: number }[] }, { results: BoardAnswer["all"] }];
  let n = 0;
  let last = -1;
  const list = rows.results.map((r, i): BoardRow => {
    // The same score is the same place.
    if (r.score !== last) n = i + 1;
    last = r.score;
    return { n, name: r.name, score: r.score, wave: r.wave, splits: JSON.parse(r.splits) as number[] };
  });
  return {
    day,
    rules: RULES,
    players: curve.results.reduce((sum, c) => sum + c.n, 0),
    rows: list.filter((_, i) => i < LIMITS.shown || i % 10 === 9),
    curve: curve.results.map((c) => [STEPS[c.step]!, STEPS[c.step + 1] ?? STEPS[c.step]! * 2, c.n]),
    all: all.results.map((a) => ({ day: a.day, name: a.name, score: a.score, wave: a.wave })),
  };
}

// ---------------------------------------------------------------- POST: play it again

export interface Sent {
  day: string;
  name: string;
  score: number;
  wave: number;
  log: string;
  /** The secret of 1 browser. We keep only its fingerprint of this day, so nobody can follow a player from day to day. */
  key: string;
  /** Only for the second piece and all after it: what the last answer said. */
  state?: string;
  mark?: string;
}
export type PostAnswer =
  | { ok: true; done: true; place: number; players: number }
  /** Come back with these 2. at = 0 to 1. */
  | { ok: true; done: false; at: number; state: string; mark: string };

const whole = (v: unknown, most: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= most;
function secret(v: unknown): string {
  if (typeof v !== "string" || !/^[0-9a-f]{32}$/.test(v)) throw new Wrong("The key must be 32 letters from 0 to f.");
  return v;
}

/** Only the fields that we know, each one with the right kind and size. */
export function check(body: unknown, now: Date): Sent {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Wrong("The body must be a JSON object.");
  const b = body as Record<string, unknown>;
  if (!isOpen(b.day, now)) throw new Wrong("The day must be the raid of today or yesterday.");
  if (typeof b.name !== "string" || !isName(b.name)) throw new Wrong("This is not a name of the game.");
  if (!whole(b.score, 1_000_000_000)) throw new Wrong("The score must be a whole number above 0.");
  if (!whole(b.wave, 1_000)) throw new Wrong("The wave must be a whole number above 0.");
  if (typeof b.log !== "string" || !b.log.length || b.log.length > LIMITS.body) throw new Wrong("The run is empty or too long.");
  const key = secret(b.key);
  const more = b.state !== undefined || b.mark !== undefined;
  if (more && (typeof b.state !== "string" || typeof b.mark !== "string" || !/^[0-9a-f]{64}$/.test(b.mark))) throw new Wrong("The state and its mark belong together.");
  const sent: Sent = { day: b.day as string, name: b.name, score: b.score, wave: b.wave, log: b.log, key };
  return more ? { ...sent, state: b.state as string, mark: b.mark as string } : sent;
}

/** 60 foes with 30 fields each: the names of the fields stand there 1 time only. That makes the text 4 times shorter. */
type Table = [names: string[], ...rows: unknown[][]];
const table = (list: object[]): Table => [Object.keys(list[0] ?? {}), ...list.map((o) => Object.values(o))];
const rows = ([names, ...list]: Table): object[] => list.map((v) => Object.fromEntries(names.map((n, i) => [n, v[i]])));

/** What the raid knows and nobody else asks for: who still comes in this wave. */
type Inside = Omit<Raid, "boss" | "foes"> & { boss: unknown; foes: object[]; list: object[]; later: object[]; next: number; quiet: boolean };
/** A raid as a text, and back. Everything in it is numbers and lists. What follows from the seed stays out. */
export function pack(g: Raid): string {
  const { seed, quiet, twist, news, plan, boss, foes, list, later, next, ...rest } = g as unknown as Inside;
  void [seed, quiet, twist, news, plan];
  return JSON.stringify({ rest, boss: foes.indexOf(boss as object), foes: table(foes), list: table(list.slice(next)), later: table(later) });
}
export function unpack(seed: number, text: string): Raid {
  const g = new Raid(seed, true);
  const t = JSON.parse(text) as { rest: object; boss: number; foes: Table; list: Table; later: Table };
  Object.assign(g, t.rest, { foes: rows(t.foes), list: rows(t.list), later: rows(t.later), next: 0, plan: g.planOf((t.rest as Raid).wave) });
  g.boss = g.foes[t.boss] ?? null;
  return g;
}

/**
 * Plays on until the work of 1 piece is done. at = the number of the next press.
 * The same rules as play() in replay.ts, and 1 more: at the end the raid must be over.
 */
export function piece(g: Raid, list: Press[], at: number, work: number): { at: number; done: boolean } {
  const step = (): void => {
    g.step();
    work -= 1 + g.foes.length;
  };
  for (; at < list.length; at++) {
    const { tick, c } = list[at]!;
    while (g.tick < tick && !g.over && g.phase !== "pick") {
      if (work <= 0) return { at, done: false };
      step();
    }
    if (g.tick !== tick || !g.do(c)) throw new Wrong("This run did not happen.");
    work -= 1;
  }
  while (!g.over) {
    if (g.phase === "pick" || g.tick >= MOST.ticks) throw new Wrong("This run is not over.");
    if (work <= 0) return { at, done: false };
    step();
  }
  return { at, done: true };
}

const hex = (b: ArrayBuffer): string => Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join("");
const bytes = (s: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(s);
/** The same text: the same fingerprint. */
const print = async (s: string): Promise<string> => hex(await crypto.subtle.digest("SHA-256", bytes(s))).slice(0, 32);

/** The key of the server. The first server that needs it makes it. All others read it, 1 time each. */
const keys = new WeakMap<Database, Promise<CryptoKey>>();
function key(db: Database): Promise<CryptoKey> {
  let k = keys.get(db);
  if (!k) {
    k = (async () => {
      const fresh = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
      const [, got] = await db.batch<{ key: string }>([db.prepare("INSERT OR IGNORE INTO seal (id, key) VALUES (1, ?)").bind(fresh), db.prepare("SELECT key FROM seal WHERE id = 1")]);
      return crypto.subtle.importKey("raw", bytes(got!.results[0]!.key), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
    })();
    keys.set(db, k);
    // Next time we ask again.
    k.catch(() => keys.delete(db));
  }
  return k;
}
/** A state is good only for this day, this run and these rules. */
const sealed = (day: string, run: string, state: string): Uint8Array<ArrayBuffer> => bytes(`${RULES}|${day}|${run}|${state}`);

/** How much this machine has worked since it woke up. */
let heat = 0;

/** Where a run comes from, and today. We keep neither the address nor who had it. */
export interface From {
  address: string;
  day: string;
}
/** A home has 1 address of the old kind, or very many of the new kind. Of the new kind only the beginning counts. */
const network = (a: string): string => (a.includes(":") ? [...a.split("::")[0]!.split(":"), "0", "0", "0"].slice(0, 3).join(":") : a);
/** 1 of the groups, another one each day. Nobody can find an address in it: the key of the server is in it too. */
async function groupOf(db: Database, from: From): Promise<number> {
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", await key(db), bytes(`${from.day}|${network(from.address)}`)));
  return (b[0]! * 256 + b[1]!) % LIMITS.groups;
}

/** 1 request: plays 1 piece of the run. After the last piece the run stands on the board. */
export async function postRun(db: Database, s: Sent, work?: number, from: From = { address: "", day: s.day }): Promise<PostAnswer> {
  if (s.wave < LIMITS.wave) throw new Wrong(`Hold ${LIMITS.wave - 1} waves first.`, 400, "early");
  let list: Press[];
  try {
    list = read(s.log);
  } catch {
    throw new Wrong("Nobody can read this run.");
  }
  const run = await print(`${s.day}|${s.log}`);
  const seed = seedOf(s.day);
  let g = new Raid(seed, true);
  let at = 0;
  if (s.state !== undefined && s.mark !== undefined) {
    const mark = Uint8Array.from(s.mark.match(/../g)!, (h) => parseInt(h, 16));
    if (!(await crypto.subtle.verify("HMAC", await key(db), mark, sealed(s.day, run, s.state)))) throw new Wrong("This state is not from us.");
    const cut = s.state.indexOf("|");
    at = Number(s.state.slice(0, cut));
    g = unpack(seed, s.state.slice(cut + 1));
  }
  const size = work ?? Math.round(Math.min(LIMITS.piece.most, Math.max(LIMITS.piece.least, heat * LIMITS.piece.part)));
  heat += size;
  const p = piece(g, list, at, size);
  if (!p.done) {
    const state = `${p.at}|${pack(g)}`;
    const mark = hex(await crypto.subtle.sign("HMAC", await key(db), sealed(s.day, run, state)));
    return { ok: true, done: false, at: g.tick / Math.max(g.tick, list.at(-1)!.tick, 1), state, mark };
  }
  if (g.score !== s.score || g.wave !== s.wave) throw new Wrong("The run gives another score.");
  return { ok: true, done: true, ...(await store(db, s, g.splits, from)) };
}

// ---------------------------------------------------------------- write it down

/** Runs that this server has just counted. Behind place 200 no row says that the same one is there already. */
const memory = new WeakMap<Database, Set<string>>();

/** The presses go after 2 weeks, and the counters of the groups when their day is over. */
const clean = (db: Database, today: string): Statement[] => [
  db.prepare("UPDATE runs SET log = '' WHERE day < ? AND log <> ''").bind(dateOf(new Date(Date.parse(`${today}T00:00:00Z`) - LIMITS.logs * DAY))),
  db.prepare("DELETE FROM gate WHERE day < ?").bind(today),
];

/** Nobody else has this name tonight, and nobody else has sent this run. Values 1 to 5. */
const FREE = "NOT EXISTS (SELECT 1 FROM runs WHERE day = ?1 AND rules = ?2 AND owner <> ?3 AND (run = ?4 OR name = ?5))";
/** ... and this browser has nothing as good on the board. Values 1 to 6. */
const NEWS = `${FREE} AND NOT EXISTS (SELECT 1 FROM runs WHERE day = ?1 AND rules = ?2 AND owner = ?3 AND score >= ?6)`;

/** What the database knows about somebody before he comes in. */
interface Door {
  banned: number;
  /** He has a row already. */
  known: number;
  /** New players from his group today, and all runs of this day. */
  came: number | null;
  players: number | null;
  /** So many are as good as he is, or better. */
  front: number;
}
/** 1 browser has 1 row per day: its best run, under the name that it has sent last. */
async function store(db: Database, s: Sent, splits: number[], from: From): Promise<{ place: number; players: number }> {
  const step = stepOf(s.score);
  const nights = JSON.stringify(splits);
  // What happened, not what was pressed: 1 harmless NO more is still the same run.
  const [owner, run] = await Promise.all([print(`${s.day}|${s.key}`), print(`${s.day}|${s.score}|${nights}`)]);
  const id = `${s.day}|${run}`;
  const counted = memory.get(db) ?? new Set<string>();
  memory.set(db, counted);
  const values = [s.day, RULES, owner, run, s.name, s.score, step, s.wave, nights, s.log] as const;
  /** The first n of the values. */
  const ask = (n: number, sql: string): Statement => db.prepare(sql).bind(...values.slice(0, n));
  const group = from.address ? await groupOf(db, from) : -1;
  const [door] = await db.batch<Door>([
    db
      .prepare(`SELECT (SELECT COUNT(*) FROM banned WHERE day = ?1 AND owner = ?3) AS banned, (SELECT COUNT(*) FROM runs WHERE day = ?1 AND rules = ?2 AND owner = ?3) AS known, (SELECT n FROM gate WHERE day = ?4 AND part = ?5) AS came, (SELECT SUM(n) FROM curve WHERE day = ?1 AND rules = ?2) AS players, (SELECT COUNT(*) FROM (SELECT 1 FROM runs WHERE day = ?1 AND rules = ?2 AND score >= ?6 LIMIT ${LIMITS.kept})) AS front`)
      .bind(s.day, RULES, owner, from.day, group, s.score),
  ]);
  const { banned, known, came, players: all, front } = door!.results[0]!;
  if (banned) throw new Wrong("This browser is not on the board of this day.", 409);
  const fresh = !known && group >= 0;
  if (fresh && (came ?? 0) >= LIMITS.many + Math.floor((all ?? 0) / 100)) throw new Wrong("Too many new players from this network today.", 429, "many");
  const write = counted.has(id) && front >= LIMITS.kept
    ? []
    : [
        ...(fresh ? [db.prepare(`INSERT INTO gate (day, part, n) SELECT ?7, ?8, 1 WHERE ${NEWS} ON CONFLICT (day, part) DO UPDATE SET n = n + 1`).bind(...values.slice(0, 6), from.day, group)] : []),
        // The old run of this browser leaves the curve ...
        ask(6, `UPDATE curve SET n = n - 1 WHERE day = ?1 AND rules = ?2 AND step IN (SELECT step FROM runs WHERE day = ?1 AND rules = ?2 AND owner = ?3) AND ${NEWS}`),
        // ... and this one comes in.
        ask(7, `INSERT INTO curve (day, rules, step, n) SELECT ?1, ?2, ?7, 1 WHERE ${NEWS} ON CONFLICT (day, rules, step) DO UPDATE SET n = n + 1`),
        // Behind the last place only the curve grows. The old row of this browser goes by itself: 1 owner has 1 row.
        ask(10, `INSERT OR REPLACE INTO runs (day, rules, owner, run, name, score, step, wave, splits, log) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10 WHERE ${NEWS} AND (SELECT COUNT(*) FROM (SELECT 1 FROM runs WHERE day = ?1 AND rules = ?2 AND score >= ?6 LIMIT ${LIMITS.kept})) < ${LIMITS.kept}`),
        ask(2, `DELETE FROM runs WHERE rowid IN (SELECT rowid FROM runs WHERE day = ?1 AND rules = ?2 ORDER BY score DESC, rowid LIMIT -1 OFFSET ${LIMITS.kept})`),
        ...clean(db, from.day),
      ];
  const got = await db.batch<{ n: number | null; copy: number }>([
    ...write,
    ask(5, `UPDATE runs SET name = ?5 WHERE day = ?1 AND rules = ?2 AND owner = ?3 AND name <> ?5 AND ${FREE}`),
    // Was it not free? Then nothing of all this has happened.
    ask(5, "SELECT COUNT(*) AS n, SUM(run = ?4) AS copy FROM runs WHERE day = ?1 AND rules = ?2 AND owner <> ?3 AND (run = ?4 OR name = ?5)"),
    // Behind place 200 there is no row, and we do not say a number that we do not know: place 0.
    ask(3, "SELECT (SELECT COUNT(*) + 1 FROM runs b WHERE b.day = a.day AND b.rules = a.rules AND b.score > a.score) AS n FROM runs a WHERE a.day = ?1 AND a.rules = ?2 AND a.owner = ?3"),
    ask(2, "SELECT SUM(n) AS n FROM curve WHERE day = ?1 AND rules = ?2"),
  ]);
  const [other, place, players] = got.slice(-3).map((r) => r.results[0]);
  if (other?.copy) throw new Wrong("This run stands on the board already.", 409);
  if (other?.n) throw new Wrong("Somebody else has this name tonight.", 409, "taken");
  if (counted.size > 2_000) counted.clear();
  counted.add(id);
  return { place: place?.n ?? 0, players: players?.n ?? 0 };
}

/** He takes himself off the board: all rows of his browser on these days. Whoever has the key may do it, and nobody else. It gives back the days on which he stood there. */
export async function takeOff(db: Database, body: unknown, now: Date): Promise<string[]> {
  const b = (typeof body === "object" ? body : null) as Record<string, unknown> | null;
  const key = secret(b?.key);
  const days = b?.days;
  if (!Array.isArray(days) || !days.length || days.length > LIMITS.days || !days.every((d) => isDay(d, now))) throw new Wrong("The days must be a list of days of the game.");
  const his = JSON.stringify(await Promise.all((days as string[]).map(async (d) => [d, await print(`${d}|${key}`)])));
  // Each number of the rules by name: only so the database goes straight to his row. Without it, it reads the whole board of
  // each day, and a stranger with a made-up key could use up all the reading that we have for 1 day.
  const rules = Array.from({ length: RULES }, (_, i) => i + 1).join();
  const these = `rowid IN (SELECT r.rowid FROM json_each(?1) j CROSS JOIN runs r ON r.day = json_extract(j.value, '$[0]') AND r.rules IN (${rules}) AND r.owner = json_extract(j.value, '$[1]'))`;
  const [, left] = await db.batch<{ day: string }>([
    db.prepare(`UPDATE curve SET n = n - 1 WHERE (day, rules, step) IN (SELECT day, rules, step FROM runs WHERE ${these})`).bind(his),
    db.prepare(`DELETE FROM runs WHERE ${these} RETURNING day`).bind(his),
  ]);
  return [...new Set(left!.results.map((r) => r.day))];
}

// ---------------------------------------------------------------- the door

const answer = (status: number, body: unknown, more: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...more } });
const no = (status: number, error: string, more?: Record<string, string>, why?: Wrong["why"]): Response => answer(status, { ok: false, error, why }, more);

/** Reads at most so many bytes. A giant body is never read to its end. */
async function text(request: Request, most: number): Promise<string> {
  const big = new Wrong("The body is too big.", 413);
  if (Number(request.headers.get("content-length") ?? 0) > most) throw big;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let s = "";
  for (let n = 0; ; ) {
    const { done, value } = await reader.read();
    if (done) return s + decoder.decode();
    n += value.length;
    if (n > most) {
      await reader.cancel();
      throw big;
    }
    s += decoder.decode(value, { stream: true });
  }
}

/** Servers that have thrown the old presses away since they woke up. */
const swept = new WeakSet<Database>();

/** The memory of the town that answers. A test has none. */
const town = (): Cache | undefined => (globalThis as { caches?: { default?: Cache } }).caches?.default;
const copyOf = (request: Request, day: string): string => new URL(`/api/board?day=${day}`, request.url).href;
/** He has just come on these boards, or left them. The next look at them must show it. The rows are written already, so nothing may break here. */
async function renew(request: Request, days: readonly string[]): Promise<void> {
  const cache = town();
  if (cache) await Promise.allSettled(days.map((d) => cache.delete(copyOf(request, d))));
}

async function get(request: Request, db: Database, now: Date, wait: Context["waitUntil"], dice: () => number): Promise<Response> {
  const day = new URL(request.url).searchParams.get("day") ?? dayOf(now);
  if (!isDay(day, now)) return no(400, "This is not a day of the game.");
  // We promise that the presses go after 2 weeks, also when nobody plays. It costs nothing when there are none.
  if (!swept.has(db) || dice() * LIMITS.clean < 1) {
    swept.add(db);
    wait(db.batch(clean(db, dayOf(now))).catch(() => swept.delete(db)));
  }
  // The next town keeps the answer for 20 seconds, so 1,000 readers are 1 question to the database. An old board changes only when somebody leaves it.
  const open = isOpen(day, now);
  const cache = town();
  const url = copyOf(request, day);
  const old = await cache?.match(url);
  if (old) return old;
  const r = answer(200, await getBoard(db, day, open), { "cache-control": `public, max-age=${open ? 20 : 300}` });
  if (cache) wait(cache.put(url, r.clone()));
  return r;
}
async function json(request: Request): Promise<unknown> {
  // A page of somebody else cannot send this kind without asking first, and we never say yes.
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) throw new Wrong("Send JSON.", 415);
  const s = await text(request, LIMITS.body);
  try {
    return JSON.parse(s) as unknown;
  } catch {
    throw new Wrong("This is not JSON.");
  }
}
async function post(request: Request, db: Database, now: Date): Promise<Response> {
  const run = check(await json(request), now);
  const a = await postRun(db, run, undefined, { address: request.headers.get("cf-connecting-ip") ?? "", day: dayOf(now) });
  if (a.done) await renew(request, [run.day]);
  return answer(a.done ? 200 : 202, a);
}

/** Everything goes through here. now and dice are there for the tests. */
export async function handle(request: Request, db: Database | undefined, now = new Date(), wait: Context["waitUntil"] = () => {}, dice: () => number = Math.random): Promise<Response> {
  const { method } = request;
  if (!["GET", "HEAD", "POST", "DELETE"].includes(method)) return no(405, "Only GET, POST and DELETE.", { allow: "GET, HEAD, POST, DELETE" });
  if (!db) return no(503, "The board is closed.");
  try {
    if (method === "POST") return await post(request, db, now);
    if (method !== "DELETE") return await get(request, db, now, wait, dice);
    await renew(request, await takeOff(db, await json(request), now));
    return answer(200, { ok: true });
  } catch (e) {
    if (e instanceof Wrong) return no(e.status, e.message, {}, e.why);
    // The database is asleep, full or gone. The game goes on without it.
    return no(503, "The board is closed.");
  }
}
export const onRequest = (c: Context): Promise<Response> => handle(c.request, c.env.DB, new Date(), (p) => c.waitUntil(p));
