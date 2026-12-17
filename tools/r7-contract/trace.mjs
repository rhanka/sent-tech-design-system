import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const dir = 'docs/decisions/r7-converge-final';
const read = file => readFileSync(dir + '/' + file);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const rows = file => read(file).toString().split('\n').filter(row => /^\| \d\d /.test(row));
const decisions = rows('RECONCILIATION.md');
const trace = rows('TRACE.md');
const gallery = read('README.md').toString();
const { cases } = JSON.parse(read('measurements.json'));
assert.equal(decisions.length, 58);
assert.equal(trace.length, decisions.length);
for (const [i, row] of trace.entries()) {
  const id = String(i + 1).padStart(2, '0');
  const [, key, before, after, main, branch, target, lock, digest] = row.split('|').map(field => field.trim());
  assert.equal(key, id);
  const decision = decisions[i];
  assert.ok(decision.startsWith('| ' + id + ' '), id + ' missing from reconciliation');
  assert.equal(digest, hash(decision).slice(0, 16), id + ' decision changed without reviewing the evidence');
  assert.equal(lock, decision.split('|').at(-2).trim(), id + ' check changed');
  for (const state of [before, after]) assert.match(state, /^(met|gap|partial|staged)$/);
  const ref = main.match(/^\[main\]\(img\/main\/([\w-]+)-light\.png\)$/)?.[1];
  assert.ok(cases[ref], id + ' missing scene');
  assert.equal(branch, '[branch](' + cases[ref].after.images.light.ref + ')');
  assert.match(target, /^\[r4\]\(img\/target\/moment-0(5[4-9]|6[0-2])\.png\)$|^\[decision\]\(\.\.\/r7-plan-converge\/index\.html\)$/);
}
for (const [key, data] of Object.entries(cases)) {
  for (const version of ['main', 'after']) for (const theme of ['light', 'dark']) {
    const { ref, hash: expected } = data[version].images[theme];
    assert.equal(ref, 'img/' + version + '/' + key + '-' + theme + '.png');
    assert.equal(hash(read(ref)), expected, ref + ' changed');
    assert.ok(gallery.includes('(' + ref + ')'), ref + ' missing from gallery');
  }
}
for (let i = 54; i <= 62; i++) {
  const name = 'moment-0' + i + '.png';
  assert.equal(hash(read('img/target/' + name)), hash(read('../r7-plan-converge/img/' + name)), name + ' differs from r4');
  assert.ok(gallery.includes('(img/target/' + name + ')'));
}
console.log('R7 evidence verified for', decisions.length, 'requirements and', Object.keys(cases).length, 'layouts');
