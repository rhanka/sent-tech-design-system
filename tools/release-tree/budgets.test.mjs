// Tests for the 3D framing budget lines (tools/release-tree/budgets.mjs,
// design.md §22.3.7 and §5.4, lot R0a deliverable 5). The 3D engine
// packages do not exist yet: these tests pin the LINES as data (so the
// first engine lot inherits the gate) and prove the checker fails when a
// present package exceeds its line and passes when it is within it.
//
// Review r1 (Helium) finding 2: the checker previously disagreed with
// release-tree.mjs on BOTH the directory layout (<root>/<pkg>/index.json
// shaped { versions: … }) and the manifest schema (manifest.chunks.eager /
// .lazy), so checkBudgets() reported "not-present" / "not-measurable" on
// every tree buildReleaseTree() actually writes — a silent false-OK. Every
// tree in these tests is now produced by the REAL buildReleaseTree(), so
// the checker and the builder cannot drift apart again.
//
// 0 Python. Node only. Run with: node --test tools/release-tree/budgets.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  PACKAGE_BUDGETS,
  VIEWER_BUDGETS,
  checkBudgets,
  formatBudgetReport,
} from "./budgets.mjs";
import { buildReleaseTree } from "./release-tree.mjs";

const KiB = 1024;

test("the §22.3.7 package budget lines are recorded", () => {
  const byPkg = (pkg, metric) =>
    PACKAGE_BUDGETS.find((l) => l.pkg === pkg && l.metric === metric);

  assert.equal(byPkg("scene3d", "reachable")?.maxGzip, 30 * KiB);
  assert.equal(byPkg("scene3d-three", "initial")?.maxGzip, 200 * KiB);
  assert.equal(byPkg("scene3d-three", "firstFrame")?.maxGzip, 220 * KiB);
  assert.equal(byPkg("scene3d-babylon", "initial")?.maxGzip, 350 * KiB);
  assert.equal(byPkg("scene3d-babylon", "firstFrame")?.maxGzip, 600 * KiB);
  assert.equal(byPkg("scene3d-ds", "initial")?.maxGzip, 60 * KiB);
  assert.equal(byPkg("scene3d-babylon", "chunk:xr")?.maxGzip, 150 * KiB);
  assert.equal(byPkg("scene3d-three", "chunk:xr")?.maxGzip, 60 * KiB);
  assert.equal(byPkg("sim", "reachable")?.maxGzip, 25 * KiB);
});

test("the §5.4 viewer budget lines are recorded", () => {
  const byMetric = (metric) => VIEWER_BUDGETS.find((l) => l.metric === metric);

  assert.equal(byMetric("initial")?.maxGzip, 350 * KiB);
  assert.equal(byMetric("firstFrame")?.maxGzip, 600 * KiB);
  assert.equal(byMetric("reachable")?.maxGzip, 1000 * KiB);
  assert.equal(byMetric("xr")?.maxGzip, 150 * KiB);
  assert.equal(byMetric("idlePage")?.maxGzip, 0);
});

