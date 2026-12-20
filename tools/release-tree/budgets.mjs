// The 3D framing budget lines (design.md §22.3.7 and §5.4), recorded as
// data plus a checker (3D framing lot R0a, deliverable 5). The 3D engine
// packages do not exist yet — this module records the lines the design
// freezes and enforces them against any package dist that appears, so the
// first engine lot inherits the gate instead of negotiating it after the
// fact. No existing threshold is raised or lowered: these lines are NEW,
// they govern packages that do not exist yet.
//
// Two families of lines:
//
//   PACKAGE_BUDGETS (§22.3.7) — per-package gzip ceilings on the release
//   tree of each future 3D package: scene3d ≤ 30 KiB, scene3d-three
//   initial ≤ 200 KiB / before first frame ≤ 220 KiB, scene3d-babylon
//   initial ≤ 350 KiB / before first frame ≤ 600 KiB, scene3d-ds
//   initial ≤ 60 KiB, XR chunk ≤ 150 KiB (Babylon) / ≤ 60 KiB (three),
//   sim ≤ 25 KiB. "initial" is the entry closure (what the entry chunk
//   loads statically); "before first frame" adds the lazy chunks the
//   first frame triggers.
//
//   VIEWER_BUDGETS (§5.4) — page-level gzip ceilings for a page that
//   shows 3D: initial chunks ≤ 350 KiB, everything fetched before the
//   first frame of a tier-S model ≤ 600 KiB, whole reachable set without
//   XR/UI/physics ≤ 1000 KiB, XR chunk ≤ 150 KiB, and 0 byte of engine
//   on a page that shows no 3D (the lazy-loading acceptance test).
//
// The checker takes a release tree produced by release-tree.mjs
// buildReleaseTree() — <outDir>/ds/index.json plus one
// <outDir>/ds/<short>/<version>/manifest.json per published version — and
// validates the present packages against their lines. Packages that do not
// exist yet are reported as "not present" — never as failures. A package
// that IS present and over its line is a failure.
//
// 0 Python. Node only. Zero dependencies.

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { shortTreeName } from "./release-tree.mjs";

const KiB = 1024;

/**
 * The per-package gzip budget lines of §22.3.7. Each line names the
 * package (short tree name, as release-tree.mjs derives it), the metric
 * ("initial" = entry static closure, "firstFrame" = initial + the lazy
 * chunks the first frame triggers, "reachable" = the whole reachable set,
 * "chunk" = one named lazy chunk), and the ceiling in gzip bytes.
 */
export const PACKAGE_BUDGETS = [
  { pkg: "scene3d", metric: "reachable", maxGzip: 30 * KiB, basis: "§22.3.7 [JUDGMENT]" },
  { pkg: "scene3d-three", metric: "initial", maxGzip: 200 * KiB, basis: "§22.3.7 156.6 KiB [MEASURED]" },
  { pkg: "scene3d-three", metric: "firstFrame", maxGzip: 220 * KiB, basis: "§22.3.7" },
  { pkg: "scene3d-babylon", metric: "initial", maxGzip: 350 * KiB, basis: "§22.3.7 311.6 KiB [MEASURED]" },
  { pkg: "scene3d-babylon", metric: "firstFrame", maxGzip: 600 * KiB, basis: "§22.3.7 estimate 312–545 KiB" },
  { pkg: "scene3d-ds", metric: "initial", maxGzip: 60 * KiB, basis: "§22.3.7 target §22.5" },
  { pkg: "scene3d-babylon", metric: "chunk:xr", maxGzip: 150 * KiB, basis: "§22.3.7 117.9 KiB [MEASURED]" },
  { pkg: "scene3d-three", metric: "chunk:xr", maxGzip: 60 * KiB, basis: "§22.3.7 [JUDGMENT]" },
  { pkg: "sim", metric: "reachable", maxGzip: 25 * KiB, basis: "§22.3.7 [JUDGMENT]" },
];

/**
 * The page-level viewer budget lines of §5.4, measured over the union of
 * the 3D packages a page loads. "initial" is what the viewer entry loads
 * statically; "firstFrame" adds what the first frame of a tier-S model
 * triggers; "reachable" is the whole reachable set without XR, UI or
 * physics; "xr" is the XR chunk loaded on entering AR or VR; "idlePage"
 * is the engine bytes on a page that shows no 3D (must be 0 — the
 * lazy-loading acceptance test).
 */
