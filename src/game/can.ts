// Asked before the game is loaded. So a browser without 3D never downloads it.
import type { Points } from "./raid/parts";

/** 1 word: this visitor has seen the story. The best scores and the player name stand in raid/board.ts. */
const KEY = "haus";
const SEEN = "seen";
/** 1 more word: he wants to take his time. */
const PACE = "haus.pace";
const SLOW = "slow";
/** A raid that nobody has ended yet. */
const OPEN = "haus.open";

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // a private window
  }
};
const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Then it lives as long as this page.
  }
};

/** Can this browser draw the game at all? */
export function canPlay(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/** A private window keeps nothing, and nobody wants the story 2 times in a row. */
let seen = false;
/** Has somebody seen the story on this device? Then the raid begins at once. */
export const hasSeen = (): boolean => seen || read(KEY) === SEEN;
export function remember(): void {
  seen = true;
  write(KEY, SEEN);
}

/** "Take your time": the raid waits for him between 2 waves, and it runs slower. */
export const isSlow = (): boolean => read(PACE) === SLOW;
export const keepSlow = (yes: boolean): void => write(PACE, yes ? SLOW : "");

/** The phone rings, and the browser may throw the page away. null = his points are safe. The presses stay out: a run without an end is no run for the server. */
export const keepOpen = (r: Points | null): void => write(OPEN, r ? JSON.stringify({ day: r.day, score: r.score, wave: r.wave, splits: r.splits }) : "");
export function openRun(): Points | null {
  try {
    const r = JSON.parse(read(OPEN) || "null") as Points | null;
    const fine = !!r && /^\d{4}-\d\d-\d\d$/.test(r.day) && [r.score, r.wave, ...r.splits].every((n) => Number.isFinite(n) && n >= 0);
    return fine ? r : null;
  } catch {
    return null; // Somebody has changed it by hand.
  }
}
