/**
 * Diagram figure in a real browser: the built Preact package beside the Svelte
 * baseline source, same scenes, same theme, same Chromium.
 *
 * Compared on both legs, at 1440 and 390 CSS px, open and folded, and again
 * after a click on a fold toggle: the painted box of every node, title, toggle,
 * route, head and label, and the camera. Here text is measured with the real
 * fonts and the figure is fitted to a real frame, which jsdom cannot do.
 *
 * Run with:  npm run test:browser:diagram   (after `npm run build`)
 *            `-- 1440` or `-- 390` runs one width
 * Env:       CHROME_BIN, SMOKE_CDP_PORT (default 9333),
 *            DIAGRAM_PREVIEW_DIR (optional PNG destination)
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { buildFixture, ensureBrowser, PageSession, serve, withThemeStylesheet } from "./lib/harness.mjs";

const fixturesDir = fileURLToPath(new URL("./fixtures/", import.meta.url));
const themeCss = resolve(fixturesDir, "../../../../themes/css/sent-tech.css");
const port = Number(process.env.SMOKE_CDP_PORT ?? 9333);
const previews = process.env.DIAGRAM_PREVIEW_DIR;
const TOLERANCE = 0.05;

/** Runs in the page. */
function measure() {
  const selectors = [
    ".st-diagramSceneFigure-viewport", "[data-scene-occurrence]", ".st-diagramCard", ".st-diagramZone",
    ".st-diagramCard-title", ".st-diagramCard-line", ".st-diagramCard-footerLine", "button", "[data-scene-edge]",
    "[data-head-for]", "[data-scene-label]", "[data-scene-legend]", "[data-archimate-live] *", "[data-archimate-live-edge] *",
  ];
  const boxes = selectors.flatMap((selector) => [...document.querySelectorAll(selector)].map((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const { fontSize, color, backgroundColor, borderLeftColor, stroke } = getComputedStyle(element);
    return { selector, box: [x, y, width, height], style: [fontSize, color, backgroundColor, borderLeftColor, stroke].join(" | ") };
  }));
  const figure = document.querySelector("figure");
  return { boxes, zoom: Number(figure.dataset.zoom), pans: document.querySelector("[data-pans]").dataset.pans, refused: figure.dataset.sceneRefused };
}

/** Resolves once the layout and the fold transition are over and the picture stopped moving. */
const settled = `new Promise((done, fail) => {
  const started = performance.now();
  let before, still = 0;
  const look = () => {
    const viewport = document.querySelector(".st-diagramSceneFigure-viewport");
    const now = viewport?.getAttribute("aria-busy") === "false"
      ? [viewport, viewport.querySelector(".st-diagramSceneFigure-world"), ...viewport.querySelectorAll("[data-scene-occurrence], [data-scene-label]")].map(({ style }) => style.cssText).join()
      : undefined;
    still = now !== undefined && now === before ? still + 1 : 0;
    before = now;
    if (still > 8) return done(true);
    if (performance.now() - started > 15000) return fail(new Error("the figure never settled"));
    requestAnimationFrame(look);
  };
  document.fonts.ready.then(look);
})`;

function compare(label, reference, candidate) {
  assert.equal(candidate.refused, undefined, label);
  assert.ok(reference.boxes.length > 10, `${label}: the Svelte figure drew nothing`);
  assert.equal(candidate.boxes.length, reference.boxes.length, `${label}: number of painted elements`);
  assert.equal(candidate.pans, reference.pans, `${label}: scroll`);
  assert.ok(Math.abs(candidate.zoom - reference.zoom) < 1e-6, `${label}: zoom ${candidate.zoom}, Svelte ${reference.zoom}`);
  reference.boxes.forEach((want, index) => {
    const have = candidate.boxes[index];
    const where = `${label}: ${want.selector} #${index}`;
    assert.ok(want.box.every((value, side) => Math.abs(value - have.box[side]) <= TOLERANCE), `${where}: ${have.box}, Svelte ${want.box}`);
    assert.equal(have.style, want.style, where);
  });
}

const work = mkdtempSync(join(tmpdir(), "st-diagram-"));
let chrome;
let server;
let page;
try {
  const build = async (name, plugins) => withThemeStylesheet(
    await buildFixture({ fixturesDir, name, plugins, outDir: join(work, name) }), themeCss);
  const roots = {
    "/preact": await build("diagram-preact", []),
    "/svelte": await build("diagram-svelte", [svelte({ configFile: false })]),
  };
  const site = await serve(roots);
  server = site.server;
  chrome = await ensureBrowser({ port, work });
  page = await PageSession.open(port);

  const show = async (leg, label, query) => {
    await page.send("Page.navigate", { url: `http://127.0.0.1:${site.port}/${leg}/?${query}` });
    for (const deadline = Date.now() + 20000; ;) {
      if (await page.evaluate("document.documentElement?.dataset.ready === '1'").catch(() => false)) break;
      assert.ok(Date.now() < deadline, `${leg} ${label} never mounted: ${page.exceptions.join(" | ")}`);
      await new Promise((done) => setTimeout(done, 25));
    }
    const states = [];
    const read = async (state) => {
      await page.evaluate(settled, { awaitPromise: true });
      states.push(await page.evaluate(`(${measure})()`));
      if (previews === undefined) return;
      mkdirSync(previews, { recursive: true });
      const { data } = await page.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(previews, `${label} ${state} ${leg}.png`.replaceAll(" ", "-")), Buffer.from(data, "base64"));
    };
    await read("mounted");
    await page.evaluate("document.querySelector('.st-diagramSceneFigure-viewport button[aria-expanded]').click()");
    await read("toggled");
    return states;
  };

  for (const [width, height] of [[1440, 900], [390, 844]]) {
    if (process.argv.length > 2 && !process.argv.includes(String(width))) continue;
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    for (const scene of ["fold", "archimate"]) {
      for (const folded of [0, 1]) {
        const label = `${scene} ${width} ${folded ? "folded" : "open"}`;
        const query = `scene=${scene}&folded=${folded}`;
        const reference = await show("svelte", label, query);
        const candidate = await show("preact", label, query);
        reference.forEach((state, index) => compare(`${label}, ${index === 0 ? "mounted" : "after a toggle"}`, state, candidate[index]));
        console.log(`ok ${label}: ${reference.map(({ boxes, zoom }) => `${boxes.length} elements at zoom ${zoom.toFixed(3)}`).join(", then ")}`);
      }
    }
  }
  assert.deepEqual(page.exceptions, []);
  console.log("Diagram parity passed (Preact build vs Svelte baseline)");
} finally {
  await page?.close();
  chrome?.kill("SIGKILL");
  server?.close();
  rmSync(work, { recursive: true, force: true });
}
