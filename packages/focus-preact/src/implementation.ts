/**
 * The implementation closure of the trusted runtime (spec §2.2).
 *
 * WHAT §2.2 ASKS FOR
 * `runtimeDigest` covers the trusted runtime bundle; `adapterDigest` covers the
 * trusted adapter AND ITS IMPLEMENTATION DEPENDENCIES. Both are opaque to the
 * gate, and both are the exporter's job: "The exporter MUST verify the
 * referenced implementation bytes and dependency closure before embedding
 * them."
 *
 * WHY A FILE CLOSURE AND NOT THE BUNDLE BYTES
 * The exporter bundles per dossier (selective: only the island closure), so the
 * client bundle of one dossier is not the bytes another dossier embeds. What is
 * dossier-independent is the SOURCE CLOSURE: the modules esbuild would read,
 * every one of them with its own digest. The closure is therefore what gets
 * pinned, and verification is a recomputation of that closure against the
 * snapshot — before rendering, and before a single byte is embedded.
 *
 * WHAT COUNTS AS A DEPENDENCY
 * Every relative import reachable from the entry points (the five adapters and
 * their DS components, `src/runtime/islands.ts` and its own imports), plus every
 * bare package those reach — `preact`, `preact/hooks`, `preact/jsx-runtime`,
 * `@preact/signals`, `lucide-preact`. The package record pins the exact
 * published release (version) and the bytes of the module esbuild resolves.
 *
 * WHY THE WALK INCLUDES `import type`
 * A type-only import is dropped by the bundler, so including it over-covers by
 * a few declaration files. Over-coverage is safe (the trusted bytes are inside
 * the digest); under-coverage is the failure mode this module exists to
 * prevent. `import type` lines are still read, so the rule needs no per-line
 * reasoning about `import { type X }` forms.
 *
 * WHAT NEVER ENTERS A DIGEST
 * No absolute path, no clock, no bundle version, no file mtime. A closure is
 * `{path, digest}` records sorted by path, where a path is package-relative or
 * `node_modules/<name>/<file>`. Two machines with the same tree produce the
 * same digest.
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { digestOf, digestOfBytes, utf8Encode } from "./canonical.js";
import type { JsonValue } from "./canonical.js";
import { compareRefusals } from "./codes.js";
import type { Refusal } from "./codes.js";
import type { ContractSnapshot } from "./types.js";

export const IMPLEMENTATION_FORMAT = "focus-implementation-closure/v1";

/** Where a closure entry point lives. Both roots are arguments, never globals. */
export interface ClosureRoots {
  /** `packages/focus-preact`. */
  readonly packageDir: string;
  /** Repository root, parent of `packages/` and of `node_modules/`. */
  readonly repoRoot: string;
}

export interface ClosureEntryPoint {
  readonly root: "package" | "repository";
  /** Posix path, relative to its root. */
  readonly path: string;
}

export interface ClosureModule {
  /** Stable, machine-independent path (see the module comment). */
  readonly path: string;
  readonly digest: string;
}

export interface ClosurePackage {
  readonly name: string;
  readonly version: string;
  /** The bare specifier that pulled the package in, e.g. `preact/hooks`. */
  readonly specifier: string;
  readonly path: string;
  readonly digest: string;
}

export interface Closure {
  readonly modules: ClosureModule[];
  readonly packages: ClosurePackage[];
}

/** Injectable reader: a test pins a closure over mutated bytes without a temp tree. */
export type ReadBytes = (path: string) => Uint8Array;

function defaultRead(path: string): Uint8Array {
  return readFileSync(path);
}

/** The five F1 components, as DS modules (file name without extension). */
export const RUNTIME_ENTRY: ClosureEntryPoint = { root: "package", path: "src/runtime/islands.ts" };

/** Adapter of one component, plus the DS module it renders. */
export function adapterEntryPoints(component: string, dsModule: string): ClosureEntryPoint[] {
  return [
    { root: "package", path: `src/adapters/${adapterFileOf(component)}` },
    { root: "repository", path: `packages/components-preact/src/${dsModule}` },
  ];
}

