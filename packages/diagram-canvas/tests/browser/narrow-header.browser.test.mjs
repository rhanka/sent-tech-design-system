/**
 * Rendered phone geometry for `DiagramSceneFigure` with the production
 * theme (hf-narrow Fix-2 P2-1, extended by Fix-3 P2-C).
 *
 * jsdom has no layout, so header, card and zone geometry can only be seen
 * in a browser. This witness mounts the real Svelte and Vue hosts on the
 * composed website scene, with the compiled sent-tech theme (real fonts,
 * borders and paddings), in Chromium and asserts, at each viewport width:
 *
 * - 360 / 390 / 414 / 480 px: `data-layout-target="narrow"` (the single
 *   NARROW_MAX_WIDTH threshold), `data-header="stacked"`, the title row
 *   strictly above the controls row and at least 90 % of the header width.
 * - 520 px: no narrow layout target (above 480), but the figure is still
 *   below 600 px, so `data-header="stacked"` and the same header rows.
 * - 900 px: no `data-header`, title and controls share the first row.
 * - at every width: every PAINTED card box lies inside the painted box of
 *   its enclosing expanded zone (Fix-3 P1-A: the narrow column is sized for
 *   the display scale, cards are painted at their anatomy width), every
 *   zone title is broken at word boundaries only (or ellipsized as a last
 *   resort), and no edge label covers a zone title.
 *
 * Run after building diagram-canvas and the themes package:
 *   CHROME_BIN=/path/to/chromium node packages/diagram-canvas/tests/browser/narrow-header.browser.test.mjs
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { createServer } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";

const PHONE_WIDTHS = [360, 390, 414, 480];
const HEADER_ONLY_WIDTH = 520;
const WIDE_WIDTH = 900;

const server = await createServer({
  configFile: false, envDir: false,
  root: fileURLToPath(new URL("../../../../", import.meta.url)),
  plugins: [svelte(), vue()],
  optimizeDeps: { noDiscovery: true, include: ["svelte", "svelte/internal/client", "vue", "@lucide/svelte"] },
  // No HMR: a repository-wide file watcher can exhaust the inotify limit.
  server: { host: "127.0.0.1", port: 0, watch: null },
});

/** In-page geometry: header rows, painted cards against their zones, zone title lines, labels. */
function readGeometry() {
  const figure = document.querySelector("figure.st-diagramSceneFigure");
  const box = (el) => {
    if (el === null || el === undefined) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
  };
  const occOf = (el) => el.closest("[data-scene-occurrence]")?.getAttribute("data-scene-occurrence") ?? null;
  const zones = [...figure.querySelectorAll(".st-diagramZone--expanded")].map((el) => ({ el, occ: occOf(el), box: box(el) }));
  // Cards painted inside a zone node (a zone header reuses the card title class, not the card root).
  const cards = [...figure.querySelectorAll(".st-diagramCard")]
    .map((el) => ({ el, occ: occOf(el), box: box(el) }))
    .filter((card) => !zones.some((zone) => zone.occ === card.occ));
  const cardOverflow = [];
  let contained = 0;
  for (const card of cards) {
    const anchorX = card.box.left + Math.min(card.box.width, 40) / 2;
    const anchorY = card.box.top + card.box.height / 2;
    // The enclosing zone: the smallest zone node holding the card's left anchor.
    const holder = zones
      .filter((zone) => {
        const node = zone.el.closest("[data-scene-occurrence]").getBoundingClientRect();
        return anchorX >= node.left && anchorX <= node.right && anchorY >= node.top && anchorY <= node.bottom;
      })
      .sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0];
    if (holder === undefined) continue;
    contained += 1;
    const over = Math.max(
      holder.box.left - card.box.left,
      card.box.right - holder.box.right,
      holder.box.top - card.box.top,
      card.box.bottom - holder.box.bottom,
    );
    if (over > 0.5) cardOverflow.push(`${card.occ} over ${holder.occ} by ${over.toFixed(1)} px`);
  }
  const titles = window.narrowHeader.titles;
  const brokenTitles = [];
  for (const zone of zones) {
    const lines = [...zone.el.querySelectorAll(".st-diagramZone-header .st-diagramCard-title")].map((line) => line.textContent ?? "");
    const full = (titles[zone.occ] ?? "").replace(/\s+/g, " ").trim();
    if (full === "" || lines.length === 0) continue;
    if (lines.at(-1).endsWith("…")) continue; // last-resort ellipsis, still a word-boundary break before it
    let joined = "";
    lines.forEach((line, index) => {
      joined += (index === 0 || /[·/_.-]$/.test(lines[index - 1]) ? "" : " ") + line.trim();
    });
    if (joined !== full) brokenTitles.push(`${zone.occ}: ${JSON.stringify(lines)} vs ${JSON.stringify(full)}`);
  }
  const headerTexts = zones.map((zone) => ({
    occ: zone.occ,
    box: box(zone.el.querySelector(".st-diagramZone-header .st-diagramCardHeader-text") ?? zone.el.querySelector(".st-diagramZone-header")),
  })).filter((entry) => entry.box !== null);
  const labelsOverTitles = [];
  for (const label of figure.querySelectorAll(".st-diagramSceneFigure-edgeLabel")) {
    const lb = box(label);
    for (const text of headerTexts) {
      const ix = Math.min(lb.right, text.box.right) - Math.max(lb.left, text.box.left);
      const iy = Math.min(lb.bottom, text.box.bottom) - Math.max(lb.top, text.box.top);
      if (ix > 1 && iy > 1) labelsOverTitles.push(`${label.textContent?.trim()} over ${text.occ}`);
    }
  }
  return {
    layoutTarget: figure.getAttribute("data-layout-target"),
    header: figure.getAttribute("data-header"),
    zoom: figure.getAttribute("data-zoom"),
    // compileTheme scopes the tokens to [data-st-theme="sent-tech"] (set on <body> by narrow-header.ts).
    themed: getComputedStyle(figure).getPropertyValue("--st-color-blue-60").trim() !== "",
    figure: box(figure),
    title: box(figure.querySelector(".st-diagramSceneFigure-title")),
    controls: box(figure.querySelector(".st-diagramSceneFigure-controls")),
    zones: zones.length,
    cards: cards.length,
    contained,
    cardOverflow,
    brokenTitles,
    labelsOverTitles,
  };
}

