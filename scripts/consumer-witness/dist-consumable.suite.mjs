/**
 * The dist-consumability suite, shared by the React, Vue, Angular and Preact
 * packages. Each package has a thin `tests/packaging/dist-consumable.test.mjs`
 * that calls it with its own directory and its own icon policy, so the
 * reasoning lives once and the per-package fact (which icon source it ships)
 * stays where a reviewer of that package looks for it.
 *
 * What it pins, in the order a consumer meets it:
 *
 * 1. **the tarball** — `npm pack` output parsed file by file: no `.ts`,
 *    `.tsx` or `.vue` source (a `.d.ts` is a declaration, not a source), and
 *    every shipped `.js` accepted by esbuild's `js` loader. This is the
 *    `0.73.0` Svelte defect (`function alignClass(align?: …)` reaching a
 *    consumer's Rollup) applied to the compiled ports;
 * 2. **the stylesheet** — `dist/styles.css` exists, is exported as
 *    `./styles.css`, is listed in `sideEffects` so a bundler keeps it, and
 *    carries the `@layer st-icon` token rules keyed on the default stroke.
 *    `Icon`'s styling must come from a real file a dev server can read, not
 *    from a virtual style module (the Svelte package's T2b failure);
 * 3. **the icon source** — the package either ships no icon dependency at all
 *    (Vue and Angular inline the glyph paths) or one whose shipped JavaScript
 *    parses without a TypeScript toolchain (`@lucide/svelte` shipped none);
 * 4. **a real bundle and a real mount** — esbuild, no plugins beyond what the
 *    framework itself needs, bundles an entry that mounts `Accordion` (with
 *    its chevrons), a `Button` carrying an `Icon` and a `DataTable`; no input
 *    file in the graph is TypeScript or an SFC; the CSS output keeps the icon
 *    rule; and the bundle is then **executed** against a DOM so the mount is
 *    observed, not inferred.
 *
 * Angular carries one more test: its `dist/` ships *partial* compilation
 * (`ɵɵngDeclareComponent`), which only becomes runnable when the consumer's
 * build runs Angular's linker. That link step is executed here, so a dist that
 * stopped being linkable fails in this package instead of in a consumer's
 * `ng build`.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  FRAMEWORKS,
  bundle,
  iconDependencyShape,
  iconStylesheetFacts,
  javascriptParseOffenders,
  listFiles,
  mountInJsdom,
  packTarball,
  stageConsumer,
  temporaryWorkdir,
  typescriptSourceOffenders,
  witnessPins,
  workspaceRequire
} from "./harness.mjs";

/** Every module specifier a shipped `.js` file names (static and dynamic). */
function moduleSpecifiers(text) {
  const found = [];
  for (const match of text.matchAll(/(?:^|\n)\s*(?:export[^;]*?from|import[^;]*?from|import)\s*["']([^"']+)["']/g)) found.push(match[1]);
  for (const match of text.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) found.push(match[1]);
  return found;
}

/** Bare specifiers, package-level (`@scope/name`), out of a specifier list. */
function externalSpecifiers(specifiers) {
  const found = new Set();
  for (const specifier of specifiers) {
    if (specifier.startsWith(".") || specifier.startsWith("/") || specifier.startsWith("node:")) continue;
    found.add(specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0]);
  }
  return [...found].sort();
}

/**
 * The module closure a consumer can actually load: the `exports` map targets,
 * followed through relative imports. A dist directory can also hold files no
 * entry reaches — a stale build artefact from a cached `dist/`, a component
 * removed since — and those are not runtime dependencies of anything; they are
 * reported, not failed on.
 */
