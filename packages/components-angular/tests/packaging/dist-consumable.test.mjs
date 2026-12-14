/**
 * Published-dist consumability for `@sentropic/design-system-angular`.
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
 * Angular's icons are the DS's own, compiled into `dist/Icon.js`; no icon
 * package is a runtime dependency. The suite pins that, and adds the one check
 * this package needs and the others do not: `dist/` ships *partial*
 * compilation, so every `ɵɵngDeclare*` file is run through Angular's own linker
 * here — that is what a consumer's `ng build` does, and a dist whose
 * declarations stopped linking is unusable however cleanly its JavaScript
 * parses.
 *
 * One assertion is not about consumability but about the chevron the browser
 * witness compares across the five ports: the compiled Accordion template must
 * leave the stroke to the token. `Icon` writes `data-st-icon-stroke="prop"`
 * whenever it is handed a `strokeWidth`, and the `@layer st-icon` rule in
 * `dist/styles.css` excludes exactly that marker — so a template passing 2.25
 * pins the chevron where Vue's follows a themed
 * `--st-component-icon-strokeWidth`. PR #449 review r1 found this port doing
 * precisely that, and no test here read the compiled template: only a browser
 * run could see it, which is why `parity.mjs` now runs one in CI. This is the
 * cheap half, next to the shipped dist.
 *
 * Needs a built `dist/`; runs through the package script `test:dist`
 * (`node --test "tests/packaging/*.test.mjs"`), never through `vitest run src`,
 * which stays dist-free.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const PACKAGE_DIR = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const REPO_ROOT = dirname(dirname(PACKAGE_DIR));
const { distConsumableSuite } = await import(pathToFileURL(join(REPO_ROOT, "scripts", "consumer-witness", "dist-consumable.suite.mjs")).href);

distConsumableSuite({
  framework: "angular",
  packageDir: PACKAGE_DIR,
  repoRoot: REPO_ROOT,
  iconDependencies: [],
  forbiddenIconDependencies: ["lucide", "lucide-angular"]
});

test("Accordion leaves the chevron's stroke to the token", () => {
  const compiled = readFileSync(join(PACKAGE_DIR, "dist", "Accordion.js"), "utf8");
  const icons = compiled.match(/<st-icon\b[^>]*>/g) ?? [];
  const chevrons = icons.filter((tag) => tag.includes('name="chevron-down"'));
  // Guard against a vacuous pass: the templates ship as strings in the partial
  // compilation, so a renamed or removed chevron would empty this list and let
  // the loop below assert nothing.
  assert.ok(chevrons.length >= 2, `dist/Accordion.js renders no chevron st-icon (found ${icons.length} st-icon tags)`);
  for (const tag of chevrons) {
    assert.ok(
      !tag.includes("strokeWidth"),
      `dist/Accordion.js binds a strokeWidth on its chevron, which opts the SVG out of the stroke token: ${tag.trim()}`
    );
  }
  // The Icon's full input list still names strokeWidth — that is the component
  // declaration, not a binding, so look for the template binding only.
  assert.ok(!/\[strokeWidth\]/.test(compiled), "the compiled Accordion template must not bind [strokeWidth]");
});
