// Worker S/M/L rows for production mode. Drives the built kit worker with
// the versioned v1 request ({v:1,id,op:"compile",request}) against the real
// dist modules in independent fresh contexts with empty preview storage.
// Cold is controller time from worker creation through lazy engine
// load to the first verified usable reply. Hot is the median of 20 distinct
// admitted edits in that warm worker. A verified cache hit must return the
// same bytes and digest with zero worker recompilation: identical-key
// repeats are measured separately, their digests compared, and distinct
// edits must change the key. Heap is read from the live compile worker via
// CDP on its fully qualified target ID, before disposal.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { launchChromium } from "./chromium.mjs";

export const HOT_MS = 50;
export const COLD_MS = 300;
export const HEAP_BYTES = 33_554_432;

const MIME = { ".js": "text/javascript", ".json": "application/json", ".mjs": "text/javascript" };

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export async function measureSizes({ baseDistDir, distDir, profileId, runs = 3, sizes }) {
  const ledger = [];
  async function serve(root) {
    const server = createServer(async (req, res) => {
      const started = Date.now();
      try {
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        const data = await readFile(join(root, url.pathname.replace(/^\//, "")));
        ledger.push({ at: started, bytes: data.length, origin: "W", status: 200, url: url.pathname });
        res.writeHead(200, { "Content-Type": MIME[url.pathname.slice(url.pathname.lastIndexOf("."))] ?? "application/octet-stream" }).end(data);
      } catch {
        ledger.push({ at: started, bytes: 0, origin: "W", status: 404, url: req.url ?? "?" });
        res.writeHead(404).end("no");
      }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    return { close: () => server.close(), origin: `http://127.0.0.1:${server.address().port}` };
  }
  const sides = [{ distDir, key: "candidate" }];
  if (baseDistDir !== undefined) sides.push({ distDir: baseDistDir, key: "base" });
  const servers = new Map();
  for (const side of sides) servers.set(side.key, await serve(side.distDir));
  const browser = await launchChromium();
  const browserVersion = browser.version();
  const cdp = await browser.newBrowserCDPSession();
  await cdp.send("Target.setDiscoverTargets", { discover: true });

  async function workerTargets() {
    const { targetInfos } = await cdp.send("Target.getTargets");
    return targetInfos.filter((target) => target.type === "worker");
  }

  async function workerHeap(targetId) {
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: false });
    const id = Math.floor(Math.random() * 1_000_000) + 1;
    try {
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("heap read timeout")), 10000);
        const handler = (event) => {
          if (event.targetId !== targetId) return;
          try {
            const payload = JSON.parse(event.message);
            if (payload.id === id) {
              clearTimeout(timer);
              cdp.off("Target.receivedMessageFromTarget", handler);
              resolve(payload.result.usedSize);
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
    } finally {
      await cdp.send("Target.detachFromTarget", { sessionId }).catch(() => {});
    }
  }

  async function runOnce(fixtureSource, origin) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${origin}/index.js`);
    const cold = await page.evaluate(
      async ({ origin: o, profile, source }) => {
        await import(`${o}/index.js`);
        window.__profile = profile;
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
          worker.postMessage({ v: 1, id: 1, op: "compile", request: { profileId: profile, source } });
        });
        const t1 = performance.now();
        if (reply?.result?.status !== "ok") throw new Error(`cold not usable: ${reply?.result?.code}`);
        const emitted = new TextDecoder().decode(reply.result.code);
        window.__worker = worker;
        window.__base = source;
        return { inputKey: reply.result.inputKey, ms: t1 - t0, outputDigest: reply.result.outputDigest, verbatim: emitted === source };
      },
      { origin, profile: profileId, source: fixtureSource },
    );
    const targets = await workerTargets();
    if (targets.length === 0) throw new Error("no live worker target for heap read");
    const targetId = targets[targets.length - 1].targetId;
    const heapAfterMiss = await workerHeap(targetId);
    const ledgerBeforeHot = ledger.length;
    const hot = await page.evaluate(async () => {
      const worker = window.__worker;
      const base = window.__base;
      const profile = window.__profile;
      const samples = [];
      let nonVerbatim = 0;
      let firstKey = "";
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
          worker.postMessage({ v: 1, id, op: "compile", request: { profileId: profile, source } });
        });
        const t1 = performance.now();
        if (reply?.result?.status !== "ok") throw new Error(`hot edit ${n} not usable`);
        if (new TextDecoder().decode(reply.result.code) !== source) nonVerbatim += 1;
        if (n === 0) firstKey = reply.result.inputKey;
        samples.push(t1 - t0);
      }
      return { firstKey, nonVerbatim, samples };
    });
    const heapAfterChurn = await workerHeap(targetId);
    const repeat = await page.evaluate(async () => {
      const worker = window.__worker;
      const base = window.__base;
      const profile = window.__profile;
      const samples = [];
      let nonVerbatim = 0;
      const digests = [];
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
          worker.postMessage({ v: 1, id, op: "compile", request: { profileId: profile, source: base } });
        });
        const t1 = performance.now();
        if (reply?.result?.status !== "ok") throw new Error(`repeat ${n} not usable`);
        if (new TextDecoder().decode(reply.result.code) !== base) nonVerbatim += 1;
        digests.push(`${reply.result.inputKey}:${reply.result.outputDigest}`);
        samples.push(t1 - t0);
      }
      return { digests, nonVerbatim, samples };
    });
    const heapAfterHits = await workerHeap(targetId);
    const hotNetworkRequests = ledger.length - ledgerBeforeHot;
    await page.evaluate(() => window.__worker?.terminate?.());
    await context.close();
    return {
      cold,
      firstHotKey: hot.firstKey,
      heapAfterChurn,
      heapAfterHits,
      heapAfterMiss,
      hotNetworkRequests,
      hotSamples: hot.samples,
      nonVerbatim: (cold.verbatim ? 0 : 1) + hot.nonVerbatim + repeat.nonVerbatim,
      repeatDigests: repeat.digests,
      repeatSamples: repeat.samples,
      targetId,
    };
  }

  function buildRows(attempts, size) {
    const coldMedian = median(attempts.map((attempt) => attempt.cold.ms));
    const hotMedian = median(attempts.map((attempt) => median(attempt.hotSamples)));
    const repeatMedian = median(attempts.map((attempt) => median(attempt.repeatSamples)));
    const heapMax = median(attempts.map((attempt) => Math.max(attempt.heapAfterMiss, attempt.heapAfterChurn, attempt.heapAfterHits)));
    const hotNetworkRequests = Math.max(...attempts.map((attempt) => attempt.hotNetworkRequests));
    const runInvocations = attempts.reduce((sum, attempt) => sum + attempt.nonVerbatim, 0);
    const keyChanged = attempts.every((attempt) => attempt.firstHotKey !== attempt.cold.inputKey);
    const repeatStable = attempts.every((attempt) =>
      attempt.repeatDigests.every((digest) => digest === `${attempt.cold.inputKey}:${attempt.cold.outputDigest}`),
    );
    return {
      coldMedian,
      coldOk: coldMedian < COLD_MS,
      coldSamples: attempts.map((attempt) => attempt.cold.ms),
      heapMax,
      heapMiB: heapMax / 1_048_576,
      heapOk: heapMax < HEAP_BYTES,
      heapRuns: attempts.map((attempt) => ({ churn: attempt.heapAfterChurn, hits: attempt.heapAfterHits, miss: attempt.heapAfterMiss })),
      hotMedian,
      hotMedians: attempts.map((attempt) => median(attempt.hotSamples)),
      hotNetworkRequests,
      hotOk: hotMedian < HOT_MS,
      inputKey: attempts[0].cold.inputKey,
      invocations: runInvocations,
      keyChanged,
      label: size.label,
      outputDigest: attempts[0].cold.outputDigest,
      profileId,
      ratioHotCold: hotMedian / Math.max(coldMedian, 1e-9),
      repeatMedian,
      repeatStable,
      size: size.name,
      targetIds: attempts.map((attempt) => attempt.targetId),
      verbatim: attempts.reduce((sum, attempt) => sum + 41 - attempt.nonVerbatim, 0),
    };
  }

  const rows = [];
  const baseRows = [];
  let compilerInvocations = 0;
  let verbatimCompilations = 0;
  let baseCompilerInvocations = 0;
  let baseVerbatimCompilations = 0;
  for (const size of sizes) {
    // Alternate which side goes first in each pair so browser warmup and
    // scheduling effects do not consistently favor the same side.
    const buckets = new Map(sides.map((side) => [side.key, []]));
    const reversedSides = [...sides].reverse();
    for (let run = 0; run < runs; run += 1) {
      const orderedSides = run % 2 === 0 ? sides : reversedSides;
      for (const side of orderedSides) {
        buckets.get(side.key).push(await runOnce(size.source, servers.get(side.key).origin));
      }
    }
    const candidate = buildRows(buckets.get("candidate"), size);
    rows.push(candidate);
    compilerInvocations += candidate.invocations;
    verbatimCompilations += candidate.verbatim;
    if (buckets.has("base")) {
      const base = buildRows(buckets.get("base"), size);
      baseRows.push(base);
      baseCompilerInvocations += base.invocations;
      baseVerbatimCompilations += base.verbatim;
    }
  }

  await browser.close();
  for (const server of servers.values()) server.close();
  return {
    baseCompilerInvocations,
    baseRows: baseRows.length > 0 ? baseRows : undefined,
    baseVerbatimCompilations,
    browserVersion,
    compilerInvocations,
    ledger,
    rows,
    runner: `node ${process.version}`,
    verbatimCompilations,
  };
}
