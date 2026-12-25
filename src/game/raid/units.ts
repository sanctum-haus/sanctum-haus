// Everybody who comes in the raid, ready to use. The big ones come from a stock: who is beaten goes back into it.
// The small ones are a crowd: 1 call for all of them, and 1 for their shadows. The shapes stand in models/.
import { Group, Mesh, type Object3D, Sphere, Vector3 } from "three";
import { clamp, type Shape } from "../kit";
import { blimp, box, cloud, cookie, type Figure, friend, hiker, paintSigns, phisher, reaper, terms, tracker, truck, type Walk, type Walker } from "./models/foes";
import { type Baked, Build, Crowd, Eye, Puppet, swing } from "./models/puppet";
import { cables, pig, type Cables, type Pig } from "./models/pig";
import { gnome, LINES, THING } from "./models/things";
import type { BigKind, Speak, Swarm, Unit, UnitPose, Units } from "./parts";
import type { ThingId } from "./types";
import { RAID } from "./words";

const BIG: Record<BigKind, (b: Build) => Figure> = { truck, harvester: reaper, blimp, phisher, friend, hiker, terms, cloud };
/** So long somebody is flat and bright after a hit. */
const HIT = 0.12;
/** Seconds between 2 times that a big one shines white. */
const SHINE = 0.45;
const blow = (p: UnitPose): number => (p.hit < HIT ? 1 - Math.max(0, p.hit) / HIT : 0);

interface Big extends Unit {
  puppet: Puppet;
  /** Nobody has seen it since it came out of the stock: it takes its pose at once. */
  first: boolean;
}

/** Nobody fights these: there is only 1 of each, and somebody else moves its groups. */
export interface Solo<T> {
  root: Group;
  model: T;
  /** After its groups have moved. light: 0 = its lamps are off. */
  draw(light?: number): void;
}
export interface Extras {
  pig(): Solo<Pig>;
  cables(ropes: number, pieces: number): Solo<Cables>;
  free(): void;
}

