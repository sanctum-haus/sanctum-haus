// What the finished site must keep: the licenses of others, which the build takes out of the code, and its own strict header.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the site serves the license of Three.js and of the font, word for word", () => {
  const all = read("public/licenses.txt");
  for (const path of ["node_modules/three/LICENSE", "node_modules/@fontsource-variable/newsreader/LICENSE"]) assert.ok(all.includes(read(path).trim()), path);
  assert.match(read("src/pages/index.astro"), /href="\/licenses\.txt"/);
});

test("no words of size 0: Safari hides them, but they keep their width and push the page out of the screen", () => {
  for (const f of readdirSync(new URL("../src", import.meta.url), { recursive: true, encoding: "utf8" })) if (/\.(css|astro)$/.test(f)) assert.doesNotMatch(read(`src/${f}`), /font-size:\s*0(px)?\s*[;}]/, f);
});

test("the game writes no style inside of HTML: the header of the site forbids it, and only the live page would show that", () => {
  assert.match(read("public/_headers"), /style-src 'self'/);
  for (const f of readdirSync(new URL("../src/game", import.meta.url), { recursive: true, encoding: "utf8" })) if (f.endsWith(".ts")) assert.doesNotMatch(read(`src/game/${f}`), /<[^>]* style=|setAttribute\("style/, f);
});

test("the host adds nothing to our pages: without no-transform it puts its own visitor counter into each one", () => {
  const blocks = read("public/_headers").split(/\n(?=\/)/);
  const all = blocks.filter((b) => b.startsWith("/*\n"));
  assert.equal(all.length, 1, "a second block with the same path takes the place of the first one");
  assert.match(all[0], /^  Cache-Control: .*\bno-transform\b/m);
  assert.match(all[0], /script-src 'self';/);
  assert.match(blocks.find((b) => b.startsWith("/_astro/*\n")) ?? "", /! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable/, "the game's files keep their own time");
});
