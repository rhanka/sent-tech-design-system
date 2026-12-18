// Build the three packages, then run this single-page probe against a CDP browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { compile } from "svelte/compiler";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const bundle = await build({
  stdin: { resolveDir: root, contents: `
    import { mount, unmount } from "svelte";
    import { createApp } from "vue";
    import { render, h } from "preact";
    import { signal } from "@preact/signals";
    import { OntologyStudio as S } from "@sentropic/design-system-svelte/ontology-studio";
    import { OntologyStudio as V } from "@sentropic/design-system-vue/ontology-studio";
    import { OntologyStudio as P } from "@sentropic/design-system-preact/ontology-studio";
    import "@sentropic/design-system-themes/css/sent-tech.css";
    const target = document.querySelector("#app");
    const dataset = { id: "test", label: "Atlas", revision: "1",
      graph: { nodes: [{ id: "a", label: "Alpha", type: "Point", x:0, y:0 },
        { id: "b", label: "Beta", type: "Point", x:30, y:30 }], edges: [{source:"a",target:"b"}] },
      queue: { items: [{ rowId: "q", leftId: "a", rightId: "b", score: 1 }], total: 1 } };
    window.start = name => {
      const props = { dataset, embedded: true };
      if (name === "Svelte") {
        const instance = mount(S, { target, props });
        return () => unmount(instance);
      }
      if (name === "Vue") {
        const app = createApp(V, props);
        app.mount(target);
        return () => app.unmount();
      }
      render(h(P, { ...props, dataset: signal(dataset) }), target);
      return () => render(null, target);
    };
  ` },
  bundle: true, write: false, outdir: "out", format: "esm", platform: "browser",
  define: { "process.env.NODE_ENV": '"production"', __VUE_OPTIONS_API__: "true", __VUE_PROD_DEVTOOLS__: "false" },
  plugins: [{ name: "svelte", setup(b) {
    b.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
      contents: compile(readFileSync(path,"utf8"), { filename: path, css: "injected" }).js.code,
    }));
  } }],
});
const browser = await chromium.connectOverCDP(process.env.STUDIO_CDP || "http://127.0.0.1:9333");
const page = await browser.contexts()[0].newPage();
const errors = [];
page.on("pageerror", error => { errors.push(error.message); console.error(error); });
page.setDefaultTimeout(7000);
try {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.setContent('<html data-st-theme="sent-tech"><body><div id="app" style="height:800px"></div></body></html>');
  await page.evaluate(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind.includes("webgl") ? null : get.call(this, kind, ...args);
    };
  });
  for (const file of bundle.outputFiles) {
    if (file.path.endsWith(".css")) await page.addStyleTag({ content: file.text });
    else await page.addScriptTag({ type: "module", content: file.text });
  }
  await page.waitForFunction(() => typeof window.start === "function");
  await page.emulateMedia({ reducedMotion: "reduce" });
  let baseline;
  for (const name of ["Svelte","Vue","Preact"]) {
    await page.evaluate(name => { window.stopStudio = window.start(name); }, name);
    const controls = () => page.locator(".st-studio").evaluate(root =>
      [...root.querySelectorAll("aside,button,input,h3,[role],canvas")].map(el =>
        [el.localName, el.getAttribute("role"), el.getAttribute("aria-label"),
          el.getAttribute("aria-pressed"), el.getAttribute("aria-expanded"), el.localName === "aside" ? el.textContent.replace(/\s+/g, "") : el.textContent.trim()]));
    await page.locator(".st-studio__canvas").waitFor();
    const ink = () => page.locator(".st-studio__canvas").evaluate(canvas => {
      const { width, height } = canvas;
      const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
      return width > 100 && height > 100 && new Set(new Uint32Array(pixels.buffer)).size > 1;
    });
    assert(await ink(), name + " blank Canvas2D fallback");
    const click = label => page.getByRole("button", { name: label, exact: true }).click();
    const host = page.locator(".st-studio__host");
    for (const step of ["switch", "retry", "loss"]) {
      await host.evaluate(el => { window.previousCanvas = el.querySelector(".st-studio__canvas"); });
      if (step === "loss") await page.locator(".st-studio__canvas").dispatchEvent("webglcontextlost");
      else await host.press("Control+Shift+x");
      assert(await page.evaluate(() => !window.previousCanvas.isConnected), name + " stale canvas after " + step);
      assert(await ink(), name + " blank Canvas2D after " + step);
    }
    const structures = [await controls()];
    for (const label of ["Reconciliation", "Search", "Graph"]) {
      await page.getByRole("button", { name: label, exact: true }).click();
      await page.waitForTimeout(80);
      structures.push(await controls());
    }
    await page.getByPlaceholder("Filter entities").fill("Alpha");
    await click("Alpha · Point");
    await page.getByText("Relations · 1", { exact: false }).first().waitFor();
    structures.push(await controls());
    await click("Graph settings");
    for (const layout of ["Radial", "Grid", "Layers", "Metro", "Force"]) {
      await click(layout);
      await page.waitForTimeout(100);
      assert(await ink(), name + " empty " + layout);
    }
    await click("Graph settings");
    await page.evaluate(() => window.stopStudio());
    assert.equal(await page.locator("canvas").count(), 0);
    assert.deepEqual(errors, []);
    baseline ??= structures;
    assert.deepEqual(structures, baseline);
    console.log(name, structures.map(s => s.length), "Canvas2D + DOM/ARIA passed");
  }
} finally {
  await page.close();
  await browser.close();
}
