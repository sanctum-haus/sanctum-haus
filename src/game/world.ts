// The stage: 1 invented haus on a snowy street at night, cut out of the ground like a piece of cake.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Points,
  Scene,
  ShaderMaterial,
  Vector3,
} from "three";
import { clamp, contact, halo, lerp, matte, mix, noise, PALETTE, pool, rgb, rng, setPower, Shape, smoothstep, spotTexture, type Paint } from "./kit";
import { sun } from "./models/props";

const HALF = 21; // half the side of the board, in meters
const CORNER = 6;
export const HAUS = { x: 1.5, z: -3.2, w: 8.4, d: 5.8 };
export const STREET = { z0: 13.4, z1: 18.2 };
const GATE_X = 1.5;
/** The middle of the gate. */
export const GATE = { x: GATE_X, z: STREET.z0 - 1.75 };
const LAMP_X = -7.4;
/** The pole that brings power and the internet to the whole street. */
const POLE = new Vector3(-15, 0, STREET.z0 - 1);

export interface Mood {
  /** 0 = clear night, 1 = storm. */
  storm: number;
  /** 0 = night, 1 = the red sky of the morning. */
  dawn: number;
  /** 0 = nothing here is yours, 1 = northern lights over your own base. */
  aurora: number;
  /** Lights of your haus, from 0 to 1. */
  haus: number;
  /** The street lamp, from 0 to 1. */
  street: number;
  /** The windows of the neighbors, from 0 to 1. Their lamps are smart: no cloud, no light. */
  next: number;
  /** Red glow of the city behind the hill, from 0 to 1. */
  city: number;
}
export const CALM: Mood = { storm: 0, dawn: 0, aurora: 0, haus: 1, street: 1, next: 1, city: 0.6 };

export interface World {
  scene: Scene;
  mood: Mood;
  update(t: number, dt: number): void;
  heightAt(x: number, z: number): number;
  /** Presses a wheel into the snow. */
  mark(x: number, z: number, width: number, length: number, angle: number, strength: number): void;
  clearMarks(): void;
  /** Writes a word into the snow. It glows. */
  stamp(text: string, x: number, z: number, angle: number, size: number): void;
  /** 0 = shut, 1 = open. */
  gate(open: number): void;
  /** The big sun behind the haus: 0 = below the ground, 1 = above the roofs. */
  sun(rise: number): void;
  /** Meters from the camera to the middle of the board. A narrow phone looks from far away, and the fog must not swallow the base. */
  eye: number;
}

// ---------------------------------------------------------------- the ground

function toBoard(x: number, z: number): [number, number] {
  const k = HALF - CORNER;
  const cx = clamp(x, -k, k);
  const cz = clamp(z, -k, k);
  const dx = x - cx;
  const dz = z - cz;
  const l = Math.hypot(dx, dz);
  return l > CORNER ? [cx + (dx / l) * CORNER, cz + (dz / l) * CORNER] : [x, z];
}

export function heightAt(x: number, z: number): number {
  const street = smoothstep(STREET.z0 - 0.5, STREET.z0 + 0.1, z) * (1 - smoothstep(STREET.z1 - 0.1, STREET.z1 + 0.5, z));
  const flat =
    smoothstep(1, 4, Math.hypot(Math.max(0, Math.abs(x - 0.5) - 13), Math.max(0, Math.abs(z - 0.5) - 10))) * (1 - street);
  const drift = (noise(x * 0.16 + 9, z * 0.16) - 0.35) * 1.1 * flat;
  const ripple = (noise(x * 0.7, z * 0.7 + 4) - 0.5) * 0.1 * (1 - street);
  // The plow leaves a bank on both sides of the street, and a hole at the gate.
  const gate = 1 - smoothstep(1.4, 2.6, Math.abs(x - GATE_X));
  const bank =
    (Math.exp(-(((z - STREET.z0 + 0.75) / 0.55) ** 2)) * (1 - gate) + Math.exp(-(((z - STREET.z1 - 0.8) / 0.6) ** 2))) *
    (0.55 + noise(x * 0.9, z) * 0.5);
  return ripple + drift + bank - street * 0.12;
}

function ground(cells: number): { mesh: Mesh; canvas: HTMLCanvasElement; dirty: () => void; send: (dt: number) => void } {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const E = 0.05;
  for (let j = 0; j <= cells; j++)
    for (let i = 0; i <= cells; i++) {
      const [x, z] = toBoard(lerp(-HALF, HALF, i / cells), lerp(-HALF, HALF, j / cells));
      const y = heightAt(x, z);
      pos.push(x, y, z);
      const n = new Vector3((heightAt(x - E, z) - heightAt(x + E, z)) / (2 * E), 1, (heightAt(x, z - E) - heightAt(x, z + E)) / (2 * E)).normalize();
      nor.push(n.x, n.y, n.z);
      const c = mix(PALETTE.snow, PALETTE.snowShade, noise(x * 0.35, z * 0.35 + 30) * 0.32 + (1 - n.y) * 0.8);
      col.push(c.r, c.g, c.b);
    }
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const a = j * (cells + 1) + i;
      idx.push(a, a + cells + 1, a + 1, a + 1, a + cells + 1, a + cells + 2);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);

  // Tracks are painted red on a small picture: the snow gets darker and bluer there. Words are painted green: they glow.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  const tracks = new CanvasTexture(canvas);
  material.onBeforeCompile = (s) => {
    s.uniforms.uTracks = { value: tracks };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWorld = position;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vWorld;
uniform sampler2D uTracks;
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec2 tuv = vWorld.xz / ${(HALF * 2).toFixed(1)} + 0.5;
vec3 ink = texture2D(uTracks, vec2(tuv.x, 1.0 - tuv.y)).rgb;
float tr = ink.r;
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.5, 0.74), tr);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.72, 0.66), ink.g * 0.75);`,
      )
      // A few grains of snow catch the light and send it to you.
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
vec2 cell = floor(vWorld.xz * 26.0);
float gr = h21(cell);
float tw = step(0.9975, gr) * pow(max(0.0, sin(dot(vViewPosition, vec3(1.7, 2.3, 0.9)) * 2.0 + gr * 640.0)), 12.0);
totalEmissiveRadiance += vec3(0.75, 0.88, 1.0) * tw * 0.9 * (1.0 - tr);
totalEmissiveRadiance += vec3(0.02, 0.42, 0.37) * ink.g;`,
      );
  };
  const mesh = new Mesh(g, material);
  mesh.receiveShadow = true;
  // The picture goes to the graphics chip at most 14 times per second, however many wheels turn.
  let old = false;
  let wait = 0;
  return {
    mesh,
    canvas,
    dirty: () => (old = true),
    send(dt: number) {
      wait -= dt;
      if (!old || wait > 0) return;
      old = false;
      wait = 0.07;
      tracks.needsUpdate = true;
    },
  };
}

