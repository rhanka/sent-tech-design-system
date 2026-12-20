/**
 * DS-1 regression: the « Portrait 9:16 » toolbar control must switch the live
 * diagram layout to the compact phone column (390 px layout width) at narrow
 * viewports (360, 412 px), stacking zones in a single column with no
 * horizontal page overflow, and stay switchable (aria-pressed) at 1280 px.
 *
 * Proven on the MuJoCo dossier fixture and the r7 components section fixture.
 *
 * Run after the elements package is built (build:node + build-dossier.mjs):
 *   node packages/elements/tests/browser/dossier-portrait.browser.test.mjs
 *
 * Screenshots are written next to the test when DS_MOUNT_SCREENSHOT_DIR is set.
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
const FIXTURE_R7 = join(PACKAGE_DIR, "tests", "fixtures", "r7-components-section.json");
const SCREENSHOT_DIR = process.env.DS_MOUNT_SCREENSHOT_DIR;

for (const [label, file] of [
  ["dossier-mount.js", MOUNT_JS],
  ["dossier.css", MOUNT_CSS],
  ["dossier-mujoco.json", FIXTURE_MUJOCO],
  ["r7-components-section.json", FIXTURE_R7],
]) {
  if (!existsSync(file)) {
    console.error(`missing ${label}: ${file} (build the elements package first)`);
    process.exit(1);
  }
}

const mountJs = readFileSync(MOUNT_JS, "utf8");
const mountCss = readFileSync(MOUNT_CSS, "utf8");

// Build the views companion at test time, the way a host build does.
const { buildDossierViews } = await import("../../dist/ports/dossier-views.js");
const { baseDigest, canonicalJson } = await import("@sentropic/focus/editing");
const kitManifest = JSON.parse(readFileSync(join(PACKAGE_DIR, "dist", "focus-kit-manifest.json"), "utf8"));

function buildPage(fixturePath, wrapSection = false) {
  const fixture = readFileSync(fixturePath, "utf8");
  let dossierDoc = JSON.parse(fixture);
  if (wrapSection) {
    // The r7 fixture is a bare diagram section; wrap it in a minimal dossier.
    dossierDoc = {
      ref: "decision:r7-test",
      subject: "R7 components phone layout",
      title: "R7 components",
      hash: "draft:r7-test",
      cursor: "draft:1",
      sections: [dossierDoc],
      interactions: [],
      provenance: { source: "ds1-test", readAt: "2026-01-01T00:00:00Z" },
      amendmentTrace: [],
    };
  }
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
  "/r7": buildPage(FIXTURE_R7, true),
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

let failures = 0;
try {
  for (const [route, fixtureName] of [["/mujoco", "mujoco"], ["/r7", "r7"]]) {
    for (const width of [360, 412, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: width <= 412 ? 844 : 900 } });
      const errors = [];
      page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
      page.on("pageerror", (err) => errors.push(String(err)));
      await page.goto(`http://127.0.0.1:${port}${route}`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => window.__mounted === true, { timeout: 15000 });
      await page.waitForSelector(".st-diagramSceneFigure-viewport", { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(500);

      // 1. The Portrait 9:16 button must be present.
      const portraitBtn = await page.$(".st-diagramSceneFigure-portrait");
      if (portraitBtn === null) {
        console.log(`FAIL ${fixtureName}@${width}px: no .st-diagramSceneFigure-portrait button`);
        failures += 1;
        await page.close();
        continue;
      }

      // 2. At narrow widths the button must default to pressed (portrait on).
      const initialPressed = await portraitBtn.getAttribute("aria-pressed");
      const expectPressed = width <= 480 ? "true" : "false";
      if (initialPressed !== expectPressed) {
        console.log(`FAIL ${fixtureName}@${width}px: aria-pressed=${initialPressed}, expected ${expectPressed}`);
        failures += 1;
      }

      // 3. No horizontal page overflow.
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      if (metrics.scrollWidth > metrics.innerWidth) {
        console.log(`FAIL ${fixtureName}@${width}px: horizontal overflow scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`);
        failures += 1;
      }

      // 4. At narrow widths with portrait on, zones must stack in one column:
      //    every zone's left edge must align (same x) within tolerance.
      if (width <= 480) {
        const zoneXs = await page.evaluate(() => {
          const zones = [...document.querySelectorAll('[data-scene-kind="zone"]')];
          return zones.map((z) => Math.round(z.getBoundingClientRect().left));
        });
        if (zoneXs.length >= 2) {
          const minX = Math.min(...zoneXs);
          const maxX = Math.max(...zoneXs);
          if (maxX - minX > 8) {
            console.log(`FAIL ${fixtureName}@${width}px: zones not stacked, left edges span ${minX}..${maxX}`);
            failures += 1;
          }
        }
      }

      // 5. Toggle must flip aria-pressed and re-layout without overflow.
      await portraitBtn.click();
      await page.waitForTimeout(400);
      const toggledPressed = await portraitBtn.getAttribute("aria-pressed");
      const expectToggled = expectPressed === "true" ? "false" : "true";
      if (toggledPressed !== expectToggled) {
        console.log(`FAIL ${fixtureName}@${width}px: after toggle aria-pressed=${toggledPressed}, expected ${expectToggled}`);
        failures += 1;
      }
      const afterMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      if (afterMetrics.scrollWidth > afterMetrics.innerWidth) {
        console.log(`FAIL ${fixtureName}@${width}px: overflow after toggle scrollWidth=${afterMetrics.scrollWidth}`);
        failures += 1;
      }

      const ok = errors.length === 0;
      if (!ok) {
        failures += 1;
        for (const e of errors.slice(0, 3)) console.log(`  error: ${e.slice(0, 200)}`);
      }
      console.log(
        `${ok ? "PASS" : "FAIL"} ${fixtureName}@${width}px portrait=${initialPressed}->${toggledPressed}` +
        ` scrollWidth=${metrics.scrollWidth}/${metrics.innerWidth}`,
      );

      if (SCREENSHOT_DIR !== undefined) {
        mkdirSync(SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({ path: join(SCREENSHOT_DIR, `ds1-${fixtureName}-${width}px.png`), fullPage: true });
      }
      await page.close();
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
console.log("DS-1: Portrait 9:16 control present, defaults on at <=480px, toggles, no overflow, zones stack — mujoco + r7 @ 360/412/1280");
