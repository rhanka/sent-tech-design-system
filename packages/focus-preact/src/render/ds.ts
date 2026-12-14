/**
 * Loading the real Preact DS components on the server.
 *
 * `packages/components-preact` publishes TypeScript sources and no committed
 * `dist/` in this branch, so the SSR renderer cannot import it directly: Node
 * would have to understand JSX. It is therefore bundled in memory per render
 * with esbuild (`write: false`) and imported as ESM.
 *
 * WHY THERE IS NO CACHE ON DISK (review P1-G)
 * r8 kept a bundle and a sidecar proof under `.focus-cache/` and reused them
 * when the sidecar agreed with itself. Internal consistency is not provenance:
 * the digest was unkeyed, so anything able to write the directory could rewrite
 * both files coherently and the loader would execute the result. The cache is
 * gone. Every load rebuilds from the verified inputs it just hashed, so there is
 * no cache boundary left to trust. An in-process memo keyed by the input
 * identity (verified closure, recipe, toolchain, Preact instance) avoids paying
 * the bundle twice in one process, and it re-hashes every recorded input before
 * it answers — a memo that cannot re-prove its inputs is a cache in disguise.
 * Since r11 it also re-walks and re-approves the current SSR source closure
 * before it answers, because a key is an identity, not an authorization.
 *
 * WHY THE VERIFIED BYTES ARE WHAT RUNS (review P1-F)
 * The bundle is imported by a `data:` URL built from its own bytes, so the
 * module identity IS the bundle digest: two different bundles cannot collide on
 * one module, and a rebuild can never be answered by a module Node cached for an
 * earlier bundle. Nothing is written to the filesystem on the way, so there is
 * no window between "verified" and "executed" for anything to intervene in.
 *
 * WHY EVERYTHING BUT PREACT IS BUNDLED (review P1-H)
 * An external dependency is executed by Node's own loader, outside the
 * consumed-bytes check: `@preact/signals`, its core and `lucide-preact` used to
 * reach the server as four unverified module graphs. They are now inside the
 * bundle, where every one of their files is an esbuild input with a digest.
 * Preact itself must stay external — a second copy of Preact would break hooks
 * and hydration parity — so the ONE exception is verified explicitly: the three
 * Preact specifiers are resolved with Node's execution conditions (not the
 * browser order the client closure uses), every file of the instance is hashed,
 * the emitted imports are required to be exactly those file URLs, and the
 * loaded namespace is compared against this module's own Preact instance. A
 * resolution that disagrees with any of that refuses the build.
 *
 * WHAT THE PROVENANCE RECORD SAYS (review P1-D)
 * Each load returns the exact input digests esbuild consumed, the recipe digest,
 * the Preact instance digest, the esbuild version and the bundle digest. That is
 * a statement about THIS build, not a claim found on disk on the next run.
 *
 * WHY NOTHING RUNS THAT THE SNAPSHOT DID NOT APPROVE (review P1-D r10)
 * A provenance record describes what executed; it does not authorize it. Every
 * module this path would execute — the ones the bundler compiles AND the files
 * it leaves external — is now compared against two approved sets: the verified
 * closure behind `runtimeDigest`/`adapterDigest` (browser conditions) and the
 * Node-entry record (Node conditions, where `preact/hooks` is
 * `hooks.mjs` and `@preact/signals` is `signals.mjs`, not their `.module.js`
 * twins). A module in neither is refused before anything is compiled, and a
 * module with a different digest is refused too.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { version as ESBUILD_VERSION } from "esbuild";
import { jsx as hostJsx } from "preact/jsx-runtime";
import { options as hostOptions } from "preact";
import { useState as hostUseState } from "preact/hooks";
import { digestOf, digestOfBytes, digestOfText } from "../canonical.js";
import type { JsonValue } from "../canonical.js";
import {
  NODE_EXECUTION_CONDITIONS,
  SSR_ENTRY_MODULES,
  SSR_PREACT_SPECIFIERS,
  absoluteOfRecorded,
  collectClosure,
  createConsumedBytesPlugin,
  moduleSpecifiersOf,
  resolveBundlerInput,
  ssrEntryPoints,
  ssrPreactClosure,
  verifyBundlerCoverage,
} from "../implementation.js";
import type { Closure, ClosureModule, ClosureRoots, ConsumedInput, ReadBytes } from "../implementation.js";
import { RefusalError } from "../codes.js";
import type { FocusPaths } from "../root.js";
import type { DsModule } from "../adapters/types.js";

/** The five F1 components, as DS modules (file name without extension). */
export const DS_MODULES = SSR_ENTRY_MODULES;