/** The cut edge of the board: snow, soil, clay and rock. */
function edge(): Shape {
  const s = new Shape();
  s.aoFloor = 1;
  const n = 176;
  const layers: { y: number; paint: number; out: number }[] = [
    { y: 0, paint: 0xe4ecff, out: 0 },
    { y: -0.55, paint: 0xaebfe6, out: 0.03 },
    { y: -0.62, paint: 0x6d4f5e, out: -0.1 },
    { y: -1.7, paint: 0x4d3d5e, out: -0.22 },
    { y: -2.9, paint: 0x322a50, out: -0.75 },
    { y: -4.3, paint: 0x120f24, out: -2.3 },
  ];
  const at = (turn: number, l: { y: number; out: number }, k: number): Vector3 => {
    const i = turn % n;
    const a = (i / n) * Math.PI * 2;
    const far = HALF * 2;
    const c = Math.cos(a);
    const d = Math.sin(a);
    const m = far / Math.max(Math.abs(c), Math.abs(d)) / 2;
    const [x, z] = toBoard(c * m, d * m);
    const r = noise(i * 0.35 + k * 9, k * 3.1) - 0.5;
    const o = 1 + (l.out + (k > 1 ? r * 0.5 : 0)) / HALF;
    const top = k === 0 ? heightAt(x, z) : l.y + (k > 0 ? (noise(i * 0.22, k * 7) - 0.5) * 0.35 : 0);
    return new Vector3(x * o, top, z * o);
  };
  // The snow on top follows the banks of the street, so it needs shorter steps than the rock below.
  for (let k = 0; k < layers.length - 1; k++)
    for (let i = 0, step = k ? 1 : 0.2; i < n - 0.001; i += step) {
      const paint: Paint = (p) => mix(layers[k]!.paint, layers[k + 1]!.paint, noise(p.x * 2, p.y * 3 + p.z * 2) * 0.55);
      const a = at(i, layers[k]!, k);
      const b = at(i + step, layers[k]!, k);
      const c = at(i + step, layers[k + 1]!, k + 1);
      const d = at(i, layers[k + 1]!, k + 1);
      s.face([a, b, c, d], new Vector3(0, a.y, 0), paint);
    }
  const r = rng(5);
  for (let i = 0; i < 46; i++) {
    const p = at(Math.floor(r() * n), layers[3]!, 3);
    s.at(p.x * 1.004, -0.95 - r() * 1.5, p.z * 1.004, r() * 6).blob(0.16 + r() * 0.3, 0.12 + r() * 0.2, 0.16 + r() * 0.26, mix2(0x8d82ab, 0x5b527e, r()), 0.3, i, 4, 6).end();
  }
  return s;
}
const mix2 = (a: number, b: number, t: number): Paint => {
  const c = mix(a, b, t);
  return () => c;
};

// ---------------------------------------------------------------- the haus

/** The line of a Québec roof: steep, and with a curl at the end that throws the snow away from the wall. */
const ROOF: [number, number][] = [[0, 7.25], [2.35, 4.35], [2.95, 3.8], [3.55, 3.5], [4.05, 3.38]];

function roofPoint(s: number): { d: number; y: number; nd: number; ny: number } {
  const total = ROOF.length - 1;
  const f = clamp(s) * total;
  const i = Math.min(total - 1, Math.floor(f));
  const a = ROOF[i]!;
  const b = ROOF[i + 1]!;
  const t = f - i;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  return { d: lerp(a[0], b[0], t), y: lerp(a[1], b[1], t), nd: -dy / l, ny: dx / l };
}

/** A blanket of snow on both sides of a roof that runs along x. */
function blanket(s: Shape, length: number, reach: (x: number, side: number) => number, thick: number, seed: number): void {
  const nx = 30;
  const ns = 9;
  for (const side of [-1, 1]) {
    const P = (i: number, j: number): Vector3 => {
      const x = lerp(-length / 2, length / 2, i / nx);
      const end = reach(x, side);
      const t = j / ns;
      const r = roofPoint(t * end);
      const rim = Math.sqrt(clamp(1 - Math.pow(t, 5))) * Math.sqrt(clamp(1 - Math.pow(Math.abs(x) / (length / 2), 14)));
      const h = thick * rim * (0.8 + noise(x * 0.9 + seed, t * 5 + side * 7) * 0.45);
      return new Vector3(x, r.y + r.ny * h, side * (r.d + r.nd * h));
    };
    const grid: Vector3[][] = [];
    for (let i = 0; i <= nx; i++) grid.push(Array.from({ length: ns + 1 }, (_, j) => P(i, j)));
    const N = (i: number, j: number): Vector3 => {
      const u = grid[Math.min(nx, i + 1)]![j]!.clone().sub(grid[Math.max(0, i - 1)]![j]!);
      const v = grid[i]![Math.min(ns, j + 1)]!.clone().sub(grid[i]![Math.max(0, j - 1)]!);
      const n = u.cross(v).normalize();
      return n.y < 0 ? n.negate() : n;
    };
    const white: Paint = (p) => mix(PALETTE.snow, PALETTE.snowShade, noise(p.x * 0.6, p.z) * 0.22);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ns; j++) {
        const [a, b, c, d] = [grid[i]![j]!, grid[i + 1]![j]!, grid[i + 1]![j + 1]!, grid[i]![j + 1]!];
        const [na, nb, nc, nd] = [N(i, j), N(i + 1, j), N(i + 1, j + 1), N(i, j + 1)];
        if (side < 0) s.tri(a, b, c, white, [na, nb, nc]).tri(a, c, d, white, [na, nc, nd]);
        else s.tri(a, c, b, white, [na, nc, nb]).tri(a, d, c, white, [na, nd, nc]);
      }
  }
}

function pane(s: Shape, w: number, h: number, light: number, power: number, frame = 0xf1f4ff): void {
  // The window looks along +z. Its center is the middle of the lower edge.
  const f = 0.09;
  s.glow(power);
  s.face(
    [new Vector3(-w / 2, 0, 0.02), new Vector3(w / 2, 0, 0.02), new Vector3(w / 2, h, 0.02), new Vector3(-w / 2, h, 0.02)],
    new Vector3(0, h / 2, -1),
    (p) => mix(light, 0xff8a3c, noise(p.x * 3, p.y * 3) * 0.35),
  );
  s.glow(0);
  s.at(0, -f, 0.04).box(w + f * 2, f, 0.12, frame, { c: 0.02, top: PALETTE.snow }).end();
  s.at(0, h, 0.04).box(w + f * 2.6, f, 0.12, frame, { c: 0.02, top: PALETTE.snow }).end();
  for (const x of [-w / 2 - f / 2, w / 2 + f / 2]) s.at(x, 0, 0.04).box(f, h, 0.1, frame, { c: 0.02 }).end();
  s.at(0, 0, 0.05).box(0.045, h, 0.05, frame, { c: 0 }).end();
  s.at(0, h * 0.5, 0.05).box(w, 0.045, 0.05, frame, { c: 0 }).end();
  // Snow on the sill.
  s.at(0, 0, 0.1).blob(w * 0.52, 0.07, 0.1, PALETTE.snow, 0.2, w * 10, 4, 8).end();
}

