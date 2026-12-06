import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { releasePlan } from './dataviz-release.mjs';

const adapters = ['core', 'svelte', 'react', 'vue', 'angular'];
const current = Object.fromEntries(adapters.map(adapter => [adapter,
  JSON.parse(readFileSync(new URL(`../packages/dataviz-${adapter}/package.json`, import.meta.url), 'utf8'))]));
const releaseTag = 'dataviz-vue-v0.11.0-next.0';
const family = version => Object.fromEntries(adapters.map(adapter => [adapter, {
  name: `@sentropic/dataviz-${adapter}`, version,
  dependencies: adapter === 'core' ? {} : { '@sentropic/dataviz-core': version },
}]));

test('the Focus Vue prerelease uses an independent tag with matching consumer pins', () => {
  const plan = releasePlan(releaseTag, current);
  assert.deepEqual(plan, { version: '0.11.0-next.0', packages: '@sentropic/dataviz-vue', workspaces: '@sentropic/dataviz-vue' });
  assert.equal(current.vue.dependencies['@sentropic/design-system-vue'], '0.66.0-next.0');
  const docs = JSON.parse(readFileSync(new URL('../apps/docs/package.json', import.meta.url), 'utf8'));
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  assert.equal(docs.dependencies[current.vue.name], plan.version);
  assert.equal(lock.packages['apps/docs'].dependencies[current.vue.name], plan.version);
  assert.equal(lock.packages['packages/dataviz-vue'].version, plan.version);
  assert.equal(lock.packages['packages/dataviz-vue'].dependencies['@sentropic/design-system-vue'],
    current.vue.dependencies['@sentropic/design-system-vue']);
  for (const reservedVersion of ['0.6.0-next.0', '0.7.0-next.0', '0.8.0-next.0']) {
    assert.throws(() => releasePlan(`dataviz-vue-v${reservedVersion}`, current), /does not match/);
  }
});

test('timeline dependency updates have their own release versions and matching workspace pins', () => {
  const readJson = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
  const lock = readJson('package-lock.json').packages;
  const docs = readJson('apps/docs/package.json');
  const svelte = readJson('packages/components-svelte/package.json');
  const vue = readJson('packages/components-vue/package.json');
  const shell = readJson('packages/artifact-shell/package.json');

  for (const [adapter, component, minimumMinor] of [['svelte', svelte, 6], ['vue', vue, 7]]) {
    const { name, version, dependencies } = current[adapter];
    const workspace = lock['packages/dataviz-' + adapter];
    assert.ok(Number(version.split('.')[1]) >= minimumMinor, name + ' needs a new minor for its component pin');
    assert.deepEqual(releasePlan('dataviz-' + adapter + '-v' + version, current),
      { version, packages: name, workspaces: name });
    assert.equal(dependencies[component.name], component.version);
    assert.equal(workspace.version, version);
    assert.equal(workspace.dependencies[component.name], component.version);
    assert.equal(docs.dependencies[name], version);
    assert.equal(lock['apps/docs'].dependencies[name], version);
  }
  assert.ok(Number(shell.version.split('.')[1]) >= 2, 'artifact shell needs a new minor for its peer pin');
  assert.equal(lock['packages/artifact-shell'].version, shell.version);
  for (const field of ['peerDependencies', 'devDependencies']) {
    assert.equal(shell[field][svelte.name], svelte.version);
    assert.equal(lock['packages/artifact-shell'][field][svelte.name], svelte.version);
  }
});

test('0.5.x family releases skip the ahead Vue prerelease in publish and propagation selection', () => {
  for (const version of ['0.5.0', '0.5.1']) {
    const manifests = family(version);
    manifests.vue = current.vue;
    const plan = releasePlan(`dataviz-v${version}`, manifests);
    assert.equal(plan.packages, '@sentropic/dataviz-core @sentropic/dataviz-svelte @sentropic/dataviz-react @sentropic/dataviz-angular');
    assert.equal(plan.workspaces, plan.packages.replaceAll(' ', ','));
  }
});

test('a core patch skips both ahead adapters in publish and propagation selection', () => {
  const version = '0.5.2';
  const manifests = { ...family(version), svelte: current.svelte, vue: current.vue };
  assert.deepEqual(releasePlan(`dataviz-v${version}`, manifests), {
    version,
    packages: '@sentropic/dataviz-core @sentropic/dataviz-react @sentropic/dataviz-angular',
    workspaces: '@sentropic/dataviz-core,@sentropic/dataviz-react,@sentropic/dataviz-angular',
  });
});

test('matching stable and prerelease families still publish all five packages', () => {
  for (const version of ['0.6.0', '0.6.0-rc.1']) {
    assert.equal(releasePlan(`dataviz-v${version}`, family(version)).packages.split(' ').length, 5);
  }
});

test('family and internal pin mismatches outside the ahead adapter lines fail closed', () => {
  for (const mutate of [
    m => { m.react.version = '0.5.1'; },
    m => { m.react.dependencies['@sentropic/dataviz-core'] = '^0.5.0'; },
    m => { m.svelte.version = '0.5.1'; },
    m => { m.svelte.version = '0.4.0'; },
    m => { m.vue.version = '0.6.0'; },
    m => { m.vue.version = '0.4.0-next.0'; },
    m => { m.vue.version = '0.5.0-next.0'; },
  ]) {
    const manifests = family('0.5.0'); mutate(manifests);
    assert.throws(() => releasePlan('dataviz-v0.5.0', manifests));
  }
  const drift = structuredClone(current);
  drift.vue.dependencies['@sentropic/dataviz-core'] = drift.vue.version;
  assert.throws(() => releasePlan(releaseTag, drift), /dataviz-vue -> @sentropic\/dataviz-core/);
  for (const adapter of ['svelte', 'vue']) {
    const drift = structuredClone(current);
    drift[adapter].dependencies['@sentropic/dataviz-core'] = '^0.5.1';
    assert.throws(() => releasePlan('dataviz-' + adapter + '-v' + current[adapter].version, drift), /does not match/);
  }
});

test('malformed tags, mismatching Vue tags and latest prereleases cannot publish', () => {
  for (const tag of ['other-v0.5.0', 'dataviz-v0.5', 'dataviz-v0.5.0-next.01',
    'dataviz-v0.5.0-latest.0', 'dataviz-vue-v0.6.0-latest.0',
    'dataviz-vue-v0.6.0', 'dataviz-vue-v0.6.0-next.1', 'dataviz-v0.6.0-next.0']) {
    assert.throws(() => releasePlan(tag, current), tag);
  }
});