/**
 * The only SSR dependencies that stay outside the bundle: the three entry points
 * of ONE Preact instance. Everything else is bundled and therefore consumed-byte
 * verified.
 */
export const DS_EXTERNALS = SSR_PREACT_SPECIFIERS;

export const DS_PROVENANCE_FORMAT = "focus-ssr-ds-provenance/v1";
export const DS_PREACT_FORMAT = "focus-ssr-preact-instance/v1";

/** Complete SSR esbuild recipe: every option that affects the generated bundle. */
export interface DsBuildRecipe {
  readonly format: "esm" | "cjs" | "iife";
  readonly platform: "neutral" | "node" | "browser";
  readonly target: string;
  readonly jsx: "automatic" | "transform" | "preserve";
  readonly jsxImportSource: string;
  readonly external: readonly string[];
  readonly legalComments: "none" | "inline" | "eof" | "linked" | "external";
  readonly entryModules: readonly string[];
  /** Resolution fields, in esbuild's order: `module` first, as the walk resolves. */
  readonly mainFields: readonly string[];
  /** `exports` conditions of the resolution: Node's order, not the browser's. */
  readonly conditions: readonly string[];
  /**
   * The TypeScript configuration, verbatim (review P2-E).
   *
   * Passing `tsconfigRaw` also disables esbuild's tsconfig discovery, so the
   * compiler configuration is an INPUT of the build instead of whatever file
   * happens to sit above a source file. It is part of the recipe digest.
   */
  readonly tsconfigRaw: string;
}

export const DEFAULT_DS_BUILD_RECIPE: DsBuildRecipe = {
  format: "esm",
  platform: "node",
  target: "es2022",
  jsx: "automatic",
  jsxImportSource: "preact",
  external: [...DS_EXTERNALS],
  legalComments: "none",
  entryModules: [...DS_MODULES],
  mainFields: ["module", "main"],
  conditions: [...NODE_EXECUTION_CONDITIONS],
  tsconfigRaw: '{"compilerOptions":{"jsx":"react-jsx","jsxImportSource":"preact","verbatimModuleSyntax":true}}',
};

/** What produced the bundle, beyond the recipe: the compiler that ran (review P2-E). */
export interface DsToolchain {
  readonly esbuild: string;
}

export interface DsProvenanceInput {
  readonly path: string;
  readonly digest: string;
}

/** One verified Preact entry point, as the bundle imports it. */
export interface DsPreactFile {
  readonly specifier: string;
  readonly path: string;
  readonly url: string;
  readonly digest: string;
}

/** The single Preact instance the SSR bundle is allowed to load (review P1-H). */
export interface DsPreactInstance {
  readonly format: typeof DS_PREACT_FORMAT;
  readonly version: string;
  /** Recorded package directory every file of the instance lives under. */
  readonly packagePath: string;
  readonly entry: readonly DsPreactFile[];
  readonly files: readonly DsProvenanceInput[];
  readonly digest: string;
}

