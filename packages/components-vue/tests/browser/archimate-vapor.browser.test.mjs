/**
 * Real Chromium packed-Vapor witness for archimate@2 in `@sentropic/design-system-vue/vapor`.
 *
 * Chrome comes from `CDP_URL` when set, else from a self-launched `CHROME_BIN`
 * (the CI mode, like the sibling browser witnesses), else from an existing CDP
 * endpoint at the default `http://127.0.0.1:9333`. Mounts the compiled
 * `dist/vapor/index.js` + `dist/styles.css` without interop, and verifies:
 * - real SVG namespace & non-zero painted bounding boxes for Sparx cards/zones/shafts/heads;
 * - browser-level ArchiMate camera scale bounds (measured display ceiling);
 * - the ghost button occupies the upper-right slot clear of the painted tab;
 * - real pointer click on the ghost icon folds and expands a zone with single `foldChange`;
 * - reactive scene replacement (`organization` -> `cross-layer-relationships`) updates SVG notation cleanly.
 */
import { ARCHIMATE_MAX_DISPLAY_SCALE } from "@sentropic/diagram-canvas";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { createServer } from "vite";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const fixtureDir = join(repoRoot, "packages/diagram-canvas/tests/fixtures/archimate-sparx");
const cdpUrl = process.env.CDP_URL ?? "http://127.0.0.1:9333";

function loadFixture(name) {
  const raw = JSON.parse(readFileSync(join(fixtureDir, `${name}.scene.json`), "utf8"));
  const presExt = raw.scene.extensions.find((ext) => ext.namespace === "sentropic:diagram-presentation");
  const parsed = presExt ? JSON.parse(presExt.source) : {};
  const relations = raw.scene.relations ?? {};
  const parents = new Set(
    Object.values(relations)
      .filter((rel) => rel.type === "groupingContainment")
      .map((rel) => rel.endpoints.find((ep) => ep.role === "parent")?.target)
      .filter(Boolean),
  );
  const entities = Object.fromEntries(
    Object.entries(parsed.entities ?? {}).map(([entityId, cfg]) => [
      entityId.replace(/^entity:/, "occurrence:e."),
      { form: parents.has(entityId) ? "container" : "card", anatomy: "v2", text: cfg.text ?? {} },
    ]),
  );
  return {
    title: raw.title,
    document: raw.scene,
    presentation: {
      contractPin: {
        contractId: "sentropic:diagram-presentation",
        version: "2.0.0",
        digest: "sha256:0000000000000000000000000000000000000000000000000000000000000000",
      },
      entities,
      legends: {},
      categoryTokens: [],
    },
  };
}

const fixtures = {
  organization: loadFixture("organization"),
  crossLayer: loadFixture("cross-layer-relationships"),
};

const harnessPlugin = {
  name: "archimate-vapor-harness",
  resolveId(id) {
    if (id === "/@archimate-fixtures") return "\0archimate-fixtures";
    if (id === "/@archimate-entry.js") return "\0archimate-entry.js";
    return undefined;
  },
  load(id) {
    if (id === "\0archimate-fixtures") {
      return `export const fixtures = ${JSON.stringify(fixtures)};`;
    }
    if (id === "\0archimate-entry.js") {
      return `
        import { createVaporApp, nextTick, shallowRef } from "vue";
        import { DiagramSceneFigure } from "/packages/components-vue/dist/vapor/index.js";
        import "/packages/components-vue/dist/styles.css";
        import { ARCHIMATE_SCENE_METRICS } from "/packages/diagram-canvas/dist/index.js";
        import { shippedSceneBindings, shippedSceneRegistry } from "/packages/diagram-canvas/dist/presentation/diagramSceneModel.js";
        import { fixtures } from "/@archimate-fixtures";

        const active = shallowRef(fixtures.organization);
        const foldEvents = [];
        const selectEvents = [];
        const root = document.getElementById("app");
        const app = createVaporApp(DiagramSceneFigure, {
          document: () => active.value.document,
          presentation: () => active.value.presentation,
          registry: () => shippedSceneRegistry,
          bindings: () => shippedSceneBindings,
          metrics: () => ARCHIMATE_SCENE_METRICS,
          targetWidth: () => 1200,
          label: () => active.value.title,
          onFoldChange: () => (_collapsed, change) => foldEvents.push(change),
          onSelect: () => (event) => selectEvents.push(event),
        });
        const vm = app.mount(root);
        window.__harness = {
          vm,
          foldEvents,
          selectEvents,
          async switchScene(key) {
            active.value = fixtures[key];
            await nextTick();
            await nextTick();
          },
        };
        window.__ready = true;
      `;
    }
    return undefined;
  },
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url === "/" || req.url === "/index.html") {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(`<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:0;padding:16px;font-family:Inter,system-ui,sans-serif;}</style></head><body><div id="app" style="width:1200px"></div><script type="module" src="/@archimate-entry.js"></script></body></html>`);
        return;
      }
      next();
    });
  },
};