/** `DataTable` -> `data-table.ts`, the same convention `ADAPTER_MODULES` uses. */
function adapterFileOf(component: string): string {
  return `${component.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()}.ts`;
}

/** A JS/TS module candidate list: `.js` specifiers resolve to TS sources. */
const CANDIDATE_SUFFIXES = ["", ".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", "/index.ts", "/index.tsx", "/index.js"];

const IMPORT_PATTERNS = [
  /(?:^|[\s;{}()])(?:import|export)\s+(?:type\s+)?[^'"`;]*?\bfrom\s*["']([^"']+)["']/g,
  /(?:^|[\s;{}()])(?:import|export)\s*["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
];

/** Comments carry examples, not edges: strip them before scanning specifiers. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

function specifiersOf(text: string): string[] {
  const stripped = stripComments(text);
  const found = new Set<string>();
  for (const pattern of IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of stripped.matchAll(pattern)) {
      const specifier = match[1];
      if (typeof specifier === "string" && specifier !== "") found.add(specifier);
    }
  }
  return [...found].sort();
}

function toPosix(path: string): string {
  return sep === "/" ? path : path.split(sep).join("/");
}

interface Located {
  /** Absolute path on disk. */
  readonly absolute: string;
  /** Recorded, machine-independent path. */
  readonly recorded: string;
}

function locateModule(directory: string, specifier: string): Located | null {
  const base = resolve(directory, specifier);
  const candidates: string[] = [];
  // A TS ESM project writes `.js` specifiers that name a `.ts` source, so the
  // extension is rewritten before any suffix is appended: `./x.js` must find
  // `x.ts`, never `x.js.ts`.
  const extension = /\.(?:js|mjs|cjs)$/.exec(base);
  if (extension !== null) {
    const stem = base.slice(0, extension.index);
    for (const replacement of [".ts", ".tsx", ".js", ".mjs", ".cjs", ".json"] as const) candidates.push(`${stem}${replacement}`);
    for (const replacement of [".ts", ".tsx", ".js"] as const) candidates.push(`${stem}/index${replacement}`);
  }
  for (const suffix of CANDIDATE_SUFFIXES) candidates.push(`${base}${suffix}`);
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return { absolute: candidate, recorded: candidate };
  }
  return null;
}

/** Split `@scope/name/sub` into the package name and the subpath. */
function splitSpecifier(specifier: string): { name: string; subpath: string } {
  const parts = specifier.split("/");
  const nameParts = specifier.startsWith("@") ? parts.slice(0, 2) : parts.slice(0, 1);
  return { name: nameParts.join("/"), subpath: parts.slice(nameParts.length).join("/") };
}

/** `exports` conditions in the order esbuild resolves an ESM import. */
const CONDITIONS = ["import", "browser", "module", "default"] as const;

function pickCondition(entry: unknown): string | null {
  if (typeof entry === "string") return entry;
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return null;
  const map = entry as { [key: string]: unknown };
  for (const condition of CONDITIONS) {
    const picked = pickCondition(map[condition]);
    if (picked !== null) return picked;
  }
  return null;
}

function entryFromManifest(manifest: { [key: string]: unknown }, subpath: string): string | null {
  const exportsField = manifest.exports;
  const key = subpath === "" ? "." : `./${subpath}`;
  if (exportsField !== null && typeof exportsField === "object") {
    const picked = pickCondition((exportsField as { [key: string]: unknown })[key]);
    if (picked !== null) return picked;
  }
  if (subpath === "") {
    for (const field of ["module", "main"] as const) {
      const value = manifest[field];
      if (typeof value === "string") return value;
    }
  }
  return null;
}

/** Find `node_modules/<name>` by walking up from an importing file. */
function findPackageDir(startDirectory: string, name: string, repoRoot: string): string | null {
  let directory = resolve(startDirectory);
  for (let depth = 0; depth < 12; depth += 1) {
    const candidate = join(directory, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    const parent = dirname(directory);
    if (directory === resolve(repoRoot)) return null;
    if (parent === directory) return null;
    directory = parent;
  }
  return null;
}

interface Walk {
  readonly modules: Map<string, ClosureModule>;
  readonly packages: Map<string, ClosurePackage>;
  /** Recorded path -> absolute path, so the walk never re-derives one from the other. */
  readonly absolute: Map<string, string>;
  readonly read: ReadBytes;
  readonly roots: ClosureRoots;
}

function recordPath(walk: Walk, absolute: string): string {
  const inPackage = relative(walk.roots.packageDir, absolute);
  if (!inPackage.startsWith("..") && !inPackage.startsWith("/")) return toPosix(inPackage);
  const inRepo = relative(walk.roots.repoRoot, absolute);
  if (!inRepo.startsWith("..") && !inRepo.startsWith("/")) return toPosix(inRepo);
  throw new Error(`implementation closure reached a file outside the package and the repository: ${absolute}`);
}

function recordFile(walk: Walk, absolute: string): string {
  const key = recordPath(walk, absolute);
  walk.absolute.set(key, absolute);
  if (!walk.modules.has(key)) walk.modules.set(key, { path: key, digest: digestOfBytes(walk.read(absolute)) });
  return key;
}

function visitBare(walk: Walk, fromDirectory: string, specifier: string): void {
  const { name, subpath } = splitSpecifier(specifier);
  const packageDir = findPackageDir(fromDirectory, name, walk.roots.repoRoot);
  if (packageDir === null) return;
  const manifestBytes = walk.read(join(packageDir, "package.json"));
  const manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(manifestBytes)) as { version?: unknown };
  const entry = entryFromManifest(manifest as unknown as { [key: string]: unknown }, subpath);
  const resolved = entry === null ? null : resolve(packageDir, entry);
  if (resolved === null || !existsSync(resolved)) return;
  const recorded = toPosix(join("node_modules", name, relative(packageDir, resolved)));
  if (walk.packages.has(`${name}\u0000${specifier}`)) return;
  walk.packages.set(`${name}\u0000${specifier}`, {
    name,
    version: typeof manifest.version === "string" ? manifest.version : "",
    specifier,
    path: recorded,
    digest: digestOfBytes(walk.read(resolved)),
  });
}

function absoluteOf(roots: ClosureRoots, entry: ClosureEntryPoint): string {
  return entry.root === "package" ? join(roots.packageDir, entry.path) : join(roots.repoRoot, entry.path);
}

/**
 * Walk the import graph from `entries`, recording every module and every bare
 * package it can reach. Deterministic: the result is sorted by path.
 */
export function collectClosure(roots: ClosureRoots, entries: readonly ClosureEntryPoint[], read: ReadBytes = defaultRead): Closure {
  const walk: Walk = { modules: new Map(), packages: new Map(), absolute: new Map(), read, roots };
  const queue: string[] = [];
  for (const entry of entries) {
    const absolute = absoluteOf(roots, entry);
    if (!existsSync(absolute)) throw new Error(`implementation entry point is missing: ${entry.path}`);
    queue.push(recordFile(walk, absolute));
  }

  const visited = new Set<string>();
  while (queue.length > 0) {
    const recorded = queue.shift() as string;
    if (visited.has(recorded)) continue;
    visited.add(recorded);
    const absolute = walk.absolute.get(recorded) as string;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(walk.read(absolute));
    for (const specifier of specifiersOf(text)) {
      if (specifier.startsWith(".") || specifier.startsWith("/")) {
        const located = locateModule(dirname(absolute), specifier);
        if (located === null) throw new Error(`implementation closure cannot resolve ${specifier} from ${recorded}`);
        queue.push(recordFile(walk, located.absolute));
        continue;
      }
      if (specifier.startsWith("node:")) continue;
      visitBare(walk, dirname(absolute), specifier);
    }
  }

  return {
    modules: [...walk.modules.values()].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0)),
    packages: [...walk.packages.values()].sort((left, right) =>
      left.specifier < right.specifier ? -1 : left.specifier > right.specifier ? 1 : 0,
    ),
  };
}

