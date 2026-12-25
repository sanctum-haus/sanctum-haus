// The players of the story. They are the models of the raid, but here they walk, hop and speak like actors.
import { Group } from "three";
import { still, type Actor, type AnyModel, type Track } from "../actors";
import type { Made } from "../make";
import type { Swarm, Unit, UnitPose } from "./parts";

const calmly = (): UnitPose => ({ speed: 0, awake: 1, act: 0, health: 1, hit: 9, flee: false, bare: false });

export interface Puppet extends AnyModel {
  /** Somebody has tapped it: squashed and bright for a moment. */
  hit(): void;
}
/** 1 big model, such as The Cloud. */
export function puppet(u: Unit): Puppet {
  const root = new Group();
  root.add(u.root);
  const p = calmly();
  return {
    root,
    height: u.height,
    radius: u.radius,
    hit: () => void (p.hit = 0),
    update(t, dt, pose) {
      p.hit += dt;
      p.speed = pose.speed;
      p.awake = pose.awake;
      p.act = pose.act;
      u.pose(t, dt, p);
    },
  };
}

export interface Extra {
  a: Actor;
  look: UnitPose;
}
export interface Crowd {
  all: Extra[];
  add(x: number, z: number, ry: number): Extra;
}
/** Trackers have 4 small wheels. A cookie hops, and leaves nothing behind but crumbs. */
const WHEELS: Track = { width: 0.16, gauge: 0.5, every: 0.2, strength: 0.6 };
/** Many small ones. Each is an actor without a body of its own: the swarm draws all of them at once. */
export function crowd(g: Made, kind: string, swarm: Swarm): Crowd {
  const all: Extra[] = [];
  const root = new Group();
  root.add(swarm.root);
  const stage = g.cast.add(`${kind}s`, still(root, 0, 0, (t, dt) => {
    swarm.begin();
    all.forEach(({ a, look }, i) => {
      if (a.gone) return;
      look.hit += dt;
      look.speed = a.pose.speed;
      look.act = a.pose.act;
      look.awake = a.pose.awake;
      swarm.set(a.x, g.world.heightAt(a.x, a.z) + a.lift, a.z, a.ry, t, i, look);
    });
    swarm.end();
  }), 0, 0);
  // It lies on the map, not on a place: its middle is the middle of the world.
  stage.lift = -g.world.heightAt(0, 0);
  return {
    all,
    add(x, z, ry) {
      const e = { a: g.cast.add(`${kind}${all.length}`, still(new Group(), swarm.height, swarm.radius), x, z, ry, kind === "tracker" ? WHEELS : null), look: calmly() };
      all.push(e);
      return e;
    },
  };
}
