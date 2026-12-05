/**
 * Diagram link paint visibility witness — the DS-wide check exercised on the
 * two shipped diagram forms, in a real served page, at the real viewports.
 *
 * The suite serves the two witness pages over HTTP (both mount inside the real
 * Focus dossier `st-dossier__diagramDrawing`, with the kit CSS and the
 * sent-tech theme, exactly like a built page):
 *
 *   live.html     — the inline form: the live Svelte DiagramSceneFigure;
 *   portable.html — the portable form: the standalone renderSceneSvg document
 *                   (wide at desktop, `targetWidth: 390` at phone width, like
 *                   the built kit).
 *
 * It then runs the shipped helper
 * `@sentropic/design-system-elements/diagram-visibility` on both pages:
 *
 *   1. governance scene (DC-2a owner fixture `readme-overview`) and Focus
 *      dossier live figure (r7 connectors) — every link stroke and arrowhead
 *      must paint pixels at 1280x900 AND 390x844;
 *   2. a page-CSS rule hiding strokes at phone width fails at 390x844 only —
 *      the r6 defect, caught on BOTH the inline and the portable form;
 *   3. an unrelated animation (CSS keyframes + SMIL `<animate>`) never counts
 *      as stroke paint;
 *   4. with that animation running and strokes hidden at every width, the
 *      check still fails at both viewports.
 *
 * Run with:
 *
 *   node packages/elements/tests/browser/diagram-visibility.browser.test.mjs
 *
 * Requires the elements and diagram-canvas dists
 * (`node scripts/ensure-theme-dists.mjs --workspaces=@sentropic/design-system-elements`
 * then `npm --workspace @sentropic/design-system-elements run build`) and a
 * Chromium executable (CHROME_BIN or the Playwright cache).
 */
import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import {
  DEFAULT_DIAGRAM_VISIBILITY_VIEWPORTS,
  DiagramLinkVisibilityError,
  assertDiagramLinksPaint,
} from "@sentropic/design-system-elements/diagram-visibility";

const root = fileURLToPath(new URL("./", import.meta.url));
const witnessDir = join(root, "diagram-visibility/");
const elementsDist = fileURLToPath(new URL("../../dist/", import.meta.url));
const kitCss = join(elementsDist, "focus-kit", "renderer", "dossier.css");
const output = fileURLToPath(new URL("../../../../tmp/", import.meta.url));

const need = async (path, message) => {
  await access(path).catch(() => {
    throw new Error(`Missing ${path} — ${message}`);
  });
};
await need(join(elementsDist, "focus-diagrams", "diagram-visibility.js"), "build elements first (npm --workspace @sentropic/design-system-elements run build).");
await need(kitCss, "build the elements browser bundle first (npm --workspace @sentropic/design-system-elements run build:browser).");
await need(fileURLToPath(new URL("../../../../packages/diagram-canvas/dist/presentation/index.js", import.meta.url)), "build the dependency closure first (node scripts/ensure-theme-dists.mjs --workspaces=@sentropic/design-system-elements).");
await need(fileURLToPath(new URL("../../../../packages/themes/dist/index.js", import.meta.url)), "build the dependency closure first (node scripts/ensure-theme-dists.mjs --workspaces=@sentropic/design-system-elements).");

assert.equal(
  DEFAULT_DIAGRAM_VISIBILITY_VIEWPORTS.map(({ width, height }) => `${width}x${height}`).join(", "),
  "1280x900, 390x844",
  "the check ships with the desktop and phone viewports",
);

