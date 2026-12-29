/**
 * Chrome witness for the sequence host drawing surface.
 *
 * `sequence@1` is the one family that paints its own SVG into the host's world
 * layer instead of card nodes. jsdom has no layout, so it cannot see the
 * defect this guards: a `position:absolute; inset:0` layer inside an
 * absolutely positioned, auto-sized parent resolves to 0 × 0, and the drawing
 * silently disappears while every attribute test still passes.
 *
 * The page mounts the real Svelte and Vue `DiagramSceneFigure` on a three-
 * lifeline sequence, then this script reads the *used* geometry of the
 * mounted SVG: its client box must be the drawing size (the viewBox), and its
 * lifelines and messages must be painted inside it. The frame the reader sees
 * must hold the whole drawing too — the camera once framed the header row
 * only and clipped every message under it — at reading size on a wide page
 * and scaled down, never cropped, on a phone.
 *
 * Run after building diagram-canvas:
 *   CHROME_BIN=/snap/bin/chromium node packages/diagram-canvas/tests/browser/sequence-host.browser.test.mjs
 */
import { sceneSizes } from "./scene-sizes.mjs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
// The first page pays for the dev server's cold transform of both hosts, so
// navigation and mount waits are generous; the assertions are not timed.
import { createServer } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";

const server = await createServer({
  configFile: false, envDir: false,
  root: fileURLToPath(new URL("../../../../", import.meta.url)),
  plugins: [svelte(), vue()],
  optimizeDeps: { noDiscovery: true, include: [
    "svelte", "svelte/internal/client", "vue", "@lucide/svelte",
    ...(process.argv.includes("--compiled-ports") ? [
      "react", "react-dom/client", "react/jsx-runtime", "react-dom", "lucide-react",
      "preact", "preact/hooks", "preact/jsx-runtime", "preact/compat", "lucide-preact",
      "@angular/core", "@angular/platform-browser", "@angular/compiler", "@angular/common",
    ] : []),
  ] },
  server: { host: "127.0.0.1", port: 0, watch: null },
});
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, args: ["--no-sandbox"] });
  for (const [host, width, height] of [["svelte", 1440, 900], ["vue", 1440, 900], ["svelte", 390, 844], ["vue", 390, 844]]) {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto(`http://127.0.0.1:${address.port}/packages/diagram-canvas/tests/browser/sequence-host.html?host=${host}`, { timeout: 120_000 });
    try {
      await page.waitForFunction(
        () => document.querySelector("[data-sequence-scene] svg.st-diagramSequence") !== null,
        { timeout: 120_000 },
      );
      const surface = await page.evaluate(() => {
        const layer = document.querySelector("[data-sequence-scene]");
        const svg = layer?.querySelector("svg.st-diagramSequence");
        if (layer === null || layer === undefined || svg === null || svg === undefined) return null;
        // The world layer carries the camera transform (translate + zoom), so
        // undo it to read the drawing surface the SVG itself occupies.
        const world = layer.parentElement;
        const transform = world === null ? "none" : getComputedStyle(world).transform;
        const zoom = transform === "none" ? 1 : (transform.match(/matrix\(([^)]+)\)/)?.[1].split(",")[0] ?? 1);
        const scale = Number(zoom);
        const box = svg.getBoundingClientRect();
        const layerBox = layer.getBoundingClientRect();
        const viewBox = (svg.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
        const firstLifeline = svg.querySelector("[data-sequence-lifeline]");
        const frame = layer.closest(".st-diagramSceneFigure-viewport")?.getBoundingClientRect();
        const lastMessage = [...svg.querySelectorAll("[data-sequence-message]")].at(-1)?.getBoundingClientRect();
        const edges = (rect) => rect === undefined ? null : { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
        return {
          frame: edges(frame), painted: edges(box), lastMessage: edges(lastMessage),
          frameScrolls: frame === undefined ? null : getComputedStyle(layer.closest(".st-diagramSceneFigure-viewport")).overflowY,
          zoom: scale,
          box: { width: box.width / scale, height: box.height / scale },
          layer: { width: layerBox.width / scale, height: layerBox.height / scale },
          viewBox: { width: viewBox[2], height: viewBox[3] },
          widthAttribute: Number(svg.getAttribute("width")),
          heightAttribute: Number(svg.getAttribute("height")),
          lifelines: svg.querySelectorAll("[data-sequence-lifeline]").length,
          messages: svg.querySelectorAll("[data-sequence-message]").length,
          stroke: firstLifeline === null ? 0 : parseFloat(getComputedStyle(firstLifeline).strokeWidth),
          dashArray: firstLifeline === null ? null : getComputedStyle(firstLifeline).strokeDasharray,
        };
      });
      assert.notEqual(surface, null, `${host}: no mounted sequence SVG`);
      // The drawing surface is the drawing, not the 0 × 0 of an unsized inset box.
      assert.ok(surface.box.width > 0 && surface.box.height > 0, `${host}: svg surface ${JSON.stringify(surface.box)}`);
      assert.ok(Math.abs(surface.box.width - surface.viewBox.width) <= 1, `${host}: svg width ${surface.box.width} vs viewBox ${surface.viewBox.width}`);
      assert.ok(Math.abs(surface.box.height - surface.viewBox.height) <= 1, `${host}: svg height ${surface.box.height} vs viewBox ${surface.viewBox.height}`);
      // The layer that holds the SVG is the same surface: a zero-sized layer
      // used to swallow the drawing entirely.
      assert.ok(Math.abs(surface.layer.width - surface.viewBox.width) <= 1, `${host}: layer width ${surface.layer.width}`);
      assert.ok(Math.abs(surface.layer.height - surface.viewBox.height) <= 1, `${host}: layer height ${surface.layer.height}`);
      assert.ok(surface.widthAttribute > 0 && surface.heightAttribute > 0, `${host}: intrinsic svg size`);
      assert.equal(surface.lifelines, 3, `${host}: lifelines`);
      assert.equal(surface.messages, 3, `${host}: messages`);
      assert.ok(surface.stroke > 0, `${host}: stroke width ${surface.stroke}`);
      // CSS custom properties must actually resolve in the host, not stay empty.
      assert.ok(/^\d/.test(surface.dashArray ?? ""), `${host}: lifeline dash ${surface.dashArray}`);
      // What the reader sees: the frame holds the whole drawing, down to the
      // last message and the end of the lifelines, with nothing to scroll to.
      assert.notEqual(surface.frame, null, `${host}: no figure frame`);
      for (const [name, rect] of [["drawing", surface.painted], ["last message", surface.lastMessage]]) {
        assert.ok(rect.top >= surface.frame.top - 1 && rect.bottom <= surface.frame.bottom + 1, `${host} ${width}: ${name} ${JSON.stringify(rect)} outside frame ${JSON.stringify(surface.frame)}`);
        assert.ok(rect.left >= surface.frame.left - 1 && rect.right <= surface.frame.right + 1, `${host} ${width}: ${name} ${JSON.stringify(rect)} outside frame ${JSON.stringify(surface.frame)}`);
      }
      assert.equal(surface.frameScrolls, "hidden", `${host} ${width}: frame scrolls vertically`);
      // Reading size on a wide page; scaled down on a phone, above the layout's floor.
      if (width >= surface.viewBox.width) assert.equal(surface.zoom, 1, `${host} ${width}: zoom ${surface.zoom}`);
      else assert.ok(surface.zoom < 1 && surface.zoom >= 0.3, `${host} ${width}: zoom ${surface.zoom}`);
      assert.deepEqual(errors, [], `${host} browser errors`);
      console.log(`ok ${host} ${width}px sequence surface ${Math.round(surface.box.width)}x${Math.round(surface.box.height)} at zoom ${surface.zoom}`);
    } finally {
      await page.close();
    }
  }
  await sceneSizes(browser, `http://127.0.0.1:${address.port}/packages/diagram-canvas/tests/browser/sequence-host.html`);
} finally {
  await browser?.close();
  await server.close();
}
