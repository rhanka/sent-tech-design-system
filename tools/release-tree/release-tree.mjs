// The DS shared-library release tree (3D framing lot R0a, design.md §13.3):
// the build step that turns built package dists into the immutable, versioned
// tree a "pseudo-CDN" serves, the per-version manifest with SRI integrity
// values for every file, the tree index, and the checker that fails on any
// mismatch.
//
//   <out>/ds/<package>/<exact version>/<file>      e.g. ds/elements/0.25.0/elements.js
//   <out>/ds/<package>/<exact version>/manifest.json
//   <out>/ds/index.json                            the only mutable file
//
// Rules carried from §13.3: a published path never changes and is never
// deleted (write-once — rebuilding over a published version fails); exact
// versions only, no `latest`, no range, no alias; every file carries sha384
// and sha256 integrity values in SRI form; the manifest records the chunk
// graph (static and lazy edges) so the loader helper can separate the eager
// closure from the lazy chunks that belong only in the import map's
// integrity section.
//
// Node only, zero dependency, zero Python. Hosting is NOT decided (R0b, in
// co-design with cluster mesh): this builds and verifies the tree locally.

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";

const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/**
 * The short tree name of a package (§13.3): the bare name without its scope,
 * with the DS packages' `design-system-` prefix dropped
 * (`@sentropic/design-system-elements` → `elements`, `@sentropic/graph` →
 * `graph`). Pure function of the name, so a page can derive a package's tree
 * path from its manifest name alone.
 */
export function shortTreeName(name) {
  const bare = name.startsWith("@") ? name.slice(name.indexOf("/") + 1) : name;
  return bare.startsWith("design-system-") ? bare.slice("design-system-".length) : bare;
}

/** sha384 integrity of bytes, in the `sha384-<base64>` SRI form (§13.3). */
export function sha384Integrity(bytes) {
  return `sha384-${createHash("sha384").update(bytes).digest("base64")}`;
}

/** sha256 integrity of bytes, in the `sha256-<base64>` SRI form. */
export function sha256Integrity(bytes) {
  return `sha256-${createHash("sha256").update(bytes).digest("base64")}`;
}

function walkFiles(dir, prefix = "") {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...walkFiles(join(dir, entry.name), rel));
    else if (entry.isFile()) files.push(rel);
  }
  return files;
}

/** Read one version directory's manifest.json. */
export function readManifest(versionDir) {
  return JSON.parse(readFileSync(join(versionDir, "manifest.json"), "utf8"));
}

/**
 * The static and lazy import edges of one built ES module, read from its
 * source text. A tripwire, not a parser: it covers the forms the DS builds
 * emit (`import "…"`, `import … from "…"`, `export … from "…"`,
 * `import("…")`); anything else is a build defect the loader tests catch.
 * Only relative specifiers are edges inside the tree; bare specifiers are
 * recorded under `external` so a chunk that still needs a bare import is
 * visible in the manifest instead of silently unresolved.
 */
