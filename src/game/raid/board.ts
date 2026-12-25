// The race: who is in front of you tonight. It asks our own server, and it never waits for it. Without a server, bots run.
// The bots are real: they play the raid of this day in small pieces, while nobody notices. Each of them says that it is a bot.
import { Bot, HABITS, type HabitId } from "./bots.ts";
import { botName, isName, newName } from "./callsign.ts";
import { RANKS, RULES } from "./data.ts";
import type { Board, BoardClient, Dare, Result, Rival, Row } from "./parts";
import { dateOf, dayOf, hash, random, seedOf } from "./rng.ts";
import { Raid } from "./sim.ts";
import { RAID } from "./words.ts";

/** A row that stands on the server, or 1 that only this computer knows. */
export interface RaceRow extends Row {
  sent?: boolean;
}
export interface NightRow {
  day: string;
  name: string;
  score: number;
  wave: number;
}
export interface RaceBoard extends Board {
  rows: RaceRow[];
  /** The best of all days. */
  all: NightRow[];
}
export interface Race extends BoardClient {
  readonly board: RaceBoard;
  /** soon: the bots of this day are ready, and the server has not answered yet. */
  load(day: string, soon?: () => void): Promise<RaceBoard>;
  /** progress = 0 to 1 while the server plays. */
  send(r: Result, name: string, progress?: (k: number) => void): ReturnType<BoardClient["send"]>;
  /** Another name for him, and none that stands on the board already. */
  roll(): string;
  /** His best score on this computer in all nights but this one. 0 = he has never played before. */
  other(day: string): number;
  /** So many nights in a row has he played, up to this one. */
  streak(day: string): number;
  /** Has this browser sent the row with this name? */
  mine(day: string, name: string): boolean;
  /** Has this browser a row on the board, of any night? */
  stands(): boolean;
  /** How many percent of the others have less than this score. null = nobody can say that yet. */
  beaten(score: number): number | null;
  /** The server takes only runs of today and yesterday. */
  open(day: string): boolean;
}
/** What it needs from the outside. A test gives something else. */
export interface World {
  fetch: typeof fetch;
  storage: () => Pick<Storage, "getItem" | "setItem">;
  now: () => Date;
  /** A short rest, so that the page can draw. */
  rest: () => Promise<void>;
  wait: (ms: number) => Promise<void>;
  /** Another tab has written into the storage. */
  changed: (f: () => void) => void;
}

const URL_BOARD = "/api/board";
const KEY = "haus.board";
const DAY = 86_400_000;
const PATIENCE = 4_000;
/** The server keeps its answer for 20 seconds. To ask again before that brings nothing new. */
const FRESH = 20_000;
/** An answer got lost? Then the same piece goes out again after so many milliseconds. A door that is shut for 10 seconds is open by then. */
const RETRY = [1_000, 3_000, 8_000] as const;
/** A night of 30 minutes in the smallest pieces, on servers that have all just woken up. */
const ROUNDS = 600;
/** So many nights stay on this computer with the points after each wave. Of older ones only the score and the wave stay: "your best of all nights" must be true. */
const KEEP = 30;
/** The server takes so many days off at once. */
export const DAYS = 40;
/** The server takes no run that ends before this wave. */
export const LEAST = 3;
/** Below so many others, "percent" is a big word. */
const SOME = 5;
/** Milliseconds of work before the next rest. A picture has 16. */
const PIECE = 4;

// ---------------------------------------------------------------- the bots

/**
 * Who plays, and after which waves somebody of this kind stops. Each step up the ladder is about 1.5 times as many points.
 * All of them are home at the first sunrise. So on most nights the leader has about 400,000, and a person who has learned the game can beat him.
 */
