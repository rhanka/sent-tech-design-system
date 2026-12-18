// Run with a served /studio build and an output directory outside the repository.
import { openBrowser, visitStudio } from "./studio/browser.mjs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";

const [out = process.env.STUDIO_COMPARE_DIR, studio = process.env.STUDIO_URL] = process.argv.slice(2);
assert(out && studio, "Pass output directory and local /studio URL");
await mkdir(out, { recursive: true });
const { browser, page } = await openBrowser();
page.setDefaultTimeout(14000);
const errors = [];
page.on("pageerror", error => { errors.push(error.message); console.error(error); });
const desktop = { width: 1440, height: 960 };
const mobile = { width: 390, height: 844 };
const button = hasText => page.locator("button").filter({ hasText }).first();
const ds = name => page.locator(".studio-demo").getByRole("button", { name, exact: true }).first();
const settle = async () => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(680);
};
async function compare(live, mode) {
  const side = live ? "live" : "ds";
  await page.setViewportSize(desktop);
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  if (live) await page.goto("https://mystery-saga.sent-tech.ca/studio/index.html",
    { waitUntil: "domcontentloaded", timeout: 60000 });
  else await visitStudio(page, studio + "?view=graph");
  await page.locator("canvas").first().waitFor();
  if (!live) await page.evaluate(value => { document.documentElement.dataset.colorMode = value; }, mode);
  const graph = page.locator("canvas").first();
  async function capture(view, focus) {
    for (const viewport of [desktop, mobile]) {
      await page.setViewportSize(viewport);
      await page.mouse.move(1, 1);
      await settle();
      if (viewport === mobile) {
        if (live && focus) {
          await focus.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
        } else if (!live && view === "inspector") {
          await ds("Selection · 1").click();
        }
        await settle();
      }
      if (view === "graph" || view === "reconciliation") {
        console.log("Paint", await page.locator("canvas").evaluateAll(nodes => nodes.map(c => {
          const ctx = c.getContext("2d");
          if (!ctx || !c.width || !c.height) return [c.width, c.height, null];
          const img = ctx.getImageData(0, 0, c.width, c.height);
          return [c.width, c.height, new Set(new Uint32Array(img.data.buffer)).size];
        })));
      }
      const file = [side, view, viewport.width, mode].join("-") + ".png";
      console.log(file, await page.evaluate(() => [
        document.documentElement.dataset.colorMode, getComputedStyle(document.body).backgroundColor, scrollY,
      ]));
      await page.screenshot({ path: join(out, file), scale: "css", animations: "disabled" });
    }
    if (!live && view === "inspector") await page.keyboard.press("Escape");
    await page.setViewportSize(desktop);
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle();
  }
  await settle();
  assert.match(await page.locator("body").innerText(), /1983 nodes/);
  await capture("graph", graph);
  await (live ? button("Search") : ds("Search")).click();
  await page.getByText(/No search index/i).first().waitFor();
  await capture("search", page.getByText(/No search index/i).first());
  await (live ? button("Entity reconciliation") : ds("Reconciliation")).click();
  await page.getByText(/Billy \(Page Boy\)/).filter({ visible: true }).first().waitFor();
  await capture("reconciliation", graph);
  await (live ? button("Knowledge graph") : ds("Graph")).click();
  await graph.waitFor();
  if (live) {
    await page.locator("input[type=search]").first().fill("Bunny");
    await button(/^Entities/).click();
    if (!await page.getByText("Bunny", { exact: true }).count()) {
      await page.locator("button").filter({ hasText: /^Alias/ }).last().click();
    }
    await page.getByText("Bunny", { exact: true }).first().click();
  } else {
    await page.getByPlaceholder("Filter entities").first().fill("Bunny");
    await ds("Bunny · Alias").click();
  }
  const references = page.getByRole("button", { name: /^Citations/ }).last();
  await references.waitFor();
  await capture("inspector", references);
  if (live) {
    await references.click();
    await page.locator("button").filter({ hasText: "corpus/raffles" }).last().click();
    await page.getByRole("button", { name: /Voir la source/ }).first().click();
  } else await ds("View passage").click();
  const frame = page.locator(".csv,.st-csv").first();
  await frame.waitFor();
  await capture("citations", frame);
}

try {
  await page.goto("http://mystery-saga.sent-tech.ca/", { waitUntil: "domcontentloaded", timeout: 60000 });
  for (const mode of ["light", "dark"]) {
    for (const live of [true, false]) await compare(live, mode);
  }
  assert.deepEqual(errors, []);
} finally {
  await page.close();
  await browser.close();
}