/** What one load was built from. `digest` covers the whole record (review P1-D). */
export interface DsProvenance {
  readonly format: typeof DS_PROVENANCE_FORMAT;
  readonly recipeDigest: string;
  readonly inputsDigest: string;
  readonly inputs: readonly DsProvenanceInput[];
  readonly bundleDigest: string;
  readonly preactDigest: string;
  readonly esbuild: string;
  readonly digest: string;
}

export interface DsLoadResult {
  readonly module: DsModule;
  /** `data:` URL of the verified bytes: the module identity is the digest (P1-F). */
  readonly moduleSpecifier: string;
  /** Every module specifier the emitted bundle imports: the verified Preact URLs. */
  readonly bundleImports: readonly string[];
  readonly bundleBytes: number;
  readonly bundleDigest: string;
  /** `true` when this call ran esbuild; `false` when the in-process memo answered. */
  readonly built: boolean;
  readonly inputs: readonly DsProvenanceInput[];
  readonly inputsDigest: string;
  readonly provenance: DsProvenance;
  readonly preact: DsPreactInstance;
  readonly toolchain: DsToolchain;
  /** Identity of this build: what the in-process memo is keyed on. */
  readonly key: string;
}

export interface LoadDsOptions {
  readonly verifiedDigest?: string;
  /**
   * The approved module sets: the verified adapter/runtime closures plus the
   * entries of the Node-entry record (`focus-ssr-node-entries/v1`, review P1-D r10,
   * r12). Every module the load would execute must appear here with an equal
   * digest, or nothing is built.
   */
  readonly closures?: ReadonlyMap<string, Closure>;
  readonly recipe?: Partial<DsBuildRecipe>;
  readonly entrySource?: string;
  readonly read?: ReadBytes;
}

export interface DsBuildKeyOptions {
  readonly verifiedDigest?: string;
  readonly recipe?: Partial<DsBuildRecipe>;
  readonly entrySource?: string;
  readonly toolchain?: DsToolchain;
  readonly preact?: DsPreactInstance;
  readonly read?: ReadBytes;
}

/** Merge optional overrides with the default SSR build recipe. */
export function dsRecipeOf(overrides?: Partial<DsBuildRecipe>): DsBuildRecipe {
  return {
    format: overrides?.format ?? DEFAULT_DS_BUILD_RECIPE.format,
    platform: overrides?.platform ?? DEFAULT_DS_BUILD_RECIPE.platform,
    target: overrides?.target ?? DEFAULT_DS_BUILD_RECIPE.target,
    jsx: overrides?.jsx ?? DEFAULT_DS_BUILD_RECIPE.jsx,
    jsxImportSource: overrides?.jsxImportSource ?? DEFAULT_DS_BUILD_RECIPE.jsxImportSource,
    external: overrides?.external ? [...overrides.external] : [...DEFAULT_DS_BUILD_RECIPE.external],
    legalComments: overrides?.legalComments ?? DEFAULT_DS_BUILD_RECIPE.legalComments,
    entryModules: overrides?.entryModules ? [...overrides.entryModules] : [...DEFAULT_DS_BUILD_RECIPE.entryModules],
    mainFields: overrides?.mainFields ? [...overrides.mainFields] : [...DEFAULT_DS_BUILD_RECIPE.mainFields],
    conditions: overrides?.conditions ? [...overrides.conditions] : [...DEFAULT_DS_BUILD_RECIPE.conditions],
    tsconfigRaw: overrides?.tsconfigRaw ?? DEFAULT_DS_BUILD_RECIPE.tsconfigRaw,
  };
}

/**
 * Synthetic SSR entry source: every module of the recipe, plus the instance
 * probe (review P1-H).
 *
 * The probe exports the three Preact bindings the components themselves use, so
 * the loader can prove AFTER the import that the bundle resolved to the very
 * instance this process already holds — one Preact, no duplicate.
 */
