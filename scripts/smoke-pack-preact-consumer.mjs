// Strict consumer check of the packed @sentropic/design-system-preact tarball.
//
// Copied into the throwaway project by scripts/smoke-pack.mjs (a job for the
// smoke script, not a root-level install command), then run with that project
// as cwd. Unlike the deep-verification install - which passes
// --legacy-peer-deps - this project installs the Preact tarball, its declared
// peers and its local closure tarballs (themes, tokens) with strict peer
// resolution.
//
// It used to install the tarball ALONE and let npm resolve the themes pin from
// the registry. That was only ever a valid test while the pin named a PUBLISHED
// version - the package declared 0.16.1 while the workspace carried 0.22.0 -
// and it died with ETARGET as soon as the pin tracked the workspace (0.23.0,
// not released yet). The pin is now proved by the shape of the installed tree
// rather than by a registry round-trip: the installed themes must be the exact
// version the package declares, and there must be exactly ONE copy of it. A pin
// that drifted away from the workspace candidate drags a second, nested copy in
// beside the local one, which the assertion below reports by name.
//
// It checks four things:
//   1. the declared closure resolved at its pinned version, one copy each;
//   2. the `./styles.css` subpath export resolves to a real file that carries
//      the layout rules of the two screens;
//   3. the installed entry point imports and exposes the public components;
//   4. consumer.tsx type-checks against the packed declarations, with every
//      resolved file inside this project (no worktree leak).
import assert from "node:assert/strict";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const packageName = "@sentropic/design-system-preact";
const root = realpathSync(resolve(".")) + sep;

function readJson(...segments) {
  return JSON.parse(readFileSync(join(...segments), "utf8"));
}

// 1. The declared closure, at its pinned versions, one copy each.
const installed = readJson("node_modules", packageName, "package.json");
assert.equal(installed.peerDependenciesMeta?.["@sentropic/graph"]?.optional, true);
assert.equal(installed.peerDependencies?.["@sentropic/graph"], ">=0.5.0");
assert.equal(existsSync("node_modules/@sentropic/graph"), false, "main consumer pulled in Studio's peer");
const themesPin = installed.dependencies?.["@sentropic/design-system-themes"];
assert.equal(typeof themesPin, "string", `${packageName} declares no themes dependency`);
const themes = readJson("node_modules", "@sentropic", "design-system-themes", "package.json");
assert.equal(
  themes.version,
  themesPin,
  `installed themes ${themes.version} is not the declared ${themesPin}`,
);
assert.equal(
  existsSync(join("node_modules", packageName, "node_modules", "@sentropic", "design-system-themes")),
  false,
  "a nested themes copy was installed: the closure must resolve to one version",
);
for (const [name, spec] of Object.entries(installed.dependencies ?? {})) {
  const manifest = readJson("node_modules", ...name.split("/"), "package.json");
  if (/^\d/.test(spec)) {
    assert.equal(manifest.version, spec, `installed ${name} ${manifest.version} is not the declared ${spec}`);
  } else {
    console.log(`note: ${name} ${spec} resolved to ${manifest.version}`);
  }
}
for (const name of ["preact", "@preact/signals"]) {
  assert.ok(
    existsSync(join("node_modules", ...name.split("/"), "package.json")),
    `peer ${name} was not installed alongside the tarball`,
  );
}
console.log(
  `OK ${packageName}@${installed.version}: strict install, local closure at the declared pin ` +
    `(themes ${themes.version}, peers preact + @preact/signals, no graph)`,
);

// 2. The stylesheet subpath is part of the published contract.
const cssUrl = import.meta.resolve(`${packageName}/styles.css`);
const cssPath = fileURLToPath(cssUrl);
assert.ok(cssPath.startsWith(root), `stylesheet resolved outside the project: ${cssPath}`);
const css = readFileSync(cssPath, "utf8");
for (const selector of [".st-hero {", ".st-lrp__body", ".st-lrp__aside", ".st-op__kpi-row", ".st-sidenav", ".st-breadcrumb"]) {
  assert.ok(css.includes(selector), `dist/styles.css is missing ${selector}`);
}
console.log(`OK ${packageName}/styles.css: ${css.length} bytes, screens and their components styled`);

// 3. The installed entry point imports and exposes the public components.
const module = await import(packageName);
for (const name of ["Hero", "ListReportPage", "ObjectPage", "ThemeProvider", "SideNav", "Breadcrumb", "Button", "Badge", "Search", "DataTable"]) {
  assert.equal(typeof module[name], "function", `${packageName} does not export ${name} as a component`);
}
for (const name of ["Hero", "ListReportPage", "ObjectPage"]) {
  assert.equal(module[name].displayName, name, `${name} carries no displayName`);
}
console.log(`OK ${packageName}: ${Object.keys(module).length} named exports imported, screens included`);

// 4. Consumer types, from the packed declarations only.
const consumerRoot = realpathSync(resolve(".")) + sep;
const program = ts.createProgram(["consumer.tsx"], {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  jsxImportSource: "preact",
  strict: true,
  skipLibCheck: false,
  noEmit: true,
  types: [],
});
for (const file of program.getSourceFiles()) {
  const real = realpathSync(file.fileName);
  assert.ok(real.startsWith(consumerRoot), `Consumer escaped its installed dependencies: ${real}`);
}
const diagnostics = ts.getPreEmitDiagnostics(program);
if (diagnostics.length > 0) {
  process.stderr.write(
    ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCanonicalFileName: (file) => file,
      getCurrentDirectory: () => dirname(fileURLToPath(import.meta.url)),
      getNewLine: () => "\n",
    }),
  );
  process.exit(1);
}
console.log("OK consumer.tsx: screens, ThemeProvider and the stylesheet import type-check against the packed declarations");