function reachableModules({ distDir, manifest }) {
  const entries = ["dist/index.js"];
  const visit = (value) => {
    if (typeof value === "string") {
      if (value.endsWith(".js")) entries.push(value.replace(/^\.\//, ""));
      return;
    }
    if (value && typeof value === "object") Object.values(value).forEach(visit);
  };
  visit(manifest.exports ?? {});

  const seen = new Set();
  const queue = entries.map((entry) => entry.replace(/^dist\//, ""));
  while (queue.length > 0) {
    const relative = queue.pop();
    if (seen.has(relative)) continue;
    const absolute = path.join(distDir, relative);
    if (!existsSync(absolute)) continue;
    seen.add(relative);
    for (const specifier of moduleSpecifiers(readFileSync(absolute, "utf8"))) {
      if (!specifier.startsWith(".")) continue;
      queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(relative), specifier)));
    }
  }
  return { reachable: [...seen].sort(), entries };
}

export function distConsumableSuite({ framework, packageDir, repoRoot, iconDependencies = [], forbiddenIconDependencies = [] }) {
  const { name } = FRAMEWORKS[framework];
  const distDir = path.join(packageDir, "dist");
  const manifest = JSON.parse(readFileSync(path.join(packageDir, "package.json"), "utf8"));

  test("the published tarball carries no TypeScript source and every .js parses", async () => {
    assert.ok(existsSync(path.join(distDir, "index.js")), "dist/index.js is missing — run `npm run build` first");
    const packed = packTarball({ packageDir });
    try {
      const files = listFiles(packed.root);
      assert.ok(files.includes("dist/index.js"), "the tarball does not ship dist/index.js");
      assert.ok(files.includes("package.json"), "the tarball has no package.json");

      // 1. no source a consumer's bundler would have to preprocess.
      assert.deepEqual(
        typescriptSourceOffenders(files),
        [],
        "the tarball ships TypeScript or SFC sources a consumer bundler cannot read"
      );

      // 2. every .js accepted by a plain JavaScript parser.
      const javascript = files.filter((file) => file.endsWith(".js"));
      assert.ok(javascript.length > 50, `only ${javascript.length} .js files shipped — is this the real dist?`);
      assert.deepEqual(await javascriptParseOffenders({ repoRoot, root: packed.root, files: javascript }), []);

      // 3. the declarations travel with the code, which is what a consumer's
      //    `tsc` resolves through `exports.types`.
      assert.ok(files.includes("dist/index.d.ts"), "the tarball ships no dist/index.d.ts");
    } finally {
      packed.cleanup();
    }
  });

  test("Icon's token rules ship in a real stylesheet a dev server can read", () => {
    const cssPath = path.join(packageDir, "dist/styles.css");
    assert.ok(existsSync(cssPath), "dist/styles.css is missing — run `npm run build` first");
    const facts = iconStylesheetFacts(readFileSync(cssPath, "utf8"));
    assert.ok(facts.hasTokenRule, "dist/styles.css carries no --st-component-icon-strokeWidth rule");
    assert.ok(facts.hasIconLayer, "dist/styles.css no longer declares the `st-icon` cascade layer");
    assert.ok(facts.hasDefaultStrokeSelector, "the icon rule no longer keys on the DS default stroke-width 2.25");

    // A consumer imports it by subpath; the map has to answer, and the bundler
    // has to keep the file (sideEffects), or the rules are tree-shaken away.
    assert.equal(manifest.exports["./styles.css"], "./dist/styles.css");
    // `sideEffects` has to protect the stylesheet, either by naming it or by a
    // pattern that covers it; an absent list would let a bundler drop the file.
    const sideEffects = Array.isArray(manifest.sideEffects) ? manifest.sideEffects : [];
    assert.ok(
      sideEffects.some((entry) => /(^|\/)\*?\*?\/?\*\.css$/.test(entry) || entry.includes("styles.css")),
      `sideEffects ${JSON.stringify(sideEffects)} does not cover dist/styles.css, so bundlers may drop it`
    );
  });

  test("the runtime icon source is plain JavaScript a consumer can bundle", async (t) => {
    // The `@lucide/svelte` 0.562.0 defect: 1667 `<script lang="ts">` files and
    // no JavaScript entry, so a consumer without `vitePreprocess()` met
    // TypeScript in the browser. Every icon source this package *reaches at
    // runtime* must answer with JavaScript.
    const { reachable, entries } = reachableModules({ distDir, manifest });
    assert.ok(reachable.includes("index.js"), `the entry closure is empty: ${entries.join(", ")}`);

    const named = new Set();
    for (const file of reachable) {
      for (const specifier of externalSpecifiers(moduleSpecifiers(readFileSync(path.join(distDir, file), "utf8")))) named.add(specifier);
    }

    // Files no export reaches are not a runtime dependency, but they are how a
    // cached `dist/` leaks a dependency the package no longer has (measured on
    // CI, where a restored `components-vue/dist` still named `lucide-vue-next`
    // in files the rebuild no longer emits). Reported, so it stays visible.
    const reachableSet = new Set(reachable);
    const orphans = [];
    for (const file of listFiles(distDir).filter((candidate) => candidate.endsWith(".js"))) {
      const relative = file.replaceAll(path.sep, "/");
      if (reachableSet.has(relative)) continue;
      for (const specifier of externalSpecifiers(moduleSpecifiers(readFileSync(path.join(distDir, file), "utf8")))) {
        if (forbiddenIconDependencies.some((forbidden) => specifier === forbidden || specifier.startsWith(`${forbidden}/`))) {
          orphans.push(`${relative} -> ${specifier}`);
        }
      }
    }
    if (orphans.length > 0) t.diagnostic(`unreachable dist files name a removed icon package (stale build artefact):\n  ${orphans.join("\n  ")}`);

    for (const forbidden of forbiddenIconDependencies) {
      assert.deepEqual(
        [...named].filter((specifier) => specifier === forbidden || specifier.startsWith(`${forbidden}/`)),
        [],
        `the exported entry graph still names ${forbidden} at runtime`
      );
      assert.equal(manifest.dependencies?.[forbidden], undefined, `${forbidden} is a runtime dependency again`);
    }

    for (const dependency of iconDependencies) {
      assert.ok(named.has(dependency), `the dist no longer imports ${dependency}; update this package's icon policy`);
      assert.ok(manifest.dependencies?.[dependency], `${dependency} must be declared as a runtime dependency`);
      const shape = await iconDependencyShape({ repoRoot, name: dependency });
      assert.ok(shape.installed, `${dependency} is not installed in this workspace`);
      assert.equal(shape.tsSourceFiles, 0, `${dependency}@${shape.version} ships ${shape.tsSourceFiles} TypeScript sources`);
      assert.equal(shape.svelteSourceFiles, 0, `${dependency}@${shape.version} ships ${shape.svelteSourceFiles} .svelte sources`);
      assert.equal(shape.entryParses, true, `${dependency}@${shape.version} entry ${shape.entry} does not parse as JavaScript`);
    }
  });

  test("a plain bundler bundles the consumer witness and it mounts", async () => {
    const work = temporaryWorkdir();
    try {
      const { app } = stageConsumer({ repoRoot, packageDir, framework, workDir: work });
      const result = await bundle({ repoRoot, app, framework });

      assert.deepEqual(result.errors, [], `esbuild refused the witness entry:\n${result.errors.join("\n")}`);

      const inputs = result.inputs;
      const installedAt = `/node_modules/${name}/`;
      const own = inputs.filter((input) => input.includes(installedAt));
      assert.ok(
        own.some((input) => input.endsWith("/dist/index.js")),
        `esbuild did not read the barrel:\n${inputs.join("\n")}`
      );
      for (const component of ["Accordion", "Button", "Icon"]) {
        assert.ok(
          own.some((input) => new RegExp(`/dist/${component}(\\.vue)?\\.js$`).test(input)),
          `esbuild did not read ${component} from the shipped dist`
        );
      }
      assert.ok(own.some((input) => input.endsWith("/dist/styles.css")), "esbuild did not read dist/styles.css");

      // The defect class in one assertion: nothing TypeScript, no SFC, no
      // `.svelte` file — from the package under test *or* any dependency.
      const unreadable = inputs.filter((input) => /\.(ts|tsx|mts|cts|vue|svelte)$/.test(input) && !input.endsWith(".d.ts"));
      assert.deepEqual(unreadable, [], "the consumer bundle reached source files a plain bundler cannot read");

      assert.ok(result.css, "the bundle emitted no CSS output");
      assert.ok(iconStylesheetFacts(result.css).hasTokenRule, "the bundled CSS lost the icon token rule");

      const document = await mountInJsdom({ repoRoot, code: result.js });
      const pins = witnessPins(document);
      assert.equal(pins.accordionTriggers, 3, "the Accordion rendered no row per item");
      assert.equal(pins.accordionOpenItems, 1, "the Accordion did not open exactly the requested item");
      assert.equal(pins.accordionPanel, "First panel body.");
      assert.equal(pins.chevrons, 3, "the Accordion rendered no chevron per item");
      assert.equal(pins.chevronWidth, "18", "the chevron lost its 18px box");
      assert.equal(pins.buttons, 1, "the Button did not render");
      assert.equal(pins.buttonIcons, 1, "the Button rendered no Icon");
      assert.equal(pins.buttonLabel, "Settings");
      assert.equal(pins.bareIconStroke, "2.25", "the Icon lost the DS default stroke");
      assert.match(pins.bareIconClass ?? "", /st-icon/, "the Icon lost the class the token rule keys on");
      assert.equal(pins.bareIconRole, "img");
      assert.equal(pins.bareIconLabel, "Settings icon");
      assert.equal(pins.explicitStroke, "1.5", "an explicit strokeWidth did not survive");
      assert.equal(pins.explicitMarker, "prop", "an explicit strokeWidth is not marked for the token rule");
      assert.equal(pins.tableRows, 2, "the DataTable rendered no row per record");
      assert.equal(pins.tableCells, 4, "the DataTable rendered no cell per column");
      assert.match(pins.firstRow ?? "", /plume/);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  if (framework !== "angular") return;

  test("the shipped partial declarations link in a consumer's Angular build", () => {
    const babel = workspaceRequire(repoRoot)("@babel/core");
    const { createEs2015LinkerPlugin } = workspaceRequire(repoRoot)("@angular/compiler-cli/linker/babel");
    const logger = { level: 0, debug() {}, info() {}, warn() {}, error() {} };
    const fileSystem = { exists: () => false, readFile: () => null, resolve: (file) => file };

    const files = listFiles(distDir).filter((file) => file.endsWith(".js"));
    const partial = files.filter((file) => readFileSync(path.join(distDir, file), "utf8").includes("ɵɵngDeclare"));
    assert.ok(partial.length > 10, `only ${partial.length} dist files carry partial declarations — is this the AOT output?`);

    for (const file of partial) {
      const plugin = createEs2015LinkerPlugin({ fileSystem, logger, sourceMapping: false, unknownDeclarationVersionHandling: "error" });
      // Throws if the shipped declaration cannot be linked by the installed
      // Angular, which is exactly what a consumer's `ng build` would meet.
      const output = babel.transformSync(readFileSync(path.join(distDir, file), "utf8"), {
        filename: path.join(distDir, file),
        babelrc: false,
        configFile: false,
        sourceMaps: false,
        plugins: [plugin]
      });
      const code = output?.code ?? "";
      assert.ok(code.includes("ɵɵdefineComponent"), `the linker produced no component definition for dist/${file}`);
      assert.ok(!code.includes("ɵɵngDeclare"), `dist/${file} still carries a partial declaration after linking`);
    }
  });
}
