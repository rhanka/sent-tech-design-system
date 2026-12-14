/**
 * Browser consumer witness for the four compiled framework packages — the
 * counterpart of `packages/components-svelte/tests/packaging/dev-mount.mjs`.
 *
 * `dist-consumable.suite.mjs` proves the shipped files bundle and mount under
 * esbuild's parser and a jsdom DOM, but jsdom has no cascade worth trusting:
 * it cannot say whether `Icon`'s token rule actually lands on the SVG. So this
 * script does what a consumer does, twice, in a real browser:
 *
 *   --mode vite     the package installed under `node_modules`, served by a
 *                   real Vite dev server — the Svelte package's T2b failure was
 *                   dev-only, so dev has to be exercised directly;
 *   --mode esbuild  a production esbuild bundle of the same app, served
 *                   statically — the built path a shipped page takes.
 *
 * Both modes stage `dist/` as an installed directory, link every dependency
 * from this workspace (no install), mount `Accordion` (with its chevrons), a
 * `Button` carrying an `Icon`, bare `Icon`s (default stroke and an explicit
 * one), and a `DataTable`, then drive headless Chromium — attached to
 * `ST_CDP_ENDPOINT` (9333, the owner's port) when it names one, launched from
 * `CHROME_BIN` otherwise, which is what CI has — and assert the render *and*
 * the computed styles:
 * `st-icon` class, default stroke 2.25, the explicit stroke surviving, the
 * themed override taking effect, the `@layer st-icon` rule reaching the
 * document from `dist/styles.css`, and the Accordion chevron's box, path and
 * stroke — compared against the same numbers in all five ports through
 * `chevron-parity.mjs`, themed step included, so a port that pins the stroke on
 * the SVG instead of letting the token drive it fails here.
 *
 * Usage:
 *   node scripts/consumer-witness/dev-mount.mjs --framework react [--mode vite]
 *        [--shot tmp/shots/react-vite.png] [--json tmp/shots/react-vite.json]
 *
 * Exit 0 on pass, 1 on any failed pin, Vite error or console error.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync, cpSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { createServer as createNetServer } from "node:net";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { openBrowser } from "./browser.mjs";
import { THEME_STROKE, chevronProblems, chevronRow } from "./chevron-parity.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..");
const requireWorkspace = createRequire(path.join(REPO_ROOT, "package.json"));

const args = new Map();
for (let index = 2; index < process.argv.length; index += 2) {
  args.set(process.argv[index].replace(/^--/, ""), process.argv[index + 1]);
}
const framework = args.get("framework");
if (!framework) throw new Error("--framework react|vue|angular|preact is required");
const mode = args.get("mode") ?? "vite";
const shot = args.get("shot") ?? null;
const jsonOut = args.get("json") ?? null;
const cdp = process.env.ST_CDP_ENDPOINT ?? null;

const PACKAGES = {
  react: { dir: "components-react", name: "@sentropic/design-system-react" },
  vue: { dir: "components-vue", name: "@sentropic/design-system-vue" },
  angular: { dir: "components-angular", name: "@sentropic/design-system-angular" },
  preact: { dir: "components-preact", name: "@sentropic/design-system-preact" }
};
const target = PACKAGES[framework];
if (!target) throw new Error(`unknown framework ${framework}`);
const PACKAGE_DIR = path.join(REPO_ROOT, "packages", target.dir);
const DIST_DIR = path.join(PACKAGE_DIR, "dist");

/* ------------------------------------------------------------------ fixtures */

const ITEMS = [
  { id: "one", title: "First", content: "First panel body." },
  { id: "two", title: "Second", content: "Second panel body." },
  { id: "three", title: "Third", content: "Third panel body." }
];
const COLUMNS = [
  { key: "name", label: "Name" },
  { key: "state", label: "State" }
];
const ROWS = [
  { id: "r1", name: "plume", state: "open" },
  { id: "r2", name: "sillage", state: "closed" }
];

