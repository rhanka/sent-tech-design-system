// Tests for the 3D framing budget lines (tools/release-tree/budgets.mjs,
// design.md §22.3.7 and §5.4, lot R0a deliverable 5). The 3D engine
// packages do not exist yet: these tests pin the LINES as data (so the
// first engine lot inherits the gate) and prove the checker fails when a
// present package exceeds its line and passes when it is within it.
//
// 0 Python. Node only. Run with: node --test tools/release-tree/budgets.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import {
  PACKAGE_BUDGETS,
  VIEWER_BUDGETS,
  checkBudgets,
  formatBudgetReport,
} from "./budgets.mjs";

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

/** Build a fake release tree package with a manifest carrying gzip sizes. */
function fakePackage(root, pkg, version, files, chunks = {}) {
  const dir = join(root, pkg, version);
  mkdirSync(dir, { recursive: true });
  const manifest = { files: {}, chunks };
  for (const [name, rawSize] of Object.entries(files)) {
    const bytes = Buffer.alloc(rawSize, 0x61);
    const filePath = join(dir, name);
    mkdirSync(join(filePath, ".."), { recursive: true });
    writeFileSync(filePath, bytes);
    manifest.files[name] = { bytes: rawSize, gzip: gzipSync(bytes, { level: 9 }).length };
  }
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  mkdirSync(join(root, pkg), { recursive: true });
  writeFileSync(
    join(root, pkg, "index.json"),
    JSON.stringify({ versions: { [version]: {} } }),
  );
  return dir;
}

test("a present package within its line passes", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-pass-"));
  try {
    // scene3d: 20 KiB of highly compressible bytes — gzip well under 30 KiB.
    fakePackage(root, "scene3d", "0.1.0", { "scene3d.js": 20 * KiB });
    const report = checkBudgets(root);
    const line = report.results.find((r) => r.line.pkg === "scene3d");
    assert.equal(line.status, "pass");
    assert.equal(report.ok, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a present package over its line fails", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-fail-"));
  try {
    // scene3d: 64 KiB of incompressible bytes (xorshift PRNG) — gzip stays
    // near 64 KiB, over the 30 KiB line.
    const random = Buffer.alloc(64 * KiB);
    let state = 0x9e3779b9;
    for (let i = 0; i < random.length; i++) {
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      random[i] = state & 0xff;
    }
    const dir = join(root, "scene3d", "0.1.0");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "scene3d.js"), random);
    writeFileSync(
      join(dir, "manifest.json"),
      JSON.stringify({
        files: { "scene3d.js": { bytes: random.length, gzip: gzipSync(random, { level: 9 }).length } },
        chunks: {},
      }),
    );
    writeFileSync(join(root, "scene3d", "index.json"), JSON.stringify({ versions: { "0.1.0": {} } }));

    const report = checkBudgets(root);
    const line = report.results.find((r) => r.line.pkg === "scene3d");
    assert.equal(line.status, "fail");
    assert.equal(report.ok, false);
    assert.ok(line.measured > 30 * KiB);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the initial metric sums only the eager closure", () => {
  const root = mkdtempSync(join(tmpdir(), "budgets-initial-"));
  try {
    // Incompressible bytes (xorshift PRNG) so gzip sizes track raw sizes.
    const incompressible = (size) => {
      const buf = Buffer.alloc(size);
      let state = 0x9e3779b9;
      for (let i = 0; i < buf.length; i++) {
        state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
        buf[i] = state & 0xff;
      }
      return buf;
    };
    const dir = join(root, "scene3d-three", "0.1.0");
    mkdirSync(join(dir, "chunks"), { recursive: true });
    const entry = incompressible(100 * KiB);
    const lazy = incompressible(500 * KiB);
    writeFileSync(join(dir, "entry.js"), entry);
    writeFileSync(join(dir, "chunks", "lazy.js"), lazy);
    writeFileSync(
      join(dir, "manifest.json"),
      JSON.stringify({
        files: {
          "entry.js": { bytes: entry.length, gzip: gzipSync(entry, { level: 9 }).length },
          "chunks/lazy.js": { bytes: lazy.length, gzip: gzipSync(lazy, { level: 9 }).length },
        },
        chunks: { eager: ["entry.js"], lazy: ["chunks/lazy.js"] },
      }),
    );
    writeFileSync(
      join(root, "scene3d-three", "index.json"),
      JSON.stringify({ versions: { "0.1.0": {} } }),
    );

    const report = checkBudgets(root);
    // initial: ~100 KiB gzip — under the 200 KiB line.
    const initial = report.results.find(
      (r) => r.line.pkg === "scene3d-three" && r.line.metric === "initial",
    );
    assert.equal(initial.status, "pass");
    // firstFrame: ~600 KiB gzip — over the 220 KiB line.
    const firstFrame = report.results.find(
      (r) => r.line.pkg === "scene3d-three" && r.line.metric === "firstFrame",
    );
    assert.equal(firstFrame.status, "fail");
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
