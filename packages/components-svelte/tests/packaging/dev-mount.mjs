/**
 * Browser mount witness for the Svelte package — `Accordion` (with its
 * chevrons), `ObjectPage` → `Button` → `Icon`, and `DataTable` — in the two
 * shapes a consumer runs: a Vite dev server, and an esbuild production bundle
 * served statically.
 *
 * The 0.73.0 report (plume-sillage T2b/T10a) is a dev-only failure: with the
 * package installed under `node_modules`, `Icon`'s style sub-request
 * (`Icon.svelte?svelte&type=style&lang.css`) was handed to the CSS pipeline and
 * the page never mounted:
 *
 *     [postcss] .../dist/Icon.svelte?svelte&type=style&lang.css:2:17:
 *     Unknown word SVGAttributes
 *
 * Cause: Vite stamps every `.svelte` module inside `node_modules` with
 * `?v=<browserHash>` (vite-plugin-svelte registers `.svelte` in
 * `optimizeDeps.extensions`), and vite-plugin-svelte 6 looks the compiled CSS
 * up by the query-less filename, finds nothing, and lets `vite:css` read the
 * raw component from disk. `Icon` now ships its token rules as `icon.css`,
 * imported by the component, so it needs no virtual style module at all.
 *
 * This witness reproduces the consumer's layout — the built package is copied
 * into a real `node_modules/@sentropic/design-system-svelte` under a throwaway
 * app — and drives it in headless Chromium, in either mode:
 *
 *   --mode vite     a real Vite dev server with `@sveltejs/vite-plugin-svelte`,
 *                   the mode the T2b failure lived in;
 *   --mode esbuild  a production esbuild bundle of the same app (each `.svelte`
 *                   compiled with `svelte/compiler`), served statically — the
 *                   built path a shipped page takes, and the one that proves
 *                   `icon.css` reaches a bundle as CSS.
 *
 * It fails on any Vite error log, console error, failed request, or missing
 * render, and pins that no `?svelte&type=style` module exists for `Icon` while
 * `icon.css` reaches the document — as a dev module in vite mode, as the bundled
 * `main.css` in esbuild mode. The Accordion chevron is measured in both modes
 * and compared against the four compiled ports through
 * `scripts/consumer-witness/chevron-parity.mjs`, so the five ports are held to
 * one set of numbers instead of five hand-copied literals
 * (`scripts/consumer-witness/parity.mjs` runs the five).
 *
 * The consumer's fourth report (plume-sillage T10f) also pins the icon source:
 * with no `vitePreprocess()` in the consumer's config — the default since
 * vite-plugin-svelte 4 — `@lucide/svelte`'s 1667 `<script lang="ts">` sources
 * reach the browser as TypeScript (`Unexpected token '?'`). No glyph may come
 * from that package any more, so this run asserts that nothing in
 * `@lucide/svelte` is fetched at all, and that the chevrons an `Accordion`
 * renders are the DS's own, byte-identical components.
 *
 * Usage:
 *   node packages/components-svelte/tests/packaging/dev-mount.mjs [--mode vite|esbuild]
 *        [--json tmp/shots/svelte-vite.json]
 *
 * Browser: attaches to `ST_CDP_ENDPOINT` when it is set (the owner's 9333),
 * launches headless Chromium from `CHROME_BIN` otherwise — which is what CI has.
 * Exit 0 on pass, 1 on any failure.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer as createNetServer } from "node:net";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { openBrowser } from "../../../../scripts/consumer-witness/browser.mjs";
import { THEME_STROKE, chevronProblems, chevronRow } from "../../../../scripts/consumer-witness/chevron-parity.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, "..", "..");
const REPO_ROOT = path.resolve(PACKAGE_DIR, "..", "..");
const DIST_DIR = path.join(PACKAGE_DIR, "dist");
const PACKAGE_NAME = "@sentropic/design-system-svelte";
/** This witness speaks for the Svelte port of `chevron-parity.mjs`. */
const CONTEXT = "svelte";
const requireWorkspace = createRequire(path.join(REPO_ROOT, "package.json"));

