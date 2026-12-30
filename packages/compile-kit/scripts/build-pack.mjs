// Private pack assembler (L1b). Stages the renderer closure under dist/pack
// with stable pack-local names only, rewrites internal chunk imports to
// logical specifiers, emits JCS pack.json plus a per-file hash manifest, and
// enforces the closure guards: closed import set, no React, no hashed chunk
// names, no source maps, no public copies. Deterministic: no timestamps.
//
// The closure holds REAL upstream bytes, never reimplementations:
//   - preact / hooks / jsx-runtime / signals / htm: pinned workspace
//     installs vendored by scripts/vendor-runtime.mjs;
//   - Button, Badge, KpiCard, DataTable: the real
//     @sentropic/design-system-preact build, bundled from the workspace dist;
//   - ScoreCard, createDashboardStore: the real @sentropic/dataviz-preact
//     build, bundled from the workspace dist (the DS specifier stays
//     external so both bundles share one DS module instance);
//   - elements.js plus the hashed Elements browser chunks: the real
//     @sentropic/design-system-elements browser closure built by
//     scripts/build-elements-closure.mjs, copied under stable pack-local
//     names with every relative import rewritten to a logical specifier.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const repo = join(root, "..", "..");
const dist = join(root, "dist");
const packDir = join(dist, "pack");
const runtimeDir = join(dist, ".runtime");
const elementsStage = join(dist, ".elements-upstream");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Curated lazy members of the Elements chunk closure: upstream stem names
// below `chunks/` map to these stable pack-local files and logical
// specifiers (specifier = file name without the extension).
const CURATED_CHUNKS = {
  "bpmn-canvas": "elements-chunk-bpmn-canvas.js",
  "bpmn-mount": "elements-chunk-bpmn-mount.js",
  "focus-renderer": "elements-chunk-focus-renderer.js",
  entropic: "elements-chunk-theme-entropic.js",
  forge: "elements-chunk-theme-forge.js",
};

const UPSTREAM = ["preact.js", "preact-hooks.js", "jsx-runtime.js", "signals-core.js", "signals.js", "htm.js"];

const ALLOWED_BARE = new Set([
  "preact",
  "preact/hooks",
  "preact/jsx-runtime",
  "htm",
  "@preact/signals",
  "@preact/signals-core",
  "@sentropic/design-system-preact",
]);

function fail(message) {
  console.error(`pack guard: ${message}`);
  process.exit(1);
}

const { PACK_JSON } = await import("../dist/kit-identity.js");

function canonicalJson(value) {
  const sorted = (node) => {
    if (Array.isArray(node)) return node.map(sorted);
    if (node !== null && typeof node === "object") {
      return Object.fromEntries(Object.keys(node).sort().map((key) => [key, sorted(node[key])]));
    }
    return node;
  };
  return Buffer.from(JSON.stringify(sorted(value)), "utf8");
}

// --- 1. Build the upstream workspace inputs the pack bundles. ---------------

function tscBuild(packageDir) {
  execFileSync(process.execPath, [join(repo, "node_modules", "typescript", "bin", "tsc"), "-p", join(packageDir, "tsconfig.json")], {
    cwd: root,
    stdio: "inherit",
  });
}

// components-preact resolves @sentropic/design-system-themes to the workspace
// package (not a registry copy), whose dist and its tokens dependency a plain
// `npm ci` does not build.
tscBuild(join(repo, "packages", "tokens"));
tscBuild(join(repo, "packages", "themes"));
// The Preact project also type-checks the optional Studio entry. Its Graph
// subpaths need tsup declarations even though the kit only bundles core controls.
execFileSync("npm", ["run", "build", "-w", "@sentropic/design-system-citation-core"], { cwd: repo, stdio: "inherit" });
execFileSync("npm", ["run", "build", "-w", "@sentropic/graph"], { cwd: repo, stdio: "inherit" });
// Its diagram figure types against Diagram Canvas, which builds on Diagram Core.
tscBuild(join(repo, "packages", "diagram-core"));
tscBuild(join(repo, "packages", "diagram-canvas"));
tscBuild(join(repo, "packages", "components-preact"));
tscBuild(join(repo, "packages", "dataviz-core"));
tscBuild(join(repo, "packages", "dataviz-preact"));

