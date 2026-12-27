// One contract on the published entry points of Preact, Svelte, React and Vue.
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import puppeteer from "puppeteer-core";
import { buildFixture, ensureBrowser, serve, withThemeStylesheet } from "./lib/harness.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");
const work = mkdtempSync(join(tmpdir(), "st-level-map-"));
const port = Number(process.env.SMOKE_CDP_PORT ?? 9333);
const tile = ".st-levelMap__tile";
const navigation = ".st-levelMap nav button";

let child;
let server;
let browser;
let page;
let cdp;
const errors = [];

const focusName = () => page.evaluate(() => document.activeElement.getAttribute("aria-label") ?? document.activeElement.textContent.trim());
const buttons = () => page.$$eval(navigation, (elements) => elements.map(({ disabled, type }) => ({ disabled, type })));
const events = () => page.evaluate(() => window.levelMapFixture.events);
const configure = (options) => page.evaluate((value) => window.levelMapFixture.configure(value), options);

async function open(framework, serverPort, options = {}) {
  await page.goto(`http://127.0.0.1:${serverPort}/?framework=${framework}`);
  await page.waitForFunction(() => !!window.levelMapFixture);
  await configure(options);
  await page.keyboard.press("Tab");
  assert.equal(await page.$eval("#opener", (item) => item === document.activeElement), true);
  await page.keyboard.press("Enter");
  await page.waitForSelector(tile);
}

async function tabBack() {
  await page.keyboard.down("Shift");
  await page.keyboard.press("Tab");
  await page.keyboard.up("Shift");
}

async function activateChapter(name, number) {
  await page.click(`button[aria-label="${name}"]`);
  assert.deepEqual((await events()).at(-1), ["chapter", number]);
}

async function checkAccessibility(locale) {
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const named = (role, name) => nodes.filter((node) => node.role?.value === role && node.name?.value === name);
  const headingName = locale === "fr" ? "Havre de Tressa 1" : "Tressa Haven 1";
  const heading = named("heading", headingName);
  assert.equal(heading.length, 1);
  assert.equal(heading[0].description?.value, locale === "fr" ? "Étoiles 9 / 45" : "Stars 9 / 45");
  assert.equal(named("region", headingName).length, 1);
  assert.equal(named("navigation", locale === "fr" ? "Chapitres" : "Chapters").length, 1);
  const locked = named("button", locale === "fr" ? "Niveau 2, verrouillé" : "Level 2, locked");
  assert.equal(locked.length, 1);
  assert(locked[0].properties.some((property) => property.name === "disabled" && property.value.value));
  assert.equal(named("button", locale === "fr" ? "Niveau 4, ouvert, 0 sur 3 étoiles" : "Level 4, open, 0 of 3 stars").length, 1);
  const artwork = nodes.filter((node) => node.role?.value === "image");
  assert.equal(artwork.length, 5);
  assert(artwork.every((node) => node.name.value.startsWith(locale === "fr" ? "Éclat " : "Shard ")));
  assert.equal(new Set(artwork.map((node) => node.name.value)).size, artwork.length);
}