export function dsEntrySource(paths: FocusPaths, recipe: DsBuildRecipe = DEFAULT_DS_BUILD_RECIPE): string {
  const lines = recipe.entryModules.map(
    (module) => `export { ${module} } from ${JSON.stringify(join(paths.componentsPreactSrc, `${module}.tsx`))};`,
  );
  lines.push(
    'import { options as __focusOptions } from "preact";',
    'import { useState as __focusUseState } from "preact/hooks";',
    'import { jsx as __focusJsx } from "preact/jsx-runtime";',
    "export const __focusProbe = { options: __focusOptions, useState: __focusUseState, jsx: __focusJsx };",
  );
  return `${lines.join("\n")}\n`;
}

/** The esbuild that is running, recorded so a version change changes the identity. */
export function dsToolchain(esbuildVersion: string = ESBUILD_VERSION): DsToolchain {
  return { esbuild: esbuildVersion };
}

/** Canonical digest of the complete SSR build recipe, entry source and toolchain (review P2-E). */
export function dsRecipeDigest(recipe: DsBuildRecipe, entrySourceText: string, toolchain: DsToolchain = dsToolchain()): string {
  return digestOf({
    format: "focus-ssr-ds-recipe/v2",
    buildFormat: recipe.format,
    platform: recipe.platform,
    target: recipe.target,
    jsx: recipe.jsx,
    jsxImportSource: recipe.jsxImportSource,
    external: [...recipe.external],
    legalComments: recipe.legalComments,
    entryModules: [...recipe.entryModules],
    mainFields: [...recipe.mainFields],
    conditions: [...recipe.conditions],
    tsconfigDigest: digestOfText(recipe.tsconfigRaw),
    esbuild: toolchain.esbuild,
    entryDigest: digestOfText(entrySourceText),
  });
}

/** `preact`'s declared pin, read from this package's manifest. */
function pinnedPreactVersion(paths: FocusPaths): string {
  const manifest = JSON.parse(readFileSync(join(paths.packageRoot, "package.json"), "utf8")) as {
    dependencies?: { [name: string]: unknown };
  };
  const declared = manifest.dependencies?.preact;
  return typeof declared === "string" ? declared : "";
}

/**
 * Resolve, hash and describe the one Preact instance SSR may load (review P1-H).
 *
 * The walk uses Node's execution conditions because that is what the server
 * runs: the browser order would hash `dist/preact.module.js` and
 * `hooks/dist/hooks.module.js`, files Node never loads, while leaving
 * `dist/preact.mjs` and `hooks/dist/hooks.mjs` — the ones it does — outside every
 * digest. The three specifiers must belong to ONE package directory and ONE
 * release, the release must be the pin this package declares, and every file of
 * the instance must live under that single directory: a nested duplicate is the
 * failure this refuses.
 */
export function dsPreactInstance(
  paths: FocusPaths,
  options: { readonly read?: ReadBytes; readonly pinnedVersion?: string } = {},
): DsPreactInstance {
  const roots: ClosureRoots = { packageDir: paths.packageRoot, repoRoot: paths.repoRoot };
  const read = options.read ?? ((path: string) => readFileSync(path));
  const closure = ssrPreactClosure(roots, read);

  const entry: DsPreactFile[] = [];
  let packagePath: string | null = null;
  let version: string | null = null;
  for (const specifier of DS_EXTERNALS) {
    const record = closure.packages.find((candidate) => candidate.specifier === specifier);
    if (record === undefined) throw new Error(`the SSR Preact instance does not resolve ${specifier}`);
    if (record.name !== "preact") throw new Error(`${specifier} resolved to ${record.name}, not preact`);
    const marker = `node_modules/${record.name}`;
    const at = record.path.indexOf(marker);
    if (at < 0) throw new Error(`the SSR Preact entry ${record.path} is outside a node_modules tree`);
    const prefix = record.path.slice(0, at + marker.length);
    if (packagePath !== null && packagePath !== prefix) {
      throw new Error(`the SSR Preact instance is split across ${packagePath} and ${prefix}`);
    }
    packagePath = prefix;
    if (version !== null && version !== record.version) {
      throw new Error(`the SSR Preact instance is split across ${version} and ${record.version}`);
    }
    version = record.version;
    entry.push({
      specifier,
      path: record.path,
      url: pathToFileURL(absoluteOfRecorded(record.path, roots)).href,
      digest: record.digest,
    });
  }
  if (packagePath === null || version === null) throw new Error("the SSR Preact instance is empty");

  const pinned = options.pinnedVersion ?? pinnedPreactVersion(paths);
  if (pinned !== "" && pinned !== version) {
    throw new Error(`the resolved preact ${version} is not the pinned preact ${pinned}`);
  }

  const files: DsProvenanceInput[] = [];
  for (const module of closure.modules) {
    if (!module.path.startsWith(`${packagePath}/`)) {
      throw new Error(`the SSR Preact instance reaches ${module.path}, outside ${packagePath}`);
    }
    files.push({ path: module.path, digest: module.digest });
  }

  return {
    format: DS_PREACT_FORMAT,
    version,
    packagePath,
    entry,
    files,
    digest: digestOf({
      format: DS_PREACT_FORMAT,
      version,
      packagePath,
      files: files as unknown as JsonValue[],
    }),
  };
}