const server = await createServer({
  root: repoRoot,
  cacheDir: join(tmpdir(), "vite-archimate-vapor-browser-test"),
  configFile: false,
  envFile: false,
  logLevel: "error",
  optimizeDeps: { noDiscovery: true },
  server: { host: "127.0.0.1", port: 0, fs: { allow: [repoRoot, resolve(repoRoot, "../..")] } },
  resolve: {
    alias: {
      vue: resolve(repoRoot, "node_modules/vue/dist/vue.runtime.esm-bundler.js"),
    },
  },
  plugins: [harnessPlugin],
});

let browser;
let page;
let launchedBrowser = false;
try {
  await server.listen();
  const address = server.httpServer.address();
  const url = `http://127.0.0.1:${address.port}/`;

  if (process.env.CDP_URL) {
    browser = await puppeteer.connect({ browserURL: cdpUrl });
  } else if (process.env.CHROME_BIN) {
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, headless: true, args: ["--no-sandbox"] });
    launchedBrowser = true;
  } else {
    browser = await puppeteer.connect({ browserURL: cdpUrl });
  }
  page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  const errors = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });

  await page.goto(url, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => window.__ready === true, { timeout: 15000 });
  await page.waitForSelector("[data-archimate-type]", { timeout: 10000 });

  const initial = await page.evaluate(() => {
    const SVG_NS = "http://www.w3.org/2000/svg";
    const figure = document.querySelector("figure.st-diagramSceneFigure");
    const zoom = Number(figure?.getAttribute("data-zoom"));
    const cam = window.__harness.vm.getCamera();
    const nodes = [...document.querySelectorAll("[data-archimate-type]")];
    const allSvgNs = nodes.every((n) => n.namespaceURI === SVG_NS);
    const nonZeroBoxes = nodes.every((n) => {
      const r = n.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const genericCount = document.querySelectorAll(".st-diagramCard, .st-diagramZone, [data-diagram-icon]").length;
    const toggle = document.querySelector(".st-diagramArchimate-toggle");
    const owner = toggle?.closest("[data-scene-occurrence]");
    const occurrence = owner?.getAttribute("data-scene-occurrence");
    const tabGroup = owner?.querySelector("[data-archimate-tab]");
    const title = tabGroup?.querySelector('[data-archimate-role="title"]');
    // A wide frame can pan past the viewport. Bring its left edge into view first.
    toggle?.scrollIntoView({ block: "nearest", inline: "nearest" });
    const frame = owner?.getBoundingClientRect();
    const toggleBox = toggle?.getBoundingClientRect();
    const titleBox = title?.getBoundingClientRect();
    return {
      zoom,
      cam,
      nodeCount: nodes.length,
      allSvgNs,
      nonZeroBoxes,
      genericCount,
      occurrence,
      minus: !!toggle?.matches("button.st-iconButton--sm.st-iconButton--ghost:has(.lucide-minus)"),
      frame: frame ? { left: frame.left, width: frame.width, top: frame.top } : null,
      toggleBox: toggleBox ? { x: toggleBox.x, y: toggleBox.y, width: toggleBox.width, height: toggleBox.height } : null,
      titleBox: titleBox ? { x: titleBox.x, y: titleBox.y, width: titleBox.width, height: titleBox.height } : null,
      expandedCount: document.querySelectorAll('[data-archimate-zone="expanded"]').length,
    };
  });

  assert.ok(initial.nodeCount > 0, "expected ArchiMate nodes");
  assert.equal(initial.allSvgNs, true, "every ArchiMate node must be in SVG namespace");
  assert.equal(initial.nonZeroBoxes, true, "every ArchiMate node must have non-zero rendered bounds");
  assert.equal(initial.genericCount, 0, "no generic cards or icons may be painted");
  assert.ok(Math.abs(initial.cam.maxZoom - ARCHIMATE_MAX_DISPLAY_SCALE) < 1e-6, `expected maxZoom=${ARCHIMATE_MAX_DISPLAY_SCALE}, got ${initial.cam.maxZoom}`);
  assert.ok(initial.zoom <= ARCHIMATE_MAX_DISPLAY_SCALE + 1e-6, `expected zoom <= ${ARCHIMATE_MAX_DISPLAY_SCALE}, got ${initial.zoom}`);
  assert.ok(initial.minus && initial.frame && initial.toggleBox && initial.titleBox);
  const { frame, toggleBox, titleBox, zoom } = initial;
  assert.ok(titleBox.width > 0 && toggleBox.x + toggleBox.width <= titleBox.x);
  assert.ok(Math.abs(titleBox.x + titleBox.width / 2 - frame.left - frame.width / 2) <= 1.5);
  assert.ok(
    Math.abs(toggleBox.x - frame.left - 8 * zoom) <= 1.5 &&
      Math.abs(toggleBox.y - frame.top - 8 * zoom) <= 1.5 &&
      Math.abs(toggleBox.width - 32 * zoom) <= 1.5 &&
      Math.abs(toggleBox.height - 32 * zoom) <= 1.5,
    `expected a 32px ghost button inset 8px from the top left at zoom ${zoom}, got ${JSON.stringify({ frame, toggleBox })}`,
  );

  // A real pointer click on the minus folds the zone.
  await page.mouse.click(
    initial.toggleBox.x + initial.toggleBox.width / 2,
    initial.toggleBox.y + initial.toggleBox.height / 2,
  );
  await page.waitForFunction(() => document.querySelectorAll('[data-archimate-zone="collapsed"]').length === 1, { timeout: 5000 });

  const afterFold = await page.evaluate(() => ({
    card: !!document.querySelector('[data-archimate-zone="collapsed"][data-archimate-card]'),
    collapsedCount: document.querySelectorAll('[data-archimate-zone="collapsed"]').length,
    expandedCount: document.querySelectorAll('[data-archimate-zone="expanded"]').length,
    foldEvents: window.__harness.foldEvents.slice(),
    toggleBox: (() => {
      const btn = document.querySelector('button.st-diagramArchimate-toggle[aria-expanded="false"]');
      if (!btn?.querySelector(".lucide-plus")) return null;
      btn.scrollIntoView({ block: "nearest", inline: "nearest" });
      const r = btn.getBoundingClientRect();
      return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
    })(),
  }));

  assert.equal(afterFold.collapsedCount, 1);
  assert.ok(afterFold.card, "expected a folded ArchiMate card");
  assert.ok(afterFold.expandedCount < initial.expandedCount);
  assert.equal(afterFold.foldEvents.length, 1);
  assert.deepEqual(afterFold.foldEvents[0], { occurrence: initial.occurrence, collapsed: true });
  assert.ok(afterFold.toggleBox, "expected collapsed toggle button");

  // Click again to expand back.
  await page.mouse.click(
    afterFold.toggleBox.x + afterFold.toggleBox.width / 2,
    afterFold.toggleBox.y + afterFold.toggleBox.height / 2,
  );
  await page.waitForFunction(() => document.querySelectorAll('[data-archimate-zone="collapsed"]').length === 0, { timeout: 5000 });

  // Switch scene reactively to cross-layer-relationships and verify shafts + shared heads in Chrome.
  await page.evaluate(() => window.__harness.switchScene("crossLayer"));
  await page.waitForSelector("[data-archimate-head]", { timeout: 10000 });

  const afterSwitch = await page.evaluate(() => {
    const SVG_NS = "http://www.w3.org/2000/svg";
    const shafts = [...document.querySelectorAll("[data-archimate-relation]")];
    const heads = [...document.querySelectorAll("[data-archimate-head]")];
    const headLayers = document.querySelectorAll("[data-archimate-live-heads]").length;
    const genericHeads = document.querySelectorAll('[data-connector-part="head"]').length;
    const genericNodes = document.querySelectorAll(".st-diagramCard, .st-diagramZone, [data-diagram-icon]").length;
    return {
      shaftCount: shafts.length,
      headCount: heads.length,
      headLayers,
      genericHeads,
      genericNodes,
      allSvgNs: [...shafts, ...heads].every((el) => el.namespaceURI === SVG_NS),
      nonZeroHeads: heads.every((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }),
      cam: window.__harness.vm.getCamera(),
    };
  });

  assert.ok(afterSwitch.shaftCount > 0, "expected ArchiMate shafts after scene switch");
  assert.ok(afterSwitch.headCount > 0, "expected ArchiMate heads after scene switch");
  assert.equal(afterSwitch.headLayers, 1, "expected exactly one head layer");
  assert.equal(afterSwitch.genericHeads, 0, "no generic edge heads");
  assert.equal(afterSwitch.genericNodes, 0, "no generic cards/zones");
  assert.equal(afterSwitch.allSvgNs, true, "all shafts and heads must be in SVG namespace");
  assert.equal(afterSwitch.nonZeroHeads, true, "all heads must paint non-zero bounding boxes");
  assert.ok(Math.abs(afterSwitch.cam.maxZoom - ARCHIMATE_MAX_DISPLAY_SCALE) < 1e-6);
  assert.deepEqual(errors, [], `unexpected browser errors: ${errors.join("; ")}`);

  console.log(
    `PASS archimate-vapor.browser.test: org(${initial.nodeCount} nodes, zoom=${initial.zoom}, ghost @${Math.round(initial.toggleBox.x)},${Math.round(initial.toggleBox.y)} ${Math.round(initial.toggleBox.width)}x${Math.round(initial.toggleBox.height)} vs painted @${Math.round(initial.titleBox.x)},${Math.round(initial.titleBox.y)} ${Math.round(initial.titleBox.width)}x${Math.round(initial.titleBox.height)}), fold/unfold ok, cross-layer(${afterSwitch.shaftCount} shafts, ${afterSwitch.headCount} heads, maxZoom=${afterSwitch.cam.maxZoom})`,
  );
} finally {
  if (page) await page.close().catch(() => {});
  if (browser) {
    if (launchedBrowser) await browser.close().catch(() => {});
    else await browser.disconnect().catch(() => {});
  }
  await server.close();
}
