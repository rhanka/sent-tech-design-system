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
 * `@preact/signals`, `lucide-preact` — AND the modules inside those packages.
 * The package record pins the exact published release (version) and the bytes of
 * the module esbuild resolves; the walk then continues INSIDE the package, so
 * `preact/dist/preact.module.js`, `preact/hooks/dist/hooks.module.js`,
 * `@preact/signals-core/dist/signals-core.module.js` and everything they import
 * are modules of the closure in their own right (review P1-A: a walk that stops
 * at the package entry describes an inventory, not the build).
 *
 * WHY THE CONDITIONS FOLLOW THE BUNDLER
 * `exports` conditions are resolved in the order esbuild resolves them for the
 * artifact it builds (`platform: "browser"`, ESM), so `preact` resolves to
 * `dist/preact.module.js` here exactly as it does in the bundle. A different
 * order would hash a file the artifact never contains and miss the one it does.
 * `verifyBundlerCoverage` then proves the equivalence the other way round: every
 * input esbuild reports for the real bundle is a recorded module of this
 * closure, with the same digest.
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

import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Loader, Plugin } from "esbuild";
import { digestOf, digestOfBytes, utf8Encode } from "./canonical.js";
import type { JsonValue } from "./canonical.js";
import { compareRefusals } from "./codes.js";
import type { Refusal } from "./codes.js";
import { admitSsrNodeEntriesFor } from "./ssr-node-entries.js";
import type { ContractSnapshot, SsrNodeEntries, SsrNodeEntry } from "./types.js";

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

/**
 * ESM edges, tolerant of minification.
 *
 * `\s*` after the keyword, not `\s+`: a published dist file writes
 * `import{createElement}from"preact"` and `export{signal}from"@preact/signals-core"`,
 * and a walk that required whitespace there silently lost every edge of every
 * dependency that ships minified — the closure then described the first hop only.
 */
const IMPORT_PATTERNS = [
  /(?:^|[\s;{}()])(?:import|export)\s*(?:type\s+)?[^'"`;]*?\bfrom\s*["']([^"']+)["']/g,
  /(?:^|[\s;{}()])(?:import|export)\s*["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
];

/**
 * Comments carry examples, not edges: strip them before scanning specifiers.
 *
 * The line-comment rule must not fire inside a `scheme://` sequence (review
 * P1-H): `file:///…/preact.mjs` contains a `//` whose second slash is preceded
 * by the first one, and treating it as a comment silently swallowed every URL
 * specifier — including the Preact imports the SSR bundle is required to prove.
 * A comment never starts on `/` or `:`, so both are excluded.
 */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:/])\/\/[^\n]*/g, "$1");
}

/**
 * A specifier never contains whitespace, a quote or a backslash.
 *
 * WHY THE GUARD IS PART OF THE SCANNER
 * The patterns above are regexes over source text, and a string that ends with
 * the word `export` followed by a `")` reads as the start of an import to a
 * greedy pattern. Before this guard, `visitBare` returned silently for the
 * garbage, which is the worst of both worlds: a real unresolvable package was
 * ignored and a false positive was invisible. Rejecting anything that cannot be
 * a module specifier keeps the walk honest in both directions.
 */
function isSpecifier(value: string): boolean {
  return value.length > 0 && value.length <= 256 && !/[\s"'`\\]/.test(value);
}

function specifiersOf(text: string): string[] {
  const stripped = stripComments(text);
  const found = new Set<string>();
  for (const pattern of IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of stripped.matchAll(pattern)) {
      const specifier = match[1];
      if (typeof specifier === "string" && isSpecifier(specifier)) found.add(specifier);
    }
  }
  return [...found].sort();
}

/**
 * Every module specifier a text imports or re-exports, sorted.
 *
 * WHY THE BUNDLE IS SCANNED WITH THE SAME SCANNER (review P1-H)
 * The SSR bundle is required to import nothing but the verified Preact files.
 * That is a property of the OUTPUT, so it is read off the output with the same
 * tolerant scanner the closure walk uses, rather than trusted to the resolver
 * plugin that produced it.
 */
