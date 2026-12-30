import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "vitest";

const dist = new URL("../../../dist/studio/navigator/", import.meta.url);
const entry = new URL("index.js", dist);

test.skipIf(!process.env.CI && !existsSync(entry))("the built navigator contains only its own core", () => {
  for (const extension of ["js", "cjs"]) {
    const code = readFileSync(new URL(`index.${extension}`, dist), "utf8");
    assert.match(code, /createLocalSource/);
    assert.doesNotMatch(code, /(?:import\s*[(\x22\x27]|\bfrom\s*[\x22\x27]|\brequire\s*\()/u);
    const map = JSON.parse(readFileSync(new URL(`index.${extension}.map`, dist), "utf8"));
    assert.ok(map.sources.length > 0);
    for (const source of map.sources) assert.match(source, /\/src\/studio\/navigator\//u);
  }
});
