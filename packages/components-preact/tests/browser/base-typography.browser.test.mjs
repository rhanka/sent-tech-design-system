import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildFixture, ensureBrowser, PageSession, serve } from "./lib/harness.mjs";

const work = mkdtempSync(join(tmpdir(), "st-base-typography-"));
const port = Number(process.env.SMOKE_CDP_PORT ?? 9333);
let chrome;
let server;
let page;

try {
  const outDir = await buildFixture({
    fixturesDir: fileURLToPath(new URL("./fixtures/", import.meta.url)),
    name: "base-typography",
    outDir: join(work, "site"),
  });
  const site = await serve({ "": outDir });
  server = site.server;
  chrome = await ensureBrowser({ port, work });
  page = await PageSession.open(port);
  await page.send("Page.navigate", { url: `http://127.0.0.1:${site.port}/` });
  const deadline = Date.now() + 5000;
  let typography;
  while (!typography && Date.now() < deadline) {
    typography = await page.evaluate(`(() => {
      const scope = document.querySelector('[data-st-theme="sent-tech"][data-st-theme-namespace="st"]');
      if (!scope || !window.applyBaseStylesheet || !getComputedStyle(scope).getPropertyValue("--st-font-sans")) {
        return;
      }
      const font = (selector) => getComputedStyle(document.querySelector(selector)).fontFamily;
      const bodyMargin = () => getComputedStyle(document.body).margin;
      const result = {
        scope: getComputedStyle(scope).fontFamily,
        title: font(".st-hero__title"),
        subtitle: font(".st-hero__subtitle"),
        alertTitle: font(".st-alert__title"),
        alertMessage: font(".st-alert__message"),
        host: font("#host-text"),
        lineHeight: getComputedStyle(scope).lineHeight,
        margin: bodyMargin(),
      };
      window.applyBaseStylesheet();
      return { ...result, marginWithBase: bodyMargin() };
    })()`);
    if (!typography) await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.ok(typography, "Theme fixture did not load");
  console.log(typography);
  assert.equal(typography.title, "Inter, system-ui, sans-serif");
  assert.match(typography.scope, /^Inter, system-ui,/);
  assert.equal(typography.subtitle, typography.scope);
  assert.equal(typography.alertTitle, typography.scope);
  assert.equal(typography.alertMessage, typography.scope);
  assert.doesNotMatch(typography.host, /^["']?Inter["']?(?:,|$)/i);
  assert.equal(typography.lineHeight, "24px");
  assert.equal(typography.margin, "8px");
  assert.equal(typography.marginWithBase, "0px");
} finally {
  await page?.close();
  server?.close();
  if (chrome && chrome.exitCode === null && chrome.signalCode === null) {
    const closed = new Promise((resolve) => chrome.once("exit", resolve));
    chrome.kill();
    await closed;
  }
  rmSync(work, { force: true, recursive: true });
}
