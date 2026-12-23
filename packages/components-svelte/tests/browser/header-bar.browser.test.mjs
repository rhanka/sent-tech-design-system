/**
 * AppChrome under the header bar check of `@sentropic/design-system-skills`,
 * in a real Chromium, against the component source.
 *
 * Run with:  node packages/components-svelte/tests/browser/header-bar.browser.test.mjs
 * (CHROME_BIN set, skills package built). Without a browser every test fails.
 * HEADER_BAR_ARTIFACTS=<dir> also writes captures of the bar, for a check by eye.
 */
import { after, before, test } from "node:test";
import assert from "node:assert";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { JSDOM } from "jsdom";
import puppeteer from "puppeteer-core";
import { createServer } from "vite";
import { checkHeaderBar, probeHeaderBar } from "../../../skills/dist/header-bar.js";

const FIXTURE = fileURLToPath(new URL("./fixtures/header-bar", import.meta.url));
const NONCE = "st-header-bar";
const WIDTHS = [390, 412, 767, 768, 769, 1199, 1200, 1440];
const common = {
  fr: { brand: "Accueil", language: "Langue", identity: "Compte de Person Example" },
  en: { brand: "Home", language: "Language", identity: "Account of Person Example" }
};
const stop = { fr: { safety: "Arrêter tout contrôle à distance" }, en: { safety: "Stop all remote control" } };
const EXPECTED = {
  pages: {
    fr: { ...common.fr, navigation: ["Documents", "Espaces", "Menu"], services: ["Commentaires, 3", "Actions de la page"] },
    en: { ...common.en, navigation: ["Documents", "Spaces", "Menu"], services: ["Comments, 3", "Page actions"] }
  },
  remote: { fr: { ...common.fr, ...stop.fr }, en: { ...common.en, ...stop.en } }
};
/** Two controls that Pages puts in the bar, not changed here: their touch area is small, and the page menu keeps the focus. */
const KNOWN = /HB-2 "(Commentaires, 3|Comments, 3|Actions de la page|Page actions)" is|HB-8 .* does not give the focus back to "(Actions de la page|Page actions)"/;
let server;
let browser;
let page;
let origin;

before(async () => {
  assert.ok(process.env.CHROME_BIN, "CHROME_BIN is not set: AppChrome was not checked.");
  server = await createServer({
    configFile: false,
    root: FIXTURE,
    cacheDir: join(tmpdir(), "st-header-bar-browser-vite"),
    logLevel: "error",
    plugins: [svelte({ configFile: false })],
    html: { cspNonce: NONCE },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: {
      host: "127.0.0.1", port: 0, fs: { strict: false }, hmr: false, watch: null,
      headers: { "Content-Security-Policy": `style-src 'self' 'nonce-${NONCE}'` }
    }
  });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.violations = [];
    document.addEventListener("securitypolicyviolation", (event) => window.violations.push(event.violatedDirective));
  });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function open(site, { lang = "en", width = 1440, text = 100 } = {}) {
  await page.setViewport({ width, height: 900 });
  await page.goto(`${origin}/index.html?site=${site}&lang=${lang}`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__fixtureReady && document.querySelector(".st-appChrome"));
  await page.evaluate((size) => { document.documentElement.style.fontSize = `${size}%`; }, text);
}
const submissions = () => page.evaluate(() => window.submissions);
const probe = async (expected, rules) =>
  (await probeHeaderBar(page, expected, { rules, review: "#review", submissions })).map((f) => `${f.ruleId} ${f.message}`);
const trigger = (name) => `.st-appChrome [aria-expanded][aria-label="${name}"]`;

for (const site of ["pages", "remote"]) {
  test(`${site}: order, touch areas, safety, nothing cut and menus, at eight widths, two languages, 100 and 200 % of text`, async () => {
    const found = [];
    for (const width of WIDTHS) for (const lang of ["fr", "en"]) for (const text of [100, 200]) {
      await open(site, { lang, width, text });
      found.push(...(await probe(EXPECTED[site][lang])).map((finding) => `${width} px, ${lang}, ${text} %: ${finding}`));
    }
    assert.deepStrictEqual(found.filter((finding) => !KNOWN.test(finding)), []);
  });
}

test("the markup has one known finding: the visible word of the comments button (HB-2, lot A9)", async () => {
  for (const [site, known] of [["remote", []], ["pages", ['header-bar/HB-2 Service "Comments, 3" shows the text "Comments 3".']]]) {
    await open(site);
    const { document } = new JSDOM(await page.content()).window;
    assert.deepStrictEqual(checkHeaderBar(document, EXPECTED[site].en).map((f) => `${f.ruleId} ${f.message}`), known);
  }
});

const FULL = { ...EXPECTED.remote.en, navigation: ["Documents", "Spaces", "Menu"] };
test("one tap on safety shows the review and submits nothing, whichever menu is open", async () => {
  for (const [width, services, menus] of [
    [1440, ["Theme", "Light", "GitHub"], ["Theme", "Language"]],
    // The drawer holds the link: the check finds it there.
    [412, ["GitHub"], ["Menu", "Language"]]
  ]) for (const menu of menus) {
    await open("remote-full", { width });
    await page.click(trigger(menu));
    assert.strictEqual(await page.$eval(trigger(menu), (el) => el.ariaExpanded), "true");
    assert.deepStrictEqual(await probe({ ...FULL, services }, ["HB-3", "HB-7", "HB-8"]), [], `${width} px, ${menu}`);
    assert.strictEqual(await submissions(), 0);
  }
});

test("a change of width with a menu open keeps the bar correct", async () => {
  await open("remote-full");
  await page.click(trigger("Language"));
  await page.setViewport({ width: 390, height: 900 });
  assert.deepStrictEqual(await probe({ ...FULL, services: [] }, ["HB-1", "HB-3", "HB-7"]), []);
  await open("remote-full", { width: 390 });
  await page.click(trigger("Menu"));
  await page.setViewport({ width: 1440, height: 900 });
  assert.deepStrictEqual(await probe({ ...FULL, services: ["Theme", "Light", "GitHub"] }), []);
});

test("the component needs no style attribute under a strict page policy", async () => {
  await open("remote-full");
  assert.strictEqual(await page.$$eval(".st-appChrome [style]", (nodes) => nodes.length), 0);
  assert.deepStrictEqual(await page.evaluate(() => window.violations), []);
});

const ARTIFACTS = process.env.HEADER_BAR_ARTIFACTS;
if (ARTIFACTS) {
  test("captures of the bar, light and dark", async () => {
    mkdirSync(ARTIFACTS, { recursive: true });
    for (const site of ["pages", "remote", "remote-full"]) for (const width of [412, 768, 1440]) for (const mode of ["light", "dark"]) {
      await open(site, { width });
      await page.evaluate((value) => { document.documentElement.dataset.colorMode = value; }, mode);
      if (site === "remote-full") await page.click(trigger(width === 412 ? "Menu" : "Language"));
      // The change of colours is animated: take the capture once it is finished.
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
      const height = site === "remote-full" ? 480 : 160;
      await page.screenshot({ path: join(ARTIFACTS, `${site}-${width}-${mode}.png`), clip: { x: 0, y: 0, width, height } });
    }
  });
}
