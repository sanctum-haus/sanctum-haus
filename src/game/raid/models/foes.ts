// Everybody who comes in the raid. Theirs are candy white, red and pink. Friends are warm and teal.
// All of them look along +z. Each kind has 1 clear outline, so that you know it at 14 pixels per meter.
import { Color, type Group, Vector3 } from "three";
import { CANDY, clamp, lerp, mix, noise, type Paint, PALETTE, rng, type Shape } from "../../kit";
import { harvester, termsMonster } from "../../models/enemies";
import type { Speak, UnitPose } from "../parts";
import { Build, type Eye, Signs, swing, turn } from "./puppet";

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const INK = 0x1b1d33;
const SKIN = 0xf0bf9c;
const TAU = Math.PI * 2;
const QUARTER = Math.PI / 2;
/** How dark the paint gets in its corners. */
const soft =
  (a: number, b: number, k = 0.5, size = 3): Paint =>
  (p) =>
    mix(a, b, noise(p.x * size + 3, p.y * size + p.z * size) * k);

export function paintSigns(w: Speak): Signs {
  const s = new Signs();
  s.add("blimp", { text: w("sign.blimp"), w: 512, h: 190 });
  s.add("bill", { text: w("sign.bill"), w: 480, h: 104, italic: true });
  s.add("bill_long", { text: w("sign.bill"), w: 256, h: 180, color: "#e22a3a" });
  s.add("agree", { text: w("s.agree"), w: 256, h: 110, color: "#3a0410" });
  s.add("terms", { text: w("sign.terms"), w: 440, h: 60, color: "#1b1d33" });
  s.add("harvester", { text: w("sign.harvester"), w: 400, h: 110, color: "#ffffff" });
  s.add("hike", { text: w("sign.hike"), w: 230, h: 110 });
  for (const n of ["1", "2", "3"]) s.add(`tag${n}`, { text: w(`sign.tag${n}`), w: 170, h: 100 });
  s.add("hello", {
    text: "", w: 256, h: 176,
    draw(x) {
      x.fillStyle = "#e22a3a";
      x.beginPath();
      x.roundRect(0, 0, 256, 176, 22);
      x.fill();
      x.fillStyle = "#ffffff";
      x.fillRect(0, 62, 256, 92);
      x.textAlign = "center";
      x.font = '800 38px "Avenir Next", system-ui, sans-serif';
      x.fillText(w("sign.hello"), 128, 46, 236);
      x.fillStyle = "#1b1d33";
      x.font = 'italic 800 50px "Bradley Hand", "Segoe Print", "Comic Sans MS", cursive';
      x.fillText(w("sign.name"), 128, 126, 232);
    },
  });
  // Small print that nobody reads, for each paper of theirs.
  s.add("print", {
    text: "", w: 200, h: 256,
    draw(x, wide, high) {
      const r = rng(5);
      x.fillStyle = "rgba(60,58,100,0.75)";
      for (let y = 14; y < high - 10; y += r() < 0.2 ? 24 : 13)
        for (let q = 12, end = r() < 0.2 ? 90 : wide - 14; q < end; ) {
          const l = 12 + r() * 34;
          x.fillRect(q, y, Math.min(l, end - q), 5);
          q += l + 8;
        }
    },
  });
  // The mark of the company, on everything that it owns.
  s.add("mark", {
    text: "", w: 128, h: 128,
    draw(x) {
      x.fillStyle = "#e22a3a";
      x.beginPath();
      x.arc(64, 64, 63, 0, TAU);
      x.fill();
      x.strokeStyle = x.fillStyle = "#ffffff";
      x.lineWidth = 9;
      x.beginPath();
      x.arc(64, 64, 50, 0, TAU);
      x.stroke();
      x.font = '800 76px "Avenir Next", "Segoe UI", system-ui, sans-serif';
      x.textAlign = "center";
      x.fillText("R", 65, 91);
    },
  });
  return s;
}

/** What a big one can do. */
export interface Figure {
  height: number;
  radius: number;
  /** way = the angle in which it goes. It writes its places into its groups, and its color into `color`.
   *  dt = 1 means: be there at once. That is the first picture of somebody who comes out of the stock. */
  update(t: number, dt: number, p: UnitPose, way: number, color: Color): void;
  /** The group with the weak spot. */
  weak?: Group;
}
/** What one of a crowd remembers between 2 pictures. */
export interface Walker {
  /** Meters that it has gone. */
  way: number;
  /** Where it looks now. */
  yaw: number;
  /** 0 to 1: how much it runs away, and how awake it is. They change softly. */
  flee: number;
  awake: number;
  /** A number of its own, 0 to 1. */
  own: number;
}
export interface Walk {
  height: number;
  radius: number;
  update(t: number, p: UnitPose, me: Walker, eye: Eye, way: number): void;
}

// ---------------------------------------------------------------- shapes that many of them use

/** A wheel that looks to the side of x. Red and white, so that you see it turn. n = its corners. */
function wheel(s: Shape, x: number, r: number, w: number, tire = INK, rim = 0xf6f3ff, hub: number = CANDY.red, n = 14): void {
  const g = Math.sign(x) || 1;
  s.at(x - (g * w) / 2, 0, 0, 0, 0, -g * QUARTER);
  s.cyl(r, r, w, n, tire);
  // From above you look into the other side of it.
  s.at(0, 0.01, 0, 0, Math.PI).cyl(r, r * 0.55, 0.05, n, tire).end();
  s.at(0, w, 0).cyl(r * 0.7, r * 0.64, 0.03, n - 2, rim).end();
  for (let i = 0; i < 3; i++) s.at(0, w + 0.02, 0, (i / 3) * TAU).at(r * 0.32, 0, 0).box(r * 0.5, 0.03, r * 0.22, hub, { c: 0 }).end().end();
  s.end();
}
/** A line that goes up at both ends. bend = 0 is a very straight smile. */
function smile(s: Shape, w: number, bend: number, z: number, r: number, color: number, n = 8): void {
  const pts: Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const k = (i / n) * 2 - 1;
    pts.push(V((k * w) / 2, k * k * bend, z - k * k * w * 0.06));
  }
  s.tube(pts, r, color, 5);
}
/** A round thing that looks at you: an eye with a big pupil and a light in it. */
function eye(s: Shape, x: number, y: number, z: number, r: number, look: [number, number] = [0, 0], rows = 6): void {
  s.at(x, y, z).blob(r, r * 1.08, r * 0.72, 0xffffff, 0, 1, rows, rows + 3).end();
  s.at(x + look[0] * r, y + look[1] * r, z + r * 0.52, 0, QUARTER).cyl(r * 0.56, r * 0.42, r * 0.26, 9, 0x0d0e20).end();
  s.glow(1.6).at(x + look[0] * r - r * 0.2, y + look[1] * r + r * 0.22, z + r * 0.8, 0, QUARTER).cyl(r * 0.16, r * 0.14, 0.012, 6, 0xffffff).end().glow(0);
}
/** A label with a corner cut and a hole. It hangs from its string at 0, 0. */
function label(s: Shape, w: number, h: number, color = 0xffffff): void {
  s.prism([[-0.1, 0], [0.1, 0], [w / 2, -0.24], [w / 2, -0.24 - h], [-w / 2, -0.24 - h], [-w / 2, -0.24]], 0.07, CANDY.red, color);
  s.at(0, -0.13, 0, 0, QUARTER).at(0, -0.045, 0).cyl(0.045, 0.045, 0.09, 8, INK).end().end();
}
const lathe = (s: Shape, x: number, y: number, z: number, profile: [number, number][], n: number, paint: Paint) => s.at(x, y, z).lathe(profile, n, paint, true).end();

// ---------------------------------------------------------------- the crowds

