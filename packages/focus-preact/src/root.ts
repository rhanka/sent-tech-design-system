/**
 * Where the package and the repository are, resolved once and passed down.
 *
 * WHY PATHS ARE AN ARGUMENT
 * Two entry points run the same code: vitest, where `import.meta.url` is the
 * module file, and `scripts/*.mjs`, where esbuild has bundled the sources into
 * `.focus-cache/`. Making the root explicit keeps both honest and lets a test
 * point the generator at a scratch copy.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface FocusPaths {
  /** `packages/focus-preact`. */
  packageRoot: string;
  /** Repository root, parent of `packages/`. */
  repoRoot: string;
  /** `packages/components-preact/src`. */
  componentsPreactSrc: string;
  /** The DS stylesheet of the Preact package. */
  dsStylesheet: string;
  /** The Sent Tech theme stylesheet. */
  themesStylesheet: string;
  /** The Focus layer stylesheet. */
  focusStylesheet: string;
  /** Build cache: DS bundles, client bundles. Ignored by git. */
  cacheDir: string;
  /** Committed generated artifacts. */
  generatedDir: string;
  /** Demo and negative dossiers. */
  fixturesDir: string;
}

export function resolvePaths(packageRoot: string): FocusPaths {
  const root = resolve(packageRoot);
  const repoRoot = resolve(root, "..", "..");
  const componentsPreact = resolve(repoRoot, "packages", "components-preact");
  return {
    packageRoot: root,
    repoRoot,
    componentsPreactSrc: resolve(componentsPreact, "src"),
    dsStylesheet: resolve(componentsPreact, "src", "styles.css"),
    themesStylesheet: resolve(repoRoot, "packages", "themes", "css", "sent-tech.css"),
    focusStylesheet: resolve(root, "src", "render", "focus.css"),
    cacheDir: resolve(root, ".focus-cache"),
    generatedDir: resolve(root, "generated"),
    fixturesDir: resolve(root, "fixtures"),
  };
}

export const PACKAGE_MANIFEST_NAME = "@sentropic/focus-preact";

/**
 * Walk up from any module or bundle location until the package manifest that
 * names this workspace. Works from `src/render/*` under vitest and from
 * `.focus-cache/*` under the esbuild bootstrap, without counting `..` segments.
 */
export function findPackageRoot(startPath: string): string {
  let directory = resolve(startPath);
  for (let depth = 0; depth < 8; depth += 1) {
    const manifest = resolve(directory, "package.json");
    if (existsSync(manifest)) {
      try {
        const parsed = JSON.parse(readFileSync(manifest, "utf8")) as { name?: string };
        if (parsed.name === PACKAGE_MANIFEST_NAME) return directory;
      } catch {
        // Not our manifest; keep walking up.
      }
    }
    const parent = resolve(directory, "..");
    if (parent === directory) break;
    directory = parent;
  }
  throw new Error(`no ${PACKAGE_MANIFEST_NAME} manifest above ${startPath}`);
}

export function packageRootOf(moduleUrl: string): string {
  return findPackageRoot(dirname(fileURLToPath(moduleUrl)));
}
