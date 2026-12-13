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
 * The cache key covers the DS sources that matter (the five components plus the
 * shared implementation files they can reach) and the package version: a DS
 * edit rebuilds, a re-run does not.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { digestOfBytes, utf8Encode } from "../canonical.js";
import type { FocusPaths } from "../root.js";
import type { DsModule } from "../adapters/types.js";

/** The five F1 components, as DS modules (file name without extension). */
export const DS_MODULES = ["Card", "Tag", "Tile", "DataTable", "Tabs"] as const;

/** Shared source files the five components import; part of the cache key. */
const SHARED_SOURCES = ["classNames.ts", "runtime.ts", "signals.ts", "cellDecoration.ts"] as const;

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

/** Stable description of what the SSR bundle is built from. */
export function dsCacheKey(paths: FocusPaths): string {
  const parts: string[] = [];
  for (const module of [...DS_MODULES].sort()) {
    parts.push(`${module}.tsx\n${readIfPresent(join(paths.componentsPreactSrc, `${module}.tsx`))}`);
  }
  for (const source of SHARED_SOURCES) {
    parts.push(`${source}\n${readIfPresent(join(paths.componentsPreactSrc, source))}`);
  }
  parts.push(readIfPresent(join(paths.repoRoot, "packages", "components-preact", "package.json")));
  return digestOfBytes(utf8Encode(parts.join("\n")));
}

function entrySource(paths: FocusPaths): string {
  const lines = DS_MODULES.map(
    (module) => `export { ${module} } from ${JSON.stringify(join(paths.componentsPreactSrc, `${module}.tsx`))};`,
  );
  return `${lines.join("\n")}\n`;
}

/** Build (or reuse) the SSR DS bundle and import it. */
export async function loadDs(paths: FocusPaths): Promise<DsLoadResult> {
  const cacheKey = dsCacheKey(paths);
  const bundlePath = join(paths.cacheDir, `ds-${cacheKey.slice(7, 23)}.mjs`);
  let built = false;
  if (!readIfPresent(bundlePath).includes("export")) {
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