/** Rolls like a wheel, but the eyes always stay on top. It always shows you its face: from the edge, nobody knows a cookie. */
export function cookie(b: Build): Walk {
  const R = 0.53;
  const all = b.joint(b.rig);
  const disc = b.part(all, [0, R, 0], (s) => {
    // 3 bites of a round mouth.
    const bites = [0.72, 1.12, 1.5].map((a) => ({ x: Math.cos(a) * R * 1.02, y: Math.sin(a) * R * 1.02, r: 0.17 }));
    const at = (a: number): [number, boolean] => {
      let r = R;
      for (const q of bites) {
        const d = Math.cos(a) * q.x + Math.sin(a) * q.y;
        const k = d * d - q.x * q.x - q.y * q.y + q.r * q.r;
        if (d > 0 && k > 0) r = Math.min(r, d - Math.sqrt(k));
      }
      return [r, r < R];
    };
    const angles: number[] = [];
    for (let i = 0; i < 9; i++) angles.push(0.4 + (i / 9) * 1.42);
    for (let i = 0; i < 14; i++) angles.push(1.84 + (i / 14) * (TAU - 1.44));
    const D = 0.15;
    const dough: Paint = (p) => mix(0xe2a45a, 0xbd7a38, noise(p.x * 6 + 4, p.y * 6) * 0.9);
    const ring = (k: number, z: number) => angles.map((a) => V(Math.cos(a) * at(a)[0] * k, Math.sin(a) * at(a)[0] * k, z));
    const [front, wide, back] = [ring(0.86, D), ring(1, D * 0.45), ring(0.98, -D)];
    const middle = V(0, 0, 0);
    angles.forEach((a, i) => {
      const j = (i + 1) % angles.length;
      const crumb = at(a)[1] || at(angles[j]!)[1];
      s.tri(V(0, 0, D + 0.03), front[i]!, front[j]!, dough);
      s.face([front[i]!, front[j]!, wide[j]!, wide[i]!], middle, crumb ? 0xf6d9a4 : 0xc98744);
      s.face([wide[i]!, wide[j]!, back[j]!, back[i]!], middle, crumb ? 0xf0cb8e : 0x9c5f2b);
    });
    s.at(0, 0, -D, 0, -QUARTER).cyl(R * 0.98, 0.001, 0.02, 12, 0x9c5f2b).end();
    // Chocolate, never under the eyes for long: it turns.
    for (const [x, y, r] of [[-0.3, 0.17, 0.095], [-0.02, -0.33, 0.1], [0.32, -0.17, 0.085], [-0.29, -0.18, 0.075], [0.05, 0.3, 0.07], [0.12, -0.02, 0.09]] as const)
      s.at(x, y, D - 0.02, 0, QUARTER, x * 9).cyl(r, r * 0.6, 0.075, 6, 0x4a2415).end();
  });
  const face = b.part(all, [0, R + 0.06, 0.22], (s) => {
    for (const g of [-1, 1]) {
      s.at(g * 0.165, 0.05, 0).blob(0.165, 0.18, 0.12, 0xffffff, 0, 1, 5, 9).end();
      s.at(g * 0.165 + g * -0.035, 0.03, 0.085, 0, QUARTER).cyl(0.092, 0.07, 0.045, 8, 0x0d0e20).end();
    }
    s.at(0, -0.17, 0).prism([[-0.12, 0.02], [-0.07, -0.06], [0, -0.085], [0.07, -0.06], [0.12, 0.02]], 0.05, 0x5d1522).end();
  });
  const lids = b.part(face, [0, 0.05, 0], (s) => {
    for (const g of [-1, 1]) s.at(g * 0.165, 0, 0).lathe([[0.185, -0.02], [0.17, 0.09], [0.1, 0.18], [0.001, 0.215]], 10, 0xbd7a38, true).end();
  });
  return {
    height: 1.35,
    radius: 0.55,
    update(t, p, me, view, way) {
      const { rig } = b;
      const side = Math.sin(way - view.yaw) < -0.15 ? -1 : 1;
      rig.rotation.y = view.half(way, 0.5);
      const hop = me.way * 2.1 + me.own * TAU;
      const up = Math.abs(Math.sin(hop));
      const v = Math.min(1, p.speed) * me.awake;
      all.position.y = up * 0.42 * v + Math.sin(t * 3 + me.own * 9) * 0.01;
      const flat = (1 - up) ** 3 * 0.22 * v;
      all.scale.set(1 + flat * 0.6, 1 - flat, 1);
      all.rotation.set(-0.36 - (1 - me.awake) * 0.5, 0, Math.sin(hop * 0.5) * 0.1 * v);
      disc.rotation.z = -side * (me.way / R) * 0.8 + me.own * TAU;
      face.position.x = side * 0.05 * v;
      face.rotation.z = -side * 0.12 * v;
      lids.scale.y = lerp(1, 0.02, me.awake);
      lids.visible = me.awake < 0.98;
      lids.rotation.x = 0.7;
    },
  };
}

/** 1 big eye on 4 small wheels. The more it knows, the happier it is. */
export function tracker(b: Build): Walk {
  const R = 0.46;
  const lean = b.joint(b.rig);
  b.part(lean, [0, 0, 0], (s) => {
    s.at(0, 0.2, 0).box(0.56, 0.24, 0.98, CANDY.red, { c: 0.09 }).end();
    s.at(0, 0.36, 0.42).box(0.62, 0.1, 0.22, 0xf6f3ff, { c: 0.04 }).end();
    s.at(0, 0.43, 0).cyl(0.26, 0.32, 0.12, 12, INK).end();
  }, { ao: 0.6 });
  const axles = [0.33, -0.33].map((z) => b.part(lean, [0, 0.23, z], (s) => [-1, 1].forEach((g) => wheel(s, g * 0.4, 0.23, 0.17, INK, 0xf6f3ff, CANDY.red, 9))));
  const look = b.joint(lean, 0, 0.94, 0);
  const ball = b.part(look, [0, 0, 0], (s) => {
    s.blob(R, R, R, (p) => mix(0xffffff, 0xffc2cc, clamp((0.1 - p.z) * 1.2)), 0, 1, 8, 12);
    s.at(0, 0, 0.36, 0, QUARTER).cyl(0.29, 0.215, 0.115, 14, CANDY.red).end();
    s.at(0, 0, 0.47, 0, QUARTER).cyl(0.15, 0.14, 0.025, 12, 0x0d0e20).end();
    s.glow(1.8).at(-0.07, 0.075, 0.495, 0, QUARTER).cyl(0.05, 0.045, 0.012, 7, 0xffffff).end().glow(0);
  });
  // 2 lids like the halves of a ball. Red, so that the eye has a cap from above and from behind.
  const half = (s: Shape, g: number, r: number, color: number) => s.at(0, 0, 0, 0, 0, 0, [1, g, 1]).lathe([[r, -0.02], [r * 0.95, r * 0.34], [r * 0.75, r * 0.68], [r * 0.38, r * 0.93], [0.001, r]], 11, color, true).end();
  const lid = b.part(look, [0, 0, 0], (s) => half(s, 1, R + 0.115, CANDY.red));
  const under = b.part(look, [0, 0, 0], (s) => half(s, -1, R + 0.08, CANDY.pink));
  const antenna = b.part(lean, [0, 0.42, -0.42], (s) => {
    s.tube([V(0, 0, 0), V(0, 0.5, -0.13), V(0, 1.12, -0.16)], 0.032, 0xd5dcf0, 5);
    s.glow(1.6).at(0, 1.18, -0.16).blob(0.12, 0.12, 0.12, CANDY.red, 0, 1, 5, 8).end().glow(0);
  });
  const go = new Vector3();
  return {
    height: 1.75,
    radius: 0.6,
    update(t, p, me, view, way) {
      const { rig } = b;
      rig.rotation.y = me.yaw;
      const v = Math.min(1, p.speed) * me.awake;
      lean.position.y = Math.abs(Math.sin(me.way * 3.1)) * 0.035 * v;
      lean.rotation.x = lerp(0.04 * v, 0.34, me.flee * me.awake) + Math.sin(t * 9 + me.own * 7) * 0.02 * v;
      lean.rotation.z = Math.sin(t * 5 + me.own * 20) * 0.05 * v;
      for (const a of axles) a.rotation.x = me.way / 0.23;
      // The eye looks where it goes, but always a little to you: from behind, an eye is only a white ball.
      go.set(Math.sin(way), -0.12, Math.cos(way)).addScaledVector(view.to, 1.05 + me.flee * 0.8).normalize();
      const nervous = Math.sin(t * 1.7 + me.own * 30) > 0.9 ? 0.35 : 0;
      look.rotation.y = turn(Math.atan2(go.x, go.z) - me.yaw) + nervous;
      const high = Math.asin(clamp(go.y, -1, 1));
      ball.rotation.x = -high;
      const blink = (t * 0.31 + me.own) % 1 > 0.96 ? 1 : 0;
      lid.rotation.x = lerp(0.15, lerp(-1.02, -0.82, me.flee) - high, me.awake) + blink * 0.9;
      under.rotation.x = lerp(1.25, 0.5, me.flee) - high;
      antenna.rotation.x = -0.1 * v - 0.5 * me.flee * me.awake + (1 - me.awake) * 1.1 + Math.sin(t * 11 + me.own * 5) * 0.07 * v;
      antenna.rotation.z = Math.sin(t * 7.3 + me.own * 11) * 0.1 * v;
    },
  };
}

/** Somebody has ticked it for you. */
export function box(b: Build): Walk {
  const body = b.joint(b.rig, 0, 0.42, 0);
  b.part(body, [0, 0, 0], (s) => {
    s.box(1.06, 1.06, 0.5, 0xffffff, { c: 0.1 });
    for (const g of [-1, 1]) {
      s.at(0, 0.12, g * 0.235, g < 0 ? Math.PI : 0).box(0.84, 0.82, 0.04, INK, { c: 0.02 }).at(0, 0.09, 0.02).box(0.66, 0.64, 0.04, 0xf6f3ff, { c: 0.01 }).end().end();
    }
  });
  const tick = b.part(body, [0, 0.42, 0.33], (s) => {
    s.glow(0.95);
    const mark: [number, number][] = [[-0.42, 0.14], [-0.27, 0.29], [-0.06, 0.06], [0.52, 0.92], [0.72, 0.78], [-0.03, -0.3]];
    s.prism(mark, 0.17, CANDY.red, CANDY.red);
  });
  const legs = [-1, 1].map((g) =>
    b.part(b.rig, [g * 0.25, 0.46, 0], (s) => {
      s.at(0, -0.4, 0).cyl(0.09, 0.1, 0.42, 7, INK).end();
      s.at(0, -0.46, 0.08).box(0.29, 0.17, 0.46, CANDY.red, { c: 0.07 }).end();
    }),
  );
  return {
    height: 1.7,
    radius: 0.65,
    update(t, p, me, view, way) {
      const { rig } = b;
      // A beaten one turns in the air: then nothing holds its face to you.
      rig.rotation.y = p.health > 0 ? view.half(way, 0.5) : way;
      const v = Math.min(1, p.speed) * me.awake;
      const a = me.way * 3.6 + me.own * TAU;
      body.position.y = 0.42 + Math.abs(Math.cos(a)) * 0.13 * v - (1 - me.awake) * 0.2;
      body.rotation.set((1 - me.awake) * 0.25, 0, Math.sin(a) * 0.14 * v);
      tick.position.y = 0.42 + Math.max(0, Math.sin(a * 2 - 0.6)) * 0.1 * v;
      tick.scale.setScalar(1 + Math.sin(t * 6 + me.own * 9) * 0.04 * me.awake);
      legs.forEach((l, i) => {
        const q = a + i * Math.PI;
        l.position.y = 0.46 + Math.max(0, Math.sin(q)) * 0.17 * v;
        l.rotation.x = Math.cos(q) * 0.6 * v;
      });
    },
  };
}

