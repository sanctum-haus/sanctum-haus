// The toolkit for everything 3D in the game. There are no model files and no picture files:
// each object is made of simple shapes here, with its colors and its soft shading in the corners.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Euler,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  ShapeUtils,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Texture,
  Vector2,
  Vector3,
} from "three";

export type V3 = [number, number, number];
/** A color, or a rule that gives a color for a place and the direction of the surface there. */
export type Paint = number | ((p: Vector3, n: Vector3) => Color);

export const PALETTE = {
  teal: 0x34d9c7,
  amber: 0xe2b670,
  lamp: 0xffb45e,
  red: 0xe22a3a,
  snow: 0xe9f0ff,
  snowShade: 0x9db1df,
  wood: 0x6b4a3a,
  woodDark: 0x3b2a2a,
} as const;
/** The colors of everything that is not yours. */
export const CANDY = { white: 0xf6f3ff, red: PALETTE.red, dark: 0x23263f, pink: 0xff8fa3 } as const;

// ---------------------------------------------------------------- numbers

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Soft noise from 0 to 1. */
export function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => smooth(clamp((x - a) / (b - a)));

// ---------------------------------------------------------------- colors

const colorCache = new Map<number, Color>();
export function rgb(hex: number): Color {
  let c = colorCache.get(hex);
  if (!c) colorCache.set(hex, (c = new Color(hex)));
  return c;
}
export const mix = (a: number | Color, b: number | Color, t: number): Color =>
  (a instanceof Color ? a : rgb(a)).clone().lerp(b instanceof Color ? b : rgb(b), clamp(t));

// ---------------------------------------------------------------- shapes

interface BoxOptions {
  /** Width of the cut on each edge, in meters. It catches the light. */
  c?: number;
  top?: Paint;
}

/** Collects shapes and turns them into 1 mesh for matte parts and 1 for parts that glow. */
export class Shape {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private gPos: number[] = [];
  private gCol: number[] = [];
  private m = new Matrix4();
  private stack: Matrix4[] = [];
  private glowPower = 0;
  /** Below this height a surface gets darker, as if the ground takes light away. */
  ao = 0.9;
  /** How much light is left at the ground: 1 = no shading. */
  aoFloor = 0.5;