function buildHaus(): Group {
  const s = new Shape();
  const { w, d } = HAUS;
  const base = 0.5;
  const top = 3.55;
  // Fieldstone below, white boards above.
  const r = rng(77);
  for (let i = 0; i < 26; i++) {
    const x = lerp(-w / 2, w / 2, (i + 0.5) / 26);
    s.at(x, 0, d / 2 - 0.05).box(w / 26 + 0.03, base * (0.9 + r() * 0.14), 0.24, mix2(0x5a6080, 0x8a90ab, r()), { c: 0.05 }).end();
  }
  for (let i = 0; i < 18; i++) {
    const z = lerp(-d / 2, d / 2, (i + 0.5) / 18);
    s.at(w / 2 - 0.05, 0, z).box(0.24, base * (0.9 + r() * 0.14), d / 18 + 0.03, mix2(0x5a6080, 0x8a90ab, r()), { c: 0.05 }).end();
  }
  s.box(w - 0.1, base, d - 0.1, 0x555b78, { c: 0 });
  const rows = 11;
  const step = (top - base) / rows;
  const board: Paint = (p, n) => mix(0xd9e0f2, 0xaab6d6, noise(p.x * 0.8, p.y * 9) * 0.35 + (n.y < -0.5 ? 0.6 : 0));
  for (let i = 0; i < rows; i++) {
    const y = base + i * step;
    const o = 0.05;
    for (const [hx, hz, ax] of [[w / 2, d / 2, 0], [w / 2, d / 2, 1]] as const) {
      for (const sg of [-1, 1]) {
        const A = ax === 0 ? (x: number, yy: number, out: number) => new Vector3(x * hx, yy, sg * (hz + out)) : (x: number, yy: number, out: number) => new Vector3(sg * (hx + out), yy, x * hz);
        s.face([A(-1, y, o), A(1, y, o), A(1, y + step, 0), A(-1, y + step, 0)], new Vector3(0, y, 0), board);
        s.face([A(-1, y, o), A(1, y, o), A(1, y, 0), A(-1, y, 0)], new Vector3(0, y + 1, 0), board);
      }
    }
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) s.at((x * w) / 2, base, (z * d) / 2).box(0.24, top - base, 0.24, 0xf2f5ff, { c: 0.03 }).end();

  // The roof: tin with standing seams, the green of old copper.
  const line: [number, number][] = [...ROOF, [4.05, 3.24], [2.9, 3.3], [-2.9, 3.3], [-4.05, 3.24], ...ROOF.slice(1).reverse().map(([a, b]) => [-a, b] as [number, number])];
  const tin: Paint = (p) => mix(0x2a5f63, 0x17383f, noise(p.x * 0.6, p.y * 0.9) * 0.7);
  const L = w + 1.1;
  s.at(0, 0, 0, Math.PI / 2).prism(line, L, tin, 0xdfe6f7).end();
  for (let i = 0; i <= 15; i++) {
    const x = lerp(-L / 2 + 0.03, L / 2 - 0.03, i / 15);
    s.at(x, 0.055, 0, Math.PI / 2).prism(line, 0.06, tin, null).end();
  }
  // Snow on the roof. On the side of the street, more of it has slid down.
  blanket(s, L + 0.06, (x, side) => clamp(0.6 + (noise(x * 0.55 + 3, side * 5) - 0.5) * 0.75 + (side > 0 ? 0.02 : 0.22), 0.2, 1), 0.34, 3);

  // Icicles where the snow has slid down.
  for (let i = 0; i < 34; i++) {
    const x = lerp(-L / 2 + 0.2, L / 2 - 0.2, r());
    const l = 0.12 + r() * r() * 0.55;
    s.at(x, 3.28, 4.02, 0, Math.PI).cyl(0.035, 0.002, l, 5, 0xcfe4ff).end();
  }
  // 2 dormers look at the street.
  for (const x of [-2.15, 2.15]) {
    s.at(x, 4.1, 2.1);
    s.box(1.5, 1.35, 1.7, 0xd9e0f2, { c: 0.03 });
    s.at(0, 1.3, 0.1).prism([[-1, 0], [1, 0], [0, 0.95]], 2.1, tin, 0xe8eeff).end();
    s.at(0, 1.34, 0.1);
    for (const g of [-1, 1])
      s.face([new Vector3(0, 1.05, -1), new Vector3(0, 1.05, 1.06), new Vector3(g * 1.02, 0.1, 1.06), new Vector3(g * 1.02, 0.1, -1)], new Vector3(0, -1, 0), PALETTE.snow);
    s.end();
    s.at(0, 0.32, 0.86);
    pane(s, 0.78, 0.86, PALETTE.lamp, 2.1);
    s.end();
    s.end();
  }
  // Windows of the ground floor, with shutters in your color.
  const windows: [number, number, number, number, number, number][] = [
    [-2.65, 1.25, d / 2 + 0.06, 0, 1.25, 1.35],
    [2.65, 1.25, d / 2 + 0.06, 0, 1.25, 1.35],
    [w / 2 + 0.06, 1.25, 1.25, Math.PI / 2, 1.15, 1.35],
    [w / 2 + 0.06, 1.25, -1.35, Math.PI / 2, 1.15, 1.35],
    [w / 2 + 0.02, 4.15, 0, Math.PI / 2, 0.95, 1.15],
  ];
  for (const [x, y, z, ry, ww, hh] of windows) {
    s.at(x, y, z, ry);
    pane(s, ww, hh, PALETTE.lamp, 2.1);
    if (y < 3) for (const g of [-1, 1]) s.at(g * (ww / 2 + 0.33), -0.04, 0.03).box(0.36, hh + 0.08, 0.07, 0x1f6f6c, { c: 0.02 }).end();
    s.end();
  }
  // The gable wall above the boards.
  s.at(w / 2 + 0.01, 0, 0, Math.PI / 2);
  const gable: [number, number][] = [[-2.85, 3.5], [2.85, 3.5], [2.2, 4.35], [0, 7.0], [-2.2, 4.35]];
  s.at(0, 0, -0.06).prism(gable, 0.08, board, board).end();
  s.end();

  // Porch, stairs, door.
  s.at(0, 0, d / 2 + 0.95);
  s.box(3, 0.46, 1.9, 0x6a5148, { c: 0.04, top: 0x8b7468 });
  for (let i = 0; i < 3; i++) s.at(0, 0, 1.1 + i * 0.34).box(1.7, 0.36 - i * 0.12, 0.36, 0x7a6056, { c: 0.03, top: PALETTE.snow }).end();
  for (const x of [-1.35, 1.35]) {
    s.at(x, 0.46, 0.78).box(0.16, 2.35, 0.16, 0xf2f5ff, { c: 0.03 }).end();
    s.at(x, 0.46, -0.05).box(0.07, 0.8, 1.5, 0xdfe6f7, { c: 0.02, top: PALETTE.snow }).end();
  }
  s.at(0, 2.78, 0.05, Math.PI / 2).prism([[-1.25, 0], [1.2, 0], [1.2, 0.12], [-0.6, 0.72], [-1.25, 0.8]], 3.4, tin, 0xe8eeff).end();
  s.at(0, 3.12, 0.22, 0, 0.32).blob(1.62, 0.2, 0.98, PALETTE.snow, 0.14, 4, 6, 14).end();
  s.at(0, 0.46, -0.9).box(1.15, 2.2, 0.12, 0xf2f5ff, { c: 0.02 }).end();
  s.at(0, 0.46, -0.84).box(0.92, 2.05, 0.12, 0x1b8f86, { c: 0.03 }).end();
  s.at(0, 1.72, -0.76);
  pane(s, 0.5, 0.5, PALETTE.lamp, 1.9, 0x17736d);
  s.end();
  s.glow(1.6).at(0.34, 1.36, -0.75).blob(0.05, 0.05, 0.05, PALETTE.amber, 0, 1, 5, 6).end().glow(0);
  // A lamp next to the door.
  s.at(-0.86, 2.2, -0.72).box(0.16, 0.3, 0.16, 0x2a2f45, { c: 0.02 }).end();
  s.glow(3.2).at(-0.86, 2.06, -0.66).blob(0.09, 0.1, 0.09, PALETTE.lamp, 0, 1, 5, 6).end().glow(0);
  s.end();

  // Chimney.
  s.at(2.7, 5.2, -0.55);
  for (let i = 0; i < 7; i++) s.at((r() - 0.5) * 0.04, i * 0.44, 0, 0).box(1.02 + r() * 0.06, 0.45, 0.92 + r() * 0.06, mix2(0x6b6f8a, 0x4b4f6b, r()), { c: 0.06 }).end();
  s.at(0, 3.06, 0).box(1.24, 0.16, 1.12, 0x3f4360, { c: 0.04 }).end();
  s.at(0, 3.2, 0).blob(0.6, 0.17, 0.54, PALETTE.snow, 0.12, 8).end();
  s.at(0, 3.2, 0).cyl(0.2, 0.17, 0.42, 9, 0x8a4b3d).end();
  s.end();

  // A string of lights along the roof.
  const bulbs = [PALETTE.amber, PALETTE.teal, 0xfff1d6, PALETTE.amber, 0xfff1d6];
  for (let i = 0; i <= 30; i++) {
    const x = lerp(-L / 2 + 0.05, L / 2 - 0.05, i / 30);
    s.glow(2.6).at(x, 3.2 - Math.abs(Math.sin((i / 30) * Math.PI * 6)) * 0.1, 4.08).blob(0.055, 0.075, 0.055, bulbs[i % bulbs.length]!, 0, 1, 4, 6).end().glow(0);
  }
  const g = s.build();
  g.position.set(HAUS.x, 0, HAUS.z);

  // Light that falls out of the windows, and a little glow in the air.
  for (const x of [-2.65, 2.65]) {
    const p = pool(0xff9a3d, 4.2, 5.4, 0.42);
    p.position.set(x, 0.13, d / 2 + 2.5);
    g.add(p);
    const h = halo(0xff9a3d, 3.6, 0.2);
    h.position.set(x, 1.9, d / 2 + 0.35);
    g.add(h);
  }
  for (const z of [1.25, -1.35]) {
    const p = pool(0xff9a3d, 5, 3.8, 0.36);
    p.position.set(w / 2 + 2.3, 0.13, z);
    g.add(p);
    const h = halo(0xff9a3d, 3.2, 0.17);
    h.position.set(w / 2 + 0.35, 1.9, z);
    g.add(h);
  }
  const door = halo(PALETTE.lamp, 2.6, 0.42);
  door.position.set(-0.86, 2.1, d / 2 + 0.4);
  g.add(door);
  return g;
}