// ---------------------------------------------------------------- the big ones

/** Réjean and his truck. The bill never ends. bare = he has renewed himself: other paint, a round arrow, the same Réjean. */
export function truck(b: Build): Figure {
  const hull = b.joint(b.rig);
  const PAINT = 0xffffff;
  const base = b.part(hull, [0, 0, 0], (s) => {
    s.ao = 0.7;
    s.at(0, 0.42, -0.05).box(1.96, 0.74, 3.5, PAINT, { c: 0.2 }).end();
    s.at(0, 1.02, 0.92).box(1.86, 1.02, 1.36, PAINT, { c: 0.26 }).end();
  }, { tint: true, ao: 0.55 });
  b.on(base, (s) => {
    s.at(0, 0.36, -0.05).box(1.7, 0.2, 3.3, INK, { c: 0.04 }).end();
    s.at(0, 0.46, -0.05).box(2.04, 0.14, 3.56, 0xf6f3ff, { c: 0.04 }).end();
    // Windows with a warm light, and a grin with a lot of teeth.
    s.glow(0.85);
    s.at(0, 1.4, 1.575, 0, -0.12).box(1.42, 0.46, 0.05, 0xffdca6, { c: 0 }).end();
    for (const g of [-1, 1]) s.at(g * 0.92, 1.4, 0.95).box(0.05, 0.42, 0.86, 0xffdca6, { c: 0 }).end();
    s.glow(0);
    s.at(0, 0.6, 1.71);
    s.prism([[-0.7, 0.36], [0.7, 0.36], [0.62, 0.05], [0.3, -0.12], [-0.3, -0.12], [-0.62, 0.05]], 0.07, INK);
    for (let i = 0; i < 6; i++) s.at(-0.5 + i * 0.2, 0.12 - Math.abs(i - 2.5) * -0.022, 0.03).box(0.17, 0.2, 0.06, 0xffffff, { c: 0.02 }).end();
    s.end();
    for (const g of [-1, 1]) {
      s.at(g * 0.62, 1.16, 1.62, 0, QUARTER).cyl(0.24, 0.22, 0.12, 12, 0xf6f3ff).end();
      s.glow(2.6).at(g * 0.62, 1.16, 1.75, 0, QUARTER).cyl(0.17, 0.16, 0.03, 12, 0xfff0cf).end().glow(0);
      s.at(g * 0.62, 1.4, 1.68, 0, 0, g * 0.32).box(0.5, 0.1, 0.16, INK, { c: 0.02 }).end();
    }
    // The bed, with 2 arms that hold the roll.
    s.at(0, 1.1, -0.86).box(1.86, 0.1, 1.72, INK, { c: 0.02 }).end();
    for (const g of [-1, 1]) s.at(g * 0.88, 1.12, -0.86, g * QUARTER).prism([[-0.3, 0], [0.3, 0], [0.12, 0.95], [-0.12, 0.95]], 0.12, 0xf6f3ff).end();
    s.at(0, 2.05, 0.94).blob(0.86, 0.09, 0.62, PALETTE.snow, 0.1, 9, 4, 9).end();
  });
  for (const g of [-1, 1]) {
    b.on(base, (s) => s.at(g * 0.97, 0.79, -0.62, g * QUARTER).box(2.06, 0.4, 0.05, 0xffffff, { c: 0.02 }).end());
    b.sign(base, () => b.signs.flat("bill", 1.9, 0.36), g * 1.0, 0.99, -0.62, g * QUARTER);
    b.sign(base, () => b.signs.flat("mark", 0.44, 0.44, { round: true, glow: 0.25 }), g * 0.985, 0.98, 0.98, g * QUARTER);
  }
  const axles = [1.08, -1.12].map((z) => b.part(b.rig, [0, 0.39, z], (s) => [-1, 1].forEach((g) => wheel(s, g * 0.92, 0.39, 0.34)), { ao: 0.8 }));
  // The roll: paper for all the bills of your life.
  const roll = b.part(hull, [0, 1.98, -0.86], (s) => {
    s.at(-0.74, 0, 0, 0, 0, -QUARTER).cyl(0.72, 0.72, 1.48, 18, (p) => mix(0xffffff, 0xd9d4e8, noise(p.y * 7, p.z * 7) * 0.6)).end();
    for (const g of [-1, 1]) {
      for (const [r, c] of [[0.72, 0xe9e4f2], [0.58, 0xc9c4d8], [0.46, 0xe9e4f2], [0.32, 0xc9c4d8], [0.2, CANDY.red]] as const)
        s.at(g * (0.74 + (0.75 - r) * 0.06), 0, 0, 0, 0, -g * QUARTER).cyl(r, r, 0.012, 16, c).end();
      // A notch, so that you see how fast it turns.
      s.at(g * 0.79, 0, 0.5).box(0.03, 0.1, 0.2, CANDY.red, { c: 0 }).end();
    }
  });
  // The bill comes out behind him, and it gets longer while he waits.
  const strip: Group[] = [];
  let to: Group = b.joint(hull, 0, 1.98, -1.6);
  for (let i = 0; i < 7; i++) {
    const g = b.part(to, [0, i ? -0.46 : 0, 0], (s) => {
      s.at(0, -0.48, 0).box(1.26, 0.5, 0.035, 0xffffff, { c: 0 }).end();
      s.at(0, -0.06, -0.022).box(1.02, 0.045, 0.012, CANDY.red, { c: 0 }).end();
    });
    if (i % 2) b.sign(g, () => b.signs.flat("bill_long", 0.6, 0.36), 0, -0.24, -0.026, Math.PI);
    else b.on(g, (s) => { for (const [x, w] of [[-0.2, 0.62], [0.36, 0.26]] as const) for (const y of [-0.2, -0.32]) s.at(x, y, -0.022).box(w, 0.05, 0.012, 0x8d86a8, { c: 0 }).end(); });
    strip.push(g);
    to = g;
  }
  // The collector stands in the roof. He has a big moustache and a big heart, but only for your money.
  const man = b.joint(hull, 0, 2.02, 0.9);
  const chest = b.part(man, [0, 0, 0], (s) => {
    s.at(0, 0.02, 0).cyl(0.5, 0.52, 0.09, 14, INK).end();
    s.at(0, 0.26, 0).blob(0.4, 0.42, 0.33, 0xff8a1f, 0.02, 2, 6, 11).end();
    s.glow(0.9).at(0, 0.24, 0).lathe([[0.405, -0.04], [0.405, 0.05]], 14, 0xf2ff8a).end().glow(0);
    s.tube([V(-0.34, 0.46, 0), V(-0.58, 0.26, 0.12), V(-0.46, 0.08, 0.36)], 0.11, 0xff8a1f, 6);
  });
  const head = b.part(chest, [0, 0.86, 0.02], (s) => {
    s.blob(0.36, 0.34, 0.34, SKIN, 0.02, 4, 7, 11);
    s.at(0, -0.02, 0.34).blob(0.085, 0.08, 0.08, 0xf09a86, 0, 1, 4, 6).end();
    for (const g of [-1, 1]) {
      s.at(g * 0.13, 0.08, 0.31).blob(0.045, 0.06, 0.03, INK, 0, 1, 4, 6).end();
      s.at(g * 0.16, -0.12, 0.31, 0, 0, g * 0.32).blob(0.2, 0.085, 0.1, 0xd8dbe8, 0.05, 6, 5, 8).end();
    }
    // A winter hat with a ball on it. His mother has made it.
    s.at(0, 0.13, -0.03).lathe([[0.39, 0], [0.4, 0.14]], 13, 0xffd27a, true).end();
    s.at(0, 0.24, -0.03).lathe([[0.37, 0], [0.33, 0.16], [0.2, 0.33], [0.06, 0.42]], 13, 0x3b4a8c, true).end();
    s.at(0, 0.74, -0.03).blob(0.15, 0.14, 0.15, 0xffd27a, 0.12, 3, 5, 8).end();
  });
  const arm = b.part(chest, [0.34, 0.44, 0.02], (s) => {
    s.tube([V(0, 0, 0), V(0.22, 0.12, 0.04), V(0.3, 0.42, 0.08)], 0.11, 0xff8a1f, 6);
    s.at(0.31, 0.52, 0.09).blob(0.12, 0.13, 0.11, 0xffffff, 0, 1, 5, 7).end();
    s.at(0.36, 0.6, 0.12, 0, 0, -0.14).box(0.46, 0.6, 0.03, 0xffffff, { c: 0 }).end();
    s.at(0.36, 0.6, 0.14, 0, 0, -0.14);
    s.at(0.02, 0.42, 0).box(0.34, 0.08, 0.02, CANDY.red, { c: 0 }).end();
    for (const y of [0.12, 0.22, 0.32]) s.at(0.02, y, 0).box(0.32, 0.035, 0.015, 0x8d86a8, { c: 0 }).end();
    s.end();
  });
  // 2 lamps: 1 of them is always on.
  const lamps = [-1, 1].map((g) =>
    b.part(hull, [g * 0.74, 2.02, 0.42], (s) => {
      s.glow(3).lathe([[0.17, 0], [0.17, 0.16], [0.08, 0.26], [0.001, 0.27]], 9, 0xffa21f).glow(0);
    }),
  );
  b.on(base, (s) => [-1, 1].forEach((g) => s.at(g * 0.74, 1.98, 0.42).cyl(0.2, 0.2, 0.06, 9, INK).end()));
  // AUTO-RENEWED: a round arrow, higher than everything else. It turns like a wheel, and you always see the whole of it.
  const again = b.part(b.joint(hull, 0, 3.75, -0.5), [0, 0, 0], (s) => {
    const ring = (q: number, k: number): [number, number][] => {
      const out: [number, number][] = [];
      const at = (a: number, r: number) => out.push([Math.cos(q + a) * r, Math.sin(q + a) * r]);
      const [from, to] = [0.42 - k, 2.35];
      for (let i = 0; i <= 8; i++) at(lerp(from, to, i / 8), 0.98 + k);
      at(to - k * 0.7, 1.3 + k * 2);
      at(to + 0.66 + k * 1.6, 0.82);
      at(to - k * 0.7, 0.34 - k * 2);
      for (let i = 8; i >= 0; i--) at(lerp(from, to, i / 8), 0.66 - k);
      return out;
    };
    for (const q of [0, Math.PI]) {
      s.prism(ring(q, 0.075), 0.2, 0xffffff);
      s.glow(0.85).prism(ring(q, 0), 0.32, 0xff1f3a, 0xff1f3a).glow(0);
    }
  });
  const fresh = new Color(0xff9fbd);
  const red = new Color(CANDY.red);
  let gone = 0;
  let long = 0.45;
  return {
    height: 3.4,
    radius: 1.6,
    update(t, dt, p, way, color) {
      const v = Math.min(1, p.speed / 2) * p.awake;
      gone += p.speed * p.awake * dt;
      for (const a of axles) a.rotation.x = gone / 0.39;
      hull.position.y = Math.abs(Math.sin(t * 13)) * 0.04 * v + Math.sin(t * 23) * 0.008 * p.awake;
      hull.rotation.set(-0.02 * v + p.act * Math.sin(t * 16) * 0.012, 0, Math.sin(t * 5) * 0.015 * v);
      color.copy(p.bare ? fresh : red);
      again.visible = p.bare;
      again.rotation.set(-0.35, turn(b.eye.yaw - way), t * 2.6 * p.awake, "YXZ");
      again.scale.setScalar(0.92 + Math.sin(t * 5) * 0.05);
      const on = Math.sin(t * 7.5) > 0;
      lamps[0]!.scale.setScalar(on ? 1.1 : 0.6);
      lamps[1]!.scale.setScalar(on ? 0.6 : 1.1);
      man.rotation.y = turn(b.eye.half(way, 0.9) - way);
      chest.position.y = Math.sin(t * 3.1) * 0.03 * p.awake - (1 - p.awake) * 0.3;
      head.rotation.set((1 - p.awake) * 0.5, Math.sin(t * 1.3) * 0.2, Math.sin(t * 2.2) * 0.07);
      arm.rotation.z = lerp(-0.9, Math.sin(t * (5 + p.act * 5)) * 0.32, p.awake);
      // The roll turns while he drives, and faster while he writes bills.
      roll.rotation.x += dt * (v * 1.2 + p.act * 6) * p.awake;
      long += ((p.act > 0.02 ? 1 : 0.45) - long) * Math.min(1, dt * 1.4);
      strip.forEach((g, i) => {
        g.visible = i < 1 + long * 7;
        // First it hangs down from the roll, then it lies on the street behind him.
        const bend = i < 3 ? (i === 0 ? 0.2 : 0.02) : i === 3 ? 1.05 : i === 4 ? 0.36 : 0;
        g.rotation.x = bend + Math.sin(t * 4.4 - i * 0.9) * (0.05 + 0.08 * v);
      });
    },
  };
}

