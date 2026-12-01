// Production mode. Loads the built kit and the actual frame, drives the
// versioned v1 compile request against real worker bytes, and records the
// usable result plus the mounted interaction. Covers every L1b row: S/M/L
// worker medians, two-origin private delivery with denials, mounted signal
// interaction, offline edit, refusal, disposal and latest-edit behavior.
// Tenant mode (--fixture-manifest) replays the same path with a caller
// manifest using only the distributed runner and kit: no DS checkout.

import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchChromium } from "./chromium.mjs";
import { assertLedgerClean, buildInventory, defaultKitDir, ledgerSummary, resolveKitDir } from "./servers.mjs";
import { measureSizes } from "./worker-rows.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const runnerRoot = join(here, "..");

const SML = [
  { file: "ok-badge.mjs", label: "Badge", name: "S" },
  { file: "ok-kpicard.mjs", label: "KpiCard", name: "M" },
  { file: "ok-datatable.mjs", label: "DataTable", name: "L" },
];

function readSml() {
  return SML.map((size) => ({
    ...size,
    source: readFileSync(join(runnerRoot, "fixtures", "sml", size.file), "utf8"),
  }));
}

function loadManifest(manifestPath) {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (!Array.isArray(manifest.fixtures) || manifest.fixtures.length === 0) {
    throw new Error(`fixture manifest ${manifestPath} has no fixtures`);
  }
  const base = dirname(resolve(manifestPath));
  return manifest.fixtures.map((entry, index) => {
    if (typeof entry.name !== "string" || entry.name.length === 0) throw new Error(`manifest fixture ${index} needs a name`);
    if (typeof entry.profileId !== "string" || entry.profileId.length === 0) throw new Error(`manifest fixture ${entry.name} needs a profileId`);
    let source = entry.source;
    if (source === undefined && typeof entry.file === "string") source = readFileSync(resolve(base, entry.file), "utf8");
    if (typeof source !== "string" || source.length === 0) throw new Error(`manifest fixture ${entry.name} needs file or source`);
    return { expect: entry.expect, label: entry.name, name: `T${index + 1}`, profileId: entry.profileId, source };
  });
}

async function importKitScript(kitDir, name) {
  return import(pathToFileURL(join(kitDir, "scripts", name)).href);
}

