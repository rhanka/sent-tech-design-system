/**
 * Unit and seeded-dist tests for `scripts/consumer-witness/dist-consumable.suite.mjs`,
 * `scripts/consumer-witness/harness.mjs`, and both browser witness stagers
 * (`scripts/consumer-witness/dev-mount.mjs` and
 * `packages/components-svelte/tests/packaging/dev-mount.mjs`).
 *
 * Uses self-contained synthetic packages under `os.tmpdir()` so it runs in the
 * unsharded repository-guards job without requiring prebuilt component `dist/`s.
 *
 * Runs under `node --test scripts/*.test.mjs`, the repository guard step.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { stageBrowserApp as stageCompiledBrowserApp } from "./consumer-witness/dev-mount.mjs";
import { auditIconImports, moduleSpecifiers } from "./consumer-witness/dist-consumable.suite.mjs";
import { FRAMEWORKS, packTarball, stageConsumer } from "./consumer-witness/harness.mjs";
import { stageBrowserApp as stageSvelteBrowserApp } from "../packages/components-svelte/tests/packaging/dev-mount.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..");

/** Create a minimal publishable fixture package with files npm pack drops. */
function makeFixturePackage(root, { name, dependencies = {} }) {
  const pkgDir = path.join(root, "pkg");
  mkdirSync(path.join(pkgDir, "dist"), { recursive: true });
  writeFileSync(
    path.join(pkgDir, "package.json"),
    JSON.stringify(
      {
        name,
        version: "0.0.0-test",
        type: "module",
        files: ["dist", "!dist/omitted.js"],
        exports: { ".": "./dist/index.js" },
        dependencies
      },
      null,
      2
    )
  );
  writeFileSync(path.join(pkgDir, "dist", "index.js"), "export const ok = true;\n");
  writeFileSync(path.join(pkgDir, "dist", "omitted.js"), "export const excluded = true;\n");
  writeFileSync(path.join(pkgDir, "dist", ".npmrc"), "// seeded: npm never packs .npmrc\n");
  return pkgDir;
}

test("moduleSpecifiers captures dynamic import() with or without an options argument", () => {
  const source = [
    'import "alpha"; import { x } from "beta";',
    'export { y } from "gamma";',
    'const one = () => import("delta");',
    'const two = () => import("lucide", {});',
    'const withAttrs = () => import("lucide-vue-next", { with: { type: "json" } });',
    'const req = require("epsilon");'
  ].join("\n");

  assert.deepEqual(
    moduleSpecifiers(REPO_ROOT, source).sort(),
    ["alpha", "beta", "delta", "epsilon", "gamma", "lucide", "lucide-vue-next"]
  );
});

