// Sent Tech published-package smoke test.
//
// WHAT THIS GENUINELY VERIFIES
// - Tarball shape: every package's `npm pack` output contains the files we
//   expect (dist entry points, every top-level component/module file we
//   currently ship, CSS where applicable). For react/vue/angular/svelte this
//   list is generated from the local, freshly-built dist/ at pack time (not
//   hand-maintained), so it cannot silently go stale as components are
//   added - see "found weaker than it looked" in the change report for why
//   that mattered here.
// - @sentropic/design-system-tokens / -themes / -skills: the packed tarball
//   is installed fresh in a throwaway project (no monorepo, no workspace
//   symlinks, no npm/yarn workspace resolution) and its real entry point is
//   `await import()`-ed; a documented export is asserted to be a function.
// - @sentropic/design-system-svelte: every single *.svelte file shipped in
//   the installed tarball's dist/ is run through the exact preprocessing a
//   SvelteKit/Vite consumer applies (`vitePreprocess()` from
//   `@sveltejs/vite-plugin-svelte`) and then through the real
//   `svelte/compiler` `compile()`. A file a bundler cannot parse - the
//   defect class that prompted this rewrite - fails here, by filename, with
//   the compiler's own error. The direct compile covers every shipped component.
//   A separate Vite entry bundles the public review components and TypeScript
//   checks their props using the installed declarations.
// - @sentropic/design-system-react / -vue / -angular: the packed tarball's
//   main entry is `await import()`-ed for real, with peer runtimes
//   (react/react-dom, vue, @angular/core) installed fresh in the throwaway
//   project so resolution is genuine, not simulated. Every named export the
//   real module graph produced is asserted to be defined and, for
//   PascalCase (component) exports, of a plausible runtime shape.
//
// WHAT THIS DOES NOT COVER (say so, rather than let a check pretend)
// - No component is ever mounted/rendered in any framework. Svelte files are
//   compiled, not run; React/Vue/Angular exports are imported, not rendered.
//   A component that compiles/imports cleanly but throws once actually
//   mounted (e.g. an effect that dereferences a missing prop) is not caught
//   here - that is `apps/docs`' and each package's own component-test job.
// - Angular ships "partial" (linked) compilation output; a real consumer's
//   build runs the Angular CLI linker to fully AOT-compile it. There is no
//   bundler/linker here, so the Angular check preloads @angular/compiler to
//   force Node's JIT fallback path instead. That proves the module graph and
//   export shapes are real and resolvable, but does not exercise the actual
//   linker step a consumer's build performs.
// - The tarball-shape and deep-import checks cover the packages listed below.
//   These checks exclude the standalone themes (DSFR, Canada, Québec, LaTeX
//   and Games), CodeMirror and apps/*.
//   The licensing gate below runs over all
//   publishable packages on every invocation, whatever --workspaces selects,
//   precisely because the package nobody selected is the one that ships
//   unlicensed.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { gzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { collectViolations as collectLicensingViolations } from "./verify-publishable-licensing.mjs";
import { verifyPackedCitationCore } from "./verify-citation-core-consumer.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const tmp = mkdtempSync(join(tmpdir(), "sent-tech-pack-"));
const npmCache = process.env.npm_config_cache ?? join(tmp, "npm-cache");
mkdirSync(npmCache, { recursive: true });

function readJson(relPath) {
  return JSON.parse(readFileSync(join(root, relPath), "utf8"));
}

// Every *.js (or *.svelte) file directly under a built package's local
// dist/, excluding the barrel file itself and any leaked test/spec output.
// Used both as the tarball-required-files list and as the "how many exports
// should this import produce, at minimum" ground truth for the deep import
// check below - one source of truth for both, so they cannot drift apart.
// A package's `files` field may carry negation patterns ("!dist/**/*.test.js")
// that keep build output out of the tarball. Local dist/ is therefore a
// SUPERSET of what ships, and enumerating it blindly makes this script demand
// files npm was told not to publish. Read the exclusions from package.json so
// the manifest stays the single source of truth — hardcoding the patterns here
// too would just be the same drift in a second place.
function packExclusions(pkgRelDir) {
  const manifest = JSON.parse(readFileSync(join(root, pkgRelDir, "package.json"), "utf8"));
  return (manifest.files ?? [])
    .filter((entry) => entry.startsWith("!"))
    .map((entry) => {
      const rx = entry
        .slice(1)
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*\*\//g, "(?:.*/)?")
        .replace(/\*/g, "[^/]*");
      return new RegExp(`^${rx}$`);
    });
}

function distFiles(pkgRelDir, ext) {
  const dir = join(root, pkgRelDir, "dist");
  if (!existsSync(dir)) {
    throw new Error(
      `${pkgRelDir}/dist does not exist - build packages before running smoke-pack.mjs (CI does this in the ` +
        `"Build packages" step; locally run \`npm run build\`).`,
    );
  }
  const excluded = packExclusions(pkgRelDir);
  return readdirSync(dir)
    .filter((file) => file.endsWith(`.${ext}`))
    .filter((file) => file !== `index.${ext}`)
    .filter((file) => !file.includes(".test.") && !file.includes(".spec."))
    .map((file) => `dist/${file}`)
    .filter((path) => !excluded.some((rx) => rx.test(path)))
    .sort();
}

const rootManifest = readJson("package.json");
const richTextManifest = readJson("packages/rich-text/package.json");
const reactManifest = readJson("packages/components-react/package.json");
const preactManifest = readJson("packages/components-preact/package.json");
const vueManifest = readJson("packages/components-vue/package.json");
const angularManifest = readJson("packages/components-angular/package.json");
const datavizSvelteManifest = readJson("packages/dataviz-svelte/package.json");
const datavizReactManifest = readJson("packages/dataviz-react/package.json");
const datavizVueManifest = readJson("packages/dataviz-vue/package.json");
const datavizAngularManifest = readJson("packages/dataviz-angular/package.json");
const reviewCoreName = "@sentropic/design-system-review-core";
const citationCoreName = "@sentropic/design-system-citation-core";
const sceneName = "@sentropic/scene";