// ---------------------------------------------------------------- the street

/** Adds 1 neighbor to the shape. Returns the color and the size of its light on the snow. */
function smallHaus(s: Shape, seed: number): { light: number; w: number; d: number } {
  const r = rng(seed);
  const w = 3.6 + r() * 1.2;
  const d = 3 + r();
  const h = 2 + r() * 1.6;
  const wall = [0x8f9cc9, 0xa593bd, 0x7f93bf, 0xb7a0b4][Math.floor(r() * 4)]!;
  s.box(w, h, d, wall, { c: 0.04 });
  const o = 0.35;
  s.at(0, h, 0, Math.PI / 2).prism([[-d / 2 - o, -0.1], [d / 2 + o, -0.1], [0, d * 0.62]], w + 0.6, 0x3a3f68, mix2(wall, 0xffffff, 0.18)).end();
  s.at(0, h + 0.08, 0, Math.PI / 2).prism([[-d / 2 - o + 0.1, 0], [0, d * 0.62 - 0.1], [d / 2 + o - 0.1, 0], [0, d * 0.62 + 0.24]], w + 0.5, PALETTE.snow).end();
  s.at(w * 0.28, h + d * 0.3, 0).box(0.45, 1.25, 0.45, 0x444a68, { c: 0.04, top: PALETTE.snow }).end();
  const light = [PALETTE.lamp, 0xffd9a0, 0x9fc4ff][Math.floor(r() * 3)]!;
  s.glow(1.5);
  for (const x of [-w * 0.25, w * 0.25])
    for (let y = 0.7; y < h - 0.7; y += 1.35) {
      if (r() < 0.2) continue;
      s.at(x, y, d / 2 + 0.02).box(0.62, 0.78, 0.03, light, { c: 0 }).end();
      s.at(w / 2 + 0.02, y, x * 0.6, Math.PI / 2).box(0.56, 0.78, 0.03, light, { c: 0 }).end();
    }
  s.glow(0);
  s.at(0, 0, d / 2 + 0.03).box(0.6, 1.35, 0.05, 0x20233c, { c: 0 }).end();
  return { light, w, d };
}

function spruce(s: Shape, h: number, seed: number): void {
  const r = rng(seed);
  s.cyl(h * 0.035, h * 0.025, h * 0.2, 6, PALETTE.woodDark);
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y = h * (0.12 + t * 0.68);
    const rad = h * 0.235 * (1 - t * 0.78);
    const hh = h * (0.36 - t * 0.1);
    s.at(0, y, 0, r() * 6, (r() - 0.5) * 0.08, (r() - 0.5) * 0.08);
    const green = mixHex(0x1c4a50, 0x2b6a66, r());
    s.lathe([[rad * 0.3, hh * 0.12], [rad, 0]], 9, mixHex(0x0f2a33, 0x16363c, r()));
    s.lathe([[rad, 0], [rad * 0.62, hh * 0.36], [0.001, hh]], 9, (p, n) => mix(green, PALETTE.snow, smoothstep(0.38, 0.62, noise(p.x * 2.3 + seed, p.z * 2.3 + i) + n.y * 0.35)));
    s.end();
  }
}
const mixHex = (a: number, b: number, t: number): number => mix(a, b, t).getHex();

