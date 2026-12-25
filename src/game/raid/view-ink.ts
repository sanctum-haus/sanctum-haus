// Everything flat in the picture of the raid: words, numbers, lights, rings, bars, lightning.
// 1 picture with all letters and shapes, and 1 list for each of 2 layers: so 200 words cost 2 calls, not 200.
import {
  CanvasTexture, Color, CustomBlending, DynamicDrawUsage, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, LinearFilter, LinearMipmapLinearFilter,
  Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, Vector3, type PerspectiveCamera,
} from "three";

/** The colors of the raid. Teal = yours, red = theirs, gold = points. */
export const TINT = {
  teal: new Color(0x58f7e4),
  deep: new Color(0x34d9c7),
  red: new Color(0xff5164),
  hot: new Color(0xff2a3c),
  gold: new Color(0xffc24d),
  white: new Color(0xffffff),
  ice: new Color(0x9fd8ff),
  gray: new Color(0x9aa4c0),
  bolt: new Color(0xc9d6ff),
  shade: new Color(0x05071a),
} as const;
export const EDGE = {
  teal: new Color(0x04302f),
  red: new Color(0x3a0410),
  gold: new Color(0x3a1c02),
  night: new Color(0x0b0a24),
} as const;

/** A piece of the picture. ratio = width : height. */
export interface Cell {
  u: number;
  v: number;
  w: number;
  h: number;
  ratio: number;
}
const SIZE = 1024;
const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
const GLYPHS = "0123456789+-x";

/** White = the color of the word, black = its edge. So 1 picture is enough for each color. */
class Atlas {
  readonly texture: CanvasTexture;
  readonly glyphs: Cell[] = [];
  readonly spot: Cell;
  readonly star: Cell;
  readonly arrow: Cell;
  readonly beam: Cell;
  readonly flake: Cell;
  readonly stamp: Cell;
  readonly heart: Cell;
  readonly drop: Cell;
  readonly mark: Cell;
  readonly coin: Cell;
  private readonly g: CanvasRenderingContext2D;
  private readonly cells = new Map<string, Cell>();
  private x = 0;
  private y = 0;
  private row = 0;

