// Report checker: the acceptance gate in one command. Validates a
// production report against the owner bounds (hot < 50 ms, cold < 300 ms,
// worker heap < 32 MiB, per-row medians), the required rows and worker
// samples, private-delivery denials, offline edit, mounted interaction,
// refusal and disposal, digest binding to the built kit, and a clean request
// ledger. With --base it additionally enforces the same-job ratios
// (candidate median / base median <= 1.20) and the hot/cold first-row rule.
// Exit 0 on pass, 1 with reasons on fail, so CI and the bad-result
// injection check both hinge on the exit status.

import { readFileSync } from "node:fs";

export const HOT_MS = 50;
export const COLD_MS = 300;
export const HEAP_BYTES = 33_554_432;
export const MAX_RATIO = 1.2;
// Below this per-operation floor, worker message-passing jitter dominates
// any 20% regression signal: the ratio is skipped and the deterministic
// counters (zero compiler invocations, stable repeat digests, changed key
// on edit) carry the comparison instead.
export const SUB_RESOLUTION_FLOOR_MS = 2;

function fail(reasons, message) {
  reasons.push(message);
}

export function checkReport(report, { base, expectedSizes = ["S", "M", "L"], kitDigests, maxRatio = MAX_RATIO, requireControl = true } = {}) {
  const reasons = [];
  if (report?.schema !== "compile-bench-report/1") fail(reasons, `unknown report schema ${report?.schema}`);
  if (!Array.isArray(report?.rows) || report.rows.length === 0) fail(reasons, "report has no worker rows");
  const sizes = new Set((report.rows ?? []).map((row) => row.size));
  for (const size of expectedSizes) {
    if (!sizes.has(size)) fail(reasons, `missing required row ${size}`);
  }
  for (const row of report.rows ?? []) {
    if (row.profileId !== "preact-htm.v1") fail(reasons, `row ${row.size} unexpected profile ${row.profileId}`);
    if (!(row.coldMedian < COLD_MS)) fail(reasons, `row ${row.size} cold median ${row.coldMedian} >= ${COLD_MS} ms`);
    if (!(row.hotMedian < HOT_MS)) fail(reasons, `row ${row.size} hot median ${row.hotMedian} >= ${HOT_MS} ms`);
    if (!(row.heapMax < HEAP_BYTES)) fail(reasons, `row ${row.size} heap ${row.heapMax} >= ${HEAP_BYTES} B`);
    if (!Array.isArray(row.coldSamples) || row.coldSamples.length < 3) fail(reasons, `row ${row.size} lacks raw cold spread`);
    if (!Array.isArray(row.heapRuns) || row.heapRuns.length < 3) fail(reasons, `row ${row.size} lacks raw heap spread`);
    if (row.hotNetworkRequests !== 0) fail(reasons, `row ${row.size} made ${row.hotNetworkRequests} per-edit network requests`);
    if (row.keyChanged !== true) fail(reasons, `row ${row.size} distinct edit did not change the key`);
    if (row.repeatStable !== true) fail(reasons, `row ${row.size} identical-key repeats diverged`);
    if (!(row.ratioHotCold <= 1)) fail(reasons, `row ${row.size} hot/cold ratio ${row.ratioHotCold} > 1`);
  }
  if (report.workerMeta?.compilerInvocations !== 0) {
    fail(reasons, `compiler invocations ${report.workerMeta?.compilerInvocations} != 0`);
  }
  if (report.distinctOrigins !== true) fail(reasons, "origins A and B are not distinct hostnames");
  const frameFailed = (report.frame?.checks ?? []).filter((item) => !item.ok);
  if (frameFailed.length > 0) {
    fail(reasons, `frame checks failed: ${frameFailed.map((item) => item.name).join(", ")}`);
  }
  if ((report.frame?.checks ?? []).length === 0) fail(reasons, "no frame checks recorded");
  const extraFailed = (report.extra?.checks ?? []).filter((item) => !item.ok);
  if (extraFailed.length > 0) {
    fail(reasons, `refusal/disposal checks failed: ${extraFailed.map((item) => item.name).join(", ")}`);
  }
  if ((report.extra?.checks ?? []).length < 2) fail(reasons, "refusal/disposal checks missing");
  if (requireControl && report.control?.resultsSha256 === undefined) fail(reasons, "control checksum not recorded");
  if (kitDigests !== undefined) {
    for (const key of ["kitDigest", "allowListDigest", "runtimePackDigest", "typeBundleDigest"]) {
      if (report.digests?.[key] !== kitDigests[key]) {
        fail(reasons, `digest drift ${key}: report ${report.digests?.[key]} vs built ${kitDigests[key]}`);
      }
    }
  }
  if (base !== undefined) {
    for (const row of report.rows ?? []) {
      const other = (base.rows ?? []).find((candidate) => candidate.size === row.size);
      if (other === undefined) {
        fail(reasons, `base report lacks row ${row.size}`);
        continue;
      }
      for (const key of ["hotMedian", "coldMedian"]) {
        if (other[key] < SUB_RESOLUTION_FLOOR_MS) continue;
        const ratio = row[key] / Math.max(other[key], 1e-9);
        if (!(ratio <= maxRatio)) fail(reasons, `row ${row.size} ${key} ratio ${ratio.toFixed(3)} > ${maxRatio}`);
      }
    }
    const baseInvocations = base.workerMeta?.compilerInvocations;
    if (baseInvocations !== 0) fail(reasons, `base compiler invocations ${baseInvocations} != 0`);
  }
  return { ok: reasons.length === 0, reasons };
}

import { takeValue } from "./args.mjs";

const isMain = process.argv[1]?.endsWith("check.mjs") ?? false;
if (isMain) {
  const reportPath = takeValue(process.argv, "report");
  if (reportPath === undefined) {
    console.error("usage: check.mjs --report <report.json> [--base <base.json>] [--kit-digests <kit-digests.json>] [--max-ratio <n>]");
    process.exit(2);
  }
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  const basePath = takeValue(process.argv, "base");
  const base = basePath === undefined ? undefined : JSON.parse(readFileSync(basePath, "utf8"));
  const digestsPath = takeValue(process.argv, "kit-digests");
  const kitDigests = digestsPath === undefined ? undefined : JSON.parse(readFileSync(digestsPath, "utf8"));
  const maxRatioRaw = takeValue(process.argv, "max-ratio");
  const maxRatio = maxRatioRaw === undefined ? MAX_RATIO : Number.parseFloat(maxRatioRaw);
  const { ok, reasons } = checkReport(report, { base, kitDigests, maxRatio });
  if (ok) {
    console.log(`report PASS: ${reportPath}`);
  } else {
    for (const reason of reasons) console.log(`FAIL ${reason}`);
    console.log(`report FAIL: ${reportPath}`);
    process.exit(1);
  }
}