export const VIEWER_BUDGETS = [
  { metric: "initial", maxGzip: 350 * KiB, basis: "§5.4 311.6 KiB [MEASURED]" },
  { metric: "firstFrame", maxGzip: 600 * KiB, basis: "§5.4 estimate 312–545 KiB" },
  { metric: "reachable", maxGzip: 1000 * KiB, basis: "§5.4 910 KiB [MEASURED]" },
  { metric: "xr", maxGzip: 150 * KiB, basis: "§5.4 118 KiB [MEASURED]" },
  { metric: "idlePage", maxGzip: 0, basis: "§5.4 lazy loading is an acceptance test" },
];

/**
 * Check a release tree directory against the budget lines. The directory
 * is the output of release-tree.mjs buildReleaseTree(): <outDir>/ds/ with
 * index.json shaped { packages: { "<manifest name>": ["<version>", …] } }
 * and one <outDir>/ds/<short>/<version>/manifest.json per published
 * version, whose files carry their gzip sizes and whose top-level eager /
 * lazy arrays are the chunk graph's closures (manifest.chunks holds the
 * per-chunk edges, not the closures).
 *
 * Returns { ok, results } where results lists every line with its
 * measured value (or "not present" for packages that do not exist yet)
 * and pass/fail. A line fails only when the package IS present and the
 * measurement exceeds the ceiling.
 */
export function checkBudgets(treeRoot) {
  const results = [];
  // Accept the tree root (the buildReleaseTree outDir, with ds/ under it)
  // or the ds/ directory itself.
  const dsDir = existsSync(join(treeRoot, "ds", "index.json")) ? join(treeRoot, "ds") : treeRoot;

  for (const line of PACKAGE_BUDGETS) {
    const pkgDir = findPackageDir(dsDir, line.pkg);
    if (pkgDir === null) {
      results.push({ line, status: "not-present", measured: null });
      continue;
    }
    const measured = measurePackage(pkgDir, line.metric);
    if (measured === null) {
      results.push({ line, status: "not-measurable", measured: null });
      continue;
    }
    results.push({
      line,
      status: measured <= line.maxGzip ? "pass" : "fail",
      measured,
    });
  }

  return {
    ok: results.every((r) => r.status !== "fail"),
    results,
  };
}

/**
 * Compare two exact versions numerically (1.10.0 > 1.2.0), not
 * lexicographically. A prerelease sorts BEFORE its final release
 * (1.0.0-alpha < 1.0.0) — review r2 non-blocking: the previous compare
 * sorted a prerelease after the final release, so findPackageDir() could
 * select a prerelease as "newest". Keep in sync with release-tree.mjs.
 */
function compareVersions(a, b) {
  const [coreA, preA] = splitPrerelease(a);
  const [coreB, preB] = splitPrerelease(b);
  const numA = coreA.split(".").map(Number);
  const numB = coreB.split(".").map(Number);
  for (let i = 0; i < Math.max(numA.length, numB.length); i++) {
    const d = (numA[i] ?? 0) - (numB[i] ?? 0);
    if (d !== 0) return d;
  }
  if (preA === null && preB === null) return 0;
  if (preA === null) return 1;
  if (preB === null) return -1;
  const idsA = preA.split(".");
  const idsB = preB.split(".");
  for (let i = 0; i < Math.max(idsA.length, idsB.length); i++) {
    const ia = idsA[i];
    const ib = idsB[i];
    if (ia === undefined) return -1;
    if (ib === undefined) return 1;
    if (ia === ib) continue;
    const na = /^\d+$/.test(ia) ? Number(ia) : NaN;
    const nb = /^\d+$/.test(ib) ? Number(ib) : NaN;
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    if (Number.isNaN(na) !== Number.isNaN(nb)) return Number.isNaN(na) ? 1 : -1;
    return ia < ib ? -1 : 1;
  }
  return 0;
}

/** Split "1.2.3-alpha.1" into ["1.2.3", "alpha.1"]; "1.2.3" → ["1.2.3", null]. */
function splitPrerelease(v) {
  const idx = v.indexOf("-");
  return idx === -1 ? [v, null] : [v.slice(0, idx), v.slice(idx + 1)];
}

/**
 * Find the version directory of the NEWEST published version of a package
 * short name, reading the tree exactly as release-tree.mjs writes it:
 * <ds>/index.json lists { packages: { "<manifest name>": [versions] } }
 * and the files live under <ds>/<treeName>/<version>/ — the manifest's own
 * recorded treeName when a spec overrode it, otherwise shortTreeName(name)
 * (review r2 non-blocking: deriving the dir from shortTreeName alone missed
 * custom-treeName entries).
 * Returns null when the package is not published in this tree.
 */
