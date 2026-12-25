// Snow, sparks, smoke, flying paper, flying crystals, beams and rings.
// The graphics chip moves the particles by itself: we only write down where each one starts.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Points,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { clamp, crystal, PALETTE, rgb, Shape, spotTexture } from "./kit";

type Dust = "snow" | "spark" | "smoke" | "glint" | "drop";

interface Recipe {
  count: number;
  color: number;
  size: number;
  grow: number;
  speed: number;
  up: number;
  gravity: number;
  life: number;
  /** 0 = light, 1 = matter. */
  solid: number;
}
const RECIPES: Record<Dust, Recipe> = {
  snow: { count: 14, color: 0xe6eeff, size: 0.34, grow: 1.6, speed: 2.1, up: 2.4, gravity: -6.5, life: 0.75, solid: 1 },
  spark: { count: 18, color: 0xffd08a, size: 0.17, grow: -0.7, speed: 5, up: 3.6, gravity: -11, life: 0.65, solid: 0 },
  smoke: { count: 10, color: 0x4b5072, size: 1.1, grow: 2.4, speed: 0.7, up: 1.6, gravity: 0.5, life: 2, solid: 1 },
  glint: { count: 16, color: PALETTE.teal, size: 0.24, grow: -0.6, speed: 2, up: 2.6, gravity: -1.2, life: 1.1, solid: 0 },
  drop: { count: 20, color: 0x2a130a, size: 0.3, grow: -0.2, speed: 3.4, up: 4.2, gravity: -12, life: 0.9, solid: 1 },
};

interface DustOptions {
  count?: number;
  color?: number;
  size?: number;
  speed?: number;
  up?: number;
  life?: number;
  /** Size of the place where the particles start. */
  spread?: number;
}

export interface Fx {
  group: Group;
  dust(kind: Dust, at: Vector3, o?: DustOptions): void;
  paper(at: Vector3, count?: number, power?: number): void;
  beam(a: Vector3, b: Vector3, color?: number, width?: number, life?: number): void;
  ring(at: Vector3, radius: number, color?: number, life?: number): void;
  /** A crystal flies in an arc from one place to another. */
  fly(from: Vector3, to: () => Vector3, o?: { color?: number; seconds?: number; arc?: number; size?: number; done?: () => void }): void;
  update(t: number, dt: number): void;
  clear(): void;
  /** The view tells how many pixels 1 meter has at a distance of 1 meter. */
  scale(px: number): void;
}

const MAX = 1400;
const SHEETS = 220;
const FLYERS = 72;

