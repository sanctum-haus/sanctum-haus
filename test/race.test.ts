// The runners on the first page: 5 of them, always with the leader, with you, and with the one whom you can beat next.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Row } from "../src/game/raid/parts.ts";
import { hasSeen, keepOpen, openRun, remember } from "../src/game/can.ts";
import { track } from "../src/game/raid/trial-race.ts";

const TEN: Row[] = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((score) => ({ n: 0, name: `X${score}`, score, wave: 1, splits: [] }));
/** The best n of them, and place i is you. */
const field = (n: number, i: number): Row[] => TEN.slice(0, n).map((r, k) => (k === i ? { ...r, me: true } : r));

test("nobody has played yet, or you have not: the last one on the track is a good beginning", () => {
  assert.deepEqual(track([]), { shown: [], next: null });
  const t = track(TEN);
  assert.deepEqual(t.shown.map((r) => r.score), [10, 9, 8, 7, 6]);
  assert.equal(t.next?.score, 6);
});

test("a new player sees the leader, and then 4 whom he can really beat", () => {
  const see = (...k: number[]) => {
    const { shown, next } = track(k.map((n) => ({ ...TEN[0]!, score: n * 1000 })));
    assert.equal(next, shown.at(-1) ?? null);
    return shown.map((r) => r.score / 1000);
  };
  assert.deepEqual(see(815, 335, 205, 154, 85, 36, 21, 10, 8, 3, 1), [815, 36, 21, 10, 8]);
  assert.deepEqual(see(400, 61, 60, 40, 20, 10, 5), [400, 60, 40, 20, 10], "60,000 is still a goal");
  assert.deepEqual(see(815, 335, 205, 154, 85, 36, 21), [815, 154, 85, 36, 21], "fewer than 4: the last 4");
  assert.deepEqual(see(900, 800, 700, 600, 500, 400), [900, 700, 600, 500, 400], "nobody is so near");
  assert.deepEqual(see(50, 40, 30, 20, 10, 5), [50, 40, 30, 20, 10], "the leader himself is near, and he stands there 1 time");
  assert.deepEqual(see(500, 20), [500, 20]);
});

test("the leader, you and your next goal are always on the track, and nobody stands there 2 times", () => {
  for (let n = 1; n <= TEN.length; n++)
    for (let i = 0; i < n; i++) {
      const rows = field(n, i);
      const { shown, next } = track(rows);
      const at = `${i + 1} of ${n}`;
      assert.equal(shown.length, Math.min(5, n), at);
      assert.equal(new Set(shown).size, shown.length, at);
      assert.equal(shown[0], rows[0], at);
      assert.ok(shown.some((r) => r.me), at);
      assert.equal(next, rows[i - 1] ?? null, at);
      assert.ok(!next || shown.includes(next), at);
      // The best one comes first.
      assert.deepEqual(shown.map((r) => r.score), shown.map((r) => r.score).sort((a, b) => b - a), at);
    }
});

/** What this computer keeps. null = a private window that keeps nothing. */
const storage = (box: Map<string, string> | null) => {
  const no = () => {
    throw new Error("private");
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: box ? { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) } : { getItem: no, setItem: no } });
};

test("the phone rings in wave 9: the points come back, without the presses", () => {
  const box = new Map<string, string>();
  storage(box);
  assert.equal(openRun(), null);
  const points = { day: "2026-12-25", score: 41200, wave: 9, splits: [900, 2400] };
  keepOpen({ ...points, log: "a long run" } as Parameters<typeof keepOpen>[0]);
  assert.deepEqual(openRun(), points);
  keepOpen(null);
  assert.equal(openRun(), null);
  for (const bad of ["{", "7", "[]", "{}", JSON.stringify({ ...points, day: "tonight" }), JSON.stringify({ ...points, score: -1 }), JSON.stringify({ ...points, splits: null }), JSON.stringify({ ...points, splits: ["1"] })]) {
    box.set("haus.open", bad);
    assert.equal(openRun(), null, bad);
  }
});

test("a private window: the story comes 1 time, and nothing breaks", () => {
  storage(null);
  assert.equal(hasSeen(), false);
  remember();
  assert.equal(hasSeen(), true);
  keepOpen({ day: "2026-12-25", score: 1, wave: 1, splits: [] });
  assert.equal(openRun(), null);
});
