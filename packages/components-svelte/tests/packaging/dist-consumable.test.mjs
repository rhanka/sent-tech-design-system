/**
 * Published-dist consumability, the two packaging defects reported against
 * `@sentropic/design-system-svelte@0.73.0`:
 *
 * 1. every `dist/*.svelte` must be plain JavaScript — no `lang="ts"`, no type
 *    annotations left to parse. Each file is compiled by the real
 *    `svelte/compiler` with no preprocessing at all, which is the layer an
 *    esbuild-based consumer hands the file to; the 0.73.0 tarball failed exactly
 *    there (`Expected ")" but found "?"`). A sibling `*.svelte.d.ts` must still
 *    exist for every component, so stripping the runtime types did not cost the
 *    declarations;
 * 2. per-component deep imports must resolve through the `exports` map:
 *    `@sentropic/design-system-svelte/Button.svelte` (Svelte tooling resolves the
 *    `svelte` condition, plain esbuild the `default` one), and every entry the
 *    map answered before still answers.
 *
 * WHAT THIS DOES NOT COVER: no component is mounted — `compile()` proves the
 * shipped file parses and needs no TypeScript transform, not that it renders.
 * No bundler runs either: esbuild / esbuild-svelte are not workspace
 * dependencies and this test installs nothing, so it exercises the compile step
 * those plug-ins delegate to.
 *
 * Needs a built `dist/`; runs through the package script `test:dist`
 * (`node --conditions=svelte --test tests/packaging/dist-consumable.test.mjs`),
 * never through `vitest run src`, which stays dist-free.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "svelte/compiler";

const PACKAGE_DIR = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const DIST_DIR = join(PACKAGE_DIR, "dist");
const PACKAGE_NAME = "@sentropic/design-system-svelte";
const manifest = JSON.parse(readFileSync(join(PACKAGE_DIR, "package.json"), "utf8"));

/** Every `.svelte` file under `dist/`, at any depth, package-relative. */
function distSvelteFiles(dir = DIST_DIR) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...distSvelteFiles(path));
    else if (entry.name.endsWith(".svelte")) found.push(path);
  }
  return found.sort();
}

/** Entries the map published before the component subpath existed. */
const EXISTING_EXPORTS = [
  ".",
  "./presence-badge",
  "./diagram-icons",
  "./diagram-render",
  "./rich-text-editor",
  "./rich-text-editor.css"
];

test("dist .svelte files are plain JavaScript that the compiler accepts untouched", () => {
  const files = distSvelteFiles();
  assert.ok(files.length > 0, "dist/ carries no .svelte file — run `npm run build` first");

  for (const file of files) {
    const name = relative(PACKAGE_DIR, file);
    const source = readFileSync(file, "utf8");

    assert.ok(
      !/<script[^>]*\slang=["']ts["']/.test(source),
      `${name} still declares <script lang="ts"> — its script must ship as plain JavaScript`
    );
    assert.ok(
      existsSync(`${file}.d.ts`),
      `${name} has no .svelte.d.ts — the component would ship without its declarations`
    );

    try {
      // No preprocess: what an esbuild-svelte consumer does to the file.
      compile(source, { filename: name, generate: "client" });
    } catch (error) {
      assert.fail(`${name} does not compile as-is: ${error.message.split("\n")[0]}`);
    }
  }
});

test("a component deep import resolves through the exports map", () => {
  const resolved = import.meta.resolve(`${PACKAGE_NAME}/Button.svelte`);
  const path = fileURLToPath(resolved);

  assert.equal(path, resolve(DIST_DIR, "Button.svelte"));
  assert.ok(existsSync(path), "the resolved dist file does not exist");
  assert.ok(existsSync(`${path}.d.ts`), "the resolved component has no declarations");

  // Nested components follow the same pattern (`*` spans the path separator),
  // so the wildcard is not a top-level-only promise.
  assert.equal(
    fileURLToPath(import.meta.resolve(`${PACKAGE_NAME}/presence-badge/LockPresenceBadge.svelte`)),
    resolve(DIST_DIR, "presence-badge/LockPresenceBadge.svelte")
  );
});

test("the component subpath maps runtime and types to dist", () => {
  assert.deepEqual(manifest.exports["./*.svelte"], {
    types: "./dist/*.svelte.d.ts",
    svelte: "./dist/*.svelte",
    default: "./dist/*.svelte"
  });
});

test("every previously published entry is still exported", () => {
  for (const entry of EXISTING_EXPORTS) {
    assert.ok(
      manifest.exports[entry] !== undefined,
      `the exports map no longer answers \`${entry}\``
    );
  }
});