  at(x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, s: number | V3 = 1): this {
    this.stack.push(this.m.clone());
    const scale = typeof s === "number" ? new Vector3(s, s, s) : new Vector3(...s);
    this.m.multiply(
      new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, "YXZ")), scale),
    );
    return this;
  }
  end(): this {
    this.m = this.stack.pop() ?? new Matrix4();
    return this;
  }
  /** Parts after this glow with this power, until glow(0). */
  glow(power: number): this {
    this.glowPower = power;
    return this;
  }

  tri(a: Vector3, b: Vector3, c: Vector3, paint: Paint, normals?: [Vector3, Vector3, Vector3]): this {
    const A = a.clone().applyMatrix4(this.m);
    const B = b.clone().applyMatrix4(this.m);
    const C = c.clone().applyMatrix4(this.m);
    const n = B.clone().sub(A).cross(C.clone().sub(A));
    if (n.lengthSq() < 1e-14) return this;
    n.normalize();
    const mir = this.m.determinant() < 0;
    if (mir) n.negate();
    const pts = mir ? [A, C, B] : [A, B, C];
    const ns = normals
      ? (mir ? [normals[0], normals[2], normals[1]] : normals).map((v) => v.clone().transformDirection(this.m))
      : [n, n, n];
    for (let i = 0; i < 3; i++) {
      const p = pts[i]!;
      const nn = ns[i]!;
      const c0 = typeof paint === "number" ? rgb(paint) : paint(p, nn);
      if (this.glowPower > 0) {
        this.gPos.push(p.x, p.y, p.z);
        this.gCol.push(c0.r * this.glowPower, c0.g * this.glowPower, c0.b * this.glowPower);
        continue;
      }
      // Corners near the ground and faces that look down get less light.
      let k = lerp(this.aoFloor, 1, smoothstep(-0.05, this.ao, p.y));
      if (nn.y < -0.3) k *= 0.6;
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(nn.x, nn.y, nn.z);
      this.col.push(c0.r * k, c0.g * k, c0.b * k);
    }
    return this;
  }

  /** A flat face with 3 or more corners. It turns itself so that it looks away from `inside`. */
  face(pts: Vector3[], inside: Vector3, paint: Paint): this {
    const n = pts[1]!.clone().sub(pts[0]!).cross(pts[2]!.clone().sub(pts[0]!));
    const out = pts[0]!.clone().add(pts[2]!).multiplyScalar(0.5).sub(inside);
    const list = n.dot(out) < 0 ? [...pts].reverse() : pts;
    for (let i = 1; i < list.length - 1; i++) this.tri(list[0]!, list[i]!, list[i + 1]!, paint);
    return this;
  }

  /** A box that stands on y = 0, with cut edges. */
  box(w: number, h: number, d: number, paint: Paint, o: BoxOptions = {}): this {
    const X = w / 2;
    const Z = d / 2;
    const e = Math.min(o.c ?? 0.05, X * 0.9, h * 0.45, Z * 0.9);
    const inside = new Vector3(0, h / 2, 0);
    const P = (sx: number, sy: number, sz: number, axis: number) =>
      new Vector3(
        sx * (axis === 0 ? X : X - e),
        sy > 0 ? (axis === 1 ? h : h - e) : axis === 1 ? 0 : e,
        sz * (axis === 2 ? Z : Z - e),
      );
    const S = [-1, 1];
    for (const s of S) {
      this.face([P(s, -1, -1, 0), P(s, 1, -1, 0), P(s, 1, 1, 0), P(s, -1, 1, 0)], inside, paint);
      this.face([P(-1, s, -1, 1), P(1, s, -1, 1), P(1, s, 1, 1), P(-1, s, 1, 1)], inside, s > 0 ? (o.top ?? paint) : paint);
      this.face([P(-1, -1, s, 2), P(1, -1, s, 2), P(1, 1, s, 2), P(-1, 1, s, 2)], inside, paint);
    }
    for (const a of S)
      for (const b of S) {
        this.face([P(a, b, -1, 0), P(a, b, 1, 0), P(a, b, 1, 1), P(a, b, -1, 1)], inside, b > 0 ? (o.top ?? paint) : paint);
        this.face([P(-1, a, b, 1), P(1, a, b, 1), P(1, a, b, 2), P(-1, a, b, 2)], inside, a > 0 ? (o.top ?? paint) : paint);
        this.face([P(a, -1, b, 0), P(a, 1, b, 0), P(a, 1, b, 2), P(a, -1, b, 2)], inside, paint);
        for (const c of S) this.face([P(a, b, c, 0), P(a, b, c, 1), P(a, b, c, 2)], inside, b > 0 ? (o.top ?? paint) : paint);
      }
    return this;
  }

  /** A round shape from pairs of radius and height, from the bottom to the top. */
  lathe(profile: [number, number][], n: number, paint: Paint, round = false): this {
    const ring = (r: number, y: number, i: number) =>
      new Vector3(Math.cos((i / n) * Math.PI * 2) * r, y, Math.sin((i / n) * Math.PI * 2) * r);
    for (let j = 0; j < profile.length - 1; j++) {
      const [r0, y0] = profile[j]!;
      const [r1, y1] = profile[j + 1]!;
      const slope = Math.atan2(r0 - r1, y1 - y0);
      for (let i = 0; i < n; i++) {
        const a = ring(r0, y0, i);
        const b = ring(r0, y0, i + 1);
        const c = ring(r1, y1, i + 1);
        const d = ring(r1, y1, i);
        const N = (k: number) =>
          new Vector3(Math.cos((k / n) * Math.PI * 2) * Math.cos(slope), Math.sin(slope), Math.sin((k / n) * Math.PI * 2) * Math.cos(slope));
        const n0 = round ? N(i) : undefined;
        const n1 = round ? N(i + 1) : undefined;
        if (r0 > 1e-4) this.tri(a, c, b, paint, n0 && n1 ? [n0, n1, n1] : undefined);
        if (r1 > 1e-4) this.tri(a, d, c, paint, n0 && n1 ? [n0, n0, n1] : undefined);
      }
    }
    return this;
  }
  /** A cylinder or a cone that stands on y = 0, with a lid. */
  cyl(r0: number, r1: number, h: number, n: number, paint: Paint, round = false, lid: Paint = paint): this {
    this.lathe([[r0, 0], [r1, h]], n, paint, round);
    if (r1 > 1e-3) this.lathe([[r1, h], [0, h]], n, lid);
    return this;
  }

  /** A closed outline in x and y, pulled along z and centered there. */
  prism(outline: [number, number][], depth: number, paint: Paint, caps: Paint | null = paint): this {
    const pts = outline.map(([x, y]) => new Vector2(x, y));
    if (ShapeUtils.area(pts) < 0) pts.reverse();
    const z = depth / 2;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const A = new Vector3(a.x, a.y, z);
      const B = new Vector3(b.x, b.y, z);
      const C = new Vector3(b.x, b.y, -z);
      const D = new Vector3(a.x, a.y, -z);
      this.tri(A, D, C, paint).tri(A, C, B, paint);
    }
    if (caps !== null)
      for (const f of ShapeUtils.triangulateShape(pts, [])) {
        const [a, b, c] = f.map((i) => pts[i]!) as [Vector2, Vector2, Vector2];
        this.tri(new Vector3(a.x, a.y, z), new Vector3(b.x, b.y, z), new Vector3(c.x, c.y, z), caps);
        this.tri(new Vector3(a.x, a.y, -z), new Vector3(c.x, c.y, -z), new Vector3(b.x, b.y, -z), caps);
      }
    return this;
  }

  /** A soft lump: snow, a cloud, a bush. `rough` moves the surface in and out. */
  blob(rx: number, ry: number, rz: number, paint: Paint, rough = 0.12, seed = 1, rows = 6, cols = 9): this {
    const P = (i: number, j: number) => {
      const v = (j / rows) * Math.PI;
      const u = ((i % cols) / cols) * Math.PI * 2;
      const k = j === 0 || j === rows ? 1 : 1 + (noise((i % cols) * 1.7 + seed * 13, j * 2.3 + seed) - 0.5) * 2 * rough;
      return new Vector3(Math.sin(v) * Math.cos(u) * rx * k, Math.cos(v) * ry * k, Math.sin(v) * Math.sin(u) * rz * k);
    };
    const N = (p: Vector3) => new Vector3(p.x / (rx * rx), p.y / (ry * ry), p.z / (rz * rz)).normalize();
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const a = P(i, j);
        const b = P(i + 1, j);
        const c = P(i + 1, j + 1);
        const d = P(i, j + 1);
        if (j > 0) this.tri(a, b, c, paint, [N(a), N(b), N(c)]);
        if (j < rows - 1) this.tri(a, c, d, paint, [N(a), N(c), N(d)]);
      }
    return this;
  }

  /** A round bar through points: a cable, a rail, a handle. */
  tube(points: Vector3[], r: number, paint: Paint, n = 5): this {
    const rings: Vector3[][] = [];
    // Each ring keeps the direction of the one before it, so that the tube never twists.
    let side = new Vector3();
    points.forEach((p, i) => {
      const t = points[Math.min(i + 1, points.length - 1)]!.clone().sub(points[Math.max(i - 1, 0)]!).normalize();
      if (i === 0) side = t.clone().cross(Math.abs(t.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize();
      else side = side.clone().addScaledVector(t, -side.dot(t)).normalize();
      const top = side.clone().cross(t).normalize();
      rings.push(
        Array.from({ length: n }, (_, k) => {
          const a = (k / n) * Math.PI * 2;
          return p.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(top, Math.sin(a) * r);
        }),
      );
    });
    for (let i = 0; i < rings.length - 1; i++) {
      const mid = points[i]!.clone().add(points[i + 1]!).multiplyScalar(0.5);
      for (let k = 0; k < n; k++)
        this.face([rings[i]![k]!, rings[i]![(k + 1) % n]!, rings[i + 1]![(k + 1) % n]!, rings[i + 1]![k]!], mid, paint);
    }
    return this;
  }

  private static geometry(pos: number[], col: number[], nor?: number[]): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
    if (nor) g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
    g.computeBoundingSphere();
    return g;
  }

  /** The finished object: a group with a matte mesh and, when parts glow, a second mesh named "glow". */
  build(material: MeshStandardMaterial = matte(), shadow = true): Group {
    const g = new Group();
    if (this.pos.length) {
      const mesh = new Mesh(Shape.geometry(this.pos, this.col, this.nor), material);
      mesh.name = "body";
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    if (this.gPos.length) {
      const mesh = new Mesh(Shape.geometry(this.gPos, this.gCol), glowMaterial());
      mesh.name = "glow";
      g.add(mesh);
    }
    return g;
  }
}

/** 1 crystal: a word, a photo or a question of the family. It belongs to you, so it is teal. */
export function crystal(s: Shape, h: number, r: number, color: number, power: number): void {
  const paint: Paint = (p, n) => mix(color, 0xffffff, Math.max(0, n.y) * 0.45 + noise(p.x * 5, p.y * 5) * 0.15);
  s.glow(power);
  s.lathe([[r * 0.7, 0], [r, h * 0.3], [r * 0.82, h * 0.72], [0.001, h]], 6, paint);
  s.glow(0);
}

/** What a model may ask about its moment. Each one takes the numbers that it needs. All but the speed go from 0 to 1. */
export interface Pose {
  /** Meters per second over the ground. */
  speed?: number;
  /** How full it is. */
  load?: number;
  /** What it does right now. Each model says what that is. */
  act?: number;
  /** 0 = all its lamps are off. */
  power?: number;
  /** It grows out of nothing. */
  built?: number;
  /** The way from one shape to the other. Each model says which ones. */
  phase?: number;
  /** 0 = its eyes are closed. */
  awake?: number;
}
export interface Model {
  root: Group;
  update(t: number, dt: number, pose: Pose): void;
}

// ---------------------------------------------------------------- materials

let sharedMatte: MeshStandardMaterial | null = null;
export function matte(): MeshStandardMaterial {
  return (sharedMatte ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }));
}
let sharedMetal: MeshStandardMaterial | null = null;
/** Glossy paint, like a toy. */
export function metal(): MeshStandardMaterial {
  return (sharedMetal ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.02 }));
}
/** Each object gets its own, so that its lights can go out alone: `setPower(group, 0)`. */
function glowMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({ vertexColors: true });
}
let sharedOff: MeshStandardMaterial | null = null;
/** A lamp that is off: dark glass. The moon and the sun still fall on it, so it is a thing and not a hole. */
function offMaterial(): MeshStandardMaterial {
  return (sharedOff ??= new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5, color: new Color(0.06, 0.06, 0.07) }));
}
/** The game is over: what all things share lets go of the old canvas. A new game can use it again. */
export function letGo(): void {
  for (const x of [sharedMatte, sharedMetal, sharedOff, spot, mark]) x?.dispose();
}
/** Without power a sign is only paint in the moonlight. */
const PAINT = new Color(0.2, 0.24, 0.36);
export function setPower(g: Group, power: number): void {
  g.traverse((o) => {
    if (o instanceof Mesh && o.name === "glow") {
      const lamp = (o.userData.lamp ??= o.material) as MeshBasicMaterial;
      lamp.color.setScalar(power);
      o.material = power > 0.02 ? lamp : offMaterial();
    }
    if (o instanceof Mesh && o.name === "sign") {
      const paint = (o.material as MeshBasicMaterial).color.setScalar(1).lerp(PAINT, 1 - power);
      paint.multiplyScalar(o.userData.power as number);
    }
    if (o.name === "halo") {
      const m = (o as Sprite | Mesh).material as SpriteMaterial | MeshBasicMaterial;
      m.opacity = (o.userData.opacity as number) * power;
      o.visible = m.opacity > 0.004;
    }
  });
}

