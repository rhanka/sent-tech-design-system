import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const out = resolve(process.argv[2] ?? resolve(import.meta.dirname, "dist"));
const url = pathToFileURL(resolve(out, "index.html")).href;
const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const card = (name) => page.locator('[data-node="occurrence:' + name + '"]');
  const shot = (name) => page.screenshot({ path: resolve(out, name + ".png") });
  const read = async () => {
    const state = await page.evaluate(() => window.cooperation.read());
    const facts = state.facts;
    const records = (prefix, field) =>
      Object.fromEntries(facts.filter((x) => x.ref.startsWith(prefix) && x[field]).map((x) => [x.ref, x[field]]));
    return {
      ...state,
      project: {
        document: { relations: records("relation:", "fact") },
        view: {
          entityOccurrences: Object.fromEntries(facts.filter((x) => x.fact.geometry).map((x) => [x.ref, x.fact])),
        },
        placement: { locks: records("", "lock") },
        constraints: { glue: records("", "glue") },
      },
    };
  };
  const saved = () =>
    page.waitForFunction(
      () => !!window.cooperation && !document.querySelector("footer").innerText.includes("Saving"),
    );
  const waitForPin = () =>
    page.waitForFunction(async () =>
      (await window.cooperation?.read())?.facts.some((x) => x.ref === "occurrence:library" && x.lock),
    );
  const count = async (n) => assert.equal(Object.keys((await read()).project.document.relations).length, n);
  const checkPin = async () => {
    const lock = (await read()).project.placement.locks["occurrence:library"];
    assert.deepEqual([lock.x, lock.y], [80, 112]);
  };
  await page.goto(url);
  await saved();
  await count(4);
  await shot("01-open");
  await page.getByRole("switch", { name: "Guides" }).click();
  await page.getByRole("switch", { name: "Grid" }).click();
  const a = await card("library").boundingBox();
  const x = a.x + a.width / 2,
    y = a.y + a.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 11, y + 11, { steps: 5 });
  await page.mouse.up();
  await saved();
  await waitForPin();
  await checkPin();
  await click("Reset");
  await shot("02-pin");
  await page.reload();
  await saved();
  await waitForPin();
  await checkPin();
  await click("Connect");
  const courier = await card("courier").boundingBox();
  const delivery = await card("delivery").boundingBox();
  await page.mouse.move(courier.x + courier.width - 2, courier.y + courier.height / 2);
  await page.mouse.down();
  await page.mouse.move(delivery.x + 2, delivery.y + delivery.height / 2, { steps: 9 });
  await page.mouse.up();
  await saved();
  await count(5);
  const glue = (await read()).project.constraints.glue["occurrence:courier-to-delivery"];
  assert.deepEqual(
    [glue.source.side, glue.source.fraction, glue.target.side, glue.target.fraction],
    ["east", 0.5, "west", 0.5],
  );
  await shot("03-assignment");
  await card("courier").press("Shift+ArrowRight");
  await saved();
  assert.equal((await read()).project.placement.locks["occurrence:courier"].x, 104);
  await click("Undo");
  await saved();
  const before = await read();
  await click("Ask Astra");
  await button("Reject").waitFor();
  await shot("04-review");
  await click("Reject");
  await saved();
  assert.deepEqual(await read(), before);
  await click("Ask Astra");
  await click("Accept");
  await saved();
  await checkPin();
  await shot("05-accepted");
  const after = await read();
  assert.equal(after.project.view.entityOccurrences["occurrence:dispatch"].geometry.y, 112);
  await page.reload();
  await saved();
  await waitForPin();
  assert.deepEqual(await read(), after);
  await page.emulateMedia({ colorScheme: "dark" });
  await shot("06-reopened-dark");
  await click("Undo");
  await saved();
  assert.deepEqual((await read()).project.view.entityOccurrences, before.project.view.entityOccurrences);
  await click("Redo");
  await saved();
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
  await saved();
  await click("Undo");
  await saved();
  await count(4);
  // A failed reverse assignment leaves the head intact, including the view-only pin.
  const original = await read();
  await click("Connect");
  await card("delivery").click();
  await card("courier").click();
  await saved();
  assert.match(await page.locator("footer").innerText(), /ArchiMate 3.2/);
  assert.deepEqual(await read(), original);
  const replay = (opId) =>
    page.evaluate(async (opId) => {
      const { base } = await window.cooperation.read();
      return (
        await window.cooperation.propose({
          schema: "ds:diagram-edit/1",
          opId,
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
        })
      ).kind;
    }, opId);
  assert.equal(await replay("reject-combined"), "preview");
  await click("Reject");
  await saved();
  assert.deepEqual(await read(), original);
  assert.equal(await replay("accept-combined"), "preview");
  await shot("08-combined");
  await click("Accept");
  await saved();
  await count(5);
  await checkPin();

  await click("Auto-layout");
  await click("Accept");
  await saved();
  await page.reload();
  await saved();
  for (const [i, action] of ["Undo", "Undo", "Redo", "Redo"].entries()) {
    await click(action);
    await saved();
    await count(i === 1 ? 4 : 5);
    await checkPin();
    assert.equal(
      (await read()).project.view.entityOccurrences["occurrence:dispatch"].geometry.y,
      i === 3 ? 112 : 96,
    );
  }
  await card("library").click();
  await page.getByLabel("X", { exact: true }).fill("84");
  await page.getByLabel("X", { exact: true }).press("Enter");
  await saved();
  assert.equal((await read()).project.placement.locks["occurrence:library"].x, 84);
  await click("Undo");
  await saved();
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
  await tap("Connect");
  await tap("Model");
  await phone.locator(".model").getByRole("button", { name: "Courier" }).tap();
  await tap("Model");
  await phone.locator(".model").getByRole("button", { name: "Delivery partner" }).tap();
  await phone.waitForFunction(
    async () => (await window.cooperation.read()).facts.filter((x) => x.ref.startsWith("relation:")).length === 5,
  );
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