let browser;
let profile;
try {
  await server.listen();
  const address = server.httpServer.address();
  profile = mkdtempSync(path.join(tmpdir(), "narrow-header-chrome-profile-"));
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, userDataDir: profile, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  for (const host of ["svelte", "vue"]) {
    for (const width of [...PHONE_WIDTHS, HEADER_ONLY_WIDTH, WIDE_WIDTH]) {
      const page = await browser.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
      await page.setViewport({ width, height: 844, isMobile: width < 600, hasTouch: width < 600 });
      await page.goto(`http://127.0.0.1:${address.port}/packages/diagram-canvas/tests/browser/narrow-header.html?host=${host}`, { timeout: 180_000 });
      try {
        await page.waitForFunction(
          () => {
            const figure = document.querySelector("figure.st-diagramSceneFigure");
            return figure !== null
              && !figure.hasAttribute("data-scene-layout-pending")
              && figure.querySelector("[data-scene-occurrence]") !== null;
          },
          { timeout: 180_000 },
        );
        await page.evaluate(() => document.fonts.ready);
        const geometry = await page.evaluate(readGeometry);
        assert.notEqual(geometry.title, null, `${host} ${width}: no title`);
        assert.notEqual(geometry.controls, null, `${host} ${width}: no controls`);
        assert.notEqual(geometry.figure, null, `${host} ${width}: no figure`);
        const label = `${host} ${width}px (target=${geometry.layoutTarget}, header=${geometry.header}, zoom=${geometry.zoom})`;
        assert.ok(geometry.themed, `${label}: the sent-tech theme is not applied`);
        if (PHONE_WIDTHS.includes(width)) {
          assert.equal(geometry.layoutTarget, "narrow", `${label}: narrow layout target`);
        }
        if (width === HEADER_ONLY_WIDTH) {
          assert.notEqual(geometry.layoutTarget, "narrow", `${label}: must not be narrow above 480`);
        }
        if (width < 600) {
          assert.equal(geometry.header, "stacked", `${label}: stacked header attribute`);
          assert.ok(
            geometry.title.bottom <= geometry.controls.top + 1,
            `${label}: title bottom ${geometry.title.bottom} not above controls top ${geometry.controls.top}`,
          );
          const ratio = geometry.title.width / geometry.figure.width;
          assert.ok(ratio >= 0.9, `${label}: title/figure width ratio ${ratio.toFixed(3)}`);
        } else {
          assert.equal(geometry.header, null, `${label}: no stacked header on a wide figure`);
          assert.ok(
            geometry.title.right <= geometry.controls.left + 1,
            `${label}: wide title should sit beside controls`,
          );
        }
        assert.ok(geometry.zones > 0 && geometry.contained > 0, `${label}: no card found inside a zone (${geometry.zones} zones, ${geometry.cards} cards)`);
        assert.deepEqual(geometry.cardOverflow, [], `${label}: painted cards outside their painted zone`);
        assert.deepEqual(geometry.brokenTitles, [], `${label}: zone titles broken inside a word`);
        assert.deepEqual(geometry.labelsOverTitles, [], `${label}: edge labels over zone titles`);
        assert.deepEqual(errors, [], `${host} ${width}: browser errors`);
        console.log(`ok ${label}: ${geometry.contained}/${geometry.cards} cards inside ${geometry.zones} zones, titles whole words, header rows ok`);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser?.close();
  await server.close();
  if (profile !== undefined) rmSync(profile, { recursive: true, force: true });
}
console.log("narrow phone geometry passed for svelte and vue");
