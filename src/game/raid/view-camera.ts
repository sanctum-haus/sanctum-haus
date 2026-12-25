// The camera of the raid. It finds the nearest place from where the whole battle fits into the free part of the screen:
// the street from x = -14 to 14, the gate, the door, the garden and all places for seats. On each screen.
import { MathUtils, Vector2 } from "three";
import type { Made } from "../make";
import { GARDEN, LOTS } from "../numbers";
import type { Insets, Shot } from "../stage";
import { VOICE } from "./data.ts";
import type { Phase } from "./types.ts";

/** A phone that is held upright looks almost along the garden path, and more from above. */
const ANGLE = { wide: { yaw: 24, pitch: 37 }, tall: { yaw: 14, pitch: 47 } } as const;
const FOV = 22;
/** Behind the first page nobody has to aim. So the camera stands low in the street: the council is tall, and The Cloud hangs over it. */
const LOW = {
  wide: { x: 2.6, y: 3.6, z: 5.5, wide: 26, high: 13, yaw: -14, pitch: 14 },
  tall: { x: 2.6, y: 3.6, z: 6, wide: 19, high: 16, yaw: -10, pitch: 16 },
} as const;
/** There it goes to and fro in front of the haus, by so many degrees to each side. speed = radians per second. */
const SWAY = { yaw: 6, speed: 0.19 } as const;

/** What must always be seen: x, y, z. */
const MUST: readonly (readonly [number, number, number])[] = [
  [-VOICE, 0, 14.2], [-VOICE, 0, 17.8], [VOICE, 0, 14.2], [VOICE, 0, 17.8], [-VOICE, 2.2, 16], [VOICE, 2.2, 16],
  // Where the blimps fly.
  [-VOICE + 2, 9, 5.4], [VOICE - 2, 9, 5.4],
  ...LOTS.flatMap(([x, z]) => [[x - 1.3, 0, z], [x + 1.3, 0, z], [x, 3.9, z]] as [number, number, number][]),
  ...GARDEN.map(([x, z]) => [x, 0.4, z] as [number, number, number]),
];

/** On a wide screen the name of the wave floats over the picture, down to this pixel. The arrows of the free places stay below it. */
const HEAD = 104;
const ARROWS: readonly (readonly [number, number, number])[] = LOTS.map(([x, z]) => [x, 1.9, z]);

export interface Eye {
  /** Call it for each picture. */
  update(dt: number, phase: Phase): void;
  /** A slight push toward a place, and back again. */
  lean(x: number, z: number, near: number, seconds: number): void;
  /** The sun comes up: the camera looks at the horizon until somebody goes on. */
  dawn(yes: boolean): void;
  /** Meters that 1 pixel shows in the middle of the battle. */
  readonly meters: number;
  /** A tall screen, such as a phone. */
  readonly tall: boolean;
  /** Size of the picture in pixels. */
  readonly size: Vector2;
  reset(): void;
  /** false = somebody else holds the camera. */
  on: boolean;
  /** The raid plays behind the first page. */
  low: boolean;
  /** Where the words of the thieves have room: the middle of the picture in meters, and how far it goes to each side. */
  readonly room: { x: number; wide: number };
}

