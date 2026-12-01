// Historical control mode. The 30 November control file is immutable: its
// SHA-256 is pinned below and verified on every run before anything else.
// The pinned vendor bundles in control/vendor are hash-checked against
// control/VENDOR.json. Raw control JSON is copied to the caller-supplied
// output directory, kept separate from the versioned production report.
// Control mode replays the recorded S/M/L medians; it never compiles.

import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const RESULTS_SHA256 = "1fcbb0ee7d0d981a6278d4fa724060edbe1c9642c219b8a3025535b7a5dc48ae";

const here = dirname(fileURLToPath(import.meta.url));
const controlDir = join(here, "..", "control");

export const HOT_MS = 50;
export const COLD_MS = 300;
export const HEAP_BYTES = 33_554_432;

function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function loadControl() {
  const resultsPath = join(controlDir, "RESULTS.json");
  const raw = readFileSync(resultsPath);
  const actual = sha256Hex(raw);
  if (actual !== RESULTS_SHA256) {
    throw new Error(`control RESULTS.json mismatch: expected ${RESULTS_SHA256}, got ${actual}`);
  }
  const manifest = JSON.parse(readFileSync(join(controlDir, "VENDOR.json"), "utf8"));
  const vendor = [];
  for (const entry of manifest.bundles) {
    const bytes = readFileSync(join(controlDir, entry.file));
    const digest = sha256Hex(bytes);
    if (digest !== entry.sha256) {
      throw new Error(`control bundle ${entry.file} mismatch: expected ${entry.sha256}, got ${digest}`);
    }
    if (bytes.length !== entry.bytes) {
      throw new Error(`control bundle ${entry.file} size changed: expected ${entry.bytes}, got ${bytes.length}`);
    }
    vendor.push({ ...entry, ok: true });
  }
  return { manifest, raw, results: JSON.parse(raw.toString("utf8")), vendor };
}

export function summarizeControl(results) {
  return results.measurements.map((row) => {
    const heap = row.workerHeapCDPMedian;
    const summary = {
      component: row.component,
      coldMs: row.coldMsMedian,
      domMs: row.domMedianMsMedian,
      engine: row.engine,
      heapBytes: heap,
      heapMiB: heap === null || heap === undefined ? null : heap / 1_048_576,
      hotMs: row.hotMedianMsMedian,
      immediate: row.coldMsMedian < COLD_MS && row.hotMedianMsMedian < HOT_MS,
      limitedMemory: heap !== null && heap !== undefined && heap < HEAP_BYTES,
      runs: row.runDetails.map((detail) => ({
        coldMs: detail.coldMs,
        hotMs: detail.hotMedianMs,
        run: detail.run,
        workerHeapCDP: detail.workerHeapCDP,
      })),
    };
    return summary;
  });
}

export function runControl(outDir) {
  const { raw, results, vendor } = loadControl();
  const rows = summarizeControl(results);
  mkdirSync(outDir, { recursive: true });
  const rawPath = join(outDir, "control-RESULTS.json");
  if (readFileSync(join(controlDir, "RESULTS.json")).toString("utf8") !== raw.toString("utf8")) {
    throw new Error("control RESULTS.json changed during the run");
  }
  copyFileSync(join(controlDir, "RESULTS.json"), rawPath);
  const report = {
    kind: "control",
    resultsSha256: RESULTS_SHA256,
    meta: results.meta,
    rows,
    vendor: vendor.map(({ bytes, file, ok, sha256, source }) => ({ bytes, file, ok, sha256, source })),
  };
  writeFileSync(join(outDir, "control-summary.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`control: RESULTS.json sha ok (${RESULTS_SHA256.slice(0, 12)}…), ${vendor.length} vendor bundles ok, ${rows.length} historical rows replayed -> ${rawPath}`);
  return { controlOut: rawPath, report };
}

export { median };
