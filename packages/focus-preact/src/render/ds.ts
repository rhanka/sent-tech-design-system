/**
 * Loading the real Preact DS components on the server.
 *
 * `packages/components-preact` publishes TypeScript sources and no committed
 * `dist/` in this branch, so the SSR renderer cannot import it directly: Node
 * would have to understand JSX. It is therefore bundled once per build with
 * esbuild, cached under `.focus-cache/`, and imported as ESM. `preact`,
 * `preact/hooks`, `@preact/signals` and `lucide-preact` stay external, so the
 * SSR bundle shares the single Preact instance of this process — two copies of
 * Preact would break hooks, and a duplicated renderer would break hydration
 * parity later.
 *
 * WHY THE CACHE KEY COVERS CLOSURE + FULL BUILD RECIPE + ENTRY IDENTITY (P1-D, P2-E)
 * Any change to a DS module, its dependencies, the verified implementation
 * closure, the build recipe (`external`, `platform`, `target`, `jsx`,
 * `jsxImportSource`, `format`, `legalComments`, `entryModules`), or the exact
 * synthetic entry source produces a different cache key and cannot reuse a
 * stale bundle from `.focus-cache/`.
 *
 * WHY THE SIDECAR ATTESTS TO CONSUMED INPUTS AND RECIPE, NOT ONLY OUTPUT (P1-D)
 * The SSR esbuild invocation uses the same `createConsumedBytesPlugin` as the
 * client bundle: every input file is read ONCE in `onLoad`, hashed from the
 * exact `Uint8Array` returned as `contents`, and verified against the verified
 * implementation closure (plus metafile completeness) BEFORE anything is
 * written to disk. The sidecar proof binds the consumed input digests, the
 * build recipe digest, the cache key and the output bundle digest together;
 * reuse requires every one of those bindings to match both the bytes on disk
 * and the current verified closure.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { digestOf, digestOfBytes, digestOfText } from "../canonical.js";
import type { JsonValue } from "../canonical.js";
import { collectClosure, createConsumedBytesPlugin, resolveBundlerInput, verifyBundlerCoverage } from "../implementation.js";
import type { Closure, ClosureModule, ClosureRoots, ConsumedInput, ReadBytes } from "../implementation.js";
import type { FocusPaths } from "../root.js";
import type { DsModule } from "../adapters/types.js";

/** The five F1 components, as DS modules (file name without extension). */
export const DS_MODULES = ["Card", "Tag", "Tile", "DataTable", "Tabs"] as const;

export const DS_EXTERNALS = ["preact", "preact/hooks", "preact/jsx-runtime", "@preact/signals", "lucide-preact"] as const;

export const DS_PROOF_FORMAT = "focus-ssr-ds-proof/v2" as const;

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
}

export const DEFAULT_DS_BUILD_RECIPE: DsBuildRecipe = {
  format: "esm",
  platform: "neutral",
  target: "es2022",
  jsx: "automatic",
  jsxImportSource: "preact",
  external: [...DS_EXTERNALS],
  legalComments: "none",
  entryModules: [...DS_MODULES],
};

export interface DsProofInput {
  readonly path: string;
  readonly digest: string;
}

/** Sidecar proof written next to an SSR DS bundle (review P1-D). */
export interface DsProof {
  readonly format: typeof DS_PROOF_FORMAT;
  readonly cacheKey: string;
  readonly recipeDigest: string;
  readonly inputsDigest: string;
  readonly inputs: readonly DsProofInput[];
  readonly bundleDigest: string;
  readonly proofDigest: string;
}

export interface DsLoadResult {
  readonly module: DsModule;
  readonly bundleBytes: number;
  readonly bundlePath: string;
  readonly cacheKey: string;
  readonly built: boolean;
  readonly proof: DsProof;
}

export interface DsCacheKeyOptions {
  readonly recipe?: Partial<DsBuildRecipe>;
  readonly entrySource?: string;
}

export interface LoadDsOptions {
  readonly verifiedDigest?: string;
  readonly closures?: ReadonlyMap<string, Closure>;
  readonly recipe?: Partial<DsBuildRecipe>;
  readonly entrySource?: string;
  readonly read?: ReadBytes;
}