await mkdir(output, { recursive: true });
const work = await mkdtemp(join(output, "diagram-visibility-"));
// Chromium profiles and caches stay inside the worktree, never the system tmp.
process.env.DS_DIAGRAM_VISIBILITY_PROFILE = join(work, "profile");
let server;
const failures = [];
try {
  const site = join(work, "site");
  await build({
    root: witnessDir,
    configFile: false,
    envFile: false,
    base: "/",
    plugins: [svelte()],
    logLevel: "error",
    build: {
      outDir: site,
      target: "es2022",
      rollupOptions: { input: { live: join(witnessDir, "live.html"), portable: join(witnessDir, "portable.html") } },
    },
  });
  const mimes = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };
  server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://127.0.0.1").pathname;
    try {
      const file = path === "/kit.css" ? kitCss : join(site, path);
      if (!file.startsWith(site) && file !== kitCss) throw new Error("outside the witness");
      response.setHeader("content-type", mimes[extname(file)] ?? "application/octet-stream");
      response.end(await readFile(file));
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = (name, query) => `${origin}/${name}?${query}`;

  const record = (name, error) => {
    if (error === undefined) console.log(`  ok   ${name}`);
    else {
      console.error(`  FAIL ${name}: ${error.message}`);
      failures.push(name);
    }
  };

  async function expectVisible(name, url, options = {}) {
    const started = Date.now();
    try {
      const reports = await assertDiagramLinksPaint({ url }, options);
      const parts = reports.reduce((total, report) => total + report.parts.length, 0);
      if (parts === 0) throw new Error("discovered no link parts at all");
      console.log(`  ok   ${name} (${parts} parts, ${Date.now() - started} ms)`);
    } catch (error) {
      record(name, error);
    }
  }

  async function expectInvisible(name, url, expectedViewports, expectedKind = "(shaft)") {
    const started = Date.now();
    try {
      await assertDiagramLinksPaint({ url });
      record(name, new Error("every link painted — the mutant escaped"));
    } catch (error) {
      if (!(error instanceof DiagramLinkVisibilityError)) {
        record(name, error);
        return;
      }
      const viewports = error.failures.map((failure) => failure.viewport);
      try {
        assert.deepEqual(viewports, expectedViewports, "failing viewports");
        for (const failure of error.failures) {
          assert.ok(failure.invisible.length > 0, "lists the invisible link ids");
          // Hiding a shaft also unpaints its marker arrowhead, so heads may
          // be listed too — but the shaft entries must be there.
          assert.ok(failure.invisible.some((id) => id.endsWith(expectedKind)), `lists a ${expectedKind} entry`);
        }
        console.log(`  ok   ${name} (${error.failures.map((failure) => failure.invisible.length).join("+")} invisible, ${Date.now() - started} ms)`);
      } catch (assertion) {
        record(name, new Error(`${assertion.message}: ${error.message}`));
      }
    }
  }

  console.log("diagram link paint visibility — every stroke and arrowhead must paint");
  // 1. The two shipped forms, the two reference scenes, both viewports.
  await expectVisible("live governance scene paints at both viewports", page("live.html", "scene=governance"));
  await expectVisible("live Focus dossier figure paints at both viewports", page("live.html", "scene=focus-dossier"));
  await expectVisible("portable governance scene paints at both viewports", page("portable.html", "scene=governance"));
  await expectVisible("portable Focus dossier scene paints at both viewports", page("portable.html", "scene=focus-dossier"));
  // 2. The r6 defect: page CSS hiding strokes at phone width — caught on both forms.
  await expectInvisible("live hide-narrow mutant fails at 390x844 only", page("live.html", "scene=governance&mutant=hide-narrow"), ["390x844"]);
  await expectInvisible("portable hide-narrow mutant fails at 390x844 only", page("portable.html", "scene=governance&mutant=hide-narrow"), ["390x844"]);
  // 3. An unrelated animation is never credited to a stroke.
  await expectVisible("live unrelated animation is ignored", page("live.html", "scene=focus-dossier&mutant=anim"));
  await expectVisible("portable unrelated animation is ignored", page("portable.html", "scene=focus-dossier&mutant=anim"));
  // 4. Frozen or not, hidden strokes stay invisible even beside the animation.
  await expectInvisible("portable anim-hidden mutant fails at both viewports", page("portable.html", "scene=governance&mutant=anim-hidden"), ["1280x900", "390x844"]);
} finally {
  try { server?.close(); } catch { /* the harness is already failing */ }
  await rm(work, { recursive: true, force: true }).catch(() => {});
}
if (failures.length > 0) {
  console.error(`diagram visibility witness: ${failures.length} failure(s)`);
  process.exitCode = 1;
} else {
  console.log("diagram link paint visibility: all witness cases passed");
}
