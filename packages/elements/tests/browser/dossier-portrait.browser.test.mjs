/**
 * DS-1D regression:
 * - Portrait 9:16 stacks zones vertically while keeping EVERY card box and
 *   aspect ratio IDENTICAL to the wide layout (1280 px) — phone gets smaller
 *   only by zooming out the whole drawing with ZERO horizontal overflow.
 * - Frame height follows content height at narrow widths (no clipping).
 * - Arrow labels sit ON their route polyline (centre within 2 world units),
 *   with zero leader lines and zero visible line gap outside the pill.
 * - Zones fold in Portrait 9:16 AND in the decision-dossier mount (keyboard and
 *   touch accessible), reflowing the layout. A leaf card has no fold toggle.
 * - Everything above applies to generic@2 (MuJoCo, R7/grants) AND archimate@2
 *   (mixed v1/v2).
 *
 * Run after building diagram-canvas, components-svelte, and elements:
 *   node packages/elements/tests/browser/dossier-portrait.browser.test.mjs
 *
 * Screenshots are written when DS_MOUNT_SCREENSHOT_DIR is set.
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const { join } = path;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, "..", "..");
const MOUNT_JS = join(PACKAGE_DIR, "dist", "dossier", "dossier-mount.js");
const MOUNT_CSS = join(PACKAGE_DIR, "dist", "dossier", "renderer", "dossier.css");
const FIXTURE_MUJOCO = join(PACKAGE_DIR, "tests", "fixtures", "dossier-mujoco.json");
const FIXTURE_R7 = join(PACKAGE_DIR, "tests", "fixtures", "diag-narrow-grants-dossier.json");
const FIXTURE_ARCHIMATE = join(PACKAGE_DIR, "tests", "fixtures", "r7-components-section.json");
const SCREENSHOT_DIR = process.env.DS_MOUNT_SCREENSHOT_DIR;

for (const [label, file] of [
  ["dossier-mount.js", MOUNT_JS],
  ["dossier.css", MOUNT_CSS],
  ["dossier-mujoco.json", FIXTURE_MUJOCO],
  ["diag-narrow-grants-dossier.json", FIXTURE_R7],
  ["r7-components-section.json", FIXTURE_ARCHIMATE],
]) {
  if (!existsSync(file)) {
    console.error(`missing ${label}: ${file} (build the elements package first)`);
    process.exit(1);
  }
}

const mountJs = readFileSync(MOUNT_JS, "utf8");
const mountCss = readFileSync(MOUNT_CSS, "utf8");

const { buildDossierViews } = await import("../../dist/ports/dossier-views.js");
const { baseDigest, canonicalJson } = await import("@sentropic/focus/editing");
const kitManifest = JSON.parse(readFileSync(join(PACKAGE_DIR, "dist", "focus-kit-manifest.json"), "utf8"));

function buildPage(fixturePath, wrapSection = false) {
  const fixture = readFileSync(fixturePath, "utf8");
  let dossierDoc = JSON.parse(fixture);
  if (wrapSection) {
    dossierDoc = {
      ref: "decision:archimate-test",
      subject: "ArchiMate components phone layout",
      title: "ArchiMate components",
      hash: "draft:archimate-test",
      cursor: "draft:1",
      sections: [dossierDoc],
      interactions: [],
      provenance: { source: "ds1d-test", readAt: "2026-01-01T00:00:00Z" },
      amendmentTrace: [],
    };
  }
  dossierDoc = {
    hash: "draft:ds1d-test",
    cursor: "draft:1",
    interactions: [],
    provenance: { source: "ds1d-test", readAt: "2026-01-01T00:00:00Z" },
    amendmentTrace: [],
    ...dossierDoc,
  };
  const views = buildDossierViews(dossierDoc, kitManifest);
  const viewsJson = JSON.stringify(views);
  const manifest = {
    contract: "focus-dossier/1",
    document: { digest: baseDigest(dossierDoc) },
    renderer: { digest: baseDigest(kitManifest) },
    derived: [{
      path: "views.json", mimeType: "application/json", digest: baseDigest(views),
      bytes: new TextEncoder().encode(canonicalJson(views)).length,
    }],
  };
  return `<!doctype html>
<html lang="fr" data-st-theme="sent-tech">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${mountCss}</style>
</head>
<body>
<div id="host"></div>
<script type="module">
  import { mountDossier } from ${JSON.stringify("/dossier-mount.js")};
  const dossier = JSON.parse(document.getElementById("fixture").textContent);
  const views = JSON.parse(document.getElementById("views").textContent);
  const manifest = JSON.parse(document.getElementById("manifest").textContent);
  const mount = mountDossier(document.getElementById("host"));
  mount.render(dossier, { views, manifest });
  window.__mounted = true;
</script>
<script type="application/json" id="fixture">${JSON.stringify(dossierDoc).replace(/</g, "\\u003c")}</script>
<script type="application/json" id="views">${viewsJson.replace(/</g, "\\u003c")}</script>
<script type="application/json" id="manifest">${JSON.stringify(manifest).replace(/</g, "\\u003c")}</script>
</body>
</html>`;
}

const pages = {
  "/mujoco": buildPage(FIXTURE_MUJOCO),
  "/r7": buildPage(FIXTURE_R7),
  "/archimate": buildPage(FIXTURE_ARCHIMATE, true),
};

const server = http.createServer((req, res) => {
  if (req.url === "/dossier-mount.js") {
    res.writeHead(200, { "content-type": "text/javascript" });
    res.end(mountJs);
    return;
  }
  const html = pages[req.url];
  if (html !== undefined) {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(html);
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? undefined,
  args: ["--no-sandbox", "--font-render-hinting=none"],
});

async function waitSettled(page) {
  await page.waitForFunction(() => !document.querySelector("[data-scene-layout-pending]"), { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(450);
}

async function readSceneGeometry(page) {
  return page.evaluate(() => {
    const fig = document.querySelector(".st-diagramSceneFigure");
    const vp = fig.querySelector(".st-diagramSceneFigure-viewport");
    const ext = fig.querySelector(".st-diagramSceneFigure-extent");
    const readoutEl = fig.querySelector(".st-diagramSceneFigure-readout");
    const vpRect = vp.getBoundingClientRect();
    const extRect = ext ? ext.getBoundingClientRect() : null;
    const parsePx = (v) => Number.parseFloat(String(v ?? "0")) || 0;

    const cards = [...fig.querySelectorAll('[data-scene-kind="card"]')].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        occ: el.dataset.sceneOccurrence,
        entity: el.querySelector("[data-entity]")?.getAttribute("data-entity") ?? el.dataset.sceneOccurrence,
        worldW: parsePx(el.style.width),
        worldH: parsePx(el.style.height),
        left: r.left - vpRect.left,
        top: r.top - vpRect.top,
        width: r.width,
        height: r.height,
        hasToggle: el.querySelector("button[aria-expanded]") !== null,
      };
    });

    const zones = [...fig.querySelectorAll('[data-scene-kind="zone"]')].map((z) => {
      const r = z.getBoundingClientRect();
      return {
        occ: z.dataset.sceneOccurrence,
        worldX: parsePx(z.style.left),
        worldY: parsePx(z.style.top),
        worldW: parsePx(z.style.width),
        worldH: parsePx(z.style.height),
        left: r.left - vpRect.left,
        right: r.right - vpRect.left,
        top: r.top - vpRect.top,
        bottom: r.bottom - vpRect.top,
        width: r.width,
        height: r.height,
        hasToggle: z.querySelector("button[aria-expanded]") !== null,
      };
    });

    // Edge label geometry & distance to actual painted SVG edge polyline.
    const edgePaths = new Map();
    for (const el of fig.querySelectorAll("[data-scene-edge]")) {
      edgePaths.set(el.getAttribute("data-scene-edge"), el);
    }
    const leaders = [...fig.querySelectorAll("[data-scene-leader]")].map((el) => el.getAttribute("data-scene-leader"));
    const cutouts = [...fig.querySelectorAll("mask > rect[data-scene-cutout]")].map((el) => ({
      x: parsePx(el.getAttribute("x")),
      y: parsePx(el.getAttribute("y")),
      width: parsePx(el.getAttribute("width")),
      height: parsePx(el.getAttribute("height")),
    }));

    const distToSeg = (px, py, ax, ay, bx, by) => {
      const dx = bx - ax, dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    };
    const distToPath = (cx, cy, el) => {
      if (!el || typeof el.getTotalLength !== "function") return null;
      const total = el.getTotalLength();
      if (!(total > 0)) return null;
      const steps = Math.max(80, Math.min(1000, Math.ceil(total / 2)));
      let best = Infinity;
      let prev = el.getPointAtLength(0);
      for (let i = 1; i <= steps; i += 1) {
        const pt = el.getPointAtLength((total * i) / steps);
        const d = distToSeg(cx, cy, prev.x, prev.y, pt.x, pt.y);
        if (d < best) best = d;
        prev = pt;
      }
      return best;
    };

    const labels = [...fig.querySelectorAll("[data-scene-label]")].map((el) => {
      const box = {
        x: parsePx(el.style.left),
        y: parsePx(el.style.top),
        width: parsePx(el.style.width),
        height: parsePx(el.style.height),
      };
      const occ = el.getAttribute("data-scene-label");
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const d = distToPath(cx, cy, edgePaths.get(occ));
      return {
        occ,
        text: el.textContent?.trim() ?? "",
        box,
        distToRoute: d,
      };
    });

    // Any cutout that overlaps a label must lie within that label pill (no gap beside pill).
    const gapsOutsidePill = [];
    for (const c of cutouts) {
      const overlappingLabels = labels.filter((l) => {
        const b = l.box;
        return c.x < b.x + b.width + 40 && c.x + c.width > b.x - 40
          && c.y < b.y + b.height + 40 && c.y + c.height > b.y - 40;
      });
      if (overlappingLabels.length === 0) continue; // zone/card footer cutout
      const containedInAny = overlappingLabels.some((l) => {
        const b = l.box;
        return c.x >= b.x - 0.5 && c.y >= b.y - 0.5
          && c.x + c.width <= b.x + b.width + 0.5
          && c.y + c.height <= b.y + b.height + 0.5;
      });
      if (!containedInAny) {
        gapsOutsidePill.push({ cutout: c, near: overlappingLabels.map((l) => ({ occ: l.occ, box: l.box })) });
      }
    }

    const edges = [...fig.querySelectorAll("[data-scene-edge]")].map((el) => {
      const occ = el.getAttribute("data-scene-edge");
      const raw = el.getAttribute("points") ?? "";
      const points = el.tagName.toLowerCase() === "polyline"
        ? raw.trim().split(/\s+/).filter(Boolean).map((pair) => {
            const [x, y] = pair.split(",").map(Number);
            return { x, y };
          })
        : [];
      return { occ, points };
    });

    return {
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      frameWidth: vpRect.width,
      frameHeight: vpRect.height,
      vpScrollWidth: vp.scrollWidth,
      vpClientWidth: vp.clientWidth,
      contentHeight: extRect ? extRect.height : null,
      readout: readoutEl?.textContent?.trim() ?? "",
      zoom: fig.dataset.zoom ?? "",
      cards,
      zones,
      edges,
      labels,
      leaders,
      cutouts,
      gapsOutsidePill,
    };
  });
}

let failures = 0;
try {
  for (const [route, fixtureName] of [["/mujoco", "mujoco"], ["/r7", "r7"], ["/archimate", "archimate"]]) {
    const cardsByWidth = new Map();
    for (const width of [1280, 412, 360]) {
      const page = await browser.newPage({ viewport: { width, height: width <= 412 ? 844 : 900 } });
      const errors = [];
      page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
      page.on("pageerror", (err) => errors.push(String(err)));
      await page.goto(`http://127.0.0.1:${port}${route}`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => window.__mounted === true, { timeout: 15000 });
      await page.waitForSelector(".st-diagramSceneFigure-viewport", { timeout: 15000 }).catch(() => {});
      await waitSettled(page);

      const portraitBtn = await page.$(".st-diagramSceneFigure-portrait");
      if (portraitBtn === null) {
        console.log(`FAIL ${fixtureName}@${width}px: no .st-diagramSceneFigure-portrait button`);
        failures += 1;
        await page.close();
        continue;
      }

      const initialPressed = await portraitBtn.getAttribute("aria-pressed");
      const expectPressed = width <= 480 ? "true" : "false";
      if (initialPressed !== expectPressed) {
        console.log(`FAIL ${fixtureName}@${width}px: aria-pressed=${initialPressed}, expected ${expectPressed}`);
        failures += 1;
      }
      if (width <= 480) {
        const btnStyles = await page.evaluate(() => {
          const p = document.querySelector(".st-diagramSceneFigure-portrait");
          const f = document.querySelector(".st-diagramSceneFigure-fullscreen");
          return {
            portraitBg: p ? getComputedStyle(p).backgroundColor : null,
            fullscreenBg: f ? getComputedStyle(f).backgroundColor : null,
          };
        });
        if (!btnStyles.portraitBg || btnStyles.portraitBg === btnStyles.fullscreenBg) {
          console.log(`FAIL ${fixtureName}@${width}px: Portrait 9:16 button does not look pressed (bg=${btnStyles.portraitBg}, unpressed=${btnStyles.fullscreenBg})`);
          failures += 1;
        }
      }

      const g = await readSceneGeometry(page);
      cardsByWidth.set(width, new Map(g.cards.map((c) => [c.occ, { w: c.worldW, h: c.worldH, hasToggle: c.hasToggle }])));

      // No horizontal overflow (page or diagram frame).
      if (g.docScrollWidth > g.innerWidth) {
        console.log(`FAIL ${fixtureName}@${width}px: page overflow scrollWidth=${g.docScrollWidth} > innerWidth=${g.innerWidth}`);
        failures += 1;
      }
      if (g.vpScrollWidth > g.vpClientWidth + 1) {
        console.log(`FAIL ${fixtureName}@${width}px: viewport overflow scrollWidth=${g.vpScrollWidth} > clientWidth=${g.vpClientWidth}`);
        failures += 1;
      }

      // Every zone carries a fold toggle in the dossier mount, a leaf card never does.
      const leafToggle = g.cards.filter((c) => c.hasToggle);
      if (leafToggle.length > 0) {
        console.log(`FAIL ${fixtureName}@${width}px: ${leafToggle.length} leaf card(s) with a fold toggle: ${leafToggle.map((c) => c.occ).join(", ")}`);
        failures += 1;
      }
      const missingZoneToggle = g.zones.filter((z) => !z.hasToggle);
      if (missingZoneToggle.length > 0) {
        console.log(`FAIL ${fixtureName}@${width}px: ${missingZoneToggle.length} zone(s) missing fold toggle: ${missingZoneToggle.map((z) => z.occ).join(", ")}`);
        failures += 1;
      }

      // Arrow labels must sit ON their route polyline (centre within 2 world units),
      // with zero leader lines and zero visible line gap outside the pill.
      if (g.leaders.length > 0) {
        console.log(`FAIL ${fixtureName}@${width}px: found off-route leader lines: ${g.leaders.join(", ")}`);
        failures += 1;
      }
      for (const l of g.labels) {
        if (l.distToRoute !== null && l.distToRoute > 2.0) {
          console.log(`FAIL ${fixtureName}@${width}px: label ${l.occ} (${JSON.stringify(l.text)}) centre is ${l.distToRoute.toFixed(2)} units off route (> 2)`);
          failures += 1;
        }
      }
      if (g.gapsOutsidePill.length > 0) {
        console.log(`FAIL ${fixtureName}@${width}px: ${g.gapsOutsidePill.length} cutout gap(s) outside label pill: ${JSON.stringify(g.gapsOutsidePill[0])}`);
        failures += 1;
      }
      // Portrait routing check (generic@2/v2 only — PR #515 owns ArchiMate routing):
      // no arrows in left/right outer margins, no long vertical rails hugging frame edges.
      if (width <= 480 && fixtureName !== "archimate" && g.zones.length >= 2) {
        const zoneMinX = Math.min(...g.zones.map((z) => z.worldX));
        const zoneMaxX = Math.max(...g.zones.map((z) => z.worldX + z.worldW));
        for (const e of g.edges) {
          if (e.points.length < 2) continue;
          for (const p of e.points) {
            if (p.x < zoneMinX - 0.5 || p.x > zoneMaxX + 0.5) {
              console.log(`FAIL ${fixtureName}@${width}px: edge ${e.occ} leaves zone frame x=${p.x.toFixed(1)} outside [${zoneMinX.toFixed(1)}, ${zoneMaxX.toFixed(1)}]`);
              failures += 1;
              break;
            }
          }
          for (let i = 1; i < e.points.length; i += 1) {
            const a = e.points[i - 1], b = e.points[i];
            if (Math.abs(a.x - b.x) < 0.5 && Math.abs(b.y - a.y) > 80) {
              if (Math.abs(a.x - zoneMinX) <= 20 || Math.abs(a.x - zoneMaxX) <= 20) {
                console.log(`FAIL ${fixtureName}@${width}px: edge ${e.occ} long vertical rail hugs zone edge at x=${a.x.toFixed(1)}`);
                failures += 1;
                break;
              }
            }
          }
        }
      }

      if (width <= 480) {
        // Stacked zones (aligned left edges, non-overlapping vertically).
        if (g.zones.length >= 2) {
          const minX = Math.min(...g.zones.map((z) => z.left));
          const maxX = Math.max(...g.zones.map((z) => z.left));
          if (maxX - minX > 2) {
            console.log(`FAIL ${fixtureName}@${width}px: zones left edges misaligned (${minX.toFixed(1)}..${maxX.toFixed(1)})`);
            failures += 1;
          }
          const sorted = [...g.zones].sort((a, b) => a.top - b.top);
          for (let i = 1; i < sorted.length; i += 1) {
            if (sorted[i].top < sorted[i - 1].bottom - 1) {
              console.log(`FAIL ${fixtureName}@${width}px: zones overlap/side-by-side (${sorted[i - 1].occ} bottom=${sorted[i - 1].bottom.toFixed(1)}, ${sorted[i].occ} top=${sorted[i].top.toFixed(1)})`);
              failures += 1;
              break;
            }
          }
        }
        // Frame height follows content height.
        if (g.contentHeight === null || Math.abs(g.frameHeight - g.contentHeight) > 2) {
          console.log(`FAIL ${fixtureName}@${width}px: frame height ${g.frameHeight.toFixed(1)} != content height ${g.contentHeight?.toFixed(1)}`);
          failures += 1;
        }
      }

      // Take diagram-region screenshot of the settled state.
      if (SCREENSHOT_DIR !== undefined) {
        mkdirSync(SCREENSHOT_DIR, { recursive: true });
        const figHandle = await page.$(".st-diagramSceneFigure");
        if (figHandle !== null) {
          await figHandle.screenshot({ path: join(SCREENSHOT_DIR, `ds1f-${fixtureName}-${width}px.png`) });
        }
      }

      // Fold-zone proof at 412 px on MuJoCo and ArchiMate dossiers.
      if (width === 412 && (fixtureName === "mujoco" || fixtureName === "archimate")) {
        const foldShotPrefix = fixtureName === "mujoco" ? "ds1f-fold" : "ds1f-archimate-fold";
        if (SCREENSHOT_DIR !== undefined) {
          mkdirSync(SCREENSHOT_DIR, { recursive: true });
          const figHandle = await page.$(".st-diagramSceneFigure");
          if (figHandle !== null) {
            await figHandle.screenshot({ path: join(SCREENSHOT_DIR, `${foldShotPrefix}-open-412px.png`) });
          }
        }
        const beforeFold = await readSceneGeometry(page);
        const firstZoneToggle = await page.$('[data-scene-kind="zone"] button[aria-expanded="true"]');
        if (firstZoneToggle === null) {
          console.log(`FAIL ${fixtureName}@412px: no expanded zone toggle to test fold`);
          failures += 1;
        } else {
          const targetOcc = await firstZoneToggle.evaluate((el) =>
            el.closest("[data-scene-occurrence]")?.getAttribute("data-scene-occurrence"));
          const beforeZone = beforeFold.zones.find((z) => z.occ === targetOcc);
          await firstZoneToggle.focus();
          await page.keyboard.press("Enter");
          await waitSettled(page);
          const afterFold = await readSceneGeometry(page);
          const afterZone = [...afterFold.zones, ...afterFold.cards].find((z) => z.occ === targetOcc);
          const foldedBtn = await page.$(`[data-scene-occurrence="${targetOcc}"] button[aria-expanded]`);
          const foldedExpanded = foldedBtn ? await foldedBtn.getAttribute("aria-expanded") : null;
          if (foldedExpanded !== "false") {
            console.log(`FAIL ${fixtureName}@412px fold: aria-expanded=${foldedExpanded}, expected false for ${targetOcc}`);
            failures += 1;
          }
          if (!beforeZone || !afterZone || !(afterZone.worldH < beforeZone.worldH - 10)) {
            console.log(`FAIL ${fixtureName}@412px fold: zone ${targetOcc} height did not shrink (${beforeZone?.worldH} -> ${afterZone?.worldH})`);
            failures += 1;
          }
          const reflowed = (afterFold.contentHeight ?? 0) < (beforeFold.contentHeight ?? 0) - 2
            || afterFold.cards.some((c) => {
              const prev = beforeFold.cards.find((p) => p.occ === c.occ);
              return prev && c.top < prev.top - 2;
            });
          if (!reflowed) {
            console.log(`FAIL ${fixtureName}@412px fold: layout did not reflow after folding ${targetOcc} (contentH ${beforeFold.contentHeight?.toFixed(1)} -> ${afterFold.contentHeight?.toFixed(1)})`);
            failures += 1;
          }
          if (SCREENSHOT_DIR !== undefined) {
            const figHandle = await page.$(".st-diagramSceneFigure");
            if (figHandle !== null) {
              await figHandle.screenshot({ path: join(SCREENSHOT_DIR, `${foldShotPrefix}-closed-412px.png`) });
            }
          }
          console.log(
            `  fold ${fixtureName}@412px: zone=${targetOcc} h=${beforeZone?.worldH}->${afterZone?.worldH}` +
            ` contentH=${beforeFold.contentHeight?.toFixed(1)}->${afterFold.contentHeight?.toFixed(1)}`,
          );
          // Unfold back via keyboard Space.
          if (foldedBtn) {
            await foldedBtn.focus();
            await page.keyboard.press("Space");
            await waitSettled(page);
            const restoredBtn = await page.$(`[data-scene-occurrence="${targetOcc}"] button[aria-expanded]`);
            const restoredExpanded = restoredBtn ? await restoredBtn.getAttribute("aria-expanded") : null;
            if (restoredExpanded !== "true") {
              console.log(`FAIL ${fixtureName}@412px unfold: aria-expanded=${restoredExpanded}, expected true`);
              failures += 1;
            }
          }
        }
      }

      const ok = errors.length === 0;
      if (!ok) {
        failures += 1;
        for (const e of errors.slice(0, 3)) console.log(`  error: ${e.slice(0, 200)}`);
      }
      console.log(
        `${ok ? "PASS" : "FAIL"} ${fixtureName}@${width}px portrait=${initialPressed} readout=${g.readout} zoom=${g.zoom}` +
        ` frame=${g.frameWidth.toFixed(1)}x${g.frameHeight.toFixed(1)} contentH=${g.contentHeight?.toFixed(1)}` +
        ` vpScrollW=${g.vpScrollWidth}/${g.vpClientWidth} cards=${g.cards.length} zones=${g.zones.length}` +
        ` labels=${g.labels.length} leaders=${g.leaders.length} gaps=${g.gapsOutsidePill.length}`,
      );
      await page.close();
    }

    // Assert card width and height are IDENTICAL between 1280 and 412 (and 360) for every entity.
    const wideCards = cardsByWidth.get(1280);
    for (const phoneW of [412, 360]) {
      const phoneCards = cardsByWidth.get(phoneW);
      if (!wideCards || !phoneCards) continue;
      for (const [occ, wideSize] of wideCards) {
        const phoneSize = phoneCards.get(occ);
        if (!phoneSize) {
          console.log(`FAIL ${fixtureName} card-parity 1280 vs ${phoneW}: missing ${occ}`);
          failures += 1;
          continue;
        }
        if (Math.abs(phoneSize.w - wideSize.w) > 0.5 || Math.abs(phoneSize.h - wideSize.h) > 0.5) {
          console.log(
            `FAIL ${fixtureName} card-parity 1280 vs ${phoneW}: ${occ} wide=${wideSize.w}x${wideSize.h} != phone=${phoneSize.w}x${phoneSize.h}`,
          );
          failures += 1;
        }
      }
    }
  }
} finally {
  await browser.close();
  server.close();
}

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log("DS-1D: identical card boxes 1280==412==360, no overflow, on-route labels (<=2u) with zero gaps, foldable cards & zones reflow — mujoco + r7 + archimate");