function mainJs() {
  if (framework === "react") {
    return `import React, { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { Accordion, Button, DataTable, Icon } from "${target.name}";
import "${target.name}/styles.css";

const items = ${JSON.stringify(ITEMS)};
const columns = ${JSON.stringify(COLUMNS)};
const rows = ${JSON.stringify(ROWS)};

function App() {
  return h(React.Fragment, null,
    h("div", { id: "toolbar" }, h(Button, { variant: "secondary", icon: "settings" }, "Settings")),
    h("div", { id: "icon" }, h(Icon, { name: "settings", title: "Settings icon" })),
    h("div", { id: "icon-explicit" }, h(Icon, { name: "target", strokeWidth: 1.5 })),
    h("div", { id: "accordion" }, h(Accordion, { items, open: ["one"] })),
    h("div", { id: "table" }, h(DataTable, { columns, rows }))
  );
}

createRoot(document.getElementById("page")).render(h(App));
`;
  }
  if (framework === "preact") {
    return `import { h, Fragment, render } from "preact";
import { Accordion, Button, DataTable, Icon } from "${target.name}";
import "${target.name}/styles.css";

const items = ${JSON.stringify(ITEMS)};
const columns = ${JSON.stringify(COLUMNS)};
const rows = ${JSON.stringify(ROWS)};

function App() {
  return h(Fragment, null,
    h("div", { id: "toolbar" }, h(Button, { variant: "secondary", icon: "settings" }, "Settings")),
    h("div", { id: "icon" }, h(Icon, { name: "settings", title: "Settings icon" })),
    h("div", { id: "icon-explicit" }, h(Icon, { name: "target", strokeWidth: 1.5 })),
    h("div", { id: "accordion" }, h(Accordion, { items, open: ["one"] })),
    h("div", { id: "table" }, h(DataTable, { columns, rows }))
  );
}

render(h(App), document.getElementById("page"));
`;
  }
  if (framework === "vue") {
    return `import { createApp, h } from "vue";
import { Accordion, Button, DataTable, Icon } from "${target.name}";
import "${target.name}/styles.css";

const items = ${JSON.stringify(ITEMS)};
const columns = ${JSON.stringify(COLUMNS)};
const rows = ${JSON.stringify(ROWS)};

const App = {
  name: "WitnessApp",
  render() {
    return h("div", null, [
      h("div", { id: "toolbar" }, [h(Button, { variant: "secondary", icon: "settings" }, () => "Settings")]),
      h("div", { id: "icon" }, [h(Icon, { name: "settings", title: "Settings icon" })]),
      h("div", { id: "icon-explicit" }, [h(Icon, { name: "target", strokeWidth: 1.5 })]),
      h("div", { id: "accordion" }, [h(Accordion, { items, open: ["one"] })]),
      h("div", { id: "table" }, [h(DataTable, { columns, rows })])
    ]);
  }
};

createApp(App).mount("#page");
`;
  }
  return `import "@angular/compiler";
import { Component, provideZonelessChangeDetection } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { Accordion, Button, DataTable, Icon } from "${target.name}";
import "${target.name}/styles.css";

const items = ${JSON.stringify(ITEMS)};
const columns = ${JSON.stringify(COLUMNS)};
const rows = ${JSON.stringify(ROWS)};

let App = class WitnessApp {
  items = items;
  columns = columns;
  rows = rows;
};

App = Component({
  selector: "app-root",
  standalone: true,
  imports: [Accordion, Button, DataTable, Icon],
  template: \`
    <div id="toolbar"><st-button variant="secondary" icon="settings">Settings</st-button></div>
    <div id="icon"><st-icon name="settings" title="Settings icon"></st-icon></div>
    <div id="icon-explicit"><st-icon name="target" [strokeWidth]="1.5"></st-icon></div>
    <div id="accordion"><st-accordion [items]="items" [open]="['one']"></st-accordion></div>
    <div id="table"><st-data-table [columns]="columns" [rows]="rows"></st-data-table></div>
  \`
})(App);

bootstrapApplication(App, { providers: [provideZonelessChangeDetection()] });
`;
}

