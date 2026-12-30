import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { measure } from "./garden-measure.mjs";

const [demo, out] = process.argv.slice(2).map(path => resolve(path));
const stage = ".st-diagramView-stage";
const field = key => `[data-field="${key}"] select`;
const card = id => `[data-card="occurrence:${id}"]`;
const idle = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--renderer-process-limit=2"] });
mkdirSync(out, { recursive: true });
const results = [];

async function checkPhoneMatrix() {
  const { outputFiles } = await build({ entryPoints: [resolve(import.meta.dirname, "garden-matrix.ts")],
    bundle: true, write: false, platform: "node", format: "esm" });
  const { matrix } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } });
  const style = readFileSync(resolve(demo, "index.html"), "utf8").match(/<style>[\s\S]*?<\/style>/)[0];
  await page.setContent(`<html lang="fr" data-st-theme="sent-tech" data-color-mode="light">${style}
    <figure class="st-diagramView"><div class="st-diagramView-edit" hidden></div><div class="st-diagramView-stage"></div></figure>`);
  const checked = [];
  for (const { layout, notation, svg, bodyIds } of matrix()) {
    await page.locator(stage).evaluate((element, drawing) => { element.innerHTML = drawing; }, svg);
    await page.evaluate(() => document.fonts.ready);
    const svgElement = page.locator(stage + " > svg");
    const measured = await svgElement.evaluate(measure, bodyIds);
    assert((await svgElement.boundingBox()).width <= 358.01, `${layout}/${notation} fits the phone stage`);
    assert(measured.labels.length > 0, `${layout}/${notation} has labels to check`);
    checked.push({ layout, notation, collisions: measured.collisions, labels: measured.labels.length });
  }
  writeFileSync(resolve(out, "phone-matrix.json"), JSON.stringify(checked, null, 2));
  assert.equal(checked.length, 40);
  assert.deepEqual(checked.filter(({ collisions }) => Object.values(collisions).some(items => items.length)), []);
  console.log("390 px: no icon/title, grouping-tab/card or label/card intersections across all 40 combinations");
  await page.close();
}

