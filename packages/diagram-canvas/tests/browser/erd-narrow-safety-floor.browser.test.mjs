#!/usr/bin/env node
/**
 * ERD L6 browser witness for Svelte and Vue. The panel stack and portrait
 * frame apply below 632 px, including embeds wider than the phone flag.
 * Check the actual camera, visible text sizes, controls and ink boundaries.
 * Run via test:erd-browser with CHROME_BIN or attach with ERD_BROWSER_URL.
 * For this witness alone CDP=http://127.0.0.1:9333 is also supported.
 */
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { createServer } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const CDP = process.env.CDP ?? process.env.ERD_BROWSER_URL;
if (CDP?.includes(":9222")) {
  throw new Error("port 9222 is forbidden; use CDP 9333 only");
}

const SCENES = ["erd-core-4", "erd-hub-12", "engram:engram-spec@1"];
const HOSTS = [
  { name: "svelte", page: "erd-narrow-safety-floor.html" },
  { name: "vue", page: "erd-narrow-safety-floor-vue.html" },
];
const WIDTHS = [300, 320, 360, 390, 412, 430, 480, 560, 631];
const HEIGHT = 844;
const DESKTOP = { width: 1440, height: 900 };
const DESKTOP_EXPECTED_ZOOMS = {
  "erd-core-4": 32 * .62 / 24,
  "erd-hub-12": 1408 / 2048,
  "engram:engram-spec@1": 460 * .62 / 384,
};

const server = await createServer({
  configFile: false,
  envDir: false,
  root: ROOT,
  cacheDir: fileURLToPath(new URL("../../../../node_modules/.vite-erd-floor", import.meta.url)),
  tsconfig: "tsconfig.base.json",
  plugins: [svelte(), vue()],
  optimizeDeps: { noDiscovery: true, include: ["svelte", "svelte/internal/client", "@lucide/svelte", "vue"] },
  server: { host: "127.0.0.1", port: 0, watch: null },
});
await server.listen();
const port = server.httpServer.address().port;

function readFigure() {
  const figure = document.querySelector("figure.st-diagramSceneFigure");
  if (figure === null) return null;
  const zoom = Number(figure.getAttribute("data-zoom"));
  const viewport = figure.querySelector(".st-diagramSceneFigure-viewport");
  const frame = viewport.getBoundingClientRect();
  const title = figure.querySelector(".st-diagramSceneFigure-title").getBoundingClientRect();
  const controls = figure.querySelector(".st-diagramSceneFigure-controls");
  // The controls container fills the grid track even when its buttons align right.
  const firstButton = controls.querySelector("button").getBoundingClientRect();
  const paints = (element) => {
    if (element.closest("defs,[hidden],[data-flow-hit],[data-flow-node],.st-diagramErd-fallback") !== null) return false;
    for (let node = element; node !== null && node !== figure; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return false;
    }
    return true;
  };
  const texts = [];
  const cardSizes = new Map();
  for (const element of figure.querySelectorAll("[data-erd-card] text, [data-erd-pill] > span, [data-scene-label] > span")) {
    if (!paints(element)) continue;
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    const matrix = element.getScreenCTM?.();
    const px = Number.parseFloat(getComputedStyle(element).fontSize) * (matrix ? Math.hypot(matrix.a, matrix.b) : zoom);
    if (!Number.isFinite(px)) continue;
    if (element.matches("[data-erd-name],[data-erd-type]")) {
      const card = element.closest("[data-erd-card]");
      if (!cardSizes.has(card)) cardSizes.set(card, { names: new Set(), types: new Set() });
      const sizes = cardSizes.get(card);
      (element.hasAttribute("data-erd-name") ? sizes.names : sizes.types).add(px);
    }
    texts.push({ px, body: element.closest("[data-erd-card]") !== null, title: element.hasAttribute("data-erd-title"),
      badge: element.matches("[data-erd-key],[data-erd-nullable]") });
  }
  const painted = [...figure.querySelectorAll("[data-scene-occurrence],[data-erd-card],[data-erd-pill]")]
    .filter(paints)
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0);
  const left = Math.min(...painted.map((box) => box.left));
  const right = Math.max(...painted.map((box) => box.right));
  const cols = new Set([...figure.querySelectorAll("[data-scene-occurrence]")].map((element) => Math.round(element.getBoundingClientRect().left)));
  const bareEllipses = [...figure.querySelectorAll("[data-erd-name]")].filter((node) => node.textContent === "…").length;
  const wrappedNames = [...figure.querySelectorAll("[data-erd-field]")]
    .map(field => [...field.querySelectorAll("[data-erd-name]")].map(line => line.textContent))
    .filter(lines => lines.length > 1);
  texts.sort((a, b) => a.px - b.px);
  return {
    zoom,
    layoutTarget: figure.getAttribute("data-layout-target"),
    stacked: firstButton.top >= title.bottom && Math.abs(firstButton.left - title.left) < 0.5,
    aspect: Number.parseFloat(viewport.style.aspectRatio),
    bodyMin: texts.find(text => text.body)?.px,
    titleMax: Math.max(...texts.filter(t => t.title).map(t => t.px)),
    cardWidth: Math.max(...[...figure.querySelectorAll("[data-erd-card-surface]")].map(el => el.getBoundingClientRect().width)),
    cardSizes: [...cardSizes.values()].map(({ names, types }) => ({ names: [...names], types: [...types] })),
    badgeSizes: [...new Set(texts.filter(text => text.badge).map(text => text.px))],
    frameWidth: frame.width,
    frameHeight: frame.height,
    clientHeight: viewport.clientHeight,
    ink: { left: left - frame.left, right: right - frame.left },
    scrollWidth: viewport.scrollWidth,
    clientWidth: viewport.clientWidth,
    cols: cols.size,
    cards: figure.querySelectorAll("[data-erd-card]").length,
    textMin: texts.length === 0 ? null : Math.round(texts[0].px * 100) / 100,
    textMax: texts.length === 0 ? null : Math.round(texts[texts.length - 1].px * 100) / 100,
    bareEllipses,
    multiLineFields: wrappedNames.length,
    evidenceLines: wrappedNames.find(lines => lines.join("") === "primaryEvidenceFactId"),
  };
}