/** Identity of one SSR build: what the in-process memo is keyed on. */
export function dsBuildKey(paths: FocusPaths, options: DsBuildKeyOptions = {}): string {
  const recipe = dsRecipeOf(options.recipe);
  const entry = options.entrySource ?? dsEntrySource(paths, recipe);
  const toolchain = options.toolchain ?? dsToolchain();
  const preact = options.preact ?? dsPreactInstance(paths, { ...(options.read === undefined ? {} : { read: options.read }) });
  return digestOf({
    format: "focus-ssr-ds-key/v1",
    verified: options.verifiedDigest ?? null,
    recipe: dsRecipeDigest(recipe, entry, toolchain),
    preact: preact.digest,
  });
}

interface MemoEntry {
  readonly key: string;
  readonly result: DsLoadResult;
  readonly preactDigest: string;
}

/**
 * Builds this process already ran, keyed by input identity.
 *
 * A hit is only served after every recorded input has been re-read and re-hashed,
 * and the Preact instance re-resolved: the memo shortens the build, it never
 * replaces the verification.
 */
const memo = new Map<string, MemoEntry>();

function memoHolds(entry: MemoEntry, preact: DsPreactInstance, roots: ClosureRoots, read: ReadBytes): boolean {
  if (entry.preactDigest !== preact.digest) return false;
  for (const input of entry.result.inputs) {
    let digest: string;
    try {
      digest = digestOfBytes(read(absoluteOfRecorded(input.path, roots)));
    } catch {
      return false;
    }
    if (digest !== input.digest) return false;
  }
  return true;
}

function computeInputsDigest(inputs: readonly DsProvenanceInput[]): string {
  return digestOf({ format: "focus-ssr-ds-inputs/v1", inputs: inputs as unknown as JsonValue[] });
}

function computeProvenanceDigest(parts: {
  readonly recipeDigest: string;
  readonly inputsDigest: string;
  readonly bundleDigest: string;
  readonly preactDigest: string;
  readonly esbuild: string;
}): string {
  return digestOf({
    format: DS_PROVENANCE_FORMAT,
    recipeDigest: parts.recipeDigest,
    inputsDigest: parts.inputsDigest,
    bundleDigest: parts.bundleDigest,
    preactDigest: parts.preactDigest,
    esbuild: parts.esbuild,
  });
}

