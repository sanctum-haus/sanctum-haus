// The turret that you rent, and the Mac that is yours.
//
// Rented things are glossy, white and red, and they float on a small cloud: they never touch your ground.
// Things that are yours are made of stone and metal. They stand in the snow, and their light is teal.
import { Group, Matrix4, Vector3 } from "three";
import { CANDY, clamp, contact, halo, lerp, metal, mix, noise, PALETTE, plates, pool, rng, setPower, Shape, smoothstep, type Model, type Paint } from "../kit";

/** Both can be an actor: the cast must know how big they are, in meters. */
export interface Building extends Model {
  height: number;
  radius: number;
}

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const ease = (k: number) => 1 - Math.pow(1 - k, 3);
/** Goes a little too far and comes back, like a toy that snaps into place. */
const pop = (k: number) => (k >= 1 ? 1 : 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2));

// ---------------------------------------------------------------- rented

const GLOSS = CANDY.white;
const RED = CANDY.red;

function cloudBase(): Shape {
  const s = new Shape();
  s.aoFloor = 1;
  const seed = 159;
  const r = rng(seed);
  const puff: Paint = (p, n) => mix(0xffffff, 0xffb3c4, smoothstep(0.25, -0.7, n.y) * 0.85);
  s.at(0, 0.32, 0).blob(1.05, 0.34, 1.05, puff, 0.04, seed, 6, 14).end();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + r() * 0.4;
    const q = 0.44 + r() * 0.2;
    s.at(Math.cos(a) * 1.02, 0.28 + r() * 0.12, Math.sin(a) * 1.02).blob(q, q * 0.72, q, puff, 0.05, i + seed, 6, 10).end();
  }
  s.at(0, 0.56, 0).lathe([[1.02, 0], [1.06, 0.08], [1.02, 0.16], [0, 0.17]], 28, GLOSS).end();
  s.glow(1.3).at(0, 0.6, 0).lathe([[1.075, 0], [1.075, 0.07]], 28, RED).end().glow(0);
  return s;
}

export interface TurretModel extends Building {
  /** 0 = up, 1 = a deep bow. */
  bow(k: number): void;
  /** 0 = no hand, 1 = a red glove at its cap. It hangs on a spring, so it goes too far first. */
  glove(k: number): void;
  /** The sign of the company lights up. */
  blink(on: boolean): void;
}

/** A red glove on a spring. It lives in the cap of the turret, and it comes out for 1 reason only: a colleague. */
function gloveArm(): { root: Group; want(k: number): void; update(t: number, dt: number): void } {
  const root = new Group();
  const elbow = V(0.95, -0.12, 0.65);
  const wrist = V(0.52, 0.5, 1.08);
  // The spring: 5 turns around a line that goes out, and comes back to the cap.
  const wire: Vector3[] = [];
  const turns = 5;
  for (let i = 0; i <= turns * 12; i++) {
    const k = i / (turns * 12);
    const p = V(0, 0, 0).lerp(elbow, k).lerp(elbow.clone().lerp(wrist, k), k);
    const a = k * turns * Math.PI * 2;
    wire.push(p.add(V(Math.sin(a) * 0.09, Math.sin(a) * -0.09, Math.cos(a) * 0.13)));
  }
  const s = new Shape();
  s.aoFloor = 1;
  s.tube(wire, 0.05, 0xc9d2e6, 5);
  root.add(s.build(metal()));

  // The hand: flat, 3 fingers together, and it points at the cap.
  const h = new Shape();
  h.aoFloor = 1;
  h.at(0, -0.1, 0).cyl(0.19, 0.17, 0.14, 14, GLOSS, true).end();
  h.at(0, 0.3, 0).blob(0.26, 0.3, 0.14, RED, 0, 1, 8, 12).end();
  for (const x of [-0.16, 0, 0.16]) h.at(x, 0.64, 0).blob(0.09, x ? 0.22 : 0.26, 0.09, RED, 0, 1, 6, 8).end();
  h.at(-0.25, 0.3, 0.04, 0, 0, 0.87).at(0, 0.12, 0).blob(0.09, 0.2, 0.09, RED, 0, 1, 6, 8).end().end();
  const hand = h.build(metal());
  hand.position.copy(wrist);
  hand.scale.setScalar(1.35);
  const up = V(-0.66, -0.06, -0.74).normalize();
  const palm = V(-0.4, -0.85, 0.35);
  palm.addScaledVector(up, -palm.dot(up)).normalize();
  hand.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(up.clone().cross(palm), up, palm));
  root.add(hand);
  root.visible = false;

  let goal = 0;
  let k = 0;
  let speed = 0;
  return {
    root,
    want: (v) => void (goal = v),
    update(t, dt) {
      // A spring that goes 25 % too far. Small steps, so that a slow picture does not break it.
      for (let left = Math.min(dt, 0.25); left > 0; left -= 1 / 120) {
        const step = Math.min(left, 1 / 120);
        speed += ((goal - k) * 520 - speed * 18.4) * step;
        k = clamp(k + speed * step, 0, 1.4);
        if (k === 0) speed = 0;
      }
      root.visible = k > 0.03;
      root.scale.setScalar(0.1 + 0.9 * k);
      root.rotation.z = Math.sin(t * 9) * 0.03 * Math.min(1, k);
    },
  };
}

