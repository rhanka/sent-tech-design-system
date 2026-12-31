import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const entry = "[data-type-key-entry]";
const types = ["application-component", "application-process", "business-actor", "business-process", "communication-network", "facility"];

async function assertPhoneRows(svg) {
  await svg.waitFor();
  assert.equal(await svg.getAttribute("data-portrait"), "");
  const groups = await svg.locator('[data-card]').evaluateAll(nodes => {
    const inside = new Set(["water", "logs", "wire"]);
    const outside = new Set(["keeper", "harvest", "schedule", "notes"]);
    const rows = (ids) => {
      const result = new Map();
      for (const node of nodes) {
        if (!ids.has(node.getAttribute("data-card"))) continue;
        const { e: x, f: y } = node.transform.baseVal.getItem(0).matrix;
        result.set(y, [...(result.get(y) ?? []), x]);
      }
      return [...result].sort(([a], [b]) => a - b).map(([, columns]) => new Set(columns).size);
    };
    return [rows(inside), rows(outside)];
  });
  assert.deepEqual(groups, [[2, 1], [2, 2]]);
}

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
        if (width === 390) {
          for (const container of ["main", "aside"])
            await assertPhoneRows(page.locator(container + " .st-diagramView-stage > svg[data-portrait]"));
        }
        if (notation === "archimate")
          assert.equal(await page.locator('main [data-card="notes"] [data-slot="kicker"]').count(), 0);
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
        ["application-process", "business-actor", "business-process", "facility"]);
    }
  }
  await page.emulateMedia({ media: "print" });
  assert.equal(await keys.first().isVisible(), true);
  assert.equal(await keys.last().isVisible(), true);
}

async function captureFoldButtons(page, host, out, width) {
  const cases = [["simple", "architecture"], ["archimate", "architecture"],
    ["atlas", "architecture"], ["archimate", "workflow"]];
  await mkdir(out, { recursive: true });
  for (const [notation, layout] of cases) for (const folded of [false, true]) {
    const headerSide = await page.evaluate(([notation, layout, folded]) =>
      window.testView.typeKey("fr", notation, folded ? ["garden"] : [], layout), [notation, layout, folded]);
    const card = page.locator('main [data-card="garden"]');
    const button = card.locator("[data-toggle]");
    const label = `${host} ${width}px ${notation} ${layout} ${folded ? "folded" : "open"}`;
    if (!folded) assert.equal(headerSide, layout === "workflow" && width >= 600 ? "left" : "top", label);
    assert.equal(await button.getAttribute("aria-expanded"), String(!folded), label);
    const metrics = await button.evaluate(control => {
      const face = control.querySelector("rect");
      const hit = control.querySelector(".hit").getBoundingClientRect();
      const type = control.parentElement.querySelector('[data-slot="kicker"]');
      const title = control.parentElement.querySelector('[data-slot="title"]');
      const sign = control.querySelector(":scope > g");
      const center = control.transform.baseVal.getItem(0).matrix.f +
        Number(face.getAttribute("y")) + Number(face.getAttribute("height")) / 2;
      return {
        size: Number(face.getAttribute("width")), sign: sign.getBBox().width, paths: sign.children.length,
        hit: Math.min(hit.width, hit.height),
        typeCenter: type && Number(type.getAttribute("y")) - 0.35 * Number(type.getAttribute("font-size")),
        titleEvents: getComputedStyle(title).pointerEvents, center,
      };
    });
    assert.equal(metrics.size, 24, label);
    assert.equal(metrics.sign, 14, label);
    assert.equal(metrics.paths, folded ? 2 : 1, label);
    assert.ok(metrics.hit >= (width === 390 ? 44 : 32) - 0.1, `${label} target is ${metrics.hit}px`);
    assert.equal(metrics.titleEvents, "bounding-box", label);
    if (notation === "archimate") {
      assert.ok(metrics.typeCenter !== null && Math.abs(metrics.center - metrics.typeCenter) < 0.1,
        `${label} aligns with the type line`);
    }
    await page.locator("main").screenshot({
      path: resolve(out, `${host}-${width}-${notation}-${layout}-${folded ? "folded" : "open"}.png`),
    });
  }
}

const [host, bundleDir, out] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  const errors = [];
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ reducedMotion: "reduce", hasTouch: width === 390, viewport: { width, height: 1000 } });
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto(pathToFileURL(resolve(bundleDir, host + ".html")).href);
    await page.waitForFunction(() => !!window.testView);
    await captureFoldButtons(page, host, resolve(out, "fold-button"), width);
    if (width === 1440) {
      const readerCases = await page.evaluate(() => window.testView.sweep(true));
      console.log(`${host} ${readerCases} reader SVG comparisons passed`);
      await captureTypeKey(page, host, out);
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
