// A run as a short text: the seed and what the player has pressed. The server and each browser can play it again,
// so nobody has to believe a score. 1 press is 2 to 6 bytes.
import { LOTS, SEATS } from "../numbers.ts";
import { LONGEST } from "./data.ts";
import { Raid } from "./sim.ts";
import { TICKS, type Cmd } from "./types.ts";

const OPS = ["no", "wipe", "take", "build", "up", "rip", "vote", "call", "pick", "rent", "cancel", "jar", "pet", "stop", "more"] as const;
/** Nobody presses more, and nobody plays longer. */
export const MOST = { bytes: 60_000, presses: 16_000, ticks: LONGEST * TICKS } as const;

/** The rules count in steps of 10 cm. The picture must round a press BEFORE it goes into the rules. */
export const round = (v: number): number => Math.round(Math.max(-25, Math.min(25, v)) * 10) / 10;

export class Recorder {
  private bytes: number[] = [];
  private last = 0;
  count = 0;

  add(tick: number, c: Cmd): void {
    const gap = tick - this.last;
    this.last = tick;
    this.count++;
    const op = OPS.indexOf(c.k);
    this.bytes.push((op << 4) | Math.min(15, gap));
    if (gap >= 15) this.number(gap - 15);
    if (c.k === "no" || c.k === "wipe") {
      const p = (Math.round(c.x * 10) + 256) * 512 + (Math.round(c.z * 10) + 256);
      this.bytes.push((p >> 16) & 255, (p >> 8) & 255, p & 255);
      if (c.k === "no") this.number(c.id);
    } else if (c.k === "take" || c.k === "pick") this.bytes.push(c.i);
    else if (c.k === "build") this.bytes.push((SEATS.indexOf(c.seat) << 4) | c.lot);
    else if (c.k === "up" || c.k === "rip") this.bytes.push(SEATS.indexOf(c.seat));
  }
  private number(n: number): void {
    while (n > 127) {
      this.bytes.push((n & 127) | 128);
      n >>= 7;
    }
    this.bytes.push(n);
  }
  text(): string {
    let s = "";
    for (const b of this.bytes) s += String.fromCharCode(b);
    return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  }
}

export interface Press {
  tick: number;
  c: Cmd;
}
/** The other way round. It throws when somebody has written this text by hand. */
export function read(text: string): Press[] {
  if (text.length > (MOST.bytes * 4) / 3 || !/^[\w-]*$/.test(text)) throw new Error("no run");
  const raw = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const list: Press[] = [];
  let i = 0;
  let tick = 0;
  const byte = (): number => {
    if (i >= raw.length) throw new Error("too short");
    return raw.charCodeAt(i++);
  };
  const number = (): number => {
    let n = 0;
    for (let at = 0; at < 28; at += 7) {
      const b = byte();
      n |= (b & 127) << at;
      if (b < 128) return n;
    }
    throw new Error("too big");
  };
  const seat = (n: number) => {
    const s = SEATS[n];
    if (!s) throw new Error("no seat");
    return s;
  };
  while (i < raw.length) {
    const b = byte();
    const k = OPS[b >> 4];
    if (!k || list.length >= MOST.presses) throw new Error("no press");
    tick += (b & 15) === 15 ? 15 + number() : b & 15;
    if (tick > MOST.ticks) throw new Error("too long");
    let c: Cmd;
    if (k === "no" || k === "wipe") {
      const p = byte() * 65536 + byte() * 256 + byte();
      const x = (Math.floor(p / 512) - 256) / 10;
      const z = ((p % 512) - 256) / 10;
      c = k === "no" ? { k, x, z, id: number() } : { k, x, z };
    } else if (k === "take" || k === "pick") c = { k, i: byte() };
    else if (k === "build") {
      const n = byte();
      if ((n & 15) >= LOTS.length) throw new Error("no lot");
      c = { k, seat: seat(n >> 4), lot: n & 15 };
    } else if (k === "up" || k === "rip") c = { k, seat: seat(byte()) };
    else c = { k } as Cmd;
    list.push({ tick, c });
  }
  return list;
}

/** Plays a run to its end, without a picture. Same seed, same text: same score, on each machine. */
export function play(seed: number, run: string | Press[]): Raid {
  const list = typeof run === "string" ? read(run) : run;
  const g = new Raid(seed, true);
  for (const { tick, c } of list) {
    // While 3 cards lie there the clock stands still: a press of later never comes.
    while (g.tick < tick && !g.over && g.phase !== "pick") g.step();
    if (g.tick !== tick || !g.do(c)) throw new Error("this did not happen");
  }
  while (!g.over && g.phase !== "pick" && g.tick < MOST.ticks) g.step();
  return g;
}