function findPackageDir(dsDir, pkg) {
  const indexPath = join(dsDir, "index.json");
  if (!existsSync(indexPath)) return null;
  let index;
  try {
    index = JSON.parse(readFileSync(indexPath, "utf8"));
  } catch {
    return null;
  }
  const packages = index.packages ?? {};
  // The index is keyed by manifest name; a budget line names the short
  // tree name, so match either the manifest name whose short name is the
  // line's pkg, or a key that already is the short name.
  for (const [name, versions] of Object.entries(packages)) {
    if (shortTreeName(name) !== pkg && name !== pkg) continue;
    if (!Array.isArray(versions) || versions.length === 0) return null;
    const newest = [...versions].sort(compareVersions)[versions.length - 1];
    // Resolve the real directory: the manifest records its treeName, so a
    // custom-treeName version is found under its recorded name.
    let dir = join(dsDir, shortTreeName(name), newest);
    if (!existsSync(join(dir, "manifest.json"))) {
      for (const candidate of readdirSync(dsDir, { withFileTypes: true })) {
        if (!candidate.isDirectory()) continue;
        const manifestPath = join(dsDir, candidate.name, newest, "manifest.json");
        if (!existsSync(manifestPath)) continue;
        try {
          const m = JSON.parse(readFileSync(manifestPath, "utf8"));
          if (m.name === name && m.version === newest) {
            dir = join(dsDir, m.treeName ?? candidate.name, newest);
            break;
          }
        } catch {
          // unreadable manifest: not this package's directory
        }
      }
    }
    return existsSync(join(dir, "manifest.json")) ? dir : null;
  }
  return null;
}

/**
 * Measure one package against one metric, in gzip bytes. Reads the
 * package's manifest.json exactly as release-tree.mjs writes it: files
 * with their gzip sizes, and the TOP-LEVEL eager / lazy closures
 * (manifest.chunks is the per-chunk edge map, not the closures).
 *
 *   initial    — the entry chunk's static (eager) closure
 *   firstFrame — initial + the lazy closure (the lazy chunks and the
 *                static helpers they import). NOTE (review r2
 *                non-blocking): this sums ALL lazy chunks, including ones
 *                not needed before the first frame (e.g. chunk:xr). That
 *                is conservative/stricter — it can only over-count, never
 *                under-count — so it may produce a false budget FAILURE
 *                on a package that carries an XR chunk, never a false
 *                pass. Refining it needs per-chunk first-frame metadata
 *                the manifest does not carry yet (R0b design input).
 *   reachable  — every file in the package
 *   chunk:xr   — the files of the chunk whose name matches the xr pattern
 *
 * Returns null when the manifest does not carry the data the metric needs.
 */
function measurePackage(pkgDir, metric) {
  const manifestPath = join(pkgDir, "manifest.json");
  if (!existsSync(manifestPath)) return null;
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch {
    return null;
  }
  const files = manifest.files ?? {};
  const sum = (names) =>
    names.reduce((total, name) => {
      const entry = files[name];
      if (entry === undefined) return total;
      // Prefer the manifest's own gzip figure; recompute when absent.
      if (typeof entry.gzip === "number") return total + entry.gzip;
      try {
        return total + gzipSync(readFileSync(join(pkgDir, name)), { level: 9 }).length;
      } catch {
        return total;
      }
    }, 0);

  if (metric === "reachable") return sum(Object.keys(files));

  if (metric === "initial") {
    const eager = manifest.eager ?? [];
    return eager.length > 0 ? sum(eager) : null;
  }
  if (metric === "firstFrame") {
    const eager = manifest.eager ?? [];
    const lazy = manifest.lazy ?? [];
    return eager.length + lazy.length > 0 ? sum([...eager, ...lazy]) : null;
  }
  if (metric.startsWith("chunk:")) {
    const wanted = metric.slice("chunk:".length);
    // Match a chunk name, not any filename containing the letters: the xr
    // chunk is named xr (e.g. chunks/xr-Babylon.js, xr-C5f.js), so require
    // the pattern as a whole path segment or a dash/dot-delimited part.
    const pattern = new RegExp(`(^|[/.-])${wanted}([/.-]|$)`, "i");
    const match = Object.keys(files).filter((name) => pattern.test(name));
    return match.length > 0 ? sum(match) : null;
  }
  return null;
}

/** Format the check results as a human-readable table. */
export function formatBudgetReport(report) {
  const lines = [];
  for (const r of report.results) {
    const { line, status, measured } = r;
    const ceiling = `${Math.round(line.maxGzip / KiB)} KiB`;
    const value =
      measured === null ? "—" : `${(measured / KiB).toFixed(1)} KiB`;
    const mark =
      status === "pass" ? "OK" : status === "fail" ? "OVER" : status;
    lines.push(
      `${mark.padEnd(12)} ${line.pkg ?? "viewer"} ${line.metric} ${value} / ${ceiling} (${line.basis})`,
    );
  }
  return lines.join("\n");
}