/** It eats the questions of your family. The more it has eaten, the fuller is its belly. */
export function reaper(b: Build): Figure {
  const m = harvester();
  m.root.scale.setScalar(0.86);
  b.adopt(m.root);
  const board = b.nodes.find((n) => n.position.z === -2.5)!;
  if (b.first) {
    const flag = b.signs;
    b.on(board, (s) => s.at(0, 0.05, -0.05).box(3.2, 1.06, 0.05, CANDY.red, { c: 0 }).end());
    b.sign(board, () => flag.flat("harvester", 3, 0.82, { under: CANDY.red }), 0, 0.58, -0.085, Math.PI);
    const body = b.nodes[0]!;
    for (const g of [-1, 1]) {
      b.sign(body, () => flag.flat("mark", 1.15, 1.15, { glow: 0.3 }), g * 1.19, 1.72, 1.18, g * QUARTER);
      b.on(body, (s) => s.at(g * 1.3, 1.02, -1, 0, 0, -g * 0.16).box(0.06, 0.24, 2.6, CANDY.pink, { c: 0 }).end());
    }
  }
  const pose = { speed: 0, load: 0, act: 0 };
  return {
    height: 2.9,
    radius: 2,
    update(t, dt, p) {
      pose.speed = p.speed * p.awake;
      pose.load += (p.act - pose.load) * Math.min(1, dt * 5);
      pose.act = p.speed < 0.3 ? p.awake : 0.2;
      m.update(t, dt, pose);
      m.root.rotation.x = p.speed < 0.3 ? Math.sin(t * 9) * 0.02 * p.awake : 0;
    },
  };
}

/** A fat balloon full of ads. From above you see its stripes, from everywhere you read its sign. */
export function blimp(b: Build): Figure {
  const all = b.joint(b.rig);
  const L = 2.75;
  const R = 1.42;
  b.part(all, [0, 0, 0], (s) => {
    const N = 16;
    const rows = 11;
    const P = (i: number, j: number) => {
      const u = (j / rows) * Math.PI;
      const a = (i / N) * TAU;
      // Fat in front, thin at the back.
      const r = Math.sin(u) ** 0.8 * R * (1 + 0.1 * Math.cos(u));
      return V(Math.sin(a) * r, Math.cos(a) * r, Math.cos(u) * L);
    };
    const N3 = (p: Vector3) => V(p.x / (R * R), p.y / (R * R), p.z / (L * L)).normalize();
    for (let i = 0; i < N; i++)
      for (let j = 0; j < rows; j++) {
        const paint: Paint = j === 0 ? CANDY.red : i % 2 ? CANDY.red : 0xffffff;
        const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)] as const;
        const n = q.map(N3) as [Vector3, Vector3, Vector3, Vector3];
        if (j > 0) s.tri(q[0], q[1], q[2], paint, [n[0], n[1], n[2]]);
        if (j < rows - 1) s.tri(q[0], q[2], q[3], paint, [n[0], n[2], n[3]]);
      }
    // 4 fins.
    for (let i = 0; i < 4; i++) {
      s.at(0, 0, 0, 0, 0, (i / 4) * TAU + Math.PI / 4);
      s.at(0, 0.5, -2.1, -QUARTER).prism([[-0.75, 0.1], [0.55, 0.3], [0.2, 1.25], [-0.75, 1.25]], 0.12, 0xffffff, CANDY.pink).end();
      s.end();
    }
    // The basket.
    s.at(0, -R - 0.5, 0.2).box(0.86, 0.62, 1.7, CANDY.red, { c: 0.16 }).end();
    s.glow(1.1);
    for (const g of [-1, 1]) for (const z of [-0.3, 0.2, 0.7]) s.at(g * 0.43, -R - 0.3, z).box(0.03, 0.26, 0.34, 0xffdca6, { c: 0 }).end();
    s.glow(0);
    // A face, because a friend has a face.
    for (const g of [-1, 1]) {
      s.at(g * 0.47, 0.5, L * 0.9, g * 0.45, -0.42);
      eye(s, 0, 0, 0, 0.42, [g * -0.1, 0.05], 7);
      s.end();
    }
    s.at(0, -0.36, L * 0.93, 0, 0.3);
    s.prism([[-0.5, 0.18], [0.5, 0.18], [0.34, -0.1], [0, -0.24], [-0.34, -0.1]], 0.2, 0x7d1522, 0x7d1522);
    s.at(0, 0.08, 0.06).box(0.84, 0.11, 0.14, 0xffffff, { c: 0.02 }).end();
    s.end();
  });
  // The signs lie on its shoulders: there you see them from above and from the street.
  const bulbs: Group[][] = [[], []];
  for (const g of [-1, 1]) {
    const plate = b.joint(all, 0, 0, 0);
    plate.rotation.z = -g * 0.86;
    const w = 3.1;
    const h = 1.3;
    b.part(plate, [0, R + 0.13, 0], (s) => {
      s.box(h + 0.2, 0.1, w + 0.2, CANDY.red, { c: 0.04 });
      s.at(0, 0.08, 0).box(h, 0.05, w, 0xffffff, { c: 0.02 }).end();
      s.at(0, -0.3, 0).box(0.5, 0.35, 2.2, INK, { c: 0.04 }).end();
    });
    const board = b.nodes.at(-1)!;
    // It must stand upright for somebody who looks at this side.
    if (b.first) {
      const m = b.signs.flat("blimp", w * 0.94, h * 0.84, { glow: 0.55 });
      m.geometry.rotateX(-QUARTER).rotateY(g * QUARTER);
      b.sign(board, () => m, 0, 0.135, 0);
    }
    for (const k of [0, 1])
      bulbs[k]!.push(
        b.part(plate, [0, R + 0.24, 0], (s) => {
          s.glow(2.2);
          for (let i = 0; i < 22; i++) {
            if (i % 2 !== k) continue;
            const q = (i / 22) * (2 * w + 2 * h);
            const [x, z] = q < w ? [-h / 2, q - w / 2] : q < w + h ? [q - w - h / 2, w / 2] : q < 2 * w + h ? [h / 2, w / 2 - (q - w - h)] : [h / 2 - (q - 2 * w - h), -w / 2];
            s.at(x * 1.07, 0, z * 1.03).box(0.13, 0.1, 0.13, 0xffc24d, { c: 0.04 }).end();
          }
          s.glow(0);
        }),
      );
  }
  const screw = b.part(all, [0, 0, -L - 0.08], (s) => {
    s.at(0, 0, 0, 0, -QUARTER).cyl(0.17, 0.05, 0.3, 8, INK).end();
    for (let i = 0; i < 3; i++) s.at(0, 0, -0.1, 0, 0, (i / 3) * TAU).at(0, 0.1, 0, 0.5).box(0.26, 0.75, 0.05, 0xffffff, { c: 0.02 }).end().end();
  });
  // What it will drop next.
  const ad = b.part(all, [0, -R - 0.62, 0.2], (s) => {
    s.at(0, -0.62, 0).box(1.05, 0.72, 0.09, 0xffc24d, { c: 0.02 }).end();
    s.at(0, -0.56, 0.02).box(0.9, 0.58, 0.1, CANDY.red, { c: 0.01 }).end();
    s.at(0, 0.0, 0).box(0.05, 0.12, 0.05, INK, { c: 0 }).end();
  });
  return {
    height: 2.1,
    radius: 1.7,
    update(t, dt, p, way) {
      all.position.y = Math.sin(t * 1.1) * 0.16 - (1 - p.awake) * 0.5 + (1 - p.health) * -0.3;
      // When it has lost air, it wobbles.
      const weak = 1 - p.health;
      all.rotation.set(Math.sin(t * 0.9) * 0.04 + (1 - p.awake) * 0.12, 0, Math.sin(t * 1.3) * 0.05 + Math.sin(t * 9) * 0.05 * weak);
      all.scale.set(1 + Math.sin(t * 8) * 0.03 * weak, 1 - weak * 0.08, 1);
      screw.rotation.z += dt * (3 + p.speed * 6) * p.awake;
      const on = (t * 2.6) % 1 > 0.5 ? 1 : 0;
      // Who is off goes down into the frame. So there is always 1 half that shines.
      bulbs.forEach((q, k) => q.forEach((g) => (g.position.y = R + (k === on ? 0.24 : 0.16))));
      ad.visible = p.act < 0.5;
      ad.rotation.set(Math.sin(t * 2.4) * 0.16, turn(b.eye.yaw - way) * 0.5, Math.sin(t * 1.9) * 0.1);
    },
  };
}

