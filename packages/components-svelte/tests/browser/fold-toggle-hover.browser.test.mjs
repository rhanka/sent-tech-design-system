import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import puppeteer from "puppeteer-core";
import { build, preview } from "vite";

// Live HTML fold toggle (DiagramSceneFigure -> DiagramZoneHeader ->
// DiagramFoldToggle -> ghost IconButton) in a real browser: rest transparent
// with no border, hover grey from the ghost token chain, >= 44 px invisible
// hit area, keyboard focus ring on the button itself. Light and dark.

const root = fileURLToPath(new URL("fixtures/fold-toggle-hover/", import.meta.url));
const outDir = await mkdtemp(join(tmpdir(), "st-fold-toggle-"));
const config = { root, configFile: false, envDir: false, logLevel: "error", build: { outDir } };
const captureDir = process.env.FOLD_CAPTURE_DIR;
const selector = ".st-diagramSceneFigure button[aria-expanded]";

let browser;
let server;
try {
  await build({ ...config, plugins: [svelte()] });
  server = await preview({ ...config, preview: { host: "127.0.0.1" } });
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_BIN ?? "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1100, height: 800 });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const measure = () => page.evaluate((sel) => {
    const button = document.querySelector(sel);
    const style = getComputedStyle(button);
    const before = getComputedStyle(button, "::before");
    const box = button.getBoundingClientRect();
    const glyph = button.querySelector("svg")?.getBoundingClientRect();
    let zoom = 1;
    for (let el = button; el; el = el.parentElement) {
      const value = parseFloat(getComputedStyle(el).getPropertyValue("--st-diagram-zoom"));
      if (value > 0) { zoom = value; break; }
    }
    const probe = document.createElement("div");
    probe.style.background = "var(--st-component-button-secondaryHoverBackground)";
    document.body.append(probe);
    const tokenFill = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return {
      className: button.className, label: button.getAttribute("aria-label"), styleAttr: button.getAttribute("style"),
      vars: Object.fromEntries(["--st-component-control-hoverBackground", "--st-component-button-secondaryHoverBackground", "--st-semantic-action-secondaryHover", "--st-component-iconButton-hoverBackground"].map((name) => [name, style.getPropertyValue(name).trim()])),
      background: style.backgroundColor, border: style.borderColor,
      boxShadow: style.boxShadow, width: box.width, height: box.height,
      beforeWidth: parseFloat(before.width), beforeHeight: parseFloat(before.height),
      glyphWidth: glyph?.width ?? 0, focused: document.activeElement === button, tokenFill, zoom,
    };
  }, selector);

  for (const mode of ["light", "dark"]) {
    await page.goto(`${server.resolvedUrls.local[0]}?mode=${mode}`);
    await page.waitForSelector(selector, { timeout: 5000 });
    await page.evaluate(() => document.fonts.ready);
    const rest = await measure();
    assert.equal(rest.background, "rgba(0, 0, 0, 0)", `${mode} rest background`);
    assert.equal(rest.border, "rgba(0, 0, 0, 0)", `${mode} rest border`);
    assert.ok(Math.abs(rest.width / rest.zoom - 32) < 0.5, `${mode} button width stays sm 32px at zoom 1 (got ${rest.width / rest.zoom})`);
    assert.ok(Math.abs(rest.height / rest.zoom - 32) < 0.5, `${mode} button height stays sm 32px at zoom 1 (got ${rest.height / rest.zoom})`);
    assert.ok(rest.glyphWidth > 0, `${mode} glyph rendered`);
    assert.ok(rest.beforeWidth >= 44, `${mode} hit width ${rest.beforeWidth}`);
    assert.ok(rest.beforeHeight >= 44, `${mode} hit height ${rest.beforeHeight}`);

    const box = await page.evaluate((sel) => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, selector);
    await page.mouse.move(box.x, box.y);
    await new Promise((resolve) => setTimeout(resolve, 350));
    const hover = await measure();
    assert.notEqual(hover.background, "rgba(0, 0, 0, 0)", `${mode} hover fill`);
    assert.equal(hover.background, hover.tokenFill, `${mode} hover = ghost token`);
    if (mode === "light") assert.equal(hover.background, "rgb(226, 232, 240)", "light hover slate 20");
    else assert.notEqual(hover.background, "rgb(226, 232, 240)", "dark hover is not the light literal");

    if (captureDir) {
      await mkdir(captureDir, { recursive: true });
      await page.screenshot({
        path: join(captureDir, `hover-html-${mode}.png`),
        clip: { x: Math.max(0, box.x - 110), y: Math.max(0, box.y - 70), width: 220, height: 140 },
      });
      await writeFile(join(captureDir, `hover-html-${mode}.json`), JSON.stringify({ rest, hover }, null, 2) + "\n");
    }

    await page.mouse.move(2, 2);
    for (let i = 0; i < 40; i++) {
      if ((await measure()).focused) break;
      await page.keyboard.press("Tab");
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    const focused = await measure();
    assert.equal(focused.focused, true, `${mode} keyboard focus reaches the toggle`);
    assert.notEqual(focused.boxShadow, "none", `${mode} focus ring on the button`);
    console.log(`${mode}: rest=${rest.background} hover=${hover.background} hit=${rest.beforeWidth}x${rest.beforeHeight} glyph=${rest.glyphWidth}px`);
  }
  assert.deepEqual(pageErrors, []);
  console.log("PASS HTML fold toggle hover, light and dark, in DiagramSceneFigure");
} finally {
  try {
    await browser?.close();
  } finally {
    if (server) await new Promise((resolve) => server.httpServer.close(resolve));
    await rm(outDir, { recursive: true, force: true });
  }
}