execFileSync(process.execPath, [join(root, "scripts", "build-elements-closure.mjs")], { cwd: root, stdio: "inherit" });

// --- 2. Bundle the real DS and dataviz builds into single pack modules. -----

const { buildSync } = await import("esbuild");

const entriesDir = join(dist, ".pack-entries");
mkdirSync(entriesDir, { recursive: true });

const dsDist = join(repo, "packages", "components-preact", "dist");
const dvDist = join(repo, "packages", "dataviz-preact", "dist");
const dsEntry = join(entriesDir, "entry-ds.js");
const dvEntry = join(entriesDir, "entry-dataviz.js");
writeFileSync(
  dsEntry,
  [
    `export { Button } from ${JSON.stringify(join(dsDist, "Button.js"))};`,
    `export { Badge } from ${JSON.stringify(join(dsDist, "Badge.js"))};`,
    `export { KpiCard } from ${JSON.stringify(join(dsDist, "KpiCard.js"))};`,
    `export { DataTable } from ${JSON.stringify(join(dsDist, "DataTable.js"))};`,
    "",
  ].join("\n"),
);
writeFileSync(
  dvEntry,
  [
    `export { ScoreCard } from ${JSON.stringify(join(dvDist, "lib", "ScoreCard.js"))};`,
    `export { createDashboardStore } from ${JSON.stringify(join(dvDist, "adapter.js"))};`,
    "",
  ].join("\n"),
);

const DS_EXTERNALS = ["preact", "preact/hooks", "preact/jsx-runtime", "@preact/signals", "@preact/signals-core"];
const DV_EXTERNALS = [...DS_EXTERNALS, "@sentropic/design-system-preact"];

