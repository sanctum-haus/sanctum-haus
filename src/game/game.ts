// What every part of the game gets: the stage, the cast, the sound, the words and the time.
import { Vector3 } from "three";
import type { Cast } from "./actors";
import type { GameAudio, Sfx } from "./audio";
import type { Clock } from "./clock";
import type { Fx } from "./fx";
import type { Hud } from "./hud";
import type { InputEvents } from "./input";
import type { Lawn } from "./lawn";
import type { SeatId } from "./numbers";
import type { Shouts } from "./shout";
import type { Shot, Stage } from "./stage";
import type { World } from "./world";

export interface Game {
  world: World;
  stage: Stage;
  fx: Fx;
  shouts: Shouts;
  lawn: Lawn;
  cast: Cast;
  hud: Hud;
  audio: GameAudio;
  clock: Clock;
  /** A line from the table of words. {n} in the text is replaced by the values. */
  w(key: string, values?: Record<string, string | number>): string;
  /** A sound that comes from a place in the picture. With the sound off, some of them are a word there. word "" = not this time. */
  sfx(name: Sfx, at?: { x: number; z: number } | null, o?: { gain?: number; pitch?: number; word?: "" }): void;
  /** A photograph of a seat, for its card. */
  icon(seat: SeatId): HTMLCanvasElement;
  /** Less movement, more time. */
  calm: boolean;
  /** Held upright: the layout for the thumb. */
  phone: boolean;
  /** Who listens to fingers and keys now. */
  on: Partial<InputEvents>;
  /** The camera goes to its place, in so many seconds. */
  shot(name: "play", seconds?: number): void;
}

/** Where the camera stands while you play. With a phone held upright it looks almost along the garden path: so the whole
 *  base fits, and the haus is not in the way. */
export const playShot = (phone: boolean): Shot =>
  phone ? { x: 1.2, z: 5.2, wide: 27, high: 30, yaw: 14, pitch: 44 } : { x: 3.4, z: 7.2, wide: 35, high: 27 };
/** The angle for a word in the snow, so that you can read it from there. */
export function snowTurn(phone: boolean): number {
  return (-(playShot(phone).yaw ?? 45) * Math.PI) / 180;
}

/** -1 = left edge of the picture, 1 = right edge. For the sound. */
export function panOf(g: Pick<Game, "stage">, at: { x: number; z: number } | null | undefined, width: number): number {
  if (!at) return 0;
  const p = g.stage.toScreen(new Vector3(at.x, 1, at.z));
  return Math.max(-0.85, Math.min(0.85, (p.x / width) * 2 - 1));
}
