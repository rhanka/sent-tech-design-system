import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import puppeteer from "puppeteer-core";
import { build, preview } from "vite";

const root = fileURLToPath(new URL("fixtures/diagram-title/", import.meta.url));
const outDir = await mkdtemp(join(tmpdir(), "st-diagram-title-"));
const config = { root, configFile: false, logLevel: "error", build: { outDir } };
let browser;
let server;
try {
  await build({ ...config, plugins: [svelte()] });
  server = await preview({ ...config, preview: { host: "127.0.0.1" } });
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_BIN ?? "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(server.resolvedUrls.local[0]);

  // The title and toolbar share a row on desktop. At 390 px and in a
  // narrow desktop column, the toolbar must sit below the full-width title.
  for (const [viewportWidth, columnWidth] of [[1440, null], [390, null], [1440, 390]]) {
    await page.setViewport({ width: viewportWidth, height: 900 });
    const figures = await page.evaluate(async (width) => {
      document.querySelector("main").style.maxWidth = width ? `${width}px` : "";
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return [...document.querySelectorAll("figure")].map((figure) => {
        const caption = figure.querySelector("figcaption").getBoundingClientRect();
        const controls = figure.querySelector('[role="group"]').getBoundingClientRect();
        return {
          figureWidth: figure.getBoundingClientRect().width,
          refused: figure.hasAttribute("data-scene-refused"),
          caption: caption.toJSON(),
          controls: controls.toJSON(),
        };
      });
    }, columnWidth);
    assert.deepEqual(pageErrors, []);
    assert.equal(figures.length, 2);
    for (const [index, { figureWidth, refused, caption, controls }] of figures.entries()) {
      const context = `figure ${index + 1} at ${figureWidth}px`;
      assert.equal(refused, false, context);
      if (viewportWidth === 390 || columnWidth !== null) {
        assert.ok(caption.width >= figureWidth - 1, `${context}: caption width ${caption.width}px`);
        assert.ok(caption.bottom <= controls.top, `${context}: controls cover the caption row`);
        assert.ok(controls.right <= caption.right + 1, `${context}: controls overflow the figure`);
      } else {
        assert.ok(caption.right <= controls.left && controls.top < caption.bottom && caption.top < controls.bottom, context);
      }
    }
  }
  console.log("PASS DiagramSceneFigure title and toolbar at wide and narrow widths");
} finally {
  try {
    await browser?.close();
  } finally {
    if (server) await new Promise((resolve) => server.httpServer.close(resolve));
    await rm(outDir, { recursive: true, force: true });
  }
}
