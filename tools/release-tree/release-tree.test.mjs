// Test-first spec for the DS shared-library release tree (3D framing lot R0a,
// design.md §13.3): the build step that turns built package dists into the
// immutable, versioned release tree, the per-version manifest with SRI
// integrity values, the tree index, and the checker that fails on any
// mismatch. Node only, zero dependency, zero Python.
//
// RED HISTORY: written before tools/release-tree/release-tree.mjs existed;
// every test failed at import ("Cannot find module …/release-tree.mjs").

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  buildReleaseTree,
  checkReleaseTree,
  readManifest,
  sha256Integrity,
  sha384Integrity,
} from "./release-tree.mjs";

function fixtureTree() {
  const root = mkdtempSync(join(tmpdir(), "ds-release-tree-"));
  const dist = join(root, "dist");
  mkdirSync(join(dist, "chunks"), { recursive: true });
  writeFileSync(join(dist, "elements.js"), "console.log('elements');\n");
  writeFileSync(join(dist, "elements.css"), ".st-root{display:block}\n");
  writeFileSync(join(dist, "chunks", "focus-renderer.js"), "export const x = 1;\n");
  return { root, dist };
}

const spec = (dist, overrides = {}) => ({
  name: "@sentropic/design-system-elements",
  version: "0.25.0",
  root: dist,
  entry: "elements.js",
  ...overrides,
});

test("sha256Integrity and sha384Integrity emit the SRI form", () => {
  const bytes = Buffer.from("abc");
  assert.equal(sha256Integrity(bytes), `sha256-${createHash("sha256").update(bytes).digest("base64")}`);
  assert.equal(sha384Integrity(bytes), `sha384-${createHash("sha384").update(bytes).digest("base64")}`);
  assert.match(sha256Integrity(bytes), /^sha256-[A-Za-z0-9+/]+={0,2}$/);
  assert.match(sha384Integrity(bytes), /^sha384-[A-Za-z0-9+/]+={0,2}$/);
});

