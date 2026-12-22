/**
 * Chrome witness for DecisionDossier, on the sample dossier of the docs page.
 *
 * It checks what jsdom cannot see: a choice and a comment reach the YAML
 * answer, a zone folds and unfolds, leaf cards carry no toggle, the page never
 * scrolls sideways at 1440 and 412 px, a phone shows the same drawing zoomed
 * out, and both colour modes paint readable text.
 *
 * Run after building the Svelte package closure:
 *   CHROME_BIN=/path/to/chrome npm run test:browser:decision-dossier -w @sentropic/design-system-svelte
 * DOSSIER_ARTIFACTS=<dir> also writes full-page screenshots.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import puppeteer from "puppeteer-core";
import { build } from "vite";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const ARTIFACTS = process.env.DOSSIER_ARTIFACTS;
if (ARTIFACTS) mkdirSync(ARTIFACTS, { recursive: true });

// The sample lives in the docs app, whose tsconfig extends one SvelteKit generates.
execFileSync("npx", ["--no-install", "svelte-kit", "sync"], { cwd: join(ROOT, "apps/docs"), stdio: "inherit" });

// One bundle, answered from memory: the page loads nothing over the network, so
// a busy or changing network cannot fail the run.
const PAGE = "packages/components-svelte/tests/browser/decision-dossier.html";
const ORIGIN = "http://dossier.test/";
const MIME = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", png: "image/png" };
const { output } = await build({
  configFile: false, envDir: false, publicDir: false, root: ROOT, base: "/", logLevel: "error",
  plugins: [svelte({ onwarn: () => {} })],
  resolve: { alias: { $lib: join(ROOT, "apps/docs/src/lib") } },
  build: { write: false, minify: false, modulePreload: false, rollupOptions: { input: join(ROOT, PAGE) } },
});
const files = new Map(output.map((file) => [file.fileName, file.type === "chunk" ? file.code : file.source]));
function answer(request) {
  const url = request.url();
  if (!url.startsWith(ORIGIN)) return request.continue();
  const name = new URL(url).pathname.slice(1);
  const body = files.get(name);
  return request.respond(body === undefined
    ? { status: 404, body: `missing ${name}` }
    : { contentType: MIME[name.split(".").at(-1)] ?? "application/octet-stream", body: typeof body === "string" ? body : Buffer.from(body) });
}
let browser;

async function open({ width, height, scheme, query = "" }) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }, { name: "prefers-reduced-motion", value: "reduce" }]);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.setRequestInterception(true);
  page.on("request", answer);
  await page.goto(`${ORIGIN}${PAGE}${query}`);
  await ready(page);
  return { page, errors, close: () => context.close() };
}

/** Every scene is painted: a card, a table, a flow node or the sequence drawing. */
const ready = (page) => page.waitForFunction(() => {
  const figures = [...document.querySelectorAll(".st-diagramSceneFigure")];
  return figures.length === 5 && figures.every((figure) => figure.querySelector("[data-scene-occurrence], svg.st-diagramSequence"));
}, { timeout: 30_000 });
const yaml = (page) => page.$eval(".st-decisionDossier__yaml", (element) => element.textContent);
const shot = (page, name) => ARTIFACTS && page.screenshot({ path: join(ARTIFACTS, `${name}.png`), fullPage: true });

