/**
 * DS-2/DS-3 regression: the public `@sentropic/design-system-elements/dossier-mount.css`
 * export must be complete for `dossier-mount.js` — the Sent Tech theme tokens
 * included — and a dossier mounted with only that stylesheet must not overflow
 * the viewport horizontally at 360 and 390 px (no unscaled card overlay).
 *
 * Run after the elements package is built (build:node + build-dossier.mjs):
 *   node packages/elements/tests/browser/dossier-mount-css.browser.test.mjs
 *
 * Screenshots are written next to the test when DS_MOUNT_SCREENSHOT_DIR is set.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const { join } = path;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, "..", "..");
const MOUNT_JS = join(PACKAGE_DIR, "dist", "dossier", "dossier-mount.js");
const MOUNT_CSS = join(PACKAGE_DIR, "dist", "dossier", "renderer", "dossier.css");
const FIXTURE = join(PACKAGE_DIR, "tests", "fixtures", "dossier-mujoco.json");
const SCREENSHOT_DIR = process.env.DS_MOUNT_SCREENSHOT_DIR;

for (const [label, file] of [["dossier-mount.js", MOUNT_JS], ["dossier.css", MOUNT_CSS], ["fixture", FIXTURE]]) {
  if (!existsSync(file)) {
    console.error(`missing ${label}: ${file} (build the elements package first)`);
    process.exit(1);
  }
}

const mountJs = readFileSync(MOUNT_JS, "utf8");
const mountCss = readFileSync(MOUNT_CSS, "utf8");
const fixture = readFileSync(FIXTURE, "utf8");

// Build the views companion at test time, the way a host build does, so
// mermaid-sourced sections (parcours) resolve their scene.
const { buildDossierViews } = await import("../../dist/ports/dossier-views.js");
const { baseDigest, canonicalJson } = await import("@sentropic/focus/editing");
const dossierDoc = JSON.parse(fixture);
const kitManifest = JSON.parse(readFileSync(join(PACKAGE_DIR, "dist", "focus-kit-manifest.json"), "utf8"));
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

// DS-3: the package export subpath must resolve.
const pkgManifest = JSON.parse(readFileSync(join(PACKAGE_DIR, "package.json"), "utf8"));
if (pkgManifest.exports?.["./dossier-mount.css"] !== "./dist/dossier/renderer/dossier.css") {
  console.error("package.json must export ./dossier-mount.css -> ./dist/dossier/renderer/dossier.css");
  process.exit(1);
}

// DS-2: the stylesheet must carry the Sent Tech theme tokens.
if (!mountCss.includes("[data-st-theme=sent-tech]") && !mountCss.includes('[data-st-theme="sent-tech"]')) {
  console.error("dossier-mount.css is missing the [data-st-theme=sent-tech] tokens");
  process.exit(1);
}

const page_html = `<!doctype html>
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
<script type="application/json" id="fixture">${fixture.replace(/</g, "\\u003c")}</script>
<script type="application/json" id="views">${viewsJson.replace(/</g, "\\u003c")}</script>
<script type="application/json" id="manifest">${JSON.stringify(manifest).replace(/</g, "\\u003c")}</script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  if (req.url === "/dossier-mount.js") {
    res.writeHead(200, { "content-type": "text/javascript" });
    res.end(mountJs);
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(page_html);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? undefined,
  args: ["--no-sandbox", "--font-render-hinting=none"],
});

let failures = 0;
try {
  for (const width of [360, 390, 412, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: width <= 412 ? 844 : 900 } });
    const errors = [];
    page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
    page.on("pageerror", (err) => errors.push(String(err)));
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__mounted === true, { timeout: 15000 });
    // Let the live diagrams lay out.
    await page.waitForSelector(".st-diagramSceneFigure-viewport", { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);

    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      bodyScrollWidth: document.body.scrollWidth,
      figures: document.querySelectorAll(".st-diagramSceneFigure").length,
      viewports: document.querySelectorAll(".st-diagramSceneFigure-viewport").length,
    }));

    const ok = metrics.scrollWidth <= metrics.innerWidth && errors.length === 0;
    if (!ok) failures += 1;
    console.log(
      `${ok ? "PASS" : "FAIL"} @${width}px scrollWidth=${metrics.scrollWidth} innerWidth=${metrics.innerWidth}` +
      ` figures=${metrics.figures} viewports=${metrics.viewports} errors=${errors.length}`,
    );
    for (const e of errors.slice(0, 3)) console.log(`  error: ${e.slice(0, 200)}`);

    if (SCREENSHOT_DIR !== undefined) {
      mkdirSync(SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: join(SCREENSHOT_DIR, `ds2-mount-${width}px.png`), fullPage: true });
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures > 0) {
  console.error(`${failures} viewport(s) failed`);
  process.exit(1);
}
console.log("dossier-mount.css: complete theme, no horizontal overflow at 360/390/412/1280 px");
