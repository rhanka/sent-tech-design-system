// Run against a served /components/chat-code URL, optionally saving demo captures.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright-core";

const [, , url, output] = process.argv;
assert(url, "Pass the local /components/chat-code URL");
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(10000);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(url).origin });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const mode of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: mode });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1200 });
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.evaluate(mode => document.documentElement.dataset.colorMode = mode, mode);
      const demo = page.locator(width === 390 ? '[data-demo="phone"]' : '[data-demo="desktop"]');
      await demo.locator('[data-tool-call-id="t-test"][data-status="completed"]').waitFor();
      await page.evaluate(() => document.fonts.ready);
      const empty = page.locator('[data-demo="empty"]');
      assert.deepEqual(await empty.locator(".st-codeSnippet__code").allTextContents(),
        ["h2a remote enrol --confirm enrol", "h2a remote up --confirm up"]);
      assert.equal(await empty.locator(".st-copyButton").count(), 2);
      assert.equal(await demo.locator(".st-chatPermission__actions button").count(), 3);
      const terminal = demo.locator(".st-chatTerminal").first();
      assert.equal(await terminal.evaluate(node => {
        const style = getComputedStyle(node);
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = style.backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return a === 255 && Math.max(r, g, b) < 128;
      }), true, "The terminal should stay dark");
      if (width === 390) {
        assert.equal(await demo.locator(".st-chatCodeWorkspace").getAttribute("data-pane-open"), "false");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "page overflow");
        assert.equal(await demo.locator(".st-chatThread").evaluate(el => el.scrollWidth <= el.clientWidth), true);
        const expand = terminal.locator("button[aria-expanded]");
        await expand.click();
        for (const selector of [".st-codeSnippet[data-language='ts']", ".st-chatTerminal__output"]) {
          const scrollable = await demo.locator(selector).first().evaluate(el =>
            el.scrollWidth > el.clientWidth && ["auto", "scroll"].includes(getComputedStyle(el).overflowX));
          assert(scrollable, selector + " should scroll internally");
        }
        await expand.click();
      }
      if (output) {
        const capture = async (node, name) => {
          await node.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
          await node.screenshot({ path: join(output, name + "-" + width + "-" + mode + ".png") });
        };
        await capture(demo, width === 390 ? "phone" : "desktop");
        await capture(empty, "empty");
      }
      for (const step of await empty.locator(".step").all()) {
        await step.locator(".st-copyButton").click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await step.locator("code").innerText());
      }
      const toggle = demo.locator('[data-tool-call-id="t-edit"] button[aria-expanded]');
      await toggle.click();
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "expanded tool overflow");
      await demo.getByRole("button", { name: "Arrêter tout le contrôle à distance" }).click();
      assert(await demo.locator("textarea").isDisabled());
      assert(await demo.locator("[data-choice]").first().isDisabled());
      console.log(width, mode, "passed");
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
