import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const pkg = new URL("../", import.meta.url);

test("npm packs the entry points, styles and OFL assets without test or map files", () => {
  const cache = mkdtempSync(fileURLToPath(new URL("./.pack-cache-", pkg)));
  try {
    const output = execFileSync("npm", ["pack", "--dry-run", "--json", "--cache", cache], { cwd: pkg, encoding: "utf8" });
    const [{ files }] = JSON.parse(output);
    assert.deepEqual(files.map(({ path }) => path).sort(), [
      "LICENSE",
      "LICENSE.THIRD-PARTY.md",
      "README.md",
      "css/fonts.css",
      "css/games.css",
      "css/long-name.css",
      "dist/house.d.ts",
      "dist/house.js",
      "dist/teen.d.ts",
      "dist/teen.js",
      "dist/values.d.ts",
      "dist/values.js",
      "fonts/caprasimo-LICENSE.txt",
      "fonts/caprasimo-fr-en.woff2",
      "fonts/gabarito-700-fr-en.woff2",
      "fonts/gabarito-LICENSE.txt",
      "package.json",
    ]);
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
});

test("font-face URLs resolve to the shipped French and English WOFF2 subsets", () => {
  const upstreamHashes = {
    "../fonts/caprasimo-fr-en.woff2": "daad718188b0cbcb117176ffc44cb987ee2b8456f3f659e2bcdff25a7a853c89",
    "../fonts/gabarito-700-fr-en.woff2": "e06308c89e22b3a986969fe9b162076537cb75b653cb0b7efea06e07ac102b79",
  };
  const fonts = new URL("css/fonts.css", pkg);
  const css = readFileSync(fonts, "utf8");
  const assets = [...css.matchAll(/src: url\("(\.\.\/fonts\/[^"]+)"\)/g)];
  assert.deepEqual(assets.map(([, path]) => path).sort(), Object.keys(upstreamHashes));
  for (const [, path] of assets) {
    const font = readFileSync(new URL(path, fonts));
    assert.equal(font.subarray(0, 4).toString(), "wOF2");
    assert.equal(createHash("sha256").update(font).digest("hex"), upstreamHashes[path], path);
  }
  for (const family of ["caprasimo", "gabarito"]) {
    const license = readFileSync(new URL(`fonts/${family}-LICENSE.txt`, pkg), "utf8");
    assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/i);
  }
  assert.doesNotMatch(readFileSync(new URL("css/games.css", pkg), "utf8"), /url\(|@import|@font-face/);
});
