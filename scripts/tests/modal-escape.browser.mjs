// After building Angular, React and Preact, run with CHROME_BIN pointing to Chromium.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { build } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";

const entry = fileURLToPath(new URL("../fixtures/modal-escape/entry.js", import.meta.url));
const result = await build({
  configFile: false, envDir: false, publicDir: false,
  plugins: [svelte({ configFile: false, emitCss: false }), vue()],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: { write: false, lib: { entry, name: "tests", formats: ["iife"] } },
});
const source = [result].flat()[0].output.find(file => file.isEntry).code;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, args: ["--no-sandbox"] });
try {
  for (const framework of ["Angular", "Svelte", "Vue", "React", "Preact"]) {
    for (const drawer of [false, true]) {
      for (const [trigger, item, moveFocus] of [
        [".st-overflowMenu__trigger", "[role=menuitem]", true],
        [".st-overflowMenu__trigger", "[role=menuitem]", false],
        [null, null, false],
        ["#options", ".st-menuPopover button", true],
        ["#details", ".st-popover button", true],
      ]) {
        const page = await browser.newPage();
        page.setDefaultTimeout(5000);
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.setContent("<main></main>");
        await page.addScriptTag({ content: source });
        await page.evaluate((name, drawer) => window.tests.show(name, drawer), framework, drawer);
        const panel = '[aria-modal="true"]';
        await page.waitForSelector(panel);
        assert.ok(await page.$('button[aria-label="Disabled"]:disabled:not([href])'));
        assert.ok(await page.$('a[aria-label="Enabled"][href="#right"]:not([disabled])'));
        await page.waitForFunction(() => document.activeElement.matches(".st-modal__close,.st-drawer__close"));
        console.log(framework, drawer ? "Drawer" : "Modal", trigger ?? "direct", moveFocus ? "item" : trigger ? "trigger" : "document");
        if (!trigger) {
          // Initially open panels also receive shortcuts sent directly to document.
          const consumed = await page.evaluate(() =>
            !document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
          assert.equal(consumed, true);
          await page.waitForSelector(panel, { hidden: true });
          assert.deepEqual(errors, []);
          await page.close();
          continue;
        }
        await page.click(trigger);
        await page.waitForSelector(item);
        await page.focus(moveFocus ? item : trigger);
        await page.keyboard.press("Escape");
        await page.waitForSelector(item, { hidden: true });
        assert.ok(await page.$(panel), "first Escape must leave the panel open");
        assert.equal(await page.evaluate(selector => document.activeElement.matches(selector), trigger), true);
        await page.keyboard.press("Escape");
        await page.waitForSelector(panel, { hidden: true });
        assert.deepEqual(errors, []);
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