// ---------------------------------------------------------------- soft light without lamps

let spot: Texture | null = null;
/** A round soft spot, used for halos, light on snow, smoke and shadows. */
export function spotTexture(): Texture {
  if (spot) return spot;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(255,255,255,${Math.pow(1 - i / 10, 2.2).toFixed(4)})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  spot = new CanvasTexture(c);
  spot.minFilter = LinearFilter;
  return spot;
}

/** A glow in the air that always looks at the camera. */
export function halo(color: number, size: number, opacity = 0.5): Sprite {
  const s = new Sprite(
    new SpriteMaterial({ map: spotTexture(), color, opacity, transparent: true, blending: AdditiveBlending, depthWrite: false }),
  );
  s.scale.setScalar(size);
  s.name = "halo";
  s.userData.opacity = opacity;
  return s;
}

/** Light of a window or a lamp that lies on the snow. It is flat: without `forceSinglePass`, each picture would draw it 2 times. */
export function pool(color: number, w: number, d: number, opacity = 0.5): Mesh {
  const m = new Mesh(
    new PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: spotTexture(), color, opacity, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, forceSinglePass: true }),
  );
  m.position.y = 0.09;
  m.name = "halo";
  m.userData.opacity = opacity;
  m.renderOrder = 2;
  return m;
}