/** A grandma from the head to the coat. Real ones and others have the same size, so you have to look. */
interface Granny {
  body: Group;
  head: Group;
  arm: Group;
  /** What stands on her raised hand. */
  hand: Group;
}
function granny(b: Build, all: Group, o: { coat: number; dark: number; trim: number; scarf: Paint; skin: number; hem: number; real: boolean }): Granny {
  const body = b.joint(all);
  const cloth: Paint = (p) => mix(o.coat, o.dark, noise(p.x * 4 + 2, p.y * 3 + p.z * 2) * 0.55);
  b.part(body, [0, 0, 0], (s) => {
    s.ao = 1.2;
    s.lathe([[0.001, o.hem], [0.5, o.hem], [0.55, o.hem + 0.1], [0.48, 1.0], [0.4, 1.24], [0.24, 1.42], [0.001, 1.46]], 14, cloth, true);
    s.lathe([[0.52, o.hem - 0.03], [0.6, o.hem + 0.06], [0.53, o.hem + 0.17]], 14, o.trim, true);
    for (const y of [0.98, 1.16]) s.at(0, y, lerp(0.48, 0.42, (y - 0.98) / 0.2), 0, QUARTER).cyl(0.05, 0.045, 0.03, 7, o.trim).end();
    // The left arm holds a bag.
    s.tube([V(-0.32, 1.24, 0), V(-0.56, 0.98, 0.12), V(-0.5, 0.78, 0.34)], 0.12, cloth, 7);
    s.at(-0.5, 0.74, 0.36).blob(0.11, 0.11, 0.11, o.trim, 0, 1, 5, 7).end();
    s.at(-0.5, 0.36, 0.36, 0.2).box(0.4, 0.3, 0.18, o.real ? 0xb8542e : 0xffffff, { c: 0.06 }).end();
    s.at(-0.5, 0.66, 0.36, 0.2).tube([V(-0.13, 0, 0), V(-0.08, 0.13, 0), V(0.08, 0.13, 0), V(0.13, 0, 0)], 0.022, INK, 4).end();
  }, { ao: 0.6, matte: true });
  b.part(body, [0, 1.36, 0], (s) => {
    lathe(s, 0, 0, 0, [[0.2, -0.06], [0.36, 0], [0.37, 0.1], [0.24, 0.18]], 14, o.scarf);
    s.at(0.18, -0.3, 0.38, 0, -0.22, -0.12).box(0.2, 0.42, 0.07, o.scarf, { c: 0.02 }).end();
  }, { matte: true });
  const head = b.part(body, [0, 1.78, 0.02], (s) => {
    s.blob(0.36, 0.35, 0.34, o.skin, 0.015, 4, 8, 13);
    if (o.real) {
      // Round glasses, red cheeks and a real smile.
      for (const g of [-1, 1]) {
        s.at(g * 0.145, 0.05, 0.315).blob(0.045, 0.055, 0.03, INK, 0, 1, 4, 6).end();
        const ring: Vector3[] = [];
        for (let i = 0; i <= 10; i++) ring.push(V(g * 0.145 + Math.cos((i / 10) * TAU) * 0.115, 0.05 + Math.sin((i / 10) * TAU) * 0.115, 0.35));
        s.tube(ring, 0.022, PALETTE.amber, 4);
        s.at(g * 0.24, -0.09, 0.25).blob(0.08, 0.06, 0.05, 0xf08a7a, 0, 1, 4, 6).end();
      }
      s.at(0, -0.16, 0);
      smile(s, 0.28, 0.08, 0.33, 0.032, 0xa33a3a);
      s.end();
      s.at(0, -0.02, 0.35).blob(0.05, 0.05, 0.05, 0xe8a184, 0, 1, 4, 6).end();
    } else {
      // Eyes that never close, and a smile that somebody has drawn with a ruler.
      for (const g of [-1, 1]) {
        s.at(g * 0.15, 0.07, 0.31, 0, QUARTER).cyl(0.1, 0.09, 0.05, 10, 0xffffff).end();
        s.glow(1.7).at(g * 0.15, 0.07, 0.36, 0, QUARTER).cyl(0.045, 0.04, 0.02, 8, CANDY.red).end().glow(0);
        s.at(g * 0.15, 0.07, 0.345).box(0.24, 0.02, 0.02, INK, { c: 0 }).end();
      }
      s.at(0, -0.185, 0.27).box(0.5, 0.13, 0.12, CANDY.red, { c: 0.02 }).end();
      s.at(0, -0.155, 0.3).box(0.44, 0.07, 0.11, 0xffffff, { c: 0.01 }).end();
    }
  }, { matte: o.real });
  // The right arm goes up like the arm of a waiter.
  const arm = b.part(body, [0.32, 1.26, 0], (s) => {
    s.tube([V(0, 0, 0), V(0.32, -0.06, 0.08), V(0.46, 0.34, 0.12)], 0.12, cloth, 7);
    s.at(0.46, 0.42, 0.12).blob(0.12, 0.1, 0.12, o.trim, 0, 1, 5, 7).end();
  }, { matte: true });
  const hand = b.joint(arm, 0.46, 0.5, 0.12);
  return { body, head, arm, hand };
}

/** Your real grandma. She has walked through the snow with a cake. Do not say NO to her. */
export function friend(b: Build): Figure {
  const all = b.joint(b.rig);
  const TEAL = 0x2fb3a6;
  const boots = [-1, 1].map((g) =>
    // Yellow rubber boots: nobody else in this street has feet like that.
    b.part(all, [g * 0.25, 0.56, 0], (s) => {
      s.at(0, -0.44, 0).cyl(0.18, 0.18, 0.5, 9, 0xffb52e).end();
      s.at(0, -0.56, 0.12).box(0.38, 0.28, 0.66, 0xffb52e, { c: 0.12 }).end();
      s.at(0, -0.57, 0.12).box(0.385, 0.08, 0.67, 0xd9861c, { c: 0.03 }).end();
    }),
  );
  const g = granny(b, all, { coat: TEAL, dark: 0x1b6f6c, trim: 0xfff3dc, scarf: (p) => (Math.sin(p.x * 16 + p.y * 9) > 0 ? new Color(0xf0a83c) : new Color(0xffd27a)), skin: SKIN, hem: 0.62, real: true });
  b.on(g.head, (s) => {
    const hair: Paint = soft(0xf4f1ff, 0xc9c6de, 0.8, 7);
    s.at(0, 0.09, -0.1).blob(0.4, 0.35, 0.34, hair, 0.05, 3, 8, 12).end();
    s.at(0, 0.46, -0.14).blob(0.21, 0.19, 0.2, hair, 0.05, 5, 6, 10).end();
    s.at(0, 0.34, -0.12).cyl(0.18, 0.18, 0.06, 10, TEAL).end();
  }, { matte: true });
  const cake = b.part(g.hand, [0, 0, 0], (s) => {
    s.cyl(0.4, 0.5, 0.05, 16, 0xf4f6ff);
    s.at(0, 0.05, 0).cyl(0.4, 0.4, 0.17, 16, 0xe0a050).end();
    s.at(0, 0.22, 0).cyl(0.42, 0.42, 0.09, 16, 0xfff3dc).end();
    s.at(0, 0.31, 0).cyl(0.31, 0.31, 0.15, 14, 0xe0a050).end();
    s.at(0, 0.45, 0).cyl(0.33, 0.31, 0.09, 14, 0xfff3dc).end();
    for (let i = 0; i < 8; i++) s.at(Math.cos((i / 8) * TAU) * 0.41, 0.31, Math.sin((i / 8) * TAU) * 0.41).blob(0.06, 0.06, 0.06, TEAL, 0, 1, 4, 6).end();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4;
      s.at(Math.cos(a) * 0.17, 0.53, Math.sin(a) * 0.17).cyl(0.03, 0.03, 0.2, 5, 0xffffff).glow(3.4).at(0, 0.28, 0).blob(0.05, 0.1, 0.05, 0xffb648, 0, 1, 4, 6).end().glow(0).end();
    }
  }, { matte: true });
  let gone = 0;
  let yaw: number | null = null;
  return {
    height: 2.5,
    radius: 0.75,
    update(t, dt, p, way) {
      const v = Math.min(1, p.speed) * p.awake;
      gone += p.speed * p.awake * dt;
      const a = gone * 3.4;
      yaw = swing(yaw ?? b.eye.half(way, 0.95), b.eye.half(way, 0.95), dt * 6);
      all.rotation.y = turn(yaw - way);
      all.rotation.z = Math.sin(a) * 0.09 * v;
      g.body.position.y = Math.abs(Math.cos(a)) * 0.06 * v;
      // She looks at you, because she knows you.
      g.head.rotation.set(-0.14, turn(b.eye.half(yaw, 0.3) - yaw) + Math.sin(t * 0.9) * 0.12, Math.sin(t * 1.7) * 0.06);
      g.arm.rotation.z = Math.sin(t * 2) * 0.04;
      cake.rotation.z = -all.rotation.z * 1.6 + Math.sin(t * 2.7) * 0.05;
      boots.forEach((m, i) => {
        const q = a + i * Math.PI;
        m.position.y = 0.56 + Math.max(0, Math.sin(q)) * 0.17 * v;
        m.rotation.x = Math.cos(q) * 0.55 * v;
      });
    },
  };
}