export function moduleSpecifiersOf(text: string): string[] {
  return specifiersOf(text);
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

/**
 * What one resolution is allowed to consult (review P1-H).
 *
 * `exports` conditions are not one list: the CLIENT artifact is built with
 * `platform: "browser"` and therefore reads `browser` first, while the SERVER
 * renderers run on Node and read `node` first. Two different answers for the
 * same specifier — `preact/hooks` is `dist/hooks.module.js` in the browser and
 * `hooks/dist/hooks.mjs` on Node — so a walk that only knows the browser order
 * hashes files the server never loads and misses the ones it does. The
 * condition list is therefore an argument of the walk, never a global.
 */
export type ResolveConditions = readonly string[];

/** The order esbuild resolves a browser ESM import with (the client artifact). */
export const BROWSER_RESOLVE_CONDITIONS: ResolveConditions = ["browser", "import", "module", "default"];

/** The order Node itself resolves an ESM import with (the SSR dependencies). */
export const NODE_EXECUTION_CONDITIONS: ResolveConditions = ["node", "import", "module", "default"];

function pickCondition(entry: unknown, conditions: ResolveConditions): string | null {
  if (typeof entry === "string") return entry;
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return null;
  const map = entry as { [key: string]: unknown };
  for (const condition of conditions) {
    const picked = pickCondition(map[condition], conditions);
    if (picked !== null) return picked;
  }
  return null;
}

function entryFromManifest(
  manifest: { [key: string]: unknown },
  subpath: string,
  conditions: ResolveConditions,
): string | null {
  const exportsField = manifest.exports;
  const key = subpath === "" ? "." : `./${subpath}`;
  if (exportsField !== null && typeof exportsField === "object") {
    const picked = pickCondition((exportsField as { [key: string]: unknown })[key], conditions);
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
  /** Recorded paths still to scan. A bare package entry joins this queue. */
  readonly queue: string[];
  readonly read: ReadBytes;
  readonly roots: ClosureRoots;
  /** `exports` conditions of the resolution being walked (review P1-H). */
  readonly conditions: ResolveConditions;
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

/**
 * Record a bare package AND walk into it.
 *
 * The package record says "this release, this entry, these bytes". The entry is
 * also a MODULE of the closure, and it is queued like any other, because the
 * bytes that actually run are the ones the entry imports: preact's
 * `dist/preact.module.js` pulls in nothing, but `preact/hooks` and
 * `@preact/signals` re-export from `preact` and `@preact/signals-core`, and a
 * walk that stopped at the entry would leave those bytes outside the digest.
 *
 * WHY THE RECORD IS KEYED ON THE RESOLVED INSTANCE (review P1-A)
 * The key used to be `(name, specifier)`. A package manager can install two
 * versions of one name — one hoisted, one nested under another package — and the
 * second resolution then hit the key of the first and returned before recording
 * anything. The closure described one instance and the bundle could contain the
 * other. The key is therefore the recorded path of the instance the resolution
 * produced, so every instance keeps its own record, its own version and its own
 * bytes.
 */
function visitBare(walk: Walk, fromDirectory: string, specifier: string): void {
  const { name, subpath } = splitSpecifier(specifier);
  const packageDir = findPackageDir(fromDirectory, name, walk.roots.repoRoot);
  if (packageDir === null) throw new Error(`implementation closure cannot find package ${name} from ${fromDirectory}`);
  const manifestBytes = walk.read(join(packageDir, "package.json"));
  const manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(manifestBytes)) as { version?: unknown };
  const entry = entryFromManifest(manifest as unknown as { [key: string]: unknown }, subpath, walk.conditions);
  const resolved = entry === null ? null : resolve(packageDir, entry);
  if (resolved === null || !existsSync(resolved)) {
    throw new Error(`implementation closure cannot resolve ${specifier} inside ${name}`);
  }
  const recorded = recordFile(walk, resolved);
  const key = `${recorded}\u0000${specifier}`;
  if (walk.packages.has(key)) return;
  walk.packages.set(key, {
    name,
    version: typeof manifest.version === "string" ? manifest.version : "",
    specifier,
    path: recorded,
    digest: (walk.modules.get(recorded) as ClosureModule).digest,
  });
  walk.queue.push(recorded);
}

function absoluteOf(roots: ClosureRoots, entry: ClosureEntryPoint): string {
  return entry.root === "package" ? join(roots.packageDir, entry.path) : join(roots.repoRoot, entry.path);
}

/**
 * The JSX runtime the exporter compiles against (`jsxImportSource: "preact"`).
 *
 * WHY IT IS AN EDGE THE SCANNER CANNOT SEE
 * A JSX element compiles to a call into `preact/jsx-runtime`, and that import
 * exists in the OUTPUT, not in any source text: esbuild injects it from a build
 * option. A walk over source specifiers therefore cannot record these bytes, and
 * the bundler-coverage check refused the artifact for consuming a module no
 * closure knew. Recording it here is the honest fix — the bytes do run — and
 * over-coverage is the safe direction for a digest, as `visitBare` argues.
 */
export const JSX_RUNTIME_SPECIFIER = "preact/jsx-runtime";

/**
 * Walk the import graph from `entries`, recording every module and every bare
 * package it can reach. Deterministic: the result is sorted by path.
 *
 * `options.conditions` defaults to the browser order, so the client closure —
 * and every digest computed from it — is unchanged by the server-side walk that
 * needs Node's order instead (review P1-H).
 */
export function collectClosure(
  roots: ClosureRoots,
  entries: readonly ClosureEntryPoint[],
  read: ReadBytes = defaultRead,
  options: { readonly conditions?: ResolveConditions } = {},
): Closure {
  const walk = createWalk(roots, read, options.conditions ?? BROWSER_RESOLVE_CONDITIONS);
  for (const entry of entries) {
    const absolute = absoluteOf(roots, entry);
    if (!existsSync(absolute)) throw new Error(`implementation entry point is missing: ${entry.path}`);
    walk.queue.push(recordFile(walk, absolute));
  }
  visitBare(walk, roots.packageDir, JSX_RUNTIME_SPECIFIER);
  return drain(walk);
}

/**
 * The closure of bare package specifiers, resolved from the package root.
 *
 * WHY IT EXISTS (review P1-H)
 * The SSR renderer runs on Node, and the only modules it loads outside its own
 * verified bundle are the Preact ones. Their identity is therefore a question
 * about specifier resolution: `preact/hooks` is a different file in the browser
 * and on Node. This walk answers exactly that question, with the condition list
 * the caller passes, so the files that will run are the files that get hashed.
 */
export function packageClosure(
  roots: ClosureRoots,
  specifiers: readonly string[],
  read: ReadBytes = defaultRead,
  options: { readonly conditions?: ResolveConditions } = {},
): Closure {
  const walk = createWalk(roots, read, options.conditions ?? BROWSER_RESOLVE_CONDITIONS);
  for (const specifier of specifiers) visitBare(walk, roots.packageDir, specifier);
  return drain(walk);
}

/** The Preact entry points the SSR path loads outside its own bundle (review P1-H). */
export const SSR_PREACT_SPECIFIERS = ["preact", "preact/hooks", "preact/jsx-runtime"] as const;

/**
 * The five F1 DS modules the SSR bundle is built from: the default recipe of
 * `render/ds.ts`, owned here so the generator and the renderer answer "which
 * modules does the server compile" from one list.
 */
export const SSR_ENTRY_MODULES = ["Card", "Tag", "Tile", "DataTable", "Tabs"] as const;

/** The repository entries of those modules, as the closure walk wants them. */
export function ssrEntryPoints(modules: readonly string[] = SSR_ENTRY_MODULES): ClosureEntryPoint[] {
  return modules.map((module) => ({ root: "repository" as const, path: `packages/components-preact/src/${module}.tsx` }));
}

/**
 * The SSR dependency closure of the five DS modules, under `conditions`.
 *
 * WHY BOTH CONDITION SETS ARE ASKED (review P1-D r10)
 * The snapshot pins the browser walk, and the server compiles the node walk. Run
 * with `NODE_EXECUTION_CONDITIONS` this is the set of files the SSR bundle
 * really reads; run with `BROWSER_RESOLVE_CONDITIONS` it is the set the snapshot
 * already describes. The generator records the DIFFERENCE, which is exactly the
 * files a Node-only resolution adds — `hooks.mjs` where the browser closure has
 * `hooks.module.js`, and the same for `@preact/signals`.
 */
export function ssrDependencyClosure(
  roots: ClosureRoots,
  conditions: ResolveConditions = NODE_EXECUTION_CONDITIONS,
  read: ReadBytes = defaultRead,
): Closure {
  return collectClosure(roots, ssrEntryPoints(), read, { conditions });
}

/**
 * The Node-conditioned Preact closure: every file of the ONE Preact instance
 * the SSR path loads (review P1-H), by recorded path and digest.
 *
 * WHY ONE WALK FOR TWO JOBS (review P1-D r10)
 * The renderer hashes this closure to bind a build to the instance it will load,
 * and the generator records the same resolution in the snapshot as the second
 * approved set an SSR module may come from. A second implementation of the walk
 * could disagree about which file `preact/hooks` resolves to, and the digest the
 * renderer compares would then not be the digest the snapshot approved — so both
 * callers ask this same resolution.
 */
export function ssrPreactClosure(roots: ClosureRoots, read: ReadBytes = defaultRead): Closure {
  return packageClosure(roots, SSR_PREACT_SPECIFIERS, read, { conditions: NODE_EXECUTION_CONDITIONS });
}

function createWalk(roots: ClosureRoots, read: ReadBytes, conditions: ResolveConditions): Walk {
  return { modules: new Map(), packages: new Map(), absolute: new Map(), queue: [], read, roots, conditions };
}

/** Scan everything queued, then answer the closure sorted and machine-independent. */
function drain(walk: Walk): Closure {
  const visited = new Set<string>();
  while (walk.queue.length > 0) {
    const recorded = walk.queue.shift() as string;
    if (visited.has(recorded)) continue;
    visited.add(recorded);
    const absolute = walk.absolute.get(recorded) as string;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(walk.read(absolute));
    for (const specifier of specifiersOf(text)) {
      if (specifier.startsWith(".") || specifier.startsWith("/")) {
        const located = locateModule(dirname(absolute), specifier);
        if (located === null) throw new Error(`implementation closure cannot resolve ${specifier} from ${recorded}`);
        walk.queue.push(recordFile(walk, located.absolute));
        continue;
      }
      if (specifier.startsWith("node:")) continue;
      visitBare(walk, dirname(absolute), specifier);
    }
  }

  return {
    modules: [...walk.modules.values()].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0)),
    packages: [...walk.packages.values()].sort((left, right) =>
      left.specifier !== right.specifier
        ? left.specifier < right.specifier
          ? -1
          : 1
        : left.path < right.path
          ? -1
          : left.path > right.path
            ? 1
            : 0,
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

/**
 * What a digest commits to, beyond the bytes: the DECLARATION (spec §2.2).
 *
 * WHY IT BELONGS IN THE PAYLOAD
 * `adapterDigest` covers "the trusted adapter and its implementation
 * dependencies". A digest computed over a closure alone says nothing about
 * WHICH adapter and WHICH DS module that closure was walked from, so the same
 * bytes could be declared under a different pairing and still verify. Binding
 * the declaration into the digest means a snapshot cannot re-point `Card` at
 * another component's implementation without changing the digest the gate
 * checks — which is exactly the obligation §2.2 puts on the record.
 */
export interface ClosureDeclaration {
  /** Package-relative adapter entry, e.g. `src/adapters/card.ts`. */
  readonly adapter: string;
  /** Repository-relative DS module, e.g. `packages/components-preact/src/Card.tsx`. */
  readonly implementation: string;
}

/** The declaration of one component, derived from the same table the walk uses. */
export function declarationOf(component: string, dsModule: string): ClosureDeclaration {
  const [adapter, implementation] = adapterEntryPoints(component, dsModule);
  return { adapter: (adapter as ClosureEntryPoint).path, implementation: (implementation as ClosureEntryPoint).path };
}

/**
 * `runtimeDigest`: the trusted runtime bundle, as a closure, PLUS the
 * Node-conditioned entries the SSR path executes (r13).
 *
 * WHY THE NODE ENTRIES ARE IN THIS PREIMAGE
 * §2.2 defines the digest as the implementation import closure, and the runtime
 * that executes is not the browser walk alone: under Node the SSR bundle loads
 * `hooks.mjs` and `signals.mjs`, files the browser-conditioned closure never
 * names. While those entries lived only in a separate record bound by
 * `snapshotDigest`, an approved snapshot identity did not commit to them at all:
 * two independently sealed records could be admitted under the same
 * `snapshotDigest`, and the original snapshot plus a replacement record passed
 * every guard. With the sorted `(path, digest)` set inside this preimage, the
 * snapshot's `runtimeDigest` — the one field of the five-key v1 body the frozen
 * schema does commit to — no longer reproduces under a replacement record.
 *
 * The key is written even for the empty set: the preimage shape must not depend
 * on whether a set was supplied, or "no entries" and "another shape" would
 * collide. Order is the record's own, which admission already requires to be
 * ascending by path.
 */
export function runtimeDigestOf(closure: Closure, nodeEntries: readonly SsrNodeEntry[] = []): string {
  return digestOf({
    format: IMPLEMENTATION_FORMAT,
    kind: "runtime",
    declaration: { runtime: RUNTIME_ENTRY.path } as unknown as JsonValue,
    modules: closure.modules as unknown as JsonValue[],
    packages: closure.packages as unknown as JsonValue[],
    nodeEntries: nodeEntries.map((file) => ({ path: file.path, digest: file.digest })) as unknown as JsonValue[],
  });
}

/** `adapterDigest`: the adapter, its declaration and its implementation dependencies. */
export function adapterDigestOf(component: string, declaration: ClosureDeclaration, closure: Closure): string {
  return digestOf({
    format: IMPLEMENTATION_FORMAT,
    kind: "adapter",
    component,
    declaration: { adapter: declaration.adapter, implementation: declaration.implementation } as unknown as JsonValue,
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
  /** The closures themselves, so the exporter can prove bundler coverage. */
  readonly closures: ReadonlyMap<string, Closure>;
  /** The declarations each adapter digest commits to. */
  readonly declarations: ReadonlyMap<string, ClosureDeclaration>;
  /** The Node-entry record this verification approved from, when one was given. */
  readonly nodeEntries?: SsrNodeEntries;
}

/** The key of the runtime closure in `ClosureVerification.closures`. */
export const RUNTIME_CLOSURE_KEY = "\u0000runtime";

/**
 * The key of the approved Node-conditioned SSR entries in
 * `ClosureVerification.closures` (review P1-D r10, r12).
 *
 * WHY IT IS IN THE SAME MAP
 * The SSR renderer already receives the approved browser closure through
 * `closures`; the Node-entry record holds the second set it may execute from,
 * and the two are only safe together — a module in neither is refused. Keeping
 * them in one map means a caller cannot hand the renderer one set without the
 * other, and the `\u0000` prefix keeps them apart from the contract ids, as the
 * runtime key already does.
 */
export const SSR_NODE_CLOSURE_KEY = "\u0000ssr-node";

/**
 * Recompute the implementation closure of an admitted snapshot and compare it
 * with the digests the snapshot declares.
 *
 * WHY BEFORE RENDERING
 * §2.2 makes the exporter the verifier of `runtimeDigest` and `adapterDigest`.
 * A build that renders first and compares later has already put unverified
 * bytes in the body: the ordering is the guarantee, not a detail.
 *
 * WHY THE NODE-ENTRY RECORD IS RE-ADMITTED HERE (r12)
 * The record arrives as data — from `generated/`, from a caller or from a test —
 * and nothing about its type says it was admitted. It is therefore admitted again
 * against THIS snapshot's digest, so the pair cannot be assembled from two
 * approvals that were never checked together. No record means no approved Node
 * entries: every module the SSR path executes from that set is then absent from
 * the map, which is a refusal downstream, not an assumption.
 *
 * WHY THE DIGEST IS RECOMPUTED OVER THE RECORD IN HAND (r13)
 * `snapshotDigest` binds the record to a snapshot but the snapshot did not bind
 * itself back: any two independently sealed records declared the same
 * `snapshotDigest` and the pair guard admitted both, so an approved snapshot
 * identity committed to no SSR implementation in particular. `runtimeDigest` now
 * covers the sorted Node-entry set, and this function recomputes it from the
 * entries the SUPPLIED record carries. A replacement record therefore has to
 * reproduce the snapshot's `runtimeDigest` to be usable at all, which is exactly
 * the equality only the canonical set satisfies — and a missing record commits
 * to the empty set and is refused the same way.
 */
export function verifyImplementationClosure(
  snapshot: ContractSnapshot,
  options: ClosureRoots & {
    readonly dsModule: DsModuleLookup;
    readonly read?: ReadBytes;
    /** The record bound to this snapshot (`focus-ssr-node-entries/v1`). */
    readonly nodeEntries?: SsrNodeEntries;
  },
): ClosureVerification {
  const refusals: Refusal[] = [];
  const read = options.read ?? defaultRead;
  const roots: ClosureRoots = { packageDir: options.packageDir, repoRoot: options.repoRoot };
  const closures = new Map<string, Closure>();
  const declarations = new Map<string, ClosureDeclaration>();

  const runtimeClosureOf = runtimeClosure(roots, read);
  closures.set(RUNTIME_CLOSURE_KEY, runtimeClosureOf);
  // The second approved set (review P1-D r10): the Node-conditioned entries the
  // record approves. It is not a walk of this build — it is the approval the
  // renderer compares its own walk against — so it carries no package records
  // and is keyed apart from the contracts.
  const admission =
    options.nodeEntries === undefined
      ? null
      : admitSsrNodeEntriesFor(options.nodeEntries as unknown as JsonValue, snapshot.snapshotDigest);
  if (admission !== null && !admission.ok) refusals.push(...admission.refusals);
  const approvedNodeEntries = admission?.record;
  closures.set(SSR_NODE_CLOSURE_KEY, {
    modules: (approvedNodeEntries?.files ?? [])
      .map((file) => ({ path: file.path, digest: file.digest }))
      .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0)),
    packages: [],
  });
  // r13: over the entries the supplied record carries, so the snapshot's own
  // `runtimeDigest` is what admits them. A record of another set recomputes a
  // different digest and the pair is refused here, before the renderer sees it.
  const runtime = runtimeDigestOf(runtimeClosureOf, approvedNodeEntries?.files ?? []);
  if (runtime !== snapshot.runtimeDigest) {
    refusals.push({
      code: "IMPLEMENTATION_DIGEST_MISMATCH",
      path: "/runtimeDigest",
      detail: `runtime closure recomputes ${runtime}`,
    });
  }

  const adapters: { id: string; digest: string }[] = [];
  for (const contract of snapshot.contracts) {
    const declaration = declarationOf(contract.id, options.dsModule(contract.id));
    const closure = adapterClosure(roots, contract.id, options.dsModule(contract.id), read);
    closures.set(contract.id, closure);
    declarations.set(contract.id, declaration);
    const digest = adapterDigestOf(contract.id, declaration, closure);
    adapters.push({ id: contract.id, digest });
    if (digest !== contract.adapterDigest) {
      refusals.push({
        code: "IMPLEMENTATION_DIGEST_MISMATCH",
        path: `/${contract.id}/adapterDigest`,
        detail: `adapter closure recomputes ${digest}`,
      });
    }
  }

  return {
    ok: refusals.length === 0,
    refusals: refusals.sort(compareRefusals),
    runtimeDigest: runtime,
    adapters,
    closures,
    declarations,
    ...(approvedNodeEntries === undefined ? {} : { nodeEntries: approvedNodeEntries }),
  };
}

/**
 * What the coverage proof knows about one input esbuild reported (review P1-A).
 *
 * The three fields are deliberately separate: `absolute` is the file esbuild
 * actually consumed, `recorded` is the closure path that claims those bytes, and
 * `input` is kept verbatim so a refusal can quote what the bundler said.
 */
export interface BundlerInput {
  /** Exactly what the bundler reported, untouched. */
  readonly input: string;
  /** The file that input refers to, absolute and not symlink-resolved. */
  readonly absolute: string;
  /** The closure path claiming those bytes, or `null` outside the trusted tree. */
  readonly recorded: string | null;
}

/**
 * The closure path that claims `absolute`, or `null` outside the trusted tree.
 *
 * Package-first then repository, exactly like the walk's `recordPath`, so the
 * record and the file it names never disagree. A file outside both roots keeps
 * its instance through the FIRST `node_modules/` segment, which is the only cut
 * that does not collapse a nested install onto its hoisted twin.
 */
function recordedOf(absolute: string, roots: ClosureRoots): string | null {
  const inPackage = relative(roots.packageDir, absolute);
  if (!inPackage.startsWith("..") && !inPackage.startsWith("/")) return toPosix(inPackage);
  const inRepo = relative(roots.repoRoot, absolute);
  if (!inRepo.startsWith("..") && !inRepo.startsWith("/")) return toPosix(inRepo);
  const marker = "/node_modules/";
  const at = absolute.indexOf(marker);
  return at >= 0 ? `node_modules/${absolute.slice(at + marker.length)}` : null;
}

/**
 * Resolve one esbuild metafile input to `(absolute file, claimed closure path)`,
 * or `null` when it is not a file of the trusted tree (review P1-A).
 *
 * WHY THE OLD RULE WAS NOT INJECTIVE
 * It cut every `node_modules` path at its LAST `/node_modules/` segment, so a
 * nested install and its hoisted twin — same package name, different bytes —
 * both mapped to `node_modules/<name>/<file>`. The verifier then hashed the
 * RECONSTRUCTED path instead of the file esbuild consumed, which is why the
 * collapse was invisible: the digest it compared was not the digest of the bytes
 * that ran.
 *
 * WHY THIS RULE IS
 * The file is found first, by the bundler's own rule (`absWorkingDir`-relative,
 * which is `base`) and only then by the repository, then the package root. The
 * absolute path is what gets hashed, and the record is derived from that
 * absolute path with the walk's own rule, so `local/node_modules/dep/...` and
 * `node_modules/dep/...` stay two records. When no candidate exists the input is
 * refused: a bundler cannot have consumed a file that is not there.
 */
export function resolveBundlerInput(
  input: string,
  roots: ClosureRoots,
  base: string = roots.packageDir,
): BundlerInput | null {
  if (input.startsWith("<")) return null;
  const absolute = isAbsolute(input) ? input : trustedCandidate(input, roots, base);
  if (absolute === null) return null;
  return { input, absolute, recorded: recordedOf(absolute, roots) };
}

/** The existing file `input` names, tried in the order the trusted tree resolves. */
function trustedCandidate(input: string, roots: ClosureRoots, base: string): string | null {
  const candidates = [resolve(base, input), resolve(roots.repoRoot, input)];
  const inPackage = resolve(roots.packageDir, input);
  if (inPackage !== candidates[0]) candidates.push(inPackage);
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  return null;
}

/**
 * Map one input esbuild reported to the machine-independent path a closure
 * records, or `null` when the input is not a file of the trusted tree.
 *
 * Kept as the path-only view of `resolveBundlerInput`, so the two can never
 * disagree about which record an input claims.
 */
export function normaliseBundlerInput(input: string, roots: ClosureRoots): string | null {
  return resolveBundlerInput(input, roots)?.recorded ?? null;
}

/**
 * One file esbuild actually loaded, captured inside an `onLoad` plugin from the
 * exact bytes returned to esbuild (review P1-A / P1-D).
 *
 * WHY THIS CLOSES THE TOCTOU GAP
 * Hashing a file after `esbuild.build()` returns proves only what sits on disk
 * later, never what esbuild compiled. Reading the file ONCE inside `onLoad`,
 * hashing that exact `Uint8Array`, and handing those same bytes to esbuild as
 * `contents` makes the digest a property of the consumed bytes by construction.
 */
export interface ConsumedInput {
  /** Absolute path passed to esbuild's `onLoad`. */
  readonly path: string;
  /** `realpathSync(path)` captured at load time, or `null` when unresolvable. */
  readonly realpath: string | null;
  /** SHA-256 digest of the exact `Uint8Array` returned to esbuild as `contents`. */
  readonly digest: string;
  /** Exact byte length of `contents`. */
  readonly bytes: number;
}

export interface ConsumedBytesPlugin {
  readonly plugin: Plugin;
  /** Every file load observed by `onLoad`, in load order. */
  readonly consumed: readonly ConsumedInput[];
}

const LOADER_BY_EXT: Readonly<Record<string, Loader>> = {
  ".ts": "ts",
  ".mts": "ts",
  ".cts": "ts",
  ".tsx": "tsx",
  ".js": "js",
  ".mjs": "js",
  ".cjs": "js",
  ".jsx": "jsx",
  ".json": "json",
  ".css": "css",
  ".txt": "text",
};

function loaderForPath(filePath: string): Loader {
  const ext = extname(filePath).toLowerCase();
  const loader = LOADER_BY_EXT[ext];
  if (loader === undefined) {
    throw new Error(`consumed-bytes plugin does not know an esbuild loader for ${filePath}`);
  }
  return loader;
}

/**
 * An esbuild plugin that reads every `"file"` input ONCE inside `onLoad`,
 * hashes those exact bytes, and returns them as `contents` to esbuild.
 *
 * Neither esbuild nor the verifier ever reads a file a second time, so a
 * modification between bundling and verification (even if restored) is either
 * detected (tampered bytes were consumed) or harmless by construction (clean
 * bytes were consumed and verified).
 */
export function createConsumedBytesPlugin(options: { readonly read?: ReadBytes } = {}): ConsumedBytesPlugin {
  const read = options.read ?? defaultRead;
  const consumed: ConsumedInput[] = [];
  const plugin: Plugin = {
    name: "focus-consumed-bytes",
    setup(build) {
      build.onLoad({ filter: /.*/, namespace: "file" }, (args) => {
        const raw = read(args.path);
        const bytes = new Uint8Array(raw.byteLength);
        bytes.set(raw);
        const digest = digestOfBytes(bytes);
        const real = realpathOf(args.path);
        consumed.push({
          path: args.path,
          realpath: real,
          digest,
          bytes: bytes.byteLength,
        });
        return {
          contents: bytes,
          loader: loaderForPath(args.path),
          resolveDir: dirname(args.path),
        };
      });
    },
  };
  return { plugin, consumed };
}

/**
 * Every input the bundler consumed must be a recorded module of a verified
 * closure (spec §2.2, review P1-A).
 *
 * WHY THIS IS THE EQUIVALENCE PROOF
 * `runtimeDigest` and `adapterDigest` are computed by a static walk; esbuild
 * computes its own graph. This function compares the two in the only direction
 * that can be dishonest: a byte that reaches the artifact without appearing in
 * the closure. The static walk over-covers (it reads `import type` lines, which
 * the bundler drops) and must, because over-coverage only makes the digest
 * stricter. Under-coverage is refused here, before the artifact is assembled.
 *
 * WHY CONSUMED BYTES ARE VERIFIED WITHOUT A SECOND READ (review P1-A r4)
 * Passing `ConsumedInput` records from `createConsumedBytesPlugin` verifies the
 * exact digest esbuild's `onLoad` computed on the bytes it returned as
 * `contents`, never re-reading disk after `esbuild.build()` returns. When
 * `metafileInputs` is also supplied, every non-synthetic entry in esbuild's
 * metafile must be accounted for in `inputs`, so no file can bypass the plugin.
 */
export function verifyBundlerCoverage(
  inputs: readonly (string | ConsumedInput)[],
  closures: ReadonlyMap<string, Closure>,
  roots: ClosureRoots,
  base: string = roots.packageDir,
  metafileInputs?: readonly string[],
): Refusal[] {
  const recorded = new Map<string, ClosureModule>();
  for (const closure of closures.values()) for (const module of closure.modules) recorded.set(module.path, module);
  const refusals: Refusal[] = [];
  const seen = new Set<string>();
  const capturedAbs = new Set<string>();
  const capturedReal = new Set<string>();

  for (const entry of inputs) {
    if (typeof entry === "string") {
      const resolved = resolveBundlerInput(entry, roots, base);
      if (resolved === null || resolved.recorded === null) {
        refusals.push({ code: "IMPLEMENTATION_CLOSURE_INCOMPLETE", path: "/bundle", detail: `bundler consumed ${entry}, which is outside the trusted tree` });
        continue;
      }
      if (seen.has(resolved.absolute)) continue;
      seen.add(resolved.absolute);
      const path = resolved.recorded;
      const module = recorded.get(path);
      if (module === undefined) {
        refusals.push({ code: "IMPLEMENTATION_CLOSURE_INCOMPLETE", path: `/${path}`, detail: "bundler consumed a module no closure recorded" });
        continue;
      }
      const real = realpathOf(resolved.absolute);
      const claimed = realpathOf(absoluteOfRecorded(path, roots));
      if (real === null || claimed === null || real !== claimed) {
        refusals.push({
          code: "IMPLEMENTATION_CLOSURE_INCOMPLETE",
          path: `/${path}`,
          detail: "the bundled input and the recorded module are not the same file",
        });
        continue;
      }
      if (digestOfBytes(defaultRead(resolved.absolute)) !== module.digest) {
        refusals.push({ code: "IMPLEMENTATION_DIGEST_MISMATCH", path: `/${path}`, detail: "the recorded digest no longer describes the bytes" });
      }
      continue;
    }

    const resolved = resolveBundlerInput(entry.path, roots, base);
    if (resolved === null || resolved.recorded === null) {
      refusals.push({ code: "IMPLEMENTATION_CLOSURE_INCOMPLETE", path: "/bundle", detail: `bundler consumed ${entry.path}, which is outside the trusted tree` });
      continue;
    }
    capturedAbs.add(resolved.absolute);
    if (entry.realpath !== null) capturedReal.add(entry.realpath);
    // Deduplicate by `(absolute, digest)`, never by path alone: if a file were
    // loaded twice with different bytes mid-build, both digests are verified.
    const dedupeKey = `${resolved.absolute}\u0000${entry.digest}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const path = resolved.recorded;
    const module = recorded.get(path);
    if (module === undefined) {
      refusals.push({ code: "IMPLEMENTATION_CLOSURE_INCOMPLETE", path: `/${path}`, detail: "bundler consumed a module no closure recorded" });
      continue;
    }
    const claimed = realpathOf(absoluteOfRecorded(path, roots));
    if (entry.realpath === null || claimed === null || entry.realpath !== claimed) {
      refusals.push({
        code: "IMPLEMENTATION_CLOSURE_INCOMPLETE",
        path: `/${path}`,
        detail: "the bundled input and the recorded module are not the same file",
      });
      continue;
    }
    if (entry.digest !== module.digest) {
      refusals.push({ code: "IMPLEMENTATION_DIGEST_MISMATCH", path: `/${path}`, detail: "the bytes esbuild consumed do not match the recorded digest" });
    }
  }

  if (metafileInputs !== undefined) {
    for (const metaInput of metafileInputs) {
      if (metaInput === "<stdin>") continue;
      const resolved = resolveBundlerInput(metaInput, roots, base);
      if (resolved === null || resolved.recorded === null) {
        refusals.push({ code: "IMPLEMENTATION_CLOSURE_INCOMPLETE", path: "/bundle", detail: `bundler consumed ${metaInput}, which is outside the trusted tree` });
        continue;
      }
      const real = realpathOf(resolved.absolute);
      const accounted = capturedAbs.has(resolved.absolute) || (real !== null && capturedReal.has(real));
      if (!accounted) {
        refusals.push({
          code: "IMPLEMENTATION_CLOSURE_INCOMPLETE",
          path: `/${resolved.recorded}`,
          detail: `bundler metafile reported ${metaInput}, which was not captured by the consumed-bytes plugin`,
        });
      }
    }
  }

  return refusals.sort(compareRefusals);
}

/** `realpathSync`, answered as `null` for a path that does not exist. */
function realpathOf(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/**
 * One digest over the closures this build verified (review P1-D, r11).
 *
 * WHY THE CACHE NEEDS IT
 * The DS bundle cache is keyed on what the build depends on. A key computed from
 * a hand-written list of filenames is a claim, not a proof: it can miss a module
 * the bundle really reads. This digest is computed from the verification result
 * itself — the runtime digest, every adapter digest and the Node-conditioned
 * entries the record approves — so the key says "this exact verified build" and
 * a change anywhere in the approved sets changes it.
 *
 * WHY THE NODE-ENTRY RECORD IS PART OF IT (review P1 r11, r12)
 * The record is an approved set, not a detail: `loadDs` refuses a module it does
 * not cover. Hashed only over the runtime and adapter digests, this digest was
 * blind to it — two approvals that agreed on the browser closures and disagreed
 * on the `signals.mjs` entry produced the same memo key, and the first one's
 * bundle answered for the second. r12 hashes the record's OWN digest as well as
 * its entries, so the identity commits to the artifact and not only to a list
 * derived from it.
 */
export function verifiedClosureDigest(verification: ClosureVerification): string {
  const nodeEntries = verification.closures.get(SSR_NODE_CLOSURE_KEY)?.modules ?? [];
  return digestOf({
    format: IMPLEMENTATION_FORMAT,
    runtime: verification.runtimeDigest,
    adapters: verification.adapters.map((adapter) => ({ id: adapter.id, digest: adapter.digest })) as unknown as JsonValue,
    nodeRecord: verification.nodeEntries?.recordDigest ?? null,
    nodeEntries: nodeEntries.map((module) => ({ path: module.path, digest: module.digest })) as unknown as JsonValue,
  });
}

/**
 * Where a recorded closure path lives on disk, for a byte re-read.
 *
 * `recordPath` is NOT injective by inspection: it writes a path relative to the
 * package when the file is inside it, and relative to the repository otherwise,
 * so a recorded DS module reads `packages/components-preact/src/...` and a
 * recorded dependency reads `node_modules/preact/...`. The inverse therefore
 * tries the package root first — the same order the walk uses — and falls back
 * to the repository root. Assuming one root instead of guessing right resolves
 * every DS module to `<package>/packages/components-preact/src/...`, a file
 * that does not exist, and the byte check then fails on a module it should have
 * confirmed.
 */
export function absoluteOfRecorded(recorded: string, roots: ClosureRoots): string {
  const inPackage = join(roots.packageDir, recorded);
  if (existsSync(inPackage)) return inPackage;
  return join(roots.repoRoot, recorded);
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
