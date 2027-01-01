import assert from "node:assert/strict";
import { HOVER_INTENT_DWELL_MS } from "@sentropic/graph/scene";

// The symmetric fixture places Alpha at the centre, with Gamma disconnected.
// Hover reveals a tooltip immediately, then dims the unrelated node on dwell.
export async function checkHover(page) {
  const canvas = page.locator(".st-studio__canvas");
  const tooltip = page.locator(".st-studio__tooltip");
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 60_000));
  try {
    const { x, y, width, height } = await canvas.boundingBox();
    await canvas.evaluate(c => { window.beforeHover = c.toDataURL(); });
    const unchanged = () => canvas.evaluate(c => c.toDataURL() === window.beforeHover);
    await page.mouse.move(x + width / 2, y + height / 2);
    assert.equal(await tooltip.isVisible(), true);
    const tooltipText = await tooltip.textContent();
    assert(tooltipText.includes("Alpha"), tooltipText);
    assert(tooltipText.includes("Point"), tooltipText);
    assert(/Degree: 1|Degré: 1/.test(tooltipText), tooltipText);
    await page.clock.runFor(HOVER_INTENT_DWELL_MS - 1);
    assert(await unchanged(), "canvas dimmed before hover dwell");
    await page.clock.runFor(1);
    assert(!await unchanged(), "hover dwell did not repaint the canvas");
    await page.mouse.move(1, 1);
    assert.equal(await tooltip.isVisible(), false);
    await page.clock.runFor(HOVER_INTENT_DWELL_MS);
    assert(await unchanged(), "leaving the canvas did not restore its style");
  } finally {
    await page.clock.resume();
  }
}
