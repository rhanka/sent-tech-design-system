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

test("React, Vue, Angular and Preact ship the same Header host styles", async () => {
  const marker = 'html[data-st-host-pending] .st-header:not(.st-header--preserve),';
  const ports = ["react", "vue", "angular", "preact"];
  const blocks = await Promise.all(ports.map(async (name) => {
    const css = await readFile(new URL(`../packages/components-${name}/src/styles.css`, import.meta.url), "utf8");
    const start = css.indexOf(marker);
    assert.notEqual(start, -1, `${name} is missing the Header host styles`);
    const nextComponent = css.indexOf("/* ---", start);
    assert.notEqual(nextComponent, -1, `${name} is missing a section after the Header host styles`);
    return css.slice(start, nextComponent).trimEnd();
  }));
  for (const [index, block] of blocks.entries()) {
    assert.equal(block, blocks[0], `${ports[index]} Header host styles differ from React`);
  }
});