/** It says that it is your grandma. It has 2 wheels under its coat. bare = the wig is gone, and there it stands. */
export function phisher(b: Build): Figure {
  const all = b.joint(b.rig);
  const wheels = b.part(all, [0, 0.38, 0], (s) => {
    for (const g of [-1, 1]) wheel(s, g * 0.42, 0.38, 0.2, CANDY.red, 0xffffff, INK);
    s.at(-0.3, 0, 0, 0, 0, -QUARTER).cyl(0.07, 0.07, 0.6, 6, 0x8d96b8).end();
  });
  // The robot below the coat. It is always there.
  const robot = b.part(all, [0, 0, 0], (s) => {
    s.at(0, 0.42, 0).box(0.5, 0.14, 0.4, INK, { c: 0.04 }).end();
    s.at(0, 0.56, 0).cyl(0.33, 0.28, 0.6, 12, 0xffffff, true).end();
    s.at(0, 0.72, 0).lathe([[0.335, 0], [0.325, 0.13]], 12, CANDY.red).end();
    s.at(0, 1.16, 0).cyl(0.1, 0.1, 0.36, 8, 0x8d96b8).end();
    for (let i = 0; i < 3; i++) s.at(0, 1.2 + i * 0.1, 0).cyl(0.14, 0.14, 0.04, 8, INK).end();
    s.glow(1.6).at(0, 1.0, 0.3).box(0.2, 0.08, 0.05, 0xff8fa3, { c: 0 }).end().glow(0);
  });
  const coat = b.joint(all);
  const stripes: Paint = (p) => (Math.sin(p.x * 14 + p.y * 11) > 0 ? new Color(CANDY.red) : new Color(0xffffff));
  const g = granny(b, coat, { coat: 0xf089a8, dark: 0xb9507c, trim: 0xffffff, scarf: stripes, skin: 0xffdfe4, hem: 0.76, real: false });
  // The head stays when the coat falls.
  all.add(g.head);
  b.on(g.head, (s) => {
    for (const q of [-1, 1]) s.at(q * 0.36, 0, 0, 0, 0, -q * QUARTER).cyl(0.1, 0.08, 0.06, 8, 0x8d96b8).end();
    s.at(0, 0.33, -0.02).cyl(0.12, 0.1, 0.06, 8, 0x8d96b8).end();
  });
  const wig = b.part(g.head, [0, 0, 0], (s) => {
    // Too smooth, and not quite straight.
    s.at(0.03, 0.09, -0.06, 0, 0, -0.16).blob(0.42, 0.37, 0.38, soft(0xcfc6ee, 0x9d90cc, 0.7, 5), 0.02, 3, 8, 12).end();
    s.at(0.14, 0.46, -0.08).blob(0.19, 0.17, 0.19, 0xb9aee0, 0.02, 5, 6, 10).end();
    s.at(0.11, 0.35, -0.07, 0, 0, -0.2).cyl(0.17, 0.17, 0.05, 10, CANDY.red).end();
  });
  const parcel = b.part(g.hand, [0, 0, 0], (s) => {
    s.box(0.74, 0.56, 0.6, 0xffffff, { c: 0.04 });
    s.at(0, -0.005, 0).box(0.15, 0.57, 0.615, CANDY.red, { c: 0 }).end();
    s.at(0, -0.005, 0).box(0.755, 0.57, 0.15, CANDY.red, { c: 0 }).end();
    for (const q of [-1, 1]) s.at(q * 0.15, 0.62, 0, 0, 0, q * 0.5).blob(0.19, 0.1, 0.11, CANDY.red, 0, 1, 5, 7).end();
  });
  // The rod: that is what the visit is for.
  const rod = b.part(all, [0.3, 1.0, 0], (s) => {
    s.tube([V(0, -0.1, 0), V(0.16, 0.5, 0.1), V(0.42, 1.1, 0.22), V(0.82, 1.5, 0.34)], 0.036, INK, 5);
    s.at(0.06, 0.16, 0.04).cyl(0.085, 0.085, 0.16, 8, CANDY.red).end();
    s.tube([V(0.82, 1.5, 0.34), V(0.84, 0.62, 0.36)], 0.014, 0xffffff, 3);
    s.tube([V(0.84, 0.62, 0.36), V(0.86, 0.44, 0.36), V(0.98, 0.36, 0.36), V(1.07, 0.48, 0.36), V(1.04, 0.58, 0.36)], 0.04, 0xd5dcf0, 5);
    s.glow(1.5).at(0.9, 0.52, 0.36, 0, 0, 0.1).box(0.36, 0.24, 0.03, 0xffc24d, { c: 0 }).end().glow(0);
  });
  let gone = 0;
  let bare = 0;
  let yaw: number | null = null;
  return {
    height: 2.5,
    radius: 0.75,
    update(t, dt, p, way) {
      const v = Math.min(1, p.speed) * p.awake;
      gone += p.speed * p.awake * dt;
      bare += ((p.bare ? 1 : 0) - bare) * Math.min(1, dt * 7);
      yaw = swing(yaw ?? b.eye.half(way, 0.95), b.eye.half(way, 0.95), dt * 6);
      all.rotation.y = turn(yaw - way);
      // It does not walk. It rolls, and it is a little bit too calm.
      wheels.rotation.x = gone / 0.38;
      all.rotation.x = 0.05 * v;
      all.position.y = Math.sin(t * 31) * 0.008 * v;
      const on = 1 - bare;
      coat.visible = on > 0.03;
      coat.scale.set(1 + bare * 0.8, Math.max(0.03, on), 1 + bare * 0.8);
      wig.visible = on > 0.03;
      wig.position.set(-bare * 1.6, Math.sin(bare * 2.6) * 1.5, -bare * 0.6);
      wig.rotation.z = bare * 5;
      wig.scale.setScalar(on * 0.6 + 0.4);
      parcel.rotation.y = Math.sin(t * 0.7) * 0.15;
      rod.visible = bare > 0.2;
      rod.scale.setScalar(bare);
      rod.rotation.z = Math.sin(t * 3) * 0.1;
      robot.visible = bare > 0.1;
      // As a robot it is smaller, and its neck is a spring.
      g.head.position.y = lerp(1.78, 1.72 + Math.sin(t * 8) * 0.05 * p.awake, bare);
      g.head.rotation.set(-0.14 + (1 - p.awake) * 0.6, turn(b.eye.half(yaw, 0.3) - yaw) * lerp(0.75, 1, bare) + bare * Math.sin(t * 2.3) * 0.5, Math.sin(t * 1.1) * 0.03 + bare * Math.sin(t * 8) * 0.08);
    },
  };
}