const RUNNERS: readonly [habit: HabitId, seed: number, leaves: readonly number[]][] = [
  ["first", 1, [1, 2, 3, 4, 6]],
  ["second", 2, [3, 5, 7, 9]],
  ["good", 3, [7, 8, 9]],
  ["best", 4, [8, 9]],
  ["second", 7, [8, 10]],
  ["first", 8, [5, 8, 10]],
];
const MOST_TICKS = 20 * 60 * 20;
/** 12 animals, 12 bots. Nobody meets the same one 2 times. */
export const PACK = 12;
/** A bot that has less than this many times the points of the one behind him is no step. */
const STEP = 1.12;
/** A person with a score between these 2 times the one of a bot takes its place. */
const NEAR = [0.75, 1.33] as const;

/** Best first. The bots that are nearest to the one in front of them stay at home. */
export async function makeBots(day: string, rest: World["rest"]): Promise<RaceRow[]> {
  const seed = seedOf(day);
  const found: Omit<RaceRow, "name">[] = [];
  let from = performance.now();
  for (const [habit, salt, leaves] of RUNNERS) {
    const g = new Raid(seed, true);
    const bot = new Bot(HABITS[habit], hash(`${day}|${salt}`));
    const end = Math.max(...leaves);
    /** The same row as for a person: he stops now, or it is over. The bonus of GO HOME and the pig are in the score. */
    const row = (): void => void found.push({ n: 0, score: g.over ? g.score : g.score + g.pig + g.homeBonus, wave: g.wave, bot: true, splits: [...g.splits] });
    while (!g.over && g.wave <= end && g.tick < MOST_TICKS) {
      for (let i = 0; i < 20 && !g.over; i++) {
        const c = bot.think(g);
        const { wave } = g;
        if (c) g.do(c);
        g.step();
        if (g.wave > wave && !g.over && leaves.includes(wave)) row();
      }
      if (performance.now() - from < PIECE) continue;
      await rest();
      from = performance.now();
    }
    if (g.over) row();
  }
  const list = found.filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
  for (;;) {
    let [at, least] = [0, Infinity];
    for (let i = 1; i < list.length; i++) {
      const step = list[i - 1]!.score / list[i]!.score;
      if (step < least) [at, least] = [i, step];
    }
    if (!at || (list.length <= PACK && least >= STEP)) break;
    list.splice(at, 1);
  }
  // Each day another animal leads.
  const first = Math.floor(random(seed)() * PACK);
  return list.map((r, i) => ({ ...r, name: botName(first + i * 5) }));
}

// ---------------------------------------------------------------- the answer of the server

interface Answer {
  players: number;
  rows: RaceRow[];
  curve: [from: number, to: number, n: number][];
  all: NightRow[];
}
const count = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
/** Only what we can use. A broken row is left out, a broken answer is no answer. */
export function readAnswer(v: unknown): Answer | null {
  const a = v as Record<string, unknown> | null;
  if (typeof a !== "object" || a === null || a.rules !== RULES || !count(a.players) || !Array.isArray(a.rows) || !Array.isArray(a.curve) || !Array.isArray(a.all)) return null;
  const row = (r: Record<string, unknown> | null): boolean => typeof r === "object" && r !== null && typeof r.name === "string" && isName(r.name) && count(r.score) && count(r.wave);
  return {
    players: a.players,
    rows: a.rows.filter((r) => row(r) && count(r.n) && Array.isArray(r.splits) && r.splits.every(count)).map((r) => ({ n: r.n, name: r.name, score: r.score, wave: r.wave, splits: r.splits, sent: true })),
    curve: a.curve.filter((c) => Array.isArray(c) && c.length === 3 && c.every(count)) as Answer["curve"],
    all: a.all.filter((r) => row(r) && typeof r.day === "string" && /^\d{4}-\d\d-\d\d$/.test(r.day)).map((r) => ({ day: r.day, name: r.name, score: r.score, wave: r.wave })),
  };
}

// ---------------------------------------------------------------- what this computer keeps