function readIfPresent(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

function readBytesIfPresent(path: string): Uint8Array | null {
  try {
    return readFileSync(path);
  } catch {
    return null;
  }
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
  };
}

/** Synthetic SSR entry source exporting every module in `recipe.entryModules`. */
export function dsEntrySource(paths: FocusPaths, recipe: DsBuildRecipe = DEFAULT_DS_BUILD_RECIPE): string {
  const lines = recipe.entryModules.map(
    (module) => `export { ${module} } from ${JSON.stringify(join(paths.componentsPreactSrc, `${module}.tsx`))};`,
  );
  return `${lines.join("\n")}\n`;
}

/** Canonical digest of the complete SSR build recipe and entry-source identity (review P2-E). */
export function dsRecipeDigest(recipe: DsBuildRecipe, entrySourceText: string): string {
  return digestOf({
    format: "focus-ssr-ds-recipe/v1",
    buildFormat: recipe.format,
    platform: recipe.platform,
    target: recipe.target,
    jsx: recipe.jsx,
    jsxImportSource: recipe.jsxImportSource,
    external: [...recipe.external],
    legalComments: recipe.legalComments,
    entryModules: [...recipe.entryModules],
    entryDigest: digestOfText(entrySourceText),
  });
}

/**
 * The source closure of the DS entry modules: every file and package their
 * imports reach, each with the digest of its bytes.
 */
function dsSourceClosure(paths: FocusPaths, entryModules: readonly string[] = DS_MODULES): Closure {
  const entries = entryModules.map((module) => ({
    root: "repository" as const,
    path: `packages/components-preact/src/${module}.tsx`,
  }));
  return collectClosure({ packageDir: paths.packageRoot, repoRoot: paths.repoRoot }, entries);
}

/** Stable description of what the SSR bundle is built from (review P1-D, P2-E). */
export function dsCacheKey(paths: FocusPaths, verifiedDigest?: string, options: DsCacheKeyOptions = {}): string {
  const recipe = dsRecipeOf(options.recipe);
  const entry = options.entrySource ?? dsEntrySource(paths, recipe);
  const closure = dsSourceClosure(paths, recipe.entryModules);
  return digestOf({
    format: "focus-ssr-ds-cache/v2",
    verified: verifiedDigest ?? null,
    recipe: dsRecipeDigest(recipe, entry),
    modules: closure.modules as unknown as JsonValue[],
    packages: closure.packages as unknown as JsonValue[],
  });
}

function computeDsInputsDigest(inputs: readonly DsProofInput[]): string {
  return digestOf({
    format: "focus-ssr-ds-inputs/v1",
    inputs: inputs as unknown as JsonValue[],
  });
}

function computeDsProofDigest(parts: {
  readonly cacheKey: string;
  readonly recipeDigest: string;
  readonly inputsDigest: string;
  readonly bundleDigest: string;
}): string {
  return digestOf({
    format: DS_PROOF_FORMAT,
    cacheKey: parts.cacheKey,
    recipeDigest: parts.recipeDigest,
    inputsDigest: parts.inputsDigest,
    bundleDigest: parts.bundleDigest,
  });
}

/** The sidecar proof written next to a bundle, or `null` when it is unusable. */
function readProof(path: string): DsProof | null {
  const text = readIfPresent(path);
  if (text.length === 0) return null;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (
      parsed.format !== DS_PROOF_FORMAT ||
      typeof parsed.cacheKey !== "string" ||
      typeof parsed.recipeDigest !== "string" ||
      typeof parsed.inputsDigest !== "string" ||
      typeof parsed.bundleDigest !== "string" ||
      typeof parsed.proofDigest !== "string" ||
      !Array.isArray(parsed.inputs)
    ) {
      return null;
    }
    const inputs: DsProofInput[] = [];
    for (const item of parsed.inputs) {
      if (item === null || typeof item !== "object" || Array.isArray(item)) return null;
      const record = item as { path?: unknown; digest?: unknown };
      if (typeof record.path !== "string" || typeof record.digest !== "string") return null;
      inputs.push({ path: record.path, digest: record.digest });
    }
    return {
      format: DS_PROOF_FORMAT,
      cacheKey: parsed.cacheKey,
      recipeDigest: parsed.recipeDigest,
      inputsDigest: parsed.inputsDigest,
      inputs,
      bundleDigest: parsed.bundleDigest,
      proofDigest: parsed.proofDigest,
    };
  } catch {
    return null;
  }
}