let browser;
let failures = 0;
const check = (ok, label, detail) => {
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail === undefined ? "" : ` — ${detail}`}`);
};

// Load each host/scene once per device class, then exercise live resizes.
async function* measure(host, scene, viewports) {
  const page = await browser.newPage();
  const errors = [];
  page.on("requestfailed", request => {
    if (request.resourceType() === "script" && request.frame() === page.mainFrame()) errors.push(request.url() + " " + request.failure()?.errorText);
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().includes("Failed to load resource")) errors.push(message.text());
  });
  try {
    for (const viewport of viewports) {
      await page.setViewport({ ...viewport, deviceScaleFactor: 1, isMobile: viewport.width < 800, hasTouch: viewport.width < 800 });
      if (page.url() === "about:blank") {
        await page.goto(
          `http://127.0.0.1:${port}/packages/diagram-canvas/tests/browser/${host.page}?scene=${encodeURIComponent(scene)}`,
          { timeout: 120_000 },
        );
      }
      // A network interface change during Vite's cold start can abort a
      // module fetch even on loopback. Retry only that failed navigation.
      if (errors.length && errors.every(error => error.endsWith("net::ERR_NETWORK_CHANGED"))) {
        errors.length = 0;
        await page.reload({ timeout: 120_000 });
      }
      if (errors.length) throw new Error(errors.join(" | "));
      // Let the page process the resize first: waitForFunction polls on RAF and
      // can otherwise return before the figure marks its new layout as pending,
      // reading the previous width's layout.
      await page.waitForFunction((width) => window.innerWidth === width, { timeout: 120_000 }, viewport.width);
      // Resize handlers and ResizeObserver run within a frame; two frames guarantee
      // the figure has marked its new layout as pending before we wait for it.
      await page.evaluate(() => new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await page.waitForFunction(() => {
        const figure = document.querySelector("figure.st-diagramSceneFigure");
        return figure !== null && !figure.hasAttribute("data-scene-layout-pending")
          && figure.querySelector("[data-erd-card]") !== null;
      }, { timeout: 120_000 });
      await page.evaluate(() => document.fonts.ready);
      await new Promise((resolve) => setTimeout(resolve, 600));
      yield { width: viewport.width, painted: await page.evaluate(readFigure), errors };
    }
  } finally {
    await page.close();
  }
}

