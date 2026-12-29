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
