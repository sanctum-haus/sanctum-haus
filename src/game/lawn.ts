// The lawn: the crystals that grow in the garden, and the circle that shows how far a seat can be heard.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from "three";
import { crystal, PALETTE, rgb, rng, Shape, spotTexture } from "./kit";

export interface Lawn {
  group: Group;
  /** Shows a crystal at a place. k = 0 is nothing, 1 is fully grown. */
  crystal(slot: number, x: number, y: number, z: number, k: number): void;
  /** A thin circle on the snow: this far a seat can be heard. r = 0 hides it. */
  range(x: number, z: number, r: number): void;
  update(t: number): void;
}

export function createLawn(max: number, ground: (x: number, z: number) => number): Lawn {
  const group = new Group();
  const s = new Shape();
  s.aoFloor = 1;
  s.at(0, 0, 0, 0, 0, 0.12);
  crystal(s, 0.72, 0.17, PALETTE.teal, 1.25);
  s.end();
  s.at(0.17, 0, 0.09, 1, 0.2, -0.42);
  crystal(s, 0.46, 0.12, PALETTE.teal, 1.25);
  s.end();
  s.at(-0.13, 0, 0.12, 2, 0.35, 0.4);
  crystal(s, 0.38, 0.1, PALETTE.teal, 1.25);
  s.end();
  const gems = new InstancedMesh((s.build().children[0] as Mesh).geometry, new MeshBasicMaterial({ vertexColors: true }), max);
  const lights = new InstancedMesh(
    new PlaneGeometry(2.1, 2.1).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: spotTexture(), color: PALETTE.teal, transparent: true, opacity: 0.42, blending: AdditiveBlending, depthWrite: false }),
    max,
  );
  for (const m of [gems, lights]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    group.add(m);
  }
  lights.renderOrder = 2;
  const state = Array.from({ length: max }, () => ({ x: 0, y: 0, z: 0, k: 0 }));
  const r = rng(17);
  const turn = Array.from({ length: max }, () => r() * 6.28);
  const zero = new Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < max; i++) {
    gems.setMatrixAt(i, zero);
    lights.setMatrixAt(i, zero);
  }

  const m = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const up = new Vector3(0, 1, 0);
  const size = new Vector3();
  const N = 96;
  const edge = new BufferGeometry();
  edge.setAttribute("position", new BufferAttribute(new Float32Array(N * 6), 3));
  const index: number[] = [];
  for (let i = 0; i < N; i += 2) {
    // Every second piece is missing, so that it reads as a border and not as a thing.
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  edge.setIndex(index);
  const circle = new Mesh(edge, new MeshBasicMaterial({ color: rgb(PALETTE.teal), transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide, forceSinglePass: true }));
  circle.frustumCulled = false;
  circle.renderOrder = 3;
  circle.visible = false;
  group.add(circle);
  let last = "";

  return {
    group,
    crystal(slot, x, y, z, k) {
      Object.assign(state[slot]!, { x, y, z, k });
    },
    range(x, z, r) {
      circle.visible = r > 0;
      const key = `${x}|${z}|${r.toFixed(2)}`;
      if (r <= 0 || key === last) return;
      last = key;
      const a = edge.attributes.position as BufferAttribute;
      for (let i = 0; i < N; i++) {
        const w = (i / N) * Math.PI * 2;
        for (const o of [0, 1]) {
          const q = r - o * 0.16;
          const px = x + Math.cos(w) * q;
          const pz = z + Math.sin(w) * q;
          a.setXYZ(i * 2 + o, px, ground(px, pz) + 0.16, pz);
        }
      }
      a.needsUpdate = true;
    },
    update(t) {
      for (let i = 0; i < max; i++) {
        const c = state[i]!;
        if (c.k <= 0.001) {
          gems.setMatrixAt(i, zero);
          lights.setMatrixAt(i, zero);
          continue;
        }
        const k = c.k;
        gems.setMatrixAt(i, m.compose(p.set(c.x, c.y, c.z), q.setFromAxisAngle(up, turn[i]!), size.setScalar(k * (1 + Math.sin(t * 2.4 + turn[i]!) * 0.05))));
        lights.setMatrixAt(i, m.compose(p.set(c.x, ground(c.x, c.z) + 0.1, c.z), q.identity(), size.setScalar(Math.max(0.01, k * Math.max(0, 1 - (c.y - ground(c.x, c.z)) * 0.3)))));
      }
      gems.instanceMatrix.needsUpdate = true;
      lights.instanceMatrix.needsUpdate = true;
    },
  };
}
