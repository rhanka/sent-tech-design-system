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
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ["--no-sandbox", "--no-zygote", "--single-process"],
});

try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } });
  for (const [name, { document, labels }] of Object.entries(atlases)) {
    const file = resolve(dir, name + ".html");
    await writeFile(file, api.build(document));
    for (const width of [320, 360, 390, 393, 412, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(pathToFileURL(file).href);
      await page.locator(figure + '[data-view-all="true"]').waitFor();
      await page.locator(label).first().waitFor();
      await page.evaluate(async () => { await document.fonts.ready; });
      const result = await page.locator(figure).evaluate(fig => {
        const rect = el => el.getBoundingClientRect().toJSON();
        const list = [...fig.querySelectorAll("[data-scene-label]")].map(el => ({
          lines: [...el.querySelectorAll(":scope > span")].map(span => span.textContent),
          box: el.style.cssText,
          rect: rect(el),
          spans: [...el.querySelectorAll(":scope > span")].map(rect),
          wrap: getComputedStyle(el).overflowWrap,
          whiteSpace: getComputedStyle(el).whiteSpace,
        }));
        return {
          labels: list,
          zoom: Number(fig.dataset.zoom),
          nodes: [...fig.querySelectorAll("[data-scene-occurrence]")].map(el => [el.dataset.sceneOccurrence, el.style.cssText]),
          routes: [...fig.querySelectorAll("svg path[data-scene-edge]")].map(el => el.getAttribute("d")),
        };
      });
      measurements[name + "-" + width] = result;
      const expected = labels.toSorted();
      const actual = result.labels.map(x => x.lines.join(" ")).toSorted();
      if (JSON.stringify(expected) !== JSON.stringify(actual)) {
        failures.push(name + " " + width + " @ " + result.zoom + ": " + actual.join(" | "));
      }
      for (const { rect, spans } of result.labels) {
        if (spans.some(span => span.width > rect.width + 0.25)) failures.push(name + " " + width + ": text exceeds label box");
      }
    }
  }
} finally {
  await browser.close();
  await writeFile(resolve(dir, "measurements.json"), JSON.stringify(measurements, null, 2));
}
assert.deepEqual(failures, []);
