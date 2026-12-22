import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, extname, resolve } from "node:path";
import { build } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import puppeteer from "puppeteer-core";
import { buildPreview } from "../../examples/eval-lineage/build.mjs";
import { buildDocumentedEvalLineage, evalLineageRelationTable } from "@sentropic/design-system-elements";
import { barEnvelope, decisionDocument, lineageInput, reportDocument, tableReportDocument, projection, tables } from "../../examples/eval-lineage/fixture.mjs";

const proof = Buffer.from("Vérification B utilise Référence v2.\nLa relecture prévoit d’utiliser Référence v2.\n");
const documentedSources = decisionDocument.sources.map((source) => source.id === "reference-manifest" ? {
  ...source, mediaType: "text/plain", data: proof.toString("base64"),
  size: proof.length, sha256: createHash("sha256").update(proof).digest("hex"),
} : source);
const documentedLineage = buildDocumentedEvalLineage({
  ...lineageInput,
  edges: [{
    from: "reference", to: "verify", relation: "uses", evidenceId: "reference-manifest", revision: "record-r1",
    relationshipLabel: "used-for-measurement", status: "observed",
    sourceLocator: { sourceId: "reference-manifest", locator: { kind: "lines", start: 1, end: 1 } },
  }, {
    from: "reference", to: "replay", relation: "uses", evidenceId: "reference-manifest", revision: "record-r2",
    relationshipLabel: "used-for-measurement", status: "planned",
    sourceLocator: { sourceId: "reference-manifest", locator: { kind: "lines", start: 2, end: 2 } },
  }],
}, { sources: documentedSources });
const documentedTable = evalLineageRelationTable(documentedLineage);
const documentedDoc = {
  ...decisionDocument,
  sections: decisionDocument.sections.map((section) => section.id === "lineage" ? { ...section, scene: documentedLineage.scene } : section),
  annexes: decisionDocument.annexes.map((annex) => annex.id === "annex:relationships" ? { ...annex, blocks: [documentedTable] } : annex),
  sources: documentedSources,
};

const root = fileURLToPath(new URL("./eval-lineage/", import.meta.url));
const browserDist = fileURLToPath(new URL("../../dist/browser/", import.meta.url));
const kitCss = fileURLToPath(new URL("../../dist/focus-kit/renderer/dossier.css", import.meta.url));
const output = fileURLToPath(new URL("../../../../tmp/", import.meta.url));
const goldenDir = fileURLToPath(new URL("../../../../docs/eval-lineage/", import.meta.url));
const update = process.argv.includes("--update-goldens");
const verify = process.argv.includes("--verify-goldens");
assert.ok(!(update && verify), "Choose either --update-goldens or --verify-goldens.");
const goldens = update || verify;
const chrome = process.env.CHROME_BIN;
if (!chrome) throw new Error("Set CHROME_BIN to a Chrome for Testing executable.");
const fontConfig = join(output, "eval-lineage-fonts", "fonts.conf");
if (goldens) {
  await access(fontConfig).catch(() => {
    throw new Error("Run bash packages/elements/tests/browser/eval-lineage-fonts.sh first.");
  });
}