  constructor(no: string) {
    const c = document.createElement("canvas");
    c.width = c.height = SIZE;
    this.g = c.getContext("2d")!;
    this.texture = new CanvasTexture(c);
    this.texture.premultiplyAlpha = true;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.anisotropy = 2;
    this.stamp = this.stampOf(no);
    this.spot = this.draw(126, 126, (g) => {
      const f = g.createRadialGradient(0, 0, 0, 0, 0, 61);
      for (let i = 0; i <= 10; i++) f.addColorStop(i / 10, `rgba(255,255,255,${Math.pow(1 - i / 10, 2.2).toFixed(4)})`);
      g.fillStyle = f;
      g.fillRect(-63, -63, 126, 126);
    });
    // A star with 8 points: right there, something was hit.
    this.star = this.draw(190, 190, (g) => {
      const path = (k: number) => {
        g.beginPath();
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2 + 0.2;
          const r = (i % 2 ? 40 : i % 4 ? 92 : 74) * k;
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.closePath();
      };
      g.fillStyle = "#000";
      path(1);
      g.fill();
      g.fillStyle = "#fff";
      path(0.84);
      g.fill();
    });
    this.arrow = this.draw(110, 96, (g) => {
      const path = () => {
        g.beginPath();
        g.moveTo(-34, -28);
        g.lineTo(0, -12);
        g.lineTo(34, -28);
        g.lineTo(0, 30);
        g.closePath();
      };
      this.inked(g, path, 16);
    });
    // Light that is thin at both ends: a beam, a trail, a piece of lightning.
    this.beam = this.draw(250, 40, (g) => {
      for (let y = -18; y <= 18; y++) {
        const k = Math.pow(1 - Math.abs(y) / 19, 2);
        const f = g.createLinearGradient(-122, 0, 122, 0);
        f.addColorStop(0, "rgba(255,255,255,0)");
        f.addColorStop(0.12, `rgba(255,255,255,${k})`);
        f.addColorStop(0.88, `rgba(255,255,255,${k})`);
        f.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = f;
        g.fillRect(-122, y, 244, 1);
      }
    });
    this.flake = this.draw(70, 70, (g) => {
      g.strokeStyle = "#fff";
      g.lineWidth = 6;
      g.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        g.beginPath();
        g.moveTo(Math.cos(a) * 26, Math.sin(a) * 26);
        g.lineTo(-Math.cos(a) * 26, -Math.sin(a) * 26);
        g.stroke();
      }
    });
    this.heart = this.draw(96, 90, (g) => {
      this.inked(g, () => {
        g.beginPath();
        g.moveTo(0, 30);
        g.bezierCurveTo(-52, -6, -26, -44, 0, -16);
        g.bezierCurveTo(26, -44, 52, -6, 0, 30);
      }, 14);
    });
    this.drop = this.draw(60, 84, (g) => {
      this.inked(g, () => {
        g.beginPath();
        g.moveTo(0, -30);
        g.bezierCurveTo(28, 6, 20, 30, 0, 30);
        g.bezierCurveTo(-20, 30, -28, 6, 0, -30);
      }, 10);
    });
    // 4 corners and a dot: Jocasta has seen you.
    this.mark = this.draw(150, 150, (g) => {
      const path = () => {
        g.beginPath();
        for (let i = 0; i < 4; i++) {
          const x = i % 2 ? 1 : -1;
          const y = i > 1 ? 1 : -1;
          g.moveTo(x * 26, y * 56);
          g.lineTo(x * 56, y * 56);
          g.lineTo(x * 56, y * 26);
        }
      };
      g.lineCap = g.lineJoin = "round";
      g.strokeStyle = "#000";
      g.lineWidth = 24;
      path();
      g.stroke();
      g.strokeStyle = "#fff";
      g.lineWidth = 12;
      path();
      g.stroke();
    });
    // A coin: a thick rim, and a star in the middle. Gray is a darker gold.
    this.coin = this.draw(100, 100, (g) => {
      const disc = (r: number, paint: string) => {
        g.fillStyle = paint;
        g.beginPath();
        g.arc(0, 0, r, 0, 7);
        g.fill();
      };
      disc(46, "#000");
      disc(39, "#fff");
      disc(29, "#a8a8a8");
      g.fillStyle = "#fff";
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        g.lineTo(Math.cos(a) * (i % 2 ? 9 : 21), Math.sin(a) * (i % 2 ? 9 : 21));
      }
      g.fill();
    });
    for (const c of GLYPHS) this.glyphs.push(this.cell(c, 84));
  }

  private inked(g: CanvasRenderingContext2D, path: () => void, edge: number): void {
    g.lineJoin = "round";
    g.strokeStyle = g.fillStyle = "#000";
    g.lineWidth = edge;
    path();
    g.fill();
    g.stroke();
    g.fillStyle = "#fff";
    path();
    g.fill();
  }

  private draw(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): Cell {
    if (this.x + w > SIZE) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    // Full? Then the new word takes the place of the first line of words. It never comes to that with the texts of today.
    if (this.y + h > SIZE) this.x = this.y = this.row = 0;
    const { g, x, y } = this;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.clearRect(x, y, w, h);
    g.translate(x + w / 2, y + h / 2);
    paint(g);
    g.restore();
    this.x += w;
    this.row = Math.max(this.row, h);
    this.texture.needsUpdate = true;
    // 1 pixel of room, so that no word shows the edge of its neighbor.
    return { u: (x + 1) / SIZE, v: 1 - (y + h - 1) / SIZE, w: (w - 2) / SIZE, h: (h - 2) / SIZE, ratio: (w - 2) / (h - 2) };
  }

  private cell(text: string, px: number): Cell {
    const { g } = this;
    const font = `900 ${px}px ${FONT}`;
    g.font = font;
    const w = Math.min(SIZE, Math.ceil(g.measureText(text).width) + px * 0.34);
    return this.draw(w, Math.ceil(px * 1.2), (g) => {
      g.font = font;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.strokeStyle = "#000";
      g.lineWidth = px * 0.24;
      g.strokeText(text, 0, px * 0.05, w - px * 0.3);
      g.fillStyle = "#fff";
      g.fillText(text, 0, px * 0.05, w - px * 0.3);
    });
  }

  /** The NO of the player: a rubber stamp with a frame. */
  private stampOf(text: string): Cell {
    const { g } = this;
    const px = 190;
    const font = `900 ${px}px ${FONT}`;
    g.font = font;
    const w = Math.min(SIZE, Math.ceil(g.measureText(text).width) + 120);
    return this.draw(w, 268, (g) => {
      g.font = font;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      const box = (r: number) => {
        g.beginPath();
        g.roundRect(-w / 2 + 22, -112, w - 44, 224, r);
      };
      g.strokeStyle = "#000";
      g.lineWidth = 40;
      box(30);
      g.stroke();
      g.lineWidth = 34;
      g.strokeText(text, 0, 14, w - 90);
      g.strokeStyle = "#fff";
      g.lineWidth = 17;
      box(30);
      g.stroke();
      g.fillStyle = "#fff";
      g.fillText(text, 0, 14, w - 90);
      // The rubber is old: some spots have no ink.
      g.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 46; i++) {
        const q = Math.sin(i * 91.7) * 43758.5;
        const s = Math.sin(i * 47.3) * 23421.6;
        g.beginPath();
        g.arc((q - Math.floor(q) - 0.5) * w * 0.9, (s - Math.floor(s) - 0.5) * 220, 1.4 + (i % 4), 0, 7);
        g.fill();
      }
      g.globalCompositeOperation = "source-over";
    });
  }

  /** A word. It is painted 1 time, the first time that somebody needs it. */
  word(text: string): Cell {
    let c = this.cells.get(text);
    if (!c) this.cells.set(text, (c = this.cell(text, text.length > 16 ? 54 : 78)));
    return c;
  }
}

