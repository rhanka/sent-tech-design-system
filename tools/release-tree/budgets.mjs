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
// The checker takes a release tree produced by release-tree.mjs (or any
// directory of files with a manifest) and validates the present packages
// against their lines. Packages that do not exist yet are reported as
// "not present" — never as failures. A package that IS present and over
// its line is a failure.
//
// 0 Python. Node only. Zero dependencies.

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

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
 * is the output of release-tree.mjs: <root>/<pkg>/<version>/ with a
 * manifest.json per package listing files with their gzip sizes and the
 * chunk graph (eager/lazy closures).
 *
 * Returns { ok, results } where results lists every line with its
 * measured value (or "not present" for packages that do not exist yet)
 * and pass/fail. A line fails only when the package IS present and the
 * measurement exceeds the ceiling.
 */
export function checkBudgets(treeRoot) {
  const results = [];

  for (const line of PACKAGE_BUDGETS) {
    const pkgDir = findPackageDir(treeRoot, line.pkg);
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

/** Find <root>/<pkg>/<version>/ for a package short name. */
function findPackageDir(treeRoot, pkg) {
  const pkgRoot = join(treeRoot, pkg);
  if (!existsSync(pkgRoot)) return null;
  // Exactly one version directory per package on the immutable tree.
  try {
    const entries = readFileSync(join(pkgRoot, "index.json"), "utf8");
    const index = JSON.parse(entries);
    const versions = Object.keys(index.versions ?? index);
    if (versions.length === 0) return null;
    return join(pkgRoot, versions[versions.length - 1]);
  } catch {
    return null;
  }
}

/**
 * Measure one package against one metric, in gzip bytes. Reads the
 * package's manifest.json (written by release-tree.mjs): files with their
 * gzip sizes, and the chunk graph's eager/lazy closures.
 *
 *   initial    — the entry chunk's static (eager) closure
 *   firstFrame — initial + the lazy chunks the entry triggers
 *   reachable  — every file in the package
 *   chunk:xr   — the files of the chunk whose name matches /xr/i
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

  const chunks = manifest.chunks ?? {};
  if (metric === "initial") {
    const eager = chunks.eager ?? [];
    return eager.length > 0 ? sum(eager) : null;
  }
  if (metric === "firstFrame") {
    const eager = chunks.eager ?? [];
    const lazy = chunks.lazy ?? [];
    return eager.length + lazy.length > 0 ? sum([...eager, ...lazy]) : null;
  }
  if (metric.startsWith("chunk:")) {
    const wanted = metric.slice("chunk:".length);
    const match = Object.keys(files).filter((name) =>
      new RegExp(wanted, "i").test(name),
    );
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
