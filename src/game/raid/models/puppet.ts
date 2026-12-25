// Figures with many moving parts that cost 1 draw call each, or 1 for a whole crowd.
// A model is built from groups, as everywhere in the game: legs, wheels, a head. Then all its shapes become 1 mesh, and each
// corner knows its part. In each picture only the places of the parts go to the graphics chip, in a tiny texture:
// 1 row for each figure, 3 dots for each part, and 2 more dots for its color and its light.
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DataTexture,
  FloatType,
  Group,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  Sphere,
  Texture,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { clamp, metal, Shape, type V3 } from "../../kit";

// ---------------------------------------------------------------- the painted signs: 1 picture for all of them

/** Where a sign lies on the common picture, from 0 to 1. */
interface Slot {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}
export interface SignPaint {
  text: string;
  /** Pixels on the common picture. */
  w: number;
  h: number;
  color?: string;
  italic?: boolean;
  /** Something else than words. It gets a canvas of w x h, with 0, 0 in the corner. */
  draw?: (x: CanvasRenderingContext2D, w: number, h: number) => void;
}
const BOOK = 1024;
const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

/** All words that stand on somebody. The background stays clear: the letters lie on the paint below them. */
export class Signs {
  readonly texture: CanvasTexture;
  private slots = new Map<string, Slot>();
  private x: CanvasRenderingContext2D;
  private at = { x: 4, y: 4, high: 0 };
  constructor() {
    const c = document.createElement("canvas");
    c.width = c.height = BOOK;
    this.x = c.getContext("2d")!;
    this.texture = new CanvasTexture(c);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.texture.premultiplyAlpha = true;
  }
  add(name: string, s: SignPaint): this {
    const { x, at } = this;
    if (at.x + s.w > BOOK - 4) Object.assign(at, { x: 4, y: at.y + at.high + 8, high: 0 });
    x.save();
    x.translate(at.x, at.y);
    x.beginPath();
    x.rect(0, 0, s.w, s.h);
    x.clip();
    if (s.draw) s.draw(x, s.w, s.h);
    if (s.text) {
      const lines = s.text.split("\n");
      const style = (size: number) => `${s.italic ? "italic " : ""}900 ${size}px ${FONT}`;
      let size = (s.h / lines.length) * 0.84;
      x.font = style(size);
      size *= Math.min(1, (s.w * 0.94) / Math.max(...lines.map((l) => x.measureText(l).width)));
      x.font = style(size);
      x.fillStyle = s.color ?? "#e22a3a";
      x.textAlign = "center";
      x.textBaseline = "middle";
      lines.forEach((l, i) => x.fillText(l, s.w / 2, (s.h * (i + 0.54)) / lines.length));
    }
    x.restore();
    this.slots.set(name, { u0: at.x / BOOK, v0: 1 - (at.y + s.h) / BOOK, u1: (at.x + s.w) / BOOK, v1: 1 - at.y / BOOK });
    at.x += s.w + 8;
    at.high = Math.max(at.high, s.h);
    return this;
  }
  /** A flat sign that looks along +z. under = the paint below the letters. */
  flat(name: string, w: number, h: number, o: { under?: number; glow?: number; round?: boolean } = {}): Mesh {
    const q = this.slots.get(name);
    if (!q) throw new Error(`No sign with the name ${name}`);
    const g = o.round ? new CircleGeometry(w / 2, 20) : new PlaneGeometry(w, h);
    const uv = g.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, q.u0 + (q.u1 - q.u0) * uv.getX(i), q.v0 + (q.v1 - q.v0) * uv.getY(i));
    const m = new Mesh(g);
    m.name = "flat";
    m.userData.under = o.under ?? 0xffffff;
    m.userData.glow = o.glow ?? 0;
    return m;
  }
}

// ---------------------------------------------------------------- 1 paint for everybody