/** The price hike. He climbs, and everything near him gets faster. */
export function hiker(b: Build): Figure {
  const all = b.joint(b.rig);
  const HOT = 0xff5f8d;
  const boots = [-1, 1].map((g) =>
    b.part(all, [g * 0.3, 0.8, 0], (s) => {
      s.at(0, -0.5, 0).cyl(0.17, 0.21, 0.56, 8, INK).end();
      s.at(0, -0.78, 0.12).box(0.44, 0.32, 0.72, 0xffffff, { c: 0.1 }).end();
      s.at(0, -0.82, 0.12).box(0.48, 0.1, 0.78, CANDY.red, { c: 0.02 }).end();
      for (const z of [-0.12, 0.12, 0.36]) s.at(0, -0.88, z).box(0.4, 0.08, 0.06, 0xd5dcf0, { c: 0 }).end();
    }),
  );
  const body = b.part(all, [0, 0.8, 0], (s) => {
    // A jacket with a lot of air in it. He has a lot of air in everything.
    s.at(0, 0.12, 0).cyl(0.42, 0.46, 0.2, 13, INK).end();
    s.at(0, 0.36, 0).blob(0.58, 0.26, 0.47, HOT, 0.02, 2, 6, 13).end();
    s.at(0, 0.66, 0).blob(0.63, 0.27, 0.51, HOT, 0.02, 3, 6, 13).end();
    s.at(0, 0.95, 0).blob(0.54, 0.24, 0.45, HOT, 0.02, 4, 6, 13).end();
    // Hooks that ring when he walks.
    for (const x of [-0.34, 0.34]) s.at(x, 0.12, 0.43, 0, 0, x).box(0.12, 0.2, 0.05, 0xd5dcf0, { c: 0.02 }).end();
    // The bag. In it is everything that he has raised already.
    s.at(0, 0.02, -0.66).box(1.04, 1.2, 0.62, CANDY.red, { c: 0.16 }).end();
    s.at(0, 0.1, -0.98).box(0.72, 0.5, 0.2, 0xb81a2b, { c: 0.07 }).end();
    s.at(-0.66, 0.0, -0.6, 0, 0, -QUARTER).cyl(0.18, 0.18, 1.32, 10, 0xffffff).end();
  }, { ao: 0.7 });
  const head = b.part(body, [0, 1.42, 0.06], (s) => {
    s.blob(0.37, 0.36, 0.35, SKIN, 0.015, 4, 8, 12);
    // The grin of somebody who has a new price for you.
    s.at(0, -0.24, 0.27).box(0.34, 0.13, 0.1, 0x5d1022, { c: 0.03 }).end();
    s.at(0, -0.18, 0.285).box(0.28, 0.055, 0.1, 0xffffff, { c: 0.01 }).end();
    s.at(0, -0.05, 0.36).blob(0.07, 0.07, 0.07, 0xf09a86, 0, 1, 4, 6).end();
    for (const g of [-1, 1]) {
      s.at(g * 0.165, 0.09, 0.29, 0, QUARTER).cyl(0.155, 0.14, 0.11, 12, INK).end();
      s.glow(1).at(g * 0.165, 0.09, 0.4, 0, QUARTER).cyl(0.115, 0.1, 0.02, 11, 0x9fe4ff).end().glow(0);
    }
    s.at(0, 0.09, 0).lathe([[0.385, -0.035], [0.385, 0.035]], 13, INK).end();
    // A helmet with a stripe and a lamp.
    s.at(0, 0.17, -0.03).lathe([[0.42, 0], [0.4, 0.14], [0.27, 0.29], [0.001, 0.35]], 13, 0xffffff, true).end();
    s.at(0, 0.3, -0.03).box(0.17, 0.25, 0.68, CANDY.red, { c: 0.08 }).end();
    s.glow(2).at(0, 0.32, 0.37, 0, QUARTER).cyl(0.085, 0.08, 0.05, 9, 0xfff0cf).end().glow(0);
  });
  const pick = b.part(body, [0.56, 0.9, 0.08], (s) => {
    s.tube([V(0, 0, 0), V(0.26, -0.02, 0.1), V(0.4, 0.28, 0.16)], 0.15, HOT, 7);
    s.at(0.42, 0.36, 0.17).blob(0.15, 0.15, 0.15, 0xffffff, 0, 1, 5, 8).end();
    s.at(0.42, -0.4, 0.18).cyl(0.05, 0.05, 1.7, 6, 0x8a5a3a).end();
    s.at(0.42, 1.28, 0.18, 0.5).prism([[-0.5, -0.14], [-0.1, 0.1], [0.36, 0.1], [0.36, -0.04], [-0.06, -0.06]], 0.09, 0xd5dcf0).end();
  });
  // He wears his own price. It was lower this morning.
  const tag = b.part(body, [0, 1.1, 0.56], (s) => {
    s.at(0, 0.06, 0);
    label(s, 1.1, 0.56);
    s.end();
    for (const g of [-1, 1]) s.tube([V(0, -0.04, 0), V(g * 0.3, 0.1, -0.24)], 0.025, INK, 4);
  });
  b.sign(tag, () => b.signs.flat("hike", 1.0, 0.48, { glow: 0.4 }), 0, -0.46, 0.04);
  const left = b.part(body, [-0.56, 0.9, 0.08], (s) => {
    s.tube([V(0, 0, 0), V(-0.24, -0.1, 0.16), V(-0.2, -0.24, 0.46)], 0.15, HOT, 7);
    s.at(-0.2, -0.26, 0.54).blob(0.15, 0.15, 0.15, 0xffffff, 0, 1, 5, 8).end();
  });
  // Up. Always up. The arrow turns by itself, so that you always see the whole of it.
  const up = b.part(b.joint(body, 0, 1.24, -0.62), [0, 0, 0], (s) => {
    const arrow = (k: number, low: number): [number, number][] => [[-0.27 - k, low], [0.27 + k, low], [0.27 + k, 0.82 - k], [0.78 + k * 2, 0.82 - k], [0, 1.78 + k * 1.5], [-0.78 - k * 2, 0.82 - k], [-0.27 - k, 0.82 - k]];
    s.prism(arrow(0.09, -0.1), 0.2, 0xffffff);
    s.glow(0.85).prism(arrow(0, 0), 0.32, 0xff1f3a, 0xff1f3a).glow(0);
    s.at(0, -0.4, 0).cyl(0.08, 0.08, 0.4, 7, INK).end();
  });
  let gone = 0;
  let yaw: number | null = null;
  return {
    height: 4.1,
    radius: 1,
    update(t, dt, p, way) {
      const v = Math.min(1, p.speed) * p.awake;
      gone += p.speed * p.awake * dt;
      const a = gone * 2.5;
      yaw = swing(yaw ?? b.eye.half(way, 0.9), b.eye.half(way, 0.9), dt * 6);
      all.rotation.y = turn(yaw - way);
      body.position.y = 0.8 + Math.abs(Math.cos(a)) * 0.12 * v - (1 - p.awake) * 0.2;
      body.rotation.set(0.1 * v + (1 - p.awake) * 0.25, 0, Math.sin(a) * 0.08 * v);
      head.rotation.set(-0.16 + (1 - p.awake) * 0.6, turn(b.eye.half(yaw, 0.35) - yaw), Math.sin(t * 1.4) * 0.08);
      pick.rotation.z = Math.sin(a) * 0.1 * v - (1 - p.awake) * 0.5;
      left.rotation.x = Math.cos(a) * 0.4 * v;
      tag.rotation.set(-0.12 + Math.abs(Math.sin(a)) * 0.1 * v, turn(b.eye.yaw - yaw) * 0.35, Math.sin(a - 0.6) * 0.16 * v);
      // It jumps: UP, UP, UP.
      const jump = Math.max(0, Math.sin(t * 5.2)) ** 2 * p.awake;
      up.position.y = jump * 0.45 - (1 - p.awake) * 0.5;
      up.scale.set(1 - jump * 0.08, 1 + jump * 0.12, 1);
      up.rotation.set(-0.3, turn(b.eye.yaw - yaw), 0, "YXZ");
      boots.forEach((m, i) => {
        const q = a + i * Math.PI;
        m.position.y = 0.8 + Math.max(0, Math.sin(q)) * 0.28 * v;
        m.rotation.x = Math.cos(q) * 0.55 * v;
      });
    },
  };
}

/** Terry. He gets thinner with each hit. act = 1: his paper opens like a coat, and there is the button. */
export function terms(b: Build): Figure {
  const all = b.joint(b.rig);
  all.scale.setScalar(0.86);
  const m = termsMonster();
  b.adopt(m.root);
  all.add(m.root);
  const hips = m.root.children[0] as Group;
  const belly = b.joint(hips, 0, 2.4, 1.02);
  // The weak spot: a big warm button in a dark hole.
  const hole = b.part(belly, [0, 0, 0], (s) => s.at(0, -0.9, -0.06).box(1.9, 1.8, 0.08, 0x2a0d18, { c: 0.02 }).end());
  const spot = b.part(belly, [0, 0, 0.1], (s) => {
    s.at(0, -0.5, 0).box(1.6, 1, 0.2, 0xffffff, { c: 0.12 }).end();
    s.glow(1.15).at(0, -0.42, 0.06).box(1.42, 0.84, 0.18, 0xffc24d, { c: 0.1 }).end().glow(0);
  });
  b.sign(spot, () => b.signs.flat("agree", 1.28, 0.55, { under: 0xffc24d, glow: 1.1 }), 0, 0, 0.245);
  // 2 pages in front of it, with a red seal that holds them together.
  const doors = [-1, 1].map((g) => {
    const d = b.part(belly, [g * 1.02, 0, 0.3], (s) => {
      s.at(-g * 0.5, -1, 0).box(1.02, 2, 0.05, 0xfaf6ea, { c: 0.01 }).end();
      s.at(-g * 0.5, -1.02, -0.02).box(1.06, 2.04, 0.03, 0xf3c5cb, { c: 0.01 }).end();
    }, { matte: true });
    b.sign(d, () => b.signs.flat("print", 0.86, 1.6, { under: 0xfaf6ea }), -g * 0.5, -0.02, 0.054);
    return d;
  });
  const seal = b.part(doors[0]!, [1.0, 0, 0.07], (s) => {
    s.at(0, 0, 0, 0, QUARTER).cyl(0.36, 0.33, 0.09, 12, CANDY.red).at(0, 0.09, 0).cyl(0.22, 0.2, 0.03, 10, CANDY.pink).end().end();
  });
  if (b.first) {
    // The title on his forehead, and a sticker for a first day at work.
    const head = b.nodes.find((n) => (n.parent?.position.z ?? 0) === 0.35 && n.position.length() === 0 && n.parent !== hips);
    if (head) b.sign(head, () => b.signs.flat("terms", 1.4, 0.2, { under: 0xfaf6ea }), -0.3, 2.44, 0.09);
  }
  b.sign(doors[0]!, () => b.signs.flat("hello", 0.8, 0.55, { under: 0xfaf6ea }), 0.46, 0.62, 0.075);
  const pose = { speed: 0, act: 0 };
  const heart = b.joint(spot, 0, 0, 0.25);
  let open = 0;
  let yaw: number | null = null;
  return {
    height: 5.6,
    radius: 1.7,
    weak: heart,
    update(t, dt, p, way) {
      open += (p.act - open) * Math.min(1, dt * 9);
      yaw = swing(yaw ?? b.eye.half(way, 0.55), b.eye.half(way, 0.55), dt * 5);
      all.rotation.y = turn(yaw - way);
      all.rotation.x = (1 - p.awake) * 0.1;
      // Each hit costs him pages.
      const left = lerp(0.33, 0.545, clamp(p.health * 1.05));
      m.pages(left);
      m.temper(lerp(0.9, -0.6, p.health));
      m.look(Math.sin(t * 0.7) * 0.6, -0.35);
      pose.speed = p.speed * p.awake;
      pose.act = open;
      m.update(t * (0.4 + 0.6 * p.awake), dt, pose);
      const top = 1.72 + left * 6 * 0.555;
      belly.position.y = top - 1.12;
      const wide = clamp(open);
      doors.forEach((d, i) => (d.rotation.y = (i ? 1 : -1) * wide * 2.25 + (i ? 1 : -1) * Math.sin(t * 3) * 0.03));
      hole.visible = spot.visible = wide > 0.02;
      const beat = 1 + Math.sin(t * 13) * 0.07 * wide;
      spot.scale.set(beat, beat, 1);
      seal.visible = wide < 0.4;
    },
  };
}

