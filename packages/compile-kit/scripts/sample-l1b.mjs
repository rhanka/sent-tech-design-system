// Dedicated per-lot sampler for L1b (private Preact pack, two origins).
// Phase 1 reuses the L1a worker-only procedure for the S/M/L medians.
// Phase 2 runs the real two-origin frame checks (mount, signal click,
// offline edit, bar ready plus rendered content, four registrations, lazy
// BPMN, typed intents, unmount, latest-edit behavior). Phase 3 replays the
// pack build and requires byte-identical outputs. Owner bounds: hot < 50 ms,
// cold < 300 ms, worker JS heap < 32 MiB, medians per row.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launchBrowser, runFrameChecks } from "./frame-check.mjs";
import { createPreview, loadPack } from "./preview-servers.mjs";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const reportsDir = join(root, "reports");

const HOT_MS = 50;
const COLD_MS = 300;
const HEAP_BYTES = 33_554_432;

console.log("phase 1/3: worker S/M/L medians (L1c runner, worker mode)");
execFileSync("node", ["../../tools/compile-bench/src/run.mjs", "--engine=preact", "--mode=worker", `--out=${reportsDir}`], { cwd: root, stdio: "inherit" });
const workerReport = JSON.parse(readFileSync(join(reportsDir, "worker-rows.json"), "utf8"));

console.log("phase 2/3: two-origin frame checks");
const pack = loadPack();
const token = "sampler-token";
const tenant = "tenant-sampler";
const sessions = new Map();
sessions.set(token, { allowedDigests: [pack.digest], principal: "editeur", tenant });
const preview = await createPreview({ pack, sessions, testHooks: true });
const browser = await launchBrowser();
const context = await browser.newContext();
const page = await context.newPage();
let frame;
try {
  frame = await runFrameChecks({ pack, page, preview, tenant, token });
} finally {
  await context.close();
  await browser.close();
  preview.close();
}
const failed = frame.checks.filter((item) => !item.ok);
for (const item of frame.checks) {
  if (!item.ok) console.log(`FAIL frame/${item.name} :: ${item.detail}`);
}
console.log(`frame: ${frame.checks.length - failed.length}/${frame.checks.length} checks passed`);

console.log("phase 3/3: rebuild stability");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const snapshot = new Map();
for (const file of readdirSync(join(root, "dist", "pack")).sort()) {
  snapshot.set(file, sha(readFileSync(join(root, "dist", "pack", file))));
}
const digestBefore = JSON.parse(readFileSync(join(root, "dist", "kit-digests.json"), "utf8"));
execFileSync("node", ["scripts/build-pack.mjs"], { cwd: root, stdio: "inherit" });
execFileSync("node", ["scripts/compute-digests.mjs"], { cwd: root, stdio: "inherit" });
const digestAfter = JSON.parse(readFileSync(join(root, "dist", "kit-digests.json"), "utf8"));
let stable = digestBefore.runtimePackDigest === digestAfter.runtimePackDigest;
for (const file of readdirSync(join(root, "dist", "pack")).sort()) {
  if (snapshot.get(file) !== sha(readFileSync(join(root, "dist", "pack", file)))) stable = false;
}
console.log(stable ? "rebuild: byte-identical pack closure" : "rebuild: MISMATCH");

const rows = workerReport.rows.map((row) => ({
  ...row,
  coldOk: row.coldMedian < COLD_MS,
  heapOk: row.heapMax < HEAP_BYTES,
  hotOk: row.hotMedian < HOT_MS,
}));
const report = {
  bounds: { coldMs: COLD_MS, heapBytes: HEAP_BYTES, hotMs: HOT_MS },
  browserVersion: workerReport.browserVersion,
  candidateSha: process.env.CANDIDATE_SHA ?? "worktree",
  compilerInvocations: 0,
  fixturePack: "compile-kit-l1b-private-pack (Badge S, KpiCard M, DataTable L htm via v1 request; Button/Badge island, st-bar-chart, lazy st-bpmn-canvas)",
  frame: {
    checks: frame.checks.map(({ detail, name, ok }) => ({ detail, name, ok })),
    timingsMs: frame.timings,
  },
  kitDigest: digestAfter.kitDigest,
  lot: "L1b",
  previewRequests: preview.ledger.length,
  rebuildStable: stable,
  requestLedger: workerReport.requestLedger,
  rows,
  runtimePackDigest: digestAfter.runtimePackDigest,
  allowListDigest: digestAfter.allowListDigest,
  typeBundleDigest: digestAfter.typeBundleDigest,
  runner: workerReport.runner,
  scope: "worker S/M/L medians plus real two-origin frame checks on the private pack; no server compilation, no per-edit service call",
};

mkdirSync(reportsDir, { recursive: true });
writeFileSync(join(reportsDir, "compile-kit-l1b-sample.json"), `${JSON.stringify(report, null, 2)}\n`);

console.log("| Taille | Froid méd. (ms) | Chaud méd. (ms) | Heap méd. (MiB) | Répétitions (ms) | Ratio chaud/froid | Verdict |");
console.log("| --- | --- | --- | --- | --- | --- | --- |");
for (const row of rows) {
  const verdict = row.hotOk && row.coldOk && row.heapOk ? "PASS" : "FAIL";
  console.log(`| ${row.size} ${row.label} | ${row.coldMedian.toFixed(1)} | ${row.hotMedian.toFixed(2)} | ${row.heapMiB.toFixed(2)} | ${row.repeatMedian.toFixed(2)} | ${row.ratioHotCold.toFixed(3)} | ${verdict} |`);
}
console.log(`| Cadre 2 origines | ${failed.length === 0 ? "PASS" : "FAIL"} (${frame.checks.length - failed.length}/${frame.checks.length}) | rebuild ${stable ? "stable" : "MISMATCH"} |`);
const allOk = rows.every((r) => r.hotOk && r.coldOk && r.heapOk) && failed.length === 0 && stable;
console.log(allOk ? "sampler PASS: L1b rows within owner bounds" : "sampler FAIL: bound missed");
if (!allOk) process.exit(1);
