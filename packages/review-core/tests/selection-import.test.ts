import assert from 'node:assert/strict';
import { test, vi } from 'vitest';

test('selection can be imported when HTMLElement has no innerText accessor', async () => {
  vi.resetModules();
  vi.stubGlobal('HTMLElement', class HTMLElement {});
  try {
    const selection = await import('../src/selection/index.js');
    assert.equal(typeof selection.brief, 'function');
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});