interface Best {
  score: number;
  wave: number;
  splits: number[];
}
interface Kept {
  name: string;
  /** The secret of this browser: a name on the board belongs to who has it. "" = he has never sent a run. */
  key: string;
  best: Record<string, Best>;
  /** The names under which he stands on the board. */
  sent: Record<string, string>;
}
const isDay = (day: string): boolean => /^\d{4}-\d\d-\d\d$/.test(day);
/** null = nothing that we can read stands there. */
function readKept(text: string | null): Kept | null {
  const kept: Kept = { name: "", key: "", best: {}, sent: {} };
  if (!text) return null;
  try {
    const v = JSON.parse(text) as Partial<Kept> | null;
    if (typeof v?.name === "string" && isName(v.name)) kept.name = v.name;
    if (typeof v?.key === "string" && /^[0-9a-f]{32}$/.test(v.key)) kept.key = v.key;
    for (const [day, b] of Object.entries(v?.best ?? {})) {
      if (isDay(day) && count(b?.score) && count(b.wave) && Array.isArray(b.splits) && b.splits.every(count)) kept.best[day] = { score: b.score, wave: b.wave, splits: b.splits };
    }
    for (const [day, name] of Object.entries(v?.sent ?? {})) if (isDay(day) && typeof name === "string" && isName(name)) kept.sent[day] = name;
  } catch {
    return null; // Somebody has changed it by hand. We begin again.
  }
  return kept;
}

// ---------------------------------------------------------------- the race

