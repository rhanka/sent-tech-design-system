// Two-origin interactive acceptance (L1b). Drives the trusted editor on
// origin A and the controller on origin B through the real handshake, then
// mounts islands in the opaque child: Button/Badge signal click, offline
// distinct edit, st-bar-chart ready plus rendered content, lazy BPMN, typed
// intents, unmount and latest-edit behavior. Usable standalone and from the
// per-lot sampler.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const SHELL_1243 = "/home/antoinefa/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell";

// ScoreCard acceptance island. It lives here rather than in src/fixture.ts
// because the repository layering guard textually scans design-system package
// sources for dataviz imports: the island source is acceptance data, not a
// real module dependency of the kit.
const FIXTURE_SCORECARD_ISLAND = `import { h } from "preact";
import htm from "htm";
import { ScoreCard, createDashboardStore } from "@sentropic/dataviz-preact";

const html = htm.bind(h);
const store = createDashboardStore({
  model: {
    dimensions: [{ id: "month", label: "Month", type: "discrete" }],
    measures: [{ id: "rev", label: "Revenue", aggregation: "sum" }],
  },
  data: [
    { month: "Jan", rev: 70 },
    { month: "Feb", rev: 50 },
  ],
});

export default function Island() {
  return html\`<div><span>Tableau</span><\${ScoreCard} store=\${store} measure="rev" label="Total rev" sparklineDimension="month"><//></div>\`;
}
`;

export async function launchBrowser() {
  const { existsSync } = await import("node:fs");
  return chromium.launch(
    existsSync(SHELL_1243) ? { args: ["--no-sandbox"], executablePath: SHELL_1243 } : { args: ["--no-sandbox"] },
  );
}