function street(): { fixed: Shape; lamp: Group } {
  const s = new Shape();
  const mid = (STREET.z0 + STREET.z1) / 2;
  // Asphalt with 2 clean lanes, where the wheels go.
  const n = 64;
  const strip = (z0: number, z1: number, y: number, paint: Paint) => {
    for (let i = 0; i < n; i++) {
      const x0 = lerp(-HALF, HALF, i / n);
      const x1 = lerp(-HALF, HALF, (i + 1) / n);
      const [a, za] = toBoard(x0, z0);
      const [b, zb] = toBoard(x1, z0);
      const [c, zc] = toBoard(x1, z1);
      const [d, zd] = toBoard(x0, z1);
      s.face([new Vector3(a, y, za), new Vector3(b, y, zb), new Vector3(c, y, zc), new Vector3(d, y, zd)], new Vector3((x0 + x1) / 2, -5, mid), paint);
    }
  };
  s.aoFloor = 1;
  const c0 = (z: number) => Math.round(z * 1.2);
  const wet = (p: Vector3, _n: Vector3): Color => mix(0x4a5482, 0xa9b8e2, smoothstep(0.25, 0.75, noise(p.x * 0.8, p.z * 1.9)));
  const lanes = 24;
  for (let i = 0; i < lanes; i++) {
    const z0 = lerp(STREET.z0 + 0.15, STREET.z1 - 0.15, i / lanes);
    const z1 = lerp(STREET.z0 + 0.15, STREET.z1 - 0.15, (i + 1) / lanes);
    strip(z0, z1, 0, (p) => {
      let rut = 0;
      for (const c of [-1.62, -0.66, 0.66, 1.62]) rut = Math.max(rut, Math.exp(-(((p.z - mid - c + Math.sin(p.x * 0.35 + c) * 0.07) / 0.2) ** 2)));
      return mix(wet(p, p) as Color, 0x20244a, rut * (0.62 + noise(p.x * 0.7, c0(p.z)) * 0.38));
    });
  }
  s.aoFloor = 0.5;

  // Shoveled path from the gate to the porch.
  const path: Paint = (p) => mix(0x8b98c4, 0x5c668e, noise(p.x * 3, p.z * 3) * 0.8);
  for (let i = 0; i < 7; i++) {
    const z = 3.1 + i * 1.28;
    const bend = Math.sin(i * 0.7) * 0.1;
    s.at(GATE_X + bend, 0.03, z, (noise(i, 3) - 0.5) * 0.12).box(1.35, 0.07, 1.12, path, { c: 0.04 }).end();
  }
  const r = rng(12);
  for (let i = 0; i < 18; i++) {
    const z = 2.9 + i * 0.5;
    for (const g of [-1, 1]) s.at(GATE_X + g * (0.98 + r() * 0.1), 0.02, z).blob(0.3 + r() * 0.12, 0.16 + r() * 0.12, 0.34, PALETTE.snow, 0.2, i * 3 + g, 4, 7).end();
  }

  // Fence with a gate in the middle.
  const fz = GATE.z;
  for (let x = -17; x <= 17.01; x += 0.36) {
    if (Math.abs(x - GATE_X) < 1.25) continue;
    const y = heightAt(x, fz) - 0.05;
    s.at(x, y, fz).box(0.13, 0.95, 0.06, 0xdfe6f7, { c: 0, top: PALETTE.snow }).end();
    s.at(x, y + 0.95, fz).blob(0.09, 0.06, 0.07, PALETTE.snow, 0, 1, 3, 5).end();
  }
  for (const [a, b] of [[-17, GATE_X - 1.25], [GATE_X + 1.25, 17]] as const)
    for (const y of [0.3, 0.68]) s.at((a + b) / 2, y, fz - 0.05).box(b - a, 0.09, 0.05, 0xc5cee6, { c: 0, top: PALETTE.snow }).end();
  for (const g of [-1, 1]) s.at(GATE_X + g * 1.36, 0, fz).box(0.34, 1.6, 0.34, 0xf2f5ff, { c: 0.05 }).end();
  // Mailbox.
  s.at(GATE_X + 2.7, 0.1, fz + 0.45);
  s.box(0.09, 1, 0.09, PALETTE.wood, { c: 0.01 });
  s.at(0, 1, 0).box(0.34, 0.3, 0.52, 0x2c3b63, { c: 0.08, top: PALETTE.snow }).end();
  s.end();
  // A hydrant with the flag that every hydrant here needs in January.
  s.at(-9.5, 0.15, STREET.z0 - 0.55);
  s.cyl(0.17, 0.15, 0.62, 9, 0xc9a23a).at(0, 0.62, 0).blob(0.17, 0.14, 0.17, PALETTE.snow, 0.05, 3).end();
  s.at(0.12, 0.2, 0).cyl(0.015, 0.012, 1.7, 5, 0xdfe6f7).at(0.17, 1.42, 0).box(0.34, 0.24, 0.02, 0xd8572a, { c: 0 }).end().end();
  s.end();
  // A car that nobody has dug out yet.
  s.at(-13.6, 0, STREET.z1 - 0.95);
  s.box(3.7, 0.62, 1.6, 0x33406b, { c: 0.14 });
  s.at(-0.15, 0.5, 0).box(2.1, 0.62, 1.42, 0x222848, { c: 0.2 }).end();
  s.at(-0.1, 0.72, 0).blob(1.95, 0.72, 1.02, PALETTE.snow, 0.12, 21, 8, 14).end();
  s.at(1.5, 0.42, 0).blob(0.75, 0.34, 0.86, PALETTE.snow, 0.15, 22).end();
  for (const x of [-1.15, 1.2]) for (const z of [-0.78, 0.78]) s.at(x, 0.3, z, 0, Math.PI / 2).cyl(0.31, 0.31, 0.14, 10, 0x11132a).end();
  s.end();

  // A snowman who sees everything.
  s.at(15.6, 0.05, 10.5, 0.35);
  s.at(0, 0.5, 0).blob(0.66, 0.58, 0.66, PALETTE.snow, 0.05, 1, 8, 12).end();
  s.at(0, 1.33, 0).blob(0.46, 0.42, 0.46, PALETTE.snow, 0.05, 2, 8, 12).end();
  s.at(0, 1.98, 0).blob(0.32, 0.31, 0.32, PALETTE.snow, 0.04, 3, 8, 12).end();
  s.at(0, 1.98, 0.3, 0, Math.PI / 2).cyl(0.05, 0.004, 0.36, 6, 0xe08a3a).end();
  for (const x of [-0.11, 0.11]) s.at(x, 2.08, 0.27).blob(0.035, 0.035, 0.03, 0x10122a, 0, 1, 4, 5).end();
  s.at(0, 1.64, 0).lathe([[0.33, 0], [0.38, 0.07], [0.31, 0.15]], 12, PALETTE.teal).end();
  s.at(0.2, 1.24, 0.36, 0, 0.1).box(0.13, 0.44, 0.06, PALETTE.teal, { c: 0.02 }).end();
  s.at(0, 2.14, 0).lathe([[0.3, 0], [0.31, 0.12], [0.24, 0.32], [0.06, 0.42]], 12, 0x1f6f6c).at(0, 0.45, 0).blob(0.09, 0.09, 0.09, PALETTE.snow, 0.2, 5).end().end();
  for (const g of [-1, 1]) s.tube([new Vector3(g * 0.4, 1.4, 0), new Vector3(g * 0.8, 1.62, 0.1), new Vector3(g * 0.98, 1.9, 0.1)], 0.025, PALETTE.woodDark, 4);
  s.end();

  // The woods behind.
  const spots: [number, number, number][] = [
    [-17.5, -6, 5.2], [-15.2, -9.4, 6.4], [-18, -11.6, 5.8], [-13.4, -13.2, 5], [-6.6, -17.6, 5.6], [5.2, -18.4, 6.6], [7.6, -16.6, 4.8], [17.6, -12.2, 5.6], [15.4, -15.4, 6.8], [18.4, -5.2, 4.6],
    [12.4, -9.4, 4.2], [-17.8, 9.6, 4.4], [18, 9.2, 3.8], [-9.2, -9.8, 3.6],
  ];
  spots.forEach(([x, z, h], i) => {
    s.at(x, heightAt(x, z) - 0.1, z, i);
    spruce(s, h, i * 7 + 3);
    s.end();
  });

  // The pole that brings the outside world: power and the internet.
  s.at(POLE.x, 0, POLE.z);
  s.cyl(0.17, 0.12, 8.2, 8, 0x4a3640);
  s.at(0, 7.3, 0).box(0.14, 0.16, 2.1, 0x3c2c36, { c: 0.02, top: PALETTE.snow }).end();
  s.at(0.32, 5.9, 0).cyl(0.26, 0.26, 0.75, 10, 0x6c7696).end();
  for (const z of [-0.9, 0, 0.9]) s.at(0, 7.46, z).cyl(0.05, 0.07, 0.16, 6, 0xc9d2e6).end();
  s.end();

  const lamp = new Shape();
  lamp.cyl(0.12, 0.07, 5.1, 8, 0x2b3050);
  lamp.tube([new Vector3(0, 5, 0), new Vector3(0, 5.5, 0.35), new Vector3(0, 5.6, 1), new Vector3(0, 5.45, 1.5)], 0.05, 0x2b3050, 6);
  lamp.at(0, 5.28, 1.55).lathe([[0.34, 0], [0.26, 0.17], [0.07, 0.27]], 10, 0x2b3050).end();
  lamp.at(0, 5.5, 1.55).blob(0.26, 0.09, 0.26, PALETTE.snow, 0.1, 2).end();
  lamp.glow(4).at(0, 5.25, 1.55).blob(0.2, 0.08, 0.2, PALETTE.lamp, 0, 1, 5, 9).end().glow(0);
  return { fixed: s, lamp: lamp.build() };
}

