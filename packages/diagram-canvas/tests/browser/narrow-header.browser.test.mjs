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
 * - at every width: the painted occurrence identities equal the fixture's own
 *   inventory (`window.narrowHeader.expected`) before any geometry is read, so
 *   a card or a zone the figure never painted fails the run instead of being
 *   filtered out (r4 P2-3); the identities a box was actually read from equal
 *   that inventory too, and every box has a positive width and height, so a
 *   wrapper that lost its painted card or zone frame fails as well (r5 P2);
 *   every PAINTED card box lies inside the painted box of its enclosing
 *   expanded zone, resolved from the semantic parent ids in
 *   `window.narrowHeader.parents` rather than from a geometric guess, so a card
 *   escaped from its zone is reported and never skipped (r3 P2-1); every
 *   expanded zone paints its expected title lines; and a title is either the
 *   original text word for word or, when ellipsized as a last resort, a
 *   non-empty head of that original word sequence that ends on a word boundary
 *   (`Gover…` for `Governance`, or a bare `…`, is rejected — r4 P2-1). No edge
 *   label covers a zone title.
 *
 * Run after building diagram-canvas and the themes package:
 *   CHROME_BIN=/path/to/chromium node packages/diagram-canvas/tests/browser/narrow-header.browser.test.mjs
 * Set `NARROW_HEADER_CDP` (for example `http://127.0.0.1:9333`) to drive a
 * Chromium that is already running, over CDP, instead of launching one — the
 * way `CommentAuthorship.browser.test.mjs` does. The witness then detaches at
 * the end instead of closing the browser. Port 9222 is never used.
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
// An already-running Chromium (the lane's, on 9333) instead of a new one.
const CDP_URL = process.env.NARROW_HEADER_CDP;
if (CDP_URL?.endsWith(":9222") === true) throw new Error("port 9222 is the workstation browser; point NARROW_HEADER_CDP at the lane Chromium");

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
  // Every painted node carries `data-scene-kind`; the frame is the painted box
  // of a zone, the card element the painted box of a card.
  const nodes = [...figure.querySelectorAll(".st-diagramSceneFigure-node")].map((el) => ({
    el,
    occ: el.getAttribute("data-scene-occurrence"),
    kind: el.getAttribute("data-scene-kind"),
  }));
  const zones = nodes
    .filter((node) => node.kind === "zone")
    .map((node) => ({ el: node.el, occ: node.occ, box: box(node.el.querySelector(".st-diagramZone--expanded")) }))
    .filter((zone) => zone.box !== null);
  const cards = nodes
    .filter((node) => node.kind === "card")
    .map((node) => ({ occ: node.occ, box: box(node.el.querySelector(".st-diagramCard")) }))
    .filter((card) => card.box !== null);
  // Every painted node, null boxes included: a card or a zone that never
  // painted would otherwise be filtered out and escape verification (r4
  // P2-3). The test compares these identities with the fixture's own
  // inventory before it looks at any geometry.
  const rendered = {
    zones: nodes.filter((node) => node.kind === "zone").map((node) => node.occ).sort(),
    cards: nodes.filter((node) => node.kind === "card").map((node) => node.occ).sort(),
  };
  // The identities the two lists above kept — the ones every geometry
  // assertion below actually reads a box from. A wrapper that outlives its
  // painted card or zone frame vanishes from them, so the test compares these
  // with the inventory as well, an exact set equality and not a subset (r5
  // P2). `dimensionless` closes the other half of the same hole: a box that
  // exists but paints nothing (0 x 0) satisfies containment trivially, so
  // every box must have a positive width and height.
  const measured = {
    zones: zones.map((zone) => zone.occ).sort(),
    cards: cards.map((card) => card.occ).sort(),
  };
  const dimensionless = [];
  const requireSize = (what, occ, b) => {
    if (b === null) dimensionless.push(`${what} ${occ}: no box`);
    else if (!(b.width > 0 && b.height > 0)) dimensionless.push(`${what} ${occ}: ${b.width} x ${b.height}`);
  };
  for (const zone of zones) requireSize("zone", zone.occ, zone.box);
  for (const card of cards) requireSize("card", card.occ, card.box);
  // Containment is resolved from the semantic parent (the document's `contains`
  // relations), never from a geometric guess: a card whose semantic parent is
  // not a painted expanded zone is reported, never skipped.
  const parents = window.narrowHeader.parents;
  const zoneBox = new Map(zones.map((zone) => [zone.occ, zone.box]));
  const cardOverflow = [];
  const unassigned = [];
  let contained = 0;
  for (const card of cards) {
    const parent = parents[card.occ];
    const holder = parent === undefined ? undefined : zoneBox.get(parent);
    if (holder === undefined || card.box === null) {
      unassigned.push(`${card.occ} -> ${parent ?? "no semantic parent"}`);
      continue;
    }
    contained += 1;
    const over = Math.max(
      holder.left - card.box.left,
      card.box.right - holder.right,
      holder.top - card.box.top,
      card.box.bottom - holder.bottom,
    );
    if (over > 0.5) cardOverflow.push(`${card.occ} over ${parent} by ${over.toFixed(1)} px`);
  }
  // Zone title lines, joined the way the header paints them. An ellipsized
  // last line is a last resort, but the text it shows must still be the head
  // of the original title, word for word, in order — and it must end on a
  // word boundary: `Gover…` for `Governance`, or a bare `…`, hides a word the
  // reader cannot recover and is never a valid truncation (r4 P2-1).
  const titles = window.narrowHeader.titles;
  const joinLines = (lines) => {
    let joined = "";
    lines.forEach((line, index) => {
      joined += (index === 0 || /[·/_.-]$/.test(lines[index - 1]) ? "" : " ") + line.trim();
    });
    return joined;
  };
  /** True when `prefix` is a non-empty head of `full` that the next character of `full` closes at a word boundary. */
  const isWordBoundaryPrefix = (prefix, full) =>
    prefix.length > 0
    && full.startsWith(prefix)
    && (prefix.length === full.length || !/[\p{L}\p{N}]/u.test(full.charAt(prefix.length)));
  const brokenTitles = [];
  const missingTitles = [];
  for (const zone of zones) {
    const lines = [...zone.el.querySelectorAll(".st-diagramZone-header .st-diagramCard-title")].map((line) => line.textContent ?? "");
    const full = (titles[zone.occ] ?? "").replace(/\s+/g, " ").trim();
    if (full === "" || lines.length === 0) {
      missingTitles.push(`${zone.occ}: ${JSON.stringify(lines)} for ${JSON.stringify(full)}`);
      continue;
    }
    const ellipsized = lines.at(-1).endsWith("…");
    const shown = ellipsized ? [...lines.slice(0, -1), lines.at(-1).slice(0, -1)] : lines;
    const joined = joinLines(shown).trim();
    const matches = ellipsized ? isWordBoundaryPrefix(joined, full) : joined === full;
    if (!matches) brokenTitles.push(`${zone.occ}: ${JSON.stringify(lines)} vs ${JSON.stringify(full)}`);
  }
  const headerTexts = zones.map((zone) => ({
    occ: zone.occ,
    box: box(zone.el.querySelector(".st-diagramZone-header .st-diagramCardHeader-text") ?? zone.el.querySelector(".st-diagramZone-header")),
  }));
  for (const text of headerTexts) requireSize("zone header", text.occ, text.box);
  const labelsOverTitles = [];
  for (const label of figure.querySelectorAll(".st-diagramSceneFigure-edgeLabel")) {
    const lb = box(label);
    for (const text of headerTexts) {
      if (text.box === null) continue;
      const ix = Math.min(lb.right, text.box.right) - Math.max(lb.left, text.box.left);
      const iy = Math.min(lb.bottom, text.box.bottom) - Math.max(lb.top, text.box.top);
      if (ix > 1 && iy > 1) labelsOverTitles.push(`${label.textContent?.trim()} over ${text.occ}`);
    }
  }
  const figureBox = box(figure);
  const titleBox = box(figure.querySelector(".st-diagramSceneFigure-title"));
  const controlsBox = box(figure.querySelector(".st-diagramSceneFigure-controls"));
  requireSize("figure", "figure", figureBox);
  requireSize("title", "title", titleBox);
  requireSize("controls", "controls", controlsBox);
  return {
    layoutTarget: figure.getAttribute("data-layout-target"),
    header: figure.getAttribute("data-header"),
    zoom: figure.getAttribute("data-zoom"),
    // compileTheme scopes the tokens to [data-st-theme="sent-tech"] (set on <body> by narrow-header.ts).
    themed: getComputedStyle(figure).getPropertyValue("--st-color-blue-60").trim() !== "",
    figure: figureBox,
    title: titleBox,
    controls: controlsBox,
    zones: zones.length,
    cards: cards.length,
    rendered,
    measured,
    dimensionless,
    contained,
    cardOverflow,
    unassigned,
    brokenTitles,
    missingTitles,
    labelsOverTitles,
  };
}

