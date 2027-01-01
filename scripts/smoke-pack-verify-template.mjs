// Template for the deep-verification script that smoke-pack.mjs writes into
// the throwaway install project and runs there with `node`.
//
// This file is never executed from the repo directly. smoke-pack.mjs reads
// it as text and replaces the placeholder tokens below with real JSON
// before writing it into the throwaway project, so it is kept here as a real
// syntactically-valid module (readable, lintable) instead of being built as
// an escaped string literal inside smoke-pack.mjs.
//
// SMOKE_TARGETS placeholder -> JSON array of package names to deep-verify in
//                                 this run (a subset of the 18 packages
//                                 below, depending on which the CI shard, or
//                                 a local --workspaces= selection, packed).
// SMOKE_MIN_EXPORT_COUNTS placeholder -> JSON object mapping the react/vue/
//                                 angular (design-system and dataviz)
//                                 package names to the minimum number of
//                                 named exports required at pack time. Vue
//                                 uses its public source barrel; other
//                                 frameworks use their built module lists.
// SMOKE_REQUIRED_EXPORTS placeholder -> public Vue names from source barrels,
//                                 each required in the installed package.
// SMOKE_RICH_TEXT_VERSION placeholder -> candidate neutral package version
//                                 read from its workspace manifest.
import { lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const targets = new Set(__SMOKE_TARGETS_JSON__);
const minExportCounts = __SMOKE_MIN_EXPORT_COUNTS_JSON__;
// Vue's public runtime names come from source barrels, independently of how
// many Classic, stable-compiler or Vapor files happen to be in dist/.
const requiredExports = __SMOKE_REQUIRED_EXPORTS_JSON__;
const richTextVersion = __SMOKE_RICH_TEXT_VERSION_JSON__;
const failures = [];

function fail(label, message) {
  failures.push(label + ": " + message);
}

async function verifyTokens() {
  const mod = await import("@sentropic/design-system-tokens");
  if (typeof mod.flattenTokens !== "function") {
    fail("@sentropic/design-system-tokens", "missing flattenTokens export (or not a function)");
    return;
  }
  console.log("OK @sentropic/design-system-tokens: flattenTokens import verified");
}

async function verifyThemes() {
  const mod = await import("@sentropic/design-system-themes");
  if (typeof mod.compileTheme !== "function") {
    fail("@sentropic/design-system-themes", "missing compileTheme export (or not a function)");
    return;
  }
  console.log("OK @sentropic/design-system-themes: compileTheme import verified");
}

async function verifySkills() {
  const mod = await import("@sentropic/design-system-skills");
  if (typeof mod.audit !== "function") {
    fail("@sentropic/design-system-skills", "missing audit export (or not a function)");
    return;
  }
  console.log("OK @sentropic/design-system-skills: audit import verified");
}

// Compiles every *.svelte file actually shipped in the installed tarball
// (real TS-in-Svelte source, exactly as a consumer receives it) through the
// same preprocessing a SvelteKit/Vite consumer runs (vitePreprocess), then
// through the real svelte/compiler. This is the check that would have
// caught the unparseable-.svelte-file report: resolving a path or grepping
// index.js text never touches a file's actual syntax; this does.
//
// Deliberately not a full bundler build: compiling directly is faster,
// deterministic, and covers every shipped component instead of only the
// handful a demo app happens to import.
async function verifySvelte() {
  const { preprocess, compile } = await import("svelte/compiler");
  const { vitePreprocess } = await import("@sveltejs/vite-plugin-svelte");

  const entryUrl = await import.meta.resolve("@sentropic/design-system-svelte");
  const entryPath = fileURLToPath(entryUrl);
  const distDir = entryPath.replace(/index\.js$/, "");

  // Recursive: the rich-text adapter ships nested under dist/rich-text-editor/
  // and a top-level readdir would verify only the barrel. Every shipped
  // .svelte file, at any depth, goes through vitePreprocess + svelte/compiler.
  const svelteFiles = [];
  const walk = (dir, relative) => {
    for (const entry of readdirSync(dir).sort()) {
      const absolute = join(dir, entry);
      const rel = relative ? relative + "/" + entry : entry;
      if (statSync(absolute).isDirectory()) {
        walk(absolute, rel);
        continue;
      }
      if (entry.endsWith(".svelte")) svelteFiles.push(rel);
    }
  };
  walk(distDir, "");
  if (svelteFiles.length === 0) {
    fail("@sentropic/design-system-svelte", "no .svelte files found under the installed dist/ - nothing was compiled");
    return;
  }
  if (!svelteFiles.includes("rich-text-editor/RichTextEditor.svelte")) {
    fail("@sentropic/design-system-svelte", "the installed tarball carries no rich-text-editor/RichTextEditor.svelte");
    return;
  }
  if (!svelteFiles.includes("presence-badge/LockPresenceBadge.svelte")) {
    fail("@sentropic/design-system-svelte", "the installed tarball carries no presence-badge/LockPresenceBadge.svelte");
    return;
  }

  const preprocessor = vitePreprocess();
  const compileFailures = [];
  for (const file of svelteFiles) {
    const source = readFileSync(distDir + file, "utf8");
    try {
      const preprocessed = await preprocess(source, preprocessor, { filename: file });
      compile(preprocessed.code, { filename: file, generate: "client" });
    } catch (error) {
      compileFailures.push(file + ": " + String(error.message).split("\n")[0]);
    }
  }

  if (compileFailures.length > 0) {
    fail(
      "@sentropic/design-system-svelte",
      compileFailures.length +
        "/" +
        svelteFiles.length +
        " .svelte file(s) failed to compile:\n    - " +
        compileFailures.join("\n    - "),
    );
    return;
  }

  console.log("OK @sentropic/design-system-svelte: " + svelteFiles.length + " .svelte files preprocessed + compiled");

  // The installed svelte tarball must resolve its rich-text dependency to the
  // candidate local tarball, never to the registry and never to a workspace
  // symlink: resolution (no import — Node cannot parse .svelte) plus a
  // symlink check on the resolved package directory.
  try {
    const resolved = fileURLToPath(await import.meta.resolve("@sentropic/design-system-rich-text", entryUrl));
    const packageDir = resolved.slice(0, resolved.indexOf("design-system-rich-text") + "design-system-rich-text".length);
    if (lstatSync(packageDir, { throwIfNoEntry: false })?.isSymbolicLink()) {
      fail("@sentropic/design-system-svelte", "rich-text resolves to a workspace symlink, not to the installed tarball");
      return;
    }
    const manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
    if (manifest.name !== "@sentropic/design-system-rich-text" || manifest.version !== richTextVersion) {
      fail("@sentropic/design-system-svelte", "rich-text resolved to an unexpected package: " + manifest.name + "@" + manifest.version);
      return;
    }
  } catch (error) {
    fail("@sentropic/design-system-svelte", "rich-text subpath dependency does not resolve: " + String(error.message).split("\n")[0]);
    return;
  }
  console.log("OK @sentropic/design-system-svelte: rich-text resolves to the candidate tarball");

  // CL-1B: the presence-badge subpath resolves through the installed
  // tarball's manifest exports map to its nested entry (never flat, never
  // the barrel). Resolution only — Node cannot parse .svelte, so the
  // compile loop above already covered the file itself.
  try {
    const badgeUrl = await import.meta.resolve("@sentropic/design-system-svelte/presence-badge");
    const badgePath = fileURLToPath(badgeUrl);
    if (!badgePath.endsWith("presence-badge/index.js")) {
      fail("@sentropic/design-system-svelte", "presence-badge subpath resolves to an unexpected file: " + badgePath);
      return;
    }
    if (!badgePath.startsWith(distDir)) {
      fail("@sentropic/design-system-svelte", "presence-badge subpath resolves outside the installed tarball: " + badgePath);
      return;
    }
  } catch (error) {
    fail("@sentropic/design-system-svelte", "presence-badge subpath does not resolve: " + String(error.message).split("\n")[0]);
    return;
  }
  console.log("OK @sentropic/design-system-svelte: presence-badge resolves to the installed tarball");
}

// Actually `import()`s the compiled package (its peer runtime - react,
// vue, or @angular/core - installed fresh alongside it in the throwaway
// project) and inspects every named export the real module graph produced,
// instead of grepping index.js text for a hardcoded list of names. Two
// distinct defect classes are caught this way: (1) a compiled .js file that
// throws on import (syntax fine, runtime broken - e.g. a missing peer
// dependency), since Node's ESM linker fails the whole import loudly if any
// re-exported binding doesn't actually exist upstream; and (2) an export
// that resolves but is undefined, null, or an implausible type.
function assertModuleExports(label, mod, minCount) {
  const keys = Object.keys(mod);
  const missing = (requiredExports[label] ?? []).filter(name => !Object.hasOwn(mod, name));
  if (missing.length) {
    fail(label, "missing public exports: " + missing.join(", "));
    return;
  }
  if (keys.length < minCount) {
    fail(label, "expected at least " + minCount + " named exports, got " + keys.length);
    return;
  }
  const broken = [];
  for (const key of keys) {
    const value = mod[key];
    if (value === undefined || value === null) {
      broken.push(key + " is " + value);
      continue;
    }
    // PascalCase (component) names start uppercase AND contain a lowercase
    // letter, which excludes SCREAMING_SNAKE_CASE constants (e.g.
    // ICON_NAMES, PANEL_STACK_MAX_SECTIONS) that legitimately export numbers
    // or arrays alongside the components in the same index.
    // Symbols are likewise legitimate: the dataviz-vue adapter exposes its
    // store as a Vue InjectionKey (DashboardKey), and an InjectionKey IS a
    // symbol by construction.
    const looksLikeComponent = /^[A-Z]/.test(key) && /[a-z]/.test(key);
    if (
      looksLikeComponent &&
      typeof value !== "function" &&
      typeof value !== "object" &&
      typeof value !== "symbol"
    ) {
      broken.push(key + ' has unexpected type "' + typeof value + '" (expected function, object or symbol)');
    }
  }
  if (broken.length > 0) {
    fail(label, broken.length + " export(s) broken:\n    - " + broken.join("\n    - "));
    return;
  }
  console.log("OK " + label + ": " + keys.length + " named exports imported and type-checked");
}

async function verifyReact() {
  const mod = await import("@sentropic/design-system-react");
  assertModuleExports("@sentropic/design-system-react", mod, minExportCounts["@sentropic/design-system-react"] ?? 0);
}

// Preact: the packed tarball is imported for real beside its two peers, and
// the two screens of the first public release are asserted by name - they are
// the reason the package exists, and a tree that lost them would still match a
// bare export count. The component stylesheet is part of the contract too
// (every page would be unstyled without it), so the subpath export is resolved
// and its content checked, not just listed in the tarball.
async function verifyPreact() {
  const mod = await import("@sentropic/design-system-preact");
  assertModuleExports("@sentropic/design-system-preact", mod, minExportCounts["@sentropic/design-system-preact"] ?? 0);
  for (const name of ["Hero", "ListReportPage", "ObjectPage", "ThemeProvider", "SideNav", "Breadcrumb", "Button", "Badge", "Search", "DataTable"]) {
    if (typeof mod[name] !== "function") {
      fail("@sentropic/design-system-preact", "missing " + name + " export (or not a function)");
    }
  }
  const cssPath = fileURLToPath(import.meta.resolve("@sentropic/design-system-preact/styles.css"));
  const css = readFileSync(cssPath, "utf8");
  for (const selector of [".st-hero {", ".st-lrp__body", ".st-op__kpi-row", ".st-sidenav", ".st-breadcrumb"]) {
    if (!css.includes(selector)) {
      fail("@sentropic/design-system-preact", "styles.css is missing " + selector);
    }
  }
  console.log("OK @sentropic/design-system-preact: entry imported, screens exported, stylesheet subpath resolved");
}

async function verifyVue() {
  const mod = await import("@sentropic/design-system-vue");
  assertModuleExports("@sentropic/design-system-vue", mod, minExportCounts["@sentropic/design-system-vue"] ?? 0);
  for (const subpath of ["vapor", "vapor/diagram-icons", "vapor/bpmn", "diagram-icons", "diagram-render", "bpmn"]) {
    if (!import.meta.resolve(`@sentropic/design-system-vue/${subpath}`).endsWith("/index.js")) {
      throw new Error(`Vue subpath must resolve: ${subpath}`);
    }
  }
}

// Angular ships "partial" (linked) compilation output (compilationMode:
// "partial" in tsconfig.lib.json): a real consumer's build (the Angular CLI
// linker, via webpack/esbuild) fully AOT-compiles it and never touches
// @angular/compiler at runtime. There is no linker in this bare-Node
// harness, so @angular/compiler is preloaded to force Node down the JIT
// fallback path instead. That proves the module graph and export shapes are
// real and resolvable; it does not exercise the actual Angular linker step
// a bundler would run (see the header comment in smoke-pack.mjs).
async function verifyAngular() {
  await import("@angular/compiler");
  const mod = await import("@sentropic/design-system-angular");
  assertModuleExports("@sentropic/design-system-angular", mod, minExportCounts["@sentropic/design-system-angular"] ?? 0);
}

async function verifyGraph() {
  const mod = await import("@sentropic/graph");
  if (typeof mod.buildRenderGraphBuffers !== "function") {
    fail("@sentropic/graph", "missing buildRenderGraphBuffers export (or not a function)");
    return;
  }
  console.log("OK @sentropic/graph: buildRenderGraphBuffers import verified");
  // GD-M2-PROCESSING: the DOM-free computation subpath, imported from the
  // installed tarball (never the workspace source).
  const processing = await import("@sentropic/graph/processing");
  if (typeof processing.computeLayout !== "function") {
    fail("@sentropic/graph/processing", "missing computeLayout export (or not a function)");
    return;
  }
  if (typeof processing.forceFa2Layout !== "function") {
    fail("@sentropic/graph/processing", "missing forceFa2Layout export (or not a function)");
    return;
  }
  console.log("OK @sentropic/graph/processing: computeLayout + forceFa2Layout import verified");
  await verifyGraphWorkerSubpaths();
}

// GD-M2-WORKERS: the worker entry and its client, imported FROM THE INSTALLED
// TARBALL. This is the check the lot is most likely to need: a worker that
// resolves from the workspace and not from the published package is the classic
// way to ship this feature broken, and neither a source test nor a file-list
// check can see it. Three things are verified here and nowhere else:
//   1. both subpaths resolve through the manifest's `exports` and import for
//      real out of a throwaway install with no workspace symlinks;
//   2. `resolveLayoutWorkerUrl()` — which evaluates
//      `new URL("./worker.js", import.meta.url)` inside the installed
//      dist/layout-client.js — points at a file that actually exists in the
//      install, i.e. dist/worker.js really is its sibling;
//   3. the published worker entry COMPUTES: its exported handler is driven with
//      a small request and the answer is checked for shape and length, so a
//      tarball whose worker chunk was emitted empty or unbundled fails here.
// The browser `Worker` constructor itself is NOT exercised: Node has no `Worker`
// global (measured on 22.x), so constructing one is out of reach of this
// harness. What the harness can prove is that the URL the constructor would be
// handed resolves to real published code.
async function verifyGraphWorkerSubpaths() {
  const worker = await import("@sentropic/graph/worker");
  if (typeof worker.handleLayoutRequest !== "function") {
    fail("@sentropic/graph/worker", "missing handleLayoutRequest export (or not a function)");
    return;
  }
  if (typeof worker.installLayoutWorker !== "function") {
    fail("@sentropic/graph/worker", "missing installLayoutWorker export (or not a function)");
    return;
  }
  const answer = worker.handleLayoutRequest({
    snapshotId: "smoke",
    version: 1,
    nodes: [{ id: "a" }, { id: "b" }, { id: "c" }],
    edges: [{ source: "a", target: "b" }, { source: "b", target: "c" }],
    options: { iterations: 4 },
  });
  if (answer === undefined || answer.error !== undefined) {
    fail("@sentropic/graph/worker", "handleLayoutRequest returned " + JSON.stringify(answer));
    return;
  }
  if (!(answer.positions instanceof Float32Array) || answer.positions.length !== 6) {
    fail(
      "@sentropic/graph/worker",
      "handleLayoutRequest positions must be a Float32Array of length 6, got " +
        (answer.positions && answer.positions.constructor && answer.positions.constructor.name) +
        " length " + (answer.positions && answer.positions.length),
    );
    return;
  }
  console.log("OK @sentropic/graph/worker: handleLayoutRequest computed 3 node positions");

  const client = await import("@sentropic/graph/layout-client");
  for (const name of ["createLayoutClient", "requestLayout", "resolveLayoutWorkerUrl"]) {
    if (typeof client[name] !== "function") {
      fail("@sentropic/graph/layout-client", "missing " + name + " export (or not a function)");
      return;
    }
  }
  if (typeof client.WORKER_NODE_THRESHOLD !== "number") {
    fail("@sentropic/graph/layout-client", "WORKER_NODE_THRESHOLD must be a number");
    return;
  }
  let workerUrl;
  try {
    workerUrl = client.resolveLayoutWorkerUrl();
  } catch (error) {
    fail("@sentropic/graph/layout-client", "resolveLayoutWorkerUrl threw: " + error.message);
    return;
  }
  const workerPath = fileURLToPath(workerUrl);
  if (!statSync(workerPath, { throwIfNoEntry: false })?.isFile()) {
    fail(
      "@sentropic/graph/layout-client",
      "resolveLayoutWorkerUrl points at " + workerPath + ", which is not a file in the install",
    );
    return;
  }
  if (!readFileSync(workerPath, "utf8").includes("installLayoutWorker")) {
    fail(
      "@sentropic/graph/layout-client",
      "the resolved worker file does not contain the worker entry's own code",
    );
    return;
  }
  // And the client itself works out of the tarball, through the synchronous
  // fallback this host is bound to take.
  const outcome = await client.createLayoutClient({ dispatch: "sync" }).request({
    snapshotId: "smoke",
    nodes: [{ id: "a" }, { id: "b" }, { id: "c" }],
    edges: [{ source: "a", target: "b" }],
    options: { iterations: 4 },
  });
  if (outcome.status !== "fulfilled" || outcome.positions.length !== 6) {
    fail("@sentropic/graph/layout-client", "sync request returned " + JSON.stringify(outcome.status));
    return;
  }
  console.log(
    "OK @sentropic/graph/layout-client: worker URL resolves to " +
      workerPath.split("/node_modules/").pop() +
      ", sync request fulfilled",
  );
}

// L7b: the public semantic core. Zero runtime dependencies, so the
// throwaway install resolving the tarball alone is the proof: the public
// entry loads and a minimal value round-trips through the package's own
// canonical form (key order is content, never insertion order).
async function verifyDiagramCore() {
  const mod = await import("@sentropic/diagram-core");
  if (typeof mod.canonicalise !== "function") {
    fail("@sentropic/diagram-core", "missing canonicalise export (or not a function)");
    return;
  }
  if (typeof mod.validateDocument !== "function") {
    fail("@sentropic/diagram-core", "missing validateDocument export (or not a function)");
    return;
  }
  let text;
  try {
    text = mod.canonicalise({ b: 1, a: 2 });
  } catch (error) {
    fail("@sentropic/diagram-core", "canonicalise threw: " + String(error && error.message ? error.message : error));
    return;
  }
  if (text !== '{"a":2,"b":1}') {
    fail("@sentropic/diagram-core", "canonicalise did not sort keys: " + JSON.stringify(text));
    return;
  }
  console.log("OK @sentropic/diagram-core: canonicalise + validateDocument import verified");
}

async function verifyRichText() {
  // Both entries resolve for real out of the installed tarball (never the
  // workspace source): the pure entry carries the model without the editor
  // runtime, and the Tiptap-bound entry exposes the factory.
  const root = await import("@sentropic/design-system-rich-text");
  if (typeof root.richTextDocumentsEqual !== "function") {
    fail("@sentropic/design-system-rich-text", "missing richTextDocumentsEqual export (or not a function)");
    return;
  }
  if (!Array.isArray(root.RICH_TEXT_MESSAGE_KEYS)) {
    fail("@sentropic/design-system-rich-text", "missing RICH_TEXT_MESSAGE_KEYS export");
    return;
  }
  if (typeof root.createRichTextEditor === "function") {
    fail("@sentropic/design-system-rich-text", "the pure entry must not export the editor factory (entry split violated)");
    return;
  }
  console.log("OK @sentropic/design-system-rich-text: pure entry imports without the editor runtime");
  const editor = await import("@sentropic/design-system-rich-text/editor");
  if (typeof editor.createRichTextEditor !== "function") {
    fail("@sentropic/design-system-rich-text/editor", "missing createRichTextEditor export (or not a function)");
    return;
  }
  console.log("OK @sentropic/design-system-rich-text/editor: createRichTextEditor import verified");
}

async function verifyCarouselCore() {
  const name = "@sentropic/design-system-carousel-core";
  const mod = await import(name);
  for (const entry of ["createCarousel", "mountCarousel", "slotPose"]) {
    if (typeof mod[entry] !== "function") fail(name, "missing " + entry + " export");
  }
  import.meta.resolve(name + "/styles.css");
}

async function verifyReviewCore() {
  const mod = await import("@sentropic/design-system-review-core");
  for (const name of [
    "groupCommentsIntoThreads",
    "filterThreads",
    "isUnread",
    "layoutPins",
    "createFixtureCommentsAdapter",
    "resolveAuthorshipFromFallback",
    "getCommentStateLabel",
    "encodeAnchor",
    "decodeAnchor",
    "tryEncodeAnchor",
    "createAnchor",
    "createAnchorFromSelection",
    "createAnchorFromElement",
    "createAnchorFromRegion",
    "resolveAnchor",
  ]) {
    if (typeof mod[name] !== "function") {
      fail("@sentropic/design-system-review-core", "missing " + name + " export (or not a function)");
      return;
    }
  }
  if (mod.getCommentStateLabel("closed") !== "Resolved") {
    fail("@sentropic/design-system-review-core", "getCommentStateLabel('closed') must return 'Resolved'");
    return;
  }
  const pins = mod.layoutPins([
    { id: "b", targetY: 20 },
    { id: "a", targetY: 10 },
  ]);
  if (pins.length !== 2 || pins[0].id !== "a" || pins[1].y - pins[0].y < 28) {
    fail("@sentropic/design-system-review-core", "layoutPins failed smoke contract");
    return;
  }
  const sampleAnchor = {
    t: "text",
    q: { exact: "« Résolu — 42 € 🚀 »", prefix: "Note : ", suffix: " fin." },
    pos: { start: 7, end: 27 },
    v: "1",
  };
  const encoded = mod.encodeAnchor(sampleAnchor);
  if (!encoded.startsWith("a1:") || encoded.length > 2048) {
    fail("@sentropic/design-system-review-core", "encodeAnchor produced invalid sectionKey: " + encoded);
    return;
  }
  const decoded = mod.decodeAnchor(encoded);
  if (!decoded || decoded.t !== "text" || decoded.q.exact !== sampleAnchor.q.exact) {
    fail("@sentropic/design-system-review-core", "decodeAnchor failed UTF-8 round-trip");
    return;
  }
  console.log("OK @sentropic/design-system-review-core: DS-1 + DS-2 exports import verified");
}

async function verifyCitationSvelte() {
  const name = "@sentropic/design-system-citation-svelte";
  const { compile } = await import("svelte/compiler");
  const viewer = await import(name);
  for (const key of ["renderSourceHtml", "computeHighlightRects", "registerBodyRenderer"]) {
    if (typeof viewer[key] !== "function") fail(name, "missing " + key);
  }
  for (const file of ["CitedSourceViewer", "bodies/MarkdownBody", "bodies/PdfBody"]) {
    const filename = fileURLToPath(import.meta.resolve(name + "/" + file + ".svelte"));
    compile(readFileSync(filename, "utf8"), { filename, generate: "client" });
  }
}

// DESIGN cited-viewer lot 01a. The full clean-consumer run (tarball installed
// alone into its own project) belongs to scripts/verify-citation-core-consumer.mjs
// and is driven from smoke-pack.mjs — a multi-line fixture cannot live inside a
// single SMOKE_ placeholder. Here: the installed entry imports, exposes exactly
// the 22 functions and 2 constants of lots 01a, 03, 12 and 12b, and the seam
// types are type-only.
async function verifyCitationCore() {
  const name = "@sentropic/design-system-citation-core";
  const mod = await import(name);
  for (const exportName of [
    "buildIntent",
    "buildPageText",
    "citedSourceRefToResolvedCitation",
    "countedFields",
    "createBundleHost",
    "entityProgress",
    "escapeHtml",
    "findCitationInPage",
    "freezeDraft",
    "guardCitations",
    "guardSourcePayload",
    "guardSources",
    "guardValidatorEntity",
    "intentTarget",
    "judgedTarget",
    "nextUnreviewedIndex",
    "normalizeForMatch",
    "projectField",
    "queueOf",
    "renderSourceHtml",
    "serializeLedger",
    "validateIntent",
  ]) {
    if (typeof mod[exportName] !== "function") {
      fail(name, "missing " + exportName + " export (or not a function)");
      return;
    }
  }
  // The two constants of lot 12: the §2.6 action mapping and the closed intent keys.
  if (mod.ONTOLOGY_ACTION_KIND?.ask !== "needs-elicitation" || !Array.isArray(mod.INTENT_KEYS)) {
    fail(name, "missing the ONTOLOGY_ACTION_KIND or INTENT_KEYS constant");
    return;
  }
  const runtime = Object.keys(mod).sort();
  if (runtime.length !== 24) {
    fail(name, "the runtime surface is 22 pure functions and 2 constants, found " + runtime.join(", "));
    return;
  }
  // The upstream contract mirror is type-only: an emitted value here would mean
  // a `const`/`enum` crept into types.ts, i.e. the mirror stopped being a mirror.
  for (const typeOnly of ["CitedSourceRef", "OntologyCitation", "SourcePayload"]) {
    if (typeOnly in mod) {
      fail(name, typeOnly + " is exported as a value; the seam mirror must stay type-only");
      return;
    }
  }
  // One real call, against an offset computed here: a wrong-but-plausible
  // engine (normalized offsets, or a first-word hit) returns a different slice.
  const sentence = "le conseil autorise la dérogation mineure";
  const quote = "dérogation mineure";
  const found = mod.findCitationInPage(sentence, quote);
  if (!found || found.coverage !== 1 || sentence.slice(found.start, found.end) !== quote) {
    fail(name, "findCitationInPage returned " + JSON.stringify(found));
    return;
  }
  console.log("OK " + name + ": 24 pure exports import verified (types stay type-only)");
}

// Actually `import()`s the installed @sentropic/design-system-elements
// tarball (its `dependencies` resolved from the registry in the throwaway
// project — no monorepo, no workspace symlinks) and drives the real
// envelope validator: the catalogue order, the catalogue URI, one clean
// BarChart envelope built from the package's own committed example, and one
// structurally mutated envelope that must be refused with a diagnostic.
// This is the consumer contract: with `ajv` left in devDependencies, the
// import below would die resolving `ajv/dist/2020.js`.
async function verifyElements() {
  const mod = await import("@sentropic/design-system-elements");
  const names = mod.contracts.map((contract) => contract.component);
  const expected = [
    "BarChart",
    "BpmnCanvas",
    "DecisionDossier",
    "TimeSeriesChart",
    "PrecisionRecallChart",
    "ScoreCostChart",
    "RankCurveChart",
    "AcceptanceRateChart",
  ];
  if (JSON.stringify(names) !== JSON.stringify(expected)) {
    fail(
      "@sentropic/design-system-elements",
      "contracts name " + JSON.stringify(names) + ", expected catalogue order " + JSON.stringify(expected),
    );
    return;
  }
  if (mod.CATALOG_ID !== "https://design-system.sent-tech.ca/catalogs/elements/v1/catalog.json") {
    fail("@sentropic/design-system-elements", "CATALOG_ID is " + JSON.stringify(mod.CATALOG_ID));
    return;
  }
  console.log("OK @sentropic/design-system-elements: contracts + CATALOG_ID verified");

  const entryPath = fileURLToPath(await import.meta.resolve("@sentropic/design-system-elements"));
  const packageDir = entryPath.slice(0, entryPath.length - "dist/index.js".length);
  const catalog = JSON.parse(readFileSync(join(packageDir, "catalog.json"), "utf8"));
  const envelopeSchema = JSON.parse(readFileSync(join(packageDir, "envelope.json"), "utf8"));
  const generated = await import(pathToFileURL(join(packageDir, "dist", "generated", "a2ui-common-types.js")).href);
  const validator = mod.createEnvelopeValidator({
    catalog,
    envelopeSchema,
    commonTypes: generated.a2uiCommonTypes,
  });

  const example = JSON.parse(JSON.stringify(mod.contracts[0].example));
  const good = { catalogId: mod.CATALOG_ID, contract: "1.0", mode: "snapshot", root: example };
  const goodDiagnostics = validator.validate(good);
  if (goodDiagnostics.length !== 0) {
    fail(
      "@sentropic/design-system-elements",
      "the committed BarChart example envelope was refused: " + JSON.stringify(goodDiagnostics[0]),
    );
    return;
  }
  const bad = { catalogId: mod.CATALOG_ID, contract: "1.0", mode: "snapshot", root: { ...example, data: "not-an-array" } };
  const badDiagnostics = validator.validate(bad);
  if (badDiagnostics.length === 0) {
    fail("@sentropic/design-system-elements", "a structurally mutated BarChart envelope was accepted without a diagnostic");
    return;
  }
  const [first] = badDiagnostics;
  if (typeof first.code !== "string" || typeof first.path !== "string" || typeof first.message !== "string") {
    fail("@sentropic/design-system-elements", "the refusal diagnostic has no code/path/message shape");
    return;
  }
  console.log("OK @sentropic/design-system-elements: BarChart envelope validates, mutated envelope refused with a diagnostic");

  const diagramSvg = await import("@sentropic/design-system-elements/diagram-svg");
  if (typeof diagramSvg.renderDossierDiagramSvg !== "function") {
    fail("@sentropic/design-system-elements/diagram-svg", "missing renderDossierDiagramSvg export");
    return;
  }
  const renderedDiagram = diagramSvg.renderDossierDiagramSvg({
    id: "smoke-diagram",
    alt: "Smoke diagram",
    scene: {
      documentId: "document:smoke",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@1"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [],
      entities: {
        "entity:group": { id: "entity:group", profile: "generic@1", type: "container", attributes: { name: { kind: "text", value: "Group" } } },
        "entity:child": { id: "entity:child", profile: "generic@1", type: "node", attributes: { name: { kind: "text", value: "Child" } } },
      },
      relations: {
        "relation:group": {
          id: "relation:group",
          profile: "generic@1",
          type: "contains",
          attributes: {},
          endpoints: [{ role: "parent", target: "entity:group" }, { role: "child", target: "entity:child" }],
        },
      },
    },
  });
  if (
    !renderedDiagram.expandedSvg.startsWith("<svg ") ||
    !renderedDiagram.foldedSvg.startsWith("<svg ") ||
    renderedDiagram.foldedSvg === renderedDiagram.expandedSvg ||
    renderedDiagram.title !== "Smoke diagram"
  ) {
    fail("@sentropic/design-system-elements/diagram-svg", "unexpected renderDossierDiagramSvg output");
    return;
  }
  console.log("OK @sentropic/design-system-elements/diagram-svg: renderDossierDiagramSvg verified");
}

async function verifyDatavizCore() {
  const mod = await import("@sentropic/dataviz-core");
  if (typeof mod.validateModel !== "function") {
    fail("@sentropic/dataviz-core", "missing validateModel export (or not a function)");
    return;
  }
  console.log("OK @sentropic/dataviz-core: validateModel import verified");
}

// Same preprocessing + compile check as verifySvelte, but recursive: the
// dataviz-svelte tarball ships its components nested under dist/lib/ and a
// top-level readdir would verify only the barrel. Every shipped .svelte
// file, at any depth, goes through vitePreprocess + svelte/compiler.
async function verifyDatavizSvelte() {
  const { preprocess, compile } = await import("svelte/compiler");
  const { vitePreprocess } = await import("@sveltejs/vite-plugin-svelte");

  const entryUrl = await import.meta.resolve("@sentropic/dataviz-svelte");
  const entryPath = fileURLToPath(entryUrl);
  const distDir = entryPath.replace(/index\.js$/, "");

  const svelteFiles = [];
  const walk = (dir, relative) => {
    for (const entry of readdirSync(dir).sort()) {
      const absolute = join(dir, entry);
      const rel = relative ? relative + "/" + entry : entry;
      if (statSync(absolute).isDirectory()) {
        walk(absolute, rel);
        continue;
      }
      if (entry.endsWith(".svelte")) svelteFiles.push(rel);
    }
  };
  walk(distDir, "");
  if (svelteFiles.length === 0) {
    fail("@sentropic/dataviz-svelte", "no .svelte files found under the installed dist/ - nothing was compiled");
    return;
  }

  const preprocessor = vitePreprocess();
  const compileFailures = [];
  for (const file of svelteFiles) {
    const source = readFileSync(distDir + file, "utf8");
    try {
      const preprocessed = await preprocess(source, preprocessor, { filename: file });
      compile(preprocessed.code, { filename: file, generate: "client" });
    } catch (error) {
      compileFailures.push(file + ": " + String(error.message).split("\n")[0]);
    }
  }
  if (compileFailures.length > 0) {
    fail(
      "@sentropic/dataviz-svelte",
      compileFailures.length +
        "/" +
        svelteFiles.length +
        " .svelte file(s) failed to compile:\n    - " +
        compileFailures.join("\n    - "),
    );
    return;
  }

  console.log("OK @sentropic/dataviz-svelte: " + svelteFiles.length + " .svelte files preprocessed + compiled");
}

async function verifyDatavizReact() {
  const mod = await import("@sentropic/dataviz-react");
  assertModuleExports("@sentropic/dataviz-react", mod, minExportCounts["@sentropic/dataviz-react"] ?? 0);
}

async function verifyDatavizVue() {
  const mod = await import("@sentropic/dataviz-vue");
  assertModuleExports("@sentropic/dataviz-vue", mod, minExportCounts["@sentropic/dataviz-vue"] ?? 0);
}

async function verifyDatavizAngular() {
  await import("@angular/compiler");
  const mod = await import("@sentropic/dataviz-angular");
  assertModuleExports("@sentropic/dataviz-angular", mod, minExportCounts["@sentropic/dataviz-angular"] ?? 0);
}

// DC-2a BF-5: the headless scene/camera/layout package. The public entry loads
// from the installed tarball (its one dependency resolved beside it) and the
// camera contract answers: a 460 x 200 card in a 1280 px figure caps at the
// maximum display scale, readout 100 %.
async function verifyDiagramCanvas() {
  const mod = await import("@sentropic/diagram-canvas");
  for (const name of ["cameraFit", "zoomReadout", "layoutMeasured", "buildScene"]) {
    if (typeof mod[name] !== "function") {
      fail("@sentropic/diagram-canvas", "missing " + name + " export (or not a function)");
      return;
    }
  }
  let readout;
  try {
    const fit = mod.cameraFit({ bounds: { width: 460, height: 200 }, viewWidth: 1280, windowHeight: 720 });
    readout = mod.zoomReadout(fit.zoom, fit.maxZoom);
  } catch (error) {
    fail("@sentropic/diagram-canvas", "cameraFit threw: " + String(error && error.message ? error.message : error));
    return;
  }
  if (readout !== 100) {
    fail("@sentropic/diagram-canvas", "a single card did not fit at readout 100: " + String(readout));
    return;
  }
  const bridge = await import("@sentropic/diagram-canvas/focus-bridge");
  for (const name of ["validateSceneDocument", "layoutScene", "renderProcessTable"]) {
    if (typeof bridge[name] !== "function") {
      fail("@sentropic/diagram-canvas", "focus-bridge missing " + name + " export (or not a function)");
      return;
    }
  }
  if (!bridge.shippedSceneRegistry?.has("process@1") || !Array.isArray(bridge.shippedSceneBindings?.rows)) {
    fail("@sentropic/diagram-canvas", "focus-bridge missing shippedSceneRegistry or shippedSceneBindings");
    return;
  }
  const processDoc = {
    documentId: "document:smoke-process",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["process@1"],
    typeDefinitions: {},
    entities: {
      "entity:a": { id: "entity:a", profile: "process@1", type: "step", attributes: { name: { kind: "text", value: "Start" }, kind: { kind: "enum", value: "start" } } },
      "entity:b": { id: "entity:b", profile: "process@1", type: "step", attributes: { name: { kind: "text", value: "Done" }, kind: { kind: "enum", value: "end" } } },
    },
    relations: {
      "relation:a.b": { id: "relation:a.b", profile: "process@1", type: "transition", endpoints: [{ role: "source", target: "entity:a" }, { role: "target", target: "entity:b" }], attributes: { label: { kind: "text", value: "Go" } } },
    },
    ports: {},
    resources: {},
    extensions: [],
  };
  const diagnostics = bridge.validateSceneDocument(processDoc);
  if (!Array.isArray(diagnostics) || diagnostics.some((d) => d.severity === "error")) {
    fail("@sentropic/diagram-canvas", "focus-bridge validateSceneDocument rejected valid process@1 fixture");
    return;
  }
  const laidOut = bridge.layoutScene({
    document: processDoc,
    registry: bridge.shippedSceneRegistry,
    bindings: bridge.shippedSceneBindings,
    presentation: {
      contractPin: { id: "diagram-presentation", version: "1", contentDigest: "74dadb9c31fff7653ca31692d8db3cfea782baea8d9268a3c20982ea8ab0aeae" },
      entities: {},
      legends: {},
      categoryTokens: [],
    },
    measureLines: ({ text }) => ({ lines: [text], width: text.length * 7, height: 16 }),
    collapsed: [],
    targetWidth: 640,
  });
  if (laidOut.status !== "laid-out") {
    fail("@sentropic/diagram-canvas", "focus-bridge layoutScene refused valid process@1 fixture: " + laidOut.status);
    return;
  }
  const tableHtml = bridge.renderProcessTable(processDoc);
  if (typeof tableHtml !== "string" || !tableHtml.includes("Start") || !tableHtml.includes("Done")) {
    fail("@sentropic/diagram-canvas", "focus-bridge renderProcessTable did not render expected table");
    return;
  }
  const sheet = await import("@sentropic/diagram-canvas/archimate-sheet");
  for (const name of ["routeArchimateSheet", "fitArchimateSheet", "archimateLegibleType", "measureArchimateSheetFrames", "orderArchimateSheet", "orderSheetCells", "allocateTrays", "discoverTrays", "routeCrossings"]) {
    if (typeof sheet[name] !== "function") fail("@sentropic/diagram-canvas", "archimate-sheet missing " + name + " export");
  }
  if (sheet.archimateLegibleType(1).title !== 26 || sheet.archimateLegibleType(1, "legacy").title !== 20) {
    fail("@sentropic/diagram-canvas", "archimate-sheet type presets are unavailable");
  }
  const sparx = await import("@sentropic/diagram-canvas/archimate-sparx");
  for (const name of ["renderArchimateSparxCard", "renderArchimateEdgeSvg", "archimateTextOverflow", "archimateRelationOf"]) {
    if (typeof sparx[name] !== "function") fail("@sentropic/diagram-canvas", "archimate-sparx missing " + name + " export");
  }
  if (typeof sparx.ARCHIMATE_SPARX_GEOMETRY !== "object" || sparx.ARCHIMATE_SPARX_GEOMETRY === null) {
    fail("@sentropic/diagram-canvas", "archimate-sparx missing ARCHIMATE_SPARX_GEOMETRY export");
  }
  console.log("OK @sentropic/diagram-canvas: camera + layout + scene + focus-bridge + archimate-sheet + archimate-sparx imports verified");
}

// E2: the static draw.io/SVG codecs. The public entry loads from the installed
// tarball (its diagram-canvas dependency resolved beside it) and exports an
// empty scene to a well-formed-static mxfile skeleton.
async function verifyDiagramCodecs() {
  const mod = await import("@sentropic/diagram-codecs");
  for (const name of ["toDrawio", "toSvg"]) {
    if (typeof mod[name] !== "function") {
      fail("@sentropic/diagram-codecs", "missing " + name + " export (or not a function)");
      return;
    }
  }
  let xml;
  try {
    xml = mod.toDrawio({ nodes: [], edges: [], labels: [], badges: [], connectorCutouts: [], bounds: { x: 0, y: 0, width: 100, height: 100 } });
  } catch (error) {
    fail("@sentropic/diagram-codecs", "toDrawio threw: " + String(error && error.message ? error.message : error));
    return;
  }
  if (typeof xml !== "string" || !xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>') || !xml.includes("<mxfile") || !xml.includes("</mxfile>")) {
    fail("@sentropic/diagram-codecs", "toDrawio did not produce an mxfile document");
    return;
  }
  console.log("OK @sentropic/diagram-codecs: toDrawio + toSvg import verified");
}

const verifiers = {
  "@sentropic/design-system-tokens": verifyTokens,
  "@sentropic/design-system-themes": verifyThemes,
  "@sentropic/design-system-skills": verifySkills,
  "@sentropic/design-system-svelte": verifySvelte,
  "@sentropic/design-system-react": verifyReact,
  "@sentropic/design-system-preact": verifyPreact,
  "@sentropic/design-system-vue": verifyVue,
  "@sentropic/design-system-angular": verifyAngular,
  "@sentropic/graph": verifyGraph,
  "@sentropic/diagram-core": verifyDiagramCore,
  "@sentropic/diagram-canvas": verifyDiagramCanvas,
  "@sentropic/diagram-codecs": verifyDiagramCodecs,
  "@sentropic/design-system-rich-text": verifyRichText,
  "@sentropic/design-system-review-core": verifyReviewCore,
  "@sentropic/design-system-carousel-core": verifyCarouselCore,
  "@sentropic/design-system-citation-core": verifyCitationCore,
  "@sentropic/design-system-citation-svelte": verifyCitationSvelte,
  "@sentropic/design-system-elements": verifyElements,
  "@sentropic/dataviz-core": verifyDatavizCore,
  "@sentropic/dataviz-svelte": verifyDatavizSvelte,
  "@sentropic/dataviz-react": verifyDatavizReact,
  "@sentropic/dataviz-vue": verifyDatavizVue,
  "@sentropic/dataviz-angular": verifyDatavizAngular,
};

for (const name of targets) {
  const verifier = verifiers[name];
  if (!verifier) {
    fail(name, "no verifier registered for this package - refusing to pass silently");
    continue;
  }
  try {
    await verifier();
  } catch (error) {
    fail(name, "import threw: " + (error && error.stack ? error.stack : String(error)));
  }
}

if (failures.length > 0) {
  console.error("FAILED package smoke checks:");
  for (const failure of failures) {
    console.error("  - " + failure);
  }
  process.exit(1);
}

console.log("Package deep-verification passed (" + targets.size + " package(s))");