const STRIDE = 20;
const enum Kind {
  Picture,
  Ring,
  Bar,
  Arc,
}
const enum Mode {
  Air,
  /** Nothing in the world covers it. */
  Top,
  Ground,
}

/** 1 list of flat things = 1 draw call. */
class Layer {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly data: Float32Array;
  private readonly buffer: InstancedInterleavedBuffer;
  n = 0;

  constructor(readonly max: number, material: ShaderMaterial, order: number) {
    const g = new InstancedBufferGeometry();
    const q = new PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute("position", q.attributes.position!);
    this.data = new Float32Array(max * STRIDE);
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE, 1);
    this.buffer.setUsage(DynamicDrawUsage);
    ["iA", "iB", "iC", "iD", "iE"].forEach((name, i) => g.setAttribute(name, new InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    g.instanceCount = 0;
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }
  put(
    x: number, y: number, z: number, rot: number, w: number, h: number, mode: number, kind: number, a: number, b: number, c: number, d: number,
    tint: Color, power: number, opacity: number, edge: Color, solid: number,
  ): void {
    if (this.n >= this.max || opacity <= 0.003) return;
    const o = this.n++ * STRIDE;
    const f = this.data;
    f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = rot;
    f[o + 4] = w; f[o + 5] = h; f[o + 6] = mode; f[o + 7] = kind;
    f[o + 8] = a; f[o + 9] = b; f[o + 10] = c; f[o + 11] = d;
    f[o + 12] = tint.r * power; f[o + 13] = tint.g * power; f[o + 14] = tint.b * power; f[o + 15] = opacity;
    f[o + 16] = edge.r; f[o + 17] = edge.g; f[o + 18] = edge.b; f[o + 19] = solid;
  }
  send(): void {
    const g = this.mesh.geometry;
    g.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.n * STRIDE);
    this.buffer.needsUpdate = true;
  }
}

