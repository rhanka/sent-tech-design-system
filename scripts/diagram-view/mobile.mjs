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
    subtitles: range('[data-slot="subtitle"]'), numbers: range('[data-slot="marker"]'),
    text: range("[data-card] text"), labels: range("[data-label] text"),
  };
}

export async function mobile(page, name, out) {
  const stage = page.locator("main .st-diagramView-stage");
  const flat = () => page.evaluate(() => testView.flat());
  const geometry = () => stage.evaluate(el => ["receive", "send"].map(id =>
    el.querySelector(`[data-card="${id}"]`).getAttribute("transform")));
  await page.setViewportSize({ width: 1440, height: 1040 });
  await page.evaluate(() => { document.documentElement.dataset.colorMode = "light"; });
  // A small drawing stays at actual size, including after manual zoom.
  await page.evaluate(() => testView.small());
  const scale = () => stage.evaluate(el => el.querySelector("svg").getScreenCTM().a);
  const ceiling = await scale();
  assert.ok(ceiling < 1 && ceiling > 0);
  await stage.press("+");
  assert.equal(await scale(), ceiling);
  await stage.press("0");
  assert.equal(await scale(), ceiling);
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
  await stage.evaluate(el => { el.style.width = "361px"; });
  await page.waitForFunction(() => document.querySelector("main svg").viewBox.baseVal.width === 361);
  await stage.evaluate(el => { el.style.width = ""; });
  await page.waitForFunction(value => document.querySelector('main [data-card="send"]').getAttribute("transform") === value, wide[1]);
  assert.deepEqual(await geometry(), wide);

  for (const width of [1440, 412, 390]) {
    await page.setViewportSize({ width, height: 1040 });
    await page.evaluate(size => { document.querySelector("header").textContent = "Atlas · " + size + " px"; }, width);
    await flat();
    assert.equal(await stacked(), width < 600);
    const sizes = await page.evaluate(metrics);
    const cards = await stage.locator("[data-card]").evaluateAll(nodes => nodes.map(node => {
      const { x, y, width, height } = node.querySelector("rect").getBoundingClientRect();
      const inside = [...node.querySelectorAll("text")].every(text => {
        const r = text.getBoundingClientRect();
        return r.left >= x && r.right <= x + width && r.top >= y && r.bottom <= y + height;
      });
      return { x, y, width, height, inside };
    }));
    assert.equal(cards.length, 6);
    assert.equal(await stage.locator('[data-container="folded"]').count(), 1);
    if (width === 1440) {
      const gaps = await stage.locator("[data-card]").evaluateAll(nodes => nodes.map(node =>
        node.querySelector('[data-slot="title"]').getBoundingClientRect().top -
        node.querySelector('[data-slot="marker"]').getBoundingClientRect().bottom));
      assert.ok(gaps.every(gap => gap > 0), "step numbers above titles " + gaps);
    }
    if (width < 600) {
      assert.deepEqual(sizes.titles, [16, 16]);
      assert.deepEqual(sizes.subtitles, [13, 13]);
      assert.deepEqual(sizes.numbers, [13, 13]);
      for (const [i, card] of cards.entries()) {
        assert.ok(card.inside && Math.abs(card.width - sizes.stage) <= 1, JSON.stringify(card));
        assert.ok(card.height + 1 >= 72);
        if (i) assert.equal(card.y - cards[i - 1].y - cards[i - 1].height - 1, 28);
      }
      assert.ok(await stage.evaluate(el => el.scrollHeight <= el.clientHeight), "capture shows all steps");
      sizes.heights = cards.map(card => card.height + 1);
    }
    console.log(name, width, "steps", JSON.stringify(sizes));
    await page.mouse.move(1, 1);
    await page.evaluate(() => {
      document.activeElement?.blur();
      return Promise.all(document.getAnimations().map(a => a.finished));
    });
    await page.screenshot({ path: resolve(out, name + "-" + width + "-steps.png"), fullPage: true });
  }

  // The same sequence has an authored Atlas key and automatic ArchiMate layers.
  // Its fit must be independent of disclosure state and legend presence.
  const key = page.locator("main .st-diagramView-legend");
  for (const full of [false, true]) {
    if (full) await page.locator("main").evaluate(el => el.requestFullscreen());
    for (const locale of ["fr", "en"]) for (const notation of ["atlas", "archimate"]) {
      const show = enabled => page.evaluate(args => testView.gallery(...args), ["sequence", notation, locale, enabled]);
      await show(false);
      const bare = await scale();
      await show(true);
      assert.equal(await scale(), bare);
      const summary = key.locator("summary");
      assert.equal((await summary.textContent()).trim(), locale === "fr" ? "Légende" : "Legend");
      assert.ok(await key.locator("text").first().evaluate(el =>
        parseFloat(getComputedStyle(el).fontSize) * el.getScreenCTM().a >= 15.9));
      for (const open of [false, true]) {
        await summary.click();
        assert.equal(await key.evaluate(el => el.open), open);
        assert.equal(await scale(), bare);
      }
    }
    if (full) await page.evaluate(() => document.exitFullscreen());
  }
  console.log(name, "390 px Atlas and ArchiMate legends passed in both languages and window modes");

  // Take all captures before tapping. Chromium can keep a transient tap
  // highlight on the same SVG node across responsive replans.
  for (const width of [1440, 412, 390]) {
    await page.setViewportSize({ width, height: 1040 });
    await flat();
    const toggle = stage.locator('[data-card="prepare"] [data-toggle]');
    await toggle.tap();
    await stage.locator('[data-card="pack"]').waitFor();
    if (width < 600) assert.deepEqual((await page.evaluate(metrics)).titles, [16, 16]);
    await toggle.press("Space");
    await stage.locator('[data-card="pack"]').waitFor({ state: "detached" });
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