test("a tree with no 3D packages reports every line not-present and passes", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-empty-"));
  try {
    const report = checkBudgets(root);
    assert.equal(report.ok, true);
    assert.ok(report.results.length > 0);
    assert.ok(report.results.every((r) => r.status === "not-present"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** Incompressible bytes (xorshift PRNG) so gzip sizes track raw sizes. */
function incompressible(size) {
  const buf = Buffer.alloc(size);
  let state = 0x9e3779b9;
  for (let i = 0; i < buf.length; i++) {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    buf[i] = state & 0xff;
  }
  return buf;
}

/**
 * Build a REAL release tree with buildReleaseTree() for one fake package
 * whose dist carries the given files. `entryCode` is the entry chunk's
 * source; the other files are written as incompressible bytes of the given
 * size (a .js file gets a valid no-op module wrapper around the bytes so
 * the chunk graph lexer can read it).
 */
function realTree(root, { name, short, version = "0.1.0", entry = "index.js", entryCode, entrySize = 0, files = {} }) {
  const dist = join(root, "dist-" + short);
  mkdirSync(dist, { recursive: true });
  const entryBody =
    entrySize > 0
      ? Buffer.concat([Buffer.from("/*"), incompressible(entrySize), Buffer.from("*/\n"), Buffer.from(entryCode)])
      : Buffer.from(entryCode);
  writeFileSync(join(dist, entry), entryBody);
  for (const [rel, size] of Object.entries(files)) {
    const target = join(dist, rel);
    mkdirSync(join(target, ".."), { recursive: true });
    if (rel.endsWith(".js")) {
      // a valid module whose body is incompressible: the lexer reads the
      // imports, the gzip figure stays near the raw size
      writeFileSync(target, Buffer.concat([Buffer.from("/*"), incompressible(size), Buffer.from("*/\nexport const x = 1;\n")]));
    } else {
      writeFileSync(target, incompressible(size));
    }
  }
  const out = join(root, "out");
  buildReleaseTree([{ name, version, root: dist, entry }], { outDir: out });
  return out;
}

test("integration: a real buildReleaseTree() package within its line passes", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-pass-"));
  try {
    // scene3d: ~20 KiB of incompressible bytes — gzip well under 30 KiB.
    const out = realTree(root, {
      name: "@sentropic/scene3d",
      short: "scene3d",
      entryCode: "export const core = 1;\n",
      files: { "core.js": 20 * KiB },
    });
    const report = checkBudgets(out);
    const line = report.results.find((r) => r.line.pkg === "scene3d");
    assert.equal(line.status, "pass", `expected pass, got ${JSON.stringify(line)}`);
    assert.equal(report.ok, true);
    assert.ok(line.measured > 0, "the line is actually measured, not not-measurable");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("integration: a real buildReleaseTree() package over its line fails", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-fail-"));
  try {
    // scene3d: 64 KiB of incompressible bytes — gzip stays near 64 KiB,
    // over the 30 KiB line. The review reproduced this exact case returning
    // status "not-present", ok: true.
    const out = realTree(root, {
      name: "@sentropic/scene3d",
      short: "scene3d",
      entryCode: "export const core = 1;\n",
      files: { "core.js": 64 * KiB },
    });
    const report = checkBudgets(out);
    const line = report.results.find((r) => r.line.pkg === "scene3d");
    assert.equal(line.status, "fail", `expected fail, got ${JSON.stringify(line)}`);
    assert.equal(report.ok, false);
    assert.ok(line.measured > 30 * KiB);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("integration: the initial metric sums the eager closure of a real tree", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-initial-"));
  try {
    // entry (~100 KiB) statically imports chunks/shared.js (20 KiB) and
    // lazily imports chunks/lazy.js (500 KiB): initial ≈ 120 KiB (under the
    // 200 KiB scene3d-three line), firstFrame ≈ 620 KiB (over the 220 KiB
    // line). The lazy chunk's own static helper rides in firstFrame too.
    const out = realTree(root, {
      name: "@sentropic/scene3d-three",
      short: "scene3d-three",
      entryCode: 'import{v as s}from"./chunks/shared.js";\nexport async function load(){ return import("./chunks/lazy.js"); }\nexport const core = s;\n',
      entrySize: 100 * KiB,
      files: {
        "chunks/shared.js": 20 * KiB,
        "chunks/lazy.js": 500 * KiB,
      },
    });
    const report = checkBudgets(out);
    const initial = report.results.find(
      (r) => r.line.pkg === "scene3d-three" && r.line.metric === "initial",
    );
    assert.equal(initial.status, "pass", `expected pass, got ${JSON.stringify(initial)}`);
    assert.ok(initial.measured > 100 * KiB, "initial includes the entry and its static import");
    const firstFrame = report.results.find(
      (r) => r.line.pkg === "scene3d-three" && r.line.metric === "firstFrame",
    );
    assert.equal(firstFrame.status, "fail", `expected fail, got ${JSON.stringify(firstFrame)}`);
    assert.ok(firstFrame.measured > 220 * KiB);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("integration: the newest published version of a real tree is the one measured", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-version-"));
  try {
    const dist = join(root, "dist-sim");
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(dist, "index.js"), "export const s = 1;\n");
    writeFileSync(join(dist, "payload.js"), incompressible(10 * KiB));
    const out = join(root, "out");
    buildReleaseTree([{ name: "@sentropic/sim", version: "0.1.0", root: dist, entry: "index.js" }], { outDir: out });
    // a second, over-budget version appends to the same tree
    const dist2 = join(root, "dist-sim2");
    mkdirSync(dist2, { recursive: true });
    writeFileSync(join(dist2, "index.js"), "export const s = 1;\n");
    writeFileSync(join(dist2, "payload.js"), incompressible(40 * KiB));
    buildReleaseTree([{ name: "@sentropic/sim", version: "0.2.0", root: dist2, entry: "index.js" }], { outDir: out });

    const report = checkBudgets(out);
    const line = report.results.find((r) => r.line.pkg === "sim");
    // the newest version (0.2.0, ~40 KiB) is over the 25 KiB line
    assert.equal(line.status, "fail", `expected the newest version to be measured, got ${JSON.stringify(line)}`);
    assert.ok(line.measured > 25 * KiB);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the report formats every line", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-format-"));
  try {
    const report = checkBudgets(root);
    const text = formatBudgetReport(report);
    assert.ok(text.includes("scene3d"));
    assert.ok(text.includes("not-present"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// --- Review r2 (Helium) non-blocking: compareVersions sorted a prerelease
// AFTER its final release, so findPackageDir() could select a prerelease as
// "newest"; and findPackageDir() ignored a custom manifest.treeName. ---

test("integration: a prerelease never wins over its final release as newest (review r2)", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-prerelease-"));
  try {
    const mkDist = (dir, payloadSize) => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "index.js"), "export const s = 1;\n");
      writeFileSync(join(dir, "payload.js"), incompressible(payloadSize));
    };
    const out = join(root, "out");
    // the final release is within the 25 KiB sim line; the prerelease of
    // the SAME core version is over it — the final release must win
    mkDist(join(root, "d-final"), 10 * KiB);
    mkDist(join(root, "d-pre"), 40 * KiB);
    buildReleaseTree([{ name: "@sentropic/sim", version: "0.3.0", root: join(root, "d-final"), entry: "index.js" }], { outDir: out });
    buildReleaseTree([{ name: "@sentropic/sim", version: "0.3.0-rc.1", root: join(root, "d-pre"), entry: "index.js" }], { outDir: out });
    const report = checkBudgets(out);
    const line = report.results.find((r) => r.line.pkg === "sim");
    assert.equal(
      line.status,
      "pass",
      `the final release 0.3.0 (10 KiB) must be measured, not the prerelease 0.3.0-rc.1 (40 KiB): ${JSON.stringify(line)}`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("integration: findPackageDir resolves a custom manifest treeName (review r2)", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-treename-"));
  try {
    const dist = join(root, "dist-sim");
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(dist, "index.js"), "export const s = 1;\n");
    writeFileSync(join(dist, "payload.js"), incompressible(40 * KiB));
    const out = join(root, "out");
    // published under a custom treeName, not shortTreeName("@sentropic/sim")
    buildReleaseTree(
      [{ name: "@sentropic/sim", version: "0.1.0", root: dist, entry: "index.js", treeName: "sim-custom" }],
      { outDir: out },
    );
    const report = checkBudgets(out);
    const line = report.results.find((r) => r.line.pkg === "sim");
    assert.equal(
      line.status,
      "fail",
      `the custom-treeName package must be found and measured (40 KiB > 25 KiB line), got ${JSON.stringify(line)}`,
    );
    assert.ok(line.measured > 25 * KiB);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