/** gray = 1: nobody gives him power. He sleeps, and he has lost his color. */
export interface CloudPose extends UnitPose {
  gray?: number;
}
/** THE boss. A fat cloud that smiles. The 3 cables that hold him stand in models/pig.ts, because they stay when he falls. */
export function cloud(b: Build): Figure {
  const all = b.joint(b.rig);
  const puff = b.part(all, [0, 0, 0], (s) => {
    const fluff: Paint = (p, n) => mix(0xffffff, 0xb9c6f0, clamp(0.42 - n.y * 0.5) + noise(p.x * 1.1, p.y * 1.3 + 4) * 0.18);
    for (const [x, y, z, r] of [
      [0, 0.35, 0, 1.55], [-1.25, 0.1, 0, 1.2], [1.25, 0.12, 0, 1.22], [-2.05, -0.32, 0.05, 0.82], [2.08, -0.3, 0.05, 0.84], [-0.72, 0.98, -0.1, 0.98], [0.8, 1.08, -0.12, 1.05],
      [0, -0.45, 0.35, 1.2], [-1.15, -0.45, 0.35, 0.92], [1.15, -0.45, 0.35, 0.92], [0, 0.25, -0.75, 1.2],
    ] as const)
      s.at(x, y, z).blob(r, r * 0.86, r * 0.86, fluff, 0.03, 3, 9, 14).end();
  }, { tint: true, matte: true });
  // The face lies in front of everything.
  const face = b.joint(all, 0, 0.12, 1.42);
  const eyes = [-1, 1].map((g) => b.part(face, [g * 0.52, 0.42, 0], (s) => {
    s.blob(0.36, 0.44, 0.2, 0xffffff, 0, 1, 8, 12);
  }));
  const pupils = eyes.map((e) => b.part(e, [0, 0, 0.19], (s) => {
    s.at(0, 0, 0, 0, QUARTER).cyl(0.2, 0.17, 0.06, 12, 0x14162c).end();
    s.glow(1.8).at(-0.06, 0.08, 0.06, 0, QUARTER).cyl(0.06, 0.055, 0.02, 8, 0xffffff).end().glow(0);
  }));
  const brows = [-1, 1].map((g) => b.part(face, [g * 0.54, 0.98, 0.1], (s) => s.tube([V(-0.3, 0, 0), V(0, 0.07, 0.03), V(0.3, 0, 0)], 0.075, 0x3a3560, 6)));
  b.part(face, [0, 0, 0], (s) => {
    for (const g of [-1, 1]) s.at(g * 1.02, -0.02, -0.12, g * 0.35).blob(0.27, 0.19, 0.12, CANDY.pink, 0, 1, 6, 10).end();
  });
  // A smile that he means, and one that he does not mean.
  const happy = b.part(face, [0, -0.2, 0.08], (s) => {
    const m: [number, number][] = [];
    for (let i = 0; i <= 10; i++) m.push([lerp(-0.62, 0.62, i / 10), 0.12 * ((i - 5) / 5) ** 2]);
    for (let i = 10; i >= 0; i--) m.push([lerp(-0.62, 0.62, i / 10) * 0.97, -0.52 + 0.6 * ((i - 5) / 5) ** 2]);
    s.prism(m, 0.12, 0x7d1522, 0x7d1522);
    s.at(0, -0.05, 0.05).prism([[-0.5, 0.1], [0, -0.01], [0.5, 0.1], [0.46, -0.03], [0, -0.13], [-0.46, -0.03]], 0.08, 0xffffff).end();
    s.at(0, -0.36, 0.05).blob(0.24, 0.12, 0.06, CANDY.pink, 0, 1, 5, 9).end();
  });
  const forced = b.part(face, [0, -0.32, 0.08], (s) => {
    s.box(1.36, 0.42, 0.12, 0x5d1022, { c: 0.05 });
    for (let i = 0; i < 7; i++) for (const y of [0.05, 0.225]) s.at(-0.54 + i * 0.18, y, 0.04).box(0.155, 0.15, 0.1, 0xffffff, { c: 0.02 }).end();
  });
  // He is dressed for a sale.
  b.part(all, [0, -1.02, 1.32], (s) => {
    for (const g of [-1, 1]) s.at(0, 0, 0).prism([[0, 0.09], [g * 0.62, 0.34], [g * 0.62, -0.34], [0, -0.09]], 0.2, CANDY.red).end();
    s.at(0, -0.14, 0).box(0.24, 0.28, 0.26, 0xb81a2b, { c: 0.05 }).end();
  });
  const tags = ([[-1.95, -0.62, 0.55, "tag1", 1.05], [1.8, -0.66, 0.6, "tag2", 1.35], [-1.15, -0.85, 0.85, "tag3", 1.65]] as const).map(([x, y, z, name, long], i) => {
    const string = b.part(all, [x, y, z], (s) => {
      s.at(0, -long, 0).cyl(0.02, 0.02, long, 4, INK).end();
      s.at(0, -long + 0.1, 0);
      label(s, 0.92, 0.52);
      s.end();
    });
    for (const q of [0, Math.PI]) b.sign(string, () => b.signs.flat(name, 0.82, 0.46, { glow: 0.35 }), 0, -long - 0.4, q ? -0.04 : 0.04, q);
    return { string, i };
  });
  // He sweats when he is losing.
  const sweat = b.part(face, [1.15, 0.7, 0.05], (s) => s.at(0, 0, 0).lathe([[0.001, -0.17], [0.12, -0.08], [0.1, 0.04], [0.001, 0.24]], 8, 0x9fd8ff, true).end());
  const LEAN = 0.24;
  const white = new Color(1, 1, 1);
  const storm = new Color(0x7a5cc8);
  const off = new Color(0x6b7086);
  let yaw: number | null = null;
  let anger = 0;
  return {
    height: 1.9,
    radius: 2.5,
    update(t, dt, p: CloudPose, way, color) {
      anger += (clamp(1 - p.health) - anger) * Math.min(1, dt * 3);
      yaw = swing(yaw ?? b.eye.half(way, 0.34), b.eye.half(way, 0.34), dt * 2.5);
      // He leans back a little, because we stand higher than he does.
      all.rotation.set((1 - p.awake) * 0.3 - LEAN, turn(yaw - way), Math.sin(t * 0.8) * 0.03);
      all.position.y = Math.sin(t * 1.15) * 0.14 - (1 - p.awake) * 0.4;
      const puffy = Math.sin(t * 2.3) * 0.012;
      const shiver = anger > 0.6 ? Math.sin(t * 37) * 0.012 * anger : 0;
      puff.scale.set(1 + puffy + shiver, 1 - puffy + anger * 0.04, 1 + puffy);
      color.copy(white).lerp(storm, anger ** 0.8).lerp(off, p.gray ?? 0);
      const mean = clamp((anger - 0.35) * 5);
      happy.visible = mean < 0.98;
      happy.scale.set(1, Math.max(0.02, 1 - mean), 1);
      forced.visible = mean > 0.02;
      forced.scale.set(0.75 + mean * 0.25 + shiver * 4, Math.max(0.05, mean), 1);
      sweat.visible = anger > 0.45 && p.awake > 0.5;
      sweat.position.y = 0.7 - ((t * 0.8) % 1) * 0.7;
      const blink = (t * 0.23) % 1 > 0.965 ? 0.1 : 1;
      const squint = lerp(1, 0.72, anger);
      for (const e of eyes) e.scale.y = Math.max(0.06, blink * squint * lerp(0.1, 1, p.awake));
      const look = Math.sin(t * 0.6);
      for (const q of pupils) q.position.set(look * 0.1, -0.1, 0.19);
      brows.forEach((q, i) => {
        const g = i ? 1 : -1;
        q.rotation.z = g * lerp(-0.12, 0.42, anger);
        q.position.y = lerp(1.04 + Math.sin(t * 1.4) * 0.03, 0.84, anger);
      });
      for (const { string, i } of tags) string.rotation.set(LEAN + Math.sin(t * 1.7 + i * 2) * 0.09, Math.sin(t * 0.9 + i) * 0.35, Math.sin(t * 1.35 + i * 1.7) * 0.16);
    },
  };
}
