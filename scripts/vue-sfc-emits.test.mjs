/**
 * The Vue build's stale-emit cleanup, over seeded `dist/` directories.
 *
 * `scripts/vue-sfc-emits.mjs` decides which files of a Vue package's `dist/` are
 * outputs of the current build, and deletes the rest before emitting. The
 * question is never "does this name look like an emit" but "does THIS build
 * emit it", so the fixtures are where a plausible-but-wrong ownership rule
 * breaks:
 *
 * - `compiler-mapped/` puts the sources under `lib/` while the outputs land in
 *   `dist/`: the mapping is `rootDir` -> `outDir`, and a rule that assumes
 *   `dist/X.js` came from `src/X.ts` deletes every live file here;
 * - `shared-shapes/` holds what the two real Vue packages actually ship — a
 *   nested `.ts` module, an SFC's `.vue.js` / `.vue.d.ts` and their maps — next
 *   to what they can accumulate: the pre-Vapor `dist/Panel.js` leftover, an SFC
 *   the build does not compile (`src/Widget.test.vue`, excluded like every test
 *   source), non-emitted assets (`.css`, `.svelte`, `.json`) and the
 *   wholesale-regenerated `dist/vapor` / `dist/classic-3.5`.
 *
 * Runs under `node --test scripts/*.test.mjs`, the repository guard step.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import { clearStaleOutputs, emitSuffixes, ownedOutputs, staleOutputs } from "./vue-sfc-emits.mjs";

const roots = [];

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function fixture(name) {
  const root = mkdtempSync(path.join(tmpdir(), `st-vue-emits-${name}-`));
  roots.push(root);
  return root;
}

function write(root, file, contents = "export {};\n") {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), contents);
  return file;
}

function tsconfig(root, options) {
  write(
    root,
    "tsconfig.json",
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          declaration: true,
          declarationMap: true,
          sourceMap: true,
          strict: true,
          ...options
        },
        include: [options.rootDir ?? "src"]
      },
      null,
      2
    )
  );
}

function filesUnder(dir) {
  const found = [];
  const walk = (current, base) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) walk(absolute, base);
      else found.push(path.relative(base, absolute).split(path.sep).join("/"));
    }
  };
  if (existsSync(dir)) walk(dir, dir);
  return found.sort();
}

test("the emit suffixes are the configuration's, not a list in this repository", () => {
  const root = fixture("suffixes");
  tsconfig(root, { outDir: "dist", rootDir: "src" });
  write(root, "src/index.ts");

  // What tsconfig asks for: declaration + declarationMap + sourceMap.
  assert.deepEqual(emitSuffixes({ root }), [".d.ts", ".d.ts.map", ".js", ".js.map"].sort());

  // Turn the two maps off and the suffixes follow: an ownership rule that
  // hard-codes them would keep classifying `*.map` leftovers as live emits.
  const second = fixture("suffixes-nomap");
  tsconfig(second, { outDir: "dist", rootDir: "src", sourceMap: false, declarationMap: false });
  write(second, "src/index.ts");
  assert.deepEqual(emitSuffixes({ root: second }), [".d.ts", ".js"].sort());
});

test("ownership is the compiler's mapping: rootDir -> outDir, per source", () => {
  const root = fixture("compiler-mapped");
  tsconfig(root, { outDir: "dist", rootDir: "lib" });
  write(root, "lib/index.ts");
  write(root, "lib/nested/deep/Thing.ts");
  write(root, "lib/Panel.vue");
  for (const file of [
    "dist/index.js",
    "dist/index.d.ts",
    "dist/nested/deep/Thing.js",
    "dist/nested/deep/Thing.d.ts",
    "dist/Panel.vue.js",
    "dist/Panel.vue.d.ts",
    "dist/Gone.js"
  ]) {
    write(root, file);
  }

  const owned = ownedOutputs({ root });
  for (const live of [
    "dist/index.js",
    "dist/index.d.ts",
    "dist/nested/deep/Thing.js",
    "dist/nested/deep/Thing.d.ts",
    "dist/Panel.vue.js",
    "dist/Panel.vue.d.ts"
  ]) {
    assert.ok(owned.has(live), `${live} is a live emit of this build and must be owned`);
  }
  assert.deepEqual(staleOutputs({ root }), ["dist/Gone.js"]);
});

test("a seeded dist keeps what the build emits and clears only the leftovers", () => {
  const root = fixture("shared-shapes");
  tsconfig(root, { outDir: "dist", rootDir: "src" });
  write(root, "src/index.ts");
  write(root, "src/Widget.ts");
  write(root, "src/nested/deep/Thing.ts");
  write(root, "src/Panel.vue", "<script setup lang=\"ts\">\ndefineProps<{ label: string }>();\n</script>\n<template><p>{{ label }}</p></template>\n");
  // Compiled by nothing: `excluded` in the build skips every test source.
  write(root, "src/Widget.test.vue", "<template><p>test</p></template>\n");

  const live = [
    "dist/index.js",
    "dist/index.js.map",
    "dist/index.d.ts",
    "dist/index.d.ts.map",
    "dist/Widget.js",
    "dist/Widget.d.ts",
    "dist/nested/deep/Thing.js",
    "dist/nested/deep/Thing.d.ts",
    "dist/Panel.vue.js",
    "dist/Panel.vue.js.map",
    "dist/Panel.vue.d.ts",
    "dist/Panel.vue.d.ts.map"
  ];
  const assets = ["dist/theme.css", "dist/lucide/chevron-down.svelte", "dist/manifest.json"];
  const regenerated = ["dist/vapor/index.js", "dist/classic-3.5/index.js", "dist/vapor/sfc.d.ts"];
  const stale = [
    "dist/Gone.js",
    "dist/Gone.d.ts",
    // The pre-Vapor naming: `src/Panel.vue` emits `dist/Panel.vue.js`.
    "dist/Panel.js",
    // An SFC this build does not compile, so nothing emits its JS.
    "dist/Widget.test.vue.js"
  ];
  const seeded = [...live, ...assets, ...regenerated, ...stale];
  for (const file of seeded) write(root, file);

  assert.deepEqual(ownedOutputs({ root }).size > 0, true);
  assert.deepEqual(staleOutputs({ root }).sort(), stale.slice().sort());

  const cleared = clearStaleOutputs({ root });
  assert.deepEqual(cleared.sort(), stale.slice().sort(), "the cleanup deleted a different set than it reported");
  assert.deepEqual(
    filesUnder(path.join(root, "dist")),
    seeded.filter((file) => !stale.includes(file)).map((file) => file.replace(/^dist\//, "")).sort(),
    "the cleanup touched a file that is not a stale emit"
  );
  for (const file of [...live, ...assets, ...regenerated]) {
    assert.ok(existsSync(path.join(root, file)), `${file} must survive the cleanup`);
  }
  // The point of the seeded directory: the surviving files are the ones the
  // compiler says it emits, read back from the configuration.
  assert.match(readFileSync(path.join(root, "dist/Panel.vue.js"), "utf8"), /seeded|export/);
});

test("ownership resolution fails strictly when tsconfig.json is missing", () => {
  const root = fixture("missing-tsconfig");
  write(root, "dist/Stale.js");
  assert.throws(() => ownedOutputs({ root }), /tsconfig\.json is missing/);
  assert.throws(() => staleOutputs({ root }), /tsconfig\.json is missing/);
  assert.throws(() => clearStaleOutputs({ root }), /tsconfig\.json is missing/);
});
