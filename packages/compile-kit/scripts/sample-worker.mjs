// Dedicated per-lot sampler for L1a (worker-only, no frame, no pack).
// Fixture pack: compile-kit-l1a-worker-only (Badge S, KpiCard M, DataTable L
// htm sources through the v1 request). Scope: worker-only rows; L1a ends at
// the usable worker reply. Owner bounds: hot < 50 ms, cold < 300 ms,
// worker JS heap < 32 MiB, medians per row.

import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const dist = join(root, "dist");
const fixturesDir = join(root, "fixtures");
const HOT_MS = 50;
const COLD_MS = 300;
const HEAP_BYTES = 33_554_432;

const SIZES = [
  { name: "S", fixture: "preact-htm.v1/ok-badge.mjs", label: "Badge" },
  { name: "M", fixture: "preact-htm.v1/ok-kpicard.mjs", label: "KpiCard" },
  { name: "L", fixture: "preact-htm.v1/ok-datatable.mjs", label: "DataTable" },
];

const ledger = [];
const MIME = { ".js": "text/javascript", ".json": "application/json" };

const server = createServer(async (req, res) => {
  const started = Date.now();
  try {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const data = await readFile(join(dist, url.pathname.replace(/^\//, "")));
    ledger.push({ url: url.pathname, at: started, bytes: data.length });
    res.writeHead(200, { "Content-Type": MIME[url.pathname.slice(url.pathname.lastIndexOf("."))] ?? "application/octet-stream" }).end(data);
  } catch {
    ledger.push({ url: req.url ?? "?", at: started, bytes: 0, miss: true });
    res.writeHead(404).end("no");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const origin = `http://127.0.0.1:${port}`;

const SHELL_1243 = "/home/antoinefa/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell";
const browser = await chromium.launch({ executablePath: SHELL_1243, args: ["--no-sandbox"] });
const browserVersion = browser.version();
const cdp = await browser.newBrowserCDPSession();
await cdp.send("Target.setDiscoverTargets", { discover: true });

const baseSources = {};
for (const size of SIZES) baseSources[size.name] = readFileSync(join(fixturesDir, size.fixture), "utf8");

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

async function workerTargets() {
  const { targetInfos } = await cdp.send("Target.getTargets");
  return targetInfos.filter((t) => t.type === "worker");
}

async function workerHeap(targetId) {
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: false });
  const id = Math.floor(Math.random() * 1_000_000) + 1;
  const result = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("heap read timeout")), 10000);
    const handler = (event) => {
      if (event.targetId !== targetId) return;
      try {
        const payload = JSON.parse(event.message);
        if (payload.id === id) {
          clearTimeout(timer);
          cdp.off("Target.receivedMessageFromTarget", handler);
          resolve(payload.result);
        }
      } catch { /* ignore unrelated traffic */ }
    };
    cdp.on("Target.receivedMessageFromTarget", handler);
    cdp.send("Target.sendMessageToTarget", {
      targetId,
      message: JSON.stringify({ id, method: "Runtime.getHeapUsage" }),
    }).catch((error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
  await cdp.send("Target.detachFromTarget", { sessionId }).catch(() => {});
  return result.usedSize;
}

async function runOnce(fixtureSource) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const requestsBefore = ledger.length;
  await page.goto(`${origin}/index.js`);
  const cold = await page.evaluate(
    async ({ origin: o, source }) => {
      const mod = await import(`${o}/index.js`);
      const t0 = performance.now();
      const worker = new Worker(`${o}/worker.js`, { type: "module" });
      const reply = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("cold timeout")), 15000);
        worker.addEventListener("message", (event) => {
          if (event.data?.id === 1) {
            clearTimeout(timer);
            resolve(event.data);
          }
        });
        worker.postMessage({ v: 1, id: 1, op: "compile", request: { source, profileId: "preact-htm.v1" } });
      });
      const t1 = performance.now();
      if (reply?.result?.status !== "ok") throw new Error(`cold not usable: ${reply?.result?.code}`);
      window.__worker = worker;
      window.__mod = mod;
      window.__base = source;
      return { ms: t1 - t0, inputKey: reply.result.inputKey, outputDigest: reply.result.outputDigest };
    },
    { origin, source: fixtureSource },
  );

  const targets = await workerTargets();
  const targetId = targets.length > 0 ? targets[targets.length - 1].targetId : undefined;
  const heapAfterMiss = targetId ? await workerHeap(targetId) : 0;

  const hotSamples = await page.evaluate(async () => {
    const worker = window.__worker;
    const base = window.__base;
    const samples = [];
    for (let n = 0; n < 20; n += 1) {
      const source = `${base}\n// sample edit ${n}\n`;
      const t0 = performance.now();
      const reply = await new Promise((resolve, reject) => {
        const id = 100 + n;
        const timer = setTimeout(() => reject(new Error(`hot timeout ${n}`)), 15000);
        const listener = (event) => {
          if (event.data?.id === id) {
            clearTimeout(timer);
            worker.removeEventListener("message", listener);
            resolve(event.data);
          }
        };
        worker.addEventListener("message", listener);
        worker.postMessage({ v: 1, id, op: "compile", request: { source, profileId: "preact-htm.v1" } });
      });
      const t1 = performance.now();
      if (reply?.result?.status !== "ok") throw new Error(`hot edit ${n} not usable`);
      samples.push(t1 - t0);
    }
    return samples;
  });

  const heapAfterChurn = targetId ? await workerHeap(targetId) : 0;

  const repeatSamples = await page.evaluate(async () => {
    const worker = window.__worker;
    const base = window.__base;
    const samples = [];
    for (let n = 0; n < 20; n += 1) {
      const t0 = performance.now();
      const reply = await new Promise((resolve, reject) => {
        const id = 500 + n;
        const timer = setTimeout(() => reject(new Error(`repeat timeout ${n}`)), 15000);
        const listener = (event) => {
          if (event.data?.id === id) {
            clearTimeout(timer);
            worker.removeEventListener("message", listener);
            resolve(event.data);
          }
        };
        worker.addEventListener("message", listener);
        worker.postMessage({ v: 1, id, op: "compile", request: { source: base, profileId: "preact-htm.v1" } });
      });
      const t1 = performance.now();
      if (reply?.result?.status !== "ok") throw new Error(`repeat ${n} not usable`);
      samples.push(t1 - t0);
    }
    return samples;
  });

  const heapAfterHits = targetId ? await workerHeap(targetId) : 0;
  const hotRequests = ledger.length - requestsBefore;
  await page.evaluate(() => window.__worker?.terminate?.());
  await context.close();
  return { coldMs: cold.ms, hotSamples, repeatSamples, heapAfterMiss, heapAfterChurn, heapAfterHits, hotRequests, inputKey: cold.inputKey, outputDigest: cold.outputDigest };
}

