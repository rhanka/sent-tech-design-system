import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const folder = new URL('../src/', import.meta.url);
const files = readdirSync(folder);
const read = (file: string) => readFileSync(new URL(file, folder), 'utf8');
const importsOf = (file: string, types = true) => [...read(file).matchAll(/^(import|export)( type)?[^;']*? from '([^']+)';/gm)].filter(([, , type]) => types || !type).map(([, , , name]) => name);

it('stands alone: no import from outside, no storage, no network, no style sheet, no name of a site', () => {
  for (const file of files) {
    for (const name of importsOf(file)) expect(name, file).toMatch(/^\.\/[a-zA-Z]+\.js$/);
    const code = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    expect(code, file).not.toMatch(/\bimport\(|stp-games|localStorage|sessionStorage|indexedDB|\bfetch\(|XMLHttpRequest|getComputedStyle|--st-/);
    // Only the texts of the canvas need a page: they are drawn on another one.
    if (file !== 'atlas.ts') expect(code, file).not.toMatch(/\bdocument\./);
  }
});

it('no file of src outside testing.ts imports testing.js', () => {
  for (const file of files) {
    if (file === 'testing.ts') continue;
    expect(importsOf(file), file).not.toContain('./testing.js');
  }
});

/** All that comes with a file when it runs. */
function behind(file: string, all = new Set<string>()): Set<string> {
  for (const name of importsOf(file, false)) {
    const next = name.slice(2).replace(/\.js$/, '.ts');
    if (!all.has(next)) behind(next, all.add(next));
  }
  return all;
}

it.each(['types', 'shapes', 'faces', 'surfaces', 'bake', 'materials', 'stuffs', 'moods', 'theme', 'solid', 'picking', 'stage', 'camera', 'turning', 'hazards', 'testing'])('%s comes without the renderer nor its shaders', (name) => {
  expect([...behind(`${name}.ts`)]).not.toEqual(expect.arrayContaining(['renderer.ts']));
  expect([...behind(`${name}.ts`)]).not.toEqual(expect.arrayContaining(['shaders.ts']));
});

it('has one entry for each file, and names no file that is not there', () => {
  const { exports } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { exports: Record<string, unknown> };
  expect(Object.keys(exports).sort()).toEqual(files.map((file) => `./${file.replace('.ts', '')}`).sort());
});