function bundleReal(entry, externals, label) {
  const out = buildSync({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "browser",
    // Resolve conditional development helpers to their production entries.
    conditions: ["production"],
    target: "es2022",
    jsx: "automatic",
    jsxImportSource: "preact",
    external: externals,
    sourcemap: false,
    write: false,
    logLevel: "warning",
  });
  if (out.outputFiles === undefined || out.outputFiles.length !== 1 || out.outputFiles[0] === undefined) {
    fail(`${label} bundle produced no output`);
  }
  const text = out.outputFiles[0].text.replace(/\/\/# sourceMappingURL=.*$/gm, "").trimEnd() + "\n";
  const code = text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\n)\s*\/\/[^\n]*/g, "$1");
  if (/(["'`])\.\.?\//.test(code)) fail(`${label} bundle keeps a relative specifier`);
  return text;
}

const dsBundled = bundleReal(dsEntry, DS_EXTERNALS, "ds-preact");
const dvBundled = bundleReal(dvEntry, DV_EXTERNALS, "dataviz-preact");

// --- 3. Map the real Elements closure to stable pack-local specifiers. ------

const upstreamChunksDir = join(elementsStage, "chunks");
if (!existsSync(join(elementsStage, "elements.js")) || !existsSync(upstreamChunksDir)) {
  fail("elements closure missing: expected elements.js plus chunks/ in the staged closure");
}
const upstreamChunks = readdirSync(upstreamChunksDir).filter((file) => file.endsWith(".js")).sort();
if (upstreamChunks.length === 0) fail("elements closure has no chunks");

/** Upstream `stem-hash.js` split; every chunk must carry exactly one hash run. */
function splitChunk(file) {
  const match = /^(.+)-([A-Za-z0-9_-]{8})\.js$/.exec(file);
  if (match === null) fail(`elements chunk without a hashed name: ${file}`);
  return { stem: match[1], hash: match[2] };
}

const chunkFiles = new Map(); // upstream file -> { stable, logical }
const seenStable = new Set();
function claimStable(upstream, stable) {
  // Deterministic disambiguation for stems that collide once lowercased
  // (upstream chunks arrive sorted, so the suffixes are stable).
  let candidate = stable;
  let attempt = 1;
  while (seenStable.has(candidate)) {
    attempt += 1;
    candidate = stable.replace(/\.js$/, `-${String(attempt)}.js`);
  }
  seenStable.add(candidate);
  const logical = candidate.replace(/\.js$/, "");
  ALLOWED_BARE.add(logical);
  chunkFiles.set(upstream, { stable: candidate, logical });
}

for (const file of upstreamChunks) {
  const { stem } = splitChunk(file);
  if (Object.hasOwn(CURATED_CHUNKS, stem)) continue;
  claimStable(file, `elements-lib-${stem.toLowerCase()}.js`);
}
for (const file of upstreamChunks) {
  const { stem } = splitChunk(file);
  if (Object.hasOwn(CURATED_CHUNKS, stem)) claimStable(file, CURATED_CHUNKS[stem]);
}
const missing = Object.keys(CURATED_CHUNKS).filter((stem) => ![...chunkFiles].some(([, entry]) => entry.stable === CURATED_CHUNKS[stem]));
if (missing.length > 0) fail(`elements closure misses curated chunks: ${missing.join(",")}`);

/** Rewrite every relative module reference to its logical specifier. The
 * closure is flattened to the pack top level, so a parent reference to the
 * entry (`../elements.js`) resolves to the entry logical specifier. */
function rewriteChunkRefs(source, owner) {
  const logicalFor = (target) => {
    const base = target.split("/").pop();
    if (base === "elements.js") return "dist/browser/elements.js";
    const hit = chunkFiles.get(base);
    if (hit === undefined) fail(`${owner} references unmapped chunk ${target}`);
    return hit.logical;
  };
  let out = source
    .replace(/import\(\s*`\.\.?\/([^`]+)`\s*\)/g, (_, target) => `import("${logicalFor(target)}")`)
    .replace(/import\(\s*(["'])\.\.?\/([^"']+)\1\s*\)/g, (_, __, target) => `import("${logicalFor(target)}")`)
    .replace(/(from\s*)(["'])\.\.?\/([^"']+)\2/g, (_, head, __, target) => `${head}"${logicalFor(target)}"`)
    .replace(/(import\s*)(["'])\.\.?\/([^"']+)\2/g, (_, head, __, target) => `${head}"${logicalFor(target)}"`);
  const code = out
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\n)\s*\/\/[^\n]*/g, "$1");
  if (/(["'`])\.\.?\//.test(code)) fail(`${owner} keeps a relative specifier`);
  return out;
}

const stagedChunks = new Map();
for (const [upstream, { stable }] of [...chunkFiles].sort(([, a], [, b]) => (a.stable < b.stable ? -1 : 1))) {
  const source = readFileSync(join(upstreamChunksDir, upstream), "utf8");
  stagedChunks.set(stable, Buffer.from(rewriteChunkRefs(source, upstream).trimEnd() + "\n", "utf8"));
}
const entrySource = readFileSync(join(elementsStage, "elements.js"), "utf8");
const stagedEntry = Buffer.from(rewriteChunkRefs(entrySource, "elements.js").trimEnd() + "\n", "utf8");

// --- 4. Stage every file, guard the closure, emit the manifest. --------------