export function createBoard(world: Partial<World> = {}): Race {
  const w: World = {
    fetch: (...a) => fetch(...a),
    storage: () => localStorage,
    now: () => new Date(),
    rest: () => new Promise((r) => setTimeout(r, 8)),
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    changed: (f) => globalThis.addEventListener?.("storage", (e) => (e as StorageEvent).key === KEY && f()),
    ...world,
  };
  const stored = (): Kept | null => {
    try {
      return readKept(w.storage().getItem(KEY));
    } catch {
      return null; // a private window
    }
  };
  const kept: Kept = stored() ?? { name: "", key: "", best: {}, sent: {} };
  kept.name ||= newName();
  const thin = (all: Record<string, Best>): Record<string, Best> =>
    Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, b], i, { length }) => [d, i < length - KEEP ? { ...b, splits: [] } : b]));
  /** The disk is full. Then what stands there is older than what we know. */
  let full = false;
  /** A dare link opens a second tab. What it has written comes in first, so that no tab writes over a better run, the name or its key. */
  function merge(): void {
    const there = stored();
    if (!there) return;
    now = null;
    for (const [d, b] of Object.entries(there.best)) if (b.score > (kept.best[d]?.score ?? 0)) kept.best[d] = b;
    if (full) return;
    kept.name = there.name || kept.name;
    kept.key = there.key || kept.key;
    // Another tab has taken him off the board, or has sent him again, perhaps with another name. Our copy of the board does not know it yet.
    const left = Object.entries(kept.sent).filter(([d, name]) => there.sent[d] !== name);
    kept.sent = there.sent;
    for (const d of Object.keys(there.sent)) gone.delete(d);
    for (const [d, name] of left) {
      gone.set(d, name);
      checked.delete(d);
    }
    if (left.length) take();
  }
  const change = (f: () => void): void => {
    merge();
    f();
    kept.best = thin(kept.best);
    try {
      w.storage().setItem(KEY, JSON.stringify(kept));
      full = false;
    } catch {
      full = true; // Then it lives as long as this page.
    }
  };
  w.changed(merge);

  const bots = new Map<string, Promise<RaceRow[]>>();
  /** What the server has checked since the page was opened. Its next answer may be 20 seconds old and not know it yet. */
  const checked = new Map<string, { row: RaceRow; players: number; names: string[] }>();
  /** The same for a row that he has taken off the board: the day, and the name that stood there. */
  const gone = new Map<string, string>();
  let day = dayOf(w.now());
  let machines: RaceRow[] = [];
  let answer: Answer | null = null;
  /** When the server has answered. */
  let heard = -Infinity;
  let now: RaceBoard | null = null;
  /** Everybody whom you can pass, the lowest first: people, bots, his own best run of tonight and of all nights, and then the ranks. The game asks for the next one in each picture. */
  let ladder: Rival[] = [];
  /** The friend who has dared him, with a sign that says so. */
  let friend: Rival | null = null;

  /** 1 request with an end. null = no answer that we can use. A "no" of the server is an answer too: it may say why. */
  async function ask(url: string, init?: RequestInit): Promise<unknown> {
    const stop = new AbortController();
    const t = setTimeout(() => stop.abort(), PATIENCE);
    try {
      const r = await w.fetch(url, { ...init, signal: stop.signal, credentials: "omit" });
      return r.ok || [400, 409, 429].includes(r.status) ? ((await r.json()) as unknown) : null;
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  }

  /** Your row on the server: only what this browser has sent. Somebody else may have rolled the same name, and nobody has sent more than his best. */
  const own = (): RaceRow | undefined => answer?.rows.find((r) => r.name === kept.sent[day] && r.score <= race.best(day));
  /** The people of the server and you, each one with the right place. */
  function people(): RaceRow[] {
    const old = own();
    const mine = kept.best[day];
    /** Nobody comes on this board any more. He plays beside it, and it stays as it is. */
    const shut = !race.open(day);
    if (old && (!mine || mine.score <= old.score)) return answer!.rows.map((r) => (r === old ? { ...r, name: kept.name, me: true, sent: r.name === kept.name } : r));
    // Without your old row everybody behind it is 1 place better.
    const rows = (answer?.rows ?? []).filter((r) => r !== old).map((r) => (old && !shut && r.score < old.score ? { ...r, n: r.n - 1 } : r));
    if (!mine) return rows;
    const front = rows.filter((r) => r.score > mine.score);
    const next = rows[front.length];
    const last = front.at(-1);
    // Far down the server tells only each 10th row. Then nobody knows your place before the server has counted.
    const sure = !last || last.n === front.length || (!next && last.n === answer!.players);
    const n = sure ? (last?.n ?? 0) + 1 : 0;
    const me: RaceRow = { n: answer && !shut ? n : 0, name: kept.name, score: mine.score, wave: mine.wave, splits: mine.splits, me: true };
    return [...front, me, ...rows.slice(front.length).map((r) => ({ ...r, n: shut || r.score === mine.score ? r.n : r.n + 1 }))];
  }
  function build(): RaceBoard {
    const all = people();
    const others = all.filter((r) => !r.me);
    // A bot goes home when a person stands near it. So the ladder has no hole, and the more people come, the fewer bots are there.
    const some = machines.filter((b) => !others.some((r) => r.score > b.score * NEAR[0] && r.score < b.score * NEAR[1]));
    const rows = [...all, ...some].sort((a, b) => b.score - a.score);
    const me = all.find((r) => r.me);
    const you = (score: number, splits: readonly number[]): Rival => ({ name: RAID["name.you"]!, score, splits });
    ladder = [...others, ...some, ...(me ? [you(me.score, me.splits)] : [])].sort((a, b) => a.score - b.score);
    // Who leads still has somebody in front of him: himself on his best night, and then the next rank.
    const top = (): number => ladder.at(-1)?.score ?? 0;
    const best = race.other(day);
    if (best > top()) ladder.push({ ...you(best, []), old: true });
    for (const [score, id] of RANKS) if (score > top()) ladder.push({ name: RAID[`rank.${id}`]!, score, splits: [], rank: true });
    return { day, rows, players: answer?.players ?? 0, live: answer !== null, all: answer?.all ?? [] };
  }
  const board = (): RaceBoard => (now ??= build());

  const race: Race = {
    get board() {
      return board();
    },
    get name() {
      return kept.name;
    },
    set name(v) {
      if (!isName(v) || v === kept.name) return;
      change(() => (kept.name = v));
      now = null;
    },
    async load(d, soon) {
      if (d === day && answer && w.now().getTime() - heard < FRESH) return board();
      if (d !== day) {
        machines = [];
        answer = null;
      }
      day = d;
      now = null;
      let run = bots.get(d);
      if (!run) bots.set(d, (run = makeBots(d, w.rest)));
      // The bots are there first. Nobody waits for the server to see them.
      const first = run.then((list) => {
        if (day !== d) return;
        machines = list;
        now = null;
        if (!answer) soon?.();
      });
      // The browser keeps answers too, and it does not know that he has just come on the board, or left it.
      const got = readAnswer(await ask(`${URL_BOARD}?day=${d}`, { cache: "reload" }));
      await first;
      // Somebody has asked for another day in the meantime.
      if (day === d && got) {
        answer = got;
        heard = w.now().getTime();
        take();
      }
      return board();
    },
    rival(score, dare: Dare | null) {
      board();
      const next = ladder.find((r) => r.score > score) ?? null;
      // The friend comes when it is his turn. With a giant in front of him from the first second nobody would ever pass anybody.
      if (!dare || dare.score <= score || (next && !next.rank && next.score < dare.score)) return next;
      if (friend?.score !== dare.score || friend.name !== dare.name) friend = { name: dare.name, score: dare.score, splits: dare.splits, dare: true };
      return friend;
    },
    async send(r, name, progress) {
      const bad = { ok: false, place: 0, players: 0 };
      if (!isName(name) || !race.open(r.day)) return bad;
      if (r.wave < LEAST) return { ...bad, why: "early" };
      if (!kept.key) change(() => (kept.key ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("")));
      let body: Record<string, unknown> = { day: r.day, name, score: r.score, wave: r.wave, log: r.log, key: kept.key };
      const post = () => ask(URL_BOARD, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) as Promise<Record<string, unknown> | null>;
      // The server plays in pieces and tells how far it is.
      for (let i = 0; i < ROUNDS; i++) {
        let a = await post();
        // Nobody loses his run because 1 of many answers got lost. The server counts the same piece only 1 time.
        for (const ms of RETRY) {
          if (a) break;
          await w.wait(ms);
          a = await post();
        }
        if (a?.ok !== true) return a?.why === "taken" || a?.why === "early" || a?.why === "many" ? { ...bad, why: a.why } : bad;
        if (a.done === true) {
          const got = { ok: true, place: count(a.place) ? a.place : 0, players: count(a.players) ? a.players : 1 };
          race.name = name;
          const last = checked.get(r.day);
          // The server keeps the better one, under the new name.
          const row = last && last.row.score >= r.score ? { ...last.row, name, n: got.place } : { n: got.place, name, score: r.score, wave: r.wave, splits: [...r.splits], sent: true };
          const names = [...(last?.names ?? []), gone.get(r.day) ?? name, kept.sent[r.day] ?? name, name];
          // First the other tabs: what they have done with this day is older than this run.
          change(() => (kept.sent[r.day] = kept.name = name));
          checked.set(r.day, { row, players: got.players, names });
          gone.delete(r.day);
          heard = -Infinity;
          if (r.day === day) take();
          return got;
        }
        progress?.(count(a.at) ? Math.min(1, a.at) : 0);
        body = { ...body, state: a.state, mark: a.mark };
      }
      return bad;
    },
    roll() {
      const stands = new Set(answer?.rows.map((r) => r.name));
      for (let i = 0; i < 50 && (i === 0 || stands.has(race.name)); i++) race.name = newName();
      return race.name;
    },
    async off() {
      const names = { ...kept.sent };
      const days = Object.keys(names);
      if (!kept.key) return true;
      for (let i = 0; i < days.length; i += DAYS) {
        const some = days.slice(i, i + DAYS);
        const a = (await ask(URL_BOARD, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ days: some, key: kept.key }) })) as Record<string, unknown> | null;
        // What is gone is forgotten. The rest waits for his next press.
        if (a?.ok !== true) return false;
        heard = -Infinity;
        change(() => {
          for (const d of some) delete kept.sent[d];
        });
        for (const d of some) {
          gone.set(d, names[d]!);
          checked.delete(d);
        }
        take();
      }
      return true;
    },
    best: (d) => kept.best[d]?.score ?? 0,
    other: (d) => Math.max(0, ...Object.entries(kept.best).map(([x, b]) => (x === d ? 0 : b.score))),
    mine: (d, name) => kept.sent[d] === name,
    stands: () => Object.keys(kept.sent).length > 0,
    streak(d) {
      let n = 0;
      for (let t = Date.parse(`${d}T00:00:00Z`); kept.best[dateOf(new Date(t))]; t -= DAY) n++;
      return n;
    },
    keep(r) {
      if (r.score <= race.best(r.day)) return false;
      change(() => {
        if (r.score > race.best(r.day)) kept.best[r.day] = { score: r.score, wave: r.wave, splits: [...r.splits] };
      });
      now = null;
      return true;
    },
    beaten(score) {
      const { rows, players } = answer ?? { rows: [], players: 0 };
      const old = own();
      const others = players - (old ? 1 : 0);
      if (!answer || others < SOME) return null;
      const near = rows.filter((r, i) => r !== old && r.n <= i + 1);
      const front = near.filter((r) => r.score > score).length;
      // Near the top we know everybody. Further down the curve knows how many ended below.
      if (front < near.length || near.length >= others) return Math.floor((100 * (others - front)) / others);
      let below = 0;
      for (const [from, to, n] of answer.curve) below += n * Math.min(1, Math.max(0, (score - from) / (to - from)));
      return Math.min(99, Math.floor((100 * below) / others));
    },
    open(d) {
      const t = w.now().getTime();
      return d === dayOf(new Date(t)) || d === dayOf(new Date(t - DAY));
    },
  };

  /** Takes a row out of our copy of the board. Everybody behind it is 1 place better. */
  const without = (rows: RaceRow[], old: RaceRow | undefined): RaceRow[] => rows.filter((x) => x !== old).map((x) => (old && x.score < old.score ? { ...x, n: x.n - 1 } : x));
  /** Writes the checked row into our copy of the board, or takes the old one out, unless the server has told us about it already. */
  function take(): void {
    now = null;
    if (!answer) return;
    answer.all = answer.all.filter((r) => r.name !== gone.get(r.day));
    const left = answer.rows.find((r) => r.name === gone.get(day));
    if (left) {
      answer.rows = without(answer.rows, left);
      answer.players--;
    }
    const c = checked.get(day);
    if (!c) return;
    const { row, players, names } = c;
    answer.players = Math.max(answer.players, players);
    const old = answer.rows.find((x) => x.name === row.name) ?? answer.rows.find((x) => names.includes(x.name));
    if (old && old.score >= row.score && old.name === row.name) return;
    const rows = without(answer.rows, old);
    // His place is new, and the list is not: more people may stand in front of him than we know. Then everybody behind him moves too.
    // Far down the server tells only each 10th row. Such a hole is no news.
    const front = rows.filter((x) => x.score > row.score);
    const whole = (rows[front.length]?.n ?? front.length + 1) === front.length + 1 && front.every((x, i) => x.n === i + 1);
    const more = whole ? Math.max(0, row.n - 1 - front.length) : 0;
    // Place 0: behind the last row that anybody can see.
    answer.rows = row.n ? [...rows.map((x) => (x.score < row.score ? { ...x, n: x.n + 1 + more } : x)), row].sort((a, b) => b.score - a.score) : rows;
  }
  return race;
}
