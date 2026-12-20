// The DS loader helper (3D framing lot R0a, design.md §13.3 rules 3, 3a, 3b
// and 7): a build-time Node helper that turns "these packages at these
// versions" into the tags a linked page carries — about 1 KiB instead of the
// libraries themselves.
//
//   - Eager files (the entry closure a page pays at start): <script
//     type="module"> and <link rel="stylesheet"> tags, each with its sha384
//     integrity value from the release manifest, plus <link
//     rel="modulepreload"> for the entry's static imports (eager files only).
//   - Lazy chunks (the whole 3D module, later): listed ONLY in the
//     `integrity` section of ONE inline <script type="importmap">. Nothing is
//     fetched until `import()` runs. NO <link rel="modulepreload"> for a lazy
//     chunk is ever written (§13.3 rule 3a): a static preload would download
//     the engine on every page. At trigger time the runtime loader verifies
//     each lazy chunk itself before importing (awaited modulepreload links
//     carrying the integrity value), because a browser that does not know
//     import-map integrity ignores that section silently — fail closed.
//   - The import map is an inline script: the helper returns the sha256 CSP
//     hash of its exact bytes, which must appear in the page's script-src
//     (§13.3 rule 3b).
//
// Hosts never write an integrity value by hand (§13.3 rule 7). Node only,
// zero dependency, zero Python. Hosting is not decided (R0b): `base` is the
// path prefix the serving owner will mount the tree under.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readManifest, shortTreeName } from "./release-tree.mjs";

/** The CSP hash source of one inline script's exact bytes (§13.3 rule 3b). */
export function cspHash(text) {
  return `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
}

function versionDirOf(outDir, name, version) {
  return join(outDir, "ds", shortTreeName(name), version);
}

function readVersionManifest(outDir, name, version) {
  const dir = versionDirOf(outDir, name, version);
  const manifestPath = join(dir, "manifest.json");
  if (!existsSync(manifestPath)) {
    throw new Error(
      `loader helper: ${name}@${version} is not published under ${join(outDir, "ds")} (no manifest) — pin an exact published version`,
    );
  }
  return { dir, manifest: readManifest(dir) };
}

/**
 * Render the loader tags of one linked page.
 *
 * Options:
 *   base        — the URL prefix the tree is served under (e.g. "/ds").
 *   packages    — [{ name, version }] pinned exactly; each contributes its
 *                 entry <script> and its eager modulepreloads.
 *   styles      — optional [{ name, version, file }] stylesheet links.
 *   crossOrigin — when true (the host is another origin), every tag carries
 *                 crossorigin="anonymous" (integrity on cross-origin files
 *                 requires CORS, §13.3 rule 3).
 *
 * Returns { html, cspScriptHashes } — `html` the tags to paste in the page,
 * `cspScriptHashes` the space-separated CSP hash sources of the inline
 * scripts (the import map) for the page's script-src.
 */
export function renderLoaderTags(outDir, { base, packages, styles = [], crossOrigin = false }) {
  if (typeof base !== "string" || base.length === 0) {
    throw new Error("loader helper: a base path is required (where the tree will be served)");
  }
  const prefix = base.endsWith("/") ? base.slice(0, -1) : base;
  const cors = crossOrigin ? ' crossorigin="anonymous"' : "";
  const tags = [];
  const importMap = { imports: {}, integrity: {} };

  for (const pin of packages) {
    const { manifest } = readVersionManifest(outDir, pin.name, pin.version);
    const pkgBase = `${prefix}/${shortTreeName(pin.name)}/${pin.version}`;
    const entryUrl = `${pkgBase}/${manifest.entry}`;
    const entry = manifest.files[manifest.entry];
    tags.push(`<script type="module" src="${entryUrl}" integrity="${entry.integrity}"${cors}></script>`);
    // Eager static imports only: a modulepreload of an eager file is page
    // weight the page already pays; a modulepreload of a LAZY chunk would
    // download it on every page (§13.3 rule 3a) and is never written.
    for (const rel of manifest.eager) {
      if (rel === manifest.entry) continue;
      if (!rel.endsWith(".js") && !rel.endsWith(".mjs")) continue;
      const file = manifest.files[rel];
      if (file === undefined) continue;
      tags.push(`<link rel="modulepreload" href="${pkgBase}/${rel}" integrity="${file.integrity}"${cors}>`);
    }
    // Lazy chunks: import map entries + integrity section, nothing else.
    for (const rel of manifest.lazy) {
      const file = manifest.files[rel];
      if (file === undefined) continue;
      const url = `${pkgBase}/${rel}`;
      importMap.imports[url] = url;
      importMap.integrity[url] = file.integrity;
    }
  }

  for (const style of styles) {
    const { manifest } = readVersionManifest(outDir, style.name, style.version);
    const file = manifest.files[style.file];
    if (file === undefined) {
      throw new Error(`loader helper: ${style.name}@${style.version} has no file ${style.file}`);
    }
    const href = `${prefix}/${shortTreeName(style.name)}/${style.version}/${style.file}`;
    tags.push(`<link rel="stylesheet" href="${href}" integrity="${file.integrity}"${cors}>`);
  }

  let cspScriptHashes = "";
  if (Object.keys(importMap.imports).length > 0) {
    const mapText = JSON.stringify(importMap);
    tags.push(`<script type="importmap">${mapText}</script>`);
    cspScriptHashes = cspHash(mapText);
  }

  return { html: tags.join("\n"), cspScriptHashes };
}