const HTML = [
  "<!doctype html>",
  '<html lang="en">',
  "  <head>",
  '    <meta charset="utf-8" />',
  "    <title>DS consumer witness</title>",
  '    <link rel="icon" href="data:," />',
  "  </head>",
  "  <body>",
  '    <main id="page" style="width: 1200px; padding: 24px; background: #fff"></main>',
  '    <script type="module" src="/main.js"></script>',
  "  </body>",
  "</html>",
  ""
].join("\n");

/* ---------------------------------------------------------------- staging */

function linkInto(modulesDir, name, fromDir) {
  const requireFrom = createRequire(path.join(fromDir, "package.json"));
  let manifest;
  try {
    manifest = requireFrom.resolve(`${name}/package.json`);
  } catch {
    // Not every package exports its `package.json`, and the entry file is not
    // always at the package root (`@preact/signals` points into `dist/`), so
    // walk up from the resolved entry to the nearest package.json instead of
    // assuming the entry's directory is the package directory.
    try {
      let dir = path.dirname(requireFrom.resolve(name));
      for (;;) {
        if (existsSync(path.join(dir, "package.json"))) {
          manifest = path.join(dir, "package.json");
          break;
        }
        const parent = path.dirname(dir);
        if (parent === dir) return false;
        dir = parent;
      }
    } catch {
      return false;
    }
  }
  const resolved = path.dirname(manifest);
  const linkPath = path.join(modulesDir, name);
  if (existsSync(linkPath)) return true;
  mkdirSync(path.dirname(linkPath), { recursive: true });
  symlinkSync(realpathSync(resolved), linkPath);
  return true;
}

function stage(work) {
  const app = path.join(work, "app");
  const modules = path.join(work, "node_modules");
  mkdirSync(app, { recursive: true });
  mkdirSync(path.join(modules, "@sentropic"), { recursive: true });

  // Peer/framework runtimes and tools, always from this workspace: no install.
  // Scope directories are expanded by name: `@preact` has no package.json of
  // its own, and the staging directory is outside the repo now, so a missed
  // link cannot fall back to the workspace's node_modules.
  for (const entry of readdirSync(path.join(REPO_ROOT, "node_modules"), { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "@sentropic") continue;
    if (entry.name.startsWith("@")) {
      for (const scoped of readdirSync(path.join(REPO_ROOT, "node_modules", entry.name))) {
        linkInto(modules, `${entry.name}/${scoped}`, REPO_ROOT);
      }
      continue;
    }
    linkInto(modules, entry.name, REPO_ROOT);
  }
  for (const name of readdirSync(path.join(REPO_ROOT, "node_modules", "@sentropic"))) {
    if (name === target.name.split("/")[1]) continue;
    const from = path.join(REPO_ROOT, "node_modules", "@sentropic", name);
    if (!existsSync(path.join(modules, "@sentropic", name))) {
      symlinkSync(realpathSync(from), path.join(modules, "@sentropic", name));
    }
  }

  // The package under test, as an installed directory: package.json + dist.
  const manifest = JSON.parse(readFileSync(path.join(PACKAGE_DIR, "package.json"), "utf8"));
  const installed = path.join(modules, target.name);
  mkdirSync(installed, { recursive: true });
  cpSync(path.join(PACKAGE_DIR, "package.json"), path.join(installed, "package.json"));
  cpSync(DIST_DIR, path.join(installed, "dist"), { recursive: true });
  for (const file of ["README.md", "LICENSE", "LICENSE.THIRD-PARTY.md"]) {
    if (existsSync(path.join(PACKAGE_DIR, file))) cpSync(path.join(PACKAGE_DIR, file), path.join(installed, file));
  }

  // Its declared runtime closure, resolved exactly where its own install put it.
  for (const name of Object.keys(manifest.dependencies ?? {})) linkInto(modules, name, PACKAGE_DIR);

  writeFileSync(
    path.join(app, "index.html"),
    framework === "angular" ? HTML.replace("<main id=\"page\"", "<app-root></app-root>\\n    <main id=\"page\"") : HTML
  );
  writeFileSync(path.join(app, "main.js"), mainJs());

  writeFileSync(
    path.join(app, "vite.config.mjs"),
    [
      "const define = {",
      '  __VUE_OPTIONS_API__: "true",',
      '  __VUE_PROD_DEVTOOLS__: "false",',
      '  __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false"',
      "};",
      "",
      "export default {",
      "  define,",
      "  plugins: [process.env.ST_ANGULAR_LINKER ? (await import(\"./angular-linker.mjs\")).angularLinker() : null].filter(Boolean),",
      '  server: { fs: { strict: false }, watch: { usePolling: true } }',
      "};",
      ""
    ].join("\n")
  );
  writeFileSync(
    path.join(app, "angular-linker.mjs"),
    [
      'import { createRequire } from "node:module";',
      "const require = createRequire(import.meta.url);",
      'const babel = require("@babel/core");',
      'const { createEs2015LinkerPlugin } = require("@angular/compiler-cli/linker/babel");',
      "",
      "const logger = { level: 0, debug() {}, info() {}, warn() {}, error() {} };",
      "const fileSystem = { exists: () => false, readFile: () => null, resolve: (file) => file };",
      "",
      "export function angularLinker() {",
      "  return {",
      '    name: "angular-linker",',
      "    enforce: \"pre\",",
      "    transform(code, id) {",
      '      if (!/design-system-angular[\\\\/].*\\.js(\\?|$)/.test(id)) return null;',
      '      if (id.includes("type=style")) return null;',
      "      const plugin = createEs2015LinkerPlugin({ fileSystem, logger, sourceMapping: false, unknownDeclarationVersionHandling: \"error\" });",
      "      const out = babel.transformSync(code, { filename: id, babelrc: false, configFile: false, sourceMaps: false, plugins: [plugin] });",
      "      return out ? { code: out.code, map: null } : null;",
      "    }",
      "  };",
      "}",
      ""
    ].join("\n")
  );
  return { app, modules };
}

/* ------------------------------------------------------------- servers */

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

function staticServer(root) {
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
    if (url.pathname === "/" || url.pathname === "") file = path.join(root, "esbuild.html");
    if (!existsSync(file) || !file.startsWith(root)) {
      response.writeHead(404).end("not found");
      return;
    }
    response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port })));
}

