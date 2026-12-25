// Every sentence of the game is true, short, and names no company. And no sentence is missing.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { RAID } from "../src/game/raid/words.ts";
import { EN, speaker } from "../src/game/words.ts";

const dir = new URL("../src/game/", import.meta.url);
const files = fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !/(^|\/)words\.ts$/.test(f));
const code = files.map((f) => fs.readFileSync(new URL(f, dir), "utf8")).join("\n");
/** The game gets both tables in 1. */
const WORDS: Record<string, string> = { ...EN, ...RAID };
const all = Object.entries(WORDS);

test("no word stands in both tables", () => {
  assert.deepEqual(Object.keys(EN).filter((k) => k in RAID), []);
});

test("each sentence that the code asks for exists", () => {
  const asked = [...code.matchAll(/\b(?:w|say|has)\(\s*"([a-z0-9_]+\.[a-z0-9_.]+)"/g)].map((m) => m[1]!);
  assert.ok(asked.length > 80, `found ${asked.length}`);
  assert.deepEqual([...new Set(asked.filter((k) => !(k in WORDS)))], []);
});

test("no sentence waits for a call that never comes", () => {
  // Keys that the code puts together, like `placed.${card}`.
  const parts = [...code.matchAll(/`([a-z0-9_]+\.[a-z0-9_]*)\$\{/g)].map((m) => m[1]!);
  const quoted = new Set([...code.matchAll(/"([a-z0-9_]+(?:\.[a-z0-9_]+)?)"/g)].map((m) => m[1]!));
  const dead = Object.keys(WORDS).filter((k) => !quoted.has(k) && !parts.some((p) => k.startsWith(p)));
  assert.deepEqual(dead, []);
});

test("no company, no dash, no emoji", () => {
  const names = /openai|chatgpt|google|gemini|amazon|alexa|microsoft|apple|meta\b|facebook|anthropic|claude|copilot|github|cloudflare|tiktok|netflix|adobe|uber|star wars|command\s*&|conquer|jedi|\bsith/i;
  for (const [k, v] of all) {
    assert.doesNotMatch(v, names, k);
    assert.doesNotMatch(v, /[\u2013\u2014]|\p{Extended_Pictographic}/u, k);
  }
});

test("no promise that is not true", () => {
  // The backup leaves the Mac (encrypted). Apple could stop a program. The local model is small.
  const wrong = /nothing (?:ever )?leaves|never leaves|nobody can switch|kill switch|as good as|faster than|unhackable|100 ?%|forever|photos? come back|every night(?!, if)/i;
  for (const [k, v] of all) if (!/^(?:rent|rcard|sign|tap|terms|bill|ad|flat)\./.test(k)) assert.doesNotMatch(v, wrong, k);
});

test("a line can be read in the time that it stays", () => {
  // The end card stays as long as somebody wants.
  for (const [k, v] of all) if (!k.startsWith("end.")) assert.ok(v.length <= 78, `${k}: ${v.length} letters`);
});

test("a missing word is seen, a value is put in", () => {
  const s = speaker({ a: "{n} jars" });
  assert.equal(s.w("a", { n: 3 }), "3 jars");
  assert.equal(s.w("nope"), "[nope]");
});
