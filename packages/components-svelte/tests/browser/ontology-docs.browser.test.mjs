// Build the Svelte, themes and canvas packages first, then set CHROME_BIN and
// run npm run test:browser:ontology-docs -w packages/components-svelte.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import puppeteer from "puppeteer-core";
import { build } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const [{ output }] = await build({
  configFile: false,
  envFile: false,
  logLevel: "error",
  plugins: [svelte({ configFile: false })],
  resolve: { alias: { $lib: path("../../../../apps/docs/src/lib") } },
  build: {
    write: false,
    lib: { entry: path("./ontology-demo.js"), formats: ["iife"], name: "OntologyDemo" }
  }
});
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN || "/usr/bin/chromium" });
const failures = [];
function check(name, ok, actual) {
  if (!ok) failures.push(`${name}: ${JSON.stringify(actual)}`);
  else console.log("PASS", name);
}

function luminance(rgb) {
  const [r, g, b] = rgb.map(channel => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function checkHoverText(tooltip, mode) {
  const { background, fontSize, texts } = await tooltip.evaluate((el, mode) => {
    document.documentElement.dataset.colorMode = mode;
    // Dark tokens use OKLCH. Let Chromium convert both modes to sRGB.
    const ctx = document.createElement("canvas").getContext("2d");
    function rgb(color) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    }
    const card = getComputedStyle(el);
    const selectors = ["[data-hovercard-title]", "[data-hovercard-excerpt]", "dt", "dd", "[data-hovercard-provenance]"];
    const texts = selectors.map(selector => {
      const node = el.querySelector(selector);
      const { color, fontSize } = getComputedStyle(node);
      return { selector, color: rgb(color), fontSize, paragraph: node.matches("p") };
    });
    return { background: rgb(card.backgroundColor), fontSize: card.fontSize, texts };
  }, mode);
  const bg = luminance(background);
  check(`${mode} hover uses the inverse surface`, mode === "light" ? bg < 0.5 : bg > 0.5, background);
  for (const text of texts) {
    const fg = luminance(text.color);
    const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    check(`${mode} hover ${text.selector} contrast >= 4.5:1 (${ratio.toFixed(2)}:1)`, ratio >= 4.5, { ...text, background, ratio });
    if (text.paragraph) check(`${mode} hover ${text.selector} keeps card font size`, text.fontSize === fontSize, text);
  }
}

try {
  const page = await browser.newPage();
  page.on("pageerror", (error) => { console.error(error); failures.push(error.message); });
  await page.setViewport({ width: 1440, height: 900 });
  async function mountDemo() {
    await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1">
      <div class="docs-shell"><div class="docs-body"><aside></aside><div class="docs-content-area">
      <main class="docs-main"></main></div></div></div><div id="probe"></div>`);
    for (const asset of output) {
      if (asset.fileName.endsWith(".css")) await page.addStyleTag({ content: asset.source });
    }
    await page.addScriptTag({ content: output.find((asset) => asset.isEntry).code });
    await page.waitForSelector("#probe svg", { timeout: 5000 });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished)));
  }
  await mountDemo();
  // Keep the prose override even if the docs later exempt demo paragraphs.
  await page.addStyleTag({ content: `
    .docs-main p { color: #475569; font-size: 1rem; }
    .docs-main dt, .docs-main dd, .docs-main span { color: #475569; }
  ` });
  for (const [side, selector] of [["top", ".ontologyHover button"], ["start", "#probe .st-hoverCard__trigger button"]]) {
    const button = await page.$(selector);
    await button.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await button.hover();
    const tooltip = await page.waitForSelector(".st-hoverCard--placed", { timeout: 3000 });
    if (side === "top") {
      await checkHoverText(tooltip, "light");
      await checkHoverText(tooltip, "dark");
      await page.evaluate(() => { document.documentElement.dataset.colorMode = "light"; });
    }
    const rect = await tooltip.boundingBox();
    const anchor = await button.boundingBox();
    const fits = await tooltip.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth && Array.from(el.children).every((child) => {
        const r = child.getBoundingClientRect();
        return r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom;
      });
    });
    const gap = side === "top" ? anchor.y - rect.y - rect.height : anchor.x - rect.x - rect.width;
    check(`${side} hover contains its content`, fits && Math.abs(gap - 8) < 1, { rect, gap });
    {
      const x = side === "top" ? anchor.x + anchor.width / 2 : anchor.x - 4;
      const y = side === "top" ? anchor.y - 4 : anchor.y + anchor.height / 2;
      await page.mouse.move(x, y);
      await wait(500);
      const stayedOpen = await tooltip.evaluate(el => el.isConnected);
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await wait(200);
      check(`slow pointer crosses ${side} hover gap`, stayedOpen && await tooltip.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.isConnected && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), { gap });
    }
    await page.mouse.move(1, 1);
    await page.waitForSelector(".st-hoverCard--placed", { hidden: true, timeout: 2000 });
  }

  for (const selector of ["#probe svg", "#probe > .st-entityCard"]) {
    const metrics = await page.$eval(selector, (card) => {
      const rect = (role) => card.querySelector(`[data-entity-card-${role}]`).getBoundingClientRect();
      const badge = card.querySelector("[data-entity-card-badges]");
      const range = document.createRange();
      range.selectNodeContents(badge);
      const ink = range.getBoundingClientRect();
      return {
        badgeWidth: rect("badges").width,
        ink: ink.width,
        gap: rect("name").left - ink.right,
        type: !!card.querySelector("[data-entity-card-type]"),
        kindGap: rect("kind").left - rect("title").right,
        foldGap: rect("fold").left - rect("kind").right
      };
    });
    check(`${selector} subtype badge clears name`, metrics.ink > 0 && metrics.badgeWidth >= metrics.ink - 1 && metrics.gap > 0 && metrics.type, metrics);
    check(`${selector} header columns do not overlap`, metrics.kindGap > 0 && metrics.foldGap > 0, metrics);
  }
  for (const width of [1440, 390]) {
    if (width === 390) {
      await page.setViewport({ width, height: 844, hasTouch: true, isMobile: true });
      await mountDemo();
    }
    await page.$eval("#probe", (el) => el.remove());
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const cards = await page.$$eval(".ontologyCard [data-entity-card]", (cards) => cards.map((card) => {
      const name = card.querySelector("[data-entity-card-name]");
      const box = card.getBoundingClientRect();
      const title = card.querySelector("[data-entity-card-title]").getBoundingClientRect();
      const kind = card.querySelector("[data-entity-card-kind]").getBoundingClientRect();
      return {
        titleGap: kind.left - title.right, width: box.width, right: box.right, available: card.parentElement.clientWidth,
        height: box.height, measured: Number(card.dataset.entityCardHeight),
        font: getComputedStyle(name).fontSize, line: name.getBoundingClientRect().height,
        boxed: !!card.querySelector("[data-entity-card-subtype-box]")
      };
    }));
    check(`${width} demo fits without sideways scrolling`, cards.length === 4 &&
      cards.every(c => c.width <= c.available && c.right <= width) &&
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), cards);
    check(`${width} demo shows Barker subtype`, cards.some(c => c.boxed), cards);
    check(`${width} cards match measured font and height`, cards.every(c =>
      c.titleGap > 0 && c.font === "18px" && c.line <= 24 && c.height === c.measured), cards);
  }
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