const measure = (page) => page.evaluate(async () => {
  const image = document.querySelector(".st-decisionDossier img"); // lazy: loaded when it comes into view
  image.scrollIntoView();
  await image.decode();
  scrollTo(0, 0);
  const box = (element) => { const { left, top, width, height } = element.getBoundingClientRect(); return { left, top, width, height }; };
  const luminance = (color) => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (selector) => {
    const element = document.querySelector(selector);
    let surface = element;
    while (surface && getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)") surface = surface.parentElement;
    const [a, b] = [luminance(getComputedStyle(element).color), luminance(getComputedStyle(surface ?? document.body).backgroundColor)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  return {
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll(".st-decisionDossier *")]
      .filter((element) => !element.closest(".st-diagramSceneFigure, .st-decisionDossier__yaml, svg, [data-chart-list]"))
      .filter((element) => { const { left, right, width } = element.getBoundingClientRect(); return width > 1 && (left < -1 || right > document.documentElement.clientWidth + 1); })
      .map((element) => element.className || element.localName).slice(0, 5),
    surface: luminance(getComputedStyle(document.querySelector(".st-decisionDossier__card")).backgroundColor),
    contrast: [".st-decisionDossier__title", ".st-decisionDossier__yaml", ".st-decisionDossier__hint", ".st-decisionDossier__consequence"].map(contrast),
    cards: [...document.querySelector(".st-diagramSceneFigure").querySelectorAll("[data-scene-occurrence]")].map(box),
    image: image.naturalWidth,
    clipped: [...document.querySelectorAll(".st-diagramSceneFigure-viewport")].flatMap((frame) => {
      const outer = frame.getBoundingClientRect();
      return [...frame.querySelectorAll("[data-scene-occurrence], svg.st-diagramSequence")]
        .filter((item) => { const inner = item.getBoundingClientRect(); return inner.left < outer.left - 1 || inner.top < outer.top - 1 || inner.right > outer.right + 1 || inner.bottom > outer.bottom + 1; })
        .map((item) => item.getAttribute("data-scene-occurrence") ?? "sequence");
    }),
    chartText: Math.min(...[...document.querySelectorAll(".st-decisionDossierChart svg text")].map((text) => parseFloat(getComputedStyle(text).fontSize) * text.getScreenCTM().a)),
  };
});

function assertPage(name, state, scheme) {
  assert.equal(state.overflow, 0, `${name}: horizontal scroll of ${state.overflow}px`);
  assert.deepEqual(state.escaping, [], `${name}: elements outside the page`);
  assert.ok(scheme === "dark" ? state.surface < 0.2 : state.surface > 0.8, `${name}: surface luminance ${state.surface}`);
  assert.ok(state.contrast.every((ratio) => ratio >= 4.5), `${name}: contrast ${state.contrast}`);
  assert.deepEqual(state.clipped, [], `${name}: drawing cut by its frame`);
  assert.ok(state.chartText >= 9.5, `${name}: chart text painted at ${state.chartText}px`);
  assert.ok(state.image > 0, `${name}: image not loaded`);
}

try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, headless: true, args: ["--no-sandbox"] });

  const wide = await open({ width: 1440, height: 900, scheme: "light" });
  const { page } = wide;
  const wideState = await measure(page);
  assertPage("1440 light", wideState, "light");
  await shot(page, "1440-light");

  // A choice and a comment reach the answer.
  assert.equal((await yaml(page)).match(/choix: sans_reponse/g).length, 2);
  await page.click('[data-dossier-question="stockage"] [data-dossier-option="base"] input');
  await page.type('[data-dossier-comment="stockage"] textarea', "Attendre l'été : \"oui\"");
  await page.type('[data-dossier-comment=""] textarea', "Vu.");
  const answer = await yaml(page);
  assert.match(answer, /option: base/);
  assert.ok(answer.includes(`"Attendre l'été : \\"oui\\""`), answer);
  assert.match(answer, /commentaire_general: "Vu\."/);

  // The keyboard moves the choice inside its question only.
  await page.focus('[data-dossier-question="conservation"] [data-dossier-option="un-an"] input');
  await page.keyboard.press("ArrowDown");
  assert.match(await yaml(page), /option: trois-ans/);
  assert.match(await yaml(page), /option: base/);

  // A zone folds and unfolds; only a card that contains cards has a toggle.
  const figure = ".st-decisionDossier__card .st-diagramSceneFigure";
  const scene = () => page.$eval(figure, (element) => ({
    cards: element.querySelectorAll("[data-scene-occurrence]").length,
    toggles: [...element.querySelectorAll("button[aria-expanded]")].map((button) => [button.closest("[data-scene-occurrence]")?.getAttribute("data-scene-occurrence"), button.getAttribute("aria-expanded")]),
  }));
  const opened = await scene();
  assert.equal(opened.cards, 11);
  assert.deepEqual(opened.toggles.map(([entity]) => entity).sort(), ["occurrence:e.access", "occurrence:e.core", "occurrence:e.data"]);
  await page.click(`${figure} [data-scene-occurrence="occurrence:e.core"] button[aria-expanded]`);
  await page.waitForFunction((selector) => document.querySelector(selector).querySelectorAll("[data-scene-occurrence]").length === 8, { timeout: 10_000 }, figure);
  assert.deepEqual((await scene()).toggles.find(([entity]) => entity === "occurrence:e.core"), ["occurrence:e.core", "false"]);
  await page.focus(`${figure} [data-scene-occurrence="occurrence:e.core"] button[aria-expanded]`);
  await page.keyboard.press("Enter");
  await page.waitForFunction((selector) => document.querySelector(selector).querySelectorAll("[data-scene-occurrence]").length === 11, { timeout: 10_000 }, figure);

  // Without clipboard access the copy button offers the selected text, and the host gets the answer.
  await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied")) } }); });
  await page.evaluate(() => [...document.querySelectorAll("[data-dossier-answer] button")].at(-1).click());
  await page.waitForSelector("[data-dossier-answer] textarea[readonly]", { timeout: 10_000 });
  const copied = await page.evaluate(() => { const field = document.activeElement; return { text: field.value?.slice(field.selectionStart, field.selectionEnd), answers: window.answers }; });
  assert.equal(copied.text.trim(), copied.answers[0].trim());
  assert.match(copied.text, /option: trois-ans/);

  // The draft survives a reload.
  await page.reload();
  await ready(page);
  await page.waitForFunction(() => document.querySelector(".st-decisionDossier__yaml").textContent.includes("option: base"), { timeout: 10_000 });
  assert.match(await yaml(page), /commentaire_general: "Vu\."/);
  assert.deepEqual(wide.errors, []);
  await wide.close();
  console.log("ok 1440 light: choice, comments, keyboard, fold, copy fallback, draft");

  for (const [width, height, scheme] of [[1440, 900, "dark"], [412, 915, "light"]]) {
    const other = await open({ width, height, scheme });
    assertPage(`${width} ${scheme}`, await measure(other.page), scheme);
    await shot(other.page, `${width}-${scheme}`);
    assert.deepEqual(other.errors, []);
    await other.close();
    console.log(`ok ${width} ${scheme}: layout`);
  }

  const phone = await open({ width: 412, height: 915, scheme: "dark" });
  const phoneState = await measure(phone.page);
  assertPage("412 dark", phoneState, "dark");
  await shot(phone.page, "412-dark");
  // Same drawing, only smaller: every card keeps its place relative to the first one.
  const shape = (cards) => cards.map(({ left, top }) => [left, top].map((value, axis) => (value - [cards[0].left, cards[0].top][axis]) / cards[0].width));
  shape(phoneState.cards).forEach((point, index) => point.forEach((value, axis) =>
    assert.ok(Math.abs(value - shape(wideState.cards)[index][axis]) < 0.02, `412 dark: card ${index} moved`)));
  assert.deepEqual(phone.errors, []);
  await phone.close();
  console.log("ok 412 dark: no sideways scroll, same drawing zoomed out");

  for (const [width, height, scheme] of [[1440, 900, "dark"], [412, 915, "light"]]) {
    const other = await open({ width, height, scheme });
    await other.page.click('[data-dossier-question="stockage"] [data-dossier-option="base"] input');
    await other.page.goto(`${ORIGIN}${PAGE}?readonly`);
    await ready(other.page);
    await other.page.waitForSelector('[data-dossier-option="base"].st-decisionDossier__option--selected', { timeout: 10_000 });
    assertPageReadOnly(await other.page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      controls: document.querySelectorAll(".st-decisionDossier input, .st-decisionDossier textarea, .st-decisionDossier__yaml").length,
    })), `${width} ${scheme}`);
    await shot(other.page, `${width}-${scheme}-readonly`);
    assert.deepEqual(other.errors, []);
    await other.close();
    console.log(`ok ${width} ${scheme}: read only`);
  }
} finally {
  await browser?.close();
}

function assertPageReadOnly({ overflow, controls }, name) {
  assert.equal(overflow, 0, `${name}: horizontal scroll of ${overflow}px`);
  assert.equal(controls, 0, `${name}: read only still shows ${controls} answer controls`);
}
