import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import puppeteer from "puppeteer-core";
import { build } from "vite";
import { checkAlignment } from "./alignment-checks.mjs";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const fixture = "packages/components-svelte/tests/browser/confirm-dialog.html";
const alignmentFixture = fixture.replace("confirm-dialog.html", "alignment.html");
const alignmentDir = process.env.ALIGNMENT_ARTIFACTS;
const origin = "http://confirm-dialog.test/";
const artifactDir = process.env.CONFIRM_DIALOG_ARTIFACTS;
const mime = { html: "text/html", css: "text/css", js: "text/javascript" };
const { output } = await build({
  root,
  configFile: false,
  publicDir: false,
  plugins: [svelte({ configFile: false })],
  build: { write: false, modulePreload: false, rollupOptions: { input: [join(root, fixture), join(root, alignmentFixture)] } },
});
const files = new Map(output.map((file) => [file.fileName, file.type === "chunk" ? file.code : file.source]));
if (artifactDir) await mkdir(artifactDir, { recursive: true });
if (alignmentDir) await mkdir(alignmentDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN,
  args: ["--no-sandbox"],
});
const panel = ".st-modal.st-confirm-dialog";
const actions = ".st-confirm-dialog__actions";
const confirm = `${actions} button:first-child`;
const cancel = `${actions} button:last-child`;
const close = `${panel} .st-modal__close`;
const launchDefault = ".triggers button:first-child";
const launchDanger = ".triggers button:last-child";

async function assertLayout(page, labels, focus) {
  const metrics = await page.$eval(panel, (dialog) => {
    const buttons = [...dialog.querySelectorAll(".st-confirm-dialog__actions button")];
    const message = dialog.querySelector(".st-confirm-dialog__message");
    const text = message.querySelector("strong");
    const height = parseFloat(getComputedStyle(message).lineHeight);
    const { left, right, width } = dialog.getBoundingClientRect();
    return {
      phone: innerWidth < 600,
      buttons: buttons.map((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return { x, y, width, height, text: button.textContent.trim(), icons: button.children.length };
      }),
      withinViewport: left >= 0 && right <= innerWidth && width >= dialog.scrollWidth,
      wrapped: text.getClientRects().length > 1 && message.offsetHeight > height,
      nameFits: text.getBoundingClientRect().width <= message.clientWidth + 1,
      centered: getComputedStyle(message).textAlign === "center",
      iconAboveTitle: dialog.querySelector(".st-confirm-dialog__icon").getBoundingClientRect().bottom
        <= dialog.querySelector(".st-confirm-dialog__title").getBoundingClientRect().top,
    };
  });
  assert.equal(metrics.buttons.length, 2);
  assert.deepEqual(metrics.buttons.map(({ text, icons }) => [text, icons]), labels.map(label => [label, 0]));
  const [left, right] = metrics.buttons;
  assert.equal(left.y, right.y);
  assert.ok(left.x + left.width <= right.x);
  if (metrics.phone) {
    assert.ok(Math.abs(left.width - right.width) < 1);
    assert.ok(metrics.buttons.every(({ height }) => height <= 48));
  }
  assert.ok(metrics.buttons.every(({ width, height }) => width >= 44 && height >= 44));
  assert.ok(metrics.withinViewport && metrics.wrapped && metrics.nameFits && metrics.centered && metrics.iconAboveTitle);
  assert.equal(await page.$eval(focus, node => document.activeElement === node), true);
}

async function screenshot(page, name) {
  if (artifactDir) await page.screenshot({ path: join(artifactDir, `${name}.png`) });
}

try {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }, { width: 320, height: 800 }]) {
    for (const color of ["light", "dark"]) {
      const page = await browser.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      try {
        const { width } = viewport;
        const fr = color === "dark";
        await page.setViewport({ ...viewport, hasTouch: width < 500, isMobile: width < 500 });
        await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: color }]);
        await page.setRequestInterception(true);
        page.on("request", (request) => {
          const url = request.url();
          if (!url.startsWith(origin)) return request.abort();
          const path = new URL(url).pathname.slice(1);
          const file = files.get(path);
          return request.respond(file === undefined
            ? { status: 404, body: path }
            : { contentType: mime[path.split(".").at(-1)], body: typeof file === "string" ? file : Buffer.from(file) });
        });

        await page.goto(`${origin}${fixture}?locale=${fr ? "fr-CA" : "en-CA"}`);
        await page.waitForSelector(launchDefault);
        assert.equal(await page.evaluate(() => innerWidth), width);
        assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), color);
        const labels = fr ? ["Valider", "Annuler"] : ["Confirm", "Cancel"];

        await page.click(launchDefault);
        await page.waitForSelector(panel);
        await page.keyboard.press("Enter");
        await page.waitForSelector(panel, { hidden: true });
        assert.equal(await page.$eval('#example > p[role="status"]', node => node.textContent.trim()),
          fr ? "Action annulée." : "Action cancelled.");
        assert.equal(await page.$eval(launchDefault, node => document.activeElement === node), true);

        await page.click(launchDefault);
        await page.waitForSelector(panel);
        await assertLayout(page, labels, cancel);
        await screenshot(page, `${width}-${color}-default`);
        await page.keyboard.press("Escape");
        await page.waitForSelector(panel, { hidden: true });
        assert.equal(await page.$eval(launchDefault, node => document.activeElement === node), true);

        await page.click(launchDanger);
        await page.waitForSelector(panel);
        await assertLayout(page, labels, cancel);
        assert.equal(await page.$eval(confirm, node => node.classList.contains("st-button--danger")), true);
        await screenshot(page, `${width}-${color}-danger`);

        await page.click(confirm);
        await page.waitForFunction(selector => {
          const dialog = document.querySelector(selector);
          return dialog?.querySelector('[role="status"]')?.textContent &&
            [...dialog.querySelectorAll(".st-confirm-dialog__actions button")].every(button => !button.disabled && button.getAttribute("aria-disabled") === "true");
        }, {}, panel);
        await page.keyboard.press("Escape");
        await page.mouse.click(2, 2);
        assert.ok(await page.$(panel));
        await page.waitForFunction(selector => {
          const dialog = document.querySelector(selector);
          return dialog?.querySelector('[role="alert"]')?.textContent &&
            [...dialog.querySelectorAll(".st-confirm-dialog__actions button")].every(button => button.getAttribute("aria-disabled") !== "true");
        }, {}, panel);
        await assertLayout(page, labels, confirm);
        await screenshot(page, `${width}-${color}-error`);

        await page.click(confirm);
        await page.waitForSelector(panel, { hidden: true });
        await page.click(launchDefault);
        await page.waitForSelector(close);
        await page.click(close);
        await page.waitForSelector(panel, { hidden: true });
        await page.click(launchDefault);
        await page.waitForSelector(panel);
        await page.mouse.click(2, 2);
        await page.waitForSelector(panel, { hidden: true });
        for (const framework of ["svelte", "vue", "react", "preact", "angular"]) {
          await page.goto(`${origin}${alignmentFixture}?framework=${framework}`);
          await checkAlignment(page, width, color, framework, alignmentDir);
        }
        assert.deepEqual(errors, []);
        console.log(`ConfirmDialog ${width}px ${color}: passed`);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