/** Recorded-input paths of one build, sorted: the proof a caller can re-check. */
function inputsFromConsumed(consumed: readonly ConsumedInput[], roots: ClosureRoots, base: string): DsProvenanceInput[] {
  const byPath = new Map<string, string>();
  for (const item of consumed) {
    const resolved = resolveBundlerInput(item.path, roots, base);
    if (resolved === null || resolved.recorded === null) {
      throw new Error(`the SSR bundler consumed ${item.path}, which is outside the trusted tree`);
    }
    const existing = byPath.get(resolved.recorded);
    if (existing !== undefined && existing !== item.digest) {
      throw new Error(`the SSR bundler consumed two different byte sequences for ${resolved.recorded}`);
    }
    byPath.set(resolved.recorded, item.digest);
  }
  return [...byPath.entries()]
    .sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0))
    .map(([path, digest]) => ({ path, digest }));
}

/** The esbuild plugin that binds every Preact import to the verified instance. */
function preactBindingPlugin(preact: DsPreactInstance): import("esbuild").Plugin {
  const urls = new Map(preact.entry.map((file) => [file.specifier, file.url]));
  return {
    name: "focus-ssr-preact-binding",
    setup(build) {
      build.onResolve({ filter: /^preact$/ }, () => ({ path: urls.get("preact") as string, external: true }));
      build.onResolve({ filter: /^preact\/hooks$/ }, () => ({ path: urls.get("preact/hooks") as string, external: true }));
      build.onResolve({ filter: /^preact\/jsx-runtime$/ }, () => ({
        path: urls.get("preact/jsx-runtime") as string,
        external: true,
      }));
      build.onResolve({ filter: /^preact\// }, (args) => ({
        errors: [{ text: `the SSR bundle imports ${args.path}, which is not part of the verified preact instance` }],
      }));
    },
  };
}

/** Every module specifier of the emitted bundle must be a verified Preact URL. */
function verifyBundleImports(text: string, preact: DsPreactInstance): string[] {
  const verified = new Map(preact.entry.map((file) => [file.url, file.specifier]));
  const imports = moduleSpecifiersOf(text);
  for (const specifier of imports) {
    if (!verified.has(specifier)) {
      throw new Error(`the SSR bundle imports ${specifier}, which is not a verified preact file`);
    }
  }
  for (const file of preact.entry) {
    if (!imports.includes(file.url)) {
      throw new Error(`the SSR bundle does not import the verified ${file.specifier} (${file.path})`);
    }
  }
  return imports;
}

/** The Preact bindings the bundle actually loaded, proved identical to ours. */
function verifyPreactIdentity(module: DsModule): void {
  const probe = (module as unknown as { __focusProbe?: { options?: unknown; useState?: unknown; jsx?: unknown } })
    .__focusProbe;
  if (probe === undefined) throw new Error("the SSR bundle does not carry the preact instance probe");
  if (probe.options !== hostOptions) throw new Error("the SSR bundle loaded a different preact instance (options)");
  if (probe.useState !== hostUseState) throw new Error("the SSR bundle loaded different preact hooks");
  if (probe.jsx !== hostJsx) throw new Error("the SSR bundle loaded a different preact jsx-runtime");
}

/** Re-read the instance and refuse when its bytes moved while the bundle was built. */
function verifyPreactBytes(preact: DsPreactInstance, roots: ClosureRoots, read: ReadBytes): void {
  for (const file of preact.entry) {
    const digest = digestOfBytes(read(absoluteOfRecorded(file.path, roots)));
    if (digest !== file.digest) {
      throw new Error(`the preact instance changed while the SSR bundle was built: ${file.path}`);
    }
  }
}

/**
 * Every module the SSR path may execute, keyed by recorded path (review P1-D r10).
 *
 * The two approved sets and only them: the closures the snapshot-verified walk
 * produced (browser conditions, behind `runtimeDigest` / `adapterDigest`) and the
 * Node-conditioned entries the record approves (`focus-ssr-node-entries/v1`). A
 * caller that supplies no closure approves nothing, which is what failing closed
 * means.
 */
