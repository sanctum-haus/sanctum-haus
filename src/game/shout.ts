// Words that fly. In this game a word is the only thing that anybody ever throws.
import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from "three";
import { lerp } from "./kit";

type ShoutLook = "yours" | "theirs" | "ask";
interface Throw {
  /** Height of the letters in meters. */
  size: number;
  seconds: number;
  /** It lands. */
  hit(at: Vector3): void;
  /** After that it stands there for so many seconds. Then it falls into the snow, and there it stays. */
  hold: number;
}
export interface Shouts {
  group: Group;
  /** Your word flies to something, also when that thing moves. */
  throw(text: string, from: Vector3, to: () => Vector3 | null, o: Throw): void;
  /** A word goes up over a place and melts. */
  rise(text: string, at: Vector3, look: ShoutLook, size: number, seconds: number): void;
  update(dt: number): void;
  clear(): void;
}

const INK: Record<ShoutLook, [fill: string, edge: string, power: number]> = {
  yours: ["#58f7e4", "#04302f", 1.2],
  theirs: ["#ff5164", "#3a0410", 1.2],
  ask: ["#ffffff", "#1c2340", 1.05],
};

export function createShouts(
  /** Writes your word into the snow. */
  press: (text: string, x: number, z: number, size: number) => void,
  /** Less movement: a word does not fly, it stands on its target until it lands. */
  calm = false,
): Shouts {
  const group = new Group();
  const pictures = new Map<string, { map: CanvasTexture; ratio: number }>();
  function picture(text: string, look: ShoutLook) {
    const key = look + text;
    let p = pictures.get(key);
    if (p) return p;
    const c = document.createElement("canvas");
    const g = c.getContext("2d")!;
    const font = '900 84px "Avenir Next", system-ui, sans-serif';
    g.font = font;
    c.width = Math.min(1024, Math.ceil(g.measureText(text).width) + 44);
    c.height = 116;
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    const [fill, edge] = INK[look];
    g.strokeStyle = edge;
    g.lineWidth = 20;
    g.strokeText(text, c.width / 2, 61, c.width - 26);
    g.fillStyle = fill;
    g.fillText(text, c.width / 2, 61, c.width - 26);
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    p = { map, ratio: c.width / c.height };
    pictures.set(key, p);
    return p;
  }

  interface Word {
    s: Sprite;
    on: boolean;
    text: string;
    from: Vector3;
    to: (() => Vector3 | null) | null;
    end: Vector3;
    t: number;
    seconds: number;
    size: number;
    ratio: number;
    tilt: number;
    hit?: (at: Vector3) => void;
    hold: number;
    landed: boolean;
  }
  const words: Word[] = [];
  function take(text: string, look: ShoutLook, from: Vector3, size: number, seconds: number): Word {
    let w = words.find((x) => !x.on);
    if (!w) {
      // 48 words at once are enough for every argument. After that the oldest one goes.
      if (words.length < 48) {
        const s = new Sprite(new SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
        s.renderOrder = 20;
        group.add(s);
        w = { s, on: false, text, from: new Vector3(), to: null, end: new Vector3(), t: 0, seconds, size, ratio: 1, tilt: 0, hold: 0, landed: false };
        words.push(w);
      } else w = words.reduce((a, b) => (a.t / a.seconds > b.t / b.seconds ? a : b));
    }
    const p = picture(text, look);
    Object.assign(w, { on: true, text, to: null, t: 0, seconds, size, ratio: p.ratio, tilt: (Math.random() - 0.5) * 0.3, hit: undefined, hold: 0, landed: false });
    w.from.copy(from);
    w.end.copy(from);
    w.s.material.map = p.map;
    w.s.material.color.setScalar(INK[look][2]);
    w.s.material.needsUpdate = true;
    w.s.visible = true;
    return w;
  }

  const pos = new Vector3();
  return {
    group,
    throw(text, from, to, { size, seconds, ...more }) {
      Object.assign(take(text, "yours", from, size, seconds), more, { to });
    },
    rise(text, at, look, size, seconds) {
      take(text, look, at, size, seconds);
    },
    update(dt) {
      for (const w of words) {
        if (!w.on) continue;
        w.t += dt;
        const k = Math.min(1, w.t / w.seconds);
        let size = w.size;
        if (w.to) {
          const goal = w.to();
          if (goal) w.end.copy(goal);
          if (calm) pos.copy(w.end);
          else {
            pos.lerpVectors(w.from, w.end, k);
            // It grows out of the mouth, and it gets big right before it hits.
            size *= Math.min(1, 0.25 + k * 4) * (1 + 0.35 * k * k);
          }
          w.s.material.opacity = 1;
          w.s.material.rotation = w.tilt * (1 - k);
        } else {
          pos.copy(w.from);
          pos.y += (1 - (1 - k) * (1 - k)) * 2.1;
          pos.x += Math.sin(k * 4.2 + w.tilt * 20) * 0.45;
          pos.z -= Math.sin(k * 4.2 + w.tilt * 20) * 0.45;
          size *= k < 0.16 ? lerp(0.4, 1.18, k / 0.16) : 1 + 0.18 * Math.max(0, 1 - (k - 0.16) * 6);
          w.s.material.opacity = k < 0.62 ? 1 : 1 - (k - 0.62) / 0.38;
          w.s.material.rotation = w.tilt * 0.6;
        }
        w.s.position.copy(pos);
        // A heavy word gets flat when it lands, and wobbles.
        const flat = w.landed ? 1 - 0.34 * Math.exp(-(w.t - w.seconds) * 5) * Math.cos((w.t - w.seconds) * 22) : 1;
        w.s.scale.set((size * 1.38 * w.ratio) / Math.sqrt(flat), size * 1.38 * flat, 1);
        if (k < 1) continue;
        if (!w.landed) {
          w.landed = true;
          if (w.to) w.hit?.(w.end);
        }
        if (w.t < w.seconds + w.hold) {
          w.s.material.opacity = Math.min(1, (w.seconds + w.hold - w.t) * 5);
          continue;
        }
        w.on = false;
        w.s.visible = false;
        if (!w.to) continue;
        // It bounces off and falls into the snow, a little before its target.
        const back = 0.16 + Math.random() * 0.4;
        const x = lerp(w.end.x, w.from.x, back) + (Math.random() - 0.5) * 2.6;
        const z = lerp(w.end.z, w.from.z, back) + (Math.random() - 0.5) * 2.6;
        press(w.text, x, z, w.size * 1.7);
      }
    },
    clear() {
      for (const w of words) {
        w.on = false;
        w.s.visible = false;
      }
    },
  };
}