/** Protection, premium. It turns, it blinks, it looks strong. phase: 0 = here, 1 = sunk into the ground. */
export function rentedTurret(): TurretModel {
  const root = new Group();
  const float = new Group();
  root.add(float);
  const f = new Shape();
  f.aoFloor = 1;
  f.at(0, 0.72, 0).cyl(0.72, 0.56, 0.5, 18, 0xe5e0f0).end();
  const m = new Shape();
  m.aoFloor = 1;
  m.at(0, 0.08, 0).blob(0.68, 0.56, 0.68, GLOSS, 0, 1, 10, 18).end();
  m.at(0, 0.12, 0).lathe([[0.7, 0], [0.7, 0.12]], 22, RED).end();
  for (const g of [-1, 1]) m.at(g * 0.27, 0.16, 0.42, 0, Math.PI / 2 - 0.08).cyl(0.14, 0.12, 1.15, 12, 0xc9d2e6).at(0, 0.98, 0).cyl(0.17, 0.17, 0.2, 12, RED).end().end();
  m.glow(2.2).at(0, 0.62, 0).lathe([[0.12, 0], [0.12, 0.1], [0, 0.18]], 10, RED).end().glow(0);
  const gun = m.build(metal());
  gun.position.set(0, 1.42, 0);
  const air = halo(0xff9fb0, 4.4, 0.16);
  air.position.y = 1.6;
  float.add(cloudBase().build(metal()), f.build(metal()), gun, air);
  root.add(pool(0xff6f8a, 4.6, 4.6, 0.34), contact(3.2, 3.2, 0.42));

  const arm = gloveArm();
  arm.root.position.set(0.5, 0.36, 0);
  gun.add(arm.root);
  // The signs: on the brow and on both sides, so that you also see them when it aims at somebody.
  const mark = plates();
  mark.add(gun, 0.72, [0, 0.47, 0.52], 0, -0.62);
  for (const g of [-1, 1]) mark.add(gun, 0.72, [g * 0.7, 0.3, -0.06], (g * Math.PI) / 2, -0.3);

  let bowed = 0;
  // Somebody turns the turret: then it looks there for a while, and not around.
  let facing: number | null = null;
  let aimed = 0;
  let around = 1;
  let lit = -1;
  const height = 2.3;
  return {
    root,
    radius: 1.45,
    height,
    bow: (k) => void (bowed = k),
    glove: (k) => arm.want(k),
    blink: (on) => mark.blink(on),
    update(t, dt, { power = 1, built = 1, phase = 0 }) {
      if (Math.abs(power - lit) > 0.004) {
        setPower(root, power);
        lit = power;
      }
      const k = pop(built);
      // Without power the cloud falls down and tilts.
      float.position.y = lerp(-0.12, 0.34, power) + Math.sin(t * 1.7 + 6.3) * 0.09 * power - ease(phase) * (height + 0.8);
      float.rotation.z = (1 - power) * 0.09 + Math.sin(t * 1.1 + 6.3) * 0.018 * power + phase * 0.12;
      float.scale.set(k, k * (1 + (1 - k) * 0.4), k);
      root.visible = phase < 0.995;
      aimed = facing !== null && Math.abs(root.rotation.y - facing) > 1e-4 ? 6 : Math.max(0, aimed - dt);
      facing = root.rotation.y;
      around += ((aimed > 0 || bowed > 0.01 ? 0 : 1) - around) * Math.min(1, dt * 8);
      gun.rotation.y = Math.sin(t * 0.8) * 0.9 * power * around;
      gun.rotation.x = (1 - power) * 0.3 + bowed * 0.42;
      arm.update(t, dt);
    },
  };
}

// ---------------------------------------------------------------- yours

const STONE: Paint = (p, n) => {
  const c = mix(mix(0x4f5674, 0x868eac, noise(p.x * 2.1 + 3, p.z * 2.1 + p.y * 2.7)), 0x6f6a80, noise(p.y * 4, p.x * 3) * 0.4);
  return mix(c, PALETTE.snow, n.y > 0.7 ? smoothstep(0.3, 0.62, noise(p.x * 1.9 + 8, p.z * 1.9)) * 0.9 : 0);
};
const ALU: Paint = (p, n) => mix(0xd8deea, 0xaab4c8, noise(p.x * 1.4, p.z * 1.4) * 0.2 + (n.y < 0.2 ? 0.2 : 0));