async function buildWithEsbuild(app) {
  const esbuild = requireWorkspace("esbuild");
  const plugins = [];
  if (framework === "angular") {
    const babel = requireWorkspace("@babel/core");
    const { createEs2015LinkerPlugin } = requireWorkspace("@angular/compiler-cli/linker/babel");
    plugins.push({
      name: "angular-linker",
      setup(build) {
        build.onLoad({ filter: /design-system-angular[\\/]dist[\\/].*\.js$/ }, (args) => {
          const plugin = createEs2015LinkerPlugin({
            fileSystem: { exists: () => false, readFile: () => null, resolve: (file) => file },
            logger: { level: 0, debug() {}, info() {}, warn() {}, error() {} },
            sourceMapping: false,
            unknownDeclarationVersionHandling: "error"
          });
          const out = babel.transformSync(readFileSync(args.path, "utf8"), {
            filename: args.path,
            babelrc: false,
            configFile: false,
            sourceMaps: false,
            plugins: [plugin]
          });
          return { contents: out.code, loader: "js", resolveDir: path.dirname(args.path) };
        });
      }
    });
  }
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
    define: {
      __VUE_OPTIONS_API__: "true",
      __VUE_PROD_DEVTOOLS__: "false",
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false"
    },
    plugins,
    loader: { ".svg": "dataurl" }
  });
  if (result.errors.length > 0) {
    throw new Error(`esbuild failed:\n${result.errors.map((error) => `${error.location?.file}: ${error.text}`).join("\n")}`);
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
    inputs: Object.keys(result.metafile.inputs).map((input) => input.replaceAll("\\\\", "/")),
    jsBytes: result.outputFiles.find((file) => file.path.endsWith(".js"))?.contents.length ?? 0,
    cssBytes: result.outputFiles.find((file) => file.path.endsWith(".css"))?.contents.length ?? 0,
    warnings: result.warnings.map((warning) => warning.text)
  };
}