const TOP = /* glsl */ `
attribute vec4 paint;
attribute vec4 kind;
uniform highp sampler2D uParts;
#ifdef CROWD
  #define FIGURE gl_InstanceID
#else
  #define FIGURE 0
#endif
mat4 partOf() {
  int i = int(kind.x + 0.5) * 3;
  vec4 a = texelFetch(uParts, ivec2(i, FIGURE), 0);
  vec4 b = texelFetch(uParts, ivec2(i + 1, FIGURE), 0);
  vec4 c = texelFetch(uParts, ivec2(i + 2, FIGURE), 0);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}
`;
const LINK = /* glsl */ `
varying vec4 vPaint;
varying vec3 vTint;
varying vec4 vNow;
varying vec2 vSign;
`;

function weave(s: WebGLProgramParametersWithUniforms): void {
  s.vertexShader = s.vertexShader
    .replace("#include <common>", `#include <common>\n${TOP}${LINK}`)
    .replace(
      "#include <beginnormal_vertex>",
      /* glsl */ `mat4 part = partOf();
vec3 objectNormal = mat3(part) * normal;
int last = textureSize(uParts, 0).x;
vec4 coat = texelFetch(uParts, ivec2(last - 2, FIGURE), 0);
vec4 now = texelFetch(uParts, ivec2(last - 1, FIGURE), 0);
vPaint = vec4(paint.rgb * paint.rgb, paint.a * 4.0);
vTint = mix(vec3(1.0), coat.rgb, kind.z / 255.0);
vNow = vec4(now.xy, kind.y / 255.0, 0.0);
vSign = uv;`,
    )
    .replace("#include <begin_vertex>", "vec3 transformed = (part * vec4(position, 1.0)).xyz;");
  s.fragmentShader = s.fragmentShader
    .replace("#include <common>", `#include <common>\nuniform sampler2D uSigns;\n${LINK}`)
    .replace(
      "#include <color_fragment>",
      /* glsl */ `vec4 letters = texture2D(uSigns, vSign);
vec3 coat = vPaint.rgb * vTint * (1.0 - letters.a) + letters.rgb;
float lamp = min(1.0, vPaint.a);
// A lamp that is off still has its paint: it is a thing, and not a hole.
diffuseColor.rgb = coat * (1.0 - lamp * (0.4 + 0.6 * vNow.y));
// Each figure has a little light of its own. The street is dark, and you must know everybody at once.
totalEmissiveRadiance = coat * (vPaint.a * vNow.y + 0.13 * (1.0 - lamp * vNow.y)) + (coat * 0.8 + 0.1) * vNow.x;`,
    )
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.88, 0.5, vNow.z);");
}
function weaveDepth(s: WebGLProgramParametersWithUniforms): void {
  s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${TOP}`).replace("#include <begin_vertex>", "vec3 transformed = (partOf() * vec4(position, 1.0)).xyz;");
}

/** What a figure needs to be drawn: its paint, and the same shape for the shadow. */
interface Coat {
  paint: MeshStandardMaterial;
  shade: MeshDepthMaterial;
  /** The rows with the places of the parts. */
  rows: { value: DataTexture };
}
/** `width` = dots per row. All coats share 2 shaders, and a crowd has 2 more. */
function coatOf(signs: Texture, rows: DataTexture, crowd: boolean): Coat {
  const value = { value: rows };
  const paint = new MeshStandardMaterial({ metalness: 0 });
  // The sun of the shadows sees the back faces, as everywhere in three.js.
  const shade = new MeshDepthMaterial({ side: BackSide });
  if (crowd) paint.defines = { ...paint.defines, CROWD: "" };
  if (crowd) shade.defines = { CROWD: "" };
  paint.onBeforeCompile = (s) => {
    s.uniforms.uParts = value;
    s.uniforms.uSigns = { value: signs };
    weave(s);
  };
  shade.onBeforeCompile = (s) => {
    s.uniforms.uParts = value;
    weaveDepth(s);
  };
  return { paint, shade, rows: value };
}
function rowsOf(parts: number, figures: number): DataTexture {
  const w = parts * 3 + 2;
  return new DataTexture(new Float32Array(w * figures * 4), w, figures, RGBAFormat, FloatType);
}

// ---------------------------------------------------------------- from groups to 1 mesh

export interface Baked {
  geometry: BufferGeometry;
  /** How many parts it has. */
  parts: number;
}
/** A thin shell around everything, seen from inside: a line around the figure. */
export interface Line {
  color: number;
  width: number;
  glow?: number;
}
type Piece = { part: number; mesh: Mesh };

/** All pieces of a model in 1 geometry. */
function melt(pieces: Piece[], parts: number, line?: Line): Baked {
  const pos: number[] = [];
  const nor: number[] = [];
  const paint: number[] = [];
  const kind: number[] = [];
  const uv: number[] = [];
  const c = new Color();
  const put = (p: number, x: number, y: number, z: number, n: V3, r: number, g: number, b: number, glow: number, gloss: number, tint: number, u = 0, v = 0) => {
    pos.push(x, y, z);
    nor.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), 0);
    // The root of the color keeps the dark tones apart in 8 bits.
    for (const k of [r, g, b]) paint.push(Math.round(Math.sqrt(clamp(k)) * 255));
    paint.push(Math.round(clamp(glow / 4) * 255));
    kind.push(p, gloss, tint, 0);
    uv.push(u, v);
  };
  for (const { part, mesh } of pieces) {
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const P = g.attributes.position!;
    if (!g.attributes.normal) g.computeVertexNormals();
    const N = g.attributes.normal!;
    const C = g.attributes.color;
    const U = g.attributes.uv;
    const lamp = mesh.name === "glow";
    const flat = mesh.name === "flat";
    const gloss = (mesh.material as MeshStandardMaterial).roughness < 0.7 ? 255 : 0;
    const tint = mesh.userData.tint ? 255 : 0;
    if (flat) c.set(mesh.userData.under as number);
    for (let i = 0; i < P.count; i++) {
      let [r, gr, b] = flat ? [c.r, c.g, c.b] : [C!.getX(i), C!.getY(i), C!.getZ(i)];
      // A lamp is brighter than white. The color says which one, the 4th number says how bright.
      const power = lamp ? Math.max(1, r, gr, b) : 1;
      r /= power;
      gr /= power;
      b /= power;
      const n: V3 = [N.getX(i), N.getY(i), N.getZ(i)];
      put(part, P.getX(i), P.getY(i), P.getZ(i), n, r, gr, b, lamp ? power : flat ? (mesh.userData.glow as number) : 0, gloss, tint, flat ? U!.getX(i) : 0, flat ? U!.getY(i) : 0);
    }
  }
  if (line) shell(pos, nor, kind, line, put);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Int8Array(nor), 4, true));
  geometry.setAttribute("paint", new BufferAttribute(new Uint8Array(paint), 4, true));
  geometry.setAttribute("kind", new BufferAttribute(new Uint8Array(kind), 4));
  geometry.setAttribute("uv", new BufferAttribute(new Uint16Array(uv.map((x) => Math.round(x * 65535))), 2, true));
  return { geometry, parts };
}
/** The shell: each corner goes out along the middle of all directions that meet there. */
function shell(pos: number[], nor: number[], kind: number[], line: Line, put: (p: number, x: number, y: number, z: number, n: V3, r: number, g: number, b: number, glow: number, gloss: number, tint: number) => void): void {
  const n = pos.length / 3;
  const key = (i: number) => `${kind[i * 4]}|${Math.round(pos[i * 3]! * 500)}|${Math.round(pos[i * 3 + 1]! * 500)}|${Math.round(pos[i * 3 + 2]! * 500)}`;
  const out = new Map<string, Vector3>();
  for (let i = 0; i < n; i++) {
    const v = out.get(key(i)) ?? new Vector3();
    out.set(key(i), v.add(new Vector3(nor[i * 4]!, nor[i * 4 + 1]!, nor[i * 4 + 2]!)));
  }
  for (const v of out.values()) v.normalize().multiplyScalar(line.width);
  const c = new Color(line.color);
  for (let i = 0; i < n; i += 3)
    for (const k of [0, 2, 1]) {
      const j = i + k;
      const v = out.get(key(j))!;
      put(kind[j * 4]!, pos[j * 3]! + v.x, pos[j * 3 + 1]! + v.y, pos[j * 3 + 2]! + v.z, [v.x / line.width, v.y / line.width, v.z / line.width], c.r, c.g, c.b, line.glow ?? 0, 0, 0);
    }
}

/**
 * Builds the parts of a model. The drawings run only for the first one of its kind: the next one gets the same mesh, and
 * only its own groups.
 */
export class Build {
  readonly rig = new Group();
  readonly nodes: Object3D[] = [];
  private pieces: Piece[] = [];
  constructor(readonly first: boolean, readonly signs: Signs, readonly eye: Eye) {}
  /** A group without a shape: something that others turn around. */
  joint(to: Object3D, x = 0, y = 0, z = 0): Group {
    const g = new Group();
    g.position.set(x, y, z);
    to.add(g);
    return g;
  }
  /** A part that moves. tint: its color comes from the figure, and the shape is painted white. */
  part(to: Object3D, at: V3, draw: (s: Shape) => void, o: { matte?: boolean; tint?: boolean; ao?: number } = {}): Group {
    const g = this.joint(to, ...at);
    this.nodes.push(g);
    this.on(g, draw, o);
    return g;
  }
  /** More shapes on a part that exists. */
  on(part: Object3D, draw: (s: Shape) => void, o: { matte?: boolean; tint?: boolean; ao?: number } = {}): void {
    if (!this.first) return;
    const s = new Shape();
    s.aoFloor = o.ao ?? 1;
    draw(s);
    for (const mesh of s.build(o.matte ? undefined : metal()).children as Mesh[]) {
      if (o.tint && mesh.name === "body") mesh.userData.tint = true;
      this.pieces.push({ part: this.nodes.indexOf(part), mesh });
    }
  }
  /** A sign from the common picture, on a part that exists. */
  sign(part: Object3D, make: () => Mesh, x: number, y: number, z: number, ry = 0, rx = 0): void {
    if (!this.first) return;
    const m = make();
    m.rotation.set(rx, ry, 0, "YXZ");
    m.position.set(x, y, z);
    m.updateMatrix();
    m.geometry.applyMatrix4(m.matrix);
    this.pieces.push({ part: this.nodes.indexOf(part), mesh: m });
  }
  /** A finished model from models/enemies.ts. Each of its groups becomes a part. */
  adopt(model: Object3D): void {
    this.rig.add(model);
    const all: Mesh[] = [];
    model.traverse((n) => void (n instanceof Mesh && (n.name === "body" || n.name === "glow") && all.push(n)));
    for (const mesh of all) {
      const node = mesh.parent!;
      let part = this.nodes.indexOf(node);
      if (part < 0) part = this.nodes.push(node) - 1;
      if (this.first) this.pieces.push({ part, mesh });
      // Only its shape was needed. The group stays and moves.
      node.remove(mesh);
    }
  }
  bake(line?: Line): Baked {
    return melt(this.pieces, this.nodes.length, line);
  }
}

// ---------------------------------------------------------------- 1 figure

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
function seen(n: Object3D | null, rig: Object3D): boolean {
  for (; n && n !== rig; n = n.parent) if (!n.visible) return false;
  return true;
}
function write(out: Float32Array, at: number, nodes: readonly Object3D[], rig: Object3D, color: Color, flash: number, light: number): void {
  for (const n of nodes) {
    const e = (seen(n, rig) ? n.matrixWorld : HIDDEN).elements;
    for (let r = 0; r < 3; r++) {
      out[at++] = e[r]!;
      out[at++] = e[r + 4]!;
      out[at++] = e[r + 8]!;
      out[at++] = e[r + 12]!;
    }
  }
  out[at++] = color.r;
  out[at++] = color.g;
  out[at++] = color.b;
  out[at++] = 1;
  out[at++] = flash;
  out[at] = light;
}

/** 1 big figure. Its groups live outside of the scene: they only say where the parts are. */
export class Puppet {
  readonly mesh: Mesh;
  readonly color = new Color(1, 1, 1);
  /** 0 to 1: right after a hit. */
  flash = 0;
  /** 0 = all its lamps are off. */
  light = 1;
  private coat: Coat;
  constructor(readonly rig: Object3D, private nodes: readonly Object3D[], baked: Baked, signs: Texture) {
    this.coat = coatOf(signs, rowsOf(baked.parts, 1), false);
    this.mesh = new Mesh(baked.geometry, this.coat.paint);
    this.mesh.customDepthMaterial = this.coat.shade;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.draw();
  }
  draw(): void {
    const t = this.coat.rows.value;
    this.rig.updateMatrixWorld(true);
    write(t.image.data as unknown as Float32Array, 0, this.nodes, this.rig, this.color, this.flash, this.light);
    t.needsUpdate = true;
  }
  free(): void {
    this.coat.paint.dispose();
    this.coat.shade.dispose();
    this.coat.rows.value.dispose();
  }
}

/** Many figures of 1 kind in 1 call. All use the same groups, 1 after the other. */
export class Crowd {
  readonly mesh: Mesh;
  readonly color = new Color(1, 1, 1);
  private geometry = new InstancedBufferGeometry();
  private coat: Coat;
  private n = 0;
  constructor(readonly rig: Object3D, private nodes: readonly Object3D[], private baked: Baked, signs: Texture, private room: number) {
    this.coat = coatOf(signs, rowsOf(baked.parts, room), true);
    for (const [name, a] of Object.entries(baked.geometry.attributes)) this.geometry.setAttribute(name, a);
    this.geometry.instanceCount = 0;
    this.mesh = new Mesh(this.geometry, this.coat.paint);
    this.mesh.customDepthMaterial = this.coat.shade;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    // They are everywhere on the street, so nobody has to ask if 1 of them is in the picture.
    this.mesh.frustumCulled = false;
    this.geometry.boundingSphere = new Sphere(new Vector3(), 60);
    this.mesh.visible = false;
  }
  begin(): void {
    this.n = 0;
  }
  /** The groups stand where the next figure has its parts. */
  add(flash: number, light: number): void {
    if (this.n >= this.room) this.grow();
    const t = this.coat.rows.value;
    this.rig.updateMatrixWorld(true);
    write(t.image.data as unknown as Float32Array, this.n * t.image.width * 4, this.nodes, this.rig, this.color, flash, light);
    this.n++;
  }
  end(): void {
    this.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) this.coat.rows.value.needsUpdate = true;
  }
  /** After many nights there are more of them than anybody has thought. */
  private grow(): void {
    const old = this.coat.rows.value;
    this.room *= 2;
    const next = rowsOf(this.baked.parts, this.room);
    (next.image.data as unknown as Float32Array).set(old.image.data as unknown as Float32Array);
    this.coat.rows.value = next;
    old.dispose();
  }
  /** What the chip has to prepare before the first one comes. */
  get shade(): MeshDepthMaterial {
    return this.coat.shade;
  }
  free(): void {
    this.geometry.dispose();
    this.coat.paint.dispose();
    this.coat.shade.dispose();
    this.coat.rows.value.dispose();
  }
}

// ---------------------------------------------------------------- where the camera is

/** The way to the camera. Each figure that is drawn writes it down: some of them always show you a piece of their face. */
export class Eye {
  readonly to = new Vector3(0.57, 0.59, 0.57);
  /** The angle around y under which the camera stands. */
  yaw = Math.PI / 4;
  watch(m: Mesh): void {
    m.onBeforeRender = (_r, _s, camera) => {
      this.to.setFromMatrixColumn(camera.matrixWorld, 2);
      this.yaw = Math.atan2(this.to.x, this.to.z);
    };
  }
  /** Somebody who goes this way turns so far to the camera that you see who it is. limit = how far away he may look. */
  half(way: number, limit: number): number {
    return this.yaw + clamp(turn(way - this.yaw), -limit, limit);
  }
}
/** An angle between -180 and 180 degrees. */
export function turn(a: number): number {
  a %= Math.PI * 2;
  return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a;
}
/** Goes from angle a to angle b on the short way. */
export const swing = (a: number, b: number, k: number): number => a + turn(b - a) * clamp(k);
