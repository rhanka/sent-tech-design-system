/**
 * Browser witness for Lot 5 native SVG navigation (CDP 9333 ONLY — never 9222).
 *
 * 1. Renders the single-file static HTML fixture (`svg-links-static.html`) from
 *    the live TypeScript implementation (inline SVGs, zero scripts, zero external
 *    requests — the OneDrive HTML viewer and static Pages case).
 * 2. Connects to the running Chromium on CDP http://127.0.0.1:9333.
 * 3. Exercises the fixture under BOTH:
 *    - `file://` (single-file offline / OneDrive viewer case — asserts ZERO external
 *      network requests and zero scripts);
 *    - `http://127.0.0.1:<port>/` (static Pages HTML case).
 * 4. Verifies every browser acceptance gate:
 *    - keyboard Tab reaches linked SVG groups;
 *    - focus ring (`.diagram-focus-ring`) becomes visibly stroked on keyboard focus;
 *    - Enter follows a local `#fragment` (`location.hash` updates, target exists);
 *    - pointer click works on a linked node AND on a linked edge shaft;
 *    - `<title>` tooltip text is readable;
 *    - external-arrow count equals external-entity count and external URI survives
 *      XML escaping intact in DOM;
 *    - zero nested `<a>`, zero `<button>`, zero duplicate SVG `id`s across all
 *      inline SVGs in the document;
 *    - geometry (`viewBox` and painted occurrence rects) matches the unlinked SVG.
 */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";
import { createServer as createViteServer } from "vite";

const CDP_URL = "http://127.0.0.1:9333";
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const staticHtmlPath = join(here, "svg-links-static.html");

// Step 1: generate the single-file static HTML fixture from the live renderer.
const vite = await createViteServer({
  configFile: false,
  envDir: false,
  root: repoRoot,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null },
  appType: "custom",
});

let html;
let EXTERNAL_TEST_URI;
let EXTERNAL_EDGE_URI;
let EXTERNAL_CARD_URI;
try {
  const mod = await vite.ssrLoadModule(join(here, "svg-links-fixture.ts"));
  html = mod.buildStaticSvgLinksHtml();
  EXTERNAL_TEST_URI = mod.EXTERNAL_TEST_URI;
  EXTERNAL_EDGE_URI = mod.EXTERNAL_EDGE_URI;
  EXTERNAL_CARD_URI = mod.EXTERNAL_CARD_URI;
} finally {
  await vite.close();
}

// Verify static single-file constraints before writing.
assert.ok(!/<script\b/i.test(html), "Static HTML fixture must contain zero <script> tags");
assert.ok(!/<link\b[^>]+href=/i.test(html), "Static HTML fixture must contain zero external <link> tags");
assert.ok(!/@import\b/i.test(html), "Static HTML fixture must contain zero CSS @import rules");
writeFileSync(staticHtmlPath, html, "utf8");

// Step 2: serve the same static HTML over local HTTP for the Pages host check.
const httpServer = createHttpServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(html);
});
await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
const { port } = httpServer.address();
const httpUrl = `http://127.0.0.1:${port}/svg-links-static.html`;
const fileUrl = pathToFileURL(staticHtmlPath).href;

// Step 3: connect strictly to CDP 9333 (never 9222).
const browser = await puppeteer.connect({ browserURL: CDP_URL });

