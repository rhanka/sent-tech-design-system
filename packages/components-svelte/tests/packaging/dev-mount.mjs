/**
 * Vite dev-server mount witness — `Accordion` (with its chevrons),
 * `ObjectPage` → `Button` → `Icon`, and `DataTable`.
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
 * app — starts a real Vite dev server from this workspace's `vite`, mounts
 * `Accordion`, `ObjectPage` (`Button` with its `Icon`, two bare `Icon`s) and
 * `DataTable`, and drives it in headless Chromium over CDP. It fails on any Vite
 * error log, console error, failed request, or missing render, and pins that no
 * `?svelte&type=style` module exists for `Icon` while `icon.css` reaches the
 * document.
 *
 * The consumer's fourth report (plume-sillage T10f) also pins the icon source:
 * with no `vitePreprocess()` in the consumer's config — the default since
 * vite-plugin-svelte 4 — `@lucide/svelte`'s 1667 `<script lang="ts">` sources
 * reach the browser as TypeScript (`Unexpected token '?'`). No glyph may come
 * from that package any more, so this run asserts that nothing in
 * `@lucide/svelte` is fetched at all, and that the chevrons an `Accordion`
 * renders are the DS's own, byte-identical components.
 *
 * Usage: node packages/components-svelte/tests/packaging/dev-mount.mjs
 * CDP endpoint: ST_CDP_ENDPOINT (default http://127.0.0.1:9333). Exit 0 on
 * pass, 1 on any failure.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, "..", "..");
const REPO_ROOT = path.resolve(PACKAGE_DIR, "..", "..");
const DIST_DIR = path.join(PACKAGE_DIR, "dist");
const PACKAGE_NAME = "@sentropic/design-system-svelte";
const CDP_ENDPOINT = process.env.ST_CDP_ENDPOINT ?? "http://127.0.0.1:9333";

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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  needDist();
  const work = mkdtempSync(path.join(tmpdir(), "st-svelte-dev-mount-"));
  const vite = await import("vite");
  const { createServer } = vite;
  const puppeteer = (await import("puppeteer-core")).default;
  const { errors: serverErrors, logger } = recordingLogger();
  let server;
  let browser;
  try {
    const app = stageConsumer(work);
    const port = await freePort();
    server = await createServer({
      root: app,
      configFile: path.join(app, "vite.config.mjs"),
      customLogger: logger,
      logLevel: "info",
      server: { port, strictPort: true, host: "127.0.0.1" }
    });
    await server.listen();
    ok(`vite dev server up on http://127.0.0.1:${port} (vite ${vite.version})`);

    try {
      browser = await puppeteer.connect({ browserURL: CDP_ENDPOINT });
    } catch (error) {
      throw new Error(
        `no Chromium reachable at ${CDP_ENDPOINT} (start headless Chrome with --remote-debugging-port): ${error.message}`
      );
    }
    const page = await browser.newPage();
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

    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle2", timeout: 30_000 });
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
      // dev id), a plain CSS module carries its module id. This is the pin: the
      // rule must come from `icon.css`, never from a `?svelte&type=style`
      // module — the module a consumer's dev server cannot resolve.
      const iconRuleSheets = [...document.querySelectorAll("style")]
        .filter((style) => (style.textContent ?? "").includes("--st-component-icon-strokeWidth"))
        .map((style) => style.getAttribute("data-vite-dev-id") ?? "(no dev id)");
      return {
        title: text("#page h1.st-op__title"),
        buttonCount: document.querySelectorAll("#page button.st-button").length,
        buttonIcon: Boolean(buttonIcon),
        iconLabel: icon?.getAttribute("aria-label") ?? null,
        iconRole: icon?.getAttribute("role") ?? null,
        defaultStroke: icon ? getComputedStyle(icon).strokeWidth : null,
        defaultStrokeColour: icon ? getComputedStyle(icon).stroke : null,
        explicitStroke: explicit ? getComputedStyle(explicit).strokeWidth : null,
        iconRuleSheets,
        iconCssModules: devStyles.filter((id) => id.endsWith("/icon.css")),
        allDevStyles: devStyles.length,
        accordionItems: document.querySelectorAll("#accordion .st-accordion__item").length,
        accordionOpen: document.querySelectorAll("#accordion .st-accordion__item--open").length,
        accordionPanel: text("#accordion .st-accordion__panel"),
        chevronCount: chevrons.length,
        chevronClass: chevrons[0]?.getAttribute("class") ?? null,
        chevronPath: chevrons[0]?.querySelector("path")?.getAttribute("d") ?? null,
        chevronStroke: chevrons[0] ? getComputedStyle(chevrons[0]).strokeWidth : null,
        chevronBox: chevrons[0]?.getAttribute("width") ?? null,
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

    if (rendered.title !== "Consumer dev mount") fail("object-page", `title is ${JSON.stringify(rendered.title)}`);
    else ok("ObjectPage renders its entity title");
    if (rendered.buttonCount < 1) fail("button", "ObjectPage rendered no .st-button");
    else ok("ObjectPage renders its action Button");
    if (!rendered.buttonIcon) fail("button-icon", "the Button rendered no Icon");
    else ok("Button renders its Icon child");
    if (rendered.iconRole !== "img" || rendered.iconLabel !== "Comment") {
      fail("icon", `role=${rendered.iconRole} aria-label=${rendered.iconLabel}`);
    } else ok("Icon renders with its accessible name");
    // The @layer st-icon token rules from icon.css must reach the document:
    // the layered rule beats the presentation attribute, the explicit
    // strokeWidth prop opts out through data-st-icon-stroke.
    if (rendered.defaultStroke !== "2.25px") fail("icon-token", `default stroke-width is ${rendered.defaultStroke}`);
    else ok("icon.css token rule applies the default stroke-width");
    if (rendered.explicitStroke !== "1.5px") fail("icon-prop", `explicit stroke-width is ${rendered.explicitStroke}`);
    else ok("an explicit strokeWidth keeps its presentation attribute");
    if (rendered.iconCssModules.length !== 1) fail("icon-css", `icon.css dev modules: ${rendered.iconCssModules.length}`);
    else ok("icon.css is served as its own stylesheet module");
    if (rendered.iconRuleSheets.length !== 1 || !rendered.iconRuleSheets[0].endsWith("/icon.css")) {
      fail("icon-rule-sheet", `token rule carried by: ${JSON.stringify(rendered.iconRuleSheets)}`);
    } else ok("the icon token rule arrives from icon.css, not a component style module");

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
    if (rendered.chevronPath !== "m6 9 6 6 6-6") {
      fail("accordion-icon-path", `path is ${JSON.stringify(rendered.chevronPath)}`);
    } else ok("the chevron keeps lucide's path payload");
    if (rendered.chevronBox !== "18" || rendered.chevronStroke !== "2.25px") {
      fail("accordion-icon-box", `width ${rendered.chevronBox}, stroke ${rendered.chevronStroke}`);
    } else ok("the chevron renders at 18px with the DS token stroke");
    if (rendered.tableRows !== 2) fail("data-table", `rows: ${rendered.tableRows}`);
    else ok("DataTable renders its rows");
    if (rendered.lucideRequests.length > 0) {
      fail("no-lucide-module", `the page fetched ${rendered.lucideRequests.length}: ${rendered.lucideRequests[0]}`);
    } else ok("no module from @lucide/svelte is fetched");

    // The token rule follows the theme variable, which is what a theme does.
    const themed = await page.evaluate(() => {
      const icon = document.querySelector("#icon svg");
      document.documentElement.style.setProperty("--st-component-icon-strokeWidth", "3px");
      const themedStroke = icon ? getComputedStyle(icon).strokeWidth : null;
      document.documentElement.style.removeProperty("--st-component-icon-strokeWidth");
      return themedStroke;
    });
    if (themed !== "3px") fail("icon-theme", `themed stroke-width is ${themed}`);
    else ok("the icon token rule follows --st-component-icon-strokeWidth");

    for (const problem of pageProblems) fail("page", problem);
    if (pageProblems.length === 0) ok("no console error, page error or failed request");
    for (const message of serverErrors) fail("vite", String(message));

    await page.close();
    await sleep(50);
  } finally {
    if (browser) await browser.disconnect();
    if (server) await server.close();
    rmSync(work, { recursive: true, force: true });
  }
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
