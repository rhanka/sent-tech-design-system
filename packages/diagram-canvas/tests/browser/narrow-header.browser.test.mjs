/**
 * Rendered header geometry for `DiagramSceneFigure` on phones
 * (hf-narrow Fix-2, P2-1; guards P1-2, the CSS cascade defect).
 *
 * jsdom has no layout, so the previous header test could only check DOM
 * order and CSS source text — it could not see the title squeezed beside
 * the controls when the base `grid-column` rules defeated the media query.
 * This witness mounts the real Svelte and Vue hosts on the composed
 * website scene in Chromium and asserts, at each viewport width:
 *
 * - 360 / 390 / 414 / 480 px: `data-layout-target="narrow"` (the single
 *   NARROW_MAX_WIDTH threshold, P1-1), the title row sits strictly above
 *   the controls row, and the title is at least 90 % of the header width.
 * - 520 px: no narrow layout target (above 480), but still below 600 px,
 *   so the header must stack the same way — this is the P1-2 case.
 * - 900 px: wide header, title and controls share the first row.
 *
 * Run after building diagram-canvas:
 *   CHROME_BIN=/snap/bin/chromium node packages/diagram-canvas/tests/browser/narrow-header.browser.test.mjs
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { createServer } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";

const PHONE_WIDTHS = [360, 390, 414, 480];
const HEADER_ONLY_WIDTH = 520;
const WIDE_WIDTH = 900;

const server = await createServer({
  configFile: false, envDir: false,
  root: fileURLToPath(new URL("../../../../", import.meta.url)),
  plugins: [svelte(), vue()],
  optimizeDeps: { noDiscovery: true, include: ["svelte", "svelte/internal/client", "vue", "@lucide/svelte"] },
  server: { host: "127.0.0.1", port: 0 },
});
let browser;
let profile;
try {
  await server.listen();
  const address = server.httpServer.address();
  profile = mkdtempSync(path.join(tmpdir(), "narrow-header-chrome-profile-"));
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, userDataDir: profile, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  for (const host of ["svelte", "vue"]) {
    for (const width of [...PHONE_WIDTHS, HEADER_ONLY_WIDTH, WIDE_WIDTH]) {
      const page = await browser.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
      await page.setViewport({ width, height: 844, isMobile: width < 600, hasTouch: width < 600 });
      await page.goto(`http://127.0.0.1:${address.port}/packages/diagram-canvas/tests/browser/narrow-header.html?host=${host}`, { timeout: 180_000 });
      try {
        await page.waitForFunction(
          () => {
            const figure = document.querySelector("figure.st-diagramSceneFigure");
            return figure !== null
              && !figure.hasAttribute("data-scene-layout-pending")
              && figure.querySelector("[data-scene-occurrence]") !== null;
          },
          { timeout: 180_000 },
        );
        const geometry = await page.evaluate(() => {
          const figure = document.querySelector("figure.st-diagramSceneFigure");
          const title = figure?.querySelector(".st-diagramSceneFigure-title");
          const controls = figure?.querySelector(".st-diagramSceneFigure-controls");
          const box = (el) => {
            if (el === null || el === undefined) return null;
            const r = el.getBoundingClientRect();
            return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
          };
          return {
            layoutTarget: figure?.getAttribute("data-layout-target") ?? null,
            zoom: figure?.getAttribute("data-zoom") ?? null,
            figure: box(figure),
            title: box(title),
            controls: box(controls),
          };
        });
        assert.notEqual(geometry.title, null, `${host} ${width}: no title`);
        assert.notEqual(geometry.controls, null, `${host} ${width}: no controls`);
        assert.notEqual(geometry.figure, null, `${host} ${width}: no figure`);
        const label = `${host} ${width}px (target=${geometry.layoutTarget}, zoom=${geometry.zoom})`;
        if (PHONE_WIDTHS.includes(width)) {
          assert.equal(geometry.layoutTarget, "narrow", `${label}: narrow layout target`);
        }
        if (width === HEADER_ONLY_WIDTH) {
          assert.notEqual(geometry.layoutTarget, "narrow", `${label}: must not be narrow above 480`);
        }
        if (width < 600) {
          // Title on its own row, strictly above the controls row.
          assert.ok(
            geometry.title.bottom <= geometry.controls.top + 1,
            `${label}: title bottom ${geometry.title.bottom} not above controls top ${geometry.controls.top}`,
          );
          // Title spans (nearly) the whole header width.
          const ratio = geometry.title.width / geometry.figure.width;
          assert.ok(ratio >= 0.9, `${label}: title/figure width ratio ${ratio.toFixed(3)}`);
          console.log(`ok ${label}: title above controls, title width ${Math.round(geometry.title.width)}/${Math.round(geometry.figure.width)} = ${ratio.toFixed(3)}`);
        } else {
          // Wide: title and controls share the first row.
          assert.ok(
            geometry.title.right <= geometry.controls.left + 1,
            `${label}: wide title should sit beside controls`,
          );
          console.log(`ok ${label}: wide shared row, title width ${Math.round(geometry.title.width)}`);
        }
        assert.deepEqual(errors, [], `${host} ${width}: browser errors`);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser?.close();
  await server.close();
  if (profile !== undefined) rmSync(profile, { recursive: true, force: true });
}
console.log("narrow header geometry passed for svelte and vue");