export async function runProduction({ assetsDir, baseKitDir, fixtureManifest, kitDir: kitOverride, outNote, runs }) {
  const kitDir = resolveKitDir(kitOverride);
  const digests = JSON.parse(readFileSync(join(kitDir, "dist", "kit-digests.json"), "utf8"));
  const baseDistDir = baseKitDir === undefined ? undefined : join(resolve(baseKitDir), "dist");
  const { loadPack, createPreview } = await importKitScript(kitDir, "preview-servers.mjs");
  const pack = loadPack();
  if (pack.digest !== digests.runtimePackDigest) {
    throw new Error(`pack digest drift: preview ${pack.digest} vs digests ${digests.runtimePackDigest}`);
  }
  const inventory = buildInventory(kitDir, { assetsDir, digest: pack.digest });
  const token = "bench-token";
  const tenant = "tenant-bench";
  const sessions = new Map();
  sessions.set(token, { allowedDigests: [pack.digest], principal: "editeur", tenant });
  const preview = await createPreview({ pack, sessions, testHooks: true });
  const ledger = preview.ledger;
  const browser = await launchChromium();
  const browserVersion = browser.version();
  const sizes = fixtureManifest === undefined ? readSml() : loadManifest(fixtureManifest);
  const profileId = fixtureManifest === undefined ? "preact-htm.v1" : sizes[0].profileId;
  if (fixtureManifest !== undefined && sizes.some((size) => size.profileId !== profileId)) {
    throw new Error("tenant manifest mixes profileIds; one bench run covers one profile");
  }
  const measured = await measureSizes({ baseDistDir, distDir: join(kitDir, "dist"), profileId, runs, sizes });
  const context = await browser.newContext();
  const page = await context.newPage();
  const { runFrameChecks } = await importKitScript(kitDir, "frame-check.mjs");
  const frame = fixtureManifest === undefined
    ? await runFrameChecks({ pack, page, preview, tenant, token })
    : await runTenantChecks({ pack, page, preview, sizes, tenant, token });

  const extra = await runRefusalDisposal({ browser, kitDir });
  const distinctOrigins = new URL(preview.aOrigin).hostname !== new URL(preview.bOrigin).hostname;
  await context.close();
  await browser.close();
  preview.close();
  assertLedgerClean(ledger, inventory, "production");
  assertLedgerClean([...measured.ledger, ...extra.ledger], inventory, "worker-rows");

  return {
    baseReport: measured.baseRows === undefined ? undefined : {
      baseOf: fixtureManifest,
      browserVersion: measured.browserVersion,
      digests,
      mode: "base",
      profileId,
      rows: measured.baseRows,
      runner: measured.runner,
      schema: "compile-bench-report/1",
      workerMeta: { compilerInvocations: measured.baseCompilerInvocations, verbatimCompilations: measured.baseVerbatimCompilations },
    },
    browserVersion,
    digests,
    distinctOrigins,
    extra,
    fixturePack: fixtureManifest === undefined
      ? "compile-kit-l1c-production (Badge S, KpiCard M, DataTable L htm via v1 request, full L1b frame rows)"
      : `tenant manifest ${fixtureManifest} (${sizes.length} fixtures via distributed runner)`,
    frame,
    inventory: inventory.length,
    ledger: ledgerSummary(ledger),
    mode: fixtureManifest === undefined ? "production" : "tenant",
    outNote,
    profileId,
    rows: measured.rows,
    runner: measured.runner,
    workerLedger: ledgerSummary([...measured.ledger, ...extra.ledger]),
    workerMeta: { compilerInvocations: measured.compilerInvocations, verbatimCompilations: measured.verbatimCompilations },
  };
}

async function runTenantChecks({ pack, page, preview, sizes, tenant, token }) {
  const checks = [];
  const timings = {};
  const check = (name, ok, detail = "") => {
    checks.push({ detail, name, ok });
    return ok;
  };
  check("two-distinct-hostnames", new URL(preview.aOrigin).hostname !== new URL(preview.bOrigin).hostname, `${preview.aOrigin} vs ${preview.bOrigin}`);
  await page.goto(`${preview.aOrigin}/editor.html`);
  const started = await page.evaluate(
    async ({ digest, ten, tok }) => window.__editor.start({ digest, tenant: ten, token: tok }),
    { digest: pack.digest, ten: tenant, tok: token },
  );
  check("pack-loaded-same-origin", started.files > 0, String(started.files));
  const bound = await page.evaluate(async (origin) => window.__editor.bind(origin), preview.bOrigin);
  check("pack-accepted", bound?.kind === "pack-accepted", bound?.kind ?? "?");
  for (const size of sizes) {
    const t0 = Date.now();
    const edited = await page.evaluate(async (source) => window.__editor.edit({ source }), size.source);
    timings[`mount-${size.name}-ms`] = Date.now() - t0;
    check(`tenant-${size.label}-mounted`, edited?.status === "ok", edited?.status ?? "?");
    if (size.expect?.selector !== undefined) {
      const found = await page.evaluate(([kind, payload]) => window.__editor.inspect(kind, payload), ["inspect-query", { selector: size.expect.selector }]);
      const texts = found?.result?.texts ?? [];
      const okCount = (found?.result?.count ?? 0) > 0;
      const okText = size.expect.text === undefined || texts.some((text) => text.includes(size.expect.text));
      check(`tenant-${size.label}-rendered`, okCount && okText, JSON.stringify(found?.result ?? null));
    }
  }
  preview.setOffline(true);
  const ledgerBefore = preview.ledger.length;
  const offlineSource = `${sizes[0].source}\n`;
  const offline = await page.evaluate(async (source) => window.__editor.edit({ source }), offlineSource);
  const offlineVisible = await page.evaluate(([kind, payload]) => window.__editor.inspect(kind, payload), ["inspect-query", { selector: "span" }]);
  preview.setOffline(false);
  check("offline-edit-usable", offline?.status === "ok", offline?.status ?? "?");
  check("offline-no-per-edit-network", preview.ledger.length === ledgerBefore, `${preview.ledger.length - ledgerBefore} requests`);
  check("offline-visible", (offlineVisible?.result?.count ?? 0) > 0, JSON.stringify(offlineVisible?.result ?? null));
  await page.evaluate(async () => window.__editor.unmount());
  const emptied = await page.evaluate(([kind, payload]) => window.__editor.inspect(kind, payload), ["inspect-query", { selector: ".st-button" }]);
  check("unmount-clears", emptied?.result?.count === 0, String(emptied?.result?.count));
  return { checks, timings };
}

