import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import puppeteer from "puppeteer-core";
import { build, preview } from "vite";

const root = fileURLToPath(new URL("fixtures/diagram-bilingual/", import.meta.url));
const outDir = await mkdtemp(join(tmpdir(), "st-diagram-bilingual-"));
const config = { root, configFile: false, envDir: false, logLevel: "error", build: { outDir } };
const captureDir = process.env.DIAGRAM_CAPTURE_DIR;
const failures = [];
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
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  for (const scene of ["atlas", "archimate"]) {
    for (const lang of ["fr", "en"]) {
      for (const width of [390, 1440]) {
        const name = `${scene}-${lang}-${width}`;
        await page.setViewport({ width, height: width === 390 ? 844 : 900 });
        await page.goto(`${server.resolvedUrls.local[0]}?scene=${scene}&lang=${lang}`);
        await page.waitForSelector("[data-scene-occurrence]", { timeout: 2000 });
        const result = await page.evaluate(async () => {
          await document.fonts.ready;
          const details = document.querySelector("[data-scene-legend] > details");
          if (details) details.open = true;
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

          function measure(text, box) {
            const range = document.createRange();
            range.selectNodeContents(text);
            const bounds = box.getBoundingClientRect();
            const rect = range.getBoundingClientRect();
            const font = getComputedStyle(text);
            const tolerance = 0.5;
            return {
              text: text.textContent,
              font: font.font,
              fontSize: parseFloat(font.fontSize),
              bounds: bounds.toJSON(),
              rect: rect.toJSON(),
              fits: rect.width > 0 && rect.height > 0
                && rect.left >= bounds.left - tolerance && rect.right <= bounds.right + tolerance
                && rect.top >= bounds.top - tolerance && rect.bottom <= bounds.bottom + tolerance,
            };
          }
          const title = [...document.querySelectorAll(".st-diagramCard-title")]
            .filter((line) => line.closest(".st-diagramCard")?.getAttribute("aria-label")?.startsWith("Coordination interservices"))
            .map((line) => ({
              ...measure(line, line.closest(".st-diagramCard")),
              lineBox: line.getBoundingClientRect().toJSON(),
              lines: (() => {
                const range = document.createRange();
                range.selectNodeContents(line);
                return range.getClientRects().length;
              })(),
            }));
          const pills = [...document.querySelectorAll("[data-scene-label] > span")]
            .map((text) => measure(text, text.parentElement));
          const legend = document.querySelector("[data-scene-legend]");
          const rows = [...(legend?.querySelectorAll(".st-diagramSceneFigure-legendLabel") ?? [])]
            .map((text) => ({
              ...measure(text, text.closest("li")),
              frameFits: measure(text, legend).fits,
            }));
          const portrait = document.querySelector(".st-diagramSceneFigure-portrait");
          return {
            title,
            pills,
            rows,
            portraitScreen: Boolean(portrait?.querySelector("svg.lucide-smartphone rect")),
            kickers: [...document.querySelectorAll('[data-archimate-role="kicker"]')]
              .map((element) => element.textContent.trim()),
          };
        });
        assert.ok(result.portraitScreen, `${name} portrait button should show a screen`);
        if (scene === "atlas") {
          assert.equal(result.title.map((line) => line.text).join(" "), "Coordination interservices des demandes urgentes");
          assert.ok(result.title.length >= 2 && result.title.length <= 3, name);
          for (const line of result.title) {
            assert.equal(line.fontSize, 32, name);
            if (line.lines !== 1 || !line.fits) failures.push(`${name} title line ${JSON.stringify(line)}`);
          }
          for (const [index, line] of result.title.entries()) {
            const previous = result.title[index - 1];
            if (previous && line.lineBox.top < previous.lineBox.bottom - 0.5) failures.push(`${name} title lines overlap`);
          }
          assert.deepEqual(result.pills.map((pill) => pill.text).sort(),
            lang === "fr" ? ["proposé", "vérification"] : ["audit", "proposed"], name);
          assert.deepEqual(result.rows.map((row) => row.text), lang === "fr"
            ? ["Lien proposé", "vérification", "Élément proposé", "Zone repliée [+]"]
            : ["Proposed link", "audit", "Proposed element", "Folded zone [+]"], name);
          for (const pill of result.pills) {
            if (!pill.fits) failures.push(`${name} pill ${JSON.stringify(pill)}`);
          }
          for (const row of result.rows) {
            if (!row.fits || !row.frameFits) failures.push(`${name} legend row ${JSON.stringify(row)}`);
          }
        }
        if (scene === "archimate") {
          assert.ok(result.kickers.some((kicker) => kicker.includes(lang === "fr" ? "MÉTIER" : "BUSINESS")), name);
          assert.deepEqual(result.rows, [], name);
        }
        if (captureDir) {
          await page.screenshot({ path: join(captureDir, `${name}.png`) });
          await writeFile(join(captureDir, `${name}.json`), JSON.stringify(result, null, 2) + "\n");
        }
      }
    }
  }
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(failures, []);
  console.log("PASS DiagramSceneFigure pills and legend rows in French and English at 390 and 1440 px");
} finally {
  try {
    await browser?.close();
  } finally {
    if (server) await new Promise((resolve) => server.httpServer.close(resolve));
    await rm(outDir, { recursive: true, force: true });
  }
}
