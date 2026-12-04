import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "../src/args.mjs";
import { RESULTS_SHA256, loadControl, runControl, summarizeControl } from "../src/control.mjs";

test("args require --out and accept the documented engine", () => {
  const options = parseArgs(["--engine=preact", "--out=/tmp/x"]);
  assert.deepEqual(options.engines, ["preact"]);
  assert.equal(options.out, "/tmp/x");
  assert.equal(options.mode, "both");
});

test("args default to all shipped engines and reject unshipped ones", () => {
  assert.deepEqual(parseArgs(["--out=/tmp/x"]).engines, ["preact"]);
  assert.throws(() => parseArgs(["--out=/tmp/x", "--engine=svelte"]), /not shipped/);
  assert.throws(() => parseArgs([]), /--out/);
  assert.throws(() => parseArgs(["--out=/tmp/x", "--mode=nope"]), /--mode/);
  assert.throws(() => parseArgs(["--out=/tmp/x", "--nope=1"]), /unknown flag/);
});

test("base comparisons default to eight samples per side", () => {
  const args = ["--out=/tmp/x", "--base-kit-dir=/tmp/base"];
  assert.equal(parseArgs(["--out=/tmp/x"]).runs, 3);
  assert.equal(parseArgs(args).runs, 8);
  assert.equal(parseArgs([...args, "--runs=4"]).runs, 4);
});

test("control RESULTS.json checksum matches the pinned value", () => {
  const { results, vendor } = loadControl();
  assert.equal(results.measurements.length, 21);
  assert.equal(vendor.length, 4);
  assert.ok(vendor.every((entry) => entry.ok));
});

test("control summary replays S/M/L rows with owner verdicts", () => {
  const { results } = loadControl();
  const rows = summarizeControl(results);
  const preact = rows.filter((row) => row.engine === "preact");
  assert.equal(preact.length, 3);
  for (const row of preact) {
    assert.ok(row.immediate, `${row.component} not immediate`);
    assert.ok(row.limitedMemory, `${row.component} over heap bound`);
    assert.equal(row.runs.length, 3);
  }
});

test("control run copies raw JSON separately from the versioned report", () => {
  const out = mkdtempSync(join(tmpdir(), "bench-control-"));
  const { controlOut, report } = runControl(out);
  const raw = readFileSync(controlOut, "utf8");
  assert.equal(report.resultsSha256, RESULTS_SHA256);
  assert.ok(raw.includes("svelte-cached"));
  const summary = JSON.parse(readFileSync(join(out, "control-summary.json"), "utf8"));
  assert.equal(summary.kind, "control");
  writeFileSync(join(out, "probe.txt"), "ok");
});
