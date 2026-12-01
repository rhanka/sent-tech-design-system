// Explicit asset and fixture inventory plus request-ledger assertions. The
// runner serves two distinct loopback origins (A on 127.0.0.1, B on
// localhost, both on ephemeral ports) and logs every request against this
// exact inventory. Anything off-inventory, any compilation endpoint and any
// per-edit service call fails the run: production never compiles on a
// server and never calls a tenant API per edit.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const runnerRoot = join(here, "..");
export const defaultKitDir = join(here, "..", "..", "..", "packages", "compile-kit");

export function resolveKitDir(override) {
  return override ?? defaultKitDir;
}

function listFiles(dir, filter) {
  let names = [];
  try {
    names = readdirSync(dir).filter(filter).sort();
  } catch {
    return [];
  }
  return names.map((name) => ({ bytes: statSync(join(dir, name)).size, name }));
}

function walkFiles(dir, base = "") {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = base === "" ? entry.name : `${base}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walkFiles(join(dir, entry.name), rel));
    else out.push({ bytes: statSync(join(dir, entry.name)).size, name: rel });
  }
  return out;
}

/** Every URL the harness may legitimately request, keyed by origin tag. */
export function buildInventory(kitDir, { assetsDir, digest } = {}) {
  const entries = [];
  const previewDir = join(kitDir, "preview");
  for (const { name } of listFiles(previewDir, () => true)) {
    if (name === "editor.html") entries.push({ bytes: 0, origin: "A", url: "/editor.html" });
    else if (name === "controller.html") entries.push({ bytes: 0, origin: "B", url: "/controller.html" });
  }
  entries.push({ bytes: 0, origin: "A", url: "/preview/editor.js" });
  entries.push({ bytes: 0, origin: "B", url: "/preview/controller-page.js" });
  entries.push({ bytes: 0, origin: "B", url: "/frame.html" });
  const distDir = join(kitDir, "dist");
  for (const { bytes, name } of listFiles(distDir, (name) => name.endsWith(".js") || name.endsWith(".mjs"))) {
    entries.push({ bytes, origin: "B", url: `/dist/${name}` });
    entries.push({ bytes, origin: "W", url: `/${name}` });
  }
  if (digest !== undefined) {
    let files = [];
    try {
      const manifest = JSON.parse(readFileSync(join(kitDir, "dist", "pack", "pack-manifest.json"), "utf8"));
      files = ["pack-manifest.json", ...manifest.files.map((entry) => entry.path)];
    } catch {
      files = listFiles(join(kitDir, "dist", "pack"), () => true).map((entry) => entry.name);
    }
    for (const file of files) entries.push({ bytes: 0, origin: "A", url: `/pack/${digest}/${file}` });
  }
  for (const { bytes, name } of listFiles(join(runnerRoot, "fixtures", "sml"), (name) => name.endsWith(".mjs"))) {
    entries.push({ bytes, origin: "R", url: `/fixtures/sml/${name}` });
  }
  if (assetsDir !== undefined) {
    for (const { bytes, name } of walkFiles(assetsDir)) {
      entries.push({ bytes, origin: "A", url: `/tenant-assets/${name}` });
    }
  }
  return entries;
}

export function inventoryIndex(entries) {
  return new Set(entries.map((entry) => `${entry.origin}|${entry.url}`));
}

/**
 * Fail on anything the production path must never do: off-inventory
 * requests, a compilation or API endpoint hit, or bytes served to the
 * opaque frame origin for private pack paths.
 */
export function assertLedgerClean(ledger, inventory, label) {
  const known = inventoryIndex(inventory);
  const problems = [];
  for (const entry of ledger) {
    const key = `${entry.origin}|${entry.url}`;
    if (/(^|\/)compile([/?]|$)/.test(entry.url) || entry.url.includes("/api/") || entry.url.includes("graphql")) {
      problems.push(`forbidden endpoint request ${key} -> ${entry.status}`);
    }
    if (entry.origin === "B" && entry.url.startsWith("/pack/")) {
      problems.push(`private pack bytes served on B ${key}`);
    }
    if (!known.has(key) && entry.status !== 404) {
      problems.push(`off-inventory request ${key} -> ${entry.status}`);
    }
  }
  if (problems.length > 0) {
    throw new Error(`${label}: request ledger not clean:\n  ${problems.join("\n  ")}`);
  }
  return { entries: ledger.length };
}

export function ledgerSummary(ledger) {
  const byOrigin = new Map();
  for (const entry of ledger) {
    byOrigin.set(entry.origin, (byOrigin.get(entry.origin) ?? 0) + 1);
  }
  // Non-OK entries are the expected denial probes (401 anonymous, 403
  // wrong-tenant/cross-origin, 404 unlisted modules): denials that must
  // stay empty, never failures.
  return {
    entries: ledger.length,
    byOrigin: Object.fromEntries(byOrigin),
    nonOkRequests: ledger.filter((entry) => entry.status >= 400).map((entry) => `${entry.origin} ${entry.url} -> ${entry.status}`),
  };
}

export function relativeNote(absolutePath, base) {
  return relative(base, absolutePath);
}