// LAZY, and that is load-bearing. In CI this script runs per shard, and a shard
// builds only its own workspaces — so a package outside the selection has no
// dist/ at all. Enumerating all four eagerly made the script throw
// "packages/components-vue/dist does not exist" on every shard that legitimately
// had nothing to do with Vue, long before the --workspaces= filter below could
// drop it. Memoised so the repeated reads inside one run stay free.
const distFilesMemo = new Map();
function distFilesLazy(pkgRelDir, ext) {
  const key = `${pkgRelDir}:${ext}`;
  if (!distFilesMemo.has(key)) distFilesMemo.set(key, distFiles(pkgRelDir, ext));
  return distFilesMemo.get(key);
}

const reactComponentFiles = () => distFilesLazy("packages/components-react", "js");
const preactComponentFiles = () => distFilesLazy("packages/components-preact", "js");
const vueComponentFiles = () => distFilesLazy("packages/components-vue", "js");
const angularComponentFiles = () => distFilesLazy("packages/components-angular", "js");
const svelteComponentFiles = () => distFilesLazy("packages/components-svelte", "svelte");

// Recursive variant: the dataviz adapters ship nested modules under
// dist/lib/* (and dataviz-svelte its components as nested .svelte files),
// so a top-level readdir misses most of what the tarball carries. Walks the
// whole dist/ tree, still honouring the package.json `files` negations and
// still excluding the barrel file and leaked test/spec output.
function distFilesRecursive(pkgRelDir, ext) {
  const dir = join(root, pkgRelDir, "dist");
  if (!existsSync(dir)) {
    throw new Error(
      `${pkgRelDir}/dist does not exist - build packages before running smoke-pack.mjs (CI does this in the ` +
        `"Build packages" step; locally run \`npm run build\`).`,
    );
  }
  const excluded = packExclusions(pkgRelDir);
  const found = [];
  const walk = (absolute, relative) => {
    for (const entry of readdirSync(absolute).sort()) {
      const absoluteEntry = join(absolute, entry);
      const relativeEntry = relative ? `${relative}/${entry}` : entry;
      if (statSync(absoluteEntry).isDirectory()) {
        walk(absoluteEntry, relativeEntry);
        continue;
      }
      if (!entry.endsWith(`.${ext}`)) continue;
      if (entry === `index.${ext}`) continue;
      if (entry.includes(".test.") || entry.includes(".spec.")) continue;
      const candidate = `dist/${relativeEntry}`;
      if (excluded.some((rx) => rx.test(candidate))) continue;
      found.push(candidate);
    }
  };
  walk(dir, "");
  return found;
}

function distFilesRecursiveLazy(pkgRelDir, ext) {
  const key = `${pkgRelDir}:recursive:${ext}`;
  if (!distFilesMemo.has(key)) distFilesMemo.set(key, distFilesRecursive(pkgRelDir, ext));
  return distFilesMemo.get(key);
}

const datavizCoreFiles = () => distFilesRecursiveLazy("packages/dataviz-core", "js");
const datavizSvelteComponentFiles = () => distFilesRecursiveLazy("packages/dataviz-svelte", "svelte");
const datavizReactLibFiles = () => distFilesRecursiveLazy("packages/dataviz-react", "js");
const datavizVueLibFiles = () => distFilesRecursiveLazy("packages/dataviz-vue", "js");
const datavizAngularLibFiles = () => distFilesRecursiveLazy("packages/dataviz-angular", "js");