async function captureGarden() {
  for (const width of [1440, 390]) for (const lang of ["fr", "en"]) for (const theme of ["light", "dark"]) {
    const page = await browser.newPage({ hasTouch: width < 600, viewport: { width, height: width === 1440 ? 1000 : 844 } });
    const errors = [], external = [];
    page.on("pageerror", error => { errors.push(error.message); console.error(error.message); });
    page.on("request", request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
    const file = resolve(demo, lang === "fr" ? "index.html" : "garden-en.html");
    await page.goto(pathToFileURL(file).href);
    await page.waitForSelector(field("layout"), { timeout: 8000 }).catch(async error => {
      console.error((await page.locator("body").innerText()).slice(0, 1200));
      throw error;
    });
    await page.evaluate(() => document.fonts.ready);
    const themeButton = page.locator("header button.st-iconButton");
    await themeButton.waitFor();
    const size = width === 390 ? 44 : 36;
    const originalSize = await themeButton.boundingBox();
    assert.deepEqual([originalSize.width, originalSize.height], [size, size]);
    assert.equal(await themeButton.getAttribute("aria-label"), lang === "fr" ? "Mode sombre" : "Dark mode");
    assert.equal(await themeButton.locator('svg.lucide-moon[aria-hidden="true"]').count(), 1);
    if (theme === "dark") {
      await themeButton.click();
      assert.equal(await themeButton.getAttribute("aria-label"), lang === "fr" ? "Mode clair" : "Light mode");
      assert.equal(await themeButton.locator('svg.lucide-sun[aria-hidden="true"]').count(), 1);
    }
    const timeline = page.locator(field("layout") + " option[value=timeline]");
    assert(await timeline.evaluate(option => option.disabled));
    assert.match(await timeline.innerText(), lang === "fr" ? /Dates requises/ : /Dates required/);
    const shot = async name => {
      await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement.blur(); });
      await idle(page);
      await page.screenshot({ path: resolve(out, `${width}-${lang}-${theme}-${name}.png`), fullPage: true, animations: "disabled" });
    };
    let architecture;
    const notation = field("notation"), layout = page.locator(field("layout"));
    for (const name of ["atlas", "archimate", "bpmn", "simple", "workflow-moved"]) {
      const grow = page.locator(card("grow"));
      if (name === "workflow-moved") {
        await page.selectOption(notation, "atlas");
        await layout.selectOption("workflow");
        await idle(page);
        const before = await grow.getAttribute("transform");
        assert.notEqual(before, architecture);
        await grow.press("Shift+ArrowDown");
        await idle(page);
        assert.notEqual(await grow.getAttribute("transform"), before);
      } else if (await page.inputValue(notation) !== name) await page.selectOption(notation, name);
      await idle(page);
      if (name === "atlas") architecture = await grow.getAttribute("transform");
      const measures = await page.locator(stage + " > svg").evaluate(measure);
      results.push({ width, lang, theme, name, ...measures });
      await shot(name);
      assert.deepEqual([measures.zones.length, measures.sizes.length, measures.labels.length, measures.overflow], [3, 8, 8, 0], name);
      assert(measures.labels.every(label => label.distance < 1.5 && label.cssFont >= 12), name + " connector labels");
      assert.deepEqual(measures.coveredTitles, [], name + " clear zone titles");
      assert(measures.text.every(line => line.size >= 11.99), name + " minimum drawing text size");
      assert(new Set(measures.sizes.map(size => JSON.stringify(size))).size === 1, name + " equal cards");
      assert(measures.names.every(name => !name || name.length <= 15), name + " button labels");
      assert(Math.abs(measures.center) < 1 && Math.abs(measures.fit) < 1, name + " centered at fit up to 100%");
      if (width < 600) {
        assert.deepEqual(measures.collisions, { iconTitles: [], tabCards: [], labelCards: [] }, name + " clear card edges and titles");
        assert(measures.left >= 15.9 && measures.right <= width - 15.9, name + " phone gutters");
        assert(new Set(measures.columns.map(Math.round)).size === 2, name + " two phone columns");
      }
      if (name === "archimate") assert(measures.triggerHead && !measures.associationHead, "ArchiMate endpoint marks");
      if (name === "bpmn") {
        assert(measures.zones.every((zone, i, zones) => zone.rotated &&
          (!i || Math.abs(zone.top - zones[i - 1].bottom) < 2)), "shared BPMN borders and vertical names");
        assert(await page.locator(stage + " > svg").evaluate(svg => {
          const flow = getComputedStyle(svg.querySelector('[data-link="occurrence:seed-grow"] path')).stroke;
          const association = getComputedStyle(svg.querySelector('[data-link="occurrence:tools-return"] path'));
          const border = getComputedStyle(svg.querySelector('[data-label="occurrence:tools-return"] rect')).stroke;
          const [dot, gap] = association.strokeDasharray.split(",").map(parseFloat);
          return association.stroke === flow && border === flow && association.strokeLinecap === "round" && dot < gap / 10;
        }), "BPMN association uses neutral dots and a neutral label border");
      }
    }
    await layout.evaluate(el => { el.size = el.options.length; el.style.height = "auto"; });
    await shot("timeline-disabled");
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    await page.close();
  }
  const sandbox = await browser.newPage({ hasTouch: true, viewport: { width: 320, height: 844 } });
  await sandbox.setContent('<body style="margin:0"><iframe sandbox="allow-scripts" style="border:0;width:100%;height:100vh"></iframe>');
  await sandbox.locator("iframe").evaluate((iframe, html) => { iframe.srcdoc = html; }, readFileSync(resolve(demo, "index.html"), "utf8"));
  const frame = sandbox.frameLocator("iframe");
  await frame.locator(field("layout")).waitFor();
  assert(await frame.locator("html").evaluate(() => {
    try { sessionStorage.getItem("garden"); return false; } catch { return true; }
  }));
  const tiny = await frame.locator(stage + " > svg").evaluate(measure);
  assert(tiny.overflow === 0 && tiny.left >= 15.9 && tiny.right <= 304.1, "320 px phone gutters");
  const grow = frame.locator(card("grow"));
  const before = await grow.getAttribute("transform");
  await grow.tap();
  const handle = frame.locator('[data-kind="handle"]');
  await handle.scrollIntoViewIfNeeded();
  const grip = await handle.boundingBox();
  const input = await sandbox.context().newCDPSession(sandbox);
  const x = grip.x + grip.width / 2, y = grip.y + grip.height / 2;
  await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await input.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + 18 }] });
  await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await idle(sandbox);
  assert.notEqual(await grow.getAttribute("transform"), before, "touch drag inside the sandbox");
  await frame.locator(card("greenhouse") + " [data-toggle] rect.hit").tap();
  assert.equal(await frame.locator(card("seed")).count(), 0);
  await frame.locator('[data-action="save"] button').tap();
  await frame.getByText("Enregistré", { exact: true }).waitFor();
  await frame.locator(".st-diagramView-edit button").tap();
  await frame.locator(".st-diagramView-edit button").tap();
  await frame.locator(field("layout")).waitFor();
  assert.equal(await frame.locator(card("seed")).count(), 0);
  await sandbox.emulateMedia({ media: "print" });
  assert(await frame.locator(".st-diagramView-controls").isHidden());
  console.log("Opaque-origin sandbox at 320 px: touch drag, fold, save and reopen passed");
  await sandbox.close();
}

try {
  await checkPhoneMatrix();
  if (!process.env.GARDEN_MATRIX_ONLY) await captureGarden();
} finally {
  writeFileSync(resolve(out, "measurements.json"), JSON.stringify(results, null, 2));
  await browser.close();
}
