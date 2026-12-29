import { sizes } from "./sizes.mjs";
import { mobile } from "./mobile.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const [name, out, filter = ""] = process.argv.slice(2);
if (filter === "editor" || filter === "editor-smoke") {
  const { editorBrowser } = await import("./editor-browser.mjs");
  await editorBrowser(name, out, filter === "editor" ? "" : "smoke");
  process.exit(0);
}
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const page = await browser.newPage({ hasTouch: true });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", e => { errors.push(e.message); console.error(e); });
  page.on("console", m => { if (m.type() === "error") { errors.push(m.text()); console.error(m.text()); } });
  await page.goto(pathToFileURL(resolve(out, name + ".html")).href);
  await page.waitForFunction(() => !!window.testView);
  const stage = page.locator("main .st-diagramView-stage");
  const toggle = stage.locator('[data-card="runtime"] [data-toggle]');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1040 });
    if (!filter || filter === "actions") {
      await page.evaluate(() => testView.show(0, "bpmn"));
      await page.waitForTimeout(60);
      const hit = toggle.locator("rect.hit");
      const box = await hit.boundingBox();
      assert.ok(Math.min(box.width, box.height) >= 43.99, JSON.stringify(box));
      assert.ok(await page.locator("main button").evaluateAll(buttons => buttons.every(b => b.offsetWidth >= 44 && b.offsetHeight >= 44)));
      if (width === 390) await hit.tap();
      else await hit.click();
      await stage.locator('[data-card="planner"]').waitFor({ state: "detached" });
      for (const key of ["Space", "Enter", "Space"]) {
        assert.ok(await toggle.evaluate(el => el === document.activeElement));
        await page.keyboard.press(key);
        await stage.locator(`[data-card="runtime"] [data-toggle][aria-expanded="${key === "Space"}"]:focus`).waitFor();
      }
      await stage.focus();
      await page.keyboard.press("1");
      const scroll = () => stage.evaluate(el => el.scrollLeft);
      const left = await scroll();
      await page.keyboard.press("ArrowLeft");
      assert.ok(await scroll() < left);
      const frame = await stage.boundingBox();
      const start = await scroll();
      await page.mouse.move(frame.x + 100, frame.y + 100);
      await page.mouse.down();
      await page.mouse.move(frame.x + 160, frame.y + 100, { steps: 4 });
      await page.mouse.up();
      assert.ok(await scroll() < start, "mouse drag to pan");
      await page.keyboard.press("0");
      assert.equal(await scroll(), 0);
      const wheel = ctrlKey => stage.evaluate((el, ctrlKey) => {
        const svg = el.querySelector("svg");
        const before = svg.getScreenCTM().a;
        const event = new WheelEvent("wheel", { ctrlKey, deltaY: -100, bubbles: true, cancelable: true });
        svg.dispatchEvent(event);
        return { prevented: event.defaultPrevented, zoomed: svg.getScreenCTM().a > before };
      }, ctrlKey);
      assert.deepEqual(await wheel(false), { prevented: false, zoomed: false });
      assert.deepEqual(await wheel(true), { prevented: true, zoomed: true });
      await page.keyboard.press("0");
      await page.keyboard.press("+");
      assert.ok(await stage.evaluate(el => el.scrollWidth > el.clientWidth));
      await page.getByRole("button", { name: "Ajuster" }).click();
      assert.equal(await scroll(), 0);
      await stage.locator('[data-card="planner"]').click();
      await stage.locator('[data-card="planner"][aria-current="true"]').waitFor();
      assert.equal(await page.evaluate(() => testView.events.at(-1).join()), "select,planner");
      // Replace the scene with the button held, then keep dragging. The
      // new scene must neither own capture nor follow the previous pointer.
      await stage.press("1");
      await stage.evaluate(el => el.addEventListener("pointerdown", e => { window.dragId = e.pointerId; }, { once: true }));
      await page.mouse.move(frame.x + 160, frame.y + 100);
      await page.mouse.down();
      await page.mouse.move(frame.x + 120, frame.y + 100, { steps: 3 });
      const captured = () => stage.evaluate(el => el.hasPointerCapture(window.dragId));
      assert.ok(await captured());
      await page.evaluate(() => testView.show(3, "atlas"));
      assert.ok(!await captured());
      await stage.press("1");
      const reset = await scroll();
      await page.mouse.move(frame.x + 60, frame.y + 100, { steps: 3 });
      await page.mouse.up();
      assert.equal(await scroll(), reset);
      await stage.press("0");
      await page.evaluate(() => testView.behavior());
      console.log(name, width, "actions passed");
    }
    for (const [mode, i, notation] of [["light", 0, "atlas"], ["dark", 3, "bpmn"]]) {
      if (filter && filter !== String(width) && filter !== mode) continue;
      await page.evaluate(m => { document.documentElement.dataset.colorMode = m; }, mode);
      const count = await page.evaluate(folds => testView.sweep(folds), width === 1440 && mode === "light");
      await page.evaluate(([i, n, name, width]) => {
        document.querySelector("header").textContent = [name, "DiagramView", n, width + " px"].join(" · ");
        return testView.show(i, n);
      }, [i, notation, name, width]);
      await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)));
      await page.screenshot({ path: resolve(out, `${name}-${width}-${mode}.png`), fullPage: true });
      console.log(name, width, mode, count, "SVG comparisons passed");
    }
  }
  if (!filter || filter === "sizes") await sizes(page, name);
  if (!filter || filter === "mobile") await mobile(page, name, out);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
