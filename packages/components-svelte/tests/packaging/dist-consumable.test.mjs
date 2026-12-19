/**
 * Published-dist consumability, the packaging defects reported against
 * `@sentropic/design-system-svelte@0.73.0`:
 *
 * 1. every `dist/*.svelte` must be plain JavaScript — no `lang="ts"`, no type
 *    annotations left to parse. Each file is compiled by the real
 *    `svelte/compiler` with no preprocessing at all, which is the layer an
 *    esbuild-based consumer hands the file to; the 0.73.0 tarball failed exactly
 *    there (`Expected ")" but found "?"`). A sibling `*.svelte.d.ts` must still
 *    exist for every component, so stripping the runtime types did not cost the
 *    declarations;
 * 2. per-component deep imports must resolve through the `exports` map:
 *    `@sentropic/design-system-svelte/Button.svelte` (Svelte tooling resolves the
 *    `svelte` condition, plain esbuild the `default` one), and every entry the
 *    map answered before still answers.
 *
 * Three consumer witnesses back point 2 up, because "it compiles here" is not
 * the same claim as "a consumer can use it":
 *
 * - a real esbuild bundle of an entry that deep-imports `Button.svelte` and the
 *   barrel. esbuild never asks for the `svelte` condition, so serving that
 *   entry is `default`-condition resolution, and the bundle only builds if the
 *   shipped template compiles without preprocessing;
 * - the same deep import resolved by a Node child process started *without*
 *   `--conditions=svelte`, which is the `default` entry alone;
 * - `tests/packaging/consumer/consumer.ts` type-checked with `tsc -p` and
 *   `moduleResolution: bundler`: the default export's props and a generic
 *   declaration carried by a component's `.svelte.d.ts` (`DataTableColumn<R>`)
 *   are both inferred through the deep import. The fixture asserts negatively
 *   (`@ts-expect-error`), so a declaration that degraded to `any` fails there.
 *
 * WHAT THIS DOES NOT COVER: no component is mounted — `compile()`, esbuild and
 * `tsc` prove the shipped file parses, bundles and types, not that it renders.
 * The bundle runs no application code either; it is inspected, not executed.
 *
 * Needs a built `dist/`; runs through the package script `test:dist`
 * (`node --conditions=svelte --test "tests/packaging/*.test.mjs"`), never
 * through `vitest run src`, which stays dist-free.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "svelte/compiler";

const PACKAGE_DIR = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const REPO_ROOT = dirname(dirname(PACKAGE_DIR));
const DIST_DIR = join(PACKAGE_DIR, "dist");
const PACKAGE_NAME = "@sentropic/design-system-svelte";
const manifest = JSON.parse(readFileSync(join(PACKAGE_DIR, "package.json"), "utf8"));

/** `require` anchored at the workspace root: esbuild and tsc live there. */
const requireWorkspace = createRequire(join(REPO_ROOT, "package.json"));

/** Every `.svelte` file under `dist/`, at any depth, package-relative. */
function distSvelteFiles(dir = DIST_DIR) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...distSvelteFiles(path));
    else if (entry.name.endsWith(".svelte")) found.push(path);
  }
  return found.sort();
}

/** Entries the map published before the component subpath existed. */
const EXISTING_EXPORTS = [
  ".",
  "./presence-badge",
  "./diagram-icons",
  "./diagram-render",
  "./rich-text-editor",
  "./rich-text-editor.css"
];