async function runRefusalDisposal({ browser, kitDir }) {
  const checks = [];
  const distDir = join(kitDir, "dist");
  const ledger = [];
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const data = await readFile(join(distDir, url.pathname.replace(/^\//, "")));
      ledger.push({ origin: "W", status: 200, url: url.pathname });
      res.writeHead(200, { "Content-Type": "text/javascript" }).end(data);
    } catch {
      ledger.push({ origin: "W", status: 404, url: req.url ?? "?" });
      res.writeHead(404).end("no");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${origin}/index.js`);
  const refused = readFileSync(join(kitDir, "fixtures", "preact-htm.v1", "refused-raw-html.mjs"), "utf8");
  const verdict = await page.evaluate(async ({ origin: o, source }) => {
    const worker = new Worker(`${o}/worker.js`, { type: "module" });
    const reply = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("refusal timeout")), 15000);
      worker.addEventListener("message", (event) => {
        if (event.data?.id === 7) {
          clearTimeout(timer);
          resolve(event.data);
        }
      });
      worker.postMessage({ v: 1, id: 7, op: "compile", request: { profileId: "preact-htm.v1", source } });
    });
    worker.terminate();
    return reply?.result;
  }, { origin, source: refused });
  checks.push({
    detail: verdict?.code ?? "?",
    name: "refusal",
    ok: verdict?.status === "refused" && verdict?.code === "svg-hand-drawn-not-allowed",
  });
  const redisposed = await page.evaluate(async ({ origin: o, source }) => {
    const worker = new Worker(`${o}/worker.js`, { type: "module" });
    const first = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("dispose timeout")), 15000);
      worker.addEventListener("message", (event) => {
        if (event.data?.id === 8) {
          clearTimeout(timer);
          resolve(event.data);
        }
      });
      worker.postMessage({ v: 1, id: 8, op: "compile", request: { profileId: "preact-htm.v1", source } });
    });
    worker.terminate();
    const fresh = new Worker(`${o}/worker.js`, { type: "module" });
    const second = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("fresh timeout")), 15000);
      fresh.addEventListener("message", (event) => {
        if (event.data?.id === 9) {
          clearTimeout(timer);
          resolve(event.data);
        }
      });
      fresh.postMessage({ v: 1, id: 9, op: "compile", request: { profileId: "preact-htm.v1", source } });
    });
    fresh.terminate();
    return { first: first?.result?.status, second: second?.result?.status };
  }, { origin, source: readFileSync(join(kitDir, "fixtures", "preact-htm.v1", "ok-badge.mjs"), "utf8") });
  checks.push({
    detail: JSON.stringify(redisposed),
    name: "disposal-fresh-worker",
    ok: redisposed.first === "ok" && redisposed.second === "ok",
  });
  await context.close();
  server.close();
  return { checks, ledger };
}

export { defaultKitDir };