const packages = [
  {
    name: "@sentropic/decision-dossier",
    requiredFiles: [
      "cli.mjs", "index.mjs", "index.d.mts", "verify.mjs", "verify.d.mts",
      "DecisionDossier.v2.json", "dossier.document.json", "FIELDS.md",
      "example/greenhouse.json", "dist/renderer.json.gz", "dist/renderer-meta.json", "dist/static.mjs", "dist/validation.mjs",
    ],
    absentPatterns: ["node_modules/", "(^|/)SKILL\\.md$", "^package/(renderer|scripts|test)/"],
  },
  {
    name: sceneName,
    get requiredFiles() {
      const { exports } = readJson("packages/scene/package.json");
      return [
        "LICENSE", "LICENSE.THIRD-PARTY.md", "LICENSE.STP-GAMES-MIT", "LICENSE.CC0-1.0", "PROVENANCE.md",
        ...Object.values(exports).flatMap((entry) => [entry.import.slice(2), entry.types.slice(2)]),
      ];
    },
    absentPatterns: [
      "^package/(?!dist/|package\\.json$|README\\.md$|LICENSE(?:\\.|$)|PROVENANCE\\.md$)",
      "^package/dist/(?![\\w-]+(?:\\.d\\.ts|\\.js)$)",
    ],
  },
  {
    name: "@sentropic/design-system-tokens",
    requiredFiles: ["dist/index.js", "dist/index.d.ts"],
  },
  {
    name: "@sentropic/design-system-themes",
    requiredFiles: [
      "dist/index.js",
      "dist/index.d.ts",
      "css/sent-tech.css",
      "css/forge.css",
      "css/entropic.css",
      "css/base.css",
    ],
  },
  {
    name: "@sentropic/design-system-svelte",
    get requiredFiles() { return ["dist/index.js", "dist/index.d.ts", ...svelteComponentFiles()]; },
    // RT-1: the nested rich-text subpath ships at real nested paths (never
    // flat), and the browser harness plus every test artefact stays out of
    // the published tarball.
    extraRequiredFiles: [
      "dist/presence-badge/LockPresenceBadge.svelte",
      "dist/presence-badge/index.js",
      "dist/presence-badge/index.d.ts",
      "dist/rich-text-editor/RichTextEditor.svelte",
      "dist/rich-text-editor/index.js",
      "dist/rich-text-editor/index.d.ts",
      "dist/rich-text-editor/rich-text-editor.css",
      ...["CommentLayer", "ThreadPanel", "CommentPin", "CommentComposer", "CommentThread", "CommentAuthorship", "ReviewModeToggle", "OrphanList"]
        .flatMap((name) => [`dist/${name}.svelte`, `dist/${name}.svelte.d.ts`]),
    ],
    absentFiles: [
      "dist/rich-text-editor.js",
      "dist/rich-text-editor.css",
      "dist/rich-text-editor/RichTextEditor.browser.test.mjs",
    ],
    absentPatterns: ["\\.browser\\.test\\.", "\\.test\\.mjs$"],
  },
  {
    name: "@sentropic/design-system-rich-text",
    requiredFiles: [
      "dist/index.js",
      "dist/index.d.ts",
      "dist/editor.js",
      "dist/editor.d.ts",
      // CL-3a fix 3: the bound factory ships behind its own subpath
      // (`package.json#exports` `"./editor/collaboration"`), imported by
      // bound callers; the strict consumer below resolves and imports it
      // from the packed tarball.
      "dist/editor-bound.js",
      "dist/editor-bound.d.ts",
      "dist/profile.js",
      "dist/theme.js",
    ],
  },
  {
    name: "@sentropic/design-system-carousel-core",
    requiredFiles: ["dist/index.js", "dist/index.d.ts", "src/carousel.css", "NOTICE"],
    absentPatterns: ["\\.map$", "\\.srchash$", "\\.test\\."],
  },
  {
    name: reviewCoreName,
    // SPEC-r6 DS-7: framework-neutral zero-dependency review core.
    requiredFiles: ["dist/index.js", "dist/index.d.ts", "dist/adapter.d.ts", "dist/fixture-adapter.js"],
    absentPatterns: ["\\.map$", "\\.srchash$", "\\.test\\."],
  },
  {
    name: "@sentropic/design-system-citation-svelte",
    requiredFiles: ["dist/index.js", "dist/index.d.ts", "TRANSPLANT.sha256",
      ...["CitedSourceViewer", "bodies/MarkdownBody", "bodies/PdfBody"].flatMap(
        file => [`dist/${file}.svelte`, `dist/${file}.svelte.d.ts`]),
    ],
    absentFiles: ["dist/pdfjs-ambient.d.ts"],
  },
  {
    name: citationCoreName,
    // DESIGN cited-viewer lot 01a: framework-neutral, zero runtime dependency.
    // TRANSPLANT.sha256 rides in the tarball on purpose - the register is the
    // provenance of three of its five source files, and a consumer inspecting
    // the copy is entitled to it.
    requiredFiles: ["dist/index.js", "dist/index.d.ts", "TRANSPLANT.sha256"],
    absentPatterns: ["\\.map$", "\\.srchash$", "\\.spec\\."],
  },
  {
    name: "@sentropic/design-system-elements",
    // L7a/EZ-1: the published tarball carries the catalogue and schemas
    // at the package root next to dist/ (register AMB-1). The hashed lazy
    // chunks are owned by scripts/elements-publish-tarball.test.mjs through
    // sri.json and are never enumerated here.
    requiredFiles: [
      "dist/index.js",
      "dist/index.d.ts",
      "dist/ports/diagram-svg.js",
      "dist/ports/diagram-svg.d.ts",
      "dist/login.css",
      "catalog.json",
      "envelope.json",
      "schemas/AcceptanceRateChart.v1.json",
      "schemas/BarChart.v1.json",
      "schemas/BpmnCanvas.v1.json",
      "schemas/DecisionDossier.v1.json",
      "schemas/PrecisionRecallChart.v1.json",
      "schemas/RankCurveChart.v1.json",
      "schemas/ScoreCostChart.v1.json",
      "schemas/TimeSeriesChart.v1.json",
      "dist/browser/elements.js",
      "dist/browser/sri.json",
      "dist/shells/manifest.json",
      "dist/chat-code.js",
      "dist/chat-code.d.ts",
      "dist/chat-code.css",
    ],
    // The tarball-shape half of the no-map assertion (the guard owns it).
    absentPatterns: ["\\.map$"],
  },
  {
    name: "@sentropic/design-system-react",
    get requiredFiles() { return ["dist/index.js", "dist/index.d.ts", "dist/styles.css", ...reactComponentFiles()]; },
  },
  {
    name: "@sentropic/design-system-preact",
    // First public release (0.1.0). The package ships the component stylesheet
    // of its two screens and their components, composed from the Svelte
    // baselines by scripts/build-styles.mjs; theme variables still come from
    // @sentropic/design-system-themes.
    get requiredFiles() { return ["dist/index.js", "dist/index.d.ts", "dist/styles.css",
      "dist/ontology-studio/index.js", "dist/ontology-studio/index.d.ts", ...preactComponentFiles()]; },
    absentPatterns: ["\\.srchash$"],
  },
  {
    name: "@sentropic/design-system-skills",
    requiredFiles: ["dist/index.js", "dist/index.d.ts", "dist/cli.js", "dist/cli.d.ts"],
  },
  {
    name: "@sentropic/design-system-vue",
    get requiredFiles() { return ["dist/index.js", "dist/index.d.ts", "dist/styles.css", ...vueComponentFiles()]; },
    extraRequiredFiles: [
      "dist/vapor/sfc.d.ts",
      "dist/rich-text-editor/rich-text-editor.css",
      ...["vapor", "vapor/diagram-icons", "vapor/bpmn", "diagram-icons", "diagram-render", "bpmn", "rich-text-editor", "vapor/rich-text-editor", "presence-badge", "vapor/presence-badge"]
        .flatMap((subpath) => [`dist/${subpath}/index.js`, `dist/${subpath}/index.d.ts`]),
    ],
  },
  {
    name: "@sentropic/design-system-angular",
    get requiredFiles() { return ["dist/index.js", "dist/index.d.ts", "dist/styles.css", ...angularComponentFiles()]; },
  },
  {
    name: "@sentropic/diagram-core",
    // L7b: the public semantic core. Zero runtime dependencies, so the
    // throwaway install resolving the tarball alone is the proof.
    requiredFiles: ["dist/index.js", "dist/index.d.ts"],
    // The manifest ships maps only when the build emits them, and never the
    // ensure-theme-dists stamp; the files field negates both, so the tarball
    // half of that promise is checked here alongside the entry points.
    absentPatterns: ["\\.map$", "\\.srchash$"],
  },
  {
    name: "@sentropic/diagram-canvas",
    // DC-2a BF-5: the headless scene, camera and layout engine, publishable
    // because design-system-svelte depends on it. Same tarball promise as
    // diagram-core: entry points present, no maps, no build stamp.
    requiredFiles: ["dist/index.js", "dist/index.d.ts", "dist/camera.js", "dist/layout/index.js", "dist/focus-bridge.js", "dist/focus-bridge.d.ts", "dist/archimate-sheet.js", "dist/archimate-sheet.d.ts", "dist/archimate-sparx.js", "dist/archimate-sparx.d.ts"],
    absentPatterns: ["\\.map$", "\\.srchash$"],
  },
  {
    name: "@sentropic/diagram-codecs",
    // E2: the static draw.io/SVG codecs. Same tarball promise as
    // diagram-core: entry points present, no maps, no build stamp.
    requiredFiles: ["dist/index.js", "dist/index.d.ts", "dist/toDrawio.js"],
    absentPatterns: ["\\.map$", "\\.srchash$"],
  },
  {
    name: "@sentropic/graph",
    // GD-M2-PROCESSING: the DOM-free computation subpath ships alongside the
    // root entry; both are required in the tarball.
    //
    // GD-M2-WORKERS: so do the worker entry and its client, and THESE are the
    // ones a tarball is likely to ship broken. `layout-client.js` resolves its
    // worker with `new URL("./worker.js", import.meta.url)`, so the two files
    // must be siblings under dist/ — demanding them by name here is what turns
    // "the worker resolves from the installed package" into a failable claim
    // rather than something that only ever worked from the workspace. They are
    // ESM-only (no .cjs, no .d.cts) because `import.meta` has no CommonJS
    // equivalent: see packages/graph/tsup.config.ts.
    requiredFiles: [
      "dist/index.js",
      "dist/index.d.ts",
      "dist/index.cjs",
      "dist/index.d.cts",
      "dist/processing/index.js",
      "dist/processing/index.d.ts",
      "dist/processing/index.cjs",
      "dist/processing/index.d.cts",
      "dist/worker.js",
      "dist/worker.d.ts",
      "dist/layout-client.js",
      "dist/layout-client.d.ts",
    ],
  },
  {
    name: "@sentropic/dataviz-core",
    get requiredFiles() { return ["dist/index.js", "dist/index.d.ts", ...datavizCoreFiles()]; },
  },
  {
    name: "@sentropic/dataviz-svelte",
    get requiredFiles() { return ["dist/index.js", "dist/index.d.ts", ...datavizSvelteComponentFiles()]; },
  },
  {
    name: "@sentropic/dataviz-react",
    get requiredFiles() { return ["dist/index.js", "dist/index.d.ts", ...datavizReactLibFiles()]; },
  },
  {
    name: "@sentropic/dataviz-vue",
    absentPatterns: ["\\.srchash$", "\\.map$"],
    get requiredFiles() { return ["dist/index.js", "dist/index.d.ts", ...datavizVueLibFiles()]; },
  },
  {
    name: "@sentropic/dataviz-angular",
    get requiredFiles() { return ["dist/index.js", "dist/index.d.ts", ...datavizAngularLibFiles()]; },
  },
];

