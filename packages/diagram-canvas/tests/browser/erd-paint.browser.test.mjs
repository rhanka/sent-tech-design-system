/**
 * Chrome witness for the ERD paint correction (ERD DESIGN-r2 §11.4, lot L1).
 *
 * The unit audit proves the serialized markup; this proves the picture a reader
 * gets. It mounts both permanent fixtures at 992 (900 px viewport) and 380
 * (844 px viewport) and asserts, from the used geometry of the mounted SVG:
 *
 * - every card paints exactly the frame the layout computed (no nested
 *   percentage-sized viewport inflating it), on a phone one focus card per
 *   strip on its owning entity plus one reference card per strip whose ends are
 *   different entities, plus one card per entity owning no relationship
 *   (DESIGN-r2 §9.1/§9.4);
 * - no card-on-card overlap and no card outside the viewBox;
 * - no line breaks inside a word and no token a standalone document cannot
 *   resolve;
 * - two markers per relationship are visible, read from the raster of the
 *   isolated document and from a hit test run at every scroll offset, never from
 *   an element count;
 * - the card surface, ink and the CSS size of every text category against the
 *   readability floors of §3.1 (body >= 11, title >= 12, pill >= 8);
 * - the document stays inside the viewport width.
 *
 * Run after building diagram-canvas:
 *   CHROME_BIN=/snap/bin/chromium node packages/diagram-canvas/tests/browser/erd-paint.browser.test.mjs
 * Set ERD_PNG_DIR to also write one full-page PNG per case.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { createServer } from "vite";

const FIXTURES = {
  "erd-hub-12": { entities: 12, relations: 20 },
  "erd-core-4": { entities: 4, relations: 3 },
};
const VIEWPORTS = [{ width: 992, height: 900 }, { width: 380, height: 844 }];
// A phone plan paints strips (DESIGN-r2 §9.4): one card per entity plus one
// reference card per relationship whose two ends belong to different entities.
const PHONE_MAX_WIDTH = 390;
const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const pngDir = process.env.ERD_PNG_DIR;
if (pngDir !== undefined) mkdirSync(pngDir, { recursive: true });

// The fixtures are the acceptance baseline: their shape is read from disk, not
// duplicated here, so a fixture edit cannot silently relax the page assertions.
const scenes = {};
for (const name of Object.keys(FIXTURES)) {
  const scene = JSON.parse(readFileSync(join(repoRoot, "packages/diagram-canvas/tests/fixtures/erd", name + ".json"), "utf8"));
  assert.equal(scene.classes.length, FIXTURES[name].entities, `${name}: entity count`);
  assert.equal(scene.relations.length, FIXTURES[name].relations, `${name}: relationship count`);
  scenes[name] = scene;
}
// A phone plan paints strips (DESIGN-r2 §9.1/§9.4): one panel per owning
// entity, one focus card per strip of that panel — a panel owning three
// relationships repeats its own card three times, so every strip starts on the
// edge of its own card — plus one reference card per strip whose two ends
// belong to different entities, plus one card per entity owning no strip.
// Mirrored from the fixture, never read back from the plan: the §9.1 owner is
// the endpoint with more incident ends (ties go to the target).
const ownerOfRelation = name => {
  const scene = scenes[name];
  const incident = new Map();
  for (const relation of scene.relations)
    for (const end of [relation.from, relation.to]) incident.set(end.class, (incident.get(end.class) ?? 0) + 1);
  return relation => {
    const from = relation.from.class, to = relation.to.class;
    if (from === to) return from;
    return (incident.get(from) ?? 0) > (incident.get(to) ?? 0) ? from : to;
  };
};
const phoneCards = name => {
  const scene = scenes[name];
  const owner = ownerOfRelation(name);
  const owned = new Map();
  for (const relation of scene.relations) {
    const entity = owner(relation);
    owned.set(entity, (owned.get(entity) ?? 0) + 1);
  }
  const panels = [...owned.keys(), ...scene.classes.map(entity => entity.name).filter(entity => !owned.has(entity))];
  const focus = panels.reduce((total, entity) => total + Math.max(1, owned.get(entity) ?? 0), 0);
  const references = scene.relations.filter(relation => relation.from.class !== relation.to.class).length;
  return focus + references;
};
const paintedCards = (name, width) => width <= PHONE_MAX_WIDTH ? phoneCards(name) : FIXTURES[name].entities;
// Readability floors of DESIGN-r2 §3.1 in CSS px: body 18-unit text, 24-unit
// title, 12-unit pill label, at the paint zoom the reader gets.
const CSS_FLOORS = { body: 11, title: 12, pill: 8 };

const server = await createServer({
  configFile: false, envDir: false, root: repoRoot,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: "127.0.0.1", port: 0, watch: { ignored: ["**/tmp/**", "**/node_modules/**", "**/.site-marketing-wt/**"] } },
});
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  // ERD_BROWSER_URL (for example http://127.0.0.1:9333) attaches to the one
  // Chromium already running instead of starting a second one.
  browser = process.env.ERD_BROWSER_URL ? await puppeteer.connect({ browserURL: process.env.ERD_BROWSER_URL }) : await puppeteer.launch({
    executablePath: process.env.CHROME_BIN ?? "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  for (const [name, expected] of Object.entries(FIXTURES)) {
    for (const viewport of VIEWPORTS) {
      const label = `${name}@${viewport.width}`;
      const page = await browser.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      // Load failures surface as a missing `erdPaint` timeout; console noise from
      // a changed network stack is not a paint defect.
      page.on("console", message => { if (message.type() === "error" && !message.text().includes("Failed to load resource")) errors.push(message.text()); });
      await page.setViewport({ width: viewport.width, height: viewport.height, deviceScaleFactor: 1 });
      try {
        await page.goto(`http://127.0.0.1:${address.port}/packages/diagram-canvas/tests/browser/erd-paint.html?fixture=${name}&width=${viewport.width}`, { timeout: 120_000 });
        await page.waitForFunction(() => window.erdPaint?.ready === true, { timeout: 120_000 });
        const report = await page.evaluate(() => window.erdPaint.measure());

        assert.equal(report.fixture, name, `${label}: fixture`);
        assert.equal(report.width, viewport.width, `${label}: target width`);
        assert.deepEqual(errors, [], `${label}: browser errors`);
        assert.deepEqual(report.warnings, [], `${label}: layout warnings`);
        assert.equal(report.deterministic, true, `${label}: two renders differ`);

        // 1. Painted bounds equal computed bounds, in world units.
        assert.equal(report.cards.length, paintedCards(name, viewport.width), `${label}: cards`);
        for (const card of report.cards) {
          assert.notEqual(card.layout, null, `${label}: ${card.occurrence} missing from the scene model`);
          assert.ok(Math.abs(card.translate[0] - card.layout.x) <= 1e-6, `${label}: ${card.occurrence} translate x ${card.translate[0]} vs ${card.layout.x}`);
          assert.ok(Math.abs(card.translate[1] - card.layout.y) <= 1e-6, `${label}: ${card.occurrence} translate y ${card.translate[1]} vs ${card.layout.y}`);
          for (const [key, value] of [["width", card.layout.width], ["height", card.layout.height]])
            assert.ok(Math.abs(card.surface[key] - value) <= 0.01, `${label}: ${card.occurrence} painted ${key} ${card.surface[key]} vs computed ${value}`);
          assert.ok(Math.abs(card.surface.x) <= 0.01 && Math.abs(card.surface.y) <= 0.01, `${label}: ${card.occurrence} painted origin ${card.surface.x},${card.surface.y}`);
          // Blink's group box adds half the card stroke on the outer edges and
          // nothing more: a nested percentage viewport would blow it up.
          const box = card.bbox, frame = card.surface;
          assert.ok(box.x >= -0.76 && box.y >= -0.76, `${label}: ${card.occurrence} group box ${JSON.stringify(box)} starts before the frame`);
          assert.ok(box.x + box.width <= frame.width + 0.76 && box.y + box.height <= frame.height + 0.76, `${label}: ${card.occurrence} group box ${JSON.stringify(box)} exceeds the frame ${JSON.stringify(frame)}`);
          assert.equal(card.percentageSized, false, `${label}: ${card.occurrence} paints through a nested SVG`);
          // The cards are the frame, so the painted CSS box is the layout box scaled by the paint zoom.
          assert.ok(Math.abs(card.client.width - card.layout.width * report.cssPerWorld) <= 2, `${label}: ${card.occurrence} css width ${card.client.width}`);
        }
        assert.equal(report.nestedSvgs, 0, `${label}: nested svg viewports`);
        assert.equal(report.overlaps, 0, `${label}: painted card overlaps`);
        assert.equal(report.outsideViewBox, 0, `${label}: cards outside the viewBox`);
        assert.deepEqual(report.cardTextOverflow, [], `${label}: text painted outside its card`);
        assert.ok(Math.abs(report.cssPerWorld - report.displayScale) <= 0.01, `${label}: css/world ${report.cssPerWorld} vs display scale ${report.displayScale}`);
        assert.ok(Math.abs(report.root.widthAttribute - report.root.width) <= 1, `${label}: intrinsic width ${report.root.widthAttribute} vs painted ${report.root.width}`);
        // The drawing fits the reading width: the plan commits its own scale
        // (DESIGN-r2 §3), so no width scrolls horizontally. On a phone the
        // strips paint at their own scale (§9.4), which fits the viewport.
        assert.ok(report.page.scrollWidth <= viewport.width, `${label}: page scrolls horizontally (${report.page.scrollWidth} > ${viewport.width})`);

        // 2. Isolated surfaces the standalone document resolves on its own.
        assert.deepEqual(report.unresolvedTokens, [], `${label}: unresolved tokens ${report.unresolvedTokens.join(", ")}`);
        for (const card of report.cards) {
          assert.equal(card.surfaceFill, "rgb(255, 255, 255)", `${label}: ${card.occurrence} surface fill ${card.surfaceFill}`);
          assert.equal(card.surfaceStroke, "rgb(100, 116, 139)", `${label}: ${card.occurrence} surface stroke ${card.surfaceStroke}`);
          assert.equal(card.textFill, "rgb(23, 32, 51)", `${label}: ${card.occurrence} text ink ${card.textFill}`);
        }
        for (const surface of report.cardSurfaces) {
          for (const pixel of surface.rightEdge)
            assert.deepEqual(pixel, [100, 116, 139, 255], label + " continuous inset border on " + surface.occurrence);
          const { r, g, b, a } = surface.centre;
          // White body or subtle header band: both are card surfaces; a transparent
          // or dark pixel means the isolated document lost its surface token.
          assert.ok(a === 255 && Math.min(r, g, b) >= 240, `${label}: ${surface.occurrence} raster surface rgb(${r},${g},${b})/${a}`);
          assert.ok(surface.titleBand.ink > 0, `${label}: ${surface.occurrence} paints no title ink in the isolated raster`);
        }

        // 3. Two visible markers per relationship, from the raster and the hit test.
        assert.equal(report.markers.length, expected.relations * 2, `${label}: markers`);
        const perRelationship = Object.values(report.markersPerRelationship);
        assert.equal(perRelationship.length, expected.relations, `${label}: relationships carrying markers`);
        assert.deepEqual([...new Set(perRelationship)], [2], `${label}: markers per relationship ${JSON.stringify(report.markersPerRelationship)}`);
        assert.equal(report.markersWithInk, report.markers.length, `${label}: ${report.markers.length - report.markersWithInk} markers paint no ink in the isolated raster`);
        // Every marker is hit-tested: the page scrolls the document to its end
        // instead of sampling the first viewport only.
        assert.equal(report.markersSampled, report.markers.length, `${label}: ${report.markers.length - report.markersSampled} markers never reached a visible offset`);
        // Grid widths hold every marker uncovered, and the phone strips do too
        // now that panels route on their own plan (§9.4): no covered marker is
        // tolerated at any width.
        assert.equal(report.markersVisible, report.markers.length, `${label}: ${report.markers.length - report.markersVisible} markers are covered at the hit point`);
        assert.equal(report.paintOrder.cardsBeforeMarkers, true, `${label}: card layer paints above the markers`);

        // 4. No mid-word cut, and every relationship label is an r7 pill.
        assert.deepEqual(report.midWordBreaks, [], `${label}: mid-word breaks`);
        assert.equal(report.labels.total, expected.relations, `${label}: labels`);
        assert.equal(report.labels.pills, expected.relations, `${label}: pill labels`);

        // 5. Text resolves to the component tokens, at the paint zoom.
        const bodySize = viewport.width <= PHONE_MAX_WIDTH ? 14 : 18;
        assert.ok(report.textSizes.card.includes(bodySize), `${label}: missing ${bodySize} px body text`);
        assert.ok(report.textSizes.card.includes(24), `${label}: no 24 px title text`);
        // DESIGN-r2 §8.1: planned pills paint 12-unit text (the old 18-unit
        // scene label size belongs to the non-ERD label path).
        assert.deepEqual(report.textSizes.labels, [12], `${label}: label sizes ${report.textSizes.labels}`);
        assert.ok(report.minTextCss > 0 && report.maxTextCss > report.minTextCss, `${label}: text css range ${report.minTextCss}..${report.maxTextCss}`);
        // The floors are the readable sizes of §3.1, read from the painted
        // categories at the paint zoom — not merely « positive ».
        for (const [category, floor] of Object.entries(CSS_FLOORS))
          assert.ok(report.cssFloors[category] !== null && report.cssFloors[category] >= floor, `${label}: ${category} text paints at ${report.cssFloors[category]} CSS px, floor ${floor}`);
        assert.ok(report.raster.natural.width > 0, `${label}: isolated SVG did not rasterize`);

        if (pngDir !== undefined) {
          const file = join(pngDir, `${name}-${viewport.width}-after.png`);
          await page.screenshot({ path: file, fullPage: true });
          console.log(`png ${file}`);
        }
        // The component label colours can remain light even under an explicit dark theme.
        await page.addStyleTag({ path: join(repoRoot, "packages/themes/css/sent-tech.css") });
        const dark = await page.evaluate(() => {
          const root = document.documentElement;
          root.dataset.stTheme = "sent-tech";
          root.dataset.colorMode = "dark";
          const frame = document.querySelector("#frame");
          frame.style.backgroundColor = "var(--st-semantic-surface-default)";
          frame.style.color = "var(--st-semantic-text-primary)";
          const theme = getComputedStyle(frame);
          const pills = [...frame.querySelectorAll("[data-erd-pill]")];
          return {
            surface: theme.backgroundColor,
            matching: pills.filter(pill =>
              getComputedStyle(pill.querySelector("rect")).fill === theme.backgroundColor &&
              getComputedStyle(pill.querySelector("text")).fill === theme.color).length,
          };
        });
        assert.notEqual(dark.surface, "rgb(255, 255, 255)", `${label}: dark surface`);
        assert.equal(dark.matching, expected.relations, `${label}: themed dark pills`);
        console.log(`ok ${label} cards=${report.cards.length} markers=${report.markers.length} ink=${report.markersWithInk} sampled=${report.markersSampled}/${report.markersVisible} labels=${report.labels.pills}/${report.labels.total} text=${report.minTextCss}..${report.maxTextCss}px scale=${report.displayScale} viewBox=${report.viewBox.width}x${report.viewBox.height}`);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  if (process.env.ERD_BROWSER_URL) await browser?.disconnect();
  else await browser?.close();
  await server.close();
}