let browser;
let profile;
try {
  await server.listen();
  const address = server.httpServer.address();
  if (CDP_URL === undefined) {
    profile = mkdtempSync(path.join(tmpdir(), "narrow-header-chrome-profile-"));
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, userDataDir: profile, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  } else {
    browser = await puppeteer.connect({ browserURL: CDP_URL, defaultViewport: null });
  }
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
        // Identities before geometry (r4 P2-3): a card or a zone the figure
        // never painted is missing from `rendered`, so it can no longer slip
        // through the box filters.
        const expected = await page.evaluate(() => window.narrowHeader.expected);
        assert.deepEqual(geometry.rendered.cards, [...expected.cards].sort(), `${label}: painted cards vs the fixture's cards`);
        assert.deepEqual(geometry.rendered.zones, [...expected.zones].sort(), `${label}: painted zones vs the fixture's zones`);
        // The wrappers above can all be there while the painted card or zone
        // frame under one of them never rendered: every geometry assertion
        // below reads `measured`, so those identities must equal the inventory
        // exactly, and no box may be dimensionless (r5 P2).
        assert.deepEqual(geometry.measured.cards, [...expected.cards].sort(), `${label}: measured cards vs the fixture's cards`);
        assert.deepEqual(geometry.measured.zones, [...expected.zones].sort(), `${label}: measured zones vs the fixture's zones`);
        assert.deepEqual(geometry.dimensionless, [], `${label}: boxes without a positive width and height`);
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
        assert.deepEqual(geometry.unassigned, [], `${label}: painted cards without a painted enclosing zone`);
        assert.equal(geometry.contained, geometry.cards, `${label}: every painted card is checked against its zone`);
        assert.deepEqual(geometry.cardOverflow, [], `${label}: painted cards outside their painted zone`);
        assert.deepEqual(geometry.missingTitles, [], `${label}: zones without their title lines`);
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
  // A connected browser belongs to the lane: detach, never shut it down.
  if (browser !== undefined) {
    if (CDP_URL === undefined) await browser.close();
    else browser.disconnect();
  }
  await server.close();
  if (profile !== undefined) rmSync(profile, { recursive: true, force: true });
}
console.log("narrow phone geometry passed for svelte and vue");