async function checkBehavior(framework, serverPort) {
  await page.setViewport({ width: 740, height: 400, hasTouch: true });
  await open(framework, serverPort);
  await page.waitForFunction(() => document.activeElement.matches('[aria-current="step"]'));
  const current = "Level 4, open, 0 of 3 stars";
  assert.equal(await focusName(), current);
  const counts = await page.$$eval(tile, (tiles) => tiles.map((button) => ({
    disabled: button.disabled,
    ratingTag: button.querySelector(".st-rating")?.tagName ?? null,
    stars: button.querySelectorAll(".st-rating__star").length,
    filled: button.querySelectorAll(".st-rating__star--full").length,
    check: !!button.querySelector(".st-levelMap__check"),
    lock: !!button.querySelector(".lucide-lock"),
    nestedButtons: button.querySelectorAll("button").length,
  })));
  assert.equal(counts.length, 15);
  assert(counts.every((item) => item.nestedButtons === 0));
  assert.deepEqual(counts[0], { disabled: false, ratingTag: "SPAN", stars: 3, filled: 0, check: true, lock: false, nestedButtons: 0 });
  assert.deepEqual(counts[1], { disabled: true, ratingTag: null, stars: 0, filled: 0, check: false, lock: true, nestedButtons: 0 });
  assert.deepEqual([2, 6, 10].map((index) => counts[index].filled), [1, 2, 3]);
  assert.equal(counts[3].stars, 3);
  assert.equal(counts[3].filled, 0);
  assert.equal(await page.$$eval(".st-levelMap__reward", (rewards) => rewards.filter((item) => item.dataset.earned).length), 1);
  await checkAccessibility("en");

  await page.keyboard.press("ArrowLeft");
  assert.equal(await focusName(), "Level 3, passed, 1 of 3 stars");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await focusName(), "Level 1, passed, 0 of 3 stars");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await focusName(), "Level 1, passed, 0 of 3 stars");
  await page.keyboard.press("ArrowDown");
  assert.equal(await focusName(), "Level 11, passed, 3 of 3 stars");
  await page.keyboard.press("ArrowDown");
  assert.equal(await focusName(), "Level 11, passed, 3 of 3 stars");
  await page.keyboard.press("Home");
  assert.equal(await focusName(), "Level 1, passed, 0 of 3 stars");
  await page.keyboard.press("End");
  assert.equal(await focusName(), "Level 15, open, 0 of 3 stars");
  await page.keyboard.press("Tab");
  assert.equal(await focusName(), "Next chapter");
  await page.keyboard.press("Tab");
  assert.equal(await focusName(), "Back");
  await tabBack();
  assert.equal(await focusName(), "Next chapter");
  await tabBack();
  assert.equal(await focusName(), "Level 15, open, 0 of 3 stars");
  assert.equal(await page.$eval('[aria-current="step"]', (item) => item.getAttribute("aria-label")), current);
  assert.deepEqual(await events(), []);

  await page.keyboard.press("Enter");
  await page.keyboard.press("Home");
  await page.keyboard.press("Space");
  await page.click(`${tile}[aria-label^="Level 2,"]`);
  await page.click(`${tile}[aria-label^="Level 3,"]`);
  await page.tap(`${tile}[aria-label^="Level 4,"]`);
  assert.deepEqual(await events(), [["level", "15"], ["level", "1"], ["level", "3"], ["level", "4"]]);

  assert.deepEqual(await buttons(), [{ disabled: true, type: "button" }, { disabled: false, type: "button" }]);
  await activateChapter("Next chapter", 2);
  assert.equal(await page.$eval(".st-levelMap h2", (heading) => heading.textContent.trim()), "Tressa Haven 1");
  await configure({ number: 2 });
  await page.waitForFunction(() => document.activeElement.matches(".st-levelMap h2"));
  assert.equal(await focusName(), "Tressa Haven 2");
  assert.equal(await page.$$(".st-levelMap [aria-current]").then((elements) => elements.length), 0);
  assert((await buttons()).every((button) => !button.disabled));
  await page.keyboard.press("Tab");
  assert.equal(await focusName(), "Previous chapter");
  await page.keyboard.press("Tab");
  assert.equal(await focusName(), "Next chapter");
  await activateChapter("Next chapter", 3);
  await configure({ number: 3 });
  await page.waitForFunction(() => document.querySelectorAll(".st-levelMap__tile").length === 4);
  assert.equal(await page.$eval(".st-levelMap__header p", (item) => item.textContent.trim().replace(/\s+/g, " ")), "Stars 0 / 12");
  await configure({ scoring: "tiered" });
  await page.waitForFunction(() => document.querySelector(".st-levelMap__header p").textContent.includes("Levels passed"));
  assert.equal(await page.$eval(".st-levelMap__header p", (item) => item.textContent.trim().replace(/\s+/g, " ")), "Levels passed 0 / 4");
  assert.equal(await page.$$(".st-levelMap__reward").then((elements) => elements.length), 1);
  assert.deepEqual(await buttons(), [{ disabled: false, type: "button" }, { disabled: true, type: "button" }]);
  await page.click('button[aria-label="Next chapter"]');
  assert.deepEqual((await events()).at(-1), ["chapter", 3]);
  await configure({ chapterCount: null });
  await activateChapter("Next chapter", 4);
  await configure({ number: 4 });
  await page.waitForFunction(() => document.activeElement.textContent.trim() === "Tressa Haven 4");
  await activateChapter("Previous chapter", 3);

  await configure({ number: 1, chapterCount: 1, locale: "fr" });
  await page.waitForFunction(() => document.querySelector(".st-levelMap h2").textContent.trim() === "Havre de Tressa 1");
  assert.deepEqual(await buttons(), [{ disabled: true, type: "button" }, { disabled: true, type: "button" }]);
  assert.equal(await page.$eval(".st-levelMap__header p", (item) => item.textContent.trim().replace(/\s+/g, " ")), "Niveaux réussis 6 / 15");
  assert.equal(await page.$$eval(".st-levelMap__number .st-levelMap__check", (items) => items.length), 6);
  assert.equal(await page.$$eval(".st-levelMap__tile .st-rating", (items) => items.length), 0);
  await configure({ scoring: "stars", currentLevelId: "11" });
  await page.waitForFunction(() => !!document.querySelector(".st-rating"));
  assert.equal(await page.$$eval('[aria-current="step"] .st-rating__star--full', (items) => items.length), 3);
  await checkAccessibility("fr");
  const back = await page.$eval(".st-levelMap__dock .st-button", (item) => item.textContent.trim());
  assert.equal(back, "Retour");
  assert(back.length <= 15);
  await page.focus(".st-levelMap__dock .st-button");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement.id === "opener");
  assert.deepEqual((await events()).at(-1), ["back"]);

  await open(framework, serverPort, { currentLevelId: "22", dismissible: false });
  await page.waitForFunction(() => document.activeElement.matches(".st-levelMap h2"));
  assert.equal(await focusName(), "Tressa Haven 1");
  await page.keyboard.press("Escape");
  assert.deepEqual(await events(), []);
  assert.equal(await page.$(".st-levelMap__dock .st-button"), null);
}

