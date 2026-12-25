// The things that stand around: the mug and its coffee, the cat, the toboggan, the jar with your backup, and the sun.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  type Vector2,
} from "three";
import { CANDY, crystal, halo, lerp, metal, mix, noise, own, PALETTE, Shape, sign, type Model, type Paint } from "../kit";
import { CLOAK } from "./council";

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

// ---------------------------------------------------------------- the mug

/** A mug as high as your haus. act = how far it has tipped over. */
export function coffee(w: { mug: string }): Model {
  const root = new Group();
  const cup = new Group();
  root.add(cup);
  const s = new Shape();
  s.aoFloor = 0.8;
  const glaze: Paint = (p) => mix(0xfdfbff, 0xc9d2ea, noise(p.x, p.y) * 0.25);
  s.lathe([[0.001, 0.02], [0.92, 0.02], [1.08, 0.12], [1.12, 0.4], [1.12, 2.2], [1.08, 2.32], [0.98, 2.32], [0.95, 2.05]], 26, glaze, true);
  s.lathe([[0.95, 2.05], [0.001, 2.05]], 22, 0x2a130a);
  s.lathe([[1.127, 0.36], [1.127, 0.52]], 26, CANDY.red, true).lathe([[1.127, 1.98], [1.127, 2.14]], 26, CANDY.red, true);
  const handle: Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = lerp(-1.35, 1.35, i / 12);
    handle.push(V(-0.98 - Math.cos(a) * 0.72, 1.2 + Math.sin(a) * 0.66, 0));
  }
  s.tube(handle, 0.14, glaze, 8);
  cup.add(s.build(metal()));
  // The words go around the mug. Who shows the mug turns them, so that you can read them from everywhere.
  const words = sign(w.mug, { w: 2.2, h: 0.95, fg: "#e22a3a", power: 0.95 });
  const g = new PlaneGeometry(2.2, 0.95, 16, 1);
  const q = g.attributes.position!;
  for (let i = 0; i < q.count; i++) {
    const a = q.getX(i) / 1.14;
    q.setXYZ(i, Math.sin(a) * 1.14, q.getY(i), Math.cos(a) * 1.14);
  }
  words.geometry = g;
  words.position.y = 1.25;
  cup.add(words);
  return {
    root,
    update(_t, _dt, { act = 0 }) {
      cup.rotation.z = -act * 1.72;
      cup.position.set(act * 1.05, Math.sin(act * Math.PI) * 0.3 + act * 0.98, 0);
    },
  };
}

/** Coffee that runs from 1 place to another. */
export function wet(from: Vector2, to: Vector2): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { k: { value: 0 }, a: { value: from }, b: { value: to } },
    vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float k; uniform vec2 a, b; varying vec3 p;
float h(vec2 q){ q = fract(q * vec2(123.34, 345.45)); q += dot(q, q + 34.345); return fract(q.x * q.y); }
float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float body(vec2 q){
  vec2 e = mix(a, b, min(1.0, k * 1.2)); vec2 d = e - a; float t = clamp(dot(q - a, d) / max(0.01, dot(d, d)), 0.0, 1.0);
  float r = mix(1.2, 5.6, smoothstep(0.0, 1.0, k)) * (1.0 - 0.22 * t);
  return r - length(q - a - d * t) + (n(q * 0.62) - 0.5) * 3.0 + (n(q * 1.9 + k) - 0.5) * 0.8;
}
void main(){
  float s = body(p.xz);
  if (s < 0.0 || k <= 0.0) discard;
  vec2 g = vec2(body(p.xz + vec2(0.12, 0.0)) - s, body(p.xz + vec2(0.0, 0.12)) - s);
  float rim = 1.0 - smoothstep(0.0, 0.75, s);
  vec3 nn = normalize(vec3(-g.x * rim * 5.0 + (n(p.xz * 1.7 + k * 3.0) - 0.5) * 0.5, 1.0, -g.y * rim * 5.0 + (n(p.zx * 1.7 - k * 2.0) - 0.5) * 0.5));
  vec3 v = normalize(vec3(0.57, 0.6, 0.57)); vec3 l = normalize(vec3(-0.80, 0.52, -0.10));
  float sp = pow(max(0.0, dot(nn, normalize(v + l))), 150.0);
  vec3 c = mix(vec3(0.045, 0.014, 0.005), vec3(0.34, 0.17, 0.075), rim * 0.8);
  float foam = smoothstep(0.55, 0.8, n(p.xz * 5.0)) * (1.0 - smoothstep(0.0, 0.5, s));
  c = mix(c, vec3(0.82, 0.62, 0.42), foam) + sp * vec3(1.0, 0.86, 0.7);
  gl_FragColor = vec4(c, smoothstep(0.0, 0.1, s) * 0.97);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

/** Coffee on snow. set(0) = nothing, set(1) = the whole lawn is brown. */
export function flood(from: Vector2, to: Vector2, ground: (x: number, z: number) => number): { root: Group; set(k: number): void } {
  const N = 72;
  const mid = from.clone().add(to).multiplyScalar(0.5);
  const size = from.distanceTo(to) + 17;
  const pos = new Float32Array((N + 1) * (N + 1) * 3);
  const index: number[] = [];
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const x = Math.max(-20.8, Math.min(20.8, mid.x + (i / N - 0.5) * size));
      const z = Math.max(-20.8, Math.min(20.8, mid.y + (j / N - 0.5) * size));
      pos.set([x, ground(x, z) + 0.13, z], (j * (N + 1) + i) * 3);
      if (i < N && j < N) {
        const a = j * (N + 1) + i;
        index.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2);
      }
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setIndex(index);
  const m = wet(from, to);
  const mesh = new Mesh(g, m);
  mesh.renderOrder = 2;
  const root = new Group();
  root.add(mesh);
  root.visible = false;
  return {
    root,
    set(k) {
      root.visible = k > 0.001;
      m.uniforms.k!.value = k;
    },
  };
}