test("dist .svelte files are plain JavaScript that the compiler accepts untouched", () => {
  const files = distSvelteFiles();
  assert.ok(files.length > 0, "dist/ carries no .svelte file — run `npm run build` first");

  for (const file of files) {
    const name = relative(PACKAGE_DIR, file);
    const source = readFileSync(file, "utf8");

    assert.ok(
      !/<script[^>]*\slang=["']ts["']/.test(source),
      `${name} still declares <script lang="ts"> — its script must ship as plain JavaScript`
    );
    assert.ok(
      existsSync(`${file}.d.ts`),
      `${name} has no .svelte.d.ts — the component would ship without its declarations`
    );

    try {
      // No preprocess: what an esbuild-svelte consumer does to the file.
      compile(source, { filename: name, generate: "client" });
    } catch (error) {
      assert.fail(`${name} does not compile as-is: ${error.message.split("\n")[0]}`);
    }
  }
});

test("the shipped package imports no third-party .svelte source", () => {
  // The fourth consumer report (plume-sillage T10f): a component imported
  // `@lucide/svelte`, whose 1667 `.svelte` files all declare
  // `<script lang="ts">` and ship no JavaScript counterpart (their `.js` files
  // are one-line re-exports). Svelte does not strip TypeScript, and
  // `vite-plugin-svelte` 6/7 apply no `vitePreprocess()` unless the consumer
  // asks for one, so the type syntax reached the browser and the page never
  // mounted: `Unexpected token '?'`. Our own components must therefore be the
  // only `.svelte` files in a consumer's graph.
  const shipped = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      // `*.test.js` is compiled into dist but excluded from the tarball, and
      // those tests hand a real lucide component to `Icon`'s `glyph` prop on
      // purpose: that is the interop the prop promises, not a dependency.
      else if (/\.(svelte|js|ts|css)$/.test(entry.name) && !entry.name.endsWith(".test.js")) {
        shipped.push(path);
      }
    }
  };
  walk(DIST_DIR);
  // A quoted specifier, not the bare word: comments and doc text may name the
  // upstream they copied glyph data from.
  const SPECIFIER = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']@lucide\/svelte(?:\/[^"']*)?["']/;
  const offenders = shipped.filter((file) => SPECIFIER.test(readFileSync(file, "utf8")));
  assert.deepEqual(
    offenders.map((file) => relative(PACKAGE_DIR, file)),
    [],
    "a shipped file still references @lucide/svelte"
  );

  // …and the package cannot reintroduce it at runtime without failing here.
  assert.equal(
    manifest.dependencies["@lucide/svelte"],
    undefined,
    "@lucide/svelte is a runtime dependency again — its glyphs must be inlined"
  );
  assert.ok(
    manifest.devDependencies["@lucide/svelte"],
    "@lucide/svelte must stay a devDependency: it is the codegen input"
  );
});

test("a component deep import resolves through the exports map", () => {
  const resolved = import.meta.resolve(`${PACKAGE_NAME}/Button.svelte`);
  const path = fileURLToPath(resolved);

  assert.equal(path, resolve(DIST_DIR, "Button.svelte"));
  assert.ok(existsSync(path), "the resolved dist file does not exist");
  assert.ok(existsSync(`${path}.d.ts`), "the resolved component has no declarations");

  // Nested components follow the same pattern (`*` spans the path separator),
  // so the wildcard is not a top-level-only promise.
  assert.equal(
    fileURLToPath(import.meta.resolve(`${PACKAGE_NAME}/presence-badge/LockPresenceBadge.svelte`)),
    resolve(DIST_DIR, "presence-badge/LockPresenceBadge.svelte")
  );
});

test("the component subpath maps runtime and types to dist", () => {
  assert.deepEqual(manifest.exports["./*.svelte"], {
    types: "./dist/*.svelte.d.ts",
    svelte: "./dist/*.svelte",
    default: "./dist/*.svelte"
  });
});

test("the editor subpaths resolve to built runtime entries", () => {
  const svelteEntry = fileURLToPath(import.meta.resolve(`${PACKAGE_NAME}/diagram-editor`));
  assert.equal(svelteEntry, resolve(DIST_DIR, "diagram-editor/index.js"));
  assert.ok(existsSync(svelteEntry));
  const canvasEntry = fileURLToPath(import.meta.resolve("@sentropic/diagram-canvas/editor"));
  assert.equal(canvasEntry, resolve(REPO_ROOT, "packages/diagram-canvas/dist/editor/index.js"));
  assert.ok(existsSync(canvasEntry));
});

test("every previously published entry is still exported", () => {
  for (const entry of EXISTING_EXPORTS) {
    assert.ok(
      manifest.exports[entry] !== undefined,
      `the exports map no longer answers \`${entry}\``
    );
  }
});