// For each deep-verifiable package: which OTHER local workspace tarballs
// must be installed alongside it for its runtime imports to resolve (e.g.
// ThemeProvider.js does `import ... from "@sentropic/design-system-themes"`
// at module scope), and which external peer packages the throwaway project
// needs installed so the import is genuine rather than simulated.
//
// closure deps are always packed from the LOCAL workspace, never pulled
// from the npm registry - this is what lets `smoke-pack.mjs --workspaces=`
// deep-verify a single package (as the CI matrix shards routinely do) even
// when its runtime dependencies were not themselves part of this shard's
// selection. Their dist/ is guaranteed already built: scripts/ensure-theme-
// dists.mjs, run before this script in CI, resolves the same --workspaces=
// selection's *local dependency closure*, so themes/tokens dist already
// exists whenever react/vue/angular/themes was selected.
const deepVerify = {
  "@sentropic/design-system-tokens": { closure: [], peers: [] },
  "@sentropic/design-system-themes": {
    closure: ["@sentropic/design-system-tokens"],
    peers: [],
  },
  "@sentropic/design-system-skills": { closure: [], peers: [] },
  "@sentropic/design-system-svelte": {
    // Compiling .svelte source needs only the svelte compiler + preprocessor
    // toolchain - compile() never resolves the component's own imports, so the
    // COMPILE step needs no closure entry.
    //
    // The INSTALL step does, and that is what GD-M2-DS-PRESENTATION first got
    // wrong: `npm install <tarball>` resolves the tarball manifest's own
    // `dependencies` for real, against the registry, before any compile
    // happens. @sentropic/graph is pinned at 0.3.0 while the registry carries
    // 0.2.0, so the install died with ETARGET. Packing graph from the workspace
    // is both the fix and the stronger claim - the shipped .svelte files are
    // checked against the graph code in THIS commit, not against whatever was
    // published last. Exactly the same reason @sentropic/dataviz-core sits in
    // dataviz-svelte's closure at an as-yet unpublished 0.5.0.
    //
    // RT-1: @sentropic/design-system-rich-text joins the closure for the same
    // reason at an as-yet unpublished 0.1.0 - the svelte tarball's dependency
    // resolves to the candidate local tarball, never to the registry.
    //
    // Same rule for @sentropic/design-system-themes: the svelte tarball's
    // `dependencies` pin it at the workspace version (0.12.0 while
    // unpublished), so the install must resolve it to the local tarball -
    // the registry has no such version yet (ETARGET otherwise). themes'
    // own closure pulls tokens in the same walk.
    //
    // DC-2a BF-5: @sentropic/diagram-canvas (the scene host's layout engine and
    // camera) joins for the same reason at an as-yet unpublished 0.1.0; its
    // own closure pulls diagram-core in the same walk.
    closure: [
      "@sentropic/graph",
      "@sentropic/design-system-rich-text",
      reviewCoreName,
      "@sentropic/design-system-carousel-core",
      "@sentropic/design-system-themes",
      "@sentropic/diagram-canvas",
    ],
    peers: [
      ["svelte", rootManifest.devDependencies.svelte],
      ["vite", rootManifest.devDependencies.vite],
      ["@sveltejs/vite-plugin-svelte", rootManifest.devDependencies["@sveltejs/vite-plugin-svelte"]],
      ["typescript", ts.version],
    ],
  },
  // RT-1: the neutral rich-text package. No local closure (its only runtime
  // dependency, @tiptap/markdown, ships from the registry); peers are the
  // Tiptap v3 peer set at the DS lockfile-resolved versions (the exact
  // devDependency pins, which the lockfile resolves 1:1), plus svelte for
  // the adapter consumer built in the strict install below.
  "@sentropic/design-system-rich-text": {
    closure: [],
    peers: [
      ...Object.keys(richTextManifest.peerDependencies).map((name) => [
        name,
        richTextManifest.devDependencies[name],
      ]),
      ["svelte", rootManifest.devDependencies.svelte],
    ],
  },
  // L7a: the elements package. Its runtime dependencies (ajv, dompurify,
  // svelte, @sentropic/bpmn-canvas, @sentropic/focus) all exist on the
  // registry at the pinned versions, so the throwaway install resolves them
  // from the registry for real. That resolution IS the reclassification
  // proof: with ajv still in devDependencies, importing the installed "."
  // entry would die on `ajv/dist/2020.js` with no workspace to fall back on.
  // FA-D3 adds the review layer, which imports CommentLayer from
  // @sentropic/design-system-svelte at the workspace version — unpublished
  // until release (ETARGET otherwise) — so that tarball is packed locally;
  // the walk pulls its own local closure (incl. review-core) with it.
  [reviewCoreName]: { closure: [], peers: [] },
  "@sentropic/design-system-carousel-core": { closure: [], peers: [] },
  // DESIGN cited-viewer lot 01a: dependency-free by construction, so the
  // install is genuine with nothing beside it — but the claim of the lot is a
  // CLEAN consumer, not a deep import, so its gate installs the tarball into a
  // project with no workspace in reach (below).
  [citationCoreName]: { closure: [], peers: [] },
  "@sentropic/design-system-citation-svelte": {
    closure: [citationCoreName], peers: [["svelte", rootManifest.devDependencies.svelte]],
  },
  "@sentropic/design-system-elements": { closure: ["@sentropic/dataviz-core", "@sentropic/design-system-svelte"], peers: [] },
  "@sentropic/design-system-react": {
    closure: ["@sentropic/design-system-carousel-core", "@sentropic/design-system-themes", "@sentropic/design-system-tokens", "@sentropic/diagram-canvas"],
    peers: [
      ["react", reactManifest.devDependencies.react],
      ["react-dom", reactManifest.devDependencies["react-dom"]],
    ],
  },
  "@sentropic/design-system-preact": {
    // The strict consumer proves the main entry and types work without Studio's peer.
    closure: ["@sentropic/design-system-carousel-core", "@sentropic/design-system-themes", "@sentropic/design-system-tokens", "@sentropic/diagram-canvas"],
    // The consumer app (cv) runs Preact + Signals, and both are declared as
    // peerDependencies of the package.
    peers: [
      ["preact", preactManifest.devDependencies.preact],
      ["@preact/signals", preactManifest.devDependencies["@preact/signals"]],
    ],
  },
  "@sentropic/design-system-vue": {
    closure: ["@sentropic/design-system-carousel-core", "@sentropic/design-system-themes", "@sentropic/design-system-tokens", "@sentropic/diagram-canvas", "@sentropic/graph", "@sentropic/design-system-rich-text", reviewCoreName],
    peers: [["vue", vueManifest.devDependencies.vue]],
  },
  "@sentropic/design-system-angular": {
    closure: ["@sentropic/design-system-carousel-core", "@sentropic/design-system-themes", "@sentropic/design-system-tokens", "@sentropic/diagram-canvas", "@sentropic/design-system-preact"],
    peers: [
      ["@angular/core", angularManifest.devDependencies["@angular/core"]],
      // @angular/compiler is an OPTIONAL peer of @angular/core and a real
      // Angular CLI build never needs it (the linker fully AOT-compiles our
      // partially-compiled output). Installed here only so a bare `node
      // --import` can JIT-fallback-compile the component defs, since this
      // harness has no bundler/linker. See the header comment above.
      ["@angular/compiler", angularManifest.devDependencies["@angular/compiler"]],
      // FINDING: @sentropic/design-system-angular's compiled output imports
      // @angular/common directly (NgFor/NgIf-style directives, DatePipe,
      // etc. - ~20 files) but declares it in NEITHER peerDependencies NOR
      // devDependencies. In this monorepo it only "works" because
      // apps/docs depends on @angular/common and hoists it to the workspace
      // root node_modules. A real minimal consumer almost always has
      // @angular/common anyway (every `ng new` app ships it), so this is
      // unlikely to be user-visible, but the declaration gap is real.
      // Pinned to @angular/core's own version track since Angular family
      // packages are always released in lockstep.
      ["@angular/common", angularManifest.devDependencies["@angular/core"]],
      // rxjs is @angular/core's own (non-optional) peer dependency, not
      // ours - required for @angular/core itself to import, independent of
      // anything design-system-angular does.
      ["rxjs", "^7.8.0"],
    ],
  },
  // GD-M1: graph and dataviz packages. graph and dataviz-core are
  // dependency-free libraries: no local closure, no peers; their verifiers
  // import the real entry point and assert a documented export is a
  // function, exactly like tokens/themes/skills. The adapters resolve their
  // local DS dependencies from workspace tarballs (never the registry), so
  // a single-package shard still deep-verifies against real code.
  "@sentropic/graph": { closure: [], peers: [] },
  "@sentropic/diagram-core": { closure: [], peers: [] },
  // DC-2a BF-5: one local dependency, resolved from the workspace tarball.
  "@sentropic/diagram-canvas": { closure: ["@sentropic/diagram-core"], peers: [] },
  // E2: one local dependency chain, resolved from the workspace tarballs.
  "@sentropic/diagram-codecs": { closure: ["@sentropic/diagram-canvas", "@sentropic/diagram-core"], peers: [] },
  "@sentropic/dataviz-core": { closure: [], peers: [] },
  "@sentropic/dataviz-svelte": {
    // Compiling .svelte source never resolves the component's own imports
    // (same load-bearing remark as design-system-svelte above), but the
    // closure is still the real runtime closure so the installed throwaway
    // project mirrors a consumer.
    closure: [
      "@sentropic/dataviz-core",
      "@sentropic/design-system-svelte",
      "@sentropic/design-system-themes",
    ],
    peers: [
      ["svelte", datavizSvelteManifest.devDependencies.svelte],
      ["vite", datavizSvelteManifest.devDependencies.vite],
      ["@sveltejs/vite-plugin-svelte", datavizSvelteManifest.devDependencies["@sveltejs/vite-plugin-svelte"]],
    ],
  },
  "@sentropic/dataviz-react": {
    closure: [
      "@sentropic/dataviz-core",
      "@sentropic/design-system-react",
      "@sentropic/design-system-themes",
    ],
    peers: [
      ["react", datavizReactManifest.devDependencies.react],
      ["react-dom", datavizReactManifest.devDependencies["react-dom"]],
    ],
  },
  "@sentropic/dataviz-vue": {
    closure: [
      "@sentropic/dataviz-core",
      "@sentropic/design-system-vue",
      "@sentropic/design-system-themes",
    ],
    peers: [["vue", datavizVueManifest.devDependencies.vue]],
  },
  "@sentropic/dataviz-angular": {
    closure: [
      "@sentropic/dataviz-core",
      "@sentropic/design-system-angular",
      "@sentropic/design-system-themes",
    ],
    peers: [
      ["@angular/core", datavizAngularManifest.devDependencies["@angular/core"]],
      // Same JIT-fallback rationale as design-system-angular above: the
      // dataviz-angular output is partial compilation, the harness has no
      // linker.
      ["@angular/compiler", datavizAngularManifest.devDependencies["@angular/compiler"]],
      ["@angular/common", datavizAngularManifest.devDependencies["@angular/core"]],
      ["rxjs", "^7.8.0"],
    ],
  },
};

