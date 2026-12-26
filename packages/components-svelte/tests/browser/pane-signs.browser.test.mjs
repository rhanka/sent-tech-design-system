/**
 * Run after building the theme workspace.
 * CHROME_BIN=/path/to/chrome npm run test:browser:pane-signs -w @sentropic/design-system-svelte
 * SIGNS_PNG=/path/to/signs.png optionally captures the 390px Svelte fixture.
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";
import puppeteer from "puppeteer-core";
import { build } from "vite";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const fixture = "packages/components-svelte/tests/browser/fixtures/pane-signs/index.html";
const origin = "http://pane-signs.test/";
const mime = { html: "text/html", js: "text/javascript", css: "text/css" };
const { output } = await build({
  configFile: false,
  publicDir: false,
  root,
  logLevel: "error",
  plugins: [svelte(), vue()],
  build: { write: false, modulePreload: false, rollupOptions: { input: join(root, fixture) } }
});
const files = new Map(output.map((file) => [file.fileName, file.type === "chunk" ? file.code : file.source]));

const darkColors = {
  halted: "rgb(255, 75, 75)",
  blocking: "rgb(255, 154, 31)",
  awaiting: "rgb(255, 212, 0)",
  success: "rgb(62, 196, 109)",
  neutral: "rgb(189, 179, 186)",
  info: "rgb(96, 165, 250)",
  warning: "rgb(255, 255, 255)",
  error: "rgb(255, 75, 75)"
};
const surfaces = ["default", "subtle", "raised"];
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN,
  headless: true,
  args: ["--no-sandbox"]
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewport({ width: 390, height: 800 });
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const url = new URL(request.url());
    const file = url.pathname.slice(1);
    const body = files.get(file);
    return request.respond(url.href.startsWith(origin) && typeof body === "string"
      ? { contentType: `${mime[file.split(".").at(-1)]}; charset=utf-8`, body }
      : { status: 404 });
  });
  await page.goto(origin + fixture);
  assert.deepEqual(errors, []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);

  const measurements = await page.$$eval(".fixture", (sections, surfaces) => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    function luminance(color) {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b] = Array.from(canvas.getImageData(0, 0, 1, 1).data, (channel) => {
        const s = channel / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    return sections.map((section) => {
      const surfaceColors = surfaces.map((surface) => {
        section.style.backgroundColor = `var(--st-semantic-surface-${surface})`;
        return getComputedStyle(section).backgroundColor;
      });
      section.style.removeProperty("background-color");
      const rows = [...section.querySelectorAll(".st-agentRow, .st-scopePanel__decision")];
      return {
        framework: section.dataset.framework,
        mode: section.dataset.colorMode,
        surfaceColors,
        rows: rows.map((row) => Array.from(row.querySelectorAll(".st-paneSign"), (sign) => {
          const color = getComputedStyle(sign).color;
          const foreground = luminance(color);
          const contrast = surfaceColors.map((background) => {
            const bg = luminance(background);
            return (Math.max(foreground, bg) + 0.05) / (Math.min(foreground, bg) + 0.05);
          });
          return { state: sign.dataset.sign, color, contrast };
        }))
      };
    });
  }, surfaces);

  assert.equal(measurements.length, 4);
  for (const { framework, mode, rows, surfaceColors } of measurements) {
    const context = `${framework} ${mode}`;
    assert.equal(rows.length, 11, context);
    assert.deepEqual(rows.map((signs) => {
      assert.equal(signs.length, 1, context);
      const [{ state, color, contrast }] = signs;
      if (mode === "dark") assert.equal(color, darkColors[state], `${context} ${state}`);
      for (const [index, ratio] of contrast.entries()) {
        assert.ok(ratio >= 3, `${context} ${state} on ${surfaces[index]}: ${ratio}`);
      }
      return state;
    }), [...Object.keys(darkColors), "halted", "blocking", "awaiting"], context);
    const darkOrLightPeer = measurements.find((entry) => entry.mode === mode && entry.framework !== framework);
    assert.deepEqual(rows, darkOrLightPeer.rows, `${mode} framework parity`);
    if (framework === "svelte") {
      console.log(mode, Object.fromEntries(surfaces.map((surface, i) => [surface, surfaceColors[i]])));
      for (const [{ state, color, contrast }] of rows.slice(0, 8)) {
        console.log(state, color, contrast.map((ratio) => ratio.toFixed(2)).join(" / "));
      }
    }
  }

  const cdp = await page.createCDPSession();
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const signNames = nodes.filter((node) => !node.ignored && node.role.value === "image")
    .map((node) => node.name.value);
  for (const name of ["Tout bloqué", "Partielle", "Attendue"]) {
    assert.equal(signNames.filter((label) => label === name).length, 8, name);
  }
  for (const name of ["En cours", "Inactif", "En attente", "En pause", "Bloqué ou en échec"]) {
    assert.equal(signNames.filter((label) => label === name).length, 4, name);
  }

  if (process.env.SIGNS_PNG) {
    await page.$$eval('[data-framework="vue"]', (sections) => sections.forEach((section) => section.remove()));
    const fixture = await page.$("main");
    await fixture.screenshot({ path: process.env.SIGNS_PNG });
  }
  console.log("Pane sign colors and contrast passed in Svelte and Vue at 390px.");
} finally {
  await browser.close();
}
