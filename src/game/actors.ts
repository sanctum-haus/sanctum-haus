// Everybody and everything that moves. An actor walks, turns, jumps, speaks, and leaves tracks in the snow.
import { Vector3, type Group, type Mesh, type MeshBasicMaterial, type Object3D } from "three";
import { Clock, outBack, side } from "./clock";
import type { Fx } from "./fx";
import type { Box, Hud, TagLook } from "./hud";
import type { Pose } from "./kit";
import { limp, slack } from "./models/props";
import type { Stage } from "./stage";
import type { World } from "./world";

/** An actor has all the numbers. Each model takes those that it knows. */
type AnyPose = Required<Pose>;
/** A model that can be an actor: the cast must know how big it is, in meters. */
export interface AnyModel {
  root: Group;
  height: number;
  radius?: number;
  update(t: number, dt: number, pose: AnyPose): void;
}
/** A thing that does not move by itself, as an actor. */
export function still(root: Group, height: number, radius: number, update: AnyModel["update"] = () => {}): AnyModel {
  return { root, height, radius, update };
}
type Point = readonly [x: number, z: number];

export interface Track {
  /** Width of 1 wheel, from the middle to each side, meters between 2 prints. */
  width: number;
  gauge: number;
  every: number;
  strength: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Gives the shapes of a model back to the graphics card. Shapes and pictures that others use too stay where they are. */
function release(root: Object3D): void {
  root.traverse((n) => {
    const m = n as Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    // Some things have a picture of their own. Everything else shares its material.
    const mine = m.material as MeshBasicMaterial;
    if (mine.userData?.own) {
      mine.map?.dispose();
      mine.dispose();
    }
  });
}

export class Actor<M extends AnyModel = AnyModel> {
  readonly pose: AnyPose = { speed: 0, load: 0, act: 0, power: 1, built: 1, phase: 0, awake: 1 };
  x = 0;
  z = 0;
  /** Direction: 0 looks along +z, to the street. */
  ry = 0;
  /** Meters above the ground. */
  lift = 0;
  /** It leans to the side, in radians. */
  roll = 0;
  scale = 1;
  /** Flat like a pancake (0.2) or long like a spring (1.4). */
  squash = 1;
  /** Without air: 0 = full, 1 = a flat balloon in the snow. */
  flat = 0;
  track: Track | null = null;
  gone = false;
  private bubble = "";
  private lastMark = 0;
  private route = 0;
  private flatWas = 0;
  /** How much the air moves that goes out or comes back in. */
  private gust = 0;
  /** Each thing falls together in its own way. */
  private readonly seed = Math.random() * 6;

  constructor(
    readonly id: string,
    readonly model: M,
    private readonly cast: Cast,
  ) {}

  get root(): Group {
    return this.model.root;
  }
  at(x: number, z: number, ry = this.ry): this {
    this.x = x;
    this.z = z;
    this.ry = ry;
    this.sync();
    return this;
  }
  /** Its height now, in meters. */
  get tall(): number {
    return this.model.height * this.scale * this.squash * slack(this.flat);
  }
  head(extra: number): Vector3 {
    return new Vector3(this.x, this.root.position.y + this.tall + extra, this.z);
  }
  middle(): Vector3 {
    return new Vector3(this.x, this.root.position.y + this.model.height * this.scale * slack(this.flat) * 0.5, this.z);
  }
  sync(): void {
    const r = this.root;
    r.position.set(this.x, this.cast.world.heightAt(this.x, this.z) + this.lift, this.z);
    r.rotation.set(0, this.ry, this.roll, "YXZ");
    const w = this.scale / Math.sqrt(Math.max(0.05, this.squash));
    r.scale.set(w, this.scale * this.squash, w);
  }

  /** Goes along points with a speed in meters per second. Later calls end earlier ones. */
  async go(points: readonly Point[], speed: number, o: { turn?: number; ease?: number } = {}): Promise<void> {
    const mine = ++this.route;
    let i = 0;
    let v = 0;
    const agile = o.turn ?? 5;
    const total = () => {
      let l = 0;
      let px = this.x;
      let pz = this.z;
      for (let k = i; k < points.length; k++) {
        l += Math.hypot(points[k]![0] - px, points[k]![1] - pz);
        [px, pz] = points[k]!;
      }
      return l;
    };
    const { clock } = this.cast;
    await new Promise<void>((resolve, reject) => {
      let there = false;
      const off = clock.each((dt) => {
        if (mine !== this.route || this.gone) {
          this.pose.speed = 0;
          there = true;
          resolve();
          return false;
        }
        const left = total();
        // It starts soft and it stops soft.
        const want = Math.min(speed, 0.25 + left * (o.ease ?? 2.2));
        v += (want - v) * Math.min(1, dt * 5);
        let step = v * dt;
        while (step > 0 && i < points.length) {
          const [tx, tz] = points[i]!;
          const d = Math.hypot(tx - this.x, tz - this.z);
          if (d <= step) {
            this.x = tx;
            this.z = tz;
            step -= d;
            i++;
            continue;
          }
          const want = Math.atan2(tx - this.x, tz - this.z);
          this.x += ((tx - this.x) / d) * step;
          this.z += ((tz - this.z) / d) * step;
          this.ry += wrap(want - this.ry) * Math.min(1, dt * agile);
          step = 0;
        }
        this.pose.speed = v;
        this.prints(v * dt);
        if (i >= points.length) {
          this.pose.speed = 0;
          there = true;
          resolve();
          return false;
        }
      });
      // When the story ends, nobody walks any more.
      side(clock.until(() => there).catch((e) => {
        off();
        reject(e);
      }));
    });
  }
  halt(): void {
    this.route++;
    this.pose.speed = 0;
  }
  private prints(d: number): void {
    const k = this.track;
    if (!k) return;
    this.lastMark += d;
    if (this.lastMark < k.every) return;
    this.lastMark = 0;
    const c = Math.cos(this.ry);
    const s = Math.sin(this.ry);
    for (const g of [-1, 1])
      this.cast.world.mark(this.x + c * g * k.gauge, this.z - s * g * k.gauge, k.width, k.every * 1.5, this.ry, k.strength);
  }
  async turnTo(x: number, z: number, seconds: number): Promise<void> {
    const from = this.ry;
    const d = wrap(Math.atan2(x - this.x, z - this.z) - from);
    await this.cast.clock.tween(seconds, (k) => (this.ry = from + d * k));
  }
  async to(pose: Partial<AnyPose>, seconds: number): Promise<void> {
    const from = { ...this.pose };
    await this.cast.clock.tween(seconds, (k) => {
      for (const n of Object.keys(pose) as (keyof AnyPose)[]) this.pose[n] = from[n] + (pose[n]! - from[n]) * k;
    });
  }
  /** Appears with a little jump. */
  async pop(seconds: number): Promise<void> {
    await this.cast.clock.tween(seconds, (k) => {
      this.scale = Math.max(0.01, outBack(k));
      this.squash = 1 + Math.sin(k * Math.PI * 2) * 0.22 * (1 - k);
    });
    this.scale = this.squash = 1;
  }
  async hop(height: number, seconds: number, times = 1): Promise<void> {
    for (let i = 0; i < times; i++) await this.cast.clock.tween(seconds, (k) => (this.lift = Math.sin(k * Math.PI) * height), (k) => k);
    this.lift = 0;
  }

