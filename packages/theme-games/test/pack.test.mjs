import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
  const fonts = new URL("css/fonts.css", pkg);
  const css = readFileSync(fonts, "utf8");
  const assets = [...css.matchAll(/src: url\("(\.\.\/fonts\/[^"]+)"\)/g)];
  assert.equal(assets.length, 2);
  for (const [, path] of assets) {
    assert.equal(readFileSync(new URL(path, fonts)).subarray(0, 4).toString(), "wOF2");
  }
  for (const family of ["caprasimo", "gabarito"]) {
    const license = readFileSync(new URL(`fonts/${family}-LICENSE.txt`, pkg), "utf8");
    assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/i);
  }
  assert.doesNotMatch(readFileSync(new URL("css/games.css", pkg), "utf8"), /url\(|@import|@font-face/);
});