/** A soft dark spot under an object, so that it stands on the ground. */
export function contact(w: number, d: number, opacity = 0.55): Mesh {
  const m = new Mesh(
    new PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: spotTexture(), color: 0x05071a, opacity, transparent: true, depthWrite: false }),
  );
  m.position.y = 0.05;
  m.renderOrder = 1;
  m.name = "contact";
  return m;
}

// ---------------------------------------------------------------- painted signs

interface SignOptions {
  w: number;
  h: number;
  /** Color of the plate. Without it only the letters are painted. */
  bg?: string;
  fg?: string;
  /** 1 = as bright as the paint, more = it glows in the night. */
  power?: number;
  weight?: number;
}

/** This material (and its picture) belongs to 1 thing. It goes away with it. */
export function own<M extends Material>(m: M): M {
  m.userData.own = true;
  return m;
}

/** A flat sign with words. It looks along +z. "\n" starts a new line. */
export function sign(text: string, o: SignOptions): Mesh {
  const lines = text.split("\n");
  const c = document.createElement("canvas");
  c.height = Math.min(256, 72 * lines.length);
  c.width = Math.min(1024, Math.round((c.height * o.w) / o.h));
  const x = c.getContext("2d")!;
  if (o.bg) {
    x.fillStyle = o.bg;
    x.beginPath();
    x.roundRect(0, 0, c.width, c.height, 0.12 * c.height);
    x.fill();
  }
  const style = (size: number) => `${o.weight ?? 800} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  let size = (c.height / lines.length) * 0.72;
  x.font = style(size);
  const widest = Math.max(...lines.map((l) => x.measureText(l).width));
  if (widest > c.width * 0.9) size *= (c.width * 0.9) / widest;
  x.font = style(size);
  x.fillStyle = o.fg ?? "#ffffff";
  x.textAlign = "center";
  x.textBaseline = "middle";
  lines.forEach((l, i) => x.fillText(l, c.width / 2, (c.height * (i + 0.54)) / lines.length));
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const m = new Mesh(new PlaneGeometry(o.w, o.h), new MeshBasicMaterial({ map, transparent: true, alphaTest: o.bg ? 0 : 0.05 }));
  own(m.material);
  m.userData.power = o.power ?? 0.8;
  m.material.color.setScalar(m.userData.power as number);
  m.name = "sign";
  return m;
}

/** The mark of the company: 1 round plate on everything that it owns, and it can light up. */
interface Plates {
  /** Another plate on this thing. All plates of 1 thing light up together. */
  add(to: Object3D, size: number, at: V3, ry?: number, rx?: number): this;
  blink(on: boolean): void;
}
let mark: Texture | null = null;
function markTexture(): Texture {
  if (mark) return mark;
  const c = document.createElement("canvas");
  c.width = c.height = 192;
  const x = c.getContext("2d")!;
  x.fillStyle = "#e22a3a";
  x.beginPath();
  x.arc(96, 96, 95, 0, Math.PI * 2);
  x.fill();
  x.strokeStyle = x.fillStyle = "#ffffff";
  x.lineWidth = 13;
  x.beginPath();
  x.arc(96, 96, 76, 0, Math.PI * 2);
  x.stroke();
  x.font = '800 112px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  x.textAlign = "center";
  x.textBaseline = "alphabetic";
  x.fillText("R", 98, 136);
  mark = new CanvasTexture(c);
  mark.colorSpace = SRGBColorSpace;
  mark.anisotropy = 4;
  return mark;
}
/** How bright the mark is: always, and while it lights up. */
const MARK = { still: 0.9, lit: 2.2 };
export function plates(): Plates {
  const material = new MeshBasicMaterial({ map: markTexture(), transparent: true });
  material.color.setScalar(MARK.still);
  const all: Mesh[] = [];
  return {
    add(to, size, at, ry = 0, rx = 0) {
      const m = new Mesh(new PlaneGeometry(size, size), material);
      m.position.set(...at);
      m.rotation.set(rx, ry, 0, "YXZ");
      m.name = "sign";
      m.userData.power = MARK.still;
      all.push(m);
      to.add(m);
      return this;
    },
    blink(on) {
      const power = on ? MARK.lit : MARK.still;
      material.color.setScalar(power);
      for (const m of all) {
        m.userData.power = power;
        m.scale.setScalar(on ? 1.25 : 1);
      }
    },
  };
}