  /** Speaks. The bubble goes away after so many seconds. */
  say(text: string, seconds: number, look: TagLook): void {
    this.bubble = text;
    this.cast.hud.tag(this.id, text, look);
    side(
      this.cast.clock.wait(seconds).then(() => {
        if (this.bubble === text) this.hush();
      }),
    );
  }
  hush(): void {
    this.bubble = "";
    this.cast.hud.dropTag(this.id);
  }
  /** Called with each picture. */
  update(t: number, dt: number): void {
    this.model.update(t, dt, this.pose);
    this.sync();
    if (dt > 0) this.gust += (Math.min(1, Math.abs(this.flat - this.flatWas) / dt) - this.gust) * Math.min(1, dt * 7);
    this.flatWas = this.flat;
    if (this.flat > 0) limp(this.root, this.flat, t, this.seed, this.gust, this.scale);
    if (this.bubble) {
      const p = this.cast.stage.toScreen(this.head(0.25));
      this.cast.hud.moveTag(this.id, p.x, p.y);
    }
  }
  remove(): void {
    if (this.gone) return;
    this.gone = true;
    this.halt();
    this.hush();
    this.root.removeFromParent();
    this.cast.forget(this.id);
    release(this.root);
  }
}

export class Cast {
  private readonly all = new Map<string, Actor>();
  constructor(
    readonly world: World,
    readonly stage: Stage,
    readonly fx: Fx,
    readonly hud: Hud,
    /** Each part of the game has its own clock. */
    public clock: Clock,
    /** What you hear when something heavy lands. */
    private readonly thud: (a: Actor) => void,
  ) {}

  add<M extends AnyModel>(id: string, model: M, x: number, z: number, ry = 0, track: Track | null = null): Actor<M> {
    this.all.get(id)?.remove();
    const a = new Actor(id, model, this).at(x, z, ry);
    a.track = track;
    this.all.set(id, a as unknown as Actor);
    this.world.scene.add(model.root);
    return a;
  }
  get(id: string): Actor | undefined {
    return this.all.get(id);
  }
  forget(id: string): void {
    this.all.delete(id);
  }
  land(a: Actor): void {
    const p = new Vector3(a.x, this.world.heightAt(a.x, a.z) + 0.15, a.z);
    this.fx.dust("snow", p, { count: 26, spread: (a.model.radius ?? 1) * 0.9 });
    this.stage.shake(Math.min(0.9, 0.22 * (a.model.radius ?? 1)));
    this.thud(a);
  }
  /** The actor under a point of the screen, if it is near enough. */
  pick(x: number, y: number, ids: readonly string[], reach: number): string | null {
    let best: string | null = null;
    let near = reach;
    for (const id of ids) {
      const a = this.all.get(id);
      if (!a) continue;
      const p = this.stage.toScreen(a.middle());
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < near) {
        near = d;
        best = id;
      }
    }
    return best;
  }
  /** The box around an actor on the screen, for the 4 corners. */
  box(id: string, room: number): Box | null {
    const a = this.all.get(id);
    if (!a || !a.root.visible) return null;
    const r = (a.model.radius ?? 1) * a.scale * 0.8;
    const y = a.root.position.y;
    const h = a.tall;
    let x0 = 1e9;
    let y0 = 1e9;
    let x1 = -1e9;
    let y1 = -1e9;
    for (const [dx, dy, dz] of [[-r, 0, r], [r, 0, -r], [r, 0, r], [-r, 0, -r], [-r * 0.6, h, r * 0.6], [r * 0.6, h, -r * 0.6]] as const) {
      const p = this.stage.toScreen(new Vector3(a.x + dx, y + dy, a.z + dz));
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    return { x: x0 - room, y: y0 - room, w: x1 - x0 + room * 2, h: y1 - y0 + room * 2 };
  }
  update(t: number, dt: number): void {
    for (const a of [...this.all.values()]) a.update(t, dt);
  }
  clear(): void {
    for (const a of [...this.all.values()]) a.remove();
  }
}
