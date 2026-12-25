import assert from "node:assert/strict";
import test from "node:test";
import { Clock, Stop } from "../src/game/clock.ts";
import { Govern } from "../src/game/govern.ts";

const flush = () => new Promise<void>((r) => setImmediate(r));
async function run(c: Clock, seconds: number, dt = 1 / 60) {
  for (let i = 0; i < seconds / dt; i++) {
    c.tick(dt);
    await flush();
  }
}

test("a tween starts at 0, ends at 1, and pause means no tick", async () => {
  const c = new Clock();
  const got: number[] = [];
  const p = c.tween(0.5, (k) => got.push(k));
  assert.deepEqual(got, [0]);
  await run(c, 0.25);
  const half = got.at(-1)!;
  await flush();
  assert.equal(got.at(-1), half);
  await run(c, 0.4);
  await p;
  assert.equal(got.at(-1), 1);
});

test("until() says if it happened in time", async () => {
  const c = new Clock();
  let door = false;
  const late = c.until(() => door, 0.3);
  const patient = c.until(() => door);
  await run(c, 0.5);
  assert.equal(await late, false);
  door = true;
  await run(c, 0.05);
  assert.equal(await patient, true);
});

test("stop() ends all waiting stories, and new ones too", async () => {
  const c = new Clock();
  const a = c.wait(99);
  const b = c.until(() => false);
  c.stop();
  await assert.rejects(a, Stop);
  await assert.rejects(b, Stop);
  await assert.rejects(c.wait(1), Stop);
});

test("a part that ends itself in the middle of a step leaves nobody behind", async () => {
  // From a loop, and from a job that stands between 2 others.
  for (const how of ["loop", "job"]) {
    const c = new Clock();
    let after = 0;
    const before = c.wait(9);
    if (how === "loop") c.each(() => c.stop());
    else void c.until(() => (c.t > 0 ? (c.stop(), true) : false)).catch(() => {});
    c.each(() => void after++);
    const behind = c.wait(9);
    const all = Promise.allSettled([before, behind]);
    c.tick(0.1);
    for (const x of await all) assert.ok(x.status === "rejected" && x.reason instanceof Stop, how);
    after = 0;
    c.tick(0.1);
    assert.equal(after, 0, how);
  }
});

/** Plays so many seconds on a machine that needs ms(quality) for each picture. */
function look(g: Govern, seconds: number, ms: (q: number) => number): number {
  for (let t = 0; t < seconds; ) {
    const dt = ms(g.quality) / 1000;
    g.look(dt);
    t += dt;
  }
  return g.quality;
}

test("a slow machine goes down until it is fast enough, and stays there", () => {
  const g = new Govern(2, () => false);
  assert.equal(look(g, 20, (q) => [12, 16, 30, 40][q]!), 1);
  assert.equal(look(g, 60, () => 16), 1);
});

test("a phone that saves power keeps its quality, and lowers it when it gets really slow", () => {
  const g = new Govern(2, () => false);
  assert.equal(look(g, 30, () => 33), 2, "30 pictures per second on purpose");
  assert.equal(look(g, 30, () => 40), 2);
  assert.equal(look(g, 30, (q) => [40, 55, 67, 80][q]!), 0, "15 pictures per second");
  assert.equal(look(g, 30, () => 33), 0, "it does not go to and fro");
});

test("a very slow machine is not taken for a hidden page", () => {
  assert.equal(look(new Govern(2, () => false), 30, (q) => [150, 210, 267, 400][q]!), 0);
});

test("1 long picture, or a long pause, changes nothing", () => {
  const g = new Govern(2, () => false);
  for (let i = 0; i < 20; i++) {
    look(g, 1.5, () => 16);
    g.look(i % 2 ? 0.6 : 30);
  }
  assert.equal(g.quality, 2);
});

test("a fast machine with a big screen goes up 1 step", () => {
  assert.equal(look(new Govern(2, () => true), 15, () => 16), 3);
  assert.equal(look(new Govern(2, () => false), 15, () => 16), 2);
});
