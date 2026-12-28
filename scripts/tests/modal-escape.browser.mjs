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

async function checkControls(framework) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setContent("<main></main>");
  await page.addScriptTag({ content: source });
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const outside = () => page.evaluate(() => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  const focused = selector => page.waitForFunction(s => document.activeElement.matches(s), {}, selector);
  const escape = () => page.evaluate(() =>
    !document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));

  console.log(framework, "compact header and native link");
  await page.evaluate(name => window.tests.controls(name), framework);
  const burger = ".st-appHeader__burgerButton";
  await page.waitForSelector(burger);
  assert.doesNotMatch(await page.$eval("header", el => el.textContent), /Desktop/);
  assert.ok(await page.$('a#save[href="#file"][target="_blank"][rel="noreferrer"][download="file.txt"]'));
  assert.equal(await page.$$eval("#save", nodes => nodes.length), 1);
  await page.click(burger);
  await page.waitForSelector(burger + '[aria-expanded="true"]');
  assert.equal(await page.$eval(burger, el => document.getElementById(el.getAttribute("aria-controls")).textContent.trim()), "Pages");
  await page.click(".st-appHeader__scrim");
  await page.waitForSelector(".st-appHeader__drawer", { hidden: true });

  console.log(framework, "accordion outside and inside site mode");
  const legacy = ".st-identityMenu:not(.st-identityMenu--siteBar)";
  const inline = ".st-identityMenu--siteBar";
  const trigger = legacy + " .st-identityMenu__trigger";
  const menu = legacy + " [role=menu]";
  for (const action of ["item", "trigger", "outside"]) {
    await page.focus(trigger);
    await page.keyboard.press("ArrowDown");
    await focused(menu + " [role=menuitem]:first-child");
    if (action === "trigger") await page.focus(trigger);
    if (action === "outside") await outside();
    else assert.equal(await escape(), true);
    await page.waitForSelector(menu, { hidden: true });
    if (action !== "outside") await focused(trigger);
  }
  const account = inline + " .st-identityMenu__trigger";
  await page.focus(account);
  await page.keyboard.press("ArrowDown");
  await page.waitForSelector(inline + " [role=menu]");
  await frame();
  assert.equal(await page.$eval(account, el => el === document.activeElement), true);
  await page.focus(inline + " [role=menuitem]");
  assert.equal(await escape(), false);
  await outside();
  await frame();
  assert.ok(await page.$(inline + " [role=menu]"));

  console.log(framework, "drawer without close listener");
  await page.click("#open");
  await focused(".st-drawer__close");
  await frame();
  assert.equal(await page.$eval(".st-drawer__close", el => el.textContent.trim()), "x");
  // Svelte owns bindable state and Vue emits close even without a listener.
  assert.equal(await escape(), framework === "Svelte" || framework === "Vue");
  if (framework === "Svelte") await page.waitForSelector(".st-drawer", { hidden: true });
  else {
    await frame();
    assert.ok(await page.$(".st-drawer"));
    assert.equal(await page.evaluate(() =>
      !document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }))), framework === "Vue");
  }

  console.log(framework, "modal defaults");
  await page.goto("about:blank");
  await page.setContent("<main></main>");
  await page.addScriptTag({ content: source });
  await page.evaluate(name => window.tests.show(name, false), framework);
  await focused(".st-modal__close");
  assert.equal(await page.evaluate(() => document.body.style.overflow), framework === "Svelte" ? "" : "hidden");
  await page.$eval(".st-modal__backdrop", el => el.click());
  await frame();
  if (framework !== "Svelte") {
    assert.ok(await page.$(".st-modal"));
    await page.keyboard.press("Escape");
  }
  await page.waitForSelector(".st-modal", { hidden: true });
  assert.equal(await page.evaluate(() => document.body.style.overflow), "");
  assert.deepEqual(errors, []);
  await page.close();
}

try {
  for (const framework of ["Angular", "Svelte", "Vue", "React", "Preact"]) {
    await checkControls(framework);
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