/** w = the words of the page. free() lets go of everything, when the whole game ends. */
export function createUnits(w: Speak = (k) => RAID[k] ?? ""): Units & Extras {
  const signs = paintSigns(w);
  const eye = new Eye();
  const baked = new Map<string, Baked>();
  const stock = new Map<BigKind, Big[]>();
  const all: { free(): void }[] = [];

  function fresh(kind: BigKind): Big {
    const b = new Build(!baked.has(kind), signs, eye);
    const f = BIG[kind](b);
    let shape = baked.get(kind);
    if (!shape) {
      shape = b.bake();
      shape.geometry.boundingSphere = new Sphere(new Vector3(0, f.height / 2, 0), Math.max(f.height, f.radius * 2.4));
      baked.set(kind, shape);
    }
    const puppet = new Puppet(b.rig, b.nodes, shape, signs.texture);
    all.push(puppet);
    eye.watch(puppet.mesh);
    const root = new Group();
    root.name = kind;
    root.add(puppet.mesh);
    let awake = 1;
    /** When it began to shine for the last time. */
    let lit = 0;
    const big: Big = {
      root,
      height: f.height,
      radius: f.radius,
      puppet,
      first: true,
      pose(t, real, p) {
        const dt = big.first ? 1 : real;
        if (big.first) lit = -1;
        big.first = false;
        awake += (p.awake - awake) * clamp(dt * 9);
        root.updateWorldMatrix(true, false);
        const e = root.matrixWorld.elements;
        f.update(t, dt, p, Math.atan2(e[8]!, e[10]!), puppet.color);
        const k = blow(p);
        b.rig.scale.set(1 + k * 0.13, 1 - k * 0.2, 1 + k * 0.13);
        // Qui-Gon hits it 5 times per second. It jumps each time, but a white blimp that flickers so fast can hurt somebody.
        if (k && t - lit > SHINE) lit = t;
        puppet.flash = Math.max(0, 1 - (t - lit) / HIT) * 0.45;
        puppet.light = awake;
        puppet.draw();
      },
      weak: f.weak
        ? (out) => {
            root.updateWorldMatrix(true, false);
            return out.setFromMatrixPosition(f.weak!.matrixWorld).applyMatrix4(root.matrixWorld);
          }
        : undefined,
    };
    return big;
  }

  function swarm(make: (b: Build) => Walk, room: number): Swarm & { crowd: Crowd } {
    const b = new Build(true, signs, eye);
    const f = make(b);
    const crowd = new Crowd(b.rig, b.nodes, b.bake(), signs.texture, room);
    all.push(crowd);
    eye.watch(crowd.mesh);
    const known = new Map<number, Walker & { x: number; z: number; t: number; picture: number }>();
    let picture = 0;
    return {
      root: crowd.mesh,
      height: f.height,
      radius: f.radius,
      crowd,
      begin() {
        picture++;
        crowd.begin();
      },
      set(x, y, z, way, t, id, p) {
        let m = known.get(id);
        if (!m) known.set(id, (m = { x, z, t, way: 0, yaw: way, flee: p.flee ? 1 : 0, awake: p.awake, own: (id * 0.618034) % 1, picture }));
        const dt = clamp(t - m.t, 0, 0.1);
        // The feet follow the ground: who is pushed back slides, and who stands still stands still.
        m.way += Math.min(0.5, Math.hypot(x - m.x, z - m.z));
        m.x = x;
        m.z = z;
        m.t = t;
        m.picture = picture;
        m.yaw = swing(m.yaw, way, dt * 8);
        m.flee += ((p.flee ? 1 : 0) - m.flee) * clamp(dt * 7);
        m.awake += (p.awake - m.awake) * clamp(dt * 10);
        const k = blow(p);
        b.rig.position.set(x, y, z);
        b.rig.scale.set(1 + k * 0.25, 1 - k * 0.35, 1 + k * 0.25);
        f.update(t, p, m, eye, way);
        crowd.add(k * 0.5, m.awake);
      },
      end() {
        crowd.end();
        for (const [id, m] of known) if (m.picture !== picture) known.delete(id);
      },
    };
  }

  function solo<T>(name: string, make: (b: Build) => T): Solo<T> {
    const b = new Build(true, signs, eye);
    const model = make(b);
    const shape = b.bake();
    baked.set(name, shape);
    const puppet = new Puppet(b.rig, b.nodes, shape, signs.texture);
    // Its parts go far away from the place where they were made.
    puppet.mesh.frustumCulled = false;
    all.push(puppet);
    const root = new Group();
    root.name = name;
    root.add(puppet.mesh);
    return {
      root,
      model,
      draw(light = 1) {
        puppet.light = light;
        puppet.draw();
      },
    };
  }

  /** A thing that does not move by itself. All of them share 1 paint. */
  let still: Puppet | null = null;
  const small = new Map<string, Mesh>();
  function piece(name: string, draw: (s: Shape) => void, line?: (typeof LINES)[ThingId]): Mesh {
    let m = small.get(name);
    if (!m) {
      const b = new Build(true, signs, eye);
      b.part(b.rig, [0, 0, 0], draw);
      const shape = b.bake(line);
      baked.set(name, shape);
      if (!still) all.push((still = new Puppet(b.rig, b.nodes, shape, signs.texture)));
      m = new Mesh(shape.geometry, still.mesh.material);
      m.customDepthMaterial = still.mesh.customDepthMaterial;
      m.castShadow = m.receiveShadow = true;
      m.name = name;
      small.set(name, m);
    }
    const copy = m.clone();
    copy.customDepthMaterial = m.customDepthMaterial;
    return copy;
  }

  const crowds = { cookie: swarm(cookie, 128), tracker: swarm(tracker, 64), box: swarm(box, 24) };
  const take = (kind: BigKind): Big => stock.get(kind)?.pop() ?? fresh(kind);
  const give = (kind: BigKind, u: Unit): void => {
    u.root.removeFromParent();
    (u as Big).first = true;
    stock.set(kind, [...(stock.get(kind) ?? []), u as Big]);
  };
  return {
    take,
    give,
    swarm: crowds,
    thing: (id) => piece(id, THING[id], LINES[id]),
    gnome: () => piece("gnome", gnome),
    pig: () => solo("pig", pig),
    cables: (ropes, pieces) => solo("cables", (b) => cables(b, ropes, pieces)),
    samples() {
      // 1 of each kind is built here, while the page still waits. So nobody has to be built in the middle of a wave.
      const twin = (m: Mesh, material = m.material) => new Mesh(m.geometry, material);
      const out: Object3D[] = [];
      for (const kind of Object.keys(BIG) as BigKind[]) {
        const n = kind === "truck" || kind === "harvester" ? 2 : 1;
        const some = Array.from({ length: n }, () => take(kind));
        for (const u of some) give(kind, u);
        if (kind === "truck") out.push(twin(some[0]!.puppet.mesh), twin(some[0]!.puppet.mesh, some[0]!.puppet.mesh.customDepthMaterial!));
      }
      for (const id of Object.keys(THING) as ThingId[]) piece(id, THING[id], LINES[id]);
      out.push(twin(crowds.cookie.crowd.mesh), twin(crowds.cookie.crowd.mesh, crowds.cookie.crowd.shade));
      return out;
    },
    free() {
      for (const x of all) x.free();
      for (const x of baked.values()) x.geometry.dispose();
      signs.texture.dispose();
    },
  };
}