await mkdir(output, { recursive: true });
if (update) await mkdir(goldenDir, { recursive: true });
const work = await mkdtemp(join(output, "lineage-check-"));
let browser;
let server;
try {
  await build({
    root,
    configFile: false,
    envFile: false,
    base: "/",
    plugins: [svelte()],
    logLevel: "error",
    build: { outDir: work, target: "es2022" },
  });
  const payload = JSON.stringify({ doc: decisionDocument, lineage: projection, barEnvelope });
  const documentedPayload = JSON.stringify({ doc: documentedDoc, lineage: documentedLineage, barEnvelope });
  const html = (await readFile(join(work, "index.html"), "utf8"))
    .replace("</title>", '</title><script type="module" src="/elements/elements.js"></script>');
  const mimes = { ".js": "text/javascript", ".css": "text/css" };
  server = createServer(async (request, response) => {
    const { pathname: path, searchParams } = new URL(request.url, "http://127.0.0.1");
    try {
      if (path === "/") {
        response.setHeader("content-type", "text/html; charset=utf-8");
        response.end(html);
      } else if (path === "/payload.json") {
        response.setHeader("content-type", "application/json");
        response.end(searchParams.has("documented") ? documentedPayload : payload);
      } else if (path === "/kit.css") {
        response.setHeader("content-type", "text/css");
        response.end(await readFile(kitCss));
      } else if (/^\/(assets|elements)\/[\w.-]+(?:\/[\w.-]+)*$/.test(path) && !path.split("/").includes("..")) {
        const file = path.startsWith("/assets/") ? join(work, path) : join(browserDist, path.slice("/elements/".length));
        response.setHeader("content-type", mimes[extname(file)] ?? "application/octet-stream");
        response.end(await readFile(file));
      } else {
        response.writeHead(404).end();
      }
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const hostname = `http://127.0.0.1:${server.address().port}`;
  const cwd = process.cwd();
  const profile = join(work, "chrome");
  const runtime = join(work, "runtime");
  await mkdir(profile);
  await mkdir(runtime, { mode: 0o700 });
  try {
    // Chrome's profile socket must fit Linux's Unix socket path limit.
    process.chdir(profile);
    browser = await puppeteer.launch({
      executablePath: resolve(cwd, chrome),
      headless: true,
      userDataDir: profile,
      env: {
        ...process.env,
        TMPDIR: ".",
        XDG_CONFIG_HOME: join(work, "config"),
        XDG_CACHE_HOME: join(work, "cache"),
        XDG_DATA_HOME: join(work, "data"),
        XDG_RUNTIME_DIR: runtime,
        ...(goldens ? { FONTCONFIG_FILE: fontConfig } : {}),
      },
      args: ["--no-sandbox", "--lang=fr-FR", "--disable-gpu", "--disable-lcd-text", "--force-color-profile=srgb"],
    });
  } finally {
    process.chdir(cwd);
  }
  if (goldens) assert.equal(await browser.version(), "Chrome/159.0.8154.6", "Chrome for Testing version for the reference PNGs");
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (request.url().startsWith(hostname) || request.url().startsWith("file:") || request.url().startsWith("data:")) {
      void request.continue();
    } else {
      void request.abort();
    }
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  for (const [width, height] of [[1280, 720], [360, 640]]) {
    for (const theme of ["light", "dark"]) {
      await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: width === 360, hasTouch: width === 360 });
      let reference;
      for (const framework of ["svelte", "react", "vue", "angular"]) {
        await page.goto(`${hostname}/?framework=${framework}&theme=${theme}`);
        try {
          await page.waitForFunction(() =>
            document.querySelector("st-bar-chart")?.shadowRoot?.querySelector("svg") &&
            document.querySelectorAll("[data-lineage-node]").length === 10);
        } catch (error) {
          const state = await page.evaluate(() => ({
            marks: document.querySelectorAll("[data-lineage-node]").length,
            chart: document.querySelector("st-bar-chart")?.shadowRoot?.textContent,
          }));
          throw new Error(`Mount failed in ${framework}: ${JSON.stringify({ errors, state })}`, { cause: error });
        }
        await page.evaluate(() => document.fonts.ready);
        const snapshot = await page.evaluate(() => {
          const rounded = (value) => Math.round(value * 1000) / 1000;
          const plot = document.querySelector("[data-st-diagram] .st-diagramSceneFigure-world");
          const marks = [...plot.querySelectorAll("[data-lineage-node]")].map((mark) => {
            const { left, top, width, height } = mark.style;
            return [mark.getAttribute("data-scene-occurrence"), mark.textContent, ...[left, top, width, height].map(parseFloat).map(rounded)];
          });
          const heads = new Set([...plot.querySelectorAll("[data-head-for]")].map((head) => head.getAttribute("data-head-for")));
          const relations = [...plot.querySelectorAll("[data-scene-edge]")].map((edge) => {
            const id = edge.getAttribute("data-scene-edge");
            return [id, edge.getAttribute("points") ?? edge.getAttribute("d"), heads.has(id) || edge.hasAttribute("marker-end")];
          });
          const chart = document.querySelector("st-bar-chart").shadowRoot;
          const bars = [...chart.querySelectorAll(".st-barChart__bar")].map((bar) => {
            const { x, y, width, height } = bar.getBBox();
            return [x, y, width, height].map(rounded);
          });
          const cells = [...document.querySelector('[data-anchor-id="annex:measurements"] tbody').rows]
            .map((row) => [...row.cells].map((cell) => cell.textContent));
          const labels = [...plot.querySelectorAll("[data-scene-label]")].map((label) => label.getAttribute("data-scene-label"));
          const printed = decodeURIComponent(document.querySelector("[data-st-diagram-print]").src);
          const printedLabels = [...printed.matchAll(/data-scene-label="([^"]+)"/g)].map(([, id]) => id);
          return { marks, relations, labels, printedLabels, cells, bars, bar: chart.querySelector("svg").textContent, overflow: document.documentElement.scrollWidth > innerWidth };
        });
        assert.equal(snapshot.overflow, false);
        assert.equal(snapshot.marks.length, projection.nodeRows.length);
        assert.equal(snapshot.relations.length, projection.edgeRows.filter((edge) => edge.sceneRelationId).length);
        assert.ok(snapshot.relations.every(([, path, arrow]) => path && arrow));
        assert.ok(snapshot.labels.length > 0);
        assert.deepEqual([...snapshot.labels].sort(), [...snapshot.printedLabels].sort(), "the live figure names the relationships the print names");
        assert.deepEqual(snapshot.cells, tables.find((table) => table.id === "measurements").rows);
        assert.match(snapshot.bar, /90/);
        assert.match(snapshot.bar, /100/);
        assert.equal(snapshot.bars.length, 2);
        assert.equal(snapshot.bars[0][0], snapshot.bars[1][0], "both bars start on the zero baseline");
        assert.ok(Math.abs(snapshot.bars[0][2] / snapshot.bars[1][2] - 0.9) < 0.001);
        await page.$eval("[data-st-diagram]", (figure) => figure.scrollIntoView({ block: "start" }));
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
        const png = Buffer.from(await page.screenshot());
        const image = `${width}x${height}-${theme}.png`;
        if (!reference) {
          reference = { png, snapshot };
          if (update) await writeFile(join(goldenDir, image), png);
          if (verify && !png.equals(await readFile(join(goldenDir, image)))) {
            const actualDir = join(output, "eval-lineage-actual");
            await mkdir(actualDir, { recursive: true });
            const actual = join(actualDir, image);
            await writeFile(actual, png);
            assert.fail(`Reference screenshot ${image} differs. Actual screenshot: ${actual}`);
          }
        } else {
          assert.deepEqual(snapshot, reference.snapshot, `${framework} geometry and tables`);
          assert.ok(png.equals(reference.png), `${framework} pixel parity in ${image}`);
        }

        const viewport = "[data-st-diagram] .st-diagramSceneFigure-viewport";
        const instructions = await page.$eval('[role="status"]', (el) => el.textContent);
        assert.match(instructions, /Parcourez la provenance avec les flèches/);
        assert.ok((await page.$eval(viewport, (plot) => plot.getAttribute("aria-label"))).endsWith(instructions));
        if (width === 360) {
          const node = `[data-lineage-node="${projection.nodeRows.length - 1}"]`;
          // The phone view is a pure zoom-out: every node is on screen without a swipe.
          const outside = await page.$eval(viewport, (plot) => {
            const { left, right } = plot.getBoundingClientRect();
            return [...plot.querySelectorAll("[data-lineage-node]")].filter((mark) => {
              const box = mark.getBoundingClientRect();
              return box.left < left - 1 || box.right > right + 1;
            }).length;
          });
          assert.equal(outside, 0, "the whole width of the provenance fits the phone");
          await page.$eval(node, (mark) => mark.scrollIntoView({ block: "center" }));
          const tap = await page.$eval(node, (mark) => {
            const { left, top, width, height } = mark.getBoundingClientRect();
            const x = left + width / 2;
            const y = top + height / 2;
            return { x, y, canTap: mark.contains(document.elementFromPoint(x, y)) };
          });
          assert.equal(tap.canTap, true, "the node is tappable");
          await page.touchscreen.tap(tap.x, tap.y);
          assert.match(await page.$eval('[role="status"]', (el) => el.textContent), /Score vérifié.*Épinglé/);
        }
        await page.focus(viewport);
        await page.keyboard.press("End");
        await page.keyboard.press("Enter");
        assert.match(await page.$eval('[role="status"]', (el) => el.textContent), /Score vérifié.*Épinglé/);
        assert.equal(await page.$$eval("[data-scene-edge][data-lineage-active]", (marks) => marks.length), 1);
        await page.keyboard.press("Escape");
        assert.equal(await page.$$eval("[data-lineage-active]", (marks) => marks.length), 0);
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(() => document.activeElement?.matches(".st-diagramSceneFigure-viewport")), false);
        assert.equal(await page.evaluate(() => window.intents.length), 0, "lineage exploration stays local");
        await page.click('[data-option-id="archive"]');
        assert.equal(await page.evaluate(() => window.intents.at(-1)?.target), "archive");
      }
      console.log(`Four hosts · ${width}×${height} · ${theme}`);
    }
  }

  const media = await page.createCDPSession();
  await media.send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await page.focus("[data-st-diagram] .st-diagramSceneFigure-viewport");
  await page.keyboard.press("End");
  const forced = await page.evaluate(() => {
    const mark = document.querySelector("[data-lineage-node][data-lineage-active]");
    return {
      forced: matchMedia("(forced-colors: active)").matches,
      overflow: document.documentElement.scrollWidth > innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      outline: getComputedStyle(mark).outlineStyle,
      edges: document.querySelectorAll("[data-scene-edge][data-lineage-active]").length,
      readout: document.querySelector('[role="status"]').textContent,
    };
  });
  assert.deepEqual([forced.forced, forced.overflow, forced.outline, forced.edges], [true, false, "solid", 1], JSON.stringify(forced));
  assert.match(forced.readout, /Score vérifié/);
  await media.send("Emulation.setEmulatedMedia", { features: [] });
  await media.detach();

  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  for (const framework of ["svelte", "react", "vue", "angular"]) {
    await page.goto(`${hostname}/?framework=${framework}&theme=light&documented`);
    const legend = ".st-diagramDataFlowTable[open] tbody tr";
    await page.waitForSelector(legend, { visible: true });
    assert.match(await page.$eval(legend, (row) => row.textContent), /Référence v2.*used for measurement · observed.*Vérification B/);
    const cells = await page.$$eval('[data-anchor-id="annex:relationships"] tbody tr', (rows) =>
      rows.map((row) => [...row.cells].map((cell) => cell.textContent)));
    assert.deepEqual(cells, documentedTable.rows);
    const reference = documentedLineage.nodeRows.findIndex(({ id }) => id === "reference");
    await page.click(`[data-lineage-node="${reference}"]`);
    const readout = await page.$eval('[role="status"]', (node) => node.textContent);
    assert.match(readout, /observed/);
    assert.doesNotMatch(readout, /planned/);
  }

  for (const [name, doc] of [["décision", decisionDocument], ["rapport", reportDocument]]) {
    const offline = join(work, `${name}.html`);
    await writeFile(offline, buildPreview(doc));
    for (const width of [390, 820, 1280]) {
      await page.setViewport({ width, height: 720, deviceScaleFactor: 1 });
      await page.goto(pathToFileURL(offline).href);
      await page.waitForSelector("[data-st-diagram] svg");
      const result = await page.evaluate(() => {
        const table = document.querySelector('[data-anchor-id="annex:nodes"] table');
        return {
          nodes: table.tBodies[0].rows.length,
          headers: table.querySelectorAll('th[scope="row"]').length,
          source: document.querySelector('[data-anchor-id="scores"]')?.textContent,
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
      assert.equal(result.nodes, projection.nodeRows.length);
      assert.equal(result.headers, result.nodes);
      assert.match(result.source, /SHA-256/);
      assert.equal(result.overflow, false, `${name} à ${width}px`);
      await page.emulateMediaType("print");
      const print = await page.$eval('[data-anchor-id="annex:nodes"] table', (node) => node.getBoundingClientRect().height);
      assert.ok(print > 0, "closed provenance table prints expanded");
      await page.emulateMediaType("screen");
    }
    console.log(`Kit autonome hors ligne · ${name}`);
  }
  const tablesOnly = join(work, "tables.html");
  await writeFile(tablesOnly, buildPreview(tableReportDocument));
  await page.goto(pathToFileURL(tablesOnly).href);
  await page.waitForSelector('[data-anchor-id="annex:measurements"]');
  assert.equal(await page.$("[data-st-diagram]"), null);
  const fallback = await page.$$eval('[data-anchor-id="annex:measurements"] tr', (rows) => rows.length);
  assert.equal(fallback, 5);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await rm(work, { recursive: true, force: true });
}