function vuePublicExports(packageDirectory) {
  // Internal SFCs and their emitted helpers are tarball files, not public
  // exports. Keep the file-membership check above, and measure the public
  // runtime contract independently from the source barrel.
  const source = ts.createSourceFile("index.ts", readFileSync(join(root, "packages", packageDirectory, "src/index.ts"), "utf8"), ts.ScriptTarget.Latest, true);
  return source.statements.filter(ts.isExportDeclaration).filter(node => !node.isTypeOnly)
    .flatMap(node => node.exportClause && ts.isNamedExports(node.exportClause)
      ? node.exportClause.elements.filter(entry => !entry.isTypeOnly).map(entry => entry.name.text) : []);
}

const vueExportDirectories = {
  "@sentropic/design-system-vue": "components-vue",
  "@sentropic/dataviz-vue": "dataviz-vue",
};

const minExportCounts = {
  "@sentropic/design-system-react": () => reactComponentFiles().length,
  "@sentropic/design-system-preact": () => preactComponentFiles().length,
  "@sentropic/design-system-vue": () => vuePublicExports("components-vue").length,
  "@sentropic/design-system-angular": () => angularComponentFiles().length,
  "@sentropic/dataviz-react": () => datavizReactLibFiles().length,
  "@sentropic/dataviz-vue": () => vuePublicExports("dataviz-vue").length,
  "@sentropic/dataviz-angular": () => datavizAngularLibFiles().length,
};

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? root,
    encoding: "utf8",
    shell: false,
    env: {
      ...process.env,
      npm_config_cache: npmCache,
    },
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });

  if (result.status !== 0) {
    if (options.capture) {
      process.stderr.write(result.stdout);
      process.stderr.write(result.stderr);
    }
    process.exit(result.status ?? 1);
  }

  return result;
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function packWorkspace(pkg) {
  const before = new Set(readdirSync(tmp).filter((entry) => entry.endsWith(".tgz")));
  run("npm", ["pack", "--workspace", pkg.name, "--pack-destination", tmp], { capture: true });

  const created = readdirSync(tmp).filter(
    (entry) => entry.endsWith(".tgz") && !before.has(entry),
  );
  assert(created.length === 1, `Expected one tarball for ${pkg.name}, found ${created.length}`);

  const tarball = join(tmp, created[0]);

  assert(existsSync(tarball), `Tarball missing for ${pkg.name}: ${tarball}`);
  return tarball;
}

