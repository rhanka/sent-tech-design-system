import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { cooperation } from "@sentropic/diagram-canvas/editor";
import { chromium } from "playwright-core";

const out = resolve(process.argv[2] ?? resolve(import.meta.dirname, "dist"));
const url = pathToFileURL(resolve(out, "index.html")).href;
const { renderEditor, renderReader } = await import("../../node_modules/.vite/diagram-editor/reader.mjs");
const sample = cooperation();
const extra = { ...sample.view.entityOccurrences["occurrence:courier"], id: "occurrence:extra" };
sample.view.entityOccurrences[extra.id] = extra;
assert.equal(renderReader(sample).match(/<li>/g).length, 7);
delete sample.view.entityOccurrences["occurrence:library"];
sample.view.relationOccurrences = {};
sample.constraints.glue = {};
assert.doesNotMatch(renderReader(sample), /Library/);
sample.view.entityOccurrences = {};
assert.doesNotMatch(renderReader(sample), /Infinity|NaN|<li>/);
sample.constraints.schema = "ds:cooperation-constraints/2";
sample.document.documentId = "document:fulfilment";
sample.view.viewId = "view:partners";
sample.view.semanticDocumentId = sample.document.documentId;
sample.placement.documentId = sample.document.documentId;
sample.placement.viewId = sample.view.viewId;
sample.constraints.members = [];
const reader = renderReader(sample);
assert.match(reader, /view:partners/);
assert.doesNotMatch(reader, /Dispatch desk|Loan exchange|Infinity|NaN/);
assert.match(renderEditor({ project: sample, profile: "archimate@2" }), /view:partners/);
const broken = cooperation();
broken.constraints.schema = "ds:cooperation-constraints/2";
delete broken.constraints.glue["occurrence:dispatch-assignment"];
const refusal = renderEditor({ project: broken, profile: "archimate@2" });
assert.match(refusal, /role="alert".*Missing glue/);
assert.doesNotMatch(refusal, /<svg/);
const obstructed = cooperation();
obstructed.view.entityOccurrences["occurrence:dispatch"].geometry.x = 356;
assert.match(renderEditor({ project: obstructed, profile: "archimate@2" }), /role="alert".*Leave more room/);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ["--disable-dev-shm-usage"],
});
const saved = (page, sequence) => page.waitForFunction(
  (sequence) => window.cooperation?.read().sequence === sequence && !document.querySelector("footer").innerText.includes("Saving"),
  sequence,
);
const errors = [];
try {
  for (const limit of ["Zoom out", "Zoom in"]) {
    for (const offset of [2, -2]) {
      const trace = await browser.newPage({ viewport: { width: 1600, height: 960 } });
      trace.setDefaultTimeout(3000);
      await trace.goto(url);
      const control = trace.getByRole("button", { name: limit });
      await control.waitFor();
      while (await control.isEnabled()) await control.click();
      await trace.getByRole("button", { name: "Assign", exact: true }).click();
      const start = trace.locator('[data-node="occurrence:courier"]');
      const a = await start.boundingBox();
      const b = await trace.locator('[data-node="occurrence:delivery"]').boundingBox();
      await trace.mouse.move(a.x + a.width + offset, a.y + a.height / 2);
      await trace.mouse.down();
      await trace.mouse.move(b.x + 2, b.y + b.height / 2, { steps: 9 });
      await trace.mouse.up();
      await saved(trace, 1);
      assert.deepEqual(await start.boundingBox(), a, limit + " pan at " + offset);
      const { project, sequence } = await trace.evaluate(() => window.cooperation.read());
      assert.equal(sequence, 1);
      assert.equal(Object.keys(project.document.relations).length, 5);
      assert.deepEqual(project.constraints.glue["occurrence:delivery-assignment"], {
        source: { occurrence: "occurrence:courier", side: "east", fraction: 0.5 },
        target: { occurrence: "occurrence:delivery", side: "west", fraction: 0.5 },
      });
      await trace.close();
    }
  }
  const flow = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  flow.setDefaultTimeout(3000);
  await flow.goto(url);
  const node = (id) => flow.locator('[data-node="occurrence:' + id + '"]');
  const tool = (name) => flow.getByRole("button", { name, exact: true });
  const status = () => flow.locator("footer").innerText();
  const state = () => flow.evaluate(() => window.cooperation.read());
  const touch = await flow.context().newCDPSession(flow);
  const sourceBox = await node("courier").boundingBox();
  const centre = { x: sourceBox.x + sourceBox.width / 2, y: sourceBox.y + sourceBox.height / 2 };
  async function jitterTap() {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [centre] });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove", touchPoints: [{ x: centre.x + 8, y: centre.y }],
    });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  await jitterTap();
  assert.equal(await node("courier").getAttribute("aria-pressed"), "true");
  await saved(flow, 0);
  assert.deepEqual((await state()).project.placement.locks, {});
  await flow.mouse.move(centre.x, centre.y);
  await flow.mouse.down();
  await flow.mouse.move(centre.x + 4, centre.y);
  await flow.mouse.up();
  await saved(flow, 0);
  await tool("Select").click();
  await tool("Assign").click();
  await flow.mouse.move(sourceBox.x + sourceBox.width + 2, sourceBox.y + sourceBox.height / 2);
  await flow.mouse.down();
  await flow.mouse.move(sourceBox.x + sourceBox.width + 60, sourceBox.y);
  await flow.mouse.up();
  assert.match(await status(), /Courier/);
  await flow.keyboard.press("Escape");
  assert.equal((await state()).sequence, 0);
  await node("courier").click();
  await tool("Assign").click();
  assert.match(await status(), /Courier/);
  await flow.locator(".surface").click({ position: { x: 10, y: 10 } });
  assert.match(await status(), /Courier/);
  await node("delivery").click();
  await saved(flow, 1);
  const expected = (await state()).project.constraints.glue;
  assert.equal(Object.keys(expected).length, 5);
  await tool("Undo").click();
  await saved(flow, 2);
  await tool("Assign").tap();
  await jitterTap();
  assert.match(await status(), /Choose a target for Courier/);
  await node("delivery").tap();
  await saved(flow, 3);
  assert.deepEqual((await state()).project.constraints.glue, expected);
  await tool("Undo").click();
  await saved(flow, 4);
  await node("courier").press("c");
  await node("delivery").press("c");
  await saved(flow, 5);
  assert.deepEqual((await state()).project.constraints.glue, expected);
  await tool("Undo").click();
  await saved(flow, 6);
  await node("courier").press("c");
  await node("delivery").press("Enter");
  await saved(flow, 7);
  assert.deepEqual((await state()).project.constraints.glue, expected);
  const beforeRefusal = await state();
  await tool("Assign").click();
  await node("library").click();
  assert.equal(await tool("→ Dispatch coordinator").count(), 0);
  await node("dispatch").click();
  assert.match(await status(), /already|duplicate/i);
  await flow.keyboard.press("Escape");
  assert.equal(await tool("Assign").getAttribute("aria-pressed"), "false");
  await tool("Assign").click();
  await node("delivery").click();
  await node("courier").click();
  assert.match(await status(), /ArchiMate 3.2/);
  assert.deepEqual(await state(), beforeRefusal);
  await flow.close();

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const card = (name) => page.locator('[data-node="occurrence:' + name + '"]');
  const shot = (name) => page.screenshot({ path: resolve(out, name + ".png") });
  const read = () => page.evaluate(() => window.cooperation.read());
  const waitForPin = () =>
    page.waitForFunction(() => window.cooperation?.read().project.placement.locks["occurrence:library"]);
  const count = async (n) => assert.equal(Object.keys((await read()).project.document.relations).length, n);
  const checkPin = async () => {
    const lock = (await read()).project.placement.locks["occurrence:library"];
    assert.deepEqual([lock.x, lock.y], [80, 112]);
  };
  await page.goto(url);
  await saved(page, 0);
  await count(4);
  await shot("01-open");
  await click("Add");
  const search = page.getByRole("searchbox", { name: "Search all layers" });
  const layer = page.getByLabel("Palette layer");
  const rows = page.locator("[data-concept]");
  assert.equal(await layer.inputValue(), "business");
  await page.setViewportSize({ width: 1680, height: 960 });
  await shot("palette");
  await page.setViewportSize({ width: 1440, height: 900 });
  await layer.selectOption("all");
  const keys = await rows.evaluateAll((items) => items.map((item) => item.dataset.concept));
  assert.equal(keys.length, 61);
  assert.equal(new Set(keys).size, 61);
  assert.equal(await rows.locator("svg [data-archimate-type]").count(), 61);
  await layer.selectOption("technology");
  await search.fill("role");
  assert.equal(await rows.count(), 1);
  await rows.first().press("c");
  assert.equal(await search.inputValue(), "role");
  assert.equal(await button("Assign").getAttribute("aria-pressed"), "false");
  await search.press("Enter");
  assert.match(await page.locator("footer").innerText(), /Business Role/);
  await search.fill("junction");
  await search.press("Enter");
  assert.match(await page.locator("footer").innerText(), /Choose.*operator/);
  await click("OR");
  assert.match(await page.locator("footer").innerText(), /Junction.*OR/);
  assert.equal((await read()).sequence, 0);
  await page.keyboard.press("Escape");
  await button("Select").press("Insert");
  assert.equal(await layer.inputValue(), "technology");
  await page.keyboard.press("Escape");
  await page.getByRole("switch", { name: "Guides" }).click();
  await page.getByRole("switch", { name: "Grid" }).click();
  const a = await card("library").boundingBox();
  const x = a.x + a.width / 2,
    y = a.y + a.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 11, y + 11, { steps: 5 });
  await page.mouse.up();
  await waitForPin();
  await checkPin();
  await click("Reset");
  await shot("02-pin");
  await page.reload();
  await waitForPin();
  await checkPin();
  await click("Assign");
  const courier = await card("courier").boundingBox();
  const delivery = await card("delivery").boundingBox();
  await page.mouse.move(courier.x + courier.width - 2, courier.y + courier.height / 2);
  await page.mouse.down();
  await page.mouse.move(delivery.x + 2, delivery.y + delivery.height / 2, { steps: 9 });
  assert.match(await page.locator("footer").innerText(), /Courier/);
  await shot("connect");
  await page.mouse.up();
  await saved(page, 2);
  await count(5);
  const glue = (await read()).project.constraints.glue["occurrence:delivery-assignment"];
  assert.deepEqual(
    [glue.source.side, glue.source.fraction, glue.target.side, glue.target.fraction],
    ["east", 0.5, "west", 0.5],
  );
  await shot("03-assignment");
  await card("courier").press("Shift+ArrowRight");
  await saved(page, 3);
  assert.equal((await read()).project.placement.locks["occurrence:courier"].x, 104);
  await click("Undo");
  await saved(page, 4);
  const before = await read();
  await click("Ask Astra");
  await button("Reject").waitFor();
  await shot("04-review");
  await click("Reject");
  assert.deepEqual(await read(), before);
  await click("Ask Astra");
  await click("Accept");
  await saved(page, 5);
  await checkPin();
  await shot("05-accepted");
  const after = await read();
  assert.equal(after.project.view.entityOccurrences["occurrence:dispatch"].geometry.y, 112);
  await page.reload();
  await waitForPin();
  assert.deepEqual(await read(), after);
  await page.emulateMedia({ colorScheme: "dark" });
  await shot("06-reopened-dark");
  await click("Undo");
  await saved(page, 6);
  assert.deepEqual((await read()).project.view.entityOccurrences, before.project.view.entityOccurrences);
  await click("Redo");
  await saved(page, 7);
  await checkPin();
  await page.emulateMedia({ media: "print", colorScheme: "light" });
  assert.equal(await page.locator("button:visible").count(), 0);
  assert.equal(await page.locator("tbody tr:visible").count(), 5);
  await shot("07-print");
  await page.emulateMedia({ media: "screen" });
  await click("View");
  assert.equal(await button("Ask Astra").count(), 0);
  await click("Edit");
  await click("Undo");
  await saved(page, 8);
  await click("Undo");
  await saved(page, 9);
  await count(4);
  // A failed reverse assignment leaves the head intact, including the view-only pin.
  const original = await read();
  await click("Assign");
  await card("delivery").click();
  await card("courier").click();
  await saved(page, 9);
  assert.match(await page.locator("footer").innerText(), /ArchiMate 3.2/);
  assert.deepEqual(await read(), original);
  const result = await page.evaluate(() => {
    const { base } = window.cooperation.read();
    return window.cooperation.propose({
      schema: "ds:diagram-edit/1",
      opId: "replay",
      documentId: "document:loans",
      viewId: "view:cooperation",
      profile: "archimate@2",
      base,
      ops: [
        { op: "test", target: "occurrence:library", field: "lock", equals: { x: 80, y: 112 } },
        {
          op: "connect",
          relation: "relation:delivery-assignment",
          occurrence: "occurrence:delivery-assignment",
          type: "assignment",
          source: { occurrence: "occurrence:courier", side: "east", fraction: 0.5 },
          target: { occurrence: "occurrence:delivery", side: "west", fraction: 0.5 },
        },
        {
          op: "layout",
          scope: "selection",
          occurrences: ["occurrence:delivery", "occurrence:courier"],
          respectPins: true,
        },
      ],
    }).status;
  });
  assert.equal(result, "preview");
  await shot("08-combined");
  await click("Accept");
  await saved(page, 10);
  await count(5);
  await checkPin();

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  phone.on("pageerror", (e) => errors.push(e));
  await phone.goto(url);
  await phone.locator("[data-node]").first().waitFor();
  const tap = (name) => phone.getByRole("button", { name, exact: true }).tap();
  await tap("Snap");
  await phone.getByRole("switch", { name: "Grid" }).tap();
  await tap("Snap");
  await tap("Assign");
  await tap("Model");
  await phone.locator(".model").getByRole("button", { name: "Courier" }).tap();
  await tap("Model");
  await phone.locator(".model").getByRole("button", { name: "Delivery partner" }).tap();
  await phone.waitForFunction(() => Object.keys(window.cooperation.read().project.document.relations).length === 5);
  await tap("Fit");
  await tap("Snap");
  await tap("Reset");
  await tap("Snap");
  await phone.screenshot({ path: resolve(out, "09-touch.png") });
  await phone.setViewportSize({ width: 320, height: 720 });
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= 320));
  await tap("Ask Astra");
  await tap("Accept");
  await phone.waitForFunction(() => document.querySelector("footer").textContent.includes("Proposal accepted"));
  const nojs = await browser.newPage({ javaScriptEnabled: false });
  await nojs.goto(url);
  assert.equal(await nojs.locator("button").count(), 0);
  assert.equal(await nojs.locator("tbody tr").count(), 4);
  assert.deepEqual(errors, []);
  console.log("Desktop, print, external proposal, phone and script-blocked checks passed.");
} finally {
  await browser.close();
}