export async function runFrameChecks({ preview, page, pack, sessions, token, tenant } = {}) {
  const checks = [];
  const timings = {};
  const timed = async (name, fn) => {
    const start = Date.now();
    const out = await fn();
    timings[name] = Date.now() - start;
    return out;
  };
  const check = (name, ok, detail = "") => {
    checks.push({ detail, name, ok });
    return ok;
  };

  const aOrigin = preview.aOrigin;
  const bOrigin = preview.bOrigin;
  check("two-distinct-hostnames", new URL(aOrigin).hostname !== new URL(bOrigin).hostname, `${aOrigin} vs ${bOrigin}`);

  // --- Private delivery over HTTP: headers, denials, tamper surface.
  const authed = { Authorization: `Bearer ${token}`, "X-Tenant": tenant };
  const packRead = await fetch(`${aOrigin}/pack/${pack.digest}/pack.json`, { headers: authed });
  check("authorized-read-200", packRead.status === 200, String(packRead.status));
  check(
    "private-headers",
    packRead.headers.get("cache-control") === "private, no-store" &&
      packRead.headers.get("cross-origin-resource-policy") === "same-origin" &&
      packRead.headers.get("access-control-allow-origin") === null,
    [...packRead.headers.entries()].map(([k, v]) => `${k}=${v}`).join(";"),
  );
  const anon = await fetch(`${aOrigin}/pack/${pack.digest}/pack.json`);
  check("anonymous-denied-empty", anon.status === 401 && (await anon.text()) === "", String(anon.status));
  const wrongTenant = await fetch(`${aOrigin}/pack/${pack.digest}/pack.json`, {
    headers: { Authorization: `Bearer ${token}`, "X-Tenant": "tenant-evil" },
  });
  check("wrong-tenant-denied-empty", wrongTenant.status === 403 && (await wrongTenant.text()) === "", String(wrongTenant.status));
  const evilOrigin = await fetch(`${aOrigin}/pack/${pack.digest}/pack.json`, {
    headers: { ...authed, Origin: "http://evil.test" },
  });
  check("cross-origin-denied-known-digest", evilOrigin.status === 403 && (await evilOrigin.text()) === "", String(evilOrigin.status));
  const opaqueOrigin = await fetch(`${aOrigin}/pack/${pack.digest}/pack.json`, {
    headers: { ...authed, Origin: "null" },
  });
  check("opaque-origin-denied-empty", opaqueOrigin.status === 403 && (await opaqueOrigin.text()) === "", String(opaqueOrigin.status));
  const publicPack = await fetch(`${bOrigin}/dist/pack/preact.js`);
  check("no-public-pack-bytes", publicPack.status === 404 && (await publicPack.text()) === "", String(publicPack.status));
  const publicRuntime = await fetch(`${bOrigin}/dist/.runtime/preact.js`);
  check("no-public-runtime-copy", publicRuntime.status === 404 && (await publicRuntime.text()) === "", String(publicRuntime.status));
  const unlistedDist = await fetch(`${bOrigin}/dist/index.js`);
  check("no-unlisted-dist-module", unlistedDist.status === 404, String(unlistedDist.status));

  const frameRes = await fetch(`${bOrigin}/frame.html`);
  const csp = frameRes.headers.get("content-security-policy") ?? "";
  check(
    "frame-policy",
    csp.includes("connect-src 'none'") && csp.includes("object-src 'none'") && csp.includes("form-action 'none'") && csp.includes("frame-ancestors"),
    csp,
  );
  const bootstrapRes = await fetch(`${bOrigin}/dist/frame-bootstrap.js`);
  check(
    "bootstrap-no-acao",
    bootstrapRes.status === 200 && bootstrapRes.headers.get("access-control-allow-origin") === null,
    `${String(bootstrapRes.status)} ${bootstrapRes.headers.get("access-control-allow-origin") ?? ""}`,
  );
  const controllerRes = await fetch(`${bOrigin}/preview/controller-page.js`);
  check(
    "controller-no-acao",
    controllerRes.status === 200 && controllerRes.headers.get("access-control-allow-origin") === null,
    `${String(controllerRes.status)} ${controllerRes.headers.get("access-control-allow-origin") ?? ""}`,
  );
  check(
    "denials-carry-no-acao",
    publicPack.headers.get("access-control-allow-origin") === null && publicRuntime.headers.get("access-control-allow-origin") === null,
    "denials must omit ACAO too",
  );
  const controllerHtml = await (await fetch(`${bOrigin}/controller.html`)).text();
  check(
    "sandboxed-opaque-child",
    controllerHtml.includes('sandbox="allow-scripts"') && !controllerHtml.includes("allow-same-origin"),
    "sandbox allow-scripts only",
  );

  // --- Bind and provision through the real pages.
  await page.goto(`${aOrigin}/editor.html`);
  const started = await page.evaluate(
    async ({ digest, tenant: ten, token: tok }) => window.__editor.start({ digest, tenant: ten, token: tok }),
    { digest: pack.digest, tenant, token },
  );
  check("pack-loaded-same-origin", started.files === pack.manifest.files.length + 1, String(started.files));

  const bound = await page.evaluate(async (origin) => window.__editor.bind(origin), bOrigin);
  check("pack-accepted", bound?.kind === "pack-accepted", bound?.kind ?? "?");

  // Unexpected handshaking window: no source, no port, no bytes. Ignored.
  await page.evaluate(async (origin) => {
    const frame = document.getElementById("preview");
    frame.contentWindow.postMessage({ kind: "preview-bind", nonce: "rogue" }, origin);
  }, bOrigin);

  const stale = await page.evaluate(async () => (await window.__editor.controllerHook("check-stale")).result);
  check("stale-session-refused", stale === "stale-session", String(stale));

  const tamper = await page.evaluate(async () => (await window.__editor.controllerHook("check-tamper")).result);
  check("tampered-pack-detected", typeof tamper === "string" && tamper.startsWith("tampered"), String(tamper));

  const {
    FIXTURE_BUTTON_BADGE,
    FIXTURE_BUTTON_BADGE_EDITED,
    FIXTURE_BAR_ISLAND,
    FIXTURE_BPMN_ISLAND,
    FIXTURE_DATATABLE_ISLAND,
    FIXTURE_KPI_ISLAND,
    barEnvelope,
    bpmnEnvelope,
  } = await import("../dist/fixture.js");

  // --- Button/Badge: mount, signal click, shared runtime.
  const first = await page.evaluate(async (source) => window.__editor.edit({ source }), FIXTURE_BUTTON_BADGE);
  check("button-badge-mounted", first?.status === "ok", first?.status ?? "?");
  const query = (kind, payload) => page.evaluate(([k, p]) => window.__editor.inspect(k, p), [kind, payload]);
  const buttons = await query("inspect-query", { selector: ".st-button" });
  const badges = await query("inspect-query", { selector: ".st-badge--info" });
  check("button-badge-rendered", buttons?.result?.count === 1 && badges?.result?.count === 1, JSON.stringify([buttons?.result, badges?.result]));
  const before = await query("inspect-query", { selector: ".st-badge--info" });
  await timed("click-to-signal-ms", () => query("inspect-click", { selector: ".st-button" }));
  const after = await query("inspect-query", { selector: ".st-badge--info" });
  const beforeText = before?.result?.texts?.[0] ?? "";
  const afterText = after?.result?.texts?.[0] ?? "";
  check("signal-click-updates", beforeText === "0" && afterText === "1", `${beforeText}->${afterText}`);
  const workers = await page.evaluate(async () => (await window.__editor.controllerHook("check-workers")).result);
  check("worker-reused", workers === 1, String(workers));

  // --- Real DS components: KpiCard, DataTable, ScoreCard render real markup.
  const kpi = await timed("kpi-mount-ms", () =>
    page.evaluate(async (source) => window.__editor.edit({ source }), FIXTURE_KPI_ISLAND),
  );
  check("kpi-island-mounted", kpi?.status === "ok", kpi?.status ?? "?");
  const kpiNumber = await query("inspect-query", { selector: ".st-kpiCard__number" });
  const kpiLabel = await query("inspect-query", { selector: ".st-kpiCard__label" });
  check(
    "kpi-real-markup",
    kpiNumber?.result?.count === 1 && kpiNumber?.result?.texts?.[0] === "42" && kpiLabel?.result?.texts?.[0] === "Revenu mensuel",
    JSON.stringify([kpiNumber?.result, kpiLabel?.result]),
  );
  const table = await timed("table-mount-ms", () =>
    page.evaluate(async (source) => window.__editor.edit({ source }), FIXTURE_DATATABLE_ISLAND),
  );
  check("table-island-mounted", table?.status === "ok", table?.status ?? "?");
  const tableRoot = await query("inspect-query", { selector: ".st-dataTable" });
  const tableCells = await query("inspect-query", { selector: "td" });
  check(
    "table-real-markup",
    tableRoot?.result?.count === 1 && (tableCells?.result?.texts ?? []).includes("Alpha"),
    JSON.stringify([tableRoot?.result, tableCells?.result]),
  );
  const score = await timed("score-mount-ms", () =>
    page.evaluate(async (source) => window.__editor.edit({ source }), FIXTURE_SCORECARD_ISLAND),
  );
  check("score-island-mounted", score?.status === "ok", score?.status ?? "?");
  const scoreNumber = await query("inspect-query", { selector: ".st-kpiCard__number" });
  const scoreLabel = await query("inspect-query", { selector: ".st-kpiCard__label" });
  check(
    "score-real-markup",
    scoreNumber?.result?.count === 1 && scoreNumber?.result?.texts?.[0] === "120" && scoreLabel?.result?.texts?.[0] === "Total rev",
    JSON.stringify([scoreNumber?.result, scoreLabel?.result]),
  );

  // --- st-bar-chart with envelope data, ready plus rendered content.
  const bar = await timed("bar-mount-ms", () =>
    page.evaluate(
      async ({ envelopes, source }) => window.__editor.edit({ props: { envelopes }, source }),
      { envelopes: { ventes: barEnvelope() }, source: FIXTURE_BAR_ISLAND },
    ),
  );
  check("bar-island-mounted", bar?.status === "ok", bar?.status ?? "?");
  const barTag = await query("inspect-query", { selector: "st-bar-chart" });
  check("bar-tag-mounted", barTag?.result?.count === 1, String(barTag?.result?.count));
  const chartReady = await query("inspect-envelope", { elementId: "ventes", envelope: barEnvelope() });
  check("bar-ready", chartReady?.result?.ready === true, JSON.stringify(chartReady?.result));
  const bars = await query("inspect-query", { selector: ".st-barChart__bar" });
  check("bar-content-rendered", bars?.result?.count === 3, JSON.stringify(bars?.result?.texts));
  const chips = await query("inspect-query", { selector: ".st-barChart__filterChip" });
  check(
    "bar-chips-rendered",
    chips?.result?.count === 3 && (chips?.result?.texts ?? []).some((text) => text.includes("T1: 12")),
    JSON.stringify(chips?.result?.texts),
  );
  await query("inspect-click", { selector: ".st-barChart__bar" });
  const intents = await page.evaluate(async () => window.__editor.intents());
  const select = intents.find((detail) => detail?.name === "select" && detail?.target === "T1");
  check(
    "typed-st-intent",
    select?.event === "intent" && typeof select?.context === "object" && select?.context !== null,
    JSON.stringify(select ?? intents.at(-1) ?? null),
  );
  const tags = await query("inspect-tags", {});
  check("four-registrations", Array.isArray(tags?.result?.tags) && tags.result.tags.every(Boolean), JSON.stringify(tags?.result?.tags));
  const chunksBefore = await query("inspect-chunks", {});
  check("entry-loaded-once", chunksBefore?.result?.elementsLoads === 1, JSON.stringify(chunksBefore?.result));

  // --- Lazy st-bpmn-canvas with the order-process fixture: the real engine
  // renders the real process canvas (the font asset diagnostic is expected:
  // font bytes cannot resolve under blob: module URLs).
  const bpmnFixture = JSON.parse(readFileSync(join(root, "..", "..", "packages", "elements", "tests", "fixtures", "bpmn-order-process.json"), "utf8"));
  const bpmnDocument = bpmnFixture?.root?.document ?? bpmnFixture;
  const bpmn = await page.evaluate(
    async ({ envelopes, source }) => window.__editor.edit({ props: { envelopes }, source }),
    { envelopes: { commande: bpmnEnvelope(bpmnDocument) }, source: FIXTURE_BPMN_ISLAND },
  );
  check("bpmn-island-mounted", bpmn?.status === "ok", bpmn?.status ?? "?");
  const bpmnReady = await query("inspect-envelope", { elementId: "commande", envelope: bpmnEnvelope(bpmnDocument) });
  check("bpmn-ready", bpmnReady?.result?.ready === true, JSON.stringify(bpmnReady?.result));
  // The canvas engine loads and imports the process asynchronously after
  // ready: poll for the rendered canvas instead of asserting immediately.
  let bpmnCanvas = await query("inspect-query", { selector: ".djs-container" });
  const canvasDeadline = Date.now() + 20000;
  while ((bpmnCanvas?.result?.count ?? 0) === 0 && Date.now() < canvasDeadline) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    bpmnCanvas = await query("inspect-query", { selector: ".djs-container" });
  }
  check(
    "bpmn-rendered",
    bpmnCanvas?.result?.count === 1 && (bpmnCanvas?.result?.texts?.[0] ?? "").includes("Order"),
    JSON.stringify(bpmnCanvas?.result?.texts),
  );
  const chunksAfter = await query("inspect-chunks", {});
  check("bpmn-entry-still-once", chunksAfter?.result?.elementsLoads === 1, JSON.stringify(chunksAfter?.result));

  // --- Offline distinct edit: no per-edit network, visible change.
  preview.setOffline(true);
  const ledgerBefore = preview.ledger.length;
  const edited = await timed("offline-edit-visible-ms", () =>
    page.evaluate(async (source) => window.__editor.edit({ source }), FIXTURE_BUTTON_BADGE_EDITED),
  );
  const editedText = await query("inspect-query", { selector: "span" });
  preview.setOffline(false);
  check("offline-edit-visible", edited?.status === "ok" && (editedText?.result?.texts ?? []).some((text) => text.includes("modifie")), edited?.status ?? "?");
  check("offline-no-per-edit-network", preview.ledger.length === ledgerBefore, `${preview.ledger.length - ledgerBefore} requests`);

  // --- Latest edit wins, then unmount.
  await page.evaluate(async (source) => window.__editor.edit({ source }), FIXTURE_BUTTON_BADGE);
  await page.evaluate(async (source) => window.__editor.edit({ source }), FIXTURE_BUTTON_BADGE_EDITED);
  const latest = await query("inspect-query", { selector: "span" });
  check("latest-edit-wins", (latest?.result?.texts ?? []).some((text) => text.includes("modifie")), JSON.stringify(latest?.result?.texts));
  await page.evaluate(async () => window.__editor.unmount());
  const emptied = await query("inspect-query", { selector: ".st-button" });
  check("unmount-clears", emptied?.result?.count === 0, String(emptied?.result?.count));

  return { checks, timings };
}

const isMain = process.argv[1]?.endsWith("frame-check.mjs") ?? false;
if (isMain) {
  const { loadPack, createPreview } = await import("./preview-servers.mjs");
  const pack = loadPack();
  const token = "frame-check-token";
  const tenant = "tenant-frame";
  const sessions = new Map();
  sessions.set(token, { allowedDigests: [pack.digest], principal: "editeur", tenant });
  const preview = await createPreview({ pack, sessions, testHooks: true });
  const browser = await launchBrowser();
  const context = await browser.newContext();
  const page = await context.newPage();
  const failures = [];
  try {
    const { checks, timings } = await runFrameChecks({ pack, page, preview, tenant, token });
    for (const item of checks) {
      console.log(`${item.ok ? "ok" : "FAIL"} frame/${item.name}${item.ok || !item.detail ? "" : ` :: ${item.detail}`}`);
      if (!item.ok) failures.push(item.name);
    }
    console.log(`timings ms: ${JSON.stringify(timings)}`);
  } finally {
    await context.close();
    await browser.close();
    preview.close();
  }
  if (failures.length > 0) process.exit(1);
  console.log("frame checks passed");
}