// ---------------------------------------------------------------- the cat

export interface Cat extends Model {
  /** -1 to 1: where the eyes look. */
  look(x: number, y: number): void;
}
/** A black cat that sits. It is a cat: it does nothing for you. */
export function cat(size: number): Cat {
  const root = new Group();
  const all = new Group();
  root.add(all);
  const fur: Paint = (p) => mix(0x1a1a2c, 0x33334e, noise(p.x * 5, p.y * 5) * 0.6 + Math.max(0, p.y - 0.5) * 0.2);
  const s = new Shape();
  s.ao = 0.7;
  s.at(0, 0.36, -0.05).blob(0.34, 0.42, 0.38, fur, 0.03, 4, 8, 12).end();
  for (const g of [-1, 1]) {
    s.at(g * 0.14, 0, 0.24).lathe([[0.09, 0], [0.085, 0.4], [0.07, 0.5]], 7, fur, true).end();
    s.at(g * 0.14, 0.04, 0.31).blob(0.1, 0.06, 0.12, fur, 0, 2, 4, 7).end();
  }
  all.add(s.build());
  const head = new Group();
  head.position.set(0, 0.86, 0.12);
  all.add(head);
  const h = new Shape();
  h.aoFloor = 1;
  h.blob(0.27, 0.235, 0.25, fur, 0.02, 6, 8, 12);
  for (const g of [-1, 1]) h.at(g * 0.155, 0.13, 0, 0, 0, -g * 0.22).cyl(0.105, 0.002, 0.21, 4, fur).end();
  h.at(0, -0.045, 0.25).box(0.045, 0.03, 0.02, 0xe88aa0, { c: 0.004 }).end();
  head.add(h.build());
  const eyes = [-1, 1].map((g) => {
    const e = new Shape();
    e.aoFloor = 1;
    e.glow(1.6).at(0, 0, 0, 0, Math.PI / 2).cyl(0.062, 0.062, 0.02, 22, 0xffd84a).end().glow(0);
    const ball = e.build(undefined, false);
    ball.position.set(g * 0.112, 0.035, 0.215);
    head.add(ball);
    const q = new Shape();
    q.aoFloor = 1;
    q.box(0.026, 0.092, 0.012, 0x0a0a14, { c: 0.003 });
    const slit = q.build(undefined, false);
    slit.position.set(0, -0.046, 0.024);
    ball.add(slit);
    return { ball, slit };
  });
  // The tail has its own opinion.
  const bones: Group[] = [];
  let at: Group = all;
  for (let i = 0; i < 6; i++) {
    const b = new Group();
    b.position.set(0, i ? 0.17 : 0.12, i ? 0 : -0.36);
    const q = new Shape();
    q.aoFloor = 1;
    q.cyl(0.062 - i * 0.004, 0.058 - i * 0.004, 0.19, 7, fur, true);
    b.add(q.build());
    at.add(b);
    at = b;
    bones.push(b);
  }
  root.scale.setScalar(size);
  const eye = { x: 0, y: 0, tx: 0, ty: 0 };
  return {
    root,
    look(x, y) {
      eye.tx = Math.max(-1, Math.min(1, x));
      eye.ty = Math.max(-1, Math.min(1, y));
    },
    update(t, dt) {
      const k = Math.min(1, dt * 7);
      eye.x += (eye.tx - eye.x) * k;
      eye.y += (eye.ty - eye.y) * k;
      head.rotation.set(-eye.y * 0.3, eye.x * 0.6, Math.sin(t * 0.6) * 0.05);
      const blink = (t * 0.27) % 1 > 0.965 ? 0.1 : 1;
      for (const e of eyes) {
        e.slit.position.x = eye.x * 0.026;
        e.ball.scale.y = blink;
      }
      bones.forEach((b, i) => {
        b.rotation.x = i ? -0.22 + Math.sin(t * 1.7 - i * 0.6) * 0.16 : -1.35;
        b.rotation.z = Math.sin(t * 1.25 - i * 0.7) * (0.12 + i * 0.05);
      });
      all.scale.y = 1 + Math.sin(t * 1.9) * 0.012;
    },
  };
}

