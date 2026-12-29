import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const packages = ["svelte", "react", "preact", "vue", "angular"];

test("the five Header packages ship the same bridge and DOM controller", async () => {
  for (const file of ["host-bridge.ts", "header-host.ts"]) {
    const copies = await Promise.all(packages.map((name) => {
      const src = name === "svelte" ? "src/lib" : "src";
      return readFile(new URL(`../packages/components-${name}/${src}/${file}`, import.meta.url));
    }));
    for (const [index, copy] of copies.entries()) {
      assert.ok(copy.equals(copies[0]), `${packages[index]}/${file} differs from Svelte`);
    }
  }
});

test("React, Vue and Angular ship the same Header host styles", async () => {
  const marker = "/* Header in a host frame */";
  const blocks = await Promise.all(["react", "vue", "angular"].map(async (name) => {
    const css = await readFile(new URL(`../packages/components-${name}/src/styles.css`, import.meta.url), "utf8");
    const start = css.indexOf(marker);
    assert.notEqual(start, -1, `${name} is missing the Header host styles`);
    return css.slice(start);
  }));
  assert.equal(blocks[1], blocks[0], "Vue Header host styles differ from React");
  assert.equal(blocks[2], blocks[0], "Angular Header host styles differ from React");
});