/** The closure of the trusted runtime entry alone (spec §2.2 `runtimeDigest`). */
export function runtimeClosure(roots: ClosureRoots, read: ReadBytes = defaultRead): Closure {
  return collectClosure(roots, [RUNTIME_ENTRY], read);
}

/** The closure of one adapter and its DS implementation (spec §2.2 `adapterDigest`). */
export function adapterClosure(roots: ClosureRoots, component: string, dsModule: string, read: ReadBytes = defaultRead): Closure {
  return collectClosure(roots, adapterEntryPoints(component, dsModule), read);
}

/** `runtimeDigest`: the trusted runtime bundle, as a closure. */
export function runtimeDigestOf(closure: Closure): string {
  return digestOf({
    format: IMPLEMENTATION_FORMAT,
    kind: "runtime",
    entry: RUNTIME_ENTRY.path,
    modules: closure.modules as unknown as JsonValue[],
    packages: closure.packages as unknown as JsonValue[],
  });
}

/** `adapterDigest`: the adapter and its implementation dependencies. */
export function adapterDigestOf(component: string, closure: Closure): string {
  return digestOf({
    format: IMPLEMENTATION_FORMAT,
    kind: "adapter",
    component,
    modules: closure.modules as unknown as JsonValue[],
    packages: closure.packages as unknown as JsonValue[],
  });
}

