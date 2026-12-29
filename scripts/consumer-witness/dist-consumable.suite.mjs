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
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

const JS_FILE_RE = /\.(?:js|mjs|cjs)$/;

/**
 * Every module specifier a shipped `.js`, `.mjs`, or `.cjs` file names: static
 * imports, re-exports, dynamic `import()` and CommonJS `require()` — the bare
 * `require` a transpiler emits and the same loader reached through the module
 * object, `module.require("pkg")`.
 *
 * Parsed, not matched. The regex this replaced keyed on a line start and so
 * missed the second static import of a line (`import "a"; import "b";`) plus
 * every specifier whose statement did not begin at column 0 — exactly the
 * positions minified dist output puts them in. TypeScript's AST is the parser
 * this workspace already ships and declares (root devDependency, used by
 * `scripts/vue-sfc-build.mjs`); `es-module-lexer`, which would do the same job,
 * arrives only as a dev-only transitive of vitest, so a gate that depends on it
 * depends on another package's devDependency list.
 */
export function moduleSpecifiers(repoRoot, text) {
  const ts = workspaceRequire(repoRoot)("typescript");
  const source = ts.createSourceFile("module.js", text, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const found = [];
  const add = (specifier) => {
    if (typeof specifier === "string" && !found.includes(specifier)) found.push(specifier);
  };
  /**
   * Unwrap transparent expression wrappers on both callee and argument:
   * parentheses (`(require)("pkg")`, `import(("pkg"))`), comma/sequence
   * expressions (`(0, require)("pkg")`, `import((0, "pkg"))`), and TS/JSDoc
   * outer expression wrappers (`ts.isOuterExpression`).
   */
  const unwrap = (expression) => {
    let current = expression;
    while (current) {
      if (ts.isOuterExpression(current)) {
        current = current.expression;
      } else if (ts.isCommaExpression(current)) {
        current = current.right;
      } else if (ts.isCommaListExpression(current) && current.elements.length > 0) {
        current = current.elements[current.elements.length - 1];
      } else {
        break;
      }
    }
    return current;
  };
  /**
   * A CommonJS load by name: `require("pkg")`, and the same loader reached
   * through the module object — `module.require("pkg")` or its computed form.
   * Minifiers and module wrappers rewrite a bare `require` into
   * `module.require`, which names exactly the same dependency edge; testing
   * only for the identifier left both audits blind to the rewritten form.
   */
  const isRequireCallee = (callee) => {
    if (!callee) return false;
    if (ts.isIdentifier(callee)) return callee.text === "require";
    if (ts.isPropertyAccessExpression(callee)) {
      const object = unwrap(callee.expression);
      return ts.isIdentifier(object) && object.text === "module" && ts.isIdentifier(callee.name) && callee.name.text === "require";
    }
    if (ts.isElementAccessExpression(callee)) {
      const object = unwrap(callee.expression);
      const key = unwrap(callee.argumentExpression);
      return ts.isIdentifier(object) && object.text === "module" && Boolean(key) && ts.isStringLiteralLike(key) && key.text === "require";
    }
    return false;
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const specifier = node.moduleSpecifier ? unwrap(node.moduleSpecifier) : null;
      if (specifier && ts.isStringLiteralLike(specifier)) add(specifier.text);
    } else if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const callee = unwrap(node.expression);
      const argument = unwrap(node.arguments[0]);
      const dynamic = callee.kind === ts.SyntaxKind.ImportKeyword;
      if ((dynamic || isRequireCallee(callee)) && ts.isStringLiteralLike(argument)) add(argument.text);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const reference = unwrap(node.moduleReference.expression);
      if (reference && ts.isStringLiteralLike(reference)) add(reference.text);
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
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
function reachableModules({ repoRoot, distDir, manifest }) {
  const entries = ["dist/index.js"];
  const visit = (value) => {
    if (typeof value === "string") {
      if (JS_FILE_RE.test(value)) entries.push(value.replace(/^\.\//, ""));
      return;
    }
    if (value && typeof value === "object") Object.values(value).forEach(visit);
  };
  visit(manifest.exports ?? [manifest.main, manifest.module]);

  const seen = new Set();
  const queue = entries.map((entry) => entry.replace(/^dist\//, ""));
  while (queue.length > 0) {
    const relative = queue.pop();
    if (seen.has(relative)) continue;
    const absolute = path.join(distDir, relative);
    if (!existsSync(absolute)) continue;
    seen.add(relative);
    for (const specifier of moduleSpecifiers(repoRoot, readFileSync(absolute, "utf8"))) {
      if (!specifier.startsWith(".")) continue;
      queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(relative), specifier)));
    }
  }
  return { reachable: [...seen].sort(), entries };
}

/**
 * Audit a built `dist/` for external icon specifiers across both the reachable
 * export closure and any stale/orphan `.js` files left behind on disk.
 */
export function auditIconImports({ repoRoot, distDir, manifest, forbiddenIconDependencies = [] }) {
  const { reachable, entries } = reachableModules({ repoRoot, distDir, manifest });
  const named = new Set();
  for (const file of reachable) {
    for (const specifier of externalSpecifiers(moduleSpecifiers(repoRoot, readFileSync(path.join(distDir, file), "utf8")))) {
      named.add(specifier);
    }
  }
  const reachableSet = new Set(reachable);
  const orphans = [];
  for (const file of listFiles(distDir).filter((candidate) => JS_FILE_RE.test(candidate))) {
    const relative = file.replaceAll(path.sep, "/");
    if (reachableSet.has(relative)) continue;
    for (const specifier of externalSpecifiers(moduleSpecifiers(repoRoot, readFileSync(path.join(distDir, file), "utf8")))) {
      if (forbiddenIconDependencies.some((forbidden) => specifier === forbidden || specifier.startsWith(`${forbidden}/`))) {
        orphans.push(`${relative} -> ${specifier}`);
      }
    }
  }
  const forbiddenReachable = {};
  for (const forbidden of forbiddenIconDependencies) {
    forbiddenReachable[forbidden] = [...named].filter((specifier) => specifier === forbidden || specifier.startsWith(`${forbidden}/`));
  }
  return { reachable, entries, named, orphans, forbiddenReachable };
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

      // 2. every .js/.mjs/.cjs accepted by a plain JavaScript parser.
      const javascript = files.filter((file) => JS_FILE_RE.test(file));
      assert.ok(javascript.length > 50, `only ${javascript.length} .js/.mjs/.cjs files shipped — is this the real dist?`);
      assert.deepEqual(await javascriptParseOffenders({ repoRoot, root: packed.root, files: javascript }), []);

      // 3. the declarations travel with the code, which is what a consumer's
      //    `tsc` resolves through `exports.types`.
      assert.ok(files.includes("dist/index.d.ts"), "the tarball ships no dist/index.d.ts");
    } finally {
      packed.cleanup();
    }
  });

  test("the consumer is staged from the npm tarball, with only its declared dependencies", () => {
    // Two false-green paths the staging used to have, closed here:
    //
    // 1. it copied `dist/`, so a package with a broken `files` list — or a file
    //    npm filters out of the tarball — passed in the witness and broke on a
    //    consumer's `npm i`. The seed is a file npm never publishes
    //    (`.npmrc` is on npm's always-ignore list, measured); a directory copy
    //    carries it, the tarball does not;
    // 2. it linked the workspace's whole `node_modules`, so an import the
    //    package never declared still resolved. Only its declared closure is
    //    linked now, so a dev tool sitting in the workspace is not reachable
    //    from the consumer app.
    const work = temporaryWorkdir();
    const packed = packTarball({ packageDir });
    const seed = path.join(distDir, ".npmrc");
    writeFileSync(seed, "// seeded by the consumer witness: npm never packs this file\n");
    try {
      const shipped = listFiles(packed.root);
      const staged = stageConsumer({ repoRoot, packageDir, framework, workDir: work, packed });

      assert.deepEqual(
        listFiles(staged.installed),
        shipped,
        "the staged consumer is not what `npm pack` ships"
      );
      assert.equal(
        existsSync(path.join(staged.installed, "dist", ".npmrc")),
        false,
        "the staged consumer carries a file the tarball does not — it was copied from dist/, not installed"
      );

      // The other half of the isolation: every workspace sibling OUTSIDE the
      // declared closure must be absent, so a package that quietly imports one
      // it never declared fails here. `staged.declared` is the closure the
      // manifests describe; a sibling it does not name has no business being
      // resolvable from the consumer app.
      const declared = new Set(staged.declared ?? []);
      const siblings = readdirSync(path.join(repoRoot, "node_modules", "@sentropic"));
      const outside = siblings.filter((sibling) => !declared.has(`@sentropic/${sibling}`) && sibling !== name.split("/")[1]);
      assert.ok(outside.length > 0, "the workspace has no sibling package outside this closure — is the isolation check still meaningful?");
      for (const sibling of outside) {
        assert.equal(
          existsSync(path.join(staged.modules, "@sentropic", sibling)),
          false,
          `@sentropic/${sibling} is resolvable from the staged consumer although ${name} does not declare it`
        );
      }
      assert.deepEqual(staged.missing, [], "a declared dependency does not resolve in this workspace");
      assert.deepEqual(
        staged.mismatched,
        [],
        "a declared dependency resolves to a workspace version outside its declared range"
      );
      for (const undeclared of ["typescript", "vitest", "esbuild"]) {
        assert.equal(
          existsSync(path.join(staged.modules, undeclared)),
          false,
          `${undeclared} is resolvable from the staged consumer although ${name} declares neither it nor a dependency that does`
        );
      }
    } finally {
      rmSync(seed, { force: true });
      packed.cleanup();
      rmSync(work, { recursive: true, force: true });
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

  test("the runtime icon source is plain JavaScript a consumer can bundle", async () => {
    // The `@lucide/svelte` 0.562.0 defect: 1667 `<script lang="ts">` files and
    // no JavaScript entry, so a consumer without `vitePreprocess()` met
    // TypeScript in the browser. Every icon source this package *reaches at
    // runtime* must answer with JavaScript.
    const { reachable, entries, named, orphans, forbiddenReachable } = auditIconImports({
      repoRoot,
      distDir,
      manifest,
      forbiddenIconDependencies
    });
    assert.ok(reachable.includes("index.js"), `the entry closure is empty: ${entries.join(", ")}`);

    // Files no export reaches are not a runtime dependency — but a FORBIDDEN
    // one there is still a real defect, not a curiosity to report: it is how a
    // cached `dist/` ships a dependency the package no longer has (measured on
    // CI, where a restored `components-vue/dist` still named `lucide-vue-next`
    // in files the rebuild no longer emits), and a consumer who deep-imports
    // the subpath gets it. The ports clear those emits at build time
    // (`scripts/vue-sfc-build.mjs` derives ownership from the compiler's
    // outputs), so a survivor means either the cleanup or the rebuild is wrong.
    assert.deepEqual(
      orphans,
      [],
      "a dist file that no export reaches still names a removed icon package. It is a stale build " +
        "artefact (rebuild from a clean dist/, and check that the SFC cleanup still owns it):\n  " +
        orphans.join("\n  ")
    );

    for (const forbidden of forbiddenIconDependencies) {
      assert.deepEqual(
        forbiddenReachable[forbidden],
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
      const source = readFileSync(path.join(distDir, file), "utf8");
      const output = babel.transformSync(source, {
        filename: path.join(distDir, file),
        babelrc: false,
        configFile: false,
        sourceMaps: false,
        plugins: [plugin]
      });
      const code = output?.code ?? "";
      // The SVG attribute binding ships as a standalone directive. Check
      // every declared kind, including files with both kinds of declaration.
      const kinds = ["Component", "Directive"].filter(kind => source.includes("ɵɵngDeclare" + kind));
      assert.ok(kinds.length, `no component or directive declared in dist/${file}`);
      for (const kind of kinds) {
        assert.ok(code.includes("ɵɵdefine" + kind), `the linker produced no ${kind} definition for dist/${file}`);
      }
      assert.ok(!code.includes("ɵɵngDeclare"), `dist/${file} still carries a partial declaration after linking`);
    }
  });
}