test("auditIconImports catches dynamic import() with options in both reachable and stale dist files", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-audit-icons-"));
  try {
    const distDir = path.join(work, "dist");
    mkdirSync(distDir, { recursive: true });
    writeFileSync(path.join(distDir, "index.js"), 'export { Icon } from "./Icon.js";\n');
    writeFileSync(path.join(distDir, "Icon.js"), 'export const Icon = () => import("lucide", {});\n');
    writeFileSync(
      path.join(distDir, "Stale.js"),
      'export const stale = () => import("lucide-vue-next", { with: { type: "json" } });\n'
    );

    const manifest = { exports: { ".": "./dist/index.js" } };
    const result = auditIconImports({
      repoRoot: REPO_ROOT,
      distDir,
      manifest,
      forbiddenIconDependencies: ["lucide", "lucide-vue-next"]
    });

    assert.deepEqual(
      result.forbiddenReachable.lucide,
      ["lucide"],
      "a reachable dynamic import() with an options argument must be detected"
    );
    assert.deepEqual(
      result.orphans,
      ["Stale.js -> lucide-vue-next"],
      "a stale/orphan dynamic import() with an options argument must be detected"
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("moduleSpecifiers sees through parentheses around the specifier", () => {
  // `import(("lucide-vue-next"), {})` parses as a ParenthesisedExpression around
  // the string. The literal test did not unwrap, so the specifier was invisible
  // to both the reachable and the orphan audit: one pair of parentheses was
  // enough to ship a removed icon package past the whole gate.
  const source = [
    'const one = () => import(("lucide-vue-next"), {});',
    'const two = () => import((( "lucide" )));',
    "const three = () => import((`lucide-react`), { with: { type: \"json\" } });",
    'const four = () => require(("lucide-svelte"));',
    'const five = () => import("plain", {});'
  ].join("\n");

  assert.deepEqual(moduleSpecifiers(REPO_ROOT, source).sort(), [
    "lucide",
    "lucide-react",
    "lucide-svelte",
    "lucide-vue-next",
    "plain"
  ]);
});

test("auditIconImports catches parenthesised dynamic import() in both reachable and stale dist files", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-audit-icons-parens-"));
  try {
    const distDir = path.join(work, "dist");
    mkdirSync(distDir, { recursive: true });
    writeFileSync(path.join(distDir, "index.js"), 'export { Icon } from "./Icon.js";\n');
    writeFileSync(
      path.join(distDir, "Icon.js"),
      'export const Icon = () => import(("lucide-vue-next"), {});\n'
    );
    writeFileSync(
      path.join(distDir, "Stale.js"),
      'export const stale = () => import((`lucide`), { with: { type: "json" } });\n'
    );

    const result = auditIconImports({
      repoRoot: REPO_ROOT,
      distDir,
      manifest: { exports: { ".": "./dist/index.js" } },
      forbiddenIconDependencies: ["lucide", "lucide-vue-next"]
    });

    assert.deepEqual(
      result.forbiddenReachable["lucide-vue-next"],
      ["lucide-vue-next"],
      "a parenthesised dynamic import() must not escape the reachable audit"
    );
    assert.deepEqual(
      result.orphans,
      ["Stale.js -> lucide"],
      "a parenthesised dynamic import() must not escape the orphan audit"
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("stageConsumer releases internally packed tarballs and supports all five ports including svelte", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-harness-cleanup-"));
  try {
    const preactPkg = makeFixturePackage(path.join(work, "fix-preact"), {
      name: "@sentropic/design-system-preact"
    });
    const staged = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: preactPkg,
      framework: "preact",
      workDir: path.join(work, "run-preact")
    });
    assert.equal(existsSync(path.join(staged.installed, "dist/index.js")), true);
    assert.equal(
      existsSync(staged.tarball.root),
      false,
      "internally unpacked tarball directory must be cleaned up after staging"
    );
    assert.equal(
      existsSync(staged.tarball.tarball),
      false,
      "internally packed tarball file must be cleaned up after staging"
    );

    // Caller-owned tarball is NOT deleted by stageConsumer.
    const packed = packTarball({ packageDir: preactPkg });
    try {
      stageConsumer({
        repoRoot: REPO_ROOT,
        packageDir: preactPkg,
        framework: "preact",
        workDir: path.join(work, "run-owned"),
        packed
      });
      assert.equal(existsSync(packed.root), true, "caller-owned tarball must stay until caller cleans it up");
    } finally {
      packed.cleanup();
    }

    // All 5 ports share the same tarball staging in harness.mjs, including svelte.
    assert.deepEqual(Object.keys(FRAMEWORKS).sort(), ["angular", "preact", "react", "svelte", "vue"]);
    const sveltePkg = makeFixturePackage(path.join(work, "fix-svelte"), {
      name: "@sentropic/design-system-svelte"
    });
    const svelteStaged = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: sveltePkg,
      framework: "svelte",
      workDir: path.join(work, "run-svelte"),
      writeApp: false
    });
    assert.equal(existsSync(path.join(svelteStaged.installed, "dist/index.js")), true);
    assert.equal(existsSync(path.join(svelteStaged.installed, "dist/omitted.js")), false);
    assert.equal(existsSync(path.join(svelteStaged.installed, "dist/.npmrc")), false);
    assert.equal(existsSync(path.join(svelteStaged.modules, "svelte")), true);
    assert.equal(existsSync(path.join(svelteStaged.modules, "typescript")), false);
    assert.equal(existsSync(path.join(svelteStaged.modules, "@sentropic/design-system-react")), false);
    assert.equal(existsSync(svelteStaged.tarball.root), false, "internal svelte tarball must be cleaned up");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("compiled browser witness stages from the npm tarball with isolated dependencies", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-browser-compiled-"));
  try {
    const pkgDir = makeFixturePackage(path.join(work, "fixture"), {
      name: "@sentropic/design-system-preact"
    });
    const staged = stageCompiledBrowserApp({
      work: path.join(work, "consumer"),
      framework: "preact",
      packageDir: pkgDir
    });
    assert.equal(existsSync(path.join(staged.installed, "dist/index.js")), true);
    assert.equal(
      existsSync(path.join(staged.installed, "dist/omitted.js")),
      false,
      "compiled browser witness copied dist/ instead of unpacking the npm tarball (excluded file present)"
    );
    assert.equal(
      existsSync(path.join(staged.installed, "dist/.npmrc")),
      false,
      "compiled browser witness copied dist/ instead of unpacking the npm tarball (.npmrc present)"
    );
    assert.equal(
      existsSync(path.join(staged.modules, "typescript")),
      false,
      "compiled browser witness leaked undeclared workspace dev tool `typescript`"
    );
    assert.equal(
      existsSync(path.join(staged.modules, "@sentropic/design-system-vue")),
      false,
      "compiled browser witness leaked undeclared workspace sibling `@sentropic/design-system-vue`"
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("svelte browser witness stages from the npm tarball with isolated dependencies", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-browser-svelte-"));
  try {
    const pkgDir = makeFixturePackage(path.join(work, "fixture"), {
      name: "@sentropic/design-system-svelte"
    });
    const staged = stageSvelteBrowserApp(path.join(work, "consumer"), { packageDir: pkgDir });
    assert.equal(existsSync(path.join(staged.installed, "dist/index.js")), true);
    assert.equal(
      existsSync(path.join(staged.installed, "dist/omitted.js")),
      false,
      "svelte browser witness copied dist/ instead of unpacking the npm tarball (excluded file present)"
    );
    assert.equal(
      existsSync(path.join(staged.installed, "dist/.npmrc")),
      false,
      "svelte browser witness copied dist/ instead of unpacking the npm tarball (.npmrc present)"
    );
    assert.equal(
      existsSync(path.join(staged.modules, "typescript")),
      false,
      "svelte browser witness leaked undeclared workspace dev tool `typescript`"
    );
    assert.equal(
      existsSync(path.join(staged.modules, "@sentropic/design-system-react")),
      false,
      "svelte browser witness leaked undeclared workspace sibling `@sentropic/design-system-react`"
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
