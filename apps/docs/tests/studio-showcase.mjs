// Exercise the built showcase and verified public pack in one disposable tab.
import assert from "node:assert/strict";
import { openBrowser, visitStudio } from "./studio/browser.mjs";

const url = process.argv[2] ?? process.env.STUDIO_URL;
assert(url, "Pass the local /studio URL");
const { browser, page } = await openBrowser();
const errors = [];
page.on("pageerror", error => { errors.push(error.message); console.error(error); });
page.setDefaultTimeout(16000);
const studio = page.locator(".studio-demo");
const click = name => studio.getByRole("button", { name, exact: true }).first().click();
const viewer = studio.locator(".st-csv");
const canvas = studio.locator(".st-studio__canvas");
try {
  await page.setViewportSize({ width: 1440, height: 960 });
  await visitStudio(page, url);
  await studio.getByText("Candidates · 31").first().waitFor();
  for (const name of ["Svelte", "Vue", "Preact"]) {
    if (name !== "Svelte") {
      const previous = await canvas.elementHandle();
      await click(name);
      await page.waitForFunction(el => !el.isConnected, previous);
      await previous.dispose();
    }
    await canvas.waitFor();
    await click("Reconciliation");
    await studio.getByText("Candidates · 31").first().waitFor();
    await click("Graph");
    await studio.getByText("1983 nodes · 3693 links").first().waitFor();
    await studio.getByPlaceholder("Filter entities").first().fill("Bunny");
    await click("Bunny · Alias");
    await click("View passage");
    await viewer.getByText(/Full source unavailable/).first().waitFor();
    assert.equal(await viewer.locator("blockquote").innerText(), "my old friend Bunny");
    await click("Close source viewer");
    await click("Clear");
    await click("Search");
    await studio.getByText("No search index available.").waitFor();
    await click("Graph");
    console.log(name, "queue, graph, passage and missing-index state passed");
  }
  await visitStudio(page, url + "?node=character_sherlock_holmes");
  await studio.getByText(/Citations · 89/).first().waitFor();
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