async function runHostChecks(mode, url) {
  const page = await browser.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const externalRequests = [];

  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("request", (req) => {
    const reqUrl = req.url();
    if (mode === "file" && !reqUrl.startsWith("file://")) externalRequests.push(reqUrl);
    if (mode === "http" && !reqUrl.startsWith(`http://127.0.0.1:${port}/`)) externalRequests.push(reqUrl);
  });

  await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
  try {
    await page.goto(url, { waitUntil: "load", timeout: 30_000 });

    // A. Static structural invariants across the entire page.
    const audit = await page.evaluate((expectedExternalUris) => {
      const svgs = [...document.querySelectorAll("svg")];
      const buttons = document.querySelectorAll("svg button").length;
      const nestedAnchors = document.querySelectorAll("svg a a").length;

      // Global SVG ID uniqueness across all inline SVGs in the document.
      const idCounts = new Map();
      for (const el of document.querySelectorAll("svg [id]")) {
        const id = el.getAttribute("id");
        idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
      }
      const duplicateIds = [...idCounts.entries()].filter(([, count]) => count > 1).map(([id]) => id);

      // ArchiMate linked figure checks.
      const linkedSvg = document.querySelector("#fig-archimate-linked svg");
      const unlinkedSvg = document.querySelector("#fig-archimate-unlinked svg");
      const linkedRole = linkedSvg?.getAttribute("role");
      const unlinkedRole = unlinkedSvg?.getAttribute("role");
      const linkedViewBox = linkedSvg?.getAttribute("viewBox");
      const unlinkedViewBox = unlinkedSvg?.getAttribute("viewBox");

      const occRects = (root) =>
        [...root.querySelectorAll("[data-scene-occurrence]")].map((g) => {
          const r = g.getBoundingClientRect();
          const rootR = root.getBoundingClientRect();
          return {
            occ: g.getAttribute("data-scene-occurrence"),
            transform: g.getAttribute("transform"),
            x: Math.round((r.x - rootR.x) * 10) / 10,
            y: Math.round((r.y - rootR.y) * 10) / 10,
            w: Math.round(r.width * 10) / 10,
            h: Math.round(r.height * 10) / 10,
          };
        });

      // External arrow contract applies to EVERY linked group (nodes AND edges).
      const allLinkedAnchors = [...document.querySelectorAll("svg a.diagram-entity-link")];
      const externalAnchors = allLinkedAnchors.filter((a) => a.getAttribute("data-link-external") === "true");
      const externalEdgeAnchors = externalAnchors.filter((a) => a.classList.contains("diagram-edge-link"));
      const externalMarks = [...document.querySelectorAll("svg .diagram-external-mark")];
      const externalEdgeMarks = externalEdgeAnchors.filter((a) => a.querySelector(".diagram-external-mark") !== null);

      // Verify in real DOM geometry that no external edge mark overlaps any label in its SVG.
      const edgeMarkLabelOverlaps = [];
      for (const svg of svgs) {
        const edgeMarksInSvg = [...svg.querySelectorAll("a.diagram-edge-link .diagram-external-mark")];
        const labelsInSvg = [
          ...svg.querySelectorAll(
            "[data-sequence-label], [data-sequence-participant-label], [data-sequence-fragment-tag], [data-scene-label]",
          ),
        ];
        for (const mark of edgeMarksInSvg) {
          const mr = mark.getBoundingClientRect();
          for (const lbl of labelsInSvg) {
            const lr = lbl.getBoundingClientRect();
            const overlaps =
              mr.left < lr.right && mr.right > lr.left && mr.top < lr.bottom && mr.bottom > lr.top;
            if (overlaps) {
              edgeMarkLabelOverlaps.push({
                relation: mark.closest("a")?.getAttribute("data-link-relation") ?? "",
                label: lbl.textContent?.trim() ?? "",
              });
            }
          }
        }
      }

      const titles = allLinkedAnchors.map((a) => ({
        href: a.getAttribute("href"),
        ariaLabel: a.getAttribute("aria-label"),
        titleText: a.querySelector("title")?.textContent ?? "",
      }));

      const portalAnchor = linkedSvg?.querySelector('a[data-link-entity="entity:portal"]');
      const externalEdgeAnchor = linkedSvg?.querySelector('a[data-link-relation="relation:real-1"]');
      const sparxExternalAnchor = document.querySelector('#fig-sparx-cards a[data-link-entity="entity:billing"]');
      const sparxHostStyleCount = document.querySelectorAll("#fig-sparx-cards svg > style").length;
      const repeatSvg = document.querySelector("#fig-archimate-linked-repeat svg");
      const linkedSvgIds = [...(linkedSvg?.querySelectorAll("[id]") ?? [])].map((el) => el.getAttribute("id"));
      const repeatSvgIds = [...(repeatSvg?.querySelectorAll("[id]") ?? [])].map((el) => el.getAttribute("id"));

      return {
        svgCount: svgs.length,
        buttons,
        nestedAnchors,
        duplicateIds,
        linkedSvgIdCount: linkedSvgIds.length,
        repeatSvgIdCount: repeatSvgIds.length,
        linkedRole,
        unlinkedRole,
        linkedViewBox,
        unlinkedViewBox,
        linkedOccs: occRects(linkedSvg),
        unlinkedOccs: occRects(unlinkedSvg),
        externalAnchorCount: externalAnchors.length,
        externalEdgeAnchorCount: externalEdgeAnchors.length,
        externalEdgeMarkCount: externalEdgeMarks.length,
        externalMarkCount: externalMarks.length,
        edgeMarkLabelOverlaps,
        titles,
        portalHref: portalAnchor?.getAttribute("href"),
        externalEdgeHref: externalEdgeAnchor?.getAttribute("href"),
        sparxExternalHref: sparxExternalAnchor?.getAttribute("href"),
        sparxHostStyleCount,
        expectedExternalUris,
      };
    }, [EXTERNAL_TEST_URI, EXTERNAL_EDGE_URI, EXTERNAL_CARD_URI]);

    assert.equal(audit.svgCount, 6, `${mode}: expected 6 inline SVGs (including repeated linked document)`);
    assert.equal(audit.buttons, 0, `${mode}: zero <button> inside SVGs`);
    assert.equal(audit.nestedAnchors, 0, `${mode}: zero nested <a> inside SVGs`);
    assert.ok(audit.linkedSvgIdCount > 0 && audit.repeatSvgIdCount > 0, `${mode}: both repeated ArchiMate SVGs declare IDs`);
    assert.deepEqual(audit.duplicateIds, [], `${mode}: zero duplicate SVG IDs across inline SVGs (including repeated document)`);
    assert.equal(audit.linkedRole, "group", `${mode}: linked SVG uses role=group`);
    assert.equal(audit.unlinkedRole, "img", `${mode}: unlinked SVG keeps role=img`);
    assert.equal(audit.linkedViewBox, audit.unlinkedViewBox, `${mode}: viewBox identical with/without links`);
    assert.deepEqual(audit.linkedOccs, audit.unlinkedOccs, `${mode}: painted occurrence geometry identical with/without links`);
    assert.equal(audit.externalMarkCount, audit.externalAnchorCount, `${mode}: external arrow count === external linked group count (nodes + edges)`);
    assert.ok(audit.externalEdgeAnchorCount >= 2, `${mode}: expected external edge anchors`);
    assert.equal(audit.externalEdgeMarkCount, audit.externalEdgeAnchorCount, `${mode}: every external edge anchor carries an external-arrow mark`);
    assert.deepEqual(audit.edgeMarkLabelOverlaps, [], `${mode}: external edge marks must not overlap any label`);
    assert.equal(audit.portalHref, EXTERNAL_TEST_URI, `${mode}: external ArchiMate URI survived XML escaping`);
    assert.equal(audit.externalEdgeHref, EXTERNAL_EDGE_URI, `${mode}: external edge URI survived XML escaping`);
    assert.equal(audit.sparxExternalHref, EXTERNAL_CARD_URI, `${mode}: external Sparx card URI survived XML escaping`);
    assert.equal(audit.sparxHostStyleCount, 0, `${mode}: standalone Sparx fixture must not inject host <style>`);
    assert.ok(audit.titles.length >= 15, `${mode}: expected >= 15 linked items`);
    for (const item of audit.titles) {
      assert.ok(item.titleText.length > 0, `${mode}: <title> tooltip text non-empty for ${item.href}`);
      assert.equal(item.ariaLabel, item.titleText, `${mode}: aria-label matches <title>`);
    }

    // B. Keyboard Tab reaches linked group, focus ring transitions from none -> visible, Enter follows local #fragment.
    const restRingStroke = await page.evaluate(() => {
      const ring = document.querySelector('#fig-archimate-linked a[data-link-entity="entity:crm"] .diagram-focus-ring');
      return ring ? getComputedStyle(ring).stroke : null;
    });
    assert.equal(restRingStroke, "none", `${mode}: focus ring must be hidden at rest before Tab`);

    let reachedCrm = false;
    let crmFocusVisible = null;
    for (let step = 0; step < 25; step += 1) {
      await page.keyboard.press("Tab");
      const active = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el.tagName.toLowerCase() !== "a") return null;
        const ring = el.querySelector(".diagram-focus-ring");
        const ringStyle = ring ? getComputedStyle(ring) : null;
        const ringRect = ring ? ring.getBoundingClientRect() : null;
        return {
          entity: el.getAttribute("data-link-entity"),
          href: el.getAttribute("href"),
          matchesFocusVisible: el.matches(":focus-visible"),
          ringStroke: ringStyle?.stroke ?? null,
          ringStrokeWidth: ringStyle?.strokeWidth ?? null,
          ringWidth: ringRect?.width ?? 0,
          ringHeight: ringRect?.height ?? 0,
        };
      });
      if (active?.entity === "entity:crm" && active?.href === "#target-crm") {
        reachedCrm = true;
        crmFocusVisible = active;
        break;
      }
    }
    assert.equal(reachedCrm, true, `${mode}: Tab must reach linked entity:crm group`);
    assert.equal(crmFocusVisible.matchesFocusVisible, true, `${mode}: Tab-focused anchor matches :focus-visible`);
    assert.notEqual(crmFocusVisible.ringStroke, "none", `${mode}: focus ring stroke must be visible on Tab`);
    assert.ok(crmFocusVisible.ringWidth > 50 && crmFocusVisible.ringHeight > 20, `${mode}: focus ring has visible box`);

    // Press Enter to follow #target-crm.
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.location.hash === "#target-crm", { timeout: 5_000 });
    const targetAfterEnter = await page.evaluate(() => ({
      hash: window.location.hash,
      targetExists: document.getElementById("target-crm") !== null,
    }));
    assert.equal(targetAfterEnter.hash, "#target-crm", `${mode}: Enter followed local #fragment`);
    assert.equal(targetAfterEnter.targetExists, true, `${mode}: local #target-crm exists`);

    // C. Standalone linked Sparx card carries its own focus CSS (no host <style>): Tab illuminates its focus ring, click follows #target-sparx-crm.
    const sparxRestStroke = await page.evaluate(() => {
      const ring = document.querySelector('#fig-sparx-cards a[data-link-entity="entity:crm"] .diagram-focus-ring');
      return ring ? getComputedStyle(ring).stroke : null;
    });
    assert.equal(sparxRestStroke, "none", `${mode}: standalone Sparx focus ring hidden at rest`);

    let reachedSparx = false;
    let sparxFocusVisible = null;
    for (let step = 0; step < 30; step += 1) {
      await page.keyboard.press("Tab");
      const active = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el.tagName.toLowerCase() !== "a") return null;
        const inSparx = el.closest("#fig-sparx-cards") !== null;
        const ring = el.querySelector(".diagram-focus-ring");
        const ringStyle = ring ? getComputedStyle(ring) : null;
        return {
          inSparx,
          entity: el.getAttribute("data-link-entity"),
          matchesFocusVisible: el.matches(":focus-visible"),
          ringStroke: ringStyle?.stroke ?? null,
        };
      });
      if (active?.inSparx && active?.entity === "entity:crm") {
        reachedSparx = true;
        sparxFocusVisible = active;
        break;
      }
    }
    assert.equal(reachedSparx, true, `${mode}: Tab must reach standalone linked Sparx card`);
    assert.equal(sparxFocusVisible.matchesFocusVisible, true, `${mode}: standalone Sparx card matches :focus-visible`);
    assert.notEqual(sparxFocusVisible.ringStroke, "none", `${mode}: standalone Sparx card focus ring must be visible without host CSS`);

    const sparxClickPt = await page.evaluate(() => {
      const el = document.querySelector('#fig-sparx-cards a[data-link-entity="entity:crm"]');
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.click(sparxClickPt.x, sparxClickPt.y);
    await page.waitForFunction(() => window.location.hash === "#target-sparx-crm", { timeout: 5_000 });

    // D. Pointer click on a linked ArchiMate relation shaft follows #target-serve-1.
    const edgeClickPt = await page.evaluate(() => {
      const hit = document.querySelector('#fig-archimate-linked a[data-link-relation="relation:serve-1"] .diagram-edge-hit');
      hit.scrollIntoView({ block: "center" });
      const len = hit.getTotalLength();
      const pt = hit.getPointAtLength(len * 0.5);
      const ctm = hit.getScreenCTM();
      return { x: pt.x * ctm.a + pt.y * ctm.c + ctm.e, y: pt.x * ctm.b + pt.y * ctm.d + ctm.f };
    });
    await page.mouse.click(edgeClickPt.x, edgeClickPt.y);
    await page.waitForFunction(() => window.location.hash === "#target-serve-1", { timeout: 5_000 });

    // E. Pointer click on a linked UML sequence participant follows #target-seq-client.
    const seqClickPt = await page.evaluate(() => {
      const el = document.querySelector('#fig-sequence-linked a[data-link-entity="entity:client"]');
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.click(seqClickPt.x, seqClickPt.y);
    await page.waitForFunction(() => window.location.hash === "#target-seq-client", { timeout: 5_000 });

    // F. Zero external requests, zero page errors, zero console errors.
    assert.deepEqual(externalRequests, [], `${mode}: zero external network requests`);
    assert.deepEqual(pageErrors, [], `${mode}: zero uncaught page errors`);
    assert.deepEqual(consoleErrors, [], `${mode}: zero console errors`);

    return {
      mode,
      svgCount: audit.svgCount,
      focusStroke: crmFocusVisible.ringStroke,
      sparxFocusStroke: sparxFocusVisible.ringStroke,
      focusBox: `${Math.round(crmFocusVisible.ringWidth)}x${Math.round(crmFocusVisible.ringHeight)}`,
      externalAnchors: audit.externalAnchorCount,
      externalEdges: audit.externalEdgeAnchorCount,
      externalMarks: audit.externalMarkCount,
      externalRequests: externalRequests.length,
    };
  } finally {
    await page.close();
  }
}

try {
  const fileReport = await runHostChecks("file", fileUrl);
  const httpReport = await runHostChecks("http", httpUrl);
  console.log("PASS svg-links.browser.test.mjs (CDP 9333)");
  console.log(JSON.stringify({ fileReport, httpReport }, null, 2));
} finally {
  await browser.disconnect();
  httpServer.close();
}
