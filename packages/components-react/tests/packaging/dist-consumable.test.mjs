/**
 * Published-dist consumability for `@sentropic/design-system-react`.
 *
 * PR #448 established the method on `@sentropic/design-system-svelte@0.73.0`,
 * whose tarball shipped TypeScript and a `.svelte` icon source no consumer
 * could compile. The compiled ports do not have that failure today — but
 * nothing in this package's own tests `npm pack`s it, so nothing would notice
 * if a build started emitting sources again. This file does, through the shared
 * suite in `scripts/consumer-witness/`: the packed tarball (no `.ts`, `.tsx` or
 * `.vue` source, every `.js` parsed by a plain JavaScript loader), the
 * stylesheet (`./styles.css` exported, kept by `sideEffects`, carrying the
 * `@layer st-icon` token rules), the icon source, and a consumer witness that
 * esbuild bundles and *executes* with `Accordion` (chevrons), a `Button` with
 * an `Icon` and a `DataTable` mounted.
 *
 * React's icons come from `lucide-react`, whose published entry is plain
 * JavaScript: the suite proves the installed copy ships no `.ts`/`.tsx` source
 * and that its entry parses with esbuild's `js` loader. Shipping a third-party
 * icon package is acceptable here because the consumer bundle below reads it
 * without any TypeScript toolchain — if a future bump stops being consumable,
 * this witness fails instead of the consumer.
 *
 * Needs a built `dist/`; runs through the package script `test:dist`
 * (`node --test "tests/packaging/*.test.mjs"`), never through `vitest run src`,
 * which stays dist-free.
 */
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PACKAGE_DIR = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const REPO_ROOT = dirname(dirname(PACKAGE_DIR));
const { distConsumableSuite } = await import(pathToFileURL(join(REPO_ROOT, "scripts", "consumer-witness", "dist-consumable.suite.mjs")).href);

distConsumableSuite({
  framework: "react",
  packageDir: PACKAGE_DIR,
  repoRoot: REPO_ROOT,
  iconDependencies: ["lucide-react"],
  forbiddenIconDependencies: []
});
