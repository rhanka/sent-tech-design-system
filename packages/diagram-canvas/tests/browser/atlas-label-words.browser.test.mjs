import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { build } from "../../../../tools/skills/decision-dossier/assemble.mjs";
import { atlases } from "./atlas-label-fixtures.mjs";

const dir = resolve(process.argv[2]);
await mkdir(dir, { recursive: true });
const api = process.argv[3] ? await import(pathToFileURL(resolve(process.argv[3]))) : { build };
const figure = ".st-diagramSceneFigure";
const label = "[data-scene-label]";
const failures = [];
const measurements = {};
const widths = [320, 360, 390, 393, 412, 1440];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ["--no-sandbox", "--no-zygote", "--single-process"],
});

try {
  const page = await browser.newPage({ offline: true, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const waitForLayout = () => page.locator(figure + '-viewport[aria-busy="false"]').waitFor();
  for (const [name, { document, labels }] of Object.entries(atlases)) {
    const file = resolve(dir, name + ".html");
    await writeFile(file, api.build(document));
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(pathToFileURL(file).href);
      await page.locator(figure + '[data-view-all="true"]').waitFor();
      await page.locator(label).first().waitFor();
      await page.evaluate(async () => { await document.fonts.ready; });
      await waitForLayout();
      const result = await page.locator(figure).evaluate(fig => {
        const rect = el => el.getBoundingClientRect().toJSON();
        const takeRects = selector => [...fig.querySelectorAll(selector)].map(rect);
        const viewport = rect(fig.querySelector(".st-diagramSceneFigure-viewport"));
        const blockers = takeRects('[data-scene-kind="card"], [data-head-for]');
        const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.25
          && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.25;
        const list = [...fig.querySelectorAll("[data-scene-label]")].map(el => ({
          lines: [...el.querySelectorAll(":scope > span")].map(span => span.textContent),
          box: el.style.cssText,
          rect: rect(el),
          spans: [...el.querySelectorAll(":scope > span")].map(rect),
          wrap: getComputedStyle(el).overflowWrap,
          whiteSpace: getComputedStyle(el).whiteSpace,
          onRoute: el.hasAttribute("data-on-route"),
        }));
        const issues = list.flatMap(({ rect, spans, onRoute }, index) => {
          const result = [];
          const zoom = Number(fig.dataset.zoom);
          if (spans.some(span => span.width + 12 * zoom > rect.width + 0.25)) result.push("missing label padding");
          if (!onRoute) result.push("label off route");
          if ([...blockers, ...list.slice(0, index).map(label => label.rect)].some(box => overlaps(rect, box))) result.push("label overlap");
          if (rect.x < viewport.x - 1 || rect.right > viewport.right + 1
            || rect.y < viewport.y - 1 || rect.bottom > viewport.bottom + 1) result.push("label outside fitted drawing");
          return result;
        });
        return {
          labels: list,
          zoom: Number(fig.dataset.zoom),
          nodes: [...fig.querySelectorAll("[data-scene-occurrence]")].map(el => [el.dataset.sceneOccurrence, el.style.cssText]),
          routes: [...fig.querySelectorAll("svg path[data-scene-edge]")].map(el => el.getAttribute("d")),
          issues,
        };
      });
      measurements[name + "-" + width] = result;
      const expected = labels.toSorted();
      const actual = result.labels.map(x => x.lines.join(" ")).toSorted();
      if (JSON.stringify(expected) !== JSON.stringify(actual)) {
        failures.push(name + " " + width + " @ " + result.zoom + ": " + actual.join(" | "));
      }
      failures.push(...result.issues.map(issue => name + " " + width + ": " + issue));
      if (width === 360) {
        await page.locator(figure + "-fullscreen").first().click();
        await page.locator(figure + "[data-fullscreen]").waitFor();
        const zoomIn = page.locator(figure + "-controls button:nth-child(3)");
        for (let step = 0; step < 16 && await zoomIn.isEnabled(); step++) {
          await zoomIn.click();
          await waitForLayout();
        }
        assert.equal(await page.locator(figure).getAttribute("data-zoom-readout"), "100");
        assert.deepEqual(await page.locator(label).evaluateAll(pills =>
          pills.map(pill => [...pill.querySelectorAll(":scope > span")].map(span => span.textContent).join(" ")).sort()), expected);
        await page.locator(figure + "-fullscreen").first().click();
      }
      if (name === "banks") {
        await page.getByRole("button", { name: "Tout replier", exact: true }).click();
        const rows = page.locator("[data-bundle-relation] > div");
        await rows.first().waitFor();
        await waitForLayout();
        assert.deepEqual(await rows.evaluateAll(rows => rows.map(row =>
          [...row.querySelectorAll("span")].map(span => span.textContent).join(" ")).sort()),
        ["cible", "compare", "propose", "recadre"]);
      }
    }
  }
  assert.deepEqual(measurements["small-360"].routes, measurements["small-1440"].routes);
} finally {
  await browser.close();
  await writeFile(resolve(dir, "measurements.json"), JSON.stringify(measurements, null, 2));
}
assert.deepEqual(failures, []);