const args = new Map();
for (let index = 2; index < process.argv.length; index += 2) {
  args.set(process.argv[index].replace(/^--/, ""), process.argv[index + 1]);
}
const MODES = ["vite", "esbuild"];
const mode = args.get("mode") ?? "vite";
if (!MODES.includes(mode)) throw new Error(`--mode must be one of ${MODES.join(", ")} (got ${mode})`);
const jsonOut = args.get("json") ?? null;

const failures = [];
function fail(label, detail = "") {
  failures.push(`${label}${detail ? `: ${detail}` : ""}`);
  console.error(`FAIL ${label}${detail ? ` — ${detail}` : ""}`);
}
function ok(label) {
  console.log(`ok ${label}`);
}

function needDist() {
  for (const file of [
    "index.js",
    "ObjectPage.svelte",
    "Button.svelte",
    "Icon.svelte",
    "icon.css",
    "Accordion.svelte",
    "DataTable.svelte",
    "lucide/index.js",
    "lucide/chevron-down.svelte"
  ]) {
    if (!existsSync(path.join(DIST_DIR, file))) {
      throw new Error(`packages/components-svelte/dist/${file} missing — run npm run build first`);
    }
  }
}

/** A free 127.0.0.1 port, so parallel runs never collide. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

/**
 * The consumer's layout: the package as a real directory under `node_modules`,
 * everything else linked from this workspace (no install, no network).
 */