// ---------------------------------------------------------------- the toboggan

/** A toboggan from Québec. Nobody pulls it. load = how many crystals lie on it. */
export function sled(): Model {
  const root = new Group();
  const s = new Shape();
  const teal: Paint = (p) => mix(0x2fb3a6, 0x1b6f6c, noise(p.x * 3, p.z * 2) * 0.55);
  // 4 boards that curl up at the front.
  for (let i = 0; i < 4; i++) {
    const x = -0.36 + i * 0.24;
    const pts: Vector3[] = [V(x, 0.14, -0.95), V(x, 0.14, 0.5)];
    for (let k = 1; k <= 6; k++) {
      const a = (k / 6) * Math.PI * 0.86;
      pts.push(V(x, 0.14 + (1 - Math.cos(a)) * 0.26, 0.5 + Math.sin(a) * 0.3));
    }
    s.tube(pts, 0.105, teal, 5);
  }
  for (const z of [-0.75, -0.1, 0.42]) s.at(0, 0.2, z).box(0.98, 0.07, 0.11, PALETTE.wood, { c: 0.02 }).end();
  s.tube([V(-0.46, 0.28, -0.85), V(-0.48, 0.32, 0), V(-0.4, 0.62, 0.72)], 0.028, 0xe9e2c8, 4);
  s.tube([V(0.46, 0.28, -0.85), V(0.48, 0.32, 0), V(0.4, 0.62, 0.72)], 0.028, 0xe9e2c8, 4);
  // The bell.
  s.at(0, 0.62, 0.86).lathe([[0.15, 0], [0.12, 0.05], [0.09, 0.15], [0.001, 0.19]], 10, 0xe2b670, true).end();
  root.add(s.build(metal()));
  const g = new Shape();
  g.aoFloor = 1;
  for (const [x, z, h, a] of [[-0.2, -0.45, 0.62, -0.25], [0.2, -0.25, 0.75, 0.2], [0, 0.1, 0.55, -0.1]] as const) {
    g.at(x, 0.2, z, a * 4, 0, a);
    crystal(g, h, 0.15, PALETTE.teal, 1.3);
    g.end();
  }
  const cargo = g.build(undefined, false);
  root.add(cargo);
  return {
    root,
    update(_t, _dt, { load = 0 }) {
      cargo.visible = load > 0.01;
      cargo.scale.setScalar(Math.max(0.01, load));
    },
  };
}

// ---------------------------------------------------------------- the jar

/** The glass of the jar. Only its edges are easy to see. */
export const glass = (): ShaderMaterial =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    vertexShader: "varying vec3 n; varying vec3 e; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); e = normalize(-p.xyz); gl_Position = projectionMatrix * p; }",
    fragmentShader: `varying vec3 n; varying vec3 e;
void main(){ float f = pow(1.0 - abs(dot(normalize(n), normalize(e))), 2.2); vec3 h = normalize(vec3(-0.5, 0.8, 0.6)); float s = pow(max(0.0, dot(normalize(n), h)), 42.0);
  gl_FragColor = vec4(mix(vec3(0.20, 0.72, 0.66), vec3(0.85, 1.0, 0.98), f) + s, 0.10 + f * 0.62 + s * 0.8); }`,
  });