test("a plain bundler bundles the deep import and the barrel", async () => {
  // esbuild is what the defect was reported against. It is a pinned
  // devDependency of the workspace's ui-ontology, so a root install always
  // provides it; resolve it from there rather than declaring it twice.
  const { build } = requireWorkspace("esbuild");
  const work = mkdtempSync(join(tmpdir(), "st-svelte-bundle-"));
  try {
    writeFileSync(
      join(work, "entry.js"),
      [
        `import Button from "${PACKAGE_NAME}/Button.svelte";`,
        // DataTable is the file the 0.73.0 production build died on
        // (`dist/DataTable.svelte (208:27): Expected ',', got '?'` on
        // `function alignClass(align?: "start" | "center" | "end")`), so its
        // deep import is bundled here rather than only reached through the
        // barrel: any TypeScript left in it fails onLoad below.
        `import DataTable from "${PACKAGE_NAME}/DataTable.svelte";`,
        // Accordion is the fourth reported case (plume-sillage T10f): it used
        // to import `@lucide/svelte`, whose 1667 `<script lang="ts">` sources
        // reached a browser without `vitePreprocess()` as TypeScript
        // (`Unexpected token '?'`). Its icons are inlined glyph components now,
        // so the bundle below must reach no `@lucide/svelte` file at all.
        `import Accordion from "${PACKAGE_NAME}/Accordion.svelte";`,
        `import { ObjectPage } from "${PACKAGE_NAME}";`,
        `import { DiagramEditor } from "${PACKAGE_NAME}/diagram-editor";`,
        "export { Accordion, Button, DataTable, DiagramEditor, ObjectPage };",
        ""
      ].join("\n")
    );

    const result = await build({
      absWorkingDir: work,
      entryPoints: ["./entry.js"],
      bundle: true,
      write: false,
      // `Icon` imports its token rules as a stylesheet, so a bundler has a CSS
      // output to place: esbuild needs an output path whenever a CSS import is
      // in the graph, `write: false` included.
      outdir: work,
      metafile: true,
      format: "esm",
      platform: "browser",
      // No `svelte` condition: this is the `default` entry, the one a bundler
      // without Svelte awareness reads.
      logLevel: "silent",
      nodePaths: [join(REPO_ROOT, "node_modules")],
      plugins: [
        {
          name: "svelte",
          setup(build) {
            // What esbuild-svelte does: compile the shipped file, unmodified.
            build.onLoad({ filter: /\.svelte$/ }, async (args) => {
              const source = readFileSync(args.path, "utf8");
              const { js } = compile(source, {
                filename: args.path,
                generate: "client"
              });
              return { contents: js.code, loader: "js", resolveDir: dirname(args.path) };
            });
          }
        }
      ]
    });

    assert.deepEqual(result.errors, []);
    const inputs = Object.keys(result.metafile.inputs).map((input) =>
      input.replaceAll("\\", "/")
    );
    for (const name of ["Button.svelte", "DataTable.svelte", "Accordion.svelte", "lucide/chevron-down.svelte", "diagram-editor/DiagramEditor.svelte"]) {
      const wanted = `packages/components-svelte/dist/${name}`;
      assert.ok(
        inputs.some((input) => input.endsWith(wanted)),
        `esbuild did not bundle ${wanted}; inputs were:\n${inputs.join("\n")}`
      );
    }
    assert.ok(
      inputs.some((input) => input.includes("components-svelte/dist/index.js")),
      "esbuild did not bundle the barrel entry"
    );
    // The fourth consumer case in one assertion: no glyph may be reached
    // through @lucide/svelte, whose `.svelte` sources are TypeScript.
    const lucideInputs = inputs.filter((input) => input.includes("@lucide/svelte"));
    assert.deepEqual(
      lucideInputs,
      [],
      `the bundle still reaches @lucide/svelte:\n${lucideInputs.join("\n")}`
    );
    // The CSS the icon token rules ship in must be bundled too, not dropped.
    assert.ok(
      inputs.some((input) => input.endsWith("components-svelte/dist/icon.css")),
      "esbuild did not bundle dist/icon.css"
    );
    const bundle = result.outputFiles.find((file) => file.path.endsWith(".js"));
    assert.ok(bundle && bundle.text.length > 1000, "the bundle came out empty");
    // …and its rules must survive bundling into the CSS output.
    const css = result.outputFiles.find((file) => file.path.endsWith(".css"));
    assert.ok(css, "the bundle emitted no CSS output");
    assert.match(css.text, /--st-component-icon-strokeWidth/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("the deep import and its types answer without the svelte condition", () => {
  // `default`, not `svelte`: a child process that never asked for the condition.
  // A missing `default` entry raises ERR_PACKAGE_PATH_NOT_EXPORTED here.
  const specifier = JSON.stringify(`${PACKAGE_NAME}/Button.svelte`);
  const script = `console.log(import.meta.resolve(${specifier}));`;
  const env = { ...process.env };
  delete env.NODE_OPTIONS;

  const resolved = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env
  }).trim();

  assert.equal(manifest.exports["./*.svelte"].default, "./dist/*.svelte");
  assert.equal(fileURLToPath(resolved), resolve(DIST_DIR, "Button.svelte"));
});

test("a consumer infers types through the deep import, generics included", () => {
  // `typescript` is a pinned devDependency of the workspace root. The fixture
  // asserts props and a generic declaration negatively, so declarations that
  // degraded to `any` leave `@ts-expect-error` unused and fail there.
  const tsc = join(dirname(requireWorkspace.resolve("typescript/package.json")), "bin/tsc");
  const result = spawnSync(
    process.execPath,
    [tsc, "-p", join(PACKAGE_DIR, "tests/packaging/consumer")],
    { cwd: REPO_ROOT, encoding: "utf8" }
  );

  assert.equal(
    result.status,
    0,
    `tsc rejected the consumer fixture:\n${result.stdout ?? ""}${result.stderr ?? ""}`
  );
});