/* ------------------------------------------------------------- browser */

const PINS = () => {
  const text = (selector) => document.querySelector(selector)?.textContent?.trim() ?? null;
  const icon = document.querySelector("#icon svg");
  const buttonIcon = document.querySelector("#toolbar button svg");
  const explicit = document.querySelector("#icon-explicit svg");
  const chevrons = [...document.querySelectorAll("#accordion .st-accordion__icon svg, #accordion st-icon svg, #accordion .st-accordion__trigger svg")];
  const rows = document.querySelectorAll("#table tbody tr");
  const styleTags = [...document.querySelectorAll("style[data-vite-dev-id]")].map((style) => style.getAttribute("data-vite-dev-id"));
  // Where the icon token rule actually lives: a Vite-served CSS module arrives
  // as a `<style data-vite-dev-id>` element, an esbuild production bundle as a
  // `<link rel=stylesheet>`; both have to answer, in both modes.
  const hasIconTokenRule = (text) => (text ?? "").includes("--st-component-icon-strokeWidth");
  const iconRuleSheets = [...document.querySelectorAll("style[data-vite-dev-id]")]
    .filter((style) => hasIconTokenRule(style.textContent))
    .map((style) => style.getAttribute("data-vite-dev-id"));
  for (const sheet of document.styleSheets) {
    let rules = "";
    try {
      rules = [...sheet.cssRules].map((rule) => rule.cssText).join("\n");
    } catch {
      rules = "";
    }
    if (hasIconTokenRule(rules)) iconRuleSheets.push(sheet.href ?? "(inline stylesheet)");
  }
  const sheets = [...document.styleSheets].map((sheet) => sheet.href ?? "(inline)");
  return {
    bodyText: document.body.textContent.replace(/\\s+/g, " ").trim().slice(0, 200),
    accordionItems: document.querySelectorAll("#accordion .st-accordion__item, #accordion st-accordion .item").length,
    accordionTriggers: document.querySelectorAll("#accordion .st-accordion__trigger").length,
    accordionOpenPanel: text("#accordion .st-accordion__panel"),
    chevronCount: chevrons.length,
    chevronClass: chevrons[0]?.getAttribute("class") ?? null,
    chevronPath: chevrons[0]?.querySelector("path")?.getAttribute("d") ?? null,
    chevronBox: chevrons[0]?.getAttribute("width") ?? null,
    chevronStroke: chevrons[0] ? getComputedStyle(chevrons[0]).strokeWidth : null,
    // The marker Icon writes when it was handed an explicit strokeWidth: the
    // one attribute that takes the chevron out of the stroke token's reach.
    chevronMarker: chevrons[0]?.getAttribute("data-st-icon-stroke") ?? null,
    buttonCount: document.querySelectorAll("#toolbar button").length,
    buttonText: text("#toolbar button"),
    buttonIcon: Boolean(buttonIcon),
    buttonIconClass: buttonIcon?.getAttribute("class") ?? null,
    iconLabel: icon?.getAttribute("aria-label") ?? null,
    iconRole: icon?.getAttribute("role") ?? null,
    iconClass: icon?.getAttribute("class") ?? null,
    defaultStroke: icon ? getComputedStyle(icon).strokeWidth : null,
    explicitStroke: explicit ? getComputedStyle(explicit).strokeWidth : null,
    tableRows: rows.length,
    tableText: text("#table table"),
    tableBorderRows: [...rows].map((row) => getComputedStyle(row).borderBottomWidth),
    styleTags,
    iconRuleSheets,
    sheets,
    fetched: performance.getEntriesByType("resource").map((entry) => entry.name)
  };
};