const tarballCache = new Map();
function ensureTarball(pkg) {
  if (tarballCache.has(pkg.name)) return tarballCache.get(pkg.name);
  const tarball = packWorkspace(pkg);
  tarballCache.set(pkg.name, tarball);
  return tarball;
}

// The one walk that feeds every throwaway install, transitive, roots included.
//
// `npm install <tarball>` resolves the tarball manifest's own `dependencies`
// for real, against the registry, before any assertion in this script runs. A
// workspace dependency left out of the list is therefore not "covered
// elsewhere" - it is a registry lookup at a version the workspace holds and the
// registry does not, which is ETARGET. That is how the Preact shard failed: its
// strict consumer installed the tarball alone, on the assumption that the
// manifest's themes pin was already published, while the branch pins the
// workspace version (0.23.0) that no release carries yet. Every install below
// takes its tarballs from here, so no call site can re-decide on its own that a
// dependency will resolve from the registry.
function closureTarballs(rootNames) {
  const walked = [];
  const packed = new Map();
  const pending = [...rootNames];
  while (pending.length > 0) {
    const name = pending.shift();
    if (packed.has(name)) continue;
    const pkg = packages.find((candidate) => candidate.name === name);
    assert(pkg, `closure dependency ${name} is not a smoke-pack package`);
    const tarball = ensureTarball(pkg);
    packed.set(name, tarball);
    walked.push({ name, tarball });
    pending.push(...(deepVerify[name]?.closure ?? []));
  }
  return walked;
}

