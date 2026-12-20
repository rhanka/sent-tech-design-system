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
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { renderLoaderTags } from "./loader.mjs";
import {
  buildReleaseTree,
  checkReleaseTree,
  chunkEdges,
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

// --- Review r1 (Helium) finding 1: the chunk graph must survive the real
// minified Vite/Rolldown output — backtick specifiers, zero whitespace,
// export{…}from, and specifiers relative to the IMPORTING chunk. ---

test("chunkEdges parses minified specifier forms: backticks, zero whitespace, export{…}from", () => {
  // exactly the forms packages/elements/dist/browser emits (measured)
  const code = [
    'import{t as e}from"./dist-DRauAwm2.js";',
    "import `./side-effect.js`;",
    'export{a as b}from"./reexported.js";',
    "export*from'./star.js';",
    "const p = import(`./chunks/forge-DgnNp5Cb.js`);",
    'const q = import("./chunks/lazy-D.js");',
    "const bare = import('some-engine');",
    'import{ x } from "bare-pkg";',
  ].join("\n");
  const edges = chunkEdges(code, "chunks/importer.js");
  assert.deepEqual(edges.imports, [
    "chunks/dist-DRauAwm2.js",
    "chunks/reexported.js",
    "chunks/side-effect.js",
    "chunks/star.js",
  ]);
  assert.deepEqual(edges.lazy, ["chunks/chunks/forge-DgnNp5Cb.js", "chunks/chunks/lazy-D.js"]);
  assert.deepEqual(edges.external, ["bare-pkg", "some-engine"]);
});

test("chunkEdges resolves specifiers against the importer and rejects escapes", () => {
  // a chunk inside chunks/ importing a sibling: ./x.js means chunks/x.js
  const edges = chunkEdges('import{t as e}from"./sibling.js";', "chunks/a.js");
  assert.deepEqual(edges.imports, ["chunks/sibling.js"]);
  // an entry at the root importing into chunks/
  const entry = chunkEdges('import "./chunks/deep.js";', "elements.js");
  assert.deepEqual(entry.imports, ["chunks/deep.js"]);
  // ../ from a root file escapes the tree: fail closed, not silently dropped
  assert.throws(() => chunkEdges('import "../outside.js";', "elements.js"), /escapes/);
  assert.throws(() => chunkEdges('import "../../outside.js";', "chunks/a.js"), /escapes/);
  // a specifier with no relative prefix at all is external, not an edge
  const bare = chunkEdges('import "node:fs";', "elements.js");
  assert.deepEqual(bare.imports, []);
  assert.deepEqual(bare.external, ["node:fs"]);
});

test("buildReleaseTree follows imports edges out of lazy chunks into the lazy closure", () => {
  const { root, dist } = fixtureTree();
  try {
    // entry --lazy--> chunks/engine.js --import--> chunks/shared-dep.js
    // the static helper a lazy chunk imports belongs to the lazy closure
    // (import-map integrity), never to eager and never dropped (§13.3 rule 3a)
    mkdirSync(join(dist, "chunks"), { recursive: true });
    writeFileSync(join(dist, "chunks", "shared-dep.js"), "export const d = 1;\n");
    writeFileSync(
      join(dist, "chunks", "engine.js"),
      'import{t as e}from"./shared-dep.js";\nexport const run = () => e;\n',
    );
    writeFileSync(
      join(dist, "elements.js"),
      'export async function load() { return import("./chunks/engine.js"); }\n',
    );
    const out = join(root, "out");
    buildReleaseTree([spec(dist)], { outDir: out });
    const manifest = readManifest(join(out, "ds", "elements", "0.25.0"));
    assert.deepEqual(manifest.eager, ["elements.js"]);
    assert.deepEqual(manifest.lazy, ["chunks/engine.js", "chunks/shared-dep.js"].sort());
    assert.deepEqual(manifest.chunks["chunks/engine.js"].imports, ["chunks/shared-dep.js"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("integration: the REAL built elements dist yields a non-empty chunk graph (NOT RUN when unbuilt)", () => {
  // The defect the review reproduced live: chunkEdges() returned empty edges
  // for the real minified bundle, so buildReleaseTree() produced eager:
  // ["elements.js"], lazy: [] over the whole 26-file dist — no import map, no
  // SRI for any lazy chunk. This test runs buildReleaseTree() over the real
  // packages/elements/dist/browser and asserts the graph is non-empty.
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const browserDir = join(repoRoot, "packages", "elements", "dist", "browser");
  if (!existsSync(join(browserDir, "elements.js"))) {
    console.log("NOT RUN: packages/elements/dist/browser is absent — run the elements build:browser first");
    return;
  }
  const root = mkdtempSync(join(tmpdir(), "ds-release-tree-real-"));
  try {
    const out = join(root, "out");
    const version = JSON.parse(readFileSync(join(repoRoot, "packages", "elements", "package.json"), "utf8")).version;
    const result = buildReleaseTree(
      [{
        name: "@sentropic/design-system-elements",
        version,
        root: browserDir,
        entry: "elements.js",
      }],
      { outDir: out },
    );
    const manifest = result.packages[0].manifest;
    // the entry's lazy targets exist in the real bundle (forge, entropic,
    // bpmn-canvas, bpmn-mount, focus-renderer — measured on the built dist)
    assert.ok(
      manifest.lazy.length > 0,
      `the real built bundle must yield lazy chunks, got eager=${JSON.stringify(manifest.eager)} lazy=${JSON.stringify(manifest.lazy)}`,
    );
    // every lazy chunk resolves inside the tree: no edge silently dropped
    for (const rel of manifest.lazy) {
      assert.ok(manifest.files[rel] !== undefined, `lazy chunk ${rel} is in manifest.files`);
    }
    // Review r2 blocking finding 1: EVERY .js file under dist/browser must
    // be covered by eager ∪ lazy. The previous test only asserted
    // lazy.length > 0, which is why the dropped chunks/Viewer-*.js
    // (107,262 bytes, imported via `import $e,{…}from"./Viewer-*.js"`)
    // passed both locally and in CI. Walk the real dist and assert full
    // coverage — any future silently-dropped edge fails here.
    const distJsFiles = [];
    const walkDist = (dir, prefix = "") => {
      for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const rel = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walkDist(join(dir, entry.name), rel);
        else if (entry.isFile() && entry.name.endsWith(".js")) distJsFiles.push(rel);
      }
    };
    walkDist(browserDir);
    assert.ok(distJsFiles.length > 0, "the real dist carries .js files");
    const covered = new Set([...manifest.eager, ...manifest.lazy]);
    const uncovered = distJsFiles.filter((rel) => !covered.has(rel));
    assert.deepEqual(
      uncovered,
      [],
      `every .js file under packages/elements/dist/browser must be in eager ∪ lazy; uncovered: ${JSON.stringify(uncovered)} (eager=${JSON.stringify(manifest.eager)} lazy=${JSON.stringify(manifest.lazy)})`,
    );
    // and the loader turns that graph into a non-empty import map with
    // integrity entries (§13.3 rule 3a)
    const { html } = renderLoaderTags(out, {
      base: "/ds",
      packages: [{ name: "@sentropic/design-system-elements", version }],
    });
    const mapMatch = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    assert.ok(mapMatch, "a non-empty import map is emitted for the real bundle");
    const map = JSON.parse(mapMatch[1]);
    assert.ok(Object.keys(map.imports).length > 0, "the import map maps the lazy chunks");
    assert.equal(Object.keys(map.integrity).length, Object.keys(map.imports).length);
    for (const [url, integrity] of Object.entries(map.integrity)) {
      assert.match(integrity, /^sha384-/, `${url} carries a sha384 integrity value`);
    }
    // no static preload of a lazy chunk, ever (§13.3 rule 3a)
    for (const url of Object.keys(map.imports)) {
      assert.doesNotMatch(html, new RegExp(`<link[^>]*${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// --- Review r2 (Helium) blocking finding 1: readImportStatement() dropped
// `import d,{a as b}from"./x.js"` and `import d,* as n from"./y.js"` — the
// clause loop broke after the comma before reading the named/namespace
// clause, so chunks/Viewer-*.js was omitted from the real bundle's graph,
// importmap, and SRI. ---

test("chunkEdges parses default+named and default+namespace import clauses (review r2 blocking 1)", () => {
  // the exact minified forms that were silently dropped
  const edges = chunkEdges(
    ['import $e,{A as et,B}from"./Viewer-D9zjRrp2.js";', 'import d,* as n from"./ns.js";'].join("\n"),
    "chunks/Modeler-D87tL_OJ.js",
  );
  assert.deepEqual(edges.imports, ["chunks/Viewer-D9zjRrp2.js", "chunks/ns.js"].sort());
  assert.deepEqual(edges.lazy, []);
  // with whitespace, single quotes, and a side-effect import alongside
  const spaced = chunkEdges(
    ["import def, { a as b } from './x.js';", "import def2, * as ns from './y.js';", "import './side.js';"].join("\n"),
    "entry.js",
  );
  assert.deepEqual(spaced.imports, ["side.js", "x.js", "y.js"].sort());
});

test("chunkEdges fails closed on a malformed import clause instead of dropping the edge (review r2 blocking 1)", () => {
  // a clause that never reaches `from` must throw, not silently return.
  // Every fail-closed error ends with "the chunk graph cannot be computed".
  const failClosed = /chunk graph cannot be computed/;
  assert.throws(() => chunkEdges('import d,{a as b}"./x.js";', "chunks/a.js"), failClosed);
  assert.throws(() => chunkEdges("import d from;", "chunks/a.js"), failClosed);
  assert.throws(() => chunkEdges("import * as;", "chunks/a.js"), failClosed);
  assert.throws(() => chunkEdges("import d,{a as b}", "chunks/a.js"), failClosed);
  // the specific malformed-clause message names the clause
  assert.throws(() => chunkEdges('import d,{a as b}"./x.js";', "chunks/a.js"), /malformed import clause/);
  // a dynamic import() with a non-literal argument still throws (r1)
  assert.throws(() => chunkEdges("import(x);", "chunks/a.js"), /not a string literal/);
});

test("chunkEdges ignores property access obj.import(x) and division after ++ (review r2 non-blocking)", () => {
  // obj.import(x) is a property access, not an import statement — it must
  // not throw and must not record an edge
  const prop = chunkEdges("const r = obj.import(x);\nconst s = obj?.import(y);", "chunks/a.js");
  assert.deepEqual(prop.imports, []);
  assert.deepEqual(prop.lazy, []);
  // a++/b is division, so the import() after it must still be seen
  const div = chunkEdges('const x = a++/b;\nconst p = import("./lazy.js");', "chunks/a.js");
  assert.deepEqual(div.lazy, ["chunks/lazy.js"]);
  const divMinus = chunkEdges('const x = a--/b;\nconst p = import("./lazy2.js");', "chunks/a.js");
  assert.deepEqual(divMinus.lazy, ["chunks/lazy2.js"]);
});

test("index.json orders a prerelease before its final release (review r2 non-blocking)", () => {
  const { root, dist } = fixtureTree();
  try {
    const out = join(root, "out");
    buildReleaseTree([spec(dist, { version: "1.0.0" })], { outDir: out });
    buildReleaseTree([spec(dist, { version: "1.0.0-alpha" })], { outDir: out });
    buildReleaseTree([spec(dist, { version: "1.0.0-alpha.1" })], { outDir: out });
    buildReleaseTree([spec(dist, { version: "1.0.0-beta" })], { outDir: out });
    const index = JSON.parse(readFileSync(join(out, "ds", "index.json"), "utf8"));
    assert.deepEqual(index.packages["@sentropic/design-system-elements"], [
      "1.0.0-alpha",
      "1.0.0-alpha.1",
      "1.0.0-beta",
      "1.0.0",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// --- Review r1 non-blocking robustness: semver ordering, custom treeName,
// symlink flagging. ---

test("index.json orders versions numerically, not lexicographically", () => {
  const { root, dist } = fixtureTree();
  try {
    const out = join(root, "out");
    buildReleaseTree([spec(dist, { version: "0.2.0" })], { outDir: out });
    buildReleaseTree([spec(dist, { version: "0.10.0" })], { outDir: out });
    buildReleaseTree([spec(dist, { version: "0.9.0" })], { outDir: out });
    const index = JSON.parse(readFileSync(join(out, "ds", "index.json"), "utf8"));
    assert.deepEqual(index.packages["@sentropic/design-system-elements"], ["0.2.0", "0.9.0", "0.10.0"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("checkReleaseTree verifies a custom treeName against the recorded directory", () => {
  const { root, dist } = fixtureTree();
  try {
    const out = join(root, "out");
    buildReleaseTree([spec(dist, { treeName: "custom-elements" })], { outDir: out });
    // the tree is published under the custom name and the checker must not
    // flag it as missing (it previously derived the dir from shortTreeName)
    assert.ok(existsSync(join(out, "ds", "custom-elements", "0.25.0", "manifest.json")));
    assert.deepEqual(checkReleaseTree(out), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("walkFiles flags a symlink in a published version dir instead of ignoring it", () => {
  const { root, dist } = fixtureTree();
  try {
    const out = join(root, "out");
    buildReleaseTree([spec(dist)], { outDir: out });
    const base = join(out, "ds", "elements", "0.25.0");
    symlinkSync(join(base, "elements.js"), join(base, "linked.js"));
    const problems = checkReleaseTree(out);
    assert.ok(
      problems.some((p) => p.includes("linked.js") && /not a regular file|symlink/i.test(p)),
      `a symlink must be flagged, got: ${problems.join("; ")}`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
