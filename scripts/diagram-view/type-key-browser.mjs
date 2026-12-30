import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const entry = "[data-type-key-entry]";
const types = ["application-component", "application-process", "business-actor", "business-process", "communication-network", "facility"];

async function captureTypeKey(page, host, out) {
  await mkdir(out, { recursive: true });
  const keys = page.locator("[data-type-key]");
  const labels = key => key.locator(entry).evaluateAll(entries => entries.map(el => ({
    type: el.getAttribute("data-type-key-entry"),
    name: [...el.querySelectorAll("text")].map(text => text.textContent).join(" "),
    path: el.querySelector("path").getAttribute("d"),
  })));
  const show = (locale, notation, collapsed) =>
    page.evaluate(([lang, mode, folds]) => window.testView.typeKey(lang, mode, folds), [locale, notation, collapsed]);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const locale of ["fr", "en"]) for (const theme of ["light", "dark"]) {
      await page.evaluate(([lang, mode]) => {
        document.documentElement.lang = lang;
        document.documentElement.dataset.colorMode = mode;
      }, [locale, theme]);
      for (const notation of ["atlas", "archimate"]) {
        await show(locale, notation);
        assert.equal(await keys.count(), 2);
        const entries = await labels(keys.first());
        assert.deepEqual(entries.map(item => item.type), types);
        assert.deepEqual(entries, await labels(keys.last()));
        assert.equal(entries[0].name, locale === "fr" ? "Composant applicatif" : "Application component");
        for (const key of await keys.all()) {
          assert.ok(await key.evaluate(el => {
            const box = el.getBoundingClientRect();
            return [...el.querySelectorAll("text")].every(text => {
              const drawn = text.getBoundingClientRect();
              return parseFloat(getComputedStyle(text).fontSize) * text.getScreenCTM().a >= 12 &&
                drawn.left >= box.left && drawn.right <= box.right && drawn.bottom <= box.bottom;
            });
          }), "type key fits at reading size");
        }
        await page.screenshot({
          path: resolve(out, `${host}-${width}-${locale}-${theme}-${notation}-simple.png`), fullPage: true,
        });
      }
      await show(locale, "atlas", ["garden"]);
      assert.deepEqual((await labels(keys.first())).map(item => item.type),
        ["application-process", "business-actor", "business-process"]);
    }
  }
  await page.emulateMedia({ media: "print" });
  assert.equal(await keys.first().isVisible(), true);
  assert.equal(await keys.last().isVisible(), true);
}

const [host, bundleDir, out] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.goto(pathToFileURL(resolve(bundleDir, host + ".html")).href);
  await page.waitForFunction(() => !!window.testView);
  const readerCases = await page.evaluate(() => window.testView.sweep(true));
  console.log(`${host} ${readerCases} reader SVG comparisons passed`);
  await captureTypeKey(page, host, out);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