export function createFx(o: { calm?: boolean } = {}): Fx {
  const group = new Group();
  let clock = 0;
  const part = o.calm ? 0.35 : 1;

  // ---- dust: 1 cloud of points for all kinds
  const g = new BufferGeometry();
  const a = {
    position: new BufferAttribute(new Float32Array(MAX * 3), 3),
    vel: new BufferAttribute(new Float32Array(MAX * 3), 3),
    // start, life, gravity, solid
    k: new BufferAttribute(new Float32Array(MAX * 4), 4),
    // size, growth
    s: new BufferAttribute(new Float32Array(MAX * 2), 2),
    tint: new BufferAttribute(new Float32Array(MAX * 3), 3),
  };
  for (const [n, v] of Object.entries(a)) g.setAttribute(n, v);
  for (let i = 0; i < MAX; i++) a.k.setXYZW(i, -99, 0.01, 0, 0);
  const cloud = new Points(
    g,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      uniforms: { uT: { value: 0 }, uPx: { value: 1000 }, uMap: { value: spotTexture() } },
      vertexShader: `
attribute vec3 vel; attribute vec4 k; attribute vec2 s; attribute vec3 tint;
uniform float uT, uPx; varying vec4 c; varying float solid;
void main(){
  float age = uT - k.x; float f = age / k.y;
  vec3 p = position;
  if (f < 0.0 || f > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  p += vel * age + vec3(0.0, 0.5 * k.z * age * age, 0.0);
  p.y = max(p.y, 0.06);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * s.x * max(0.05, 1.0 + s.y * f) / -mv.z;
  c = vec4(tint, smoothstep(0.0, 0.07, f) * pow(1.0 - f, 1.3)); solid = k.w;
}`,
      fragmentShader: `
uniform sampler2D uMap; varying vec4 c; varying float solid;
void main(){
  float m = texture2D(uMap, gl_PointCoord).a * c.a;
  m = mix(m, smoothstep(0.02, 0.4, m) * c.a, solid * 0.6);
  gl_FragColor = vec4(c.rgb * m, m * solid);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  cloud.frustumCulled = false;
  cloud.renderOrder = 8;
  group.add(cloud);
  let next = 0;

  // ---- paper: small sheets that tumble
  const sheet = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(0.34, 0.44);
  sheet.index = quad.index;
  sheet.setAttribute("position", quad.attributes.position!);
  const b = {
    from: new InstancedBufferAttribute(new Float32Array(SHEETS * 3), 3),
    vel: new InstancedBufferAttribute(new Float32Array(SHEETS * 3), 3),
    k: new InstancedBufferAttribute(new Float32Array(SHEETS * 4), 4),
  };
  for (const [n, v] of Object.entries(b)) sheet.setAttribute(n, v);
  for (let i = 0; i < SHEETS; i++) b.k.setXYZW(i, -99, 0.01, 0, 0);
  sheet.instanceCount = SHEETS;
  const leaves = new Mesh(
    sheet,
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: { uT: { value: 0 } },
      vertexShader: `
attribute vec3 from, vel; attribute vec4 k; uniform float uT; varying vec2 q; varying float light;
mat3 turn(vec3 a, float r){ float s = sin(r), c = cos(r), o = 1.0 - c; return mat3(o*a.x*a.x+c, o*a.x*a.y-a.z*s, o*a.z*a.x+a.y*s, o*a.x*a.y+a.z*s, o*a.y*a.y+c, o*a.y*a.z-a.x*s, o*a.z*a.x-a.y*s, o*a.y*a.z+a.x*s, o*a.z*a.z+c); }
void main(){
  float age = uT - k.x; float f = age / k.y;
  if (f < 0.0 || f > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float drag = (1.0 - exp(-1.9 * age)) / 1.9;
  vec3 p = from + vel * drag + vec3(sin(age * 3.0 + k.z * 9.0) * 0.35, -1.05 * age, cos(age * 2.6 + k.w * 9.0) * 0.35);
  float down = step(p.y, 0.1);
  float a = down > 0.5 ? 1.5708 : age * (3.0 + k.z * 5.0) + k.w * 6.0;
  vec3 axis = down > 0.5 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(k.z - 0.5, k.w, 0.6));
  mat3 r = turn(axis, a);
  p.y = max(p.y, 0.1);
  vec3 n = r * vec3(0.0, 0.0, 1.0);
  light = 0.62 + 0.38 * abs(n.y);
  q = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p + r * position * (1.0 - smoothstep(0.88, 1.0, f)), 1.0);
}`,
      fragmentShader: `
varying vec2 q; varying float light;
void main(){
  float rows = step(0.5, fract(q.y * 26.0)) * step(abs(q.x), 0.125) * step(abs(q.y), 0.17);
  gl_FragColor = vec4(mix(vec3(0.80, 0.78, 0.76), vec3(0.32, 0.33, 0.45), rows * 0.7) * light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  leaves.frustumCulled = false;
  group.add(leaves);
  let nextSheet = 0;

  // ---- crystals in the air
  const cs = new Shape();
  cs.aoFloor = 1;
  crystal(cs, 0.62, 0.17, 0xffffff, 1.5);
  const flyers = new InstancedMesh((cs.build().children[0] as Mesh).geometry, new MeshBasicMaterial({ vertexColors: true }), FLYERS);
  flyers.frustumCulled = false;
  const zero = new Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < FLYERS; i++) {
    flyers.setMatrixAt(i, zero);
    flyers.setColorAt(i, rgb(PALETTE.teal));
  }
  group.add(flyers);
  type Flight = { from: Vector3; to: () => Vector3; t: number; seconds: number; arc: number; size: number; done?: () => void };
  const flights: (Flight | null)[] = Array.from({ length: FLYERS }, () => null);

  // ---- beams and rings: small pools
  type Timed = { mesh: Mesh<BufferGeometry, MeshBasicMaterial>; t: number; life: number; size: number };
  const glow = () => new MeshBasicMaterial({ transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, forceSinglePass: true });
  const beams: Timed[] = Array.from({ length: 8 }, () => {
    const mesh = new Mesh(new PlaneGeometry(1, 1), glow());
    mesh.material.map = spotTexture();
    mesh.visible = false;
    mesh.renderOrder = 7;
    group.add(mesh);
    return { mesh, t: 0, life: 0, size: 1 };
  });
  const rings: Timed[] = Array.from({ length: 6 }, () => {
    const mesh = new Mesh(new RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), glow());
    mesh.visible = false;
    mesh.renderOrder = 6;
    group.add(mesh);
    return { mesh, t: 0, life: 0, size: 1 };
  });
  const oldest = (pool: Timed[]) => pool.reduce((x, y) => (y.mesh.visible ? (x.mesh.visible && y.t / y.life > x.t / x.life ? y : x) : y));

  const tmp = new Vector3();
  const mat = new Matrix4();
  const rot = new Quaternion();
  const axis = new Vector3();
  const size = new Vector3();
  const rand = () => Math.random() - 0.5;

  return {
    group,
    dust(kind, at, q = {}) {
      const r = RECIPES[kind];
      const n = Math.max(1, Math.round((q.count ?? r.count) * part));
      const c: Color = rgb(q.color ?? r.color);
      const speed = q.speed ?? r.speed;
      const spread = q.spread ?? 0.35;
      for (let i = 0; i < n; i++) {
        const j = next;
        next = (next + 1) % MAX;
        a.position.setXYZ(j, at.x + rand() * 2 * spread, at.y + rand() * spread, at.z + rand() * 2 * spread);
        const w = Math.random() * Math.PI * 2;
        const v = speed * (0.35 + Math.random() * 0.65);
        a.vel.setXYZ(j, Math.cos(w) * v, (q.up ?? r.up) * (0.45 + Math.random() * 0.75), Math.sin(w) * v);
        a.k.setXYZW(j, clock + Math.random() * 0.05, (q.life ?? r.life) * (0.65 + Math.random() * 0.5), r.gravity, r.solid);
        a.s.setXY(j, (q.size ?? r.size) * (0.6 + Math.random() * 0.8), r.grow);
        a.tint.setXYZ(j, c.r, c.g, c.b);
      }
      for (const v of Object.values(a)) v.needsUpdate = true;
    },
    paper(at, count = 24, power = 1) {
      const n = Math.max(1, Math.round(count * part));
      for (let i = 0; i < n; i++) {
        const j = nextSheet;
        nextSheet = (nextSheet + 1) % SHEETS;
        b.from.setXYZ(j, at.x + rand(), at.y + rand(), at.z + rand());
        b.vel.setXYZ(j, rand() * 9 * power, (2.4 + Math.random() * 6) * power, rand() * 9 * power);
        b.k.setXYZW(j, clock + Math.random() * 0.08, 4.5 + Math.random() * 3, Math.random(), Math.random());
      }
      for (const v of Object.values(b)) v.needsUpdate = true;
    },
    beam(p, q, color = PALETTE.teal, width = 0.5, life = 0.28) {
      const e = oldest(beams);
      const l = p.distanceTo(q);
      e.mesh.position.copy(p).lerp(q, 0.5);
      // The flat side looks at the camera, which stands south-east and high.
      axis.copy(q).sub(p).normalize();
      const face = tmp.set(0.57, 0.59, 0.57).addScaledVector(axis, -axis.dot(tmp)).normalize();
      const side = new Vector3().crossVectors(face, axis);
      e.mesh.quaternion.setFromRotationMatrix(mat.makeBasis(axis, side.negate(), face));
      e.mesh.scale.set(l * 1.25, width, 1);
      e.mesh.material.color.copy(rgb(color)).multiplyScalar(2.6);
      e.mesh.visible = true;
      e.t = 0;
      e.life = life;
      e.size = width;
    },
    ring(at, radius, color = PALETTE.teal, life = 0.6) {
      const e = oldest(rings);
      e.mesh.position.copy(at);
      e.mesh.position.y += 0.16;
      e.mesh.material.color.copy(rgb(color)).multiplyScalar(1.6);
      e.mesh.scale.setScalar(0.01);
      e.mesh.visible = true;
      e.t = 0;
      e.life = life;
      e.size = radius;
    },
    fly(from, to, q = {}) {
      const j = flights.findIndex((f) => !f);
      if (j < 0) {
        q.done?.();
        return;
      }
      flights[j] = { from: from.clone(), to, t: 0, seconds: q.seconds ?? 0.75, arc: q.arc ?? 2.4, size: q.size ?? 1, done: q.done };
      flyers.setColorAt(j, rgb(q.color ?? PALETTE.teal));
      if (flyers.instanceColor) flyers.instanceColor.needsUpdate = true;
    },
    update(t, dt) {
      clock = t;
      (cloud.material as ShaderMaterial).uniforms.uT!.value = t;
      (leaves.material as ShaderMaterial).uniforms.uT!.value = t;
      let moved = false;
      flights.forEach((f, j) => {
        if (!f) return;
        moved = true;
        f.t += dt / f.seconds;
        if (f.t >= 1) {
          flights[j] = null;
          flyers.setMatrixAt(j, zero);
          f.done?.();
          return;
        }
        const k = f.t * f.t * (3 - 2 * f.t);
        tmp.copy(f.from).lerp(f.to(), k);
        tmp.y += Math.sin(k * Math.PI) * f.arc;
        rot.setFromAxisAngle(axis.set(0.4, 0.8, 0.45).normalize(), t * 7 + j);
        flyers.setMatrixAt(j, mat.compose(tmp, rot, size.setScalar(f.size * (1 - 0.35 * k))));
      });
      if (moved) flyers.instanceMatrix.needsUpdate = true;
      for (const e of beams) {
        if (!e.mesh.visible) continue;
        e.t += dt;
        const f = clamp(e.t / e.life);
        e.mesh.material.opacity = Math.pow(1 - f, 1.6);
        e.mesh.scale.y = e.size * (1 - f * 0.6);
        if (f >= 1) e.mesh.visible = false;
      }
      for (const e of rings) {
        if (!e.mesh.visible) continue;
        e.t += dt;
        const f = clamp(e.t / e.life);
        e.mesh.scale.setScalar(Math.max(0.01, e.size * (1 - Math.pow(1 - f, 3))));
        e.mesh.material.opacity = 0.85 * (1 - f);
        if (f >= 1) e.mesh.visible = false;
      }
    },
    clear() {
      for (let i = 0; i < MAX; i++) a.k.setX(i, -99);
      for (let i = 0; i < SHEETS; i++) b.k.setX(i, -99);
      a.k.needsUpdate = b.k.needsUpdate = true;
      flights.fill(null);
      for (let i = 0; i < FLYERS; i++) flyers.setMatrixAt(i, zero);
      flyers.instanceMatrix.needsUpdate = true;
      for (const e of [...beams, ...rings]) e.mesh.visible = false;
    },
    scale(px) {
      (cloud.material as ShaderMaterial).uniforms.uPx!.value = px;
    },
  };
}
