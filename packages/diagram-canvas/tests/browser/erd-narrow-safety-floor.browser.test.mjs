#!/usr/bin/env node
/**
 * ERD L6 browser witness (9:16 phone safety floor & Svelte/Vue parity):
 * Over all 12 narrow combinations (erd-core-4, erd-hub-12, engram:engram-spec@1
 * x 360/390 x Svelte/Vue), asserts:
 * - data-layout-target="narrow"
 * - 1-column restack (every card shares one left coordinate)
 * - camera zoom === 1 and no horizontal overflow
 * - every painted ink pixel inside the frame (left >= -0.5, right <= frameWidth + 0.5)
 * - every painted text (card <text> and pill <span>) >= 10 CSS px
 * - zero bare ellipses ("…") on any field name
 * Also verifies desktop 1440 stays unchanged (layoutTarget = null, zooms unchanged, multi-column).
 *
 * Usage:
 *   CDP=http://127.0.0.1:9333 node packages/diagram-canvas/tests/browser/erd-narrow-safety-floor.browser.test.mjs
 *
 * Port 9222 is never used.
 */
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { createServer } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const CDP = process.env.CDP ?? process.env.ERD_BROWSER_URL ?? "http://127.0.0.1:9333";
if (CDP.includes(":9222")) {
  throw new Error("port 9222 is forbidden; use CDP 9333 only");
}

const SCENES = ["erd-core-4", "erd-hub-12", "engram:engram-spec@1"];
const HOSTS = [
  { name: "svelte", page: "erd-narrow-safety-floor.html" },
  { name: "vue", page: "erd-narrow-safety-floor-vue.html" },
];
const WIDTHS = [360, 390, 412, 430];
const HEIGHT = 844;
const DESKTOP = { width: 1440, height: 900 };
const DESKTOP_EXPECTED_ZOOMS = {
  "erd-core-4": 1,
  "erd-hub-12": 1408 / 2040,
  "engram:engram-spec@1": 1408 / 1736,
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
  const paints = (element) => {
    if (element.closest("defs,[hidden],[data-flow-hit],[data-flow-node],.st-diagramErd-fallback") !== null) return false;
    for (let node = element; node !== null && node !== figure; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return false;
    }
    return true;
  };
  const texts = [];
  for (const element of figure.querySelectorAll("[data-erd-card] text, [data-erd-pill] > span, [data-scene-label] > span")) {
    if (!paints(element)) continue;
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    const px = Number.parseFloat(getComputedStyle(element).fontSize) * zoom;
    if (!Number.isFinite(px)) continue;
    texts.push({ px, tag: element.getAttribute("data-erd-name") !== null ? "erd-name" : element.tagName });
  }
  const painted = [...figure.querySelectorAll("[data-scene-occurrence],[data-erd-card],[data-erd-pill]")]
    .filter(paints)
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0);
  const left = Math.min(...painted.map((box) => box.left));
  const right = Math.max(...painted.map((box) => box.right));
  const cols = new Set([...figure.querySelectorAll("[data-scene-occurrence]")].map((element) => Math.round(element.getBoundingClientRect().left)));
  const bareEllipses = [...figure.querySelectorAll("[data-erd-name]")].filter((node) => node.textContent === "…").length;
  const multiLineFields = [...figure.querySelectorAll("[data-erd-field]")].filter((field) => field.querySelectorAll("[data-erd-name]").length > 1).length;
  texts.sort((a, b) => a.px - b.px);
  return {
    zoom,
    layoutTarget: figure.getAttribute("data-layout-target"),
    frameWidth: frame.width,
    frameHeight: frame.height,
    ink: { left: left - frame.left, right: right - frame.left },
    scrollWidth: viewport.scrollWidth,
    clientWidth: viewport.clientWidth,
    cols: cols.size,
    cards: figure.querySelectorAll("[data-erd-card]").length,
    textMin: texts.length === 0 ? null : Math.round(texts[0].px * 100) / 100,
    textMax: texts.length === 0 ? null : Math.round(texts[texts.length - 1].px * 100) / 100,
    bareEllipses,
    multiLineFields,
  };
}