/** A preserving jar. Inside is your haus, very small: that is the backup. act = the lid: 0 = open, 1 = sealed. */
export function jar(): Model {
  const root = new Group();
  const inside = new Shape();
  inside.aoFloor = 1;
  inside.at(0, 0.16, 0).lathe([[0.001, 0.16], [0.6, 0.1], [0.82, 0], [0.001, 0]], 20, PALETTE.snow).end();
  inside.at(0, 0.3, 0).box(0.72, 0.42, 0.52, 0xe9ddc4, { c: 0.02 }).end();
  inside.at(0, 0.7, 0).prism([[-0.48, 0], [0.48, 0], [0.2, 0.34], [0, 0.46], [-0.2, 0.34]], 0.66, 0x33415f).end();
  inside.at(0.2, 0.98, -0.12).box(0.1, 0.32, 0.1, 0x6b3b2e, { c: 0.01, top: PALETTE.snow }).end();
  inside.glow(1.7);
  for (const x of [-0.2, 0.2]) inside.at(x, 0.46, 0.265).box(0.13, 0.15, 0.02, 0xffd98a, { c: 0 }).end();
  inside.glow(0);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    inside.at(Math.cos(a) * 0.62, 0.3, Math.sin(a) * 0.62).lathe([[0.075, 0], [0.05, 0.12], [0.055, 0.17], [0.001, 0.25]], 6, CLOAK).end();
  }
  root.add(inside.build());

  const g = new Shape();
  g.aoFloor = 1;
  g.lathe([[0.86, 0.04], [0.98, 0.12], [1, 0.3], [1, 1.62], [0.9, 1.84], [0.72, 1.94], [0.72, 2.1]], 28, 0xbfeee8, true);
  const shell = new Mesh((g.build(undefined, false).children[0] as Mesh).geometry, glass());
  shell.renderOrder = 4;
  root.add(shell);

  const l = new Shape();
  l.aoFloor = 1;
  l.lathe([[0.001, 0.26], [0.7, 0.26], [0.79, 0.2], [0.8, 0], [0.001, 0]], 26, 0xd9a24a);
  l.at(0, 0.27, 0).box(0.4, 0.05, 0.09, PALETTE.teal, { c: 0.01 }).at(-0.17, 0, 0.1).box(0.06, 0.05, 0.16, PALETTE.teal, { c: 0.01 }).end().at(0.17, 0, 0.1).box(0.06, 0.05, 0.16, PALETTE.teal, { c: 0.01 }).end().end();
  const lid = l.build(metal());
  root.add(lid);
  return {
    root,
    update(_t, _dt, { act = 0 }) {
      lid.position.y = 2.04 + (1 - act) * 1.5;
      lid.rotation.y = act * 5;
      lid.visible = act > 0.01;
    },
  };
}

/** How high a thing still is when its air goes out. */
export const slack = (k: number): number => 1 - 0.83 * k;
/** All air goes out: 0 = full, 1 = a flat skin. shake: only air that moves shakes the skin, 0 = it lies still. */
export function limp(g: Group, k: number, t: number, seed: number, shake: number, size: number): void {
  const w = (1 - k) * k * 4 * shake;
  const y = slack(k) + Math.sin(t * 19 + seed) * 0.07 * w;
  const wide = (1 + 0.32 * k) * size;
  g.scale.set(wide, Math.max(0.12, y) * size, wide);
  g.rotation.z = Math.sin(t * 11 + seed) * 0.3 * w + Math.sin(seed * 9) * 0.05 * k;
  g.rotation.x = Math.cos(t * 9 + seed * 2) * 0.24 * w;
}

// ---------------------------------------------------------------- the sun

interface Sun {
  root: Group;
  /** 0 = below the street, 1 = above the roofs. */
  rise(k: number): void;
}
/** The sunrise after a night that you have held: a big round picture with stripes. It lies behind everything else. */
export function sun(size: number): Sun {
  const root = new Group();
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, "#fff3b0");
  g.addColorStop(0.42, "#ffb14a");
  g.addColorStop(0.72, "#ff5d5d");
  g.addColorStop(1, "#c22b7e");
  x.fillStyle = g;
  x.beginPath();
  x.arc(256, 256, 250, 0, Math.PI * 2);
  x.fill();
  x.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 7; i++) x.fillRect(0, 262 + i * 36, 512, 4 + i * 3.1);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  const disc = new Mesh(new PlaneGeometry(size, size), own(new MeshBasicMaterial({ map, transparent: true, fog: false, depthWrite: false })));
  disc.renderOrder = -3;
  const glow = halo(0xff8a3a, size * 2.3, 0.5);
  glow.renderOrder = -4;
  root.add(disc, glow);
  root.visible = false;
  return {
    root,
    rise(k) {
      disc.position.y = glow.position.y = lerp(-size * 0.62, size * 0.34, k);
      glow.material.opacity = 0.5 * Math.min(1, k * 2);
      root.visible = k > 0.001;
    },
  };
}