function approvedModulesOf(closures: ReadonlyMap<string, Closure> | undefined): Map<string, ClosureModule> {
  const approved = new Map<string, ClosureModule>();
  for (const closure of closures?.values() ?? []) for (const module of closure.modules) approved.set(module.path, module);
  return approved;
}

/**
 * Refuse every module whose bytes the snapshot did not approve (review P1-D r10).
 *
 * WHY ABSENCE IS A REFUSAL AND NOT A SKIP
 * The comparison used to reject only a module BOTH walks recorded with different
 * digests, and accept the rest silently. The node-conditioned walk legitimately
 * reaches files the browser walk never names — `preact/hooks` resolves to
 * `hooks.mjs` on Node and `hooks.module.js` in the browser — so that skip was the
 * one case that mattered: `hooks.mjs` got a locally computed digest that no
 * approved digest was ever compared with, and editing it under the same package
 * version still executed. The same held for `signals.mjs`. A module in neither
 * approved set is now refused before anything is compiled.
 */
function requireSnapshotApproved(
  modules: readonly { readonly path: string; readonly digest: string }[],
  approved: Map<string, ClosureModule>,
): void {
  for (const module of modules) {
    const known = approved.get(module.path);
    if (known === undefined) {
      throw new RefusalError(
        "IMPLEMENTATION_CLOSURE_INCOMPLETE",
        `/${module.path}`,
        "the SSR path executes a module neither the verified closure nor the snapshot's Node entries record",
      );
    }
    if (known.digest !== module.digest) {
      throw new RefusalError(
        "IMPLEMENTATION_DIGEST_MISMATCH",
        `/${module.path}`,
        `the SSR input ${module.path} is not the byte sequence the snapshot verified`,
      );
    }
  }
}

/**
 * Build the SSR DS bundle from verified inputs, import the verified bytes, and
 * prove the Preact instance on the way. Nothing is written to disk.
 */
