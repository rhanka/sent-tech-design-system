// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { serializeNonArchimateHosts } from './test-support/nonArchimateDom.js';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('non-ArchiMate desktop DOM byte identity (r7 links and unchanged 73c9cef21 empty hosts)', () => {
  it('serialises both hosts byte-identically to the committed baselines', async () => {
    const serialized = await serializeNonArchimateHosts();
    expect(Object.keys(serialized).sort()).toEqual([
      'empty-numbered',
      'empty-standard',
      'linked-numbered',
      'linked-standard',
    ]);
    for (const name of Object.keys(serialized)) {
      const baseline = readFileSync(
        resolve(import.meta.dirname, `../tests/__fixtures__/non-archimate-dom/${name}.html`),
        'utf8',
      );
      expect(serialized[name], name).toBe(baseline);
    }
  });
});