function stageConsumer(work) {
  const modules = path.join(work, "node_modules");
  mkdirSync(path.join(modules, "@sentropic"), { recursive: true });
  for (const entry of readdirSync(path.join(REPO_ROOT, "node_modules"), { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "@sentropic") continue;
    symlinkSync(realpathSync(path.join(REPO_ROOT, "node_modules", entry.name)), path.join(modules, entry.name));
  }
  const scoped = path.join(REPO_ROOT, "node_modules", "@sentropic");
  for (const entry of readdirSync(scoped, { withFileTypes: true })) {
    if (entry.name === "design-system-svelte") continue;
    symlinkSync(realpathSync(path.join(scoped, entry.name)), path.join(modules, "@sentropic", entry.name));
  }

  const installed = path.join(modules, "@sentropic", "design-system-svelte");
  mkdirSync(installed, { recursive: true });
  cpSync(path.join(PACKAGE_DIR, "package.json"), path.join(installed, "package.json"));
  cpSync(DIST_DIR, path.join(installed, "dist"), { recursive: true });

  const app = path.join(work, "app");
  mkdirSync(app, { recursive: true });
  writeFileSync(
    path.join(app, "index.html"),
    [
      "<!doctype html>",
      '<html lang="en">',
      '  <head><meta charset="utf-8" /><title>DS dev mount</title><link rel="icon" href="data:," /></head>',
      "  <body>",
      '    <div id="page"></div>',
      '    <div id="toolbar"></div>',
      '    <div id="icon"></div>',
      '    <div id="icon-explicit"></div>',
      '    <div id="accordion"></div>',
      '    <div id="table"></div>',
      '    <script type="module" src="/main.js"></script>',
      "  </body>",
      "</html>",
      ""
    ].join("\n")
  );
  writeFileSync(
    path.join(app, "main.js"),
    [
      'import { mount } from "svelte";',
      `import ObjectPage from "${PACKAGE_NAME}/ObjectPage.svelte";`,
      `import Button from "${PACKAGE_NAME}/Button.svelte";`,
      `import Icon from "${PACKAGE_NAME}/Icon.svelte";`,
      `import Accordion from "${PACKAGE_NAME}/Accordion.svelte";`,
      `import DataTable from "${PACKAGE_NAME}/DataTable.svelte";`,
      "",
      "mount(ObjectPage, {",
      '  target: document.getElementById("page"),',
      "  props: {",
      '    entityTitle: "Consumer dev mount",',
      '    entityStatus: { tone: "info", label: "draft" },',
      '    primaryAction: "Publish"',
      "  }",
      "});",
      "",
      "mount(Button, {",
      '  target: document.getElementById("toolbar"),',
      '  props: { variant: "secondary", icon: "settings" }',
      "});",
      "",
      "mount(Icon, {",
      '  target: document.getElementById("icon"),',
      '  props: { name: "comment", title: "Comment" }',
      "});",
      "",
      "mount(Icon, {",
      '  target: document.getElementById("icon-explicit"),',
      '  props: { name: "target", strokeWidth: 1.5 }',
      "});",
      "",
      "// The T10f report: an Accordion renders a chevron per item, and those",
      "// chevrons used to be @lucide/svelte components loaded as TypeScript.",
      "mount(Accordion, {",
      '  target: document.getElementById("accordion"),',
      "  props: {",
      "    items: [",
      '      { id: "one", title: "First", content: "First panel body." },',
      '      { id: "two", title: "Second", content: "Second panel body." },',
      '      { id: "three", title: "Third", content: "Third panel body." }',
      "    ],",
      '    open: ["one"]',
      "  }",
      "});",
      "",
      "mount(DataTable, {",
      '  target: document.getElementById("table"),',
      "  props: {",
      '    columns: [{ key: "name", label: "Name" }, { key: "state", label: "State" }],',
      '    rows: [{ id: "r1", name: "plume", state: "open" }, { id: "r2", name: "sillage", state: "closed" }]',
      "  }",
      "});",
      ""
    ].join("\n")
  );
  writeFileSync(
    path.join(app, "vite.config.mjs"),
    [
      'import { svelte } from "@sveltejs/vite-plugin-svelte";',
      "",
      "export default {",
      "  plugins: [svelte()],",
      "  // Linked dependencies resolve outside this throwaway root (the workspace",
      "  // node_modules is itself linked), so the harness allows the serving paths.",
      "  // Polling for the same reason the consumer's own config uses it: shared",
      "  // hosts exhaust the inotify watch limit, and an EMFILE from the watcher is",
      "  // noise this witness has no business failing on.",
      "  server: { fs: { strict: false }, watch: { usePolling: true } }",
      "};",
      ""
    ].join("\n")
  );
  return app;
}

/** Vite logger that records what the dev server complains about. */
function recordingLogger() {
  const errors = [];
  const warns = [];
  const write = (line) => process.stdout.write(`${line}\n`);
  return {
    errors,
    warns,
    logger: {
      info: write,
      infoOnce: write,
      warn: (message) => {
        warns.push(message);
        write(message);
      },
      warnOnce: (message) => {
        warns.push(message);
        write(message);
      },
      error: (message) => {
        errors.push(message);
        console.error(message);
      },
      clearScreen: () => {},
      hasErrorLogged: () => false,
      hasWarned: false
    }
  };
}

/**
 * The production shape: one esbuild bundle of the same `main.js`, with every
 * `.svelte` compiled by `svelte/compiler` exactly as a consumer's bundler plugin
 * does. `css: "injected"` leaves each component's own `<style>` block to the
 * runtime; `icon.css` is a plain stylesheet import, so it is bundled as CSS and
 * reaches the page as a real `<link>`.
 */
async function buildWithEsbuild(app) {
  const esbuild = requireWorkspace("esbuild");
  const { compile } = requireWorkspace("svelte/compiler");
  const compilerWarnings = [];
  const started = Date.now();
  const result = await esbuild.build({
    absWorkingDir: app,
    entryPoints: ["./main.js"],
    bundle: true,
    write: false,
    outdir: path.join(app, "esbuild-out"),
    format: "esm",
    platform: "browser",
    target: "es2022",
    metafile: true,
    logLevel: "silent",
    loader: { ".svg": "dataurl" },
    plugins: [
      {
        name: "svelte",
        setup(build) {
          build.onLoad({ filter: /\.svelte$/ }, (file) => {
            const source = readFileSync(file.path, "utf8");
            const compiled = compile(source, {
              generate: "client",
              css: "injected",
              filename: file.path,
              dev: false
            });
            for (const warning of compiled.warnings) {
              compilerWarnings.push(`${path.relative(app, file.path)}: ${warning.code}`);
            }
            return {
              contents: compiled.js.code,
              loader: "js",
              resolveDir: path.dirname(file.path),
              watchFiles: [file.path]
            };
          });
        }
      }
    ]
  });
  if (result.errors.length > 0) {
    throw new Error(
      `esbuild failed:\n${result.errors.map((error) => `${error.location?.file}: ${error.text}`).join("\n")}`
    );
  }
  mkdirSync(path.join(app, "esbuild-out"), { recursive: true });
  for (const file of result.outputFiles) {
    mkdirSync(path.dirname(file.path), { recursive: true });
    writeFileSync(file.path, file.contents);
  }
  const html = readFileSync(path.join(app, "index.html"), "utf8").replace(
    '<script type="module" src="/main.js"></script>',
    '<link rel="stylesheet" href="/esbuild-out/main.css" /><script type="module" src="/esbuild-out/main.js"></script>'
  );
  writeFileSync(path.join(app, "esbuild.html"), html);
  return {
    ms: Date.now() - started,
    jsBytes: result.outputFiles.find((file) => file.path.endsWith(".js"))?.contents.length ?? 0,
    cssBytes: result.outputFiles.find((file) => file.path.endsWith(".css"))?.contents.length ?? 0,
    esbuildWarnings: result.warnings.map((warning) => warning.text),
    compilerWarnings,
    inputs: Object.keys(result.metafile.inputs).length
  };
}

/** Serve the built app, `/` answering with the entry document. */
function staticServer(root, entry) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml"
  };
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    let file = path.join(root, decodeURIComponent(url.pathname));
    if (url.pathname === "/" || url.pathname === "") file = path.join(root, entry);
    if (!file.startsWith(root) || !existsSync(file)) {
      response.writeHead(404).end("not found");
      return;
    }
    response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port })));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  needDist();
  const work = mkdtempSync(path.join(tmpdir(), `st-svelte-mount-${mode}-`));
  let server;
  let opened;
  const report = { context: CONTEXT, mode, viteVersion: null, bundle: null, browser: null, pins: null, problems: [] };
  try {
    const app = stageConsumer(work);
    let url;
    if (mode === "esbuild") {
      report.bundle = await buildWithEsbuild(app);
      ok(`esbuild bundle: ${report.bundle.jsBytes} B js, ${report.bundle.cssBytes} B css in ${report.bundle.ms} ms`);
      const started = await staticServer(app, "esbuild.html");
      server = started.server;
      url = `http://127.0.0.1:${started.port}/`;
      ok(`static server up on ${url}`);
    } else {
      const vite = await import("vite");
      const { errors: serverErrors, logger } = recordingLogger();
      const port = await freePort();
      const viteServer = await vite.createServer({
        root: app,
        configFile: path.join(app, "vite.config.mjs"),
        customLogger: logger,
        logLevel: "info",
        server: { port, strictPort: true, host: "127.0.0.1" }
      });
      await viteServer.listen();
      report.viteVersion = vite.version;
      ok(`vite dev server up on http://127.0.0.1:${port} (vite ${vite.version})`);
      const closeVite = viteServer.close.bind(viteServer);
      server = {
        close: async () => {
          for (const message of serverErrors) fail("vite", String(message));
          await closeVite();
        },
        port
      };
      url = `http://127.0.0.1:${port}/`;
    }
    report.url = url;

    // Attached when ST_CDP_ENDPOINT names a running Chromium, launched from
    // CHROME_BIN otherwise: a CI runner has the binary, not a live endpoint.
    const puppeteer = (await import("puppeteer-core")).default;
    opened = await openBrowser(puppeteer, { endpoint: process.env.ST_CDP_ENDPOINT });
    report.browser = { attached: opened.attached, executablePath: opened.executablePath, version: opened.version };
    ok(`browser ${opened.version}${opened.attached ? ` (attached to ${opened.attached})` : ` (${opened.executablePath})`}`);

    const page = await opened.browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    const pageProblems = [];
    page.on("console", (message) => {
      if (message.type() === "error") pageProblems.push(`console: ${message.text()}`);
    });
    page.on("pageerror", (error) => pageProblems.push(`pageerror: ${error.message}`));
    page.on("requestfailed", (request) =>
      pageProblems.push(`requestfailed: ${request.url()} ${request.failure()?.errorText ?? ""}`)
    );
    page.on("response", (response) => {
      if (response.status() >= 400 && !response.url().endsWith("/favicon.ico")) {
        pageProblems.push(`HTTP ${response.status()} ${response.url()}`);
      }
    });

    await page.goto(url, { waitUntil: "networkidle2", timeout: 30_000 });
    await page.waitForFunction(
      () =>
        document.querySelector("#page .st-op") !== null &&
        document.querySelector("#accordion .st-accordion__trigger") !== null &&
        document.querySelector("#table table") !== null,
      { timeout: 15_000 }
    );
    ok("page mounted: .st-op, the Accordion triggers and the DataTable are in the document");

    const rendered = await page.evaluate(() => {
      const text = (selector) => document.querySelector(selector)?.textContent?.trim() ?? null;
      const icon = document.querySelector("#icon svg");
      const buttonIcon = document.querySelector("#toolbar button.st-button svg");
      const explicit = document.querySelector("#icon-explicit svg");
      const chevrons = [...document.querySelectorAll("#accordion .st-accordion__icon svg")];
      const devStyles = [...document.querySelectorAll("style[data-vite-dev-id]")].map(
        (style) => style.getAttribute("data-vite-dev-id") ?? ""
      );
      // Which stylesheet actually carries the icon token rule. A Svelte
      // component `<style>` block arrives as an anonymous `<style>` element (no
      // dev id), a plain CSS module carries its module id, and a bundled
      // stylesheet is a `<link>` whose rules are reachable through
      // `document.styleSheets`. This is the pin: the rule must come from
      // `icon.css`, never from a `?svelte&type=style` module — the module a
      // consumer's dev server cannot resolve.
      const carriesToken = (text) => (text ?? "").includes("--st-component-icon-strokeWidth");
      const iconRuleSheets = [...document.querySelectorAll("style")]
        .filter((style) => carriesToken(style.textContent))
        .map((style) => style.getAttribute("data-vite-dev-id") ?? "(no dev id)");
      for (const sheet of document.styleSheets) {
        // An inline sheet is a <style> element, already scanned above: scanning
        // it twice would report the dev module as two carriers.
        if (!sheet.href) continue;
        let rules = "";
        try {
          rules = [...sheet.cssRules].map((rule) => rule.cssText).join("\n");
        } catch {
          rules = "";
        }
        if (carriesToken(rules)) iconRuleSheets.push(sheet.href);
      }
      return {
        title: text("#page h1.st-op__title"),
        buttonCount: document.querySelectorAll("#page button.st-button").length,
        buttonIcon: Boolean(buttonIcon),
        iconLabel: icon?.getAttribute("aria-label") ?? null,
        iconRole: icon?.getAttribute("role") ?? null,
        iconClass: icon?.getAttribute("class") ?? null,
        defaultStroke: icon ? getComputedStyle(icon).strokeWidth : null,
        defaultStrokeColour: icon ? getComputedStyle(icon).stroke : null,
        explicitStroke: explicit ? getComputedStyle(explicit).strokeWidth : null,
        iconRuleSheets,
        iconCssModules: devStyles.filter((id) => id.endsWith("/icon.css")),
        allDevStyles: devStyles.length,
        sheetHrefs: [...document.styleSheets].map((sheet) => sheet.href ?? "(inline)"),
        accordionItems: document.querySelectorAll("#accordion .st-accordion__item").length,
        accordionOpen: document.querySelectorAll("#accordion .st-accordion__item--open").length,
        accordionPanel: text("#accordion .st-accordion__panel"),
        chevronCount: chevrons.length,
        chevronClass: chevrons[0]?.getAttribute("class") ?? null,
        chevronPath: chevrons[0]?.querySelector("path")?.getAttribute("d") ?? null,
        chevronStroke: chevrons[0] ? getComputedStyle(chevrons[0]).strokeWidth : null,
        chevronBox: chevrons[0]?.getAttribute("width") ?? null,
        // The marker Icon writes when it was handed an explicit strokeWidth:
        // the one attribute that takes an icon out of the stroke token's reach.
        chevronMarker: chevrons[0]?.getAttribute("data-st-icon-stroke") ?? null,
        tableRows: document.querySelectorAll("#table table tbody tr").length,
        // Every module the browser really fetched: no glyph may come from the
        // lucide package any more (its sources are TypeScript a consumer does
        // not preprocess), and none of them may be a raw `.svelte` request.
        lucideRequests: performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((name) => name.includes("@lucide"))
      };
    });
    report.pins = rendered;

    if (rendered.title !== "Consumer dev mount") fail("object-page", `title is ${JSON.stringify(rendered.title)}`);
    else ok("ObjectPage renders its entity title");
    if (rendered.buttonCount < 1) fail("button", "ObjectPage rendered no .st-button");
    else ok("ObjectPage renders its action Button");
    if (!rendered.buttonIcon) fail("button-icon", "the Button rendered no Icon");
    else ok("Button renders its Icon child");
    if (rendered.iconRole !== "img" || rendered.iconLabel !== "Comment") {
      fail("icon", `role=${rendered.iconRole} aria-label=${rendered.iconLabel}`);
    } else ok("Icon renders with its accessible name");
    if (!/st-icon/.test(rendered.iconClass ?? "")) fail("icon-class", `class is ${JSON.stringify(rendered.iconClass)}`);
    else ok("Icon carries the st-icon class the token rule keys on");
    // The @layer st-icon token rules from icon.css must reach the document:
    // the layered rule beats the presentation attribute, the explicit
    // strokeWidth prop opts out through data-st-icon-stroke.
    if (rendered.defaultStroke !== "2.25px") fail("icon-token", `default stroke-width is ${rendered.defaultStroke}`);
    else ok("icon.css token rule applies the default stroke-width");
    if (rendered.explicitStroke !== "1.5px") fail("icon-prop", `explicit stroke-width is ${rendered.explicitStroke}`);
    else ok("an explicit strokeWidth keeps its presentation attribute");
    // Where the token rule arrives depends on the mode, and that is the point:
    // a dev server serves icon.css as its own module, a bundle folds it into
    // main.css. Either way no `?svelte&type=style` module may exist for Icon.
    if (mode === "vite") {
      if (rendered.allDevStyles === 0) fail("icon-css", "the dev server served no CSS module at all");
      if (rendered.iconCssModules.length !== 1) {
        fail("icon-css", `icon.css dev modules: ${rendered.iconCssModules.length}`);
      } else ok("icon.css is served as its own stylesheet module");
      if (rendered.iconRuleSheets.length !== 1 || !rendered.iconRuleSheets[0].endsWith("/icon.css")) {
        fail("icon-rule-sheet", `token rule carried by: ${JSON.stringify(rendered.iconRuleSheets)}`);
      } else ok("the icon token rule arrives from icon.css, not a component style module");
    } else {
      if (rendered.allDevStyles !== 0) {
        fail("icon-css", `a static bundle served ${rendered.allDevStyles} dev style module(s)`);
      } else ok("no dev style module: the bundle is static");
      const fromBundle = rendered.iconRuleSheets.filter((sheet) => sheet.endsWith("/esbuild-out/main.css"));
      if (rendered.iconRuleSheets.length !== 1 || fromBundle.length !== 1) {
        fail("icon-rule-sheet", `token rule carried by: ${JSON.stringify(rendered.iconRuleSheets)}`);
      } else ok("the icon token rule is bundled into main.css from icon.css");
    }

    // The T10f report: an Accordion must mount and draw its own chevrons, with
    // the shipped visuals — 18px box, token stroke 2.25, lucide's path payload
    // and its class contract.
    if (rendered.accordionItems !== 3) fail("accordion", `items: ${rendered.accordionItems}`);
    else ok("Accordion renders one row per item");
    if (rendered.accordionOpen !== 1 || rendered.accordionPanel !== "First panel body.") {
      fail("accordion-open", `open rows: ${rendered.accordionOpen}, panel: ${JSON.stringify(rendered.accordionPanel)}`);
    } else ok("Accordion opens the requested item only");
    if (rendered.chevronCount !== 3) fail("accordion-icon", `chevrons: ${rendered.chevronCount}`);
    else ok("Accordion renders one chevron per item");
    if (rendered.chevronClass !== "lucide-icon lucide lucide-chevron-down") {
      fail("accordion-icon-class", `class is ${JSON.stringify(rendered.chevronClass)}`);
    } else ok("the chevron keeps lucide's class contract");
    if (rendered.tableRows !== 2) fail("data-table", `rows: ${rendered.tableRows}`);
    else ok("DataTable renders its rows");
    if (rendered.lucideRequests.length > 0) {
      fail("no-lucide-module", `the page fetched ${rendered.lucideRequests.length}: ${rendered.lucideRequests[0]}`);
    } else ok("no module from @lucide/svelte is fetched");

    // The stroke token, on the bare Icon and on the Accordion chevron in the
    // same pass. The chevron is drawn by the package's own lucide copy, not by
    // `Icon`, so the token cannot reach it: 2.25 stays 2.25 (chevron-parity.mjs
    // declares that for this port, and the four compiled ports are held to the
    // same table).
    const themed = await page.evaluate(() => {
      const icon = document.querySelector("#icon svg");
      const chevron = document.querySelector("#accordion .st-accordion__icon svg");
      document.documentElement.style.setProperty("--st-component-icon-strokeWidth", "3px");
      const themedStroke = icon ? getComputedStyle(icon).strokeWidth : null;
      const chevronTokenStroke = chevron ? getComputedStyle(chevron).strokeWidth : null;
      document.documentElement.style.removeProperty("--st-component-icon-strokeWidth");
      return { themedStroke, chevronTokenStroke };
    });
    report.pins = { ...report.pins, ...themed };
    // The same row the summary prints, so `parity.mjs` can read the table
    // out of the reports instead of scraping stdout.
    report.chevron = chevronRow(CONTEXT, {
      box: rendered.chevronBox,
      path: rendered.chevronPath,
      stroke: rendered.chevronStroke,
      tokenStroke: themed.chevronTokenStroke
    });
    if (themed.themedStroke !== THEME_STROKE) fail("icon-theme", `themed stroke-width is ${themed.themedStroke}`);
    else ok("the icon token rule follows --st-component-icon-strokeWidth");
    const chevronFindings = chevronProblems(CONTEXT, {
      box: rendered.chevronBox,
      path: rendered.chevronPath,
      stroke: rendered.chevronStroke,
      tokenStroke: themed.chevronTokenStroke,
      class: rendered.chevronClass,
      marker: rendered.chevronMarker
    });
    for (const problem of chevronFindings) fail("chevron-parity", problem);
    if (chevronFindings.length === 0) ok("the chevron matches the five-port table");

    for (const problem of pageProblems) fail("page", problem);
    if (pageProblems.length === 0) ok("no console error, page error or failed request");

    await page.close();
    await sleep(50);
  } finally {
    if (opened) await opened.close();
    if (server) await server.close();
    rmSync(work, { recursive: true, force: true });
  }
  report.problems = failures;
  if (jsonOut) {
    mkdirSync(path.dirname(jsonOut), { recursive: true });
    writeFileSync(jsonOut, JSON.stringify(report, null, 2));
  }
  const pins = report.pins ?? {};
  console.log(
    JSON.stringify(
      {
        context: CONTEXT,
        mode,
        chevron: chevronRow(CONTEXT, {
          box: pins.chevronBox,
          path: pins.chevronPath,
          stroke: pins.chevronStroke,
          tokenStroke: pins.chevronTokenStroke
        }),
        defaultStroke: pins.defaultStroke,
        explicitStroke: pins.explicitStroke,
        themedStroke: pins.themedStroke,
        iconRuleSheets: pins.iconRuleSheets,
        bundle: report.bundle ? { jsBytes: report.bundle.jsBytes, cssBytes: report.bundle.cssBytes } : null,
        problems: failures
      },
      null,
      2
    )
  );
}

process.exitCode = 1;
try {
  await main();
  if (failures.length === 0) {
    console.log("\ndev mount witness passed");
    process.exitCode = 0;
  } else {
    console.error(`\ndev mount witness failed (${failures.length})`);
  }
} catch (error) {
  console.error(`FAIL dev-mount — ${error.stack ?? error.message}`);
  process.exitCode = 1;
}
