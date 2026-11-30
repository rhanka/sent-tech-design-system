// Private pack assembler (L1b). Stages the renderer closure under dist/pack
// with stable pack-local names only, rewrites internal chunk imports to
// logical specifiers, emits JCS pack.json plus a per-file hash manifest, and
// enforces the closure guards: closed import set, no React, no hashed chunk
// names, no source maps, no public copies. Deterministic: no timestamps.

import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const dist = join(root, "dist");
const packDir = join(dist, "pack");
const runtimeDir = join(dist, ".runtime");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const INTERNAL_REWRITE = [
  ["./elements-chunk-core.js", "pack-elements-core"],
  ["./elements-chunk-dossier.js", "pack-elements-dossier"],
  ["./elements-chunk-bpmn.js", "pack-elements-bpmn"],
];

const CHUNK_SOURCES = {
  "dist/browser/chunks/bpmn.js": "elements-chunk-bpmn.js",
  "dist/browser/chunks/core.js": "elements-chunk-core.js",
  "dist/browser/chunks/dossier.js": "elements-chunk-dossier.js",
  "dist/browser/elements.js": "elements.js",
};

const UPSTREAM = ["preact.js", "preact-hooks.js", "signals-core.js", "signals.js", "htm.js"];
const FACADE = [
  "ds-preact.js",
  "dataviz-preact.js",
  "elements.js",
  "elements-chunk-core.js",
  "elements-chunk-dossier.js",
  "elements-chunk-bpmn.js",
];

const ALLOWED_BARE = new Set([
  "preact",
  "preact/hooks",
  "htm",
  "@preact/signals",
  "@preact/signals-core",
  "pack-elements-core",
  "pack-elements-dossier",
  "pack-elements-bpmn",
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

function rewriteInternals(source) {
  let out = source;
  for (const [relative, logical] of INTERNAL_REWRITE) {
    out = out.split(`"${relative}"`).join(`"${logical}"`);
    out = out.split(`'${relative}'`).join(`'${logical}'`);
  }
  return out;
}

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
  if (/[-.]([0-9a-f]{6,}|[0-9a-z]{8})\.js/.test(source)) fail(`${path} references a hashed chunk name`);
}

mkdirSync(packDir, { recursive: true });

// The pack closure is frame-only bytes: drop compiler sidecars (maps,
// declarations) so only stable runtime files ship.
for (const file of readdirSync(packDir)) {
  if (file.endsWith(".map") || file.endsWith(".d.ts") || file.endsWith(".tsbuildinfo")) {
    const { rmSync } = await import("node:fs");
    rmSync(join(packDir, file));
  }
}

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
for (const file of FACADE) {
  const compiled = readFileSync(join(dist, "pack", file), "utf8");
  const rewritten = rewriteInternals(compiled).replace(/\/\/# sourceMappingURL=.*$/gm, "").trimEnd() + "\n";
  guardModule(file, rewritten);
  staged.set(file, Buffer.from(rewritten, "utf8"));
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

const fullImports = {
  ...PACK_JSON.imports,
  ...CHUNK_SOURCES,
  "pack-elements-bpmn": "elements-chunk-bpmn.js",
  "pack-elements-core": "elements-chunk-core.js",
  "pack-elements-dossier": "elements-chunk-dossier.js",
};
const manifestBytes = canonicalJson({ files: manifestFiles, imports: fullImports, pack: PACK_JSON });
staged.set("pack-manifest.json", manifestBytes);

for (const [path, content] of staged) {
  writeFileSync(join(packDir, path), content);
}

// Remove stray maps or archives the compiler may have emitted beside the pack.
for (const file of readdirSync(packDir)) {
  if (file.endsWith(".map") || file.endsWith(".tgz")) fail(`public-unsafe artifact in pack: ${file}`);
}

const leftover = readdirSync(packDir).sort();
const expected = [...staged.keys()].sort();
if (JSON.stringify(leftover) !== JSON.stringify(expected)) {
  fail(`unexpected pack contents: ${leftover.join(",")}`);
}

console.log(`pack staged ${String(staged.size)} files under dist/pack`);