/** Your Mac. It lands on 4 wheels, then it unfolds. phase: 0 = still a vehicle, 1 = unfolded. act = how strong its light is. */
export function yourMac(): Building {
  const root = new Group();
  const base = new Shape();
  base.at(0, 0, 0).cyl(2.05, 1.92, 0.3, 10, STONE).end();
  base.at(0, 0.3, 0, 0.3).cyl(1.72, 1.62, 0.26, 10, STONE).end();
  base.glow(1.5).at(0, 0.29, 0).lathe([[1.8, 0], [1.79, 0.05]], 40, PALETTE.teal).end().glow(0);
  const floor = base.build();
  root.add(floor);

  const wheels = new Shape();
  for (const g of [-1, 1]) for (const z of [-0.72, 0.72]) {
    wheels.at(g * 1.12, 0.36, z, 0, 0, -g * Math.PI / 2).cyl(0.36, 0.36, 0.3, 14, 0x20233c).at(0, 0.3, 0).cyl(0.17, 0.15, 0.05, 10, PALETTE.teal).end().end();
  }
  wheels.at(0, 0.36, 0).box(1.9, 0.2, 2.3, 0x3a3f62, { c: 0.05 }).end();
  const cart = wheels.build(metal());
  root.add(cart);

  // The computer: a flat block with round corners.
  const body = new Group();
  const b = new Shape();
  b.aoFloor = 0.8;
  const outline: [number, number][] = [];
  const R = 0.36;
  const X = 1.2;
  for (const [cx, cz, a0] of [[X - R, X - R, 0], [-(X - R), X - R, 1], [-(X - R), -(X - R), 2], [X - R, -(X - R), 3]] as const)
    for (let i = 0; i <= 6; i++) {
      const a = (a0 + i / 6) * (Math.PI / 2);
      outline.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R]);
    }
  b.at(0, 0.5, 0, 0, Math.PI / 2).prism(outline, 0.86, ALU, ALU).end();
  b.at(0, 0.02, 0, 0, Math.PI / 2).prism(outline.map(([x, y]) => [x * 0.94, y * 0.94] as [number, number]), 0.12, 0x2b3050).end();
  b.glow(2.6).at(0.86, 0.3, 1.205).blob(0.055, 0.055, 0.02, PALETTE.teal, 0, 1, 5, 9).end().glow(0);
  for (const x of [-0.72, -0.44]) b.at(x, 0.26, 1.2).box(0.17, 0.09, 0.03, 0x20233c, { c: 0 }).end();
  body.add(b.build(metal()));
  root.add(body);

  // What unfolds: a small mast with a light, and 4 arms that hold the stones.
  const mast = new Shape();
  mast.aoFloor = 1;
  mast.cyl(0.16, 0.1, 1.5, 10, ALU).at(0, 0.5, 0).lathe([[0.3, 0], [0.34, 0.05], [0.3, 0.1]], 14, 0x3a3f62).end();
  mast.glow(1.8).at(0, 1.72, 0).lathe([[0.001, -0.3], [0.27, -0.02], [0.27, 0.06], [0.001, 0.36]], 8, (p, n) => mix(PALETTE.teal, 0xffffff, Math.max(0, n.y) * 0.4)).end().glow(0);
  const tower = mast.build(metal());
  tower.position.y = 1.35;
  root.add(tower);
  const arms: Group[] = [];
  for (let i = 0; i < 4; i++) {
    const s = new Shape();
    s.aoFloor = 0.8;
    s.at(0, 0, 0.55).box(0.5, 0.12, 1.1, ALU, { c: 0.04 }).end();
    s.at(0, 0, 1.12).box(0.62, 0.34, 0.24, 0x3a3f62, { c: 0.05 }).end();
    s.glow(1.6).at(0, 0.125, 0.6).box(0.07, 0.02, 0.85, PALETTE.teal, { c: 0 }).end().glow(0);
    const g = s.build(metal());
    g.position.set(0, 0.62, 1.06);
    const holder = new Group();
    holder.rotation.y = (i / 4) * Math.PI * 2 + Math.PI / 4;
    holder.add(g);
    arms.push(g);
    root.add(holder);
  }
  const light = halo(PALETTE.teal, 5, 0.5);
  root.add(light);
  const ground = pool(PALETTE.teal, 9, 9, 0.4);
  root.add(ground, contact(5, 5, 0.6));

  return {
    root,
    radius: 2.1,
    height: 3.2,
    update(t, dt, { phase = 1, act = 0 }) {
      const down = smoothstep(0, 0.25, phase);
      const out = Math.max(0.001, pop(smoothstep(0.2, 0.62, phase)));
      const up = Math.max(0.001, pop(smoothstep(0.55, 1, phase)));
      cart.scale.setScalar(Math.max(0.001, 1 - down));
      cart.visible = down < 0.98;
      floor.scale.setScalar(out);
      body.position.y = lerp(0.52, 0.5, down) + out * 0.02 + Math.sin(t * 15) * 0.012 * (1 - down);
      tower.scale.setScalar(up);
      tower.rotation.y += dt * 0.5;
      for (const a of arms) {
        a.rotation.x = lerp(-1.6, 0.13, out);
        a.scale.setScalar(out);
      }
      light.position.y = lerp(1.2, 3.1, up);
      light.scale.setScalar((3.4 + up * 1.8) * (1 + Math.sin(t * 2.1) * 0.05 + act * 0.5));
      ground.scale.setScalar(0.55 + 0.45 * up);
    },
  };
}
