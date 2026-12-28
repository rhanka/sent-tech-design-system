import assert from "node:assert/strict";
import { resolve } from "node:path";

/** Painted sizes include the outer viewBox and any nested SVG transforms. */
function metrics() {
  const stage = document.querySelector("main .st-diagramView-stage");
  const range = selector => {
    const sizes = [...stage.querySelectorAll(selector)].filter(t => t.textContent.trim()).map(t => {
      const m = t.getScreenCTM();
      return parseFloat(getComputedStyle(t).fontSize) * Math.hypot(m.a, m.b);
    });
    return sizes.length ? [Math.min(...sizes), Math.max(...sizes)].map(n => +n.toFixed(2)) : [];
  };
  return {
    stage: stage.clientWidth, titles: range('[data-card] text[data-slot="title"]'),
    text: range("[data-card] text"), labels: range("[data-label] text"),
  };
}

export async function mobile(page, name, out) {
  const stage = page.locator("main .st-diagramView-stage");
  const flat = (fold = false) => page.evaluate(fold => testView.flat(fold), fold);
  const geometry = () => stage.evaluate(el => ["receive", "send"].map(id =>
    el.querySelector(`[data-card="${id}"]`).getAttribute("transform")));
  await page.setViewportSize({ width: 1440, height: 1040 });
  await page.evaluate(() => { document.documentElement.dataset.colorMode = "light"; });
  await flat();
  const wide = await geometry();
  const stacked = () => stage.evaluate(el => {
    const [a, b] = ["receive", "send"].map(id => el.querySelector(`[data-card="${id}"]`).getBoundingClientRect());
    return b.y >= a.bottom && Math.abs(b.x - a.x) < 1;
  });
  assert.ok(!await stacked());
  // Cross the breakpoint without changing the viewport.
  await stage.evaluate(el => { el.style.width = "412px"; });
  await page.waitForFunction(() => {
    const [a, b] = ["receive", "send"].map(id => document.querySelector(`main [data-card="${id}"]`).getBoundingClientRect());
    return b.y >= a.bottom;
  });
  await stage.evaluate(el => { el.style.width = ""; });
  await page.waitForFunction(value => document.querySelector('main [data-card="send"]').getAttribute("transform") === value, wide[1]);
  assert.deepEqual(await geometry(), wide);

  for (const width of [412, 390]) {
    await page.setViewportSize({ width, height: 1040 });
    await page.evaluate(size => { document.querySelector("header").textContent = "Atlas · " + size + " px"; }, width);
    await flat();
    assert.ok(await stacked());
    const sizes = await page.evaluate(metrics);
    assert.ok(sizes.titles[0] >= 16);
    console.log(name, width, "steps", JSON.stringify(sizes));
    await page.screenshot({ path: resolve(out, name + "-" + width + "-steps.png"), fullPage: true });
    await flat(true);
    const toggle = stage.locator('[data-card="send"] [data-toggle]');
    await toggle.tap();
    await stage.locator('[data-card="pack"]').waitFor({ state: "detached" });
    await toggle.press("Space");
    await stage.locator('[data-card="pack"]').waitFor();
  }

  for (const [i, id] of ["workflow", "dataflow", "lifecycle", "order", "sequence", "tree", "timeline", "class", "erd", "architecture", "file"].entries()) {
    await page.evaluate(i => i === 10 ? testView.file() : testView.show(i, "atlas"), i);
    await page.getByRole("button", { name: "Ajuster" }).click();
    console.log(name, 390, id, JSON.stringify(await page.evaluate(metrics)));
    if (i !== 0) continue;
    for (const lane of ["ui", "runtime", "policy", "tools"]) {
      const hit = stage.locator(`[data-card="${lane}"] [data-toggle] rect.hit`);
      const area = await hit.boundingBox();
      assert.ok(Math.min(area.width, area.height) >= 24);
      // The SVG/stage can clip a centred hit box at the left edge. Test
      // the actual pointer target across a visible 24 by 24 square too.
      const target = await hit.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const stage = el.closest(".st-diagramView-stage").getBoundingClientRect();
        const x = Math.max(stage.left, rect.left), y = Math.max(stage.top, rect.top);
        const toggle = el.closest("[data-toggle]");
        for (let dx = 0.5; dx < 24; dx++) for (let dy = 0.5; dy < 24; dy++)
          if (document.elementFromPoint(x + dx, y + dy)?.closest("[data-toggle]") !== toggle) return false;
        return true;
      });
      assert.ok(target, lane + " effective 24 px target");
      console.log(name, lane, "hit", area.width, area.height);
    }
    const hit = stage.locator('[data-card="runtime"] [data-toggle] rect.hit');
    await hit.tap();
    await stage.locator('[data-card="planner"]').waitFor({ state: "detached" });
    await hit.tap();
    await stage.locator('[data-card="planner"]').waitFor();
  }
}