function moduleMapOf(closures: ReadonlyMap<string, Closure>): Map<string, ClosureModule> {
  const out = new Map<string, ClosureModule>();
  for (const closure of closures.values()) {
    for (const module of closure.modules) out.set(module.path, module);
  }
  return out;
}

function isTrustedProof(
  proof: DsProof | null,
  cached: Uint8Array | null,
  expected: {
    readonly cacheKey: string;
    readonly recipeDigest: string;
    readonly recipe: DsBuildRecipe;
    readonly sourceModules: ReadonlyMap<string, ClosureModule>;
    readonly verifiedModules: ReadonlyMap<string, ClosureModule> | null;
  },
): proof is DsProof {
  if (proof === null || cached === null) return false;
  if (proof.format !== DS_PROOF_FORMAT) return false;
  if (proof.cacheKey !== expected.cacheKey) return false;
  if (proof.recipeDigest !== expected.recipeDigest) return false;
  if (proof.bundleDigest !== digestOfBytes(cached)) return false;
  if (proof.inputs.length === 0) return false;

  const seenPaths = new Set<string>();
  let previousPath: string | null = null;
  for (const item of proof.inputs) {
    if (previousPath !== null && !(previousPath < item.path)) return false;
    previousPath = item.path;
    seenPaths.add(item.path);
    const sourceModule = expected.sourceModules.get(item.path);
    if (sourceModule === undefined || sourceModule.digest !== item.digest) return false;
    if (expected.verifiedModules !== null) {
      const verifiedModule = expected.verifiedModules.get(item.path);
      if (verifiedModule === undefined || verifiedModule.digest !== item.digest) return false;
    }
  }
  for (const module of expected.recipe.entryModules) {
    if (!seenPaths.has(`packages/components-preact/src/${module}.tsx`)) return false;
  }
  if (proof.inputsDigest !== computeDsInputsDigest(proof.inputs)) return false;
  if (proof.proofDigest !== computeDsProofDigest(proof)) return false;
  return true;
}

function proofInputsFromConsumed(
  consumed: readonly ConsumedInput[],
  roots: ClosureRoots,
  base: string,
): DsProofInput[] {
  const byPath = new Map<string, string>();
  for (const item of consumed) {
    const resolved = resolveBundlerInput(item.path, roots, base);
    if (resolved === null || resolved.recorded === null) {
      throw new Error(`SSR bundler consumed ${item.path}, which is outside the trusted tree`);
    }
    const existing = byPath.get(resolved.recorded);
    if (existing !== undefined && existing !== item.digest) {
      throw new Error(`SSR bundler consumed two different byte sequences for ${resolved.recorded}`);
    }
    byPath.set(resolved.recorded, item.digest);
  }
  return [...byPath.entries()]
    .sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0))
    .map(([path, digest]) => ({ path, digest }));
}

