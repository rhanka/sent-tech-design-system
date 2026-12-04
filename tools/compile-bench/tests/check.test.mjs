import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveChromiumExecutable } from "../src/chromium.mjs";
import { buildInventory } from "../src/servers.mjs";
import { checkReport } from "../src/check.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const srcDir = join(here, "..", "src");

function goodReport() {
  const row = (size) => ({
    coldMedian: 20 + size.length,
    coldSamples: [18, 20, 22],
    heapMax: 2_000_000,
    heapRuns: [{ churn: 1, hits: 1, miss: 1 }, { churn: 1, hits: 1, miss: 1 }, { churn: 1, hits: 1, miss: 1 }],
    hotMedian: 0.5,
    hotMedians: [0.4, 0.5, 0.6],
    hotNetworkRequests: 0,
    inputKey: "a".repeat(64),
    keyChanged: true,
    outputDigest: "b".repeat(64),
    profileId: "preact-htm.v1",
    ratioHotCold: 0.02,
    repeatMedian: 0.4,
    repeatStable: true,
    size,
  });
  return {
    control: { resultsSha256: "pinned" },
    digests: { allowListDigest: "a", kitDigest: "k", runtimePackDigest: "r", typeBundleDigest: "t" },
    distinctOrigins: true,
    extra: { checks: [{ name: "refusal", ok: true }, { name: "disposal-fresh-worker", ok: true }] },
    frame: { checks: [{ name: "button-badge-mounted", ok: true }] },
    rows: [row("S"), row("M"), row("L")],
    schema: "compile-bench-report/1",
    workerMeta: { compilerInvocations: 0 },
  };
}

test("chromium resolution prefers --browser and never bakes in a path", async () => {
  const self = process.execPath;
  assert.equal(await resolveChromiumExecutable([`--browser=${self}`]), self);
  assert.equal(await resolveChromiumExecutable(["--browser", self]), self);
  await assert.rejects(() => resolveChromiumExecutable(["--browser=/no/such/browser"]), /not found/);
  const sources = [readFileSync(join(srcDir, "chromium.mjs"), "utf8"), readFileSync(join(srcDir, "run.mjs"), "utf8")].join("\n");
  assert.ok(!sources.includes("/home/") && !sources.includes("/Users/"));
});

test("inventory keys every served URL by origin tag", () => {
  const entries = buildInventory("/nonexistent-kit", {});
  assert.ok(entries.length > 0);
  assert.ok(entries.every((entry) => ["A", "B", "W", "R"].includes(entry.origin) && entry.url.startsWith("/")));
});

test("check passes a clean report and records every reason on a bad one", () => {
  assert.deepEqual(checkReport(goodReport()).reasons, []);
  const bad = goodReport();
  bad.rows[2].hotMedian = 9999;
  bad.rows[0].repeatStable = false;
  bad.distinctOrigins = false;
  const verdict = checkReport(bad);
  assert.equal(verdict.ok, false);
  assert.ok(verdict.reasons.length >= 3);
});

test("check enforces the same-job ratio against a base report", () => {
  const candidate = goodReport();
  const base = goodReport();
  for (const row of base.rows) {
    row.hotMedian = 10;
    row.coldMedian = 100;
  }
  for (const row of candidate.rows) {
    row.hotMedian = 10;
    row.coldMedian = 100;
  }
  assert.ok(checkReport(candidate, { base }).ok);
  const slow = goodReport();
  for (const row of slow.rows) {
    row.hotMedian = 10;
    row.coldMedian = 100;
  }
  slow.rows[1].coldMedian = base.rows[1].coldMedian * 2;
  const verdict = checkReport(slow, { base });
  assert.equal(verdict.ok, false);
  assert.ok(verdict.reasons.some((reason) => reason.includes("ratio")));
});

test("sub-resolution base rows compare by counters, not ratios", () => {
  const candidate = goodReport();
  const base = goodReport();
  candidate.rows[2].hotMedian = base.rows[2].hotMedian * 1.8;
  assert.ok(checkReport(candidate, { base }).ok);
});

test("tenant mode checks its own rows without the pinned control", () => {
  const tenant = goodReport();
  tenant.rows = tenant.rows.map((row, index) => ({ ...row, size: `T${index + 1}` }));
  tenant.control = undefined;
  assert.equal(checkReport(tenant).ok, false);
  const verdict = checkReport(tenant, {
    expectedSizes: ["T1", "T2", "T3"],
    requireControl: false,
  });
  assert.deepEqual(verdict.reasons, []);
  assert.ok(verdict.ok);
});

test("injected bad result exits nonzero through the CLI", () => {
  const dir = mkdtempSync(join(tmpdir(), "bench-check-"));
  const reportPath = join(dir, "report.json");
  const bad = goodReport();
  bad.rows[0].coldMedian = 9999;
  writeFileSync(reportPath, JSON.stringify(bad));
  let code = 0;
  try {
    execFileSync(process.execPath, [join(srcDir, "check.mjs"), `--report=${reportPath}`], { stdio: "pipe" });
  } catch (error) {
    code = error.status;
  }
  assert.equal(code, 1);
});
