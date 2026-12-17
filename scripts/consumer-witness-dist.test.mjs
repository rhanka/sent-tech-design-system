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
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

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

/** Drop a package manifest where a checkout's own nested `node_modules` copy holds it. */
function makeNestedPackage(dir, manifest) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "package.json"), JSON.stringify(manifest));
  return dir;
}

/**
 * A fixture workspace where `fake-a` brings `fake-shared@1.4.0` into the staged
 * tree and `fake-b` declares that name as an optional `^9.0.0` peer.
 * `declarerCopy` fills in the copy `fake-b`'s own tree carries, which npm never
 * stages because a peer is never nested under its declarer.
 */
function makeOptionalPeerWorkspace(work, { declarerCopy = null } = {}) {
  const pkgDir = makeFixturePackage(path.join(work, "pkg"), {
    name: "@sentropic/design-system-react",
    dependencies: { "fake-a": "^1.0.0", "fake-b": "^1.0.0" }
  });
  const modules = path.join(work, "pkg", "node_modules");
  makeNestedPackage(path.join(modules, "fake-a"), {
    name: "fake-a",
    version: "1.0.0",
    dependencies: { "fake-shared": "^1.0.0" }
  });
  makeNestedPackage(path.join(modules, "fake-a", "node_modules", "fake-shared"), {
    name: "fake-shared",
    version: "1.4.0"
  });
  makeNestedPackage(path.join(modules, "fake-b"), {
    name: "fake-b",
    version: "1.0.0",
    peerDependencies: { "fake-shared": "^9.0.0" },
    peerDependenciesMeta: { "fake-shared": { optional: true } }
  });
  if (declarerCopy) declarerCopy(path.join(modules, "fake-b", "node_modules", "fake-shared"));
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

test("moduleSpecifiers sees the CommonJS module.require form, computed key included", () => {
  // `module.require("pkg")` reaches the same loader as a bare `require`. The
  // callee test only accepted an Identifier, so a dist that named its icon
  // package this way returned no specifier at all: both the reachable and the
  // orphan audit scored it green.
  const source = [
    'const one = () => module.require("lucide-vue-next");',
    'const two = () => (module).require(("lucide-react"));',
    'const three = () => module["require"]((0, "lucide-svelte"));',
    "const four = () => module[`require`]((`lucide`));",
    'const five = () => require("plain-require");',
    'const six = () => import("plain-import");',
    // Not module loads: a property named `require` on some other object, and a
    // `module` member that is not the loader.
    'const seven = () => other.require("not-a-load");',
    'const eight = () => module.resolve("not-a-load-either");'
  ].join("\n");

  assert.deepEqual(moduleSpecifiers(REPO_ROOT, source).sort(), [
    "lucide",
    "lucide-react",
    "lucide-svelte",
    "lucide-vue-next",
    "plain-import",
    "plain-require"
  ]);
});

test("auditIconImports catches module.require in both reachable and stale dist files", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-audit-icons-module-require-"));
  try {
    const distDir = path.join(work, "dist");
    mkdirSync(distDir, { recursive: true });
    writeFileSync(path.join(distDir, "index.js"), 'module.require("./Icon.cjs");\n');
    writeFileSync(
      path.join(distDir, "Icon.cjs"),
      'module.exports = { Icon: () => module.require("lucide-vue-next") };\n'
    );
    writeFileSync(
      path.join(distDir, "Stale.cjs"),
      'module.exports = () => module["require"]("lucide");\n'
    );

    const result = auditIconImports({
      repoRoot: REPO_ROOT,
      distDir,
      manifest: { exports: { ".": "./dist/index.js" } },
      forbiddenIconDependencies: ["lucide", "lucide-vue-next"]
    });

    assert.ok(
      result.reachable.includes("Icon.cjs"),
      "a relative module.require() must be followed by the reachable closure"
    );
    assert.deepEqual(
      result.forbiddenReachable["lucide-vue-next"],
      ["lucide-vue-next"],
      "a module.require() of a removed icon package must not escape the reachable audit"
    );
    assert.deepEqual(
      result.orphans,
      ["Stale.cjs -> lucide"],
      "a computed module[\"require\"]() in a stale dist file must not escape the orphan audit"
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("stageConsumer validates an optional peer the staged tree holds", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-harness-optional-peer-"));
  try {
    // The reported false-green: an optional `react@^18` peer beside a React 19
    // workspace, where the witness app's own runtime is what puts react in the
    // tree. Skipping optional peers outright left `missing` AND `mismatched`
    // empty, so the version check never ran on the one package that was there.
    const pkgRoot = path.join(work, "opt-peer");
    const pkgDir = path.join(pkgRoot, "pkg");
    mkdirSync(path.join(pkgDir, "dist"), { recursive: true });
    writeFileSync(
      path.join(pkgDir, "package.json"),
      JSON.stringify({
        name: "@sentropic/design-system-react",
        version: "0.0.0-test",
        type: "module",
        files: ["dist"],
        exports: { ".": "./dist/index.js" },
        peerDependencies: { react: "^18.0.0" },
        peerDependenciesMeta: { react: { optional: true } }
      })
    );
    writeFileSync(path.join(pkgDir, "dist", "index.js"), "export const ok = true;\n");

    const staged = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: pkgDir,
      framework: "react",
      workDir: path.join(work, "run-opt-peer"),
      writeApp: false
    });
    assert.ok(
      Array.isArray(staged.mismatched) && staged.mismatched.some((entry) => entry.includes("react")),
      `expected mismatched to report the optional peer react, got ${JSON.stringify(staged.mismatched)}`
    );
    assert.equal(
      existsSync(path.join(staged.modules, "react")),
      false,
      "an optional peer outside its declared range must not stay staged"
    );

    // And the other half: an optional peer the tree does NOT hold stays out of
    // `missing`, because npm never installs it and nothing asked for it.
    const absentRoot = path.join(work, "absent-peer");
    const absentDir = path.join(absentRoot, "pkg");
    mkdirSync(path.join(absentDir, "dist"), { recursive: true });
    writeFileSync(
      path.join(absentDir, "package.json"),
      JSON.stringify({
        name: "@sentropic/design-system-vue",
        version: "0.0.0-test",
        type: "module",
        files: ["dist"],
        exports: { ".": "./dist/index.js" },
        peerDependencies: { "dependency-that-was-never-installed": "^1.0.0" },
        peerDependenciesMeta: { "dependency-that-was-never-installed": { optional: true } }
      })
    );
    writeFileSync(path.join(absentDir, "dist", "index.js"), "export const ok = true;\n");
    const absent = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: absentDir,
      framework: "vue",
      workDir: path.join(work, "run-absent-peer"),
      writeApp: false
    });
    assert.deepEqual(
      absent.missing,
      [],
      `an absent optional peer must not be reported missing, got ${JSON.stringify(absent.missing)}`
    );
    assert.deepEqual(absent.mismatched, []);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("stageConsumer validates an optional peer of a transitive dependency that the tree holds", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-harness-transitive-optional-peer-"));
  try {
    // The same hole one level down: a transitive package's optional peer is not
    // installed by npm, but the app (or another dependency) can put it in the
    // tree, and then its version has to satisfy what the declarer asks for.
    const pkgDir = makeFixturePackage(path.join(work, "pkg"), {
      name: "@sentropic/design-system-react",
      dependencies: { "fake-helper": "^1.0.0" }
    });
    const helperDir = path.join(work, "pkg", "node_modules", "fake-helper");
    mkdirSync(helperDir, { recursive: true });
    writeFileSync(
      path.join(helperDir, "package.json"),
      JSON.stringify({
        name: "fake-helper",
        version: "1.2.0",
        peerDependencies: { react: "^18.0.0" },
        peerDependenciesMeta: { react: { optional: true } }
      })
    );

    const staged = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: pkgDir,
      framework: "react",
      workDir: path.join(work, "run"),
      writeApp: false
    });
    assert.equal(
      existsSync(path.join(staged.modules, "fake-helper")),
      true,
      "the compatible direct dependency fake-helper@^1.0.0 must be staged"
    );
    assert.ok(
      Array.isArray(staged.mismatched) && staged.mismatched.some((entry) => entry.includes("react")),
      `expected mismatched to report the transitive optional peer react, got ${JSON.stringify(staged.mismatched)}`
    );
    assert.equal(existsSync(path.join(staged.modules, "react")), false);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("stageConsumer validates the staged optional peer, not a nested copy under the declaring package", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-harness-staged-optional-peer-"));
  try {
    // A peer is by definition the host's top-level copy: npm never nests one
    // under its declarer. Re-resolving the peer name from the declaring
    // package's directory therefore validates whatever that tree happens to
    // carry — routine in an npm-workspaces checkout — while the staged
    // consumer, and a real one, meets the top-level copy. Here the declarer
    // carries its own `fake-shared@9.1.0`, the staged tree holds 1.4.0.
    const pkgDir = makeOptionalPeerWorkspace(work, {
      declarerCopy: (dir) => makeNestedPackage(dir, { name: "fake-shared", version: "9.1.0" })
    });

    const staged = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: pkgDir,
      framework: "react",
      workDir: path.join(work, "run"),
      writeApp: false
    });
    assert.ok(
      Array.isArray(staged.mismatched) && staged.mismatched.some((entry) => entry.includes("fake-shared@1.4.0")),
      `expected mismatched to report the staged fake-shared@1.4.0 against fake-b's ^9.0.0 peer, got ${JSON.stringify(staged.mismatched)}`
    );
    assert.equal(
      staged.mismatched.some((entry) => entry.includes("9.1.0")),
      false,
      "the nested copy under fake-b is not in the staged tree and must not be validated as if it were"
    );
    assert.equal(
      existsSync(path.join(staged.modules, "fake-shared")),
      false,
      "a staged peer outside a declarer's declared range must not stay staged"
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("stageConsumer validates an optional peer the declaring package cannot resolve itself", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-harness-unresolvable-optional-peer-"));
  try {
    // The silent half of the same hole: the declaring package has no copy of
    // its own, so re-resolution finds nothing and the peer passed unchecked
    // even though `linked` says the staged tree holds it.
    const pkgDir = makeOptionalPeerWorkspace(work);

    const staged = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: pkgDir,
      framework: "react",
      workDir: path.join(work, "run"),
      writeApp: false
    });
    assert.ok(
      Array.isArray(staged.mismatched) && staged.mismatched.some((entry) => entry.includes("fake-shared")),
      `expected mismatched to report the staged fake-shared@1.4.0 against fake-b's ^9.0.0 peer, got ${JSON.stringify(staged.mismatched)}`
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("stageConsumer reports an optional peer the declaring package holds only as an unreadable copy", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-harness-unreadable-optional-peer-"));
  try {
    // And the third form: the declaring package's own copy exists but cannot be
    // parsed, so a manifest-parse failure stood in for a passing check. A peer
    // the staged tree holds has to be validated or reported, never skipped.
    const pkgDir = makeOptionalPeerWorkspace(work, {
      declarerCopy: (dir) => {
        mkdirSync(dir, { recursive: true });
        writeFileSync(path.join(dir, "package.json"), "{\n");
      }
    });

    const staged = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: pkgDir,
      framework: "react",
      workDir: path.join(work, "run"),
      writeApp: false
    });
    assert.ok(
      Array.isArray(staged.mismatched) && staged.mismatched.some((entry) => entry.includes("fake-shared")),
      `expected mismatched to report the staged fake-shared@1.4.0 against fake-b's ^9.0.0 peer, got ${JSON.stringify(staged.mismatched)}`
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("stageConsumer validates a required peer against the staged copy, not a nested copy under the declaring package", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-harness-nested-required-peer-"));
  try {
    // The same wrong-copy shape one step earlier in the loop: a required peer is
    // resolved from its declarer, so a nested `vue@2.7.16` under the declarer
    // satisfies `^2.0.0` while the staged tree — and the consumer — resolves
    // the workspace's Vue 3 through the top-level link.
    const pkgDir = makeFixturePackage(path.join(work, "pkg"), {
      name: "@sentropic/design-system-vue",
      dependencies: { "fake-helper": "^1.0.0" }
    });
    const helperDir = path.join(work, "pkg", "node_modules", "fake-helper");
    makeNestedPackage(helperDir, {
      name: "fake-helper",
      version: "1.2.0",
      peerDependencies: { vue: "^2.0.0" }
    });
    makeNestedPackage(path.join(helperDir, "node_modules", "vue"), { name: "vue", version: "2.7.16" });

    const staged = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: pkgDir,
      framework: "vue",
      workDir: path.join(work, "run"),
      writeApp: false
    });
    assert.equal(
      existsSync(path.join(staged.modules, "fake-helper")),
      true,
      "the compatible direct dependency fake-helper@^1.0.0 must be staged"
    );
    assert.ok(
      Array.isArray(staged.mismatched) && staged.mismatched.some((entry) => entry.includes("vue")),
      `expected mismatched to report the staged vue against fake-helper's ^2.0.0 peer, got ${JSON.stringify(staged.mismatched)}`
    );
    assert.equal(
      existsSync(path.join(staged.modules, "vue")),
      false,
      "a staged vue outside the required peer's declared range must not stay staged"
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

test("moduleSpecifiers unwraps parentheses, sequence expressions and outer wrappers on both callee and argument", () => {
  const source = [
    'const pCallee = () => (require)("lucide-vue-next");',
    'const pBoth = () => ((require))((("lucide-react")));',
    'const seqCallee = () => (0, require)("lucide-svelte");',
    'const seqBoth = () => (1, 2, require)((0, "lucide"));',
    'const seqNested = () => (0, (1, require))((0, ("lucide-icons")));',
    'const seqImport = () => import((0, "plain-esm"), { with: { type: "json" } });',
    'const jsdoc = () => /** @type {any} */ (require)(/** @type {any} */ ("jsdoc-pkg"));',
    'const tpl = () => (0, require)((0, `template-pkg`));',
    'const tsAs = () => (require as any)("ts-as-pkg" as const);',
    'const tsBang = () => (require!)("ts-bang-pkg"!);',
    'const tsSat = () => (require satisfies unknown)("ts-satisfies-pkg" satisfies string);'
  ].join("\n");

  assert.deepEqual(moduleSpecifiers(REPO_ROOT, source).sort(), [
    "jsdoc-pkg",
    "lucide",
    "lucide-icons",
    "lucide-react",
    "lucide-svelte",
    "lucide-vue-next",
    "plain-esm",
    "template-pkg",
    "ts-as-pkg",
    "ts-bang-pkg",
    "ts-satisfies-pkg"
  ]);
});

test("auditIconImports catches wrapped require() callees and arguments in both reachable and stale dist files", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-audit-icons-callee-"));
  try {
    const distDir = path.join(work, "dist");
    mkdirSync(distDir, { recursive: true });
    writeFileSync(path.join(distDir, "index.js"), 'export { Icon } from "./Icon.js";\n');
    writeFileSync(
      path.join(distDir, "Icon.js"),
      [
        'export const Icon = () => (require)("lucide-vue-next");',
        'export const Indirect = () => (0, require)((0, "lucide-react"));'
      ].join("\n")
    );
    writeFileSync(
      path.join(distDir, "Stale.js"),
      'export const stale = () => (0, require)("lucide");\n'
    );

    const result = auditIconImports({
      repoRoot: REPO_ROOT,
      distDir,
      manifest: { exports: { ".": "./dist/index.js" } },
      forbiddenIconDependencies: ["lucide", "lucide-react", "lucide-vue-next"]
    });

    assert.deepEqual(result.forbiddenReachable["lucide-vue-next"], ["lucide-vue-next"]);
    assert.deepEqual(result.forbiddenReachable["lucide-react"], ["lucide-react"]);
    assert.deepEqual(result.orphans, ["Stale.js -> lucide"]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("stageConsumer validates resolved dependency versions against declared ranges", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-harness-semver-"));
  try {
    // 1. Direct dependency outside declared range must NOT stage the workspace version.
    const badDirectPkg = makeFixturePackage(path.join(work, "bad-direct"), {
      name: "@sentropic/design-system-react",
      dependencies: { "lucide-react": "999.0.0" }
    });
    const badDirect = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: badDirectPkg,
      framework: "react",
      workDir: path.join(work, "run-bad-direct")
    });
    assert.equal(
      existsSync(path.join(badDirect.modules, "lucide-react")),
      false,
      "an incompatible workspace dependency must not be staged when declared range is 999.0.0"
    );
    assert.ok(
      Array.isArray(badDirect.mismatched) && badDirect.mismatched.some((entry) => entry.includes("lucide-react")),
      `expected mismatched to report lucide-react, got ${JSON.stringify(badDirect.mismatched)}`
    );

    // 2. Peer dependency outside declared range must NOT stay staged even when named in APP_RUNTIMES.
    const badPeerRoot = path.join(work, "bad-peer");
    const badPeerPkg = path.join(badPeerRoot, "pkg");
    mkdirSync(path.join(badPeerPkg, "dist"), { recursive: true });
    writeFileSync(
      path.join(badPeerPkg, "package.json"),
      JSON.stringify({
        name: "@sentropic/design-system-react",
        version: "0.0.0-test",
        type: "module",
        files: ["dist"],
        exports: { ".": "./dist/index.js" },
        peerDependencies: { react: "999.0.0" }
      })
    );
    writeFileSync(path.join(badPeerPkg, "dist", "index.js"), "export const ok = true;\n");
    const badPeer = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: badPeerPkg,
      framework: "react",
      workDir: path.join(work, "run-bad-peer")
    });
    assert.equal(
      existsSync(path.join(badPeer.modules, "react")),
      false,
      "a peer dependency outside declared range must not remain staged via APP_RUNTIMES"
    );
    assert.ok(
      Array.isArray(badPeer.mismatched) && badPeer.mismatched.some((entry) => entry.includes("react")),
      `expected mismatched to report react, got ${JSON.stringify(badPeer.mismatched)}`
    );

    // 3. Transitive dependency outside declared range must NOT be staged.
    const badTransitivePkg = makeFixturePackage(path.join(work, "bad-transitive"), {
      name: "@sentropic/design-system-react",
      dependencies: { "fake-helper": "^1.0.0" }
    });
    const fakeHelperDir = path.join(work, "bad-transitive", "node_modules", "fake-helper");
    mkdirSync(fakeHelperDir, { recursive: true });
    writeFileSync(
      path.join(fakeHelperDir, "package.json"),
      JSON.stringify({
        name: "fake-helper",
        version: "1.2.0",
        dependencies: { "lucide-react": "999.0.0" }
      })
    );
    const badTransitive = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: badTransitivePkg,
      framework: "react",
      workDir: path.join(work, "run-bad-transitive")
    });
    assert.equal(
      existsSync(path.join(badTransitive.modules, "fake-helper")),
      true,
      "compatible direct dependency fake-helper@^1.0.0 must be staged"
    );
    assert.equal(
      existsSync(path.join(badTransitive.modules, "lucide-react")),
      false,
      "incompatible transitive dependency lucide-react@999.0.0 must not be staged"
    );
    assert.ok(
      Array.isArray(badTransitive.mismatched) && badTransitive.mismatched.some((entry) => entry.includes("lucide-react")),
      `expected mismatched to report transitive lucide-react, got ${JSON.stringify(badTransitive.mismatched)}`
    );

    // 4. Compatible range (including caret, or-set and prerelease) stages cleanly with zero mismatches.
    const goodPkg = makeFixturePackage(path.join(work, "good"), {
      name: "@sentropic/design-system-vue",
      dependencies: { "lucide-react": "^0.562.0" }
    });
    const good = stageConsumer({
      repoRoot: REPO_ROOT,
      packageDir: goodPkg,
      framework: "vue",
      workDir: path.join(work, "run-good")
    });
    assert.deepEqual(good.mismatched, []);
    assert.equal(existsSync(path.join(good.modules, "lucide-react")), true);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("auditIconImports discovers .mjs and .cjs export targets and scans .mjs and .cjs orphans", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-audit-mjs-cjs-"));
  try {
    const distDir = path.join(work, "dist");
    mkdirSync(distDir, { recursive: true });
    writeFileSync(path.join(distDir, "index.js"), "export const ok = true;\n");
    writeFileSync(path.join(distDir, "entry.mjs"), 'import "./sub.cjs";\nexport const m = 1;\n');
    writeFileSync(path.join(distDir, "sub.cjs"), 'module.exports = require("lucide-vue-next");\n');
    writeFileSync(path.join(distDir, "cjs-entry.cjs"), 'module.exports = require("lucide-react");\n');
    writeFileSync(path.join(distDir, "stale.mjs"), 'import "lucide";\n');
    writeFileSync(path.join(distDir, "stale.cjs"), 'module.exports = (0, require)("lucide-svelte");\n');

    const result = auditIconImports({
      repoRoot: REPO_ROOT,
      distDir,
      manifest: {
        exports: {
          ".": "./dist/index.js",
          "./esm": "./dist/entry.mjs",
          "./cjs": { require: "./dist/cjs-entry.cjs" }
        }
      },
      forbiddenIconDependencies: ["lucide", "lucide-react", "lucide-svelte", "lucide-vue-next"]
    });

    assert.ok(result.reachable.includes("entry.mjs"), "entry.mjs export target must be reachable");
    assert.ok(result.reachable.includes("sub.cjs"), "relative .cjs import from .mjs export must be reachable");
    assert.ok(result.reachable.includes("cjs-entry.cjs"), "cjs-entry.cjs export target must be reachable");
    assert.deepEqual(result.forbiddenReachable["lucide-vue-next"], ["lucide-vue-next"]);
    assert.deepEqual(result.forbiddenReachable["lucide-react"], ["lucide-react"]);
    assert.deepEqual(result.orphans.sort(), ["stale.cjs -> lucide-svelte", "stale.mjs -> lucide"]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("distConsumableSuite parse check rejects TypeScript syntax inside shipped .mjs and .cjs files", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-tarball-mjs-cjs-"));
  try {
    for (const badFile of ["bad.mjs", "bad.cjs"]) {
      const pkgDir = path.join(work, `pkg-${badFile}`);
      mkdirSync(path.join(pkgDir, "dist"), { recursive: true });
      writeFileSync(
        path.join(pkgDir, "package.json"),
        JSON.stringify({
          name: "@sentropic/design-system-preact",
          version: "0.0.0-test",
          type: "module",
          files: ["dist"],
          exports: { ".": "./dist/index.js" }
        })
      );
      writeFileSync(path.join(pkgDir, "dist", "index.js"), "export const ok = true;\n");
      writeFileSync(path.join(pkgDir, "dist", "index.d.ts"), "export declare const ok: boolean;\n");
      for (let i = 0; i < 55; i++) {
        writeFileSync(path.join(pkgDir, "dist", `chunk-${i}.js`), `export const c${i} = ${i};\n`);
      }
      writeFileSync(
        path.join(pkgDir, "dist", badFile),
        badFile.endsWith(".mjs")
          ? "export const broken: number = 1;\n"
          : "const broken: number = 1; module.exports = broken;\n"
      );

      const suiteUrl = pathToFileURL(path.join(HERE, "consumer-witness", "dist-consumable.suite.mjs")).href;
      const runner = path.join(work, `run-${badFile}.test.mjs`);
      writeFileSync(
        runner,
        `import { distConsumableSuite } from ${JSON.stringify(suiteUrl)};\n` +
          `distConsumableSuite({ framework: "preact", packageDir: ${JSON.stringify(pkgDir)}, repoRoot: ${JSON.stringify(REPO_ROOT)} });\n`
      );
      const env = { ...process.env };
      delete env.NODE_TEST_CONTEXT;
      const run = spawnSync(process.execPath, ["--test", "--test-name-pattern=the published tarball", runner], {
        encoding: "utf8",
        env
      });
      assert.notEqual(
        run.status,
        0,
        `distConsumableSuite tarball parse check must fail when dist/${badFile} contains TypeScript syntax\nstdout:\n${run.stdout}\nstderr:\n${run.stderr}`
      );
      assert.match(
        run.stdout + run.stderr,
        new RegExp(`dist/${badFile.replace(".", "\\.")}`),
        `expected failure output to name dist/${badFile}`
      );
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("distConsumableSuite staging check rejects a declared dependency whose workspace version is out of range", () => {
  const work = mkdtempSync(path.join(tmpdir(), "st-suite-semver-"));
  try {
    const pkgDir = makeFixturePackage(path.join(work, "pkg"), {
      name: "@sentropic/design-system-react",
      dependencies: { "lucide-react": "999.0.0" }
    });
    const suiteUrl = pathToFileURL(path.join(HERE, "consumer-witness", "dist-consumable.suite.mjs")).href;
    const runner = path.join(work, "run-semver.test.mjs");
    writeFileSync(
      runner,
      `import { distConsumableSuite } from ${JSON.stringify(suiteUrl)};\n` +
        `distConsumableSuite({ framework: "react", packageDir: ${JSON.stringify(pkgDir)}, repoRoot: ${JSON.stringify(REPO_ROOT)} });\n`
    );
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const run = spawnSync(process.execPath, ["--test", "--test-name-pattern=the consumer is staged", runner], {
      encoding: "utf8",
      env
    });
    assert.notEqual(
      run.status,
      0,
      `distConsumableSuite staging check must fail when lucide-react@999.0.0 does not match workspace\nstdout:\n${run.stdout}\nstderr:\n${run.stderr}`
    );
    assert.match(run.stdout + run.stderr, /lucide-react/, "expected failure output to name lucide-react");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