async function setMedia(scheme, forced = false) {
  await cdp.send("Emulation.setEmulatedMedia", { features: [
    { name: "prefers-color-scheme", value: scheme },
    { name: "forced-colors", value: forced ? "active" : "none" },
  ] });
}

function readGeometry() {
  const map = document.querySelector(".st-levelMap");
  const tiles = [...map.querySelectorAll(".st-levelMap__tile")];
  const controls = [...map.querySelectorAll(".st-levelMap__dock button")];
  const current = map.querySelector('[aria-current="step"]');
  const currentStyle = getComputedStyle(current);
  const marker = getComputedStyle(current, "::before");
  const dock = map.querySelector(".st-levelMap__dock").getBoundingClientRect();
  const fitsX = (item) => item.left >= 0 && item.right <= innerWidth;
  return {
    viewport: [innerWidth, innerHeight],
    columns: tiles.filter((item) => item.offsetTop === tiles[0].offsetTop).length,
    minTarget: Math.min(...[...tiles, ...controls].flatMap((item) => {
      const rect = item.getBoundingClientRect();
      return [rect.width, rect.height];
    })),
    allWithinViewport: [...tiles, ...controls, ...map.querySelectorAll(".st-levelMap__reward")].every((item) => {
      const rect = item.getBoundingClientRect();
      return fitsX(rect) && rect.top >= 0 && rect.bottom <= innerHeight;
    }),
    clipped: tiles.some((item) => {
      const rect = item.getBoundingClientRect();
      return [...item.querySelectorAll(".st-rating svg")].some((star) => {
        const glyph = star.getBoundingClientRect();
        return glyph.left < rect.left || glyph.right > rect.right || glyph.top < rect.top || glyph.bottom > rect.bottom;
      });
    }),
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    dock: { bottom: dock.bottom, top: dock.top },
    dockChildrenBottom: Math.max(...controls.map((item) => item.getBoundingClientRect().bottom)),
    left: tiles[0].getBoundingClientRect().left,
    focus: currentStyle.outlineStyle === "solid" && parseFloat(currentStyle.outlineWidth) >= 2,
    marker: marker.content !== "none" && parseFloat(marker.width) > 0,
    background: currentStyle.backgroundColor,
  };
}