const browser = await puppeteer.connect({ browserURL: CDP, defaultViewport: null });
let failures = 0;
const check = (ok, label, detail) => {
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail === undefined ? "" : ` — ${detail}`}`);
};

async function measure(host, scene, viewport) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().includes("Failed to load resource")) errors.push(message.text());
  });
  try {
    await page.setViewport({ ...viewport, deviceScaleFactor: 1, isMobile: viewport.width < 800, hasTouch: viewport.width < 800 });
    await page.goto(
      `http://127.0.0.1:${port}/packages/diagram-canvas/tests/browser/${host.page}?scene=${encodeURIComponent(scene)}`,
      { timeout: 120_000 },
    );
    try {
      await page.waitForFunction(() => {
        const figure = document.querySelector("figure.st-diagramSceneFigure");
        return figure !== null && !figure.hasAttribute("data-scene-layout-pending")
          && figure.querySelector("[data-erd-card]") !== null;
      }, { timeout: 120_000 });
    } catch (waitError) {
      throw new Error(`timeout waiting for ${host.name} ${scene} @${viewport.width} (errors: ${errors.join(" | ") || "none"}): ${waitError instanceof Error ? waitError.message : String(waitError)}`);
    }
    await page.evaluate(() => document.fonts.ready);
    await new Promise((resolve) => setTimeout(resolve, 600));
    const painted = await page.evaluate(readFigure);
    return { painted, errors };
  } finally {
    await page.close();
  }
}

try {
  for (const host of HOSTS) {
    for (const scene of SCENES) {
      for (const width of WIDTHS) {
        const { painted, errors } = await measure(host, scene, { width, height: HEIGHT });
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
        check(painted.cols === 1, `${label} one column`, String(painted.cols));
        check(Math.abs(painted.zoom - 1) < 1e-6, `${label} zoom fits on width at 1`, String(painted.zoom));
        check(painted.textMin !== null && painted.textMin >= 10 - 1e-6, `${label} text >= 10 CSS px`, String(painted.textMin));
        check(painted.ink.left >= -0.5, `${label} ink left in frame`, painted.ink.left.toFixed(2));
        check(painted.ink.right <= painted.frameWidth + 0.5, `${label} ink right in frame`, `${painted.ink.right.toFixed(2)} / ${painted.frameWidth}`);
        check(painted.scrollWidth <= painted.clientWidth + 1, `${label} no horizontal overflow`, `${painted.scrollWidth}/${painted.clientWidth}`);
        check(painted.bareEllipses === 0, `${label} zero bare ellipses`, String(painted.bareEllipses));
        if (scene === "engram:engram-spec@1") {
          check(painted.multiLineFields > 0, `${label} wrapped field names`, String(painted.multiLineFields));
        }
        check(errors.length === 0, `${label} no page errors`, errors.slice(0, 2).join(" | "));
      }
    }
  }

  for (const scene of SCENES) {
    for (const host of HOSTS) {
      const { painted, errors } = await measure(host, scene, DESKTOP);
      const label = `desktop ${host.name.padEnd(6)} ${scene.padEnd(20)} @1440`;
      const expectedZoom = DESKTOP_EXPECTED_ZOOMS[scene];
      check(painted !== null && painted.layoutTarget === null, `${label} target is null`, String(painted?.layoutTarget));
      check(painted !== null && painted.cols > 1, `${label} multi-column grid`, String(painted?.cols));
      check(painted !== null && Math.abs(painted.zoom - expectedZoom) < 1e-4, `${label} zoom unchanged`, `${painted?.zoom} (expected ${expectedZoom})`);
      check(errors.length === 0, `${label} no page errors`, errors.slice(0, 2).join(" | "));
    }
  }
} finally {
  await browser.disconnect();
  await server.close();
}

console.log(`\n${failures} failures`);
process.exitCode = failures === 0 ? 0 : 1;