async function drive(url, page) {
  const problems = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("requestfailed", (request) => problems.push(`requestfailed: ${request.url()} ${request.failure()?.errorText ?? ""}`));
  page.on("response", (response) => {
    if (response.status() >= 400 && !response.url().endsWith("/favicon.ico")) {
      problems.push(`HTTP ${response.status()} ${response.url()}`);
    }
  });
  await page.goto(url, { waitUntil: "networkidle2", timeout: 45_000 });
  try {
    await page.waitForFunction(
      () =>
        document.querySelectorAll("#accordion .st-accordion__trigger").length > 0 &&
        document.querySelectorAll("#table tbody tr").length > 0,
      { timeout: 20_000 }
    );
  } catch (error) {
    problems.push("mount-timeout: the witness app never rendered its Accordion/DataTable");
    process.stderr.write(`mount timeout; console so far:\n${problems.join("\n")}\n`);
  }
  const pins = await page.evaluate(PINS);
  // The stroke token, applied to both the bare Icon and the Accordion's
  // chevron in the same pass: the chevron is the half jsdom and a static CSS
  // read cannot vouch for, and the half the five ports diverged on.
  const themed = await page.evaluate(() => {
    const icon = document.querySelector("#icon svg");
    const chevron = document.querySelector(
      "#accordion .st-accordion__icon svg, #accordion st-icon svg, #accordion .st-accordion__trigger svg"
    );
    document.documentElement.style.setProperty("--st-component-icon-strokeWidth", "3px");
    const themedStroke = icon ? getComputedStyle(icon).strokeWidth : null;
    const chevronTokenStroke = chevron ? getComputedStyle(chevron).strokeWidth : null;
    document.documentElement.style.removeProperty("--st-component-icon-strokeWidth");
    return { themedStroke, chevronTokenStroke };
  });
  const pinned = { ...pins, ...themed };

  // The half jsdom cannot answer: that the shipped stylesheet's token rules
  // actually reach the SVG in a browser and compute to the DS defaults. The
  // chevron's own path and stroke are pinned here too: Accordion renders its
  // glyph through the framework's icon component in all four ports, so these
  // two numbers are the cross-port comparison — a port that hand-writes the
  // `<svg>` (Angular did: `M6 9l6 6 6-6`, 1px, no `st-icon` class) fails here
  // instead of passing unrecorded.
  const expected = {
    accordionTriggers: 3,
    chevronCount: 3,
    buttonCount: 1,
    buttonIcon: true,
    buttonText: "Settings",
    iconLabel: "Settings icon",
    iconRole: "img",
    defaultStroke: "2.25px",
    explicitStroke: "1.5px",
    themedStroke: THEME_STROKE,
    tableRows: 2
  };
  for (const [name, value] of Object.entries(expected)) {
    if (JSON.stringify(pinned[name]) !== JSON.stringify(value)) {
      problems.push(`pin ${name}: expected ${JSON.stringify(value)}, got ${JSON.stringify(pinned[name])}`);
    }
  }
  // The chevron is compared against the same numbers in all five ports
  // (`chevron-parity.mjs`), not against a literal copied into this file.
  problems.push(
    ...chevronProblems(framework, {
      box: pinned.chevronBox,
      path: pinned.chevronPath,
      stroke: pinned.chevronStroke,
      tokenStroke: pinned.chevronTokenStroke,
      class: pinned.chevronClass,
      marker: pinned.chevronMarker
    })
  );
  if (!/st-icon/.test(pinned.iconClass ?? "")) problems.push(`pin iconClass: no st-icon class in ${JSON.stringify(pinned.iconClass)}`);
  if (!/plume/.test(pinned.tableText ?? "")) problems.push("pin tableText: the first row did not render");
  if ((pinned.iconRuleSheets ?? []).length === 0) problems.push("pin iconRuleSheets: no stylesheet carries --st-component-icon-strokeWidth");
  return { pins: pinned, problems };
}

/* ---------------------------------------------------------------- main */