async function verifySceneTarball(tarball) {
  const unpacked = join(tmp, "scene");
  mkdirSync(unpacked);
  run("tar", ["-xf", tarball, "-C", unpacked, "--strip-components=1"], { capture: true });

  run(process.execPath, ["--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    import { readFileSync } from "node:fs";

    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    assert.equal(pkg.license, "Apache-2.0");
    for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      assert.deepEqual(Object.keys(pkg[field] ?? {}), [], field);
    }
    for (const entry of Object.keys(pkg.exports)) await import(pkg.name + entry.slice(1));
  `], { cwd: unpacked });

  const { build } = await import("vite");
  const { output } = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      minify: "oxc",
      rolldownOptions: {
        input: join(unpacked, "dist/renderer.js"),
        preserveEntrySignatures: "strict",
      },
    },
  });
  const [renderer] = output;
  assert(output.length === 1 && renderer.type === "chunk" && renderer.imports.length === 0,
    "The shared scene renderer must bundle as one self-contained chunk");
  const bytes = gzipSync(renderer.code).length;
  assert(bytes <= 20_000, `The shared scene renderer is ${bytes} bytes gzip (limit: 20,000)`);
  console.log(`OK ${sceneName} exports and shared renderer (${bytes} bytes gzip)`);
}

function listTarball(tarball) {
  const result = run("tar", ["-tf", tarball], { capture: true });
  return result.stdout.split(/\r?\n/).filter(Boolean);
}

function verifyTarball(pkg, tarball) {
  const entries = new Set(listTarball(tarball));
  const required = [...pkg.requiredFiles, ...(pkg.extraRequiredFiles ?? [])];
  const missing = required.filter((file) => !entries.has(`package/${file}`));

  assert(
    missing.length === 0,
    `${pkg.name} tarball is missing expected files: ${missing.join(", ")}`,
  );

  const presentForbidden = (pkg.absentFiles ?? []).filter((file) => entries.has(`package/${file}`));
  assert(
    presentForbidden.length === 0,
    `${pkg.name} tarball publishes files it must not: ${presentForbidden.join(", ")}`,
  );

  const patterns = (pkg.absentPatterns ?? []).map((source) => new RegExp(source));
  const matching = [...entries].filter((entry) => patterns.some((rx) => rx.test(entry)));
  assert(
    matching.length === 0,
    `${pkg.name} tarball publishes files it must not: ${matching.join(", ")}`,
  );
}

function installProject(tarballs, peerSpecs, { strict = false, dirName = "install" } = {}) {
  const installDir = join(tmp, dirName);
  mkdirSync(installDir);
  writeFileSync(
    join(installDir, "package.json"),
    JSON.stringify({ name: "sent-tech-pack-smoke", private: true, type: "module" }, null, 2),
  );

  const peerArgs = [...peerSpecs.entries()].map(([name, version]) => `${name}@${version}`);

  // The default install keeps --legacy-peer-deps (historical behaviour for
  // every other package). The strict install drops the flag on purpose: it
  // proves the declared peers resolve cleanly, exactly as a real consumer's
  // `npm install` would see them.
  run(
    "npm",
    [
      "install",
      "--no-audit",
      "--no-fund",
      "--ignore-scripts",
      ...(strict ? [] : ["--legacy-peer-deps"]),
      ...tarballs,
      ...peerArgs,
    ],
    { cwd: installDir },
  );

  return installDir;
}

function writeVerifyScript(installDir, targetNames) {
  const templatePath = join(root, "scripts", "smoke-pack-verify-template.mjs");
  const template = readFileSync(templatePath, "utf8");
  // Resolve the lazy counts here, and ONLY for the packages this run actually
  // targets. Serialising the whole map would both drop the thunks (JSON.stringify
  // discards functions) and force a dist/ read for packages outside this shard's
  // selection — the exact failure the laziness above exists to avoid.
  const resolvedCounts = Object.fromEntries(
    targetNames
      .filter((name) => typeof minExportCounts[name] === "function")
      .map((name) => [name, minExportCounts[name]()]),
  );
  const content = template
    .replaceAll("__SMOKE_TARGETS_JSON__", JSON.stringify(targetNames))
    .replaceAll("__SMOKE_MIN_EXPORT_COUNTS_JSON__", JSON.stringify(resolvedCounts))
    .replaceAll("__SMOKE_REQUIRED_EXPORTS_JSON__", JSON.stringify(Object.fromEntries(
      targetNames.filter(name => vueExportDirectories[name])
        .map(name => [name, vuePublicExports(vueExportDirectories[name])]),
    )))
    .replaceAll("__SMOKE_RICH_TEXT_VERSION_JSON__", JSON.stringify(richTextManifest.version));

  const smokePath = join(installDir, "verify.mjs");
  writeFileSync(smokePath, content);
  return smokePath;
}

const workspacesArg = process.argv.find((value) => value.startsWith("--workspaces="));
const selectedNames = workspacesArg
  ? new Set(workspacesArg.slice("--workspaces=".length).split(",").map((value) => value.trim()).filter(Boolean))
  : null;
const selectedPackages = selectedNames
  ? packages.filter((pkg) => selectedNames.has(pkg.name))
  : packages;

// Licensing gate, run over ALL publishable packages regardless of the shard.
// Deliberately not narrowed by --workspaces: the defect it guards against is a
// package nobody thought to select. Every publish workflow in .github runs
// pack:smoke, so this is the one point every release path goes through.
// Measured at ~2s, against smoke-pack's own runtime in minutes.
function runLicensingGate() {
  const { violations, packages: publishable } = collectLicensingViolations(root);
  if (violations.length > 0) {
    console.error(`Licensing gate FAILED: ${violations.length} violation(s).`);
    for (const violation of violations) console.error(`  - ${violation}`);
    console.error("Run `npm run licensing:check` for the same report on its own.");
    process.exit(1);
  }
  console.log(`Licensing gate OK (${publishable.length} publishable packages, all shards).`);
}

try {
  console.log("Sent Tech package smoke test");
  console.log(`Temp dir: ${tmp}`);

  if (!selectedNames || selectedNames.has(reviewCoreName)) {
    assert(selectedPackages.some((pkg) => pkg.name === reviewCoreName) && deepVerify[reviewCoreName],
      `${reviewCoreName} must be packed and installed by smoke-pack`);
  }

  runLicensingGate();

  if (selectedPackages.length === 0) {
    console.log("No smoke-pack package selected; skipping.");
    process.exit(0);
  }

  const tarballs = [];
  const selectedNamesSet = new Set(selectedPackages.map((pkg) => pkg.name));
  for (const pkg of selectedPackages) {
    const tarball = ensureTarball(pkg);
    verifyTarball(pkg, tarball);
    if (pkg.name === sceneName) await verifySceneTarball(tarball);
    tarballs.push(tarball);
    console.log(`OK packed ${pkg.name}`);
  }

  const deepTargets = selectedPackages.filter((pkg) => deepVerify[pkg.name]);

  if (deepTargets.length === 0) {
    console.log("No deep-verifiable package in this selection; tarball contents verified only.");
  } else {
    // Pull in whatever local closure tarballs the deep targets need to
    // resolve at runtime, even if this shard's --workspaces= selection did
    // not itself include them. Packed, but not re-verified for required
    // files here - that check belongs to the shard where the dependency
    // itself is under test.
    const installTarballs = [...tarballs];
    // TRANSITIVE, and that is load-bearing. A closure dependency arrives as a
    // tarball carrying its own manifest, and npm resolves THAT manifest's
    // dependencies too - so one hop is not enough. Concretely: dataviz-svelte's
    // closure names design-system-svelte, which depends on @sentropic/graph. A
    // single-hop walk packed design-system-svelte and then let npm reach for
    // graph on the registry, which is how the dataviz-svelte shard failed with
    // the same ETARGET as the shard that selects design-system-svelte directly.
    // The worklist states the rule once instead of once per shard shape.
    for (const { name: depName, tarball } of closureTarballs(deepTargets.map((pkg) => pkg.name))) {
      if (selectedNamesSet.has(depName)) continue;
      installTarballs.push(tarball);
      selectedNamesSet.add(depName);
      console.log(`OK packed ${depName} (closure dependency for deep verification, not itself under test here)`);
    }

    const peerSpecs = new Map();
    for (const pkg of deepTargets) {
      for (const [peerName, peerVersion] of deepVerify[pkg.name].peers) {
        peerSpecs.set(peerName, peerVersion);
      }
    }

    const installDir = installProject(installTarballs, peerSpecs);
    const verifyPath = writeVerifyScript(
      installDir,
      deepTargets.map((pkg) => pkg.name),
    );
    run("node", [verifyPath], { cwd: installDir });

    // DESIGN cited-viewer lot 01a, "Done when: a clean consumer imports the
    // packed tarball". The deep import above runs beside the other tarballs of
    // this selection; this runs the tarball ALONE, in its own throwaway
    // project, which is the property a consumer actually has.
    if (deepTargets.some((pkg) => pkg.name === citationCoreName)) {
      verifyPackedCitationCore(tarballCache.get(citationCoreName));
    }

    if (deepTargets.some((pkg) => pkg.name === "@sentropic/design-system-svelte")) {
      const reviewFixture = join(root, "scripts", "fixtures", "review-consumer");
      for (const file of ["check-exports.mjs", "review-exports.ts"]) {
        cpSync(join(reviewFixture, file), join(installDir, file));
      }
      run(process.execPath, ["check-exports.mjs", "--bundle"], { cwd: installDir });
    }

    // The primary Vue surface must install with its pinned prerelease peer and
    // type-check the packed declarations, without workspace resolution or casts.
    if (deepTargets.some((pkg) => pkg.name === "@sentropic/design-system-vue")) {
      // Include the optional elements peer because the fixture checks BPMN too.
      // Keep this consumer independent of other shards selected in a full run.
      const consumerTarballs = closureTarballs([
        "@sentropic/design-system-vue",
        "@sentropic/design-system-elements",
      ]).map((entry) => entry.tarball);
      const strictDir = installProject(
        consumerTarballs,
        new Map([["vue", vueManifest.devDependencies.vue], ["typescript", rootManifest.devDependencies.typescript]]),
        { strict: true, dirName: "install-vue-strict" },
      );
      cpSync(join(root, "packages/components-vue/tests/types/consumer.ts"), join(strictDir, "consumer.ts"));
      cpSync(join(root, "scripts/smoke-pack-vue-consumer.mjs"), join(strictDir, "check.mjs"));
      run("node", ["check.mjs"], { cwd: strictDir });
      console.log("OK Vue strict peer install and packed Vapor consumer types");
    }

    // The first public Preact release: a STRICT consumer, without
    // --legacy-peer-deps, that installs the tarball, its declared peers and -
    // like every other strict consumer here - its local closure tarballs.
    //
    // It used to install the tarball ALONE and let npm resolve the themes pin
    // from the registry. That was only a valid test while the pin named a
    // PUBLISHED version: the package declared 0.16.1 while the workspace
    // carried 0.22.0. The pin now tracks the workspace (0.23.0) like every
    // other framework package, so the registry has no such version and the
    // install died with ETARGET before a single assertion ran. The property
    // worth keeping is the one the checker measures: exactly ONE themes version
    // installed, equal to the version the tarball declares. A pin that drifted
    // from the workspace would still surface there, as a second nested copy.
    if (deepTargets.some((pkg) => pkg.name === "@sentropic/design-system-preact")) {
      const strictDir = installProject(
        closureTarballs(["@sentropic/design-system-preact"]).map((entry) => entry.tarball),
        new Map([
          ["preact", preactManifest.devDependencies.preact],
          ["@preact/signals", preactManifest.devDependencies["@preact/signals"]],
          ["typescript", rootManifest.devDependencies.typescript],
        ]),
        { strict: true, dirName: "install-preact-strict" },
      );
      for (const file of ["consumer.tsx", "css.d.ts"]) {
        cpSync(join(root, "scripts", "fixtures", "preact-consumer", file), join(strictDir, file));
      }
      cpSync(join(root, "scripts/smoke-pack-preact-consumer.mjs"), join(strictDir, "check.mjs"));
      run("node", ["check.mjs"], { cwd: strictDir });
      console.log("OK Preact strict consumer (screens, stylesheet, types)");
    }
  }

  // RT-1 strict consumer: when this run installed BOTH editor tarballs (full
  // run, or the svelte shard whose closure pulls the rich-text candidate),
  // install them a second time WITHOUT --legacy-peer-deps and build a real
  // consumer that imports the subpath and its stylesheet through the packed
  // manifest exports and mounts the editor. A shard that packed only one of
  // the two has no consumer to build; its tarball and entry checks above
  // still ran unconditionally.
  const svelteTarball = tarballCache.get("@sentropic/design-system-svelte");
  const richTextTarball = tarballCache.get("@sentropic/design-system-rich-text");
  if (svelteTarball !== undefined && richTextTarball !== undefined) {
    const strictPeers = new Map();
    for (const name of ["@sentropic/design-system-svelte", "@sentropic/design-system-rich-text"]) {
      for (const [peerName, peerVersion] of deepVerify[name].peers) {
        if (!strictPeers.has(peerName)) strictPeers.set(peerName, peerVersion);
      }
    }
    strictPeers.set("jsdom", rootManifest.devDependencies.jsdom);
    // Same closure rule as every other install: the strict install resolves
    // the tarballs' own `dependencies` for real, and the svelte tarball pins
    // themes/tokens at the workspace version (unpublished until release), so
    // those must arrive as local tarballs too.
    const strictTarballs = closureTarballs([
      "@sentropic/design-system-svelte",
      "@sentropic/design-system-rich-text",
    ]).map((entry) => entry.tarball);
    const strictDir = installProject(
      strictTarballs,
      strictPeers,
      { strict: true, dirName: "install-strict" },
    );
    console.log("OK strict peer install (no --legacy-peer-deps)");
    cpSync(join(root, "scripts", "smoke-pack-rich-text-consumer"), strictDir, { recursive: true });
    run(process.execPath, [join(strictDir, "node_modules", "vite", "bin", "vite.js"), "build"], { cwd: strictDir });
    run("node", ["mount-check.mjs"], { cwd: strictDir });
  } else {
    console.log("Strict rich-text consumer skipped (this shard packed no svelte+rich-text pair)");
  }

  console.log("OK package smoke test passed");
} finally {
  if (process.env.KEEP_SENT_TECH_PACK_SMOKE !== "1") {
    rmSync(tmp, { recursive: true, force: true });
  }
}
