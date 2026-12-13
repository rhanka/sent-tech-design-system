// Strict, registry-resolved consumer check of the packed
// @sentropic/design-system-preact tarball.
//
// Copied into the throwaway project by scripts/smoke-pack.mjs (a job for the
// smoke script, not a root-level install command), then run with that project
// as cwd. Unlike the deep-verification install - which packs the local
// workspace closure and passes --legacy-peer-deps - this project installs the
// Preact tarball alone, plus its declared peers, and lets npm resolve the
// package's OWN `dependencies` from the registry. That is what proves the
// manifest: the installed `@sentropic/design-system-themes` must be the version
// the package declares (0.16.1), not the workspace tarball (0.22.0).
//
// It checks four things:
//   1. npm resolved the declared closure from the registry, one version each;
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

// 1. Registry resolution of the declared closure.
const installed = readJson("node_modules", packageName, "package.json");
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
  `OK ${packageName}@${installed.version}: strict install, registry-resolved closure ` +
    `(themes ${themes.version}, peers preact + @preact/signals)`,
);

// 2. The stylesheet subpath is part of the published contract.
const cssUrl = import.meta.resolve(`${packageName}/styles.css`);
const cssPath = fileURLToPath(cssUrl);
assert.ok(cssPath.startsWith(root), `stylesheet resolved outside the project: ${cssPath}`);
const css = readFileSync(cssPath, "utf8");
for (const selector of [".st-lrp__body", ".st-lrp__aside", ".st-op__kpi-row", ".st-sidenav", ".st-breadcrumb"]) {
  assert.ok(css.includes(selector), `dist/styles.css is missing ${selector}`);
}
console.log(`OK ${packageName}/styles.css: ${css.length} bytes, screens and their components styled`);

// 3. The installed entry point imports and exposes the public components.
const module = await import(packageName);
for (const name of ["ListReportPage", "ObjectPage", "ThemeProvider", "SideNav", "Breadcrumb", "Button", "Badge", "Search", "DataTable"]) {
  assert.equal(typeof module[name], "function", `${packageName} does not export ${name} as a component`);
}
for (const name of ["ListReportPage", "ObjectPage"]) {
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
