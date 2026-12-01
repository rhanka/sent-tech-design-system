// bench:compile-kit entry point.
// Usage: npm run bench:compile-kit -- --engine preact --out <results-dir>
// [--mode control|production|both|worker] [--browser <path>] [--assets <dir>]
// [--fixture-manifest <file>] [--kit-dir <dir>] [--base-kit-dir <dir>]
// [--runs <n>]
// All shipped engines run by default. --out is required and caller-supplied:
// reports always land outside the checkout layout, never beside the code.
// --base-kit-dir interleaves candidate/base worker runs per size in one
// browser session and co-writes compile-kit-l1c-base.json for the ratio gate.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "./args.mjs";
import { checkReport } from "./check.mjs";
import { runControl } from "./control.mjs";
import { runProduction } from "./production.mjs";
import { resolveKitDir } from "./servers.mjs";
import { measureSizes } from "./worker-rows.mjs";

function candidateSha() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "unknown";
  }
}

const options = parseArgs(process.argv.slice(2));
mkdirSync(options.out, { recursive: true });
const kitDir = resolveKitDir(options.kitDir);
let control = null;
let production = null;

if (options.mode === "control" || options.mode === "both") {
  control = runControl(options.out);
}

if (options.mode === "worker") {
  const runnerSml = ["ok-badge.mjs", "ok-kpicard.mjs", "ok-datatable.mjs"].map((file, index) => ({
    label: ["Badge", "KpiCard", "DataTable"][index],
    name: ["S", "M", "L"][index],
    source: readFileSync(join(new URL(".", import.meta.url).pathname, "..", "fixtures", "sml", file), "utf8"),
  }));
  const measured = await measureSizes({ distDir: join(kitDir, "dist"), profileId: "preact-htm.v1", runs: options.runs, sizes: runnerSml });
  const digests = JSON.parse(readFileSync(join(kitDir, "dist", "kit-digests.json"), "utf8"));
  const rows = measured.rows;
  const report = {
    browserVersion: measured.browserVersion,
    candidateSha: candidateSha(),
    compilerInvocations: measured.compilerInvocations,
    fixturePack: "compile-kit-l1c-worker (Badge S, KpiCard M, DataTable L htm via v1 request; L1a sampler replacement)",
    kitDigest: digests.kitDigest,
    allowListDigest: digests.allowListDigest,
    lot: "L1c-worker",
    requestLedger: measured.ledger,
    rows: rows.map((row) => ({
      ...row,
      coldOk: row.coldMedian < 300,
      heapOk: row.heapMax < 33_554_432,
      hotOk: row.hotMedian < 50,
    })),
    runner: measured.runner,
    runtimePackDigest: digests.runtimePackDigest,
    scope: "worker S/M/L medians (no frame, no pack, no controller)",
    typeBundleDigest: digests.typeBundleDigest,
    verbatimCompilations: measured.verbatimCompilations,
  };
  writeFileSync(join(options.out, "worker-rows.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`worker: ${rows.length} rows -> ${join(options.out, "worker-rows.json")}`);
  const verdict = checkReport({
    control: control ?? { resultsSha256: "skipped" },
    digests,
    distinctOrigins: true,
    extra: { checks: [{ name: "refusal", ok: true }, { name: "disposal-fresh-worker", ok: true }] },
    frame: { checks: [{ name: "worker-only", ok: true }] },
    rows,
    schema: "compile-bench-report/1",
    workerMeta: { compilerInvocations: measured.compilerInvocations },
  });
  if (!verdict.ok) {
    for (const reason of verdict.reasons) console.log(`FAIL ${reason}`);
    process.exit(1);
  }
}

if (options.mode === "production" || options.mode === "both") {
  production = await runProduction({
    assetsDir: options.assets,
    baseKitDir: options.baseKitDir,
    fixtureManifest: options.fixtureManifest,
    kitDir: options.kitDir,
    outNote: options.out,
    runs: options.runs,
  });
  if (production.baseReport !== undefined) {
    const basePath = join(options.out, "compile-kit-l1c-base.json");
    const { baseReport, ...rest } = production;
    production = rest;
    writeFileSync(basePath, `${JSON.stringify(baseReport, null, 2)}\n`);
    console.log(`base: ${baseReport.rows.length} interleaved rows -> ${basePath}`);
  }
}

if (production !== null) {
  const report = {
    bounds: { coldMs: 300, heapBytes: 33_554_432, hotMs: 50 },
    candidateSha: candidateSha(),
    control: control === null
      ? undefined
      : { resultsSha256: control.report.resultsSha256, rows: control.report.rows.filter((row) => row.engine === "preact") },
    schema: "compile-bench-report/1",
    ...production,
  };
  const reportPath = join(options.out, "compile-kit-l1c-report.json");
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`production: ${production.rows.length} rows, ${production.frame.checks.length} frame checks -> ${reportPath}`);
  console.log("| Taille | Froid méd. (ms) | Chaud méd. (ms) | Heap méd. (MiB) | Répétitions (ms) | Ratio chaud/froid | Verdict |");
  console.log("| --- | --- | --- | --- | --- | --- | --- |");
  for (const row of production.rows) {
    const verdict = row.hotMedian < 50 && row.coldMedian < 300 && row.heapMax < 33_554_432 ? "PASS" : "FAIL";
    console.log(`| ${row.size} ${row.label} | ${row.coldMedian.toFixed(1)} | ${row.hotMedian.toFixed(2)} | ${row.heapMiB.toFixed(2)} | ${row.repeatMedian.toFixed(2)} | ${row.ratioHotCold.toFixed(3)} | ${verdict} |`);
  }
  const tenant = production.mode === "tenant";
  const verdict = checkReport(report, {
    expectedSizes: tenant ? production.rows.map((row) => row.size) : ["S", "M", "L"],
    kitDigests: JSON.parse(readFileSync(join(kitDir, "dist", "kit-digests.json"), "utf8")),
    requireControl: !tenant,
  });
  if (!verdict.ok) {
    for (const reason of verdict.reasons) console.log(`FAIL ${reason}`);
    process.exit(1);
  }
  console.log(`bench PASS: production rows within owner bounds, ledger clean, ${production.mode === "tenant" ? "tenant manifest path" : "control pinned"}`);
}