/** Build (or reuse, after re-verifying inputs, recipe and bytes) the SSR DS bundle and import it. */
export async function loadDs(paths: FocusPaths, options: LoadDsOptions = {}): Promise<DsLoadResult> {
  const recipe = dsRecipeOf(options.recipe);
  const entry = options.entrySource ?? dsEntrySource(paths, recipe);
  const recipeDigest = dsRecipeDigest(recipe, entry);
  const sourceClosure = dsSourceClosure(paths, recipe.entryModules);
  const cacheKey = digestOf({
    format: "focus-ssr-ds-cache/v2",
    verified: options.verifiedDigest ?? null,
    recipe: recipeDigest,
    modules: sourceClosure.modules as unknown as JsonValue[],
    packages: sourceClosure.packages as unknown as JsonValue[],
  });

  const bundlePath = join(paths.cacheDir, `ds-${cacheKey.slice(7, 23)}.mjs`);
  const proofPath = `${bundlePath.slice(0, -".mjs".length)}.proof.json`;
  const sourceClosures = new Map<string, Closure>([["\u0000ds-ssr", sourceClosure]]);
  const sourceModules = moduleMapOf(sourceClosures);
  const verifiedModules = options.closures === undefined ? null : moduleMapOf(options.closures);

  let built = false;
  const cached = readBytesIfPresent(bundlePath);
  const existingProof = readProof(proofPath);
  let activeProof: DsProof;
  let bundleBytes: number;

  if (
    isTrustedProof(existingProof, cached, {
      cacheKey,
      recipeDigest,
      recipe,
      sourceModules,
      verifiedModules,
    })
  ) {
    activeProof = existingProof;
    bundleBytes = cached!.byteLength;
  } else {
    const { build } = await import("esbuild");
    const roots: ClosureRoots = { packageDir: paths.packageRoot, repoRoot: paths.repoRoot };
    const tracker = createConsumedBytesPlugin({ read: options.read });
    const result = await build({
      stdin: { contents: entry, resolveDir: paths.packageRoot, loader: "ts" },
      bundle: true,
      write: false,
      metafile: true,
      format: recipe.format,
      platform: recipe.platform,
      target: recipe.target,
      jsx: recipe.jsx,
      jsxImportSource: recipe.jsxImportSource,
      external: [...recipe.external],
      absWorkingDir: paths.packageRoot,
      logLevel: "silent",
      legalComments: recipe.legalComments,
      plugins: [tracker.plugin],
    });

    const output = result.outputFiles?.[0];
    if (output === undefined) throw new Error(`esbuild produced no SSR bundle for ${bundlePath}`);
    const metafileInputs = Object.keys(result.metafile?.inputs ?? {}).filter((path) => path !== "<stdin>");

    // Verify the EXACT consumed bytes against the source closure AND (when
    // supplied by the exporter) the verified snapshot closures BEFORE writing
    // anything to `.focus-cache/` (review P1-D).
    const sourceCoverage = verifyBundlerCoverage(
      tracker.consumed,
      sourceClosures,
      roots,
      paths.packageRoot,
      metafileInputs,
    );
    const verifiedCoverage =
      options.closures === undefined
        ? []
        : verifyBundlerCoverage(tracker.consumed, options.closures, roots, paths.packageRoot, metafileInputs);
    const coverage = [...sourceCoverage, ...verifiedCoverage];
    if (coverage.length > 0) {
      throw new Error(
        `the SSR bundle consumes unverified bytes (${coverage.length} refusal(s)):\n${coverage
          .map((item) => `  ${item.code} ${item.path} — ${item.detail}`)
          .join("\n")}`,
      );
    }

    const inputs = proofInputsFromConsumed(tracker.consumed, roots, paths.packageRoot);
    const consumedPaths = new Set(inputs.map((item) => item.path));
    for (const module of recipe.entryModules) {
      const expectedPath = `packages/components-preact/src/${module}.tsx`;
      if (!consumedPaths.has(expectedPath)) {
        throw new Error(`SSR bundler did not consume declared entry module ${expectedPath}`);
      }
    }
    const inputsDigest = computeDsInputsDigest(inputs);
    const bundleDigest = digestOfBytes(output.contents);
    const proofDigest = computeDsProofDigest({ cacheKey, recipeDigest, inputsDigest, bundleDigest });
    activeProof = {
      format: DS_PROOF_FORMAT,
      cacheKey,
      recipeDigest,
      inputsDigest,
      inputs,
      bundleDigest,
      proofDigest,
    };

    mkdirSync(paths.cacheDir, { recursive: true });
    writeFileSync(bundlePath, output.contents);
    writeFileSync(proofPath, `${JSON.stringify(activeProof)}\n`, "utf8");
    bundleBytes = output.contents.byteLength;
    built = true;
  }

  const module = (await import(pathToFileURL(bundlePath).href)) as DsModule;
  return {
    module,
    bundleBytes,
    bundlePath,
    cacheKey,
    built,
    proof: activeProof,
  };
}

/**
 * The client build needs the DS sources physically bundled, not external.
 * Returns the import statement for one component, from a resolve dir of
 * `packages/focus-preact/src`, so a generated client entry stays readable.
 */
export function clientImportPath(paths: FocusPaths, module: string): string {
  return join(paths.componentsPreactSrc, `${module}.tsx`);
}

export function writeCacheFile(paths: FocusPaths, name: string, contents: string): string {
  mkdirSync(paths.cacheDir, { recursive: true });
  const path = join(paths.cacheDir, name);
  writeFileSync(path, contents, "utf8");
  return path;
}