/** The DS module of a snapshot contract, read off its adapter entry. */
export function dsModuleOf(adapterEntry: string): string {
  const file = adapterEntry.split("/").pop() ?? "";
  return file.replace(/\.ts$/, "");
}

/** Where a build learns `component -> DS module`; the adapter registry owns it. */
export type DsModuleLookup = (component: string) => string;

export interface ClosureVerification {
  readonly ok: boolean;
  readonly refusals: Refusal[];
  readonly runtimeDigest: string;
  readonly adapters: { readonly id: string; readonly digest: string }[];
}

/**
 * Recompute the implementation closure of an admitted snapshot and compare it
 * with the digests the snapshot declares.
 *
 * WHY BEFORE RENDERING
 * §2.2 makes the exporter the verifier of `runtimeDigest` and `adapterDigest`.
 * A build that renders first and compares later has already put unverified
 * bytes in the body: the ordering is the guarantee, not a detail.
 */
export function verifyImplementationClosure(
  snapshot: ContractSnapshot,
  options: ClosureRoots & { readonly dsModule: DsModuleLookup; readonly read?: ReadBytes },
): ClosureVerification {
  const refusals: Refusal[] = [];
  const read = options.read ?? defaultRead;
  const roots: ClosureRoots = { packageDir: options.packageDir, repoRoot: options.repoRoot };

  const runtime = runtimeDigestOf(runtimeClosure(roots, read));
  if (runtime !== snapshot.runtimeDigest) {
    refusals.push({
      code: "IMPLEMENTATION_DIGEST_MISMATCH",
      path: "/runtimeDigest",
      detail: `runtime closure recomputes ${runtime}`,
    });
  }

  const adapters: { id: string; digest: string }[] = [];
  for (const contract of snapshot.contracts) {
    const digest = adapterDigestOf(contract.id, adapterClosure(roots, contract.id, options.dsModule(contract.id), read));
    adapters.push({ id: contract.id, digest });
    if (digest !== contract.adapterDigest) {
      refusals.push({
        code: "IMPLEMENTATION_DIGEST_MISMATCH",
        path: `/${contract.id}/adapterDigest`,
        detail: `adapter closure recomputes ${digest}`,
      });
    }
  }

  return { ok: refusals.length === 0, refusals: refusals.sort(compareRefusals), runtimeDigest: runtime, adapters };
}

/** One-line witness for the report and the tests. */
export function closureWitness(closure: Closure): { modules: number; packages: number; digest: string } {
  return {
    modules: closure.modules.length,
    packages: closure.packages.length,
    digest: digestOf({ modules: closure.modules as unknown as JsonValue[], packages: closure.packages as unknown as JsonValue[] }),
  };
}

/** Canonical UTF-8 bytes of a closure, for a review that wants the record itself. */
export function closureBytes(closure: Closure): number {
  return utf8Encode(JSON.stringify(closure)).length;
}
