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
 * WHY THE CACHE KEY IS A CLOSURE AND NOT AN INVENTORY (review P1-D)
 * The key used to hash five components plus four hand-written "shared" file
 * names. A list is a claim: a DS module that starts importing a fifth helper got
 * a stale cached bundle reused, and the cache rule only asked whether the cached
 * file contained the text `export`. The key now covers the CLOSURE of the five
 * entry points — every module and package their imports reach, each with its
 * digest, computed by the same walk that verifies the exporter's closures — and,
 * when the build has verified one, the verified implementation digest itself.
 *
 * WHY THE CACHED BUNDLE IS RE-VERIFIED (review P1-D)
 * A file present at the cache path is not evidence that this build wrote it. Each
 * bundle carries a sidecar proof naming the key and the digest of the bytes it
 * produced; reuse requires both to match the bytes on disk. Otherwise the bundle
 * is rebuilt, so nothing is ever imported from an unverified cache entry.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { digestOf, digestOfBytes } from "../canonical.js";
import type { JsonValue } from "../canonical.js";
import { collectClosure } from "../implementation.js";
import type { Closure } from "../implementation.js";
import type { FocusPaths } from "../root.js";
import type { DsModule } from "../adapters/types.js";

/** The five F1 components, as DS modules (file name without extension). */
export const DS_MODULES = ["Card", "Tag", "Tile", "DataTable", "Tabs"] as const;

export const DS_EXTERNALS = ["preact", "preact/hooks", "preact/jsx-runtime", "@preact/signals", "lucide-preact"] as const;

export interface DsLoadResult {
  readonly module: DsModule;
  readonly bundleBytes: number;
  readonly bundlePath: string;
  readonly cacheKey: string;
  readonly built: boolean;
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

/**
 * The source closure of the five DS modules: every file and package their
 * imports reach, each with the digest of its bytes.
 *
 * This is the dynamic replacement for the hand-written `SHARED_SOURCES` list of
 * `d3477ff1b` (review P1-D): a DS module that starts importing a new helper is
 * covered because the walk follows the import, not because someone remembered to
 * add the file name.
 */
function dsSourceClosure(paths: FocusPaths): Closure {
  const entries = DS_MODULES.map((module) => ({
    root: "repository" as const,
    path: `packages/components-preact/src/${module}.tsx`,
  }));
  return collectClosure({ packageDir: paths.packageRoot, repoRoot: paths.repoRoot }, entries);
}

/** Stable description of what the SSR bundle is built from (review P1-D). */
export function dsCacheKey(paths: FocusPaths, verifiedDigest?: string): string {
  const closure = dsSourceClosure(paths);
  return digestOf({
    format: "focus-ssr-ds-cache/v1",
    verified: verifiedDigest ?? null,
    modules: closure.modules as unknown as JsonValue[],
    packages: closure.packages as unknown as JsonValue[],
  });
}

function entrySource(paths: FocusPaths): string {
  const lines = DS_MODULES.map(
    (module) => `export { ${module} } from ${JSON.stringify(join(paths.componentsPreactSrc, `${module}.tsx`))};`,
  );
  return `${lines.join("\n")}\n`;
}

interface DsProof {
  readonly cacheKey: string;
  readonly digest: string;
}

/** The sidecar proof written next to a bundle, or `null` when it is unusable. */
function readProof(path: string): DsProof | null {
  const text = readIfPresent(path);
  if (text.length === 0) return null;
  try {
    const parsed = JSON.parse(text) as { cacheKey?: unknown; digest?: unknown };
    if (typeof parsed.cacheKey !== "string" || typeof parsed.digest !== "string") return null;
    return { cacheKey: parsed.cacheKey, digest: parsed.digest };
  } catch {
    return null;
  }
}

/** Build (or reuse, after re-verifying) the SSR DS bundle and import it. */
export async function loadDs(paths: FocusPaths, options: { verifiedDigest?: string } = {}): Promise<DsLoadResult> {
  const cacheKey = dsCacheKey(paths, options.verifiedDigest);
  const bundlePath = join(paths.cacheDir, `ds-${cacheKey.slice(7, 23)}.mjs`);
  const proofPath = `${bundlePath.slice(0, -".mjs".length)}.proof.json`;
  let built = false;
  const cached = readBytesIfPresent(bundlePath);
  const proof = readProof(proofPath);
  // Reuse requires all three: a proof, bytes, and agreement between them and
  // this build's key (review P1-D). Anything else is rebuilt.
  const trusted =
    proof !== null && cached !== null && proof.cacheKey === cacheKey && proof.digest === digestOfBytes(cached);
  if (!trusted) {
    const { build } = await import("esbuild");
    mkdirSync(paths.cacheDir, { recursive: true });
    await build({
      stdin: { contents: entrySource(paths), resolveDir: paths.packageRoot, loader: "ts" },
      bundle: true,
      write: true,
      outfile: bundlePath,
      format: "esm",
      platform: "neutral",
      target: "es2022",
      jsx: "automatic",
      jsxImportSource: "preact",
      external: [...DS_EXTERNALS],
      absWorkingDir: paths.packageRoot,
      logLevel: "silent",
      legalComments: "none",
    });
    const produced = readBytesIfPresent(bundlePath);
    if (produced === null) throw new Error(`esbuild wrote no SSR bundle at ${bundlePath}`);
    writeFileSync(proofPath, `${JSON.stringify({ cacheKey, digest: digestOfBytes(produced) } satisfies DsProof)}\n`, "utf8");
    built = true;
  }
  const module = (await import(pathToFileURL(bundlePath).href)) as DsModule;
  return { module, bundleBytes: Buffer.byteLength(readFileSync(bundlePath)), bundlePath, cacheKey, built };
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
