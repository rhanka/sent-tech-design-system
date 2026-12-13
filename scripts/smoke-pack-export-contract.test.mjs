import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('packed Vue verification rejects missing public names even when export counts match', async () => {
  const richText = JSON.parse(readFileSync(new URL('../packages/rich-text/package.json', import.meta.url), 'utf8'));
  const template = readFileSync(new URL('./smoke-pack-verify-template.mjs', import.meta.url), 'utf8')
    .replaceAll('__SMOKE_RICH_TEXT_VERSION_JSON__', JSON.stringify(richText.version))
    .replaceAll('__SMOKE_TARGETS_JSON__', '[]')
    .replaceAll('__SMOKE_MIN_EXPORT_COUNTS_JSON__', '{}')
    .replaceAll('__SMOKE_REQUIRED_EXPORTS_JSON__', JSON.stringify({ proof: ['Chart', 'toSpec'] }));
  const source = template + '\nexport { assertModuleExports, failures };';
  const { assertModuleExports, failures } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  assertModuleExports('proof', { Chart: {}, unrelated: () => {} }, 2);
  assert.deepEqual(failures.splice(0), ['proof: missing public exports: toSpec']);
  assertModuleExports('proof', { Chart: {}, toSpec: () => {} }, 2);
  assert.deepEqual(failures, []);
});

test('every deep-verified package has a registered verifier in the template', async () => {
  // Regression of the PR-447 r1 finding: @sentropic/design-system-preact was a
  // deep-verification target with no verifier, so the runner failed
  // deterministically ("no verifier registered for this package") in CI and in
  // publication. The runner still refuses to pass silently; this keeps the two
  // lists from drifting apart in the first place.
  const { readFileSync } = await import('node:fs');
  const smoke = readFileSync(new URL('./smoke-pack.mjs', import.meta.url), 'utf8');
  const start = smoke.indexOf('const deepVerify = {');
  assert.ok(start > 0, 'smoke-pack.mjs no longer declares a deepVerify map');
  const block = smoke.slice(start, smoke.indexOf('\n};\n', start));
  const targets = [...block.matchAll(/^ {2}"([^"]+)": \{/gm)].map((match) => match[1]);
  // The two names the map keys through a constant rather than a literal.
  targets.push('@sentropic/design-system-review-core', '@sentropic/design-system-citation-core');
  assert.ok(targets.includes('@sentropic/design-system-preact'), 'preact is not a deep-verification target');

  const template = readFileSync(new URL('./smoke-pack-verify-template.mjs', import.meta.url), 'utf8');
  const registered = new Set(
    [...template.matchAll(/^ {2}"([^"]+)": verify[A-Za-z]+,/gm)].map((match) => match[1]),
  );
  assert.deepEqual(targets.filter((name) => !registered.has(name)), []);
});