export function chunkEdges(code) {
  const imports = new Set();
  const lazy = new Set();
  const external = new Set();
  const record = (spec, bucket) => {
    if (spec.startsWith(".")) bucket.add(spec.replace(/^\.\//, ""));
    else external.add(spec);
  };
  for (const match of code.matchAll(/(?:import|export)\s+(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/g)) {
    record(match[1], imports);
  }
  for (const match of code.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) {
    record(match[1], lazy);
  }
  return {
    imports: [...imports].sort(),
    lazy: [...lazy].sort(),
    external: [...external].sort(),
  };
}

/** The transitive closure of `start` over `edges`, following `field`. */
function closure(start, chunks, field) {
  const seen = new Set();
  const queue = [...start];
  while (queue.length > 0) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);
    const chunk = chunks[name];
    if (chunk !== undefined) queue.push(...chunk[field]);
  }
  return [...seen].sort();
}

/**
 * Build the release tree of one or more packages.
 *
 * Each spec: { name, version, root, entry?, license? } — `root` is the built
 * directory whose files are published (every file, recursively), `entry` the
 * module a page loads first (default "index.js"). The package's short tree
 * name is the manifest name without its scope (`@sentropic/x` → `x`).
 *
 * Options: { outDir } — the tree root; `ds/` is created under it.
 *
 * Returns { outDir, packages: [{ name, version, dir, manifest }] }.
 */
export function buildReleaseTree(specs, { outDir }) {
  const dsDir = join(outDir, "ds");
  const packages = [];
  for (const spec of specs) {
    if (typeof spec.name !== "string" || spec.name.length === 0) {
      throw new Error("release tree: every spec needs a package name");
    }
    if (!EXACT_VERSION.test(spec.version ?? "")) {
      throw new Error(
        `release tree: ${spec.name} must pin an exact version (no latest, no range, no alias), got ${JSON.stringify(spec.version)}`,
      );
    }
    if (!existsSync(spec.root)) {
      throw new Error(`release tree: ${spec.name} build root does not exist: ${spec.root}`);
    }
    // The package's short tree name (§13.3: /ds/elements/0.25.0/elements.js).
    // `@sentropic/design-system-elements` → `elements`; the `design-system-`
    // prefix of the scoped DS packages is dropped, other scopes keep their
    // full bare name. A spec may override it with `treeName`.
    const short = spec.treeName ?? shortTreeName(spec.name);
    const versionDir = join(dsDir, short, spec.version);
    if (existsSync(versionDir)) {
      throw new Error(
        `release tree: ${spec.name}@${spec.version} is already published at ${versionDir} — a published path is write-once; a fix is a new version`,
      );
    }
    const entry = spec.entry ?? "index.js";
    const files = walkFiles(spec.root).filter((rel) => rel !== "manifest.json");
    if (!files.includes(entry)) {
      throw new Error(`release tree: ${spec.name}@${spec.version} entry ${entry} is not in ${spec.root}`);
    }

    const manifestFiles = {};
    const chunks = {};
    for (const rel of files) {
      const bytes = readFileSync(join(spec.root, rel));
      manifestFiles[rel] = {
        bytes: bytes.length,
        gzip: gzipSync(bytes, { level: 9 }).length,
        integrity: sha384Integrity(bytes),
        sha256: sha256Integrity(bytes),
      };
      if (rel.endsWith(".js") || rel.endsWith(".mjs")) {
        chunks[rel] = chunkEdges(bytes.toString("utf8"));
      }
    }

    // The chunk graph over the tree's own files: the eager closure is what a
    // page pays at start, the lazy closure is what only the import map's
    // integrity section lists (§13.3 rule 3a).
    const treeChunks = {};
    for (const [rel, edges] of Object.entries(chunks)) {
      treeChunks[rel] = {
        imports: edges.imports.filter((spec2) => manifestFiles[spec2] !== undefined),
        lazy: edges.lazy.filter((spec2) => manifestFiles[spec2] !== undefined),
        external: edges.external,
      };
    }
    const eager = closure([entry], treeChunks, "imports");
    const lazy = closure(eager, treeChunks, "lazy").filter((rel) => !eager.includes(rel));

    const manifest = {
      name: spec.name,
      version: spec.version,
      entry,
      license: spec.license ?? null,
      files: manifestFiles,
      chunks: treeChunks,
      eager,
      lazy,
    };

    mkdirSync(versionDir, { recursive: true });
    for (const rel of files) {
      const target = join(versionDir, rel);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, readFileSync(join(spec.root, rel)));
    }
    writeFileSync(join(versionDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    packages.push({ name: spec.name, version: spec.version, dir: versionDir, manifest });
  }

  // index.json: the only mutable file of the tree (§13.3). It lists every
  // published version; publishing appends, it never rewrites a version dir.
  const indexPath = join(dsDir, "index.json");
  const index = existsSync(indexPath)
    ? JSON.parse(readFileSync(indexPath, "utf8"))
    : { packages: {} };
  for (const p of packages) {
    const versions = index.packages[p.name] ?? [];
    if (!versions.includes(p.version)) versions.push(p.version);
    versions.sort();
    index.packages[p.name] = versions;
  }
  mkdirSync(dsDir, { recursive: true });
  writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);

  return { outDir, dsDir, packages };
}

/**
 * Verify a release tree against its manifests. Returns the list of problems
 * (empty when the tree is sound): every listed file present with matching
 * bytes/gzip/integrity, no unlisted file, no missing version directory, and
 * an index that agrees with the directories on disk.
 */
export function checkReleaseTree(outDir) {
  const problems = [];
  const dsDir = join(outDir, "ds");
  if (!existsSync(dsDir)) return [`release tree: no ds/ directory under ${outDir}`];

  const indexPath = join(dsDir, "index.json");
  const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")) : { packages: {} };

  for (const short of readdirSync(dsDir, { withFileTypes: true })) {
    if (!short.isDirectory()) continue;
    for (const version of readdirSync(join(dsDir, short.name), { withFileTypes: true })) {
      if (!version.isDirectory()) continue;
      const versionDir = join(dsDir, short.name, version.name);
      const manifestPath = join(versionDir, "manifest.json");
      if (!existsSync(manifestPath)) {
        problems.push(`${short.name}@${version.name}: missing manifest.json`);
        continue;
      }
      const manifest = readManifest(versionDir);
      const listed = new Set(Object.keys(manifest.files));
      for (const rel of walkFiles(versionDir)) {
        if (rel === "manifest.json") continue;
        if (!listed.has(rel)) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} is on disk but not in the manifest`);
          continue;
        }
        const bytes = readFileSync(join(versionDir, rel));
        const record = manifest.files[rel];
        if (record.bytes !== bytes.length) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} size mismatch (manifest ${record.bytes}, disk ${bytes.length})`);
        }
        if (record.integrity !== sha384Integrity(bytes)) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} sha384 integrity mismatch`);
        }
        if (record.sha256 !== sha256Integrity(bytes)) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} sha256 integrity mismatch`);
        }
        if (record.gzip !== gzipSync(bytes, { level: 9 }).length) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} gzip size mismatch`);
        }
      }
      for (const rel of listed) {
        if (!existsSync(join(versionDir, rel))) {
          problems.push(`${manifest.name}@${manifest.version}: ${rel} is listed in the manifest but missing on disk`);
        }
      }
      const indexed = index.packages[manifest.name] ?? [];
      if (!indexed.includes(manifest.version)) {
        problems.push(`${manifest.name}@${manifest.version}: published on disk but absent from ds/index.json`);
      }
    }
  }
  for (const [name, versions] of Object.entries(index.packages)) {
    const short = shortTreeName(name);
    for (const version of versions) {
      if (!existsSync(join(dsDir, short, version, "manifest.json"))) {
        problems.push(`${name}@${version}: listed in ds/index.json but no version directory on disk`);
      }
    }
  }
  return problems;
}

/** CLI: node tools/release-tree/release-tree.mjs check <outDir> */
if (process.argv[1] !== undefined && import.meta.url === `file://${process.argv[1]}`) {
  const [command, outDir] = process.argv.slice(2);
  if (command === "check" && outDir !== undefined) {
    const problems = checkReleaseTree(outDir);
    if (problems.length > 0) {
      console.error(problems.join("\n"));
      process.exit(1);
    }
    console.log(`release tree OK: ${outDir}`);
  } else {
    console.error("usage: node tools/release-tree/release-tree.mjs check <outDir>");
    process.exit(2);
  }
}
