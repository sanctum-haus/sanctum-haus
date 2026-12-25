// A dare is a link: "here is my score on this raid, beat it". Everything stands in the link itself, no server knows about it.
// It is short enough for a text message, and it holds only numbers. Whoever writes a link by hand can claim another score, and
// no more than that: the name is still 1 of ours, the raid is still a real one, and the board believes no link.
import { ANIMALS, LOOKS } from "./words.ts";
import { newName, parseName } from "./callsign.ts";
import type { Dare, Result } from "./parts";
import { dateOf, dayOf, hash, seedOf } from "./rng.ts";

const KEY = "#beat=";
/** The way of writing. A new way gets a new number, and the old links go on working. */
const WAY = 1;
const DAY = 86_400_000;
const DAY_0 = Date.parse("2026-12-01T00:00:00Z");
/** The whole link stays below 200 letters. */
const LETTERS = 199;
const MOST_SPLITS = 60;
/** The best raids end at about 3 million. */
const MOST_SCORE = 10_000_000;

const write = (b: number[]): string => btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
/** 2 bytes. They find a link that somebody has cut in the middle. */
const sum = (b: readonly number[]): number => hash(b.join()) & 0xffff;
function number(b: number[], n: number): void {
  for (; n > 127; n = Math.floor(n / 128)) b.push((n % 128) + 128);
  b.push(n);
}
/** Points can go down too: somebody was rude to grandma. Even numbers go up, odd ones go down. */
const fold = (n: number): number => (n < 0 ? -2 * n - 1 : 2 * n);
const open = (n: number): number => (n % 2 ? -(n + 1) / 2 : n / 2);

export function dareLink(r: Pick<Result, "day" | "seed" | "score" | "splits">, name: string, home: string = location.origin): string {
  const c = parseName(name) ?? parseName(newName())!;
  const day = Math.round((Date.parse(`${r.day}T00:00:00Z`) - DAY_0) / DAY);
  const head = [WAY, (c.look << 4) | c.animal, c.number, day >> 8, day & 255, r.seed >>> 24, (r.seed >>> 16) & 255, (r.seed >>> 8) & 255, r.seed & 255];
  number(head, r.score);
  const front = `${home}/${KEY}`;
  // A very long run loses its last splits, not its score.
  for (let n = Math.min(r.splits.length, MOST_SPLITS); ; n--) {
    const b = [...head, n];
    for (let i = 0; i < n; i++) number(b, fold(r.splits[i]! - (r.splits[i - 1] ?? 0)));
    const s = sum(b);
    const link = front + write([...b, s >> 8, s & 255]);
    if (link.length <= LETTERS || n === 0) return link;
  }
}

/** The part of the address behind the "#". null when it is not a dare, or when anything in it is not exactly right. */
export function readDare(text: string, now: Date = new Date()): Dare | null {
  if (!text.startsWith(KEY) || text.length > LETTERS || !/^[\w-]+$/.test(text.slice(KEY.length))) return null;
  try {
    const b = Array.from(atob(text.slice(KEY.length).replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
    const s = b.pop()! + 256 * b.pop()!;
    if (s !== sum(b) || b[0] !== WAY) return null;
    let i = 1;
    const next = (): number => {
      if (i >= b.length) throw new Error("too short");
      return b[i++]!;
    };
    const long = (): number => {
      let n = 0;
      for (let k = 1; k <= 128 ** 4; k *= 128) {
        const v = next();
        n += (v & 127) * k;
        if (v < 128) return n;
      }
      throw new Error("too big");
    };
    const who = next();
    const name = `${LOOKS[who >> 4]} ${ANIMALS[who & 15]} ${next()}`;
    const day = dateOf(new Date(DAY_0 + (next() * 256 + next()) * DAY));
    const seed = (((next() << 24) | (next() << 16) | (next() << 8) | next()) >>> 0);
    const score = long();
    const splits: number[] = [];
    const n = next();
    for (let k = 0; k < n; k++) splits.push((splits.at(-1) ?? 0) + open(long()));
    // A raid of tomorrow, or a raid that never was: nobody can win that race.
    if (i !== b.length || !parseName(name) || day > dayOf(now) || seed !== seedOf(day)) return null;
    if (score < 1 || score > MOST_SCORE || n > MOST_SPLITS || splits.some((v) => v < 0 || v > MOST_SCORE)) return null;
    return { name, day, seed, score, splits };
  } catch {
    return null;
  }
}

/** shared = the phone has shown its own window. copied = it is in the clipboard. show = he must copy it himself. no = he has changed his mind. */
export type Shared = "shared" | "copied" | "show" | "no";
/** Can this phone send a picture? Without a real one it asks with an empty one. */
export const takesPictures = (file: File = new File([""], "a.png", { type: "image/png" })): boolean => typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
/** Does the dare go on after the end card? The raid of tonight: until he has won. The raid of another day: only when he plays it again. */
export const goesOn = (old: boolean, won: boolean, again: boolean): boolean => (old ? again : !won);

export async function share(url: string, text: string, photo: File | null = null): Promise<Shared> {
  // Some apps take only the picture and its text. So the link stands in the text then: without the link nobody can play the same raid.
  const ways: ShareData[] = [...(photo && takesPictures(photo) ? [{ files: [photo], text: `${text} ${url}` }] : []), { text, url }];
  if (typeof navigator.share === "function") {
    for (const way of ways) {
      try {
        await navigator.share(way);
        return "shared";
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return "no";
      }
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return "copied";
  } catch {
    return "show";
  }
}