/** A cone of light in the falling snow. */
function cone(r0: number, r1: number, h: number, color: number, opacity: number): Mesh {
  const g = new BufferGeometry();
  const n = 24;
  const pos: number[] = [];
  const col: number[] = [];
  const c = rgb(color);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = ((i + 1) / n) * Math.PI * 2;
    const P = (r: number, y: number, t: number) => pos.push(Math.cos(t) * r, y, Math.sin(t) * r);
    P(r0, 0, a); P(r1, -h, b); P(r1, -h, a); P(r0, 0, a); P(r0, 0, b); P(r1, -h, b);
    for (const k of [1, 0, 0, 1, 1, 0]) col.push(c.r * k, c.g * k, c.b * k);
  }
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  const m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: 2, forceSinglePass: true }));
  m.name = "halo";
  m.userData.opacity = opacity;
  return m;
}

// ---------------------------------------------------------------- sky and weather

function sky(): ShaderMaterial {
  return new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { uT: { value: 0 }, uAspect: { value: 1 }, uStorm: { value: 0 }, uDawn: { value: 0 }, uAurora: { value: 0 }, uCity: { value: 0.6 }, uFlash: { value: 0 } },
    vertexShader: "varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }",
    fragmentShader: `
varying vec2 v; uniform float uT, uAspect, uStorm, uDawn, uAurora, uCity, uFlash;
float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return n(p)*0.5 + n(p*2.1+3.0)*0.27 + n(p*4.3+7.0)*0.14 + n(p*8.7)*0.07; }
void main(){
  float y = v.y * 0.5 + 0.5;
  vec2 p = vec2(v.x * uAspect, v.y);
  vec3 c = mix(vec3(0.0045, 0.0035, 0.018), vec3(0.012, 0.018, 0.075), smoothstep(0.0, 0.95, y));
  c += vec3(0.085, 0.012, 0.03) * uCity * exp(-pow((p.x + 0.9) * 0.9, 2.0) - pow((y - 0.66) * 3.2, 2.0));
  // Stars
  vec2 g = p * 90.0; vec2 id = floor(g); float s = h(id);
  float d = length(fract(g) - 0.5 - (vec2(h(id+3.0), h(id+9.0)) - 0.5) * 0.6);
  float star = step(0.985, s) * smoothstep(0.13, 0.0, d) * (0.55 + 0.45 * sin(uT * (0.6 + s * 2.0) + s * 90.0));
  c += vec3(0.75, 0.85, 1.0) * star * smoothstep(0.35, 0.9, y) * (1.0 - uStorm) * (1.0 - uDawn);
  // Northern lights: they come when the base is yours
  float w = fbm(vec2(p.x * 1.3 + uT * 0.02, uT * 0.03)) ;
  float band = 0.70 + (w - 0.45) * 0.55;
  float ray = 0.55 + 0.45 * n(vec2(p.x * 14.0 + w * 6.0, uT * 0.22));
  float a = smoothstep(band - 0.03, band + 0.015, y) * exp(-(y - band) * 7.5) * ray;
  float w2 = fbm(vec2(p.x * 1.7 - uT * 0.017 + 8.0, uT * 0.021 + 5.0));
  float b2 = 0.80 + (w2 - 0.45) * 0.4;
  float a2 = smoothstep(b2 - 0.03, b2 + 0.02, y) * exp(-(y - b2) * 9.0) * (0.5 + 0.5 * n(vec2(p.x * 19.0, uT * 0.3)));
  c += (mix(vec3(0.02, 0.52, 0.44), vec3(0.10, 0.12, 0.5), clamp((y - band) * 4.0, 0.0, 1.0)) * a + vec3(0.02, 0.32, 0.36) * a2 * 0.6) * uAurora * 0.75;
  // The morning after a long night
  vec3 sun = mix(vec3(0.95, 0.28, 0.08), vec3(0.30, 0.07, 0.28), smoothstep(0.38, 0.8, y));
  sun = mix(sun, vec3(0.05, 0.03, 0.16), smoothstep(0.72, 1.05, y));
  float cl = smoothstep(0.42, 0.75, fbm(vec2(p.x * 1.4 + uT * 0.01, y * 7.0)));
  sun += vec3(0.9, 0.35, 0.22) * cl * 0.35 * smoothstep(0.95, 0.5, y);
  sun = mix(vec3(0.055, 0.022, 0.10), sun, smoothstep(0.04, 0.58, y));
  c = mix(c, sun, uDawn);
  // The storm
  float sm = fbm(vec2(p.x * 1.6 + uT * 0.10, y * 3.0 - uT * 0.02));
  c = mix(c, vec3(0.018, 0.022, 0.045) + vec3(0.045, 0.05, 0.085) * sm, uStorm * 0.92);
  c += vec3(0.5, 0.6, 0.95) * uFlash * (0.35 + sm);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

function snowfall(count: number): Points {
  const r = rng(99);
  const p = new Float32Array(count * 3);
  const k = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    p.set([lerp(-26, 26, r()), r() * 24, lerp(-26, 26, r())], i * 3);
    k.set([r(), 0.4 + r() * 0.9], i * 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(p, 3));
  g.setAttribute("k", new BufferAttribute(k, 2));
  const m = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uT: { value: 0 }, uSize: { value: 1 }, uWind: { value: 0 }, uColor: { value: new Color(0xdfe9ff) } },
    vertexShader: `
attribute vec2 k; uniform float uT, uSize, uWind; varying float a;
void main(){
  vec3 p = position;
  float fall = uT * (0.9 + k.y * 0.8) * (1.0 + uWind * 1.4);
  p.y = mod(p.y - fall, 24.0);
  p.x += sin(uT * 0.7 + k.x * 40.0) * 0.5 - (24.0 - p.y) * uWind * 0.55;
  p.z += cos(uT * 0.5 + k.x * 60.0) * 0.5;
  p.x = mod(p.x + 26.0, 52.0) - 26.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  a = smoothstep(0.0, 1.5, p.y) * smoothstep(24.0, 19.0, p.y);
  gl_PointSize = uSize * k.y / -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
uniform vec3 uColor; varying float a;
void main(){ float d = length(gl_PointCoord - 0.5); float s = smoothstep(0.5, 0.1, d); if (s * a < 0.01) discard; gl_FragColor = vec4(uColor, s * a * 0.8); }`,
  });
  const pts = new Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  return pts;
}

/** Smoke of the chimney: soft spots that rise and grow. */
function smoke(): Points {
  const n = 26;
  const g = new BufferGeometry();
  const k = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) k[i * 3] = i / n;
  g.setAttribute("position", new BufferAttribute(k, 3));
  const m = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uT: { value: 0 }, uSize: { value: 1 }, uMap: { value: spotTexture() }, uWind: { value: 0 }, uPower: { value: 1 } },
    vertexShader: `
uniform float uT, uSize, uWind; varying float a;
void main(){
  float t = fract(position.x + uT * 0.055);
  vec3 p = vec3(sin(t * 9.0 + position.x * 40.0) * 0.25 * t + t * t * (1.5 + uWind * 9.0), t * (5.2 - uWind * 2.5), cos(t * 7.0 + position.x * 20.0) * 0.3 * t);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  a = smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.6);
  gl_PointSize = uSize * (0.5 + t * 3.1) / -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
uniform sampler2D uMap; uniform float uPower; varying float a;
void main(){ float s = texture2D(uMap, gl_PointCoord).a; gl_FragColor = vec4(vec3(0.62, 0.68, 0.9), s * a * 0.34 * uPower); }`,
  });
  const p = new Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = 4;
  return p;
}

// ---------------------------------------------------------------- all together

export function createWorld(o: { cells?: number; flakes?: number; shadow?: number } = {}): World {
  const scene = new Scene();
  const fog = new FogExp2(0x0b0a24, 0.0062);
  scene.fog = fog;
  const mood: Mood = { ...CALM };

  const skyMat = sky();
  const skyMesh = new Mesh(new PlaneGeometry(2, 2), skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);

  const land = ground(o.cells ?? 110);
  scene.add(land.mesh);
  const cut = edge().build(matte(), false);
  scene.add(cut);

  const st = street();
  scene.add(st.fixed.build());
  st.lamp.position.set(LAMP_X, heightAt(LAMP_X, STREET.z0 - 1) - 0.05, STREET.z0 - 1);
  const lampGlow = halo(PALETTE.lamp, 5.2, 0.5);
  lampGlow.position.set(0, 5.2, 1.55);
  const lampPool = pool(0xff9f45, 9.5, 9.5, 0.5);
  lampPool.position.set(0, 0.17, 1.7);
  const lampCone = cone(0.3, 3.1, 5.2, 0xff9f45, 0.13);
  lampCone.position.set(0, 5.25, 1.55);
  st.lamp.add(lampGlow, lampPool, lampCone);
  scene.add(st.lamp);

  const haus = buildHaus();
  haus.add(contact(12, 9, 0.4));
  scene.add(haus);

  const neighbors = new Group();
  const places: [number, number, number][] = [[-17.2, -1.4, 1.25], [-16.6, 4.6, 1.5], [-10.6, -16.6, 0.1], [-0.8, -17.4, -0.05], [11.4, -17, 0], [17.4, -9, -0.2]];
  const row = new Shape();
  places.forEach(([x, z, ry], i) => {
    row.at(x, heightAt(x, z) - 0.12, z, ry);
    const n = smallHaus(row, i * 31 + 4);
    row.end();
    const p = pool(n.light, n.w * 1.4, 2.6, 0.2);
    p.position.set(x + Math.sin(ry) * (n.d / 2 + 1), heightAt(x, z) + 0.05, z + Math.cos(ry) * (n.d / 2 + 1));
    p.rotation.y = ry;
    neighbors.add(p);
  });
  neighbors.add(row.build());
  scene.add(neighbors);

  // Cables: from the pole to the haus and along the street.
  const wires = new Shape();
  wires.aoFloor = 1;
  const sag = (a: Vector3, b: Vector3, drop: number) => {
    const pts: Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * drop;
      pts.push(p);
    }
    wires.tube(pts, 0.022, 0x0d0e22, 3);
  };
  const top = POLE.clone().setY(7.5);
  for (const dz of [-0.9, 0, 0.9]) sag(top.clone().add(new Vector3(0, 0, dz)), new Vector3(-HALF - 0.2, 7.2, STREET.z0 - 1 + dz), 0.25);
  sag(top.clone().add(new Vector3(0, -0.1, -0.9)), new Vector3(HAUS.x - HAUS.w / 2, 3.7, HAUS.z + HAUS.d / 2 - 0.4), 1.3);
  scene.add(wires.build(matte(), false));

  const big = sun(30);
  big.root.position.set(-34, -6, -34);
  big.root.rotation.y = Math.PI / 4;
  scene.add(big.root);
  let sunRise = 0;

  // 2 wings of a gate, in your color, so that nobody takes them for the fence.
  const wings = [-1, 1].map((g) => {
    const w = new Shape();
    w.ao = 0.4;
    for (let i = 0; i < 5; i++) w.at(-g * (0.13 + i * 0.235), 0.1, 0).box(0.19, 1.22 - i * 0.07, 0.07, 0x23857c, { c: 0.01, top: PALETTE.snow }).end();
    for (const y of [0.28, 0.82]) for (const z of [-0.06, 0.06]) w.at(-g * 0.6, y, z).box(1.17, 0.12, 0.05, 0xdfe6f7, { c: 0, top: PALETTE.snow }).end();
    const m = w.build();
    m.position.set(GATE_X + g * 1.18, 0, GATE.z);
    scene.add(m);
    return m;
  });

  // A lamp on each post. Teal: the gate is shut, and it is yours. Red: it is open, for everybody.
  const [shut, open] = [PALETTE.teal, PALETTE.red].map((color) => {
    const l = new Shape();
    l.aoFloor = 1;
    for (const g of [-1, 1]) l.glow(color === PALETTE.red ? 2.4 : 1.7).at(GATE_X + g * 1.36, 1.62, GATE.z).box(0.22, 0.3, 0.22, color, { c: 0.05 }).end().glow(0);
    const m = l.build(undefined, false);
    for (const g of [-1, 1]) {
      const h = halo(color, 1.7, 0.6);
      h.position.set(GATE_X + g * 1.36, 1.8, GATE.z);
      m.add(h);
    }
    scene.add(m);
    return m;
  }) as [Group, Group];
  const hats = new Shape();
  for (const g of [-1, 1]) {
    hats.at(GATE_X + g * 1.36, 1.92, GATE.z).box(0.38, 0.06, 0.38, 0x2a2f45, { c: 0.02 }).end();
    hats.at(GATE_X + g * 1.36, 1.98, GATE.z).blob(0.22, 0.12, 0.22, PALETTE.snow, 0.1, 2).end();
  }
  scene.add(hats.build());
  let gateOpen = 0;

  const flakes = snowfall(o.flakes ?? 900);
  scene.add(flakes);
  const puff = smoke();
  puff.position.set(HAUS.x + 2.7, 8.75, HAUS.z - 0.55);
  scene.add(puff);

  const hemi = new HemisphereLight(0x5b74c9, 0x2a2450, 1.35);
  const moon = new DirectionalLight(0xb4ccff, 2.1);
  moon.position.set(-19, 27, -9);
  moon.castShadow = true;
  moon.shadow.mapSize.setScalar(o.shadow ?? 2048);
  const c = moon.shadow.camera;
  c.left = c.bottom = -27;
  c.right = c.top = 27;
  c.near = 5;
  c.far = 75;
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.05;
  const porch = new PointLight(0xff9a45, 26, 13, 1.8);
  porch.position.set(HAUS.x - 0.4, 2.4, HAUS.z + HAUS.d / 2 + 2.6);
  const lampLight = new PointLight(0xffab57, 60, 16, 1.9);
  lampLight.position.set(LAMP_X, 4.9, STREET.z0 + 0.6);
  const fill = new DirectionalLight(0xbcc6ff, 1.7);
  fill.position.set(22, 6, 25);
  scene.add(hemi, moon, fill, porch, lampLight);

  const night = { hemi: rgb(0x5b74c9).clone(), moon: rgb(0xb4ccff).clone(), fog: rgb(0x0b0a24).clone() };
  const dawn = { hemi: rgb(0xd98aa0), moon: rgb(0xffa35c), fog: rgb(0x3a1430) };
  const gale = { hemi: rgb(0x47527a), moon: rgb(0x7f90c0), fog: rgb(0x10131f) };
  const last = { haus: -1, street: -1, next: -1, gate: 9 };
  let flash = 0;

  const ctx = land.canvas.getContext("2d")!;
  const clearMarks = () => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 1024, 1024);
    land.dirty();
  };
  clearMarks();

  const api: World = {
    eye: 60,
    scene,
    mood,
    heightAt,
    mark(x, z, width, length, angle, strength) {
      const k = 1024 / (HALF * 2);
      ctx.save();
      ctx.translate((x + HALF) * k, (z + HALF) * k);
      ctx.rotate(angle);
      ctx.fillStyle = `rgba(255,0,0,${strength})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, (length / 2) * k, (width / 2) * k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      land.dirty();
    },
    clearMarks,
    stamp(text, x, z, angle, size) {
      const k = 1024 / (HALF * 2);
      ctx.save();
      ctx.translate((x + HALF) * k, (z + HALF) * k);
      ctx.rotate(angle);
      ctx.fillStyle = "rgb(150,255,0)";
      ctx.font = `900 ${size * k * 0.42}px "Avenir Next", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, size * k * 0.02);
      ctx.restore();
      land.dirty();
    },
    sun(rise) {
      sunRise = rise;
    },
    gate(k) {
      gateOpen = k;
      wings[0]!.rotation.y = -k * 1.9;
      wings[1]!.rotation.y = k * 1.9;
    },
    update(t, dt) {
      land.send(dt);
      const u = skyMat.uniforms;
      big.rise(sunRise);
      if (mood.storm > 0.6 && Math.random() < dt * 0.35) flash = 1;
      flash = Math.max(0, flash - dt * 3.2);
      u.uT!.value = t;
      u.uStorm!.value = mood.storm;
      u.uDawn!.value = mood.dawn;
      u.uAurora!.value = mood.aurora;
      u.uCity!.value = mood.city;
      u.uFlash!.value = flash * flash * mood.storm;
      const mixIn = (out: Color, a: Color, b: Color, s: Color) => out.copy(a).lerp(b, mood.dawn).lerp(s, mood.storm);
      mixIn(hemi.color, night.hemi, dawn.hemi, gale.hemi);
      mixIn(moon.color, night.moon, dawn.moon, gale.moon);
      mixIn(fog.color, night.fog, dawn.fog, gale.fog);
      hemi.intensity = 1.35 + mood.aurora * 0.25 + mood.dawn * 0.5 - mood.storm * 0.55 + flash * 5 * mood.storm;
      moon.intensity = 2.1 + mood.dawn * 1.3 - mood.storm * 1.35;
      fog.density = 0.0062 * Math.min(1, 62 / api.eye);
      const fm = flakes.material as ShaderMaterial;
      fm.uniforms.uT!.value = t;
      fm.uniforms.uWind!.value = mood.storm;
      const sm = puff.material as ShaderMaterial;
      sm.uniforms.uT!.value = t;
      sm.uniforms.uWind!.value = mood.storm * 0.6;
      sm.uniforms.uPower!.value = 0.25 + mood.haus * 0.75;
      if (Math.abs(last.haus - mood.haus) > 0.003) {
        setPower(haus, mood.haus);
        porch.intensity = 26 * mood.haus;
        last.haus = mood.haus;
      }
      // Without power in the haus, there is no light at the gate either.
      const lamps = gateOpen > 0.5 ? mood.haus : -mood.haus;
      if (Math.abs(last.gate - lamps) > 0.003) {
        setPower(open, Math.max(0, lamps));
        setPower(shut, Math.max(0, -lamps));
        open.visible = gateOpen > 0.5;
        shut.visible = !open.visible;
        last.gate = lamps;
      }
      if (Math.abs(last.street - mood.street) > 0.003) {
        setPower(st.lamp, mood.street);
        lampLight.intensity = 60 * mood.street;
        last.street = mood.street;
      }
      if (Math.abs(last.next - mood.next) > 0.003) {
        setPower(neighbors, mood.next);
        last.next = mood.next;
      }
    },
  };
  return api;
}
