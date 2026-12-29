import assert from "node:assert/strict";
import { paintedSizes } from "./painted.js";

export async function sizes(page, name) {
  const main = page.locator("main");
  const stage = main.locator(".st-diagramView-stage");
  const svg = stage.locator(":scope > svg");
  const failures = [];
  const check = (m, context, atMax) => {
    // Atlas is exactly 460 × .62 = 285.2. Allow the browser's subpixel grid.
    if (!(m.title > 0 && m.title <= 20.01 && m.width > 0 && m.width <= 285.22 &&
        m.height > 0 && m.height <= 124.02 && (!atMax || m.secondary >= 10.99))) {
      failures.push({ context, ...m });
    }
  };
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: width * 9 / 16 });
    for (const fullscreen of [false, true]) {
      if (fullscreen) await main.evaluate(el => el.requestFullscreen());
      assert.equal(await page.evaluate(() => !!document.fullscreenElement), fullscreen);
      for (const [layout, notation] of await page.evaluate(() => testView.cases)) {
        const context = [width, fullscreen ? "fullscreen" : "window", layout, notation].join(" ");
        await page.evaluate(args => testView.gallery(...args), [layout, notation]);
        check(await svg.evaluate(paintedSizes), context + " fit", false);
        await main.locator('button[aria-label="100 %"]').evaluate(el => el.click());
        const ceiling = await svg.evaluate(paintedSizes);
        check(ceiling, context + " 100%", true);
        await main.locator('button[aria-label="Zoom avant"]').or(main.locator('button').filter({ hasText: /^\+$/ })).first().evaluate(el => el.click());
        await stage.evaluate(el => {
          for (const key of ["1", "+", "="]) el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
          el.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, deltaY: -1200, bubbles: true, cancelable: true }));
        });
        const after = await svg.evaluate(paintedSizes);
        check(after, context + " zoom", true);
        assert.equal(after.title, ceiling.title, context);
        if (!fullscreen && width === 1440) console.log("paint", name, layout, notation, JSON.stringify(ceiling));
      }
      if (fullscreen) await page.evaluate(() => document.exitFullscreen());
    }
  }
  assert.deepEqual(failures, []);
  console.log(name, "painted sizes passed in window and fullscreen at 1440 and 1920");
}
