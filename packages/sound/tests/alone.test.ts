import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const folder = new URL('../src/', import.meta.url);

it('stands alone: no import from outside, no storage, no network, no name of a site', () => {
  const files = readdirSync(folder);
  expect(files).toHaveLength(10);
  for (const file of files) {
    const text = readFileSync(new URL(file, folder), 'utf8');
    for (const [, name] of text.matchAll(/\b(?:from |import ?\(?)'([^']+)'/g)) expect(name, file).toMatch(/^\.\/[a-z]+\.js$/);
    expect(text, file).not.toMatch(/stp-games|localStorage|sessionStorage|indexedDB|\bfetch\(|XMLHttpRequest|\bdocument\.|\bwindow\./);
  }
});
