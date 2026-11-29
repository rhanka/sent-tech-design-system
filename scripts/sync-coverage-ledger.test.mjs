import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkLedger } from "./sync-coverage-ledger.mjs";

const repoRoot = new URL("../", import.meta.url).pathname;
const docsDir = new URL("../docs/engines-coverage/", import.meta.url).pathname;
const syncScript = new URL("./sync-coverage-ledger.mjs", import.meta.url).pathname;
const editText = (file, fn) => writeFileSync(file, fn(readFileSync(file, "utf8")));
const editJson = (file, fn) => editText(file, (s) => `${JSON.stringify(fn(JSON.parse(s)), null, 2)}\n`);
function expectFail(mutate, pattern) {
  const root = mkdtempSync(join(tmpdir(), "engines-cov-"));
  try {
    cpSync(docsDir, join(root, "docs/engines-coverage"), { recursive: true });
    mutate(join(root, "docs/engines-coverage"), root);
    assert.throws(() => checkLedger(root), pattern);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test("clean checkout ledger passes check and keeps guides/options outside 473", () => {
  const ledger = checkLedger(repoRoot);
  assert.equal(ledger.schemaVersion, "coverage-ledger/1");
  assert.equal(ledger.entries.length, 473);
  assert.equal(ledger.summary.totalRows, 473);
  assert.deepEqual(ledger.summary.byWave, { "1": 103, "2": 61, "3": 108, "4": 201 });
  assert.equal(ledger.summary.wave1Full, 100);
  assert.equal(ledger.summary.wave1ReadingSlice, 3);
  assert.equal(ledger.qualifications.guides.length, 106);
  assert.deepEqual(ledger.qualifications.guideWaves, { B: 13, D: 93 });
  assert.equal(ledger.qualifications.contextualGuides.length, 6);
  assert.equal(ledger.qualifications.elkGroups.length, 60);
  assert.equal(ledger.qualifications.elkOptions.length, 286);
  const l191 = ledger.entries.find((e) => e.id === "L191");
  assert.equal(l191.sourceKind, "ds-specification");
  assert.equal(l191.publicationAnchor, "#spec-l191");
  assert.equal(l191.baselineStatus, "source-gap");
  const cli = spawnSync(process.execPath, [syncScript, "--check"], { cwd: repoRoot, encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
});

test("seeded failure: missing row in wave-map or COVERAGE.md", () => {
  expectFail((d) => editJson(join(d, "wave-map.json"), (m) => ({ ...m, assignments: m.assignments.filter((a) => a.id !== "L237") })), /missing assignment.*L237/i);
  expectFail((d) => editText(join(d, "COVERAGE.md"), (s) => s.replace(/^\| \[Container\]\(.*\n/m, "")), /expected 77, got 76/);
});

test("seeded failure: duplicate row id or duplicate demoSlug", () => {
  expectFail((d) => editJson(join(d, "wave-map.json"), (m) => ({ ...m, assignments: [...m.assignments, m.assignments[0]] })), /duplicate.*L141/i);
  expectFail((d) => editJson(join(d, "wave-map.json"), (m) => ({ ...m, assignments: m.assignments.map((x) => (x.id === "L237" ? { ...x, demoSlug: m.assignments.find((y) => y.id === "L181").demoSlug } : x)) })), /duplicate demoSlug/i);
});

test("seeded failure: drifted source or L191 spec", () => {
  expectFail((d) => editText(join(d, "COVERAGE.md"), (s) => s.replace("https://www.jointjs.com/demos/container-collapse-expand", "https://www.jointjs.com/demos/other")), /drifted source.*L237/i);
  expectFail((d) => editJson(join(d, "wave-map.json"), (m) => ({ ...m, specifications: { L191: { ...m.specifications.L191, anchor: "#wrong" } } })), /L191.*anchor/i);
});

test("seeded failure: drifted assignment, reading-slice promotion, or stale ledger", () => {
  expectFail((d) => editJson(join(d, "wave-map.json"), (m) => ({ ...m, assignments: m.assignments.map((x) => (x.id === "L237" ? { ...x, lotId: null } : x)) })), /lotId.*L237/i);
  expectFail((d) => editJson(join(d, "wave-map.json"), (m) => ({ ...m, assignments: m.assignments.map((x) => (x.id === "L285" ? { ...x, wave1Disposition: "full", targetStatus: "covered" } : x)) })), /reading-slice|L285/i);
  expectFail((d) => editJson(join(d, "coverage-ledger.json"), (l) => ({ ...l, summary: { ...l.summary, totalRows: 472 } })), /out of date|differs/i);
});

test("seeded failure: missing guide or ELK option record", () => {
  expectFail((d) => editText(join(d, "COVERAGE.md"), (s) => s.replace(/^\| GoJS \| Model and commands \| \[Using Models\].*\n/m, "")), /Public topic.*expected 112, got 111/);
  expectFail((d) => editText(join(d, "COVERAGE.md"), (s) => s.replace(" · [Inside Self Loop](https://eclipse.dev/elk/reference/options/org-eclipse-elk-insideSelfLoops-yo.html)", "")), /ELK option count mismatch/);
  expectFail((d) => editJson(join(d, "coverage-ledger.json"), (l) => ({ ...l, qualifications: { ...l.qualifications, elkOptions: l.qualifications.elkOptions.slice(1) } })), /out of date|differs/i);
});