function guardModule(path, source) {
  // Comments name forbidden specifiers to document the guard itself; scan
  // code only.
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\n)\s*\/\/[^\n]*/g, "$1");
  if (/from\s+["']react["']|require\(\s*["']react["']|from\s+["']react-dom["']/.test(code)) {
    fail(`${path} imports React; React stays out of the runtime graph`);
  }
  if (/preact\/compat/.test(code)) fail(`${path} imports preact/compat`);
  if (/sourceMappingURL=/.test(code)) fail(`${path} carries a source map comment`);
  if (/\.map["']?\s*$/.test(code)) fail(`${path} references a map file`);
  const bare = [...code.matchAll(/import\s+(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/g)].map((m) => m[1]);
  const dynamic = [...code.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]);
  for (const specifier of [...bare, ...dynamic]) {
    if (specifier.startsWith(".") || specifier.startsWith("/") || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(specifier)) {
      fail(`${path} uses non-logical specifier ${specifier}`);
    }
    if (!ALLOWED_BARE.has(specifier)) fail(`${path} imports unmapped specifier ${specifier}`);
  }
  // The section header and license for Lucide's fold-vertical.js match the
  // hash pattern. Scan code as in the private pack tests, preserving notices.
  if (/[-.]([0-9a-f]{6,}|[0-9a-z]{8,})\.js/.test(code)) fail(`${path} references a hashed chunk name`);
}

mkdirSync(packDir, { recursive: true });

const staged = new Map();
for (const file of UPSTREAM) {
  // Build normalization: upstream ESM ships a map pointer comment for a map
  // file the private pack never carries. Strip it so staged bytes never
  // reference an absent sidecar; the manifest hashes the staged bytes.
  const bytes = readFileSync(join(runtimeDir, file));
  const text = bytes.toString("utf8").replace(/\/\/# sourceMappingURL=.*$/gm, "").trimEnd() + "\n";
  staged.set(file, Buffer.from(text, "utf8"));
  guardModule(file, text);
}
for (const [file, text] of [["ds-preact.js", dsBundled], ["dataviz-preact.js", dvBundled]]) {
  guardModule(file, text);
  staged.set(file, Buffer.from(text, "utf8"));
}
staged.set("elements.js", stagedEntry);
guardModule("elements.js", stagedEntry.toString("utf8"));
for (const [stable, content] of stagedChunks) {
  staged.set(stable, content);
  guardModule(stable, content.toString("utf8"));
}

for (const name of ["pack.css", "theme.css", "notices.txt"]) {
  staged.set(name, readFileSync(join(root, "pack-assets", name)));
}
// Class styles vendored verbatim from the DS React stylesheet into the
// private closure (stable name, hashed by the manifest like every file).
staged.set("ds-styles.css", readFileSync(join(root, "..", "components-react", "src", "styles.css")));

const packJsonBytes = canonicalJson(PACK_JSON);
staged.set("pack.json", packJsonBytes);

const manifestFiles = [...staged.entries()]
  .map(([path, content]) => ({ bytes: content.length, path, sha256: sha256(content) }))
  .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

const generatedChunkImports = {};
for (const [upstream, { stable, logical }] of chunkFiles) {
  generatedChunkImports[logical] = stable;
  generatedChunkImports[`dist/browser/chunks/${upstream}`] = stable;
}
const fullImports = { ...PACK_JSON.imports, ...generatedChunkImports };
const manifestBytes = canonicalJson({ files: manifestFiles, imports: fullImports, pack: PACK_JSON });
staged.set("pack-manifest.json", manifestBytes);

// Drop stale compiler outputs and archives the pack never stages.
for (const file of readdirSync(packDir)) {
  if (!staged.has(file)) {
    rmSync(join(packDir, file));
    console.log(`pack dropped stale file ${file}`);
  }
}
for (const file of readdirSync(packDir)) {
  if (file.endsWith(".map") || file.endsWith(".tgz")) fail(`public-unsafe artifact in pack: ${file}`);
}

for (const [path, content] of staged) {
  writeFileSync(join(packDir, path), content);
}

const leftover = readdirSync(packDir).sort();
const expected = [...staged.keys()].sort();
if (JSON.stringify(leftover) !== JSON.stringify(expected)) {
  fail(`unexpected pack contents: ${leftover.join(",")}`);
}

console.log(`pack staged ${String(staged.size)} files under dist/pack`);