async function main() {
  // OS temp dir: a fresh CI checkout has no `tmp/`, and this witness has to
  // run there too.
  const work = mkdtempSync(path.join(tmpdir(), "st-consumer-witness-dev-"));
  const puppeteer = (await import(path.join(REPO_ROOT, "node_modules", "puppeteer-core", "lib", "puppeteer", "puppeteer-core.js"))).default;
  let server;
  let browser;
  const report = { framework, mode, cdp };
  let opened;
  try {
    const { app } = stage(work);
    let url;
    if (mode === "esbuild") {
      report.bundle = await buildWithEsbuild(app);
      const started = await staticServer(app);
      server = started.server;
      url = `http://127.0.0.1:${started.port}/`;
    } else {
      process.env.ST_ANGULAR_LINKER = framework === "angular" ? "1" : "";
      const vite = await import(path.join(REPO_ROOT, "node_modules", "vite", "dist", "node", "index.js"));
      const logger = {
        info: (message) => process.stdout.write(`${message}\n`),
        infoOnce: (message) => process.stdout.write(`${message}\n`),
        warn: (message) => process.stdout.write(`warn: ${message}\n`),
        warnOnce: (message) => process.stdout.write(`warn: ${message}\n`),
        error: (message) => {
          report.viteError = String(message);
          console.error(message);
        },
        clearScreen: () => {},
        hasErrorLogged: () => false,
        hasWarned: false
      };
      const port = await freePort();
      const viteServer = await vite.createServer({
        root: app,
        configFile: path.join(app, "vite.config.mjs"),
        customLogger: logger,
        logLevel: "warn",
        server: { port, strictPort: true, host: "127.0.0.1" }
      });
      await viteServer.listen();
      report.viteVersion = vite.version;
      const close = viteServer.close.bind(viteServer);
      server = { close, port };
      url = `http://127.0.0.1:${port}/`;
    }
    report.url = url;

    // Attached when ST_CDP_ENDPOINT names a running Chromium, launched from
    // CHROME_BIN otherwise: a CI runner has the binary, not a live endpoint.
    opened = await openBrowser(puppeteer, { endpoint: process.env.ST_CDP_ENDPOINT });
    browser = opened.browser;
    report.browser = { attached: opened.attached, executablePath: opened.executablePath, version: opened.version };
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    const driven = await drive(url, page);
    report.pins = driven.pins;
    report.problems = driven.problems;
    // The same row the summary prints, so `parity.mjs` can read the table
    // out of the reports instead of scraping stdout.
    report.chevron = chevronRow(framework, {
      box: driven.pins.chevronBox,
      path: driven.pins.chevronPath,
      stroke: driven.pins.chevronStroke,
      tokenStroke: driven.pins.chevronTokenStroke
    });
    if (shot) {
      mkdirSync(path.dirname(shot), { recursive: true });
      await page.screenshot({ path: shot, fullPage: true });
      report.shot = shot;
    }
    await page.close();
  } finally {
    if (opened) await opened.close();
    if (server) await server.close();
    rmSync(work, { recursive: true, force: true });
  }
  if (jsonOut) {
    mkdirSync(path.dirname(jsonOut), { recursive: true });
    writeFileSync(jsonOut, JSON.stringify(report, null, 2));
  }
  const pins = report.pins ?? {};
  const summary = {
    framework,
    mode,
    accordionTriggers: pins.accordionTriggers,
    chevronCount: pins.chevronCount,
    chevron: chevronRow(framework, {
      box: pins.chevronBox,
      path: pins.chevronPath,
      stroke: pins.chevronStroke,
      tokenStroke: pins.chevronTokenStroke
    }),
    buttonIcon: pins.buttonIcon,
    defaultStroke: pins.defaultStroke,
    explicitStroke: pins.explicitStroke,
    themedStroke: pins.themedStroke,
    tableRows: pins.tableRows,
    iconRuleSheets: pins.iconRuleSheets,
    problems: report.problems,
    viteError: report.viteError ?? null,
    bundle: report.bundle ? { jsBytes: report.bundle.jsBytes, cssBytes: report.bundle.cssBytes, warnings: report.bundle.warnings } : null
  };
  console.log(JSON.stringify(summary, null, 2));
  const failed = (report.problems ?? []).length > 0 || report.viteError || !pins.accordionTriggers || !pins.tableRows;
  process.exitCode = failed ? 1 : 0;
}

await main();