test("buildReleaseTree writes /ds/<package>/<version>/ with every file and a manifest", () => {
  const { root, dist } = fixtureTree();
  try {
    const out = join(root, "out");
    const result = buildReleaseTree([spec(dist)], { outDir: out });
    const base = join(out, "ds", "elements", "0.25.0");
    assert.equal(readFileSync(join(base, "elements.js"), "utf8"), "console.log('elements');\n");
    assert.equal(readFileSync(join(base, "elements.css"), "utf8"), ".st-root{display:block}\n");
    assert.equal(readFileSync(join(base, "chunks", "focus-renderer.js"), "utf8"), "export const x = 1;\n");
    const manifest = readManifest(base);
    assert.equal(manifest.name, "@sentropic/design-system-elements");
    assert.equal(manifest.version, "0.25.0");
    assert.equal(manifest.entry, "elements.js");
    // every file listed, manifest.json never lists itself
    assert.deepEqual(Object.keys(manifest.files).sort(), ["chunks/focus-renderer.js", "elements.css", "elements.js"]);
    const entry = manifest.files["elements.js"];
    const bytes = readFileSync(join(base, "elements.js"));
    assert.equal(entry.bytes, bytes.length);
    assert.equal(entry.integrity, sha384Integrity(bytes));
    assert.equal(entry.sha256, sha256Integrity(bytes));
    assert.ok(entry.gzip > 0);
    // result reports the tree root for the loader helper
    assert.equal(result.packages.length, 1);
    assert.equal(result.packages[0].dir, base);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the tree carries no latest, no alias, no range: exact versions only", () => {
  const { root, dist } = fixtureTree();
  try {
    const out = join(root, "out");
    buildReleaseTree([spec(dist)], { outDir: out });
    assert.throws(() => buildReleaseTree([spec(dist, { version: "latest" })], { outDir: join(root, "out2") }), /exact version/);
    assert.throws(() => buildReleaseTree([spec(dist, { version: "^0.25.0" })], { outDir: join(root, "out3") }), /exact version/);
    assert.throws(() => buildReleaseTree([spec(dist, { version: "0.25" })], { outDir: join(root, "out4") }), /exact version/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a published version is write-once: rebuilding over it fails", () => {
  const { root, dist } = fixtureTree();
  try {
    const out = join(root, "out");
    buildReleaseTree([spec(dist)], { outDir: out });
    assert.throws(() => buildReleaseTree([spec(dist)], { outDir: out }), /write-once|already published/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("index.json lists the published versions and is the only mutable file", () => {
  const { root, dist } = fixtureTree();
  try {
    const out = join(root, "out");
    buildReleaseTree([spec(dist)], { outDir: out });
    const index = JSON.parse(readFileSync(join(out, "ds", "index.json"), "utf8"));
    assert.deepEqual(index.packages["@sentropic/design-system-elements"], ["0.25.0"]);
    // a second version appends, it does not replace
    writeFileSync(join(dist, "elements.js"), "console.log('elements v2');\n");
    buildReleaseTree([spec(dist, { version: "0.25.1" })], { outDir: out });
    const index2 = JSON.parse(readFileSync(join(out, "ds", "index.json"), "utf8"));
    assert.deepEqual(index2.packages["@sentropic/design-system-elements"], ["0.25.0", "0.25.1"]);
    // the first version's bytes are untouched
    assert.equal(
      readFileSync(join(out, "ds", "elements", "0.25.0", "elements.js"), "utf8"),
      "console.log('elements');\n",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("checkReleaseTree passes on a fresh tree and fails on any tampered byte", () => {
  const { root, dist } = fixtureTree();
  try {
    const out = join(root, "out");
    buildReleaseTree([spec(dist)], { outDir: out });
    const base = join(out, "ds", "elements", "0.25.0");
    assert.deepEqual(checkReleaseTree(out), []);
    // tamper with one byte of one file
    writeFileSync(join(base, "elements.js"), "console.log('tampered');\n");
    const problems = checkReleaseTree(out);
    assert.ok(problems.length >= 1);
    assert.ok(problems.every((p) => /elements\.js/.test(p)));
    assert.ok(problems.some((p) => /integrity|mismatch/.test(p)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("checkReleaseTree fails when a listed file is missing or a file is unlisted", () => {
  const { root, dist } = fixtureTree();
  try {
    const out = join(root, "out");
    buildReleaseTree([spec(dist)], { outDir: out });
    const base = join(out, "ds", "elements", "0.25.0");
    rmSync(join(base, "elements.css"));
    writeFileSync(join(base, "rogue.js"), "x\n");
    const problems = checkReleaseTree(out);
    assert.ok(problems.some((p) => /elements\.css/.test(p) && /missing|absent/i.test(p)));
    assert.ok(problems.some((p) => /rogue\.js/.test(p) && /unlisted|not in the manifest/i.test(p)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the manifest records the chunk graph: static and lazy edges of every chunk", () => {
  const { root, dist } = fixtureTree();
  try {
    // a two-chunk fixture: entry statically imports shared.js, lazily imports lazy.js
    writeFileSync(join(dist, "shared.js"), "export const s = 1;\n");
    writeFileSync(join(dist, "lazy.js"), "export const l = 1;\n");
    writeFileSync(
      join(dist, "elements.js"),
      'import "./shared.js";\nexport async function load() { return import("./lazy.js"); }\n',
    );
    const out = join(root, "out");
    buildReleaseTree([spec(dist)], { outDir: out });
    const manifest = readManifest(join(out, "ds", "elements", "0.25.0"));
    assert.deepEqual(manifest.chunks["elements.js"].imports, ["shared.js"]);
    assert.deepEqual(manifest.chunks["elements.js"].lazy, ["lazy.js"]);
    assert.deepEqual(manifest.chunks["lazy.js"].imports, []);
    // the eager closure is what a page pays at start; the lazy closure is what
    // the loader helper puts in the import map's integrity section
    assert.deepEqual(manifest.eager, ["elements.js", "shared.js"].sort());
    assert.deepEqual(manifest.lazy, ["lazy.js"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
