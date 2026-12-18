// Run against the English showcase and the verified public pack in one disposable CDP tab.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = process.argv[2];
assert(url, "Pass the local /studio URL");
const browser = await chromium.connectOverCDP(process.env.STUDIO_CDP || "http://127.0.0.1:9333");
const page = await browser.contexts()[0].newPage();
const errors = [];
page.on("pageerror", error => { errors.push(error.message); console.error(error); });
page.setDefaultTimeout(16000);
const click = name => page.getByRole("button", { name, exact: true }).first().click();
const viewer = page.locator(".st-csv");
const canvas = page.locator(".st-studio__canvas");
try {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto(url);
  await page.getByText("Candidates · 31").first().waitFor();
  for (const name of ["Svelte", "Vue", "Preact"]) {
    if (name !== "Svelte") {
      const previous = await canvas.elementHandle();
      await click(name);
      await page.waitForFunction(el => !el.isConnected, previous);
      await previous.dispose();
    }
    await canvas.waitFor();
    await click("Reconciliation");
    await page.getByText("Candidates · 31").first().waitFor();
    await click("Graph");
    await page.getByText("1983 nodes · 3693 links").first().waitFor();
    await page.getByPlaceholder("Filter entities").first().fill("Bunny");
    await click("Bunny · Alias");
    await click("View passage");
    await viewer.getByText(/Full source unavailable/).first().waitFor();
    assert.equal(await viewer.locator("blockquote").innerText(), "my old friend Bunny");
    await click("Close source viewer");
    await click("Clear");
    await click("Search");
    await page.getByText("No search index available.").waitFor();
    await click("Graph");
    console.log(name, "queue, graph, passage and missing-index state passed");
  }
  await page.goto(url + "?node=character_sherlock_holmes");
  await page.getByText(/Citations · 89/).first().waitFor();
  await click("View passage");
  const quote = viewer.locator("blockquote");
  const first = await quote.innerText();
  await click("Next citation");
  await page.waitForFunction(text => {
    const next = document.querySelector(".st-csv blockquote")?.innerText;
    return next && next !== text;
  }, first);
  await click("Previous citation");
  await page.waitForFunction(text => document.querySelector(".st-csv blockquote")?.innerText === text, first);
  await page.keyboard.press("Escape");
  await viewer.waitFor({ state: "detached" });
  console.log("Sherlock Holmes thread, previous, next and Escape passed");
  assert.deepEqual(errors, []);
} finally {
  await page.close();
  await browser.close();
}