async function checkGeometry(framework, serverPort) {
  await page.setViewport({ width: 740, height: 400 });
  await open(framework, serverPort);
  await page.waitForFunction(() => document.activeElement.matches('[aria-current="step"]'));
  for (const [width, height] of [[1280, 800], [360, 760], [568, 320], [640, 360], [740, 400]]) {
    await page.setViewport({ width, height });
    let light;
    for (const [scheme, forced] of [["light", false], ["dark", false], ["light", true]]) {
      await setMedia(scheme, forced);
      const geometry = await page.evaluate(readGeometry);
      const label = `${framework} ${width}×${height} ${forced ? "forced colors" : scheme}`;
      assert.equal(geometry.columns, 5, label);
      assert(geometry.minTarget >= 44, `${label}: target ${geometry.minTarget}`);
      assert(geometry.allWithinViewport && geometry.scrollWidth === width && !geometry.clipped, `${label}: ${JSON.stringify(geometry)}`);
      assert(geometry.focus && geometry.marker, `${label}: current marker plus focus`);
      if (scheme === "light" && !forced) light = geometry.background;
      if (scheme === "dark") assert.notEqual(geometry.background, light, `${label}: action token changed`);
    }
  }
  await setMedia("light");
  await page.setViewport({ width: 568, height: 320 });
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 10, left: 29, right: 25, bottom: 20 } });
  const safe = await page.evaluate(() => {
    const map = document.querySelector(".st-levelMap");
    const dock = document.querySelector(".st-levelMap__dock");
    return [getComputedStyle(map).paddingTop, getComputedStyle(map).paddingLeft, getComputedStyle(map).paddingRight, getComputedStyle(dock).paddingBottom];
  });
  assert.deepEqual(safe, ["10px", "29px", "25px", "20px"]);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 0, left: 0, right: 0, bottom: 0 } });

  await page.setViewport({ width: 220, height: 260 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
  assert(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight));
  await page.keyboard.press("End");
  assert.equal(await focusName(), "Level 15, open, 0 of 3 stars");
  const zoom = await page.evaluate(readGeometry);
  assert(zoom.columns < 5 && zoom.minTarget >= 44 && zoom.scrollWidth === zoom.clientWidth && !zoom.clipped, JSON.stringify(zoom));
  const unobscured = await page.evaluate(() => {
    const last = document.activeElement.getBoundingClientRect();
    const dock = document.querySelector(".st-levelMap__dock").getBoundingClientRect();
    return { top: last.top, bottom: last.bottom, dockTop: dock.top };
  });
  assert(unobscured.top >= 0 && unobscured.bottom <= unobscured.dockTop, `${framework}: zoomed focus visibility ${JSON.stringify(unobscured)}`);
}

async function checkDocsDemo(serverPort) {
  await page.setViewport({ width: 740, height: 400 });
  await page.goto(`http://127.0.0.1:${serverPort}/?framework=demo`);
  await page.waitForSelector(`${tile}[aria-current="step"][aria-label^="Niveau 4,"]`);
  await page.click(`${tile}[aria-current="step"]`);
  await page.waitForSelector(".demo-actions");
  await page.click(".demo-actions button:first-child");
  await page.waitForFunction(() => document.querySelector(".demo-actions")?.children.length === 3);
  assert.deepEqual(await page.$$eval(".demo-actions button", buttons => buttons.map(button => button.textContent.trim())),
    ["Rejouer", "Suivant", "Niveaux"]);

  await page.focus("[data-map-opener]");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement.getAttribute("aria-label")?.startsWith("Niveau 6,"));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement.hasAttribute("data-map-opener"));
  assert.equal(await focusName(), "Niveaux");

  await page.keyboard.press("Enter");
  await page.waitForSelector(tile);
  await page.select(".difficulty select", "summit");
  await page.waitForFunction(() => document.querySelector(".st-levelMap__header p")?.textContent.includes("Niveaux réussis 3 / 15"));
  await page.reload();
  await page.waitForSelector(`${tile}[aria-current="step"][aria-label^="Niveau 3,"]`);
  assert.equal(await page.$eval(".difficulty select", (select) => select.value), "summit");
}

try {
  const outDir = await buildFixture({
    fixturesDir: join(here, "fixtures"),
    name: "level-map",
    plugins: [
      { name: "level-map-docs-alias", config: () => ({ resolve: { alias: { $lib: join(root, "apps/docs/src/lib") } } }) },
      svelte({ configFile: false }),
    ],
    outDir: join(work, "site"),
    logLevel: "error",
  });
  withThemeStylesheet(outDir, join(root, "packages/themes/css/sent-tech.css"));
  const hosted = await serve({ "": outDir });
  server = hosted.server;
  child = await ensureBrowser({ port, work });
  browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}` });
  page = await browser.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (error) => errors.push(error.message));
  cdp = await page.createCDPSession();
  for (const framework of ["preact", "svelte", "react", "vue", "vue-vapor"]) {
    await checkBehavior(framework, hosted.port);
    await checkGeometry(framework, hosted.port);
    assert.deepEqual(errors, []);
    console.log(`PASS ${framework}: keyboard, ARIA EN/FR, navigation, targets, responsive themes and safe area`);
  }
  await checkDocsDemo(hosted.port);
  assert.deepEqual(errors, []);
  console.log("PASS docs demo: victory bar, opener focus and saved difficulty");
} finally {
  await page?.close();
  const childExited = child && child.exitCode === null && child.signalCode === null
    ? once(child, "exit")
    : undefined;
  if (childExited && browser?.connected) {
    await browser.close();
  } else {
    await browser?.disconnect();
    child?.kill();
  }
  await childExited;
  server?.close();
  rmSync(work, { recursive: true, force: true, maxRetries: 5 });
}