export function createEye(made: Made): Eye {
  const { stage } = made;
  const size = new Vector2();
  const now = new Vector2();
  let free: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  let base: Shot & { meters: number } = { x: 0, z: 7, wide: 34, high: 28, meters: 0.03 };
  let wait = 0;
  let back = 0;
  let morning = false;
  let fresh = true;
  let sway = 0;

  /** The place and the distance where everything fits, in a few steps. */
  function solve(low: boolean): typeof base {
    const W = size.x;
    const H = size.y;
    if (low) {
      const s = H > W ? LOW.tall : LOW.wide;
      return { ...s, meters: Math.max(s.wide / Math.max(120, W - free.left - free.right), s.high / Math.max(120, H - free.top - free.bottom)) };
    }
    const { yaw, pitch } = H > W ? ANGLE.tall : ANGLE.wide;
    const a = MathUtils.degToRad(yaw);
    const p = MathUtils.degToRad(pitch);
    const tan = Math.tan(MathUtils.degToRad(FOV / 2));
    const [sa, ca, sp, cp] = [Math.sin(a), Math.cos(a), Math.sin(p), Math.cos(p)];
    // A little room, so that nothing touches a button.
    const freeW = Math.max(120, W - free.left - free.right);
    const freeH = Math.max(120, H - free.top - free.bottom);
    const kx = ((freeW - 12) / H) * tan;
    const ky = ((freeH - 8) / H) * tan;
    const head = H > W ? 0 : (Math.max(0, HEAD - free.top) / H) * 2 * tan;
    let cx = 0;
    let cy = 0;
    let dist = 90;
    for (let i = 0; i < 50; i++) {
      let [l, r, b, t] = [1e9, -1e9, 1e9, -1e9];
      for (const [x, y, z] of MUST) {
        const deep = dist - (x * sa * cp + y * sp + z * ca * cp);
        const h = (x * ca - z * sa - cx) / deep;
        const v = (y * cp - x * sa * sp - z * ca * sp - cy) / deep;
        l = Math.min(l, h);
        r = Math.max(r, h);
        b = Math.min(b, v);
        t = Math.max(t, v);
      }
      for (const [x, y, z] of ARROWS) t = Math.max(t, (y * cp - x * sa * sp - z * ca * sp - cy) / (dist - (x * sa * cp + y * sp + z * ca * cp)) + head);
      cx += ((l + r) / 2) * dist;
      cy += ((b + t) / 2) * dist;
      const need = Math.max((r - l) / 2 / kx, (t - b) / 2 / ky);
      dist *= 1 + (need - 1) * 0.8;
    }
    // The stage wants a place on the ground: from the middle of the picture down to y = 0.
    const y = 0;
    const s = -cy / sp;
    const x = cx * ca + s * sa;
    const z = -cx * sa + s * ca;
    // cx and cy are measured in the plane through the origin. The place on the ground lies nearer to the camera, by this much.
    const near = s * cp;
    const meters = (2 * tan * (dist - near)) / H;
    return { x, y, z, yaw, pitch, wide: freeW * meters, high: freeH * meters, meters };
  }
  const go = (s: Shot, seconds: number) => stage.look(s, seconds);

  return {
    size,
    on: true,
    low: false,
    get room() {
      return this.low ? { x: base.x, wide: (size.x * base.meters) / 2 } : { x: 0, wide: VOICE };
    },
    get meters() {
      return base.meters;
    },
    get tall() {
      return size.y > size.x;
    },
    update(dt, phase) {
      if (!this.on) return;
      stage.renderer.getSize(now);
      wait -= dt;
      const other = now.x !== size.x || now.y !== size.y;
      // The buttons ask the browser where they are: 2 times per second is enough.
      if (fresh || other || wait <= 0) {
        wait = 0.5;
        const i = made.room?.() ?? free;
        if (fresh || other || Math.abs(i.top - free.top) + Math.abs(i.bottom - free.bottom) + Math.abs(i.left - free.left) + Math.abs(i.right - free.right) > 3) {
          size.copy(now);
          free = { ...i };
          stage.setInsets(free);
          base = solve(this.low);
          if (!morning) go(base, fresh || other ? 0 : 0.5);
          fresh = false;
        }
      }
      if (back > 0 && (back -= dt) <= 0) go(base, 0.9);
      if (morning && phase !== "pick") this.dawn(false);
      if (!this.low || morning || back > 0 || made.calm) return;
      sway += dt;
      go({ ...base, yaw: base.yaw! + Math.sin(sway * SWAY.speed) * SWAY.yaw }, 0);
    },
    lean(x, z, near, seconds) {
      if (!this.on || this.low || morning || made.calm) return;
      const k = 1 - near;
      go({ ...base, x: base.x + (x - base.x) * k, z: base.z + (z - base.z) * k, wide: base.wide * near, high: base.high * near }, 0.7);
      back = seconds;
    },
    dawn(yes) {
      if (!this.on || morning === yes) return;
      morning = yes;
      back = 0;
      if (yes) go(size.y > size.x ? { x: 1, z: 1, wide: 27, high: 40, yaw: 38, pitch: 17 } : { x: 0, z: 0, wide: 46, high: 28, yaw: 42, pitch: 14 }, 2.2);
      else {
        go(base, 1.1);
        // Behind the first page it begins to move again when it has arrived.
        if (this.low) back = 1.1;
        sway = 0;
      }
    },
    reset() {
      morning = false;
      back = 0;
      sway = 0;
      fresh = true;
      this.low = false;
    },
  };
}