export async function loadDs(paths: FocusPaths, options: LoadDsOptions = {}): Promise<DsLoadResult> {
  const recipe = dsRecipeOf(options.recipe);
  const entry = options.entrySource ?? dsEntrySource(paths, recipe);
  const toolchain = dsToolchain();
  const { version: liveEsbuild } = await import("esbuild");
  if (liveEsbuild !== toolchain.esbuild) {
    throw new Error(`esbuild resolved to ${liveEsbuild}, not the recorded ${toolchain.esbuild}`);
  }

  const roots: ClosureRoots = { packageDir: paths.packageRoot, repoRoot: paths.repoRoot };
  const read = options.read ?? ((path: string) => readFileSync(path));
  const approved = approvedModulesOf(options.closures);
  const preact = dsPreactInstance(paths, { read });
  // The instance SSR is about to load is the second approved set (review P1-D
  // r10): checked here, before a bundle exists, so a Node-only Preact entry that
  // the snapshot never approved cannot reach the compiler at all.
  requireSnapshotApproved(preact.files, approved);
  const recipeDigest = dsRecipeDigest(recipe, entry, toolchain);

  const sourceClosure = collectClosure(roots, ssrEntryPoints(recipe.entryModules), read, {
    conditions: NODE_EXECUTION_CONDITIONS,
  });

  // Every module this build would compile is approved by the snapshot or it is
  // not built: the node-conditioned walk may reach different FILES in
  // node_modules, never bytes no approved set records (review P1-D r10). The walk
  // runs BEFORE the memo is consulted (review P1 r11): a hit answers with the
  // bundle of an earlier load, so it is only served once the CLOSURE OF THIS LOAD
  // has been approved — a key that merely claims the same identity is not a
  // revalidation, and the approval check used to sit after the return.
  requireSnapshotApproved(sourceClosure.modules, approved);

  const key = digestOf({
    format: "focus-ssr-ds-key/v1",
    verified: options.verifiedDigest ?? null,
    recipe: recipeDigest,
    preact: preact.digest,
  });

  const remembered = memo.get(key);
  if (remembered !== undefined) {
    if (!memoHolds(remembered, preact, roots, read)) {
      memo.delete(key);
    } else {
      return { ...remembered.result, built: false };
    }
  }

  const tracker = createConsumedBytesPlugin({ read });
  const { build } = await import("esbuild");
  const result = await build({
    stdin: { contents: entry, resolveDir: paths.packageRoot, loader: "ts" },
    bundle: true,
    write: false,
    metafile: true,
    format: recipe.format,
    platform: recipe.platform,
    target: recipe.target,
    mainFields: [...recipe.mainFields],
    conditions: [...recipe.conditions],
    jsx: recipe.jsx,
    jsxImportSource: recipe.jsxImportSource,
    tsconfigRaw: recipe.tsconfigRaw,
    external: [...recipe.external],
    absWorkingDir: paths.packageRoot,
    logLevel: "silent",
    legalComments: recipe.legalComments,
    plugins: [preactBindingPlugin(preact), tracker.plugin],
  });

  const output = result.outputFiles?.[0];
  if (output === undefined) throw new Error("esbuild produced no SSR bundle");
  const metafileInputs = Object.keys(result.metafile?.inputs ?? {}).filter((path) => path !== "<stdin>");

  // Every byte esbuild consumed is a recorded module of the node-conditioned
  // closure, hashed once inside `onLoad` from the exact bytes it compiled.
  const coverage = verifyBundlerCoverage(
    tracker.consumed,
    new Map<string, Closure>([["\u0000ssr", sourceClosure]]),
    roots,
    paths.packageRoot,
    metafileInputs,
  );
  if (coverage.length > 0) {
    throw new Error(
      `the SSR bundle consumes unverified bytes (${coverage.length} refusal(s)):\n${coverage
        .map((item) => `  ${item.code} ${item.path} — ${item.detail}`)
        .join("\n")}`,
    );
  }

  const inputs = inputsFromConsumed(tracker.consumed, roots, paths.packageRoot);
  const consumedPaths = new Set(inputs.map((item) => item.path));
  for (const module of recipe.entryModules) {
    const expected = `packages/components-preact/src/${module}.tsx`;
    if (!consumedPaths.has(expected)) throw new Error(`the SSR bundler did not consume declared entry module ${expected}`);
  }

  const bundleImports = verifyBundleImports(output.text, preact);
  const bundleDigest = digestOfBytes(output.contents);
  const moduleSpecifier = `data:text/javascript;base64,${Buffer.from(output.contents).toString("base64")}`;
  const module = (await import(moduleSpecifier)) as DsModule;
  verifyPreactIdentity(module);
  verifyPreactBytes(preact, roots, read);

  const inputsDigest = computeInputsDigest(inputs);
  const provenance: DsProvenance = {
    format: DS_PROVENANCE_FORMAT,
    recipeDigest,
    inputsDigest,
    inputs,
    bundleDigest,
    preactDigest: preact.digest,
    esbuild: toolchain.esbuild,
    digest: computeProvenanceDigest({
      recipeDigest,
      inputsDigest,
      bundleDigest,
      preactDigest: preact.digest,
      esbuild: toolchain.esbuild,
    }),
  };

  const loaded: DsLoadResult = {
    module,
    moduleSpecifier,
    bundleImports,
    bundleBytes: output.contents.byteLength,
    bundleDigest,
    built: true,
    inputs,
    inputsDigest,
    provenance,
    preact,
    toolchain,
    key,
  };
  memo.set(key, { key, result: loaded, preactDigest: preact.digest });
  return loaded;
}

/**
 * The client build needs the DS sources physically bundled, not external.
 * Returns the import statement for one component, from a resolve dir of
 * `packages/focus-preact/src`, so a generated client entry stays readable.
 */
export function clientImportPath(paths: FocusPaths, module: string): string {
  return join(paths.componentsPreactSrc, `${module}.tsx`);
}