const VERTEX = `
attribute vec4 iA, iB, iC, iD, iE;
varying vec2 q; varying vec2 uvs; varying vec4 par; varying vec4 tint; varying vec4 edge; varying vec2 size; varying float kind;
void main(){
  float s = sin(iA.w), c = cos(iA.w);
  vec2 p = position.xy * iB.xy;
  vec3 at = iA.xyz;
  if (iB.z > 1.5) at += vec3(p.x * c - p.y * s, 0.0, -p.x * s - p.y * c);
  else {
    p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    at += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * p.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * p.y;
  }
  vec4 view = viewMatrix * vec4(at, 1.0);
  vec4 clip = projectionMatrix * view;
  // What lies on the snow counts as half a meter nearer, so that a small hill does not cut it. But a robe still hides it.
  if (iB.z > 1.5) { float z = view.z + 0.5; clip.z = (projectionMatrix[2][2] * z + projectionMatrix[3][2]) / -z * clip.w; }
  else if (iB.z > 0.5) clip.z = -0.98 * clip.w;
  gl_Position = clip;
  q = position.xy * 2.0; uvs = iC.xy + (position.xy + 0.5) * iC.zw; par = iC; tint = iD; edge = iE; size = iB.xy; kind = iB.w;
}`;
const FRAGMENT = `
uniform sampler2D uMap;
varying vec2 q; varying vec2 uvs; varying vec4 par; varying vec4 tint; varying vec4 edge; varying vec2 size; varying float kind;
void main(){
  float full = 0.0, all = 0.0;
  if (kind < 0.5) { vec4 m = texture2D(uMap, uvs); full = m.r; all = m.a; }
  else if (kind < 1.5) {
    // A ring. par = where it begins, how much light is inside, number of dashes, turn.
    float d = length(q), w = fwidth(d) + 0.004;
    float r = smoothstep(par.x - w, par.x + w, d) * (1.0 - smoothstep(1.0 - 2.0 * w, 1.0, d));
    if (par.z > 0.5) { float a = fract(atan(q.y, q.x) / 6.2831853 * par.z + par.w); r *= smoothstep(0.0, 0.06, a) * (1.0 - smoothstep(0.6, 0.66, a)); }
    full = all = r + par.y * (1.0 - step(1.0, d)) * d * d;
  } else if (kind < 2.5) {
    // A bar. par = how much is left, how much there was a moment ago, number of pieces.
    vec2 px = (q * 0.5 + 0.5) * size; float e = size.y * 0.17; float r = size.y * 0.42;
    vec2 k = abs(px - size * 0.5) - size * 0.5 + r; float d = length(max(k, 0.0)) - r;
    float w = fwidth(px.y);
    all = 1.0 - smoothstep(-w, 0.0, d);
    float x = (px.x - e) / (size.x - 2.0 * e); float inside = 1.0 - smoothstep(-e - w, -e, d);
    float now = step(x, par.x), was = step(x, par.y);
    float gap = par.z > 1.5 ? step(0.1, fract(x * par.z)) + step(x * par.z, 1.0) : 1.0;
    vec3 c = mix(edge.rgb, vec3(1.0), was * (1.0 - now) * inside);
    c = mix(c, tint.rgb * (0.72 + 0.4 * step(size.y * 0.52, px.y)), now * inside * min(1.0, gap));
    gl_FragColor = vec4(c * all * tint.a, all * tint.a);
    return;
  } else {
    // A clock: a dark plate and an arc that gets shorter. par.x = how much is left.
    float d = length(q), w = fwidth(d);
    float a = fract(0.25 - atan(q.y, q.x) / 6.2831853);
    all = 1.0 - smoothstep(1.0 - w, 1.0, d);
    float r = smoothstep(0.42, 0.42 + w, d) * (1.0 - smoothstep(0.8, 0.8 + w, d));
    full = r * (step(a, par.x) * 0.85 + 0.15);
  }
  vec3 c = tint.rgb * full + edge.rgb * max(0.0, all - full);
  gl_FragColor = vec4(c * tint.a, all * tint.a * edge.a);
}`;

