// Guards for scripts/verify-deps-published.mjs (lot DC-1, review item 7).
//
// The release case: packages/components-svelte/package.json pins
// the current @sentropic/design-system-themes workspace version, so publishing
// svelte before that version reaches the registry would ship a dependency
// npm cannot resolve. The gate must fail closed on that exact pin, and pass
// only when every exact @sentropic/* pin of the manifest resolves on the
// registry to the same version. The registry probe is stubbed in-process; the
// workflow wiring (npm-publish.yml — the trusted publisher bound to tokens
// and themes in docs/release.md — publishes tokens then themes on `core-v*`
// without svelte, and on `v*` in lockstep; svelte-publish.yml runs this gate
// before `npm publish`) is asserted against the real workflow files.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { collectRuntimeDeps, collectSentropicDeps, main, verifyDeps, verifyRuntimeDeps } from "./verify-deps-published.mjs";

const svelteManifest = JSON.parse(
  readFileSync(new URL("../packages/components-svelte/package.json", import.meta.url), "utf8"),
);
const themesManifest = JSON.parse(
  readFileSync(new URL("../packages/themes/package.json", import.meta.url), "utf8"),
);
const npmWorkflow = readFileSync(new URL("../.github/workflows/npm-publish.yml", import.meta.url), "utf8");
const svelteWorkflow = readFileSync(new URL("../.github/workflows/svelte-publish.yml", import.meta.url), "utf8");
const canvasWorkflow = readFileSync(
  new URL("../.github/workflows/diagram-canvas-publish.yml", import.meta.url),
  "utf8",
);
const canvasManifest = JSON.parse(
  readFileSync(new URL("../packages/diagram-canvas/package.json", import.meta.url), "utf8"),
);
const graphManifest = JSON.parse(
  readFileSync(new URL("../packages/graph/package.json", import.meta.url), "utf8"),
);
const reviewCoreManifest = JSON.parse(
  readFileSync(new URL("../packages/review-core/package.json", import.meta.url), "utf8"),
);

// The `publish:` job body of a workflow, as lines.
function publishJobLines(workflowText, label) {
  const lines = workflowText.split("\n");
  const publishAt = lines.findIndex((l) => /^ {2}publish:\s*$/.test(l));
  assert.ok(publishAt >= 0, `${label} must have a publish job`);
  const job = [];
  for (let i = publishAt + 1; i < lines.length; i++) {
    if (/^ {2}[A-Za-z0-9_-]+:\s*$/.test(lines[i])) break;
    job.push(lines[i]);
  }
  return job;
}

const PINNED_SHA = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*@[0-9a-f]{40}$/;