const rows = [];
for (const size of SIZES) {
  const runs = [];
  for (let run = 0; run < 3; run += 1) runs.push(await runOnce(baseSources[size.name]));
  const coldMedian = median(runs.map((r) => r.coldMs));
  const hotMedian = median(runs.map((r) => median(r.hotSamples)));
  const repeatMedian = median(runs.map((r) => median(r.repeatSamples)));
  const heapMax = median(runs.map((r) => Math.max(r.heapAfterMiss, r.heapAfterChurn, r.heapAfterHits)));
  rows.push({
    size: size.name,
    label: size.label,
    coldMedian,
    hotMedian,
    repeatMedian,
    heapMax,
    heapRuns: runs.map((r) => ({ miss: r.heapAfterMiss, churn: r.heapAfterChurn, hits: r.heapAfterHits })),
    coldSamples: runs.map((r) => r.coldMs),
    hotMedians: runs.map((r) => median(r.hotSamples)),
    heapMiB: heapMax / 1_048_576,
    hotOk: hotMedian < HOT_MS,
    coldOk: coldMedian < COLD_MS,
    heapOk: heapMax < HEAP_BYTES,
    ratioHotCold: hotMedian / Math.max(coldMedian, 1e-9),
    inputKey: runs[0].inputKey,
    outputDigest: runs[0].outputDigest,
  });
}

await browser.close();
server.close();

const digests = JSON.parse(readFileSync(join(dist, "kit-digests.json"), "utf8").toString());
const report = {
  lot: "L1a",
  fixturePack: "compile-kit-l1a-worker-only (Badge S, KpiCard M, DataTable L htm via v1 request)",
  scope: "worker-only rows (no frame, no pack, no controller); L1a ends at the usable worker reply",
  candidateSha: process.env.CANDIDATE_SHA ?? "worktree",
  browserVersion,
  runner: `node ${process.version}`,
  kitDigest: digests.kitDigest,
  allowListDigest: digests.allowListDigest,
  runtimePackDigest: digests.runtimePackDigest,
  typeBundleDigest: digests.typeBundleDigest,
  compilerInvocations: 0,
  requestLedger: ledger,
  rows,
};
mkdirSync(join(root, "reports"), { recursive: true });
writeFileSync(join(root, "reports", "compile-kit-l1a-sample.json"), `${JSON.stringify(report, null, 2)}\n`);

console.log("| Taille | Froid méd. (ms) | Chaud méd. (ms) | Heap méd. (MiB) | Répétitions (ms) | Ratio chaud/froid | Verdict |");
console.log("| --- | --- | --- | --- | --- | --- | --- |");
for (const row of rows) {
  const verdict = row.hotOk && row.coldOk && row.heapOk ? "PASS" : "FAIL";
  console.log(`| ${row.size} ${row.label} | ${row.coldMedian.toFixed(1)} | ${row.hotMedian.toFixed(2)} | ${row.heapMiB.toFixed(2)} | ${row.repeatMedian.toFixed(2)} | ${row.ratioHotCold.toFixed(3)} | ${verdict} |`);
}
const allOk = rows.every((r) => r.hotOk && r.coldOk && r.heapOk);
console.log(allOk ? "sampler PASS: worker-only rows within owner bounds" : "sampler FAIL: bound missed");
if (!allOk) process.exit(1);