/** Rings are made of this: 0.9 = thin. */
export const THIN = 0.93;

export class Ink {
  readonly group = new Group();
  readonly atlas: Atlas;
  readonly material: ShaderMaterial;
  /** What lies on the snow, and what stands in the air. */
  private readonly low: Layer;
  private readonly high: Layer;
  /** Directions of the picture, in the world. */
  readonly right = new Vector3(1, 0, 0);
  readonly up = new Vector3(0, 1, 0);
  /** Turns a word on the snow so that you can read it. */
  yaw = 0;
  /** Meters that 1 pixel shows, in the middle of the street. */
  meters = 0.03;
  /** Behind the first page: nobody has asked for this battle, so it flashes less. */
  dim = false;
  private readonly digits: number[] = [];

  constructor(no: string, small: boolean) {
    this.atlas = new Atlas(no);
    this.material = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { uMap: { value: this.atlas.texture } }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    });
    this.low = new Layer(small ? 200 : 320, this.material, 3);
    this.high = new Layer(small ? 420 : 600, this.material, 20);
    this.group.add(this.low.mesh, this.high.mesh);
  }
  begin(camera: PerspectiveCamera, meters: number): void {
    this.low.n = this.high.n = 0;
    const e = camera.matrixWorld.elements;
    this.right.set(e[0]!, e[1]!, e[2]!);
    this.up.set(e[4]!, e[5]!, e[6]!);
    this.yaw = Math.atan2(-e[2]!, e[0]!);
    this.meters = meters;
  }
  end(): void {
    this.low.send();
    this.high.send();
  }
  get count(): number {
    return this.low.n + this.high.n;
  }
  /** A laptop or bigger. There the same battle covers so many pixels that it needs less light. */
  get big(): boolean {
    return this.meters < 0.055;
  }
  /** So many pixels high at least. */
  least(meters: number, pixels: number): number {
    return Math.max(meters, pixels * this.meters);
  }
  /** The same for a word that hits. On a big screen it stops growing: 20 big words that come and go in 1 second are a flicker, and that can hurt somebody with epilepsy. */
  word(meters: number, pixels: number, most = 1.6): number {
    return Math.max(Math.min(meters, pixels * most * this.meters), pixels * this.meters);
  }

  /** A picture of the atlas that looks at the camera. h = its height in meters. solid: 0 = light, 1 = paint. top: nothing covers it. */
  air(c: Cell, x: number, y: number, z: number, h: number, tint: Color, opacity = 1, edge: Color = EDGE.night, rot = 0, wide = 1, solid = 1, power = 1.15, top = true): void {
    this.high.put(x, y, z, rot, h * c.ratio * wide, h, top ? Mode.Top : Mode.Air, Kind.Picture, c.u, c.v, c.w, c.h, tint, power, opacity, edge, solid);
  }
  /** A picture that lies on the snow. */
  ground(c: Cell, x: number, y: number, z: number, h: number, tint: Color, opacity = 1, edge: Color = EDGE.night, rot = 0, wide = 1, solid = 1, power = 1): void {
    this.low.put(x, y, z, this.yaw + rot, h * c.ratio * wide, h, Mode.Ground, Kind.Picture, c.u, c.v, c.w, c.h, tint, power, opacity, edge, solid);
  }
  /** A soft light in the air, hidden by what stands before it. */
  glow(x: number, y: number, z: number, size: number, tint: Color, opacity: number, top = false): void {
    const c = this.atlas.spot;
    this.high.put(x, y, z, 0, size, size, top ? Mode.Top : Mode.Air, Kind.Picture, c.u, c.v, c.w, c.h, tint, 1, opacity, EDGE.night, 0);
  }
  /** A soft light on the snow. solid = 1 with a dark color is a shadow. */
  pool(x: number, y: number, z: number, w: number, d: number, tint: Color, opacity: number, solid = 0): void {
    const c = this.atlas.spot;
    this.low.put(x, y, z, 0, w, d, Mode.Ground, Kind.Picture, c.u, c.v, c.w, c.h, tint, 1, opacity, EDGE.night, solid);
  }
  /** A ring on the snow. from = where the line begins (0 to 1), fill = light inside, dashes, turn. */
  ring(x: number, y: number, z: number, r: number, tint: Color, opacity: number, from = THIN, fill = 0, dashes = 0, turn = 0, power = 1.2): void {
    this.low.put(x, y, z, 0, r * 2, r * 2, Mode.Ground, Kind.Ring, from, fill, dashes, turn, tint, power, opacity, EDGE.night, 0.35);
  }
  /** The same ring, but it stands in the air and looks at the camera. */
  hoop(x: number, y: number, z: number, r: number, tint: Color, opacity: number, from = 0.8, dashes = 0, turn = 0, power = 1.3): void {
    this.high.put(x, y, z, 0, r * 2, r * 2, Mode.Top, Kind.Ring, from, 0, dashes, turn, tint, power, opacity, EDGE.night, 0.3);
  }
  /** A coin that turns in the air. */
  coin(x: number, y: number, z: number, h: number, turn: number, opacity = 1): void {
    this.air(this.atlas.coin, x, y, z, h, TINT.gold, opacity, EDGE.gold, 0.2, Math.max(0.2, Math.abs(Math.cos(turn))), 1, 1.2);
  }
  bar(x: number, y: number, z: number, w: number, h: number, k: number, was: number, tint: Color, pieces = 0, opacity = 0.95): void {
    this.high.put(x, y, z, 0, w, h, Mode.Top, Kind.Bar, k, was, pieces, 0, tint, 1, opacity, EDGE.night, 1);
  }
  clock(x: number, y: number, z: number, r: number, k: number, tint: Color, opacity = 0.95): void {
    this.high.put(x, y, z, 0, r * 2, r * 2, Mode.Top, Kind.Arc, k, 0, 0, 0, tint, 1.1, opacity, EDGE.night, 0.85);
  }
  /** A line of light between 2 points. It is as long on the screen as the way between them. */
  line(ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, tint: Color, opacity: number, power = 1.6, top = true): void {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const { right: r, up: u } = this;
    const px = dx * r.x + dy * r.y + dz * r.z;
    const py = dx * u.x + dy * u.y + dz * u.z;
    const c = this.atlas.beam;
    this.high.put((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, Math.atan2(py, px), Math.sqrt(px * px + py * py) * 1.12, width, top ? Mode.Top : Mode.Air, Kind.Picture, c.u, c.v, c.w, c.h, tint, power, opacity, EDGE.night, 0);
  }
  /** A whole number, sign first. sign: 10 = "+", 11 = "-", 12 = "x", -1 = none. */
  number(n: number, sign: number, x: number, y: number, z: number, h: number, tint: Color, opacity: number, edge: Color = EDGE.gold, power = 1.15): void {
    const { digits: d, atlas, right: r } = this;
    d.length = 0;
    let q = Math.max(0, Math.round(n));
    do {
      d.push(q % 10);
      q = Math.floor(q / 10);
    } while (q > 0);
    if (sign >= 0) d.push(sign);
    let wide = 0;
    // The edges of 2 letters lie over each other.
    for (const i of d) wide += atlas.glyphs[i]!.ratio - 0.24;
    let at = (-wide / 2) * h;
    for (let i = d.length - 1; i >= 0; i--) {
      const c = atlas.glyphs[d[i]!]!;
      const w = (c.ratio - 0.24) * h;
      at += w / 2;
      this.high.put(x + r.x * at, y + r.y * at, z + r.z * at, 0, c.ratio * h, h, Mode.Top, Kind.Picture, c.u, c.v, c.w, c.h, tint, power, opacity, edge, 1);
      at += w / 2;
    }
  }
  dispose(): void {
    this.low.mesh.geometry.dispose();
    this.high.mesh.geometry.dispose();
    this.material.dispose();
    this.atlas.texture.dispose();
  }
}