test("collectSentropicDeps reads every exact @sentropic/* pin of the svelte manifest", () => {
  const deps = collectSentropicDeps(svelteManifest);
  const byName = new Map(deps.map((d) => [d.name, d.version]));
  assert.equal(byName.get(themesManifest.name), themesManifest.version);
  assert.equal(byName.get("@sentropic/design-system-rich-text"), "0.1.1");
  assert.equal(byName.get(graphManifest.name), graphManifest.version);
  assert.equal(byName.get("@sentropic/design-system-theme-dsfr"), "0.2.2");
  // DC-2a L4: the scene host makes diagram-canvas a runtime dependency. It
  // must stay an exact pin — a range would drop out of the gate in silence.
  assert.equal(byName.get("@sentropic/diagram-canvas"), canvasManifest.version);
  // Review kit: svelte pins review-core at its exact version so svelte-publish
  // fails closed while review-core is not yet on npm. The reader-document
  // challenge release bumps the workspace to 0.3.0; svelte keeps its exact pin
  // on the published 0.2.1 and moves it in its own bump.
  assert.equal(byName.get("@sentropic/design-system-review-core"), "0.2.1");
  assert.equal(reviewCoreManifest.version, "0.3.0");
  // sorted, and ranges/tags are ignored (only exact versions are gated)
  const names = deps.map((d) => d.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
  assert.deepEqual(collectSentropicDeps({ dependencies: { "@sentropic/graph": "^0.3.0", react: "19.0.0" } }), []);
  assert.deepEqual(collectSentropicDeps({}), []);
});

test("verifyDeps reports pins the registry does not resolve to the exact version", () => {
  const deps = [
    { name: "@sentropic/design-system-themes", version: "0.14.0" },
    { name: "@sentropic/graph", version: "0.3.0" },
  ];
  const allPresent = (name, version) => version;
  assert.deepEqual(verifyDeps(deps, allPresent), []);
  const missing = verifyDeps(deps, (name) => (name === "@sentropic/design-system-themes" ? null : "0.3.0"));
  assert.deepEqual(missing, [{ name: "@sentropic/design-system-themes", version: "0.14.0", seen: null }]);
  const drifted = verifyDeps(deps, (name, version) => (name === "@sentropic/graph" ? "0.2.0" : version));
  assert.deepEqual(drifted, [{ name: "@sentropic/graph", version: "0.3.0", seen: "0.2.0" }]);
});

test("main fails closed while the pinned themes version is not yet on npm", () => {
  const view = (name, version) => (name === themesManifest.name ? null : version);
  const code = main(["--workspace", "packages/components-svelte"], view);
  assert.equal(code, 1, "the gate must refuse to publish svelte while its pinned themes version is missing");
});

// DC-2a L4 release order: diagram-canvas → tokens (if changed) → svelte. With
// every other pin present, the svelte gate still refuses while the exact
// diagram-canvas version the manifest names is absent from the registry.
test("main fails closed while @sentropic/diagram-canvas is not yet on npm", () => {
  const view = (name, version) => (name === "@sentropic/diagram-canvas" ? null : version);
  const code = main(["--workspace", "packages/components-svelte"], view);
  assert.equal(code, 1, "the gate must refuse to publish svelte while diagram-canvas is missing");
});

test("main fails closed while @sentropic/design-system-review-core is not yet on npm", () => {
  const view = (name, version) => (name === "@sentropic/design-system-review-core" ? null : version);
  const code = main(["--workspace", "packages/components-svelte"], view);
  assert.equal(code, 1, "the gate must refuse to publish svelte while review-core is missing");
});

// Same gate one step up the chain: diagram-canvas pins diagram-core exactly.
test("the diagram-canvas gate fails closed while @sentropic/diagram-core is not yet on npm, and is never vacuous", () => {
  const deps = collectSentropicDeps(canvasManifest);
  assert.deepEqual(
    deps.map((d) => d.name),
    ["@sentropic/diagram-core"],
    "diagram-canvas must pin @sentropic/diagram-core exactly — an empty set makes the gate exit 1 on every tag",
  );
  assert.equal(main(["--workspace", "packages/diagram-canvas"], () => null), 1);
  assert.equal(main(["--workspace", "packages/diagram-canvas"], (name, version) => version), 0);
});

test("main passes when every pinned @sentropic/* version is on npm", () => {
  const view = (name, version) => version;
  assert.equal(main(["--workspace", "packages/components-svelte"], view), 0);
});

test('Preact checks every required dependency and leaves only Studio to the separate graph consumer', () => {
  const preact = JSON.parse(readFileSync(new URL('../packages/components-preact/package.json', import.meta.url), 'utf8'));
  assert.deepEqual(collectRuntimeDeps(preact).map(dep => dep.name).sort(),
    ['@preact/signals', '@sentropic/design-system-themes', '@sentropic/diagram-canvas', 'lucide-preact', 'preact']);
  for (const manifest of [
    { ...preact, peerDependenciesMeta: {} },
    { ...preact, dependencies: { ...preact.dependencies, '@sentropic/graph': '0.5.0' } },
    { ...preact, exports: { '.': './index.js' } },
    svelteManifest,
    JSON.parse(readFileSync(new URL('../packages/components-vue/package.json', import.meta.url), 'utf8')),
  ]) {
    assert.ok(collectRuntimeDeps(manifest).some(dep => dep.name === '@sentropic/graph'));
  }
});

for (const port of ['react', 'angular']) {
  test(`${port} builds the diagram dependencies and rejects unpublished siblings before release`, () => {
    const pkg = '@sentropic/design-system-' + port;
    const directory = 'packages/components-' + port;
    const file = port + '-publish.yml';
    const workflow = readFileSync(new URL('../.github/workflows/' + file, import.meta.url), 'utf8');
    const steps = publishJobLines(workflow, file).map(line => line.trim());
    const build = steps.indexOf('node scripts/ensure-theme-dists.mjs --no-hash --workspaces=' + pkg);
    const gate = steps.indexOf('run: node scripts/verify-deps-published.mjs --workspace ' + directory + ' --runtime');
    const publish = steps.findIndex(line => line.startsWith('run: npm publish --workspace ' + pkg + ' '));
    assert.ok(build >= 0 && build < gate && gate < publish);
    const dependencies = ['@sentropic/diagram-canvas'];
    if (port === 'angular') dependencies.push('@sentropic/design-system-preact');
    const manifest = JSON.parse(readFileSync(new URL('../' + directory + '/package.json', import.meta.url), 'utf8'));
    const deps = collectRuntimeDeps(manifest);
    for (const missing of dependencies) {
      const absent = verifyRuntimeDeps(deps, (name, range) => name === missing ? null : /^\d/.test(range) ? range : '1.0.0');
      assert.deepEqual(absent.map(dep => dep.name), [missing]);
    }
  });
}

test('Preact publish builds graph before Preact and checks packed imports and registry availability before publishing', () => {
  const workflow = readFileSync(new URL('../.github/workflows/preact-publish.yml', import.meta.url), 'utf8');
  const job = publishJobLines(workflow, 'preact-publish.yml').map(line => line.trim());
  let previous = -1;
  for (const command of [
    'npm --workspace @sentropic/design-system-tokens run build',
    'npm --workspace @sentropic/design-system-themes run build',
    'npm --workspace @sentropic/diagram-core run build',
    'npm --workspace @sentropic/diagram-canvas run build',
    'npm --workspace @sentropic/design-system-citation-core run build',
    'npm --workspace @sentropic/graph run build',
    'npm --workspace @sentropic/design-system-preact run build',
    'run: npm run dist:import-closure -- --workspaces=@sentropic/design-system-preact',
    'run: npm run pack:smoke -- --workspaces=@sentropic/design-system-preact',
    'run: node scripts/verify-deps-published.mjs --workspace packages/components-preact --runtime',
    'npm publish --workspace @sentropic/design-system-preact --access public --provenance',
  ]) {
    const index = job.indexOf(command);
    assert.ok(index > previous, `missing or out of order: ${command}`);
    previous = index;
  }
});

test('Vue publication requires the new rich-text release before Vue, even when 0.1.0 exists', () => {
  assert.equal(main(['--workspace', 'packages/components-vue', '--runtime'], (name, version) => name === '@sentropic/design-system-rich-text' ? '0.1.0' : version), 1);
});

test("npm-publish.yml publishes tokens then themes on the core-v tag (and the v lockstep), OIDC only, pinned SHAs", () => {
  // The core-v* tag is handled by the SAME workflow that is bound to tokens
  // and themes as npm trusted publisher (docs/release.md) — no second
  // publishing workflow with a different OIDC identity.
  assert.match(npmWorkflow, /tags:\s*\["v\[0-9\]\*",\s*"core-v\*"\]/, "trigger must be the v* lockstep and core-v* tags");
  assert.match(npmWorkflow, /id-token:\s*write/, "publish job must keep OIDC id-token: write");
  assert.match(npmWorkflow, /merge-base --is-ancestor/, "release-guard must keep the tag-is-ancestor guard");
  assert.match(npmWorkflow, /^permissions:\n {2}contents: read$/m, "least-privilege top-level permissions");
  assert.ok(!/NPM_TOKEN|NODE_AUTH_TOKEN|secrets\.NPM/.test(npmWorkflow), "no token secret: OIDC only");
  const usesRefs = [...npmWorkflow.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
  assert.ok(usesRefs.length >= 3, "expected checkout + setup-node steps");
  for (const ref of usesRefs) assert.match(ref, PINNED_SHA, `uses: must be pinned to a 40-hex SHA, got ${ref}`);
  const tokensAt = npmWorkflow.indexOf("npm publish --workspace @sentropic/design-system-tokens --access public");
  const themesAt = npmWorkflow.indexOf("npm publish --workspace @sentropic/design-system-themes --access public");
  assert.ok(tokensAt >= 0 && themesAt > tokensAt, "tokens must be published before themes (themes depends on tokens)");
  // On a core-v tag only the core pair publishes: the svelte publish line is
  // guarded by the lockstep condition, so design-system-svelte never has to
  // share the core version.
  const lockstepGuardAt = npmWorkflow.indexOf('if [ "$IS_LOCKSTEP" = "true" ]');
  const svelteAt = npmWorkflow.indexOf("npm publish --workspace @sentropic/design-system-svelte --access public");
  assert.ok(lockstepGuardAt >= 0, "the svelte publish must be conditional on the v lockstep tag");
  assert.ok(svelteAt > lockstepGuardAt, "svelte publishes only on the v<version> lockstep tag, not on core-v");
  // release-guard pins both core manifests to the core-v tag version
  assert.match(npmWorkflow, /packages\/tokens\/package\.json/);
  assert.match(npmWorkflow, /packages\/themes\/package\.json/);
  assert.match(npmWorkflow, /core-v/, "the core-v prefix must be handled (version extraction)");
});

test("svelte-publish.yml runs the fail-closed dep gate after checkout and before npm publish", () => {
  const job = publishJobLines(svelteWorkflow, "svelte-publish.yml");
  const checkoutAt = job.findIndex((l) => /actions\/checkout@/.test(l));
  const gateAt = job.findIndex((l) => /node scripts\/verify-deps-published\.mjs/.test(l));
  const publishStepAt = job.findIndex((l) => /npm publish --workspace/.test(l));
  assert.ok(checkoutAt >= 0, "publish job must check out the repository (the gate reads scripts/)");
  assert.ok(gateAt > checkoutAt, "dep gate must run after checkout");
  assert.ok(publishStepAt > gateAt, "dep gate must run before npm publish — fail closed");
});

test("diagram-canvas-publish.yml runs the fail-closed dep gate on its own manifest after checkout and before npm publish", () => {
  const job = publishJobLines(canvasWorkflow, "diagram-canvas-publish.yml");
  const checkoutAt = job.findIndex((l) => /actions\/checkout@/.test(l));
  const gateAt = job.findIndex((l) =>
    /node scripts\/verify-deps-published\.mjs --workspace packages\/diagram-canvas\s*$/.test(l),
  );
  const publishStepAt = job.findIndex((l) => /npm publish --workspace @sentropic\/diagram-canvas/.test(l));
  assert.ok(checkoutAt >= 0, "publish job must check out the repository (the gate reads scripts/)");
  assert.ok(gateAt > checkoutAt, "dep gate must run after checkout, on packages/diagram-canvas");
  assert.ok(publishStepAt > gateAt, "dep gate must run before npm publish — fail closed");
});

for (const [workflow, workspace] of [['vue-publish.yml', 'components-vue'], ['dataviz-publish.yml', 'dataviz-core']]) {
  test(`${workflow} gates every publish on registry dependency availability`, () => {
    const text = readFileSync(new URL(`../.github/workflows/${workflow}`, import.meta.url), 'utf8');
    const job = publishJobLines(text, workflow).join('\n');
    const gate = `node scripts/verify-deps-published.mjs --workspace packages/${workspace}`;
    assert.ok(job.indexOf(gate) > job.indexOf('actions/checkout@'), 'gate runs after checkout');
    assert.ok(job.indexOf(gate) < job.indexOf('npm publish --workspace'), 'gate runs before first publication');
    if (workflow === 'dataviz-publish.yml') assert.match(job, /verify-deps-published\.mjs --workspace "packages\/\$\{package#@sentropic\/\}" --runtime/,
      'each adapter is checked after core exists and before publishing that adapter');
  });
}

test('runtime gate checks all dependencies and peers, including optional external exact pins and ranges', () => {
  const deps = collectRuntimeDeps({ dependencies: { external: '1.2.3', '@sentropic/core': '2.0.0' }, peerDependencies: { vue: '^3.5', optional: '4.5.6' }, peerDependenciesMeta: { optional: { optional: true } }, devDependencies: { test: '1.0.0' } });
  assert.equal(deps.length, 4);
  assert.equal(verifyRuntimeDeps(deps, (_, version) => version === '^3.5' ? '3.5.45' : version).length, 0);
  for (const missing of deps) assert.equal(verifyRuntimeDeps(deps, (name, version) => name === missing.name ? null : version === '^3.5' ? '3.5.45' : version).length, 1);
  assert.equal(verifyRuntimeDeps([{ name: 'external', version: '1.2.3' }], () => '1.2.4').length, 1);
});

test('the live Focus Elements peer ships in a new Vue minor with aligned consumers', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const manifest = (path) => JSON.parse(read(`${path}/package.json`));
  const vue = manifest('packages/components-vue');
  const elements = manifest('packages/elements');
  const lock = JSON.parse(read('package-lock.json')).packages;
  if (elements.version === '0.15.0') {
    assert.equal(vue.peerDependencies[elements.name], elements.version);
    assert.equal(lock['packages/components-vue'].peerDependencies[elements.name], elements.version);
    assert.equal(lock['packages/components-vue'].version, vue.version);
    const [major, minor] = vue.version.split('.').map(Number);
    assert.ok(major > 0 || minor > 54, 'the new exact peer requires a new Vue minor');
    assert.ok(read('CHANGELOG.md').includes(`Vue ${vue.version}`));
    const release = read('docs/release.md');
    const elementsTag = release.indexOf('`elements-v0.15.0`');
    assert.ok(elementsTag >= 0 && release.indexOf(`\`vue-v${vue.version}\``) > elementsTag,
      'Elements must be published before Vue');
  }
  for (const consumer of ['apps/docs', 'packages/dataviz-vue']) {
    const { dependencies, peerDependencies } = manifest(consumer);
    assert.equal(dependencies?.[vue.name] ?? peerDependencies?.[vue.name], vue.version, consumer);
    assert.equal(lock[consumer].dependencies?.[vue.name] ?? lock[consumer].peerDependencies?.[vue.name],
      vue.version, `${consumer} lockfile`);
  }
});