try {
  browser = CDP ? await puppeteer.connect({ browserURL: CDP, defaultViewport: null }) : await puppeteer.launch({
    executablePath: process.env.CHROME_BIN ?? "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  for (const host of HOSTS) {
    for (const scene of SCENES) {
      const viewports = WIDTHS.map(width => ({ width, height: HEIGHT }));
      for await (const { width, painted, errors } of measure(host, scene, viewports)) {
        const label = `${host.name.padEnd(6)} ${scene.padEnd(20)} @${width}`;
        if (painted === null) {
          check(false, label, "no figure");
          continue;
        }
        console.log(
          `${label} zoom=${painted.zoom} target=${painted.layoutTarget} cols=${painted.cols} `
          + `text=${painted.textMin}/${painted.textMax} ink=${painted.ink.left.toFixed(1)}..${painted.ink.right.toFixed(1)}/${painted.frameWidth} `
          + `scroll=${painted.scrollWidth}/${painted.clientWidth} bare=${painted.bareEllipses} multi=${painted.multiLineFields}`,
        );
        check(painted.layoutTarget === "narrow", `${label} narrow layout`, String(painted.layoutTarget));
        check(painted.frameHeight > painted.frameWidth, `${label} portrait frame`, `${painted.frameWidth}x${painted.frameHeight}`);
        check(painted.stacked, `${label} controls stacked below title and left-aligned`);
        check(Math.abs(painted.aspect - 9 / 16) < 1e-6, `${label} 9:16 aspect`, String(painted.aspect));
        const frameHeight = Math.min(painted.frameWidth * 16 / 9, HEIGHT * 0.85);
        check(Math.abs(painted.clientHeight - frameHeight) <= 1, `${label} capped frame height`, String(painted.frameHeight));
        check(painted.cols === 1, `${label} one column`, String(painted.cols));
        const expectedZoom = Math.min(1, (width - 32) / 288);
        check(Math.abs(painted.zoom - expectedZoom) < 1e-6, `${label} planned zoom`, String(painted.zoom));
        check(painted.bodyMin >= 11, `${label} body >= 11 CSS px`, String(painted.bodyMin));
        const matchesSize = (sizes, units) => sizes.length > 0 && sizes.every(px => Math.abs(px - units * expectedZoom) < 1e-4);
        check(painted.cardSizes.length > 0 && painted.cardSizes.every(card => card.names.length === 1),
          `${label} one name size per table including overflow`);
        // The two schema fixtures omit types. The ontology paints them.
        if (scene === "engram:engram-spec@1") {
          const typed = painted.cardSizes.filter(card => card.types.length > 0);
          check(typed.length > 0 && typed.every(({ names, types }) => matchesSize(types, Math.min(12, names[0] / expectedZoom))),
            `${label} secondary types capped at the table's name size`);
        }
        check(matchesSize(painted.badgeSizes, 18), `${label} keys and nullability`, painted.badgeSizes.join(", "));
        check(painted.textMin !== null && painted.textMin >= 11, `${label} text >= 11 CSS px`, String(painted.textMin));
        check(painted.ink.left >= -0.5, `${label} ink left in frame`, painted.ink.left.toFixed(2));
        check(painted.ink.right <= painted.frameWidth + 0.5, `${label} ink right in frame`, `${painted.ink.right.toFixed(2)} / ${painted.frameWidth}`);
        check(painted.scrollWidth <= painted.clientWidth + 1, `${label} no horizontal overflow`, `${painted.scrollWidth}/${painted.clientWidth}`);
        check(painted.bareEllipses === 0, `${label} zero bare ellipses`, String(painted.bareEllipses));
        if (scene === "engram:engram-spec@1") {
          check(painted.evidenceLines?.join("/") === "primary/Evidence/FactId",
            `${label} wrapped field name in decisionDossier`, painted.evidenceLines?.join("/"));
        }
        check(errors.length === 0, `${label} no page errors`, errors.slice(0, 2).join(" | "));
      }
    }
  }

  for (const scene of SCENES) {
    for (const host of HOSTS) {
      for await (const { painted, errors } of measure(host, scene, [DESKTOP])) {
        const label = `desktop ${host.name.padEnd(6)} ${scene.padEnd(20)} @1440`;
        const expectedZoom = DESKTOP_EXPECTED_ZOOMS[scene];
        check(painted !== null && painted.layoutTarget === null, `${label} target is null`, String(painted?.layoutTarget));
        check(painted !== null && painted.cols > 1, `${label} multi-column grid`, String(painted?.cols));
        check(painted !== null && Math.abs(painted.zoom - expectedZoom) < 1e-4, `${label} committed zoom`, `${painted?.zoom} (expected ${expectedZoom})`);
        check(painted?.titleMax > 0 && painted.titleMax <= 20.01, `${label} title`, String(painted?.titleMax));
        check(painted?.cardWidth > 0 && painted.cardWidth <= 285.25, `${label} table width`, String(painted?.cardWidth));
        check(painted?.textMin >= 10.99, `${label} all text`, String(painted?.textMin));
        check(painted?.bodyMin >= 10.99, `${label} fields`, String(painted?.bodyMin));
        check(errors.length === 0, `${label} no page errors`, errors.slice(0, 2).join(" | "));
      }
    }
  }
} finally {
  if (CDP) await browser?.disconnect();
  else await browser?.close();
  await server.close();
}

console.log(`\n${failures} failures`);
process.exitCode = failures === 0 ? 0 : 1;
