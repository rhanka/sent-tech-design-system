/**
 * Every sound of the package, to the bit. A change here is a change that somebody can hear, or a new version of Node whose `Math` rounds in
 * another way: read which one it is before writing the file again, with FREEZE=1.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createEngine, type Effect, type Piece } from '../src/engine.js';
import { INSTRUMENTS } from '../src/instruments.js';
import { loopOf, noiseLoop, samplesFor } from '../src/synthesis.js';
import { createTestAudio } from '../src/testing.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const hash = (...parts: readonly Float32Array[]) => {
  const sum = createHash('sha256');
  for (const { buffer, byteOffset, byteLength } of parts) sum.update(new Uint8Array(buffer, byteOffset, byteLength));
  return sum.digest('hex').slice(0, 16);
};

const FILE = new URL('./frozen.json', import.meta.url);
const frozen: Record<string, string> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
// CI uses Node 22. Its Math rounding differs from the Node 26 reference
// on four pitches. Keep a single exact expected hash per pitch and runtime.
if (process.versions.node.startsWith('22.')) {
  if (process.env.FREEZE) throw new Error('Regenerate frozen.json with Node 26.');
  Object.assign(frozen, {
    'bass 28': '7e90fb2cca9beeb3',
    'horns 66': '92db550875e4a4ae',
    'slap 28': 'e5f62e2bfefcff69',
    'twang 66': 'c3236e91f399ae07',
  });
}

const check = (made: Record<string, string>) => {
  if (process.env.FREEZE) writeFileSync(FILE, `${JSON.stringify(Object.assign(frozen, made), null, 2)}\n`);
  expect(made).toEqual(Object.fromEntries(Object.keys(made).map((name) => [name, frozen[name]])));
};

it('makes the same samples for each instrument, low, middle and high', () => {
  const made: Record<string, string> = {};
  for (const [name, { range, make }] of Object.entries(INSTRUMENTS)) {
    for (const pitch of range ? [range[0], Math.round((range[0] + range[1]) / 2), range[1]] : [0]) made[`${name} ${pitch}`] = hash(make(pitch));
  }
  check(made);
});

it('makes the same loops', () => {
  check({ loop: hash(loopOf(0.5, [{ frequency: 46, level: 1 }, { frequency: 92, level: 0.5 }])), 'noise loop': hash(noiseLoop(1, 700, 2600)) });
});

const line = (lead: string) => ({ chords: 'C', lines: { lead } });
const tune: Piece = {
  id: 'tune', title: 'Tune', tempo: 120, rush: 0.1, beats: 4, swing: 0.6, key: 'C', mode: 'major', gain: 0.8,
  tracks: {
    lead: { instrument: 'piano', gain: 0.6, pan: 0.2, echo: [0.5, 0.3] },
    pad: { instrument: 'pad', gain: 0.15, pan: -0.3, low: 'G3', pattern: '[a b c]w', yields: true },
    low: { instrument: 'bass', gain: 0.5, low: 'C2', pattern: '1q 5 1 5' },
    drum: { instrument: 'kick', gain: 0.6, beat: 'x.x.', push: 0.4 },
  },
  sections: { a: { chords: 'C | Am | F | G', lines: { melody: 'C5e D5 E5 G5 A5h | E5q C5 A4 r | F5h A5 | G5q. D5e B4h' } } },
  opening: { section: 'a', melody: 'lead' }, form: [{ section: 'a', melody: 'lead', lift: 0.2 }], turns: [0, 2],
  rise: { from: 0.9, step: { section: 'a', melody: 'lead' }, up: 2, then: 0 },
  figures: { won: line('[C5 E5 G5]q C6h.'), lost: line('E5h C5'), done: line('E5w') },
};

it('plays the same round: a music, its tension, its last lap, effects, a sound that lasts, a pause and the end', async () => {
  const ding: Effect = { level: 0.3, tuned: true, steps: [0, 4, 7], duck: 0.5, make: () => samplesFor(0.2).map((_, i) => Math.sin(i / 8) * Math.exp(-i / 900)) };
  const { context, audio } = createTestAudio();
  const engine = createEngine(audio, { effects: { ding, win: ding, end: ding }, held: { air: { level: 0.05, make: () => noiseLoop(0.5, 300, 1200) } }, pieces: () => tune });
  engine.setVolumes(0.8, 0.9);
  engine.open('tune');
  await vi.advanceTimersByTimeAsync(3000);
  engine.play();
  const heard: Float32Array[] = [];
  for (let step = 0; step < 24 * 20; step++) {
    if (step % 45 === 0) engine.effect('ding');
    if (step % 60 === 0) engine.effect('ding', 0.1, step / 60);
    if (step > 100 && step < 160) engine.hold('air', 1, 1 + step / 400);
    if (step % 40 === 0) engine.setTension(step / 400);
    if (step === 250) engine.pause();
    if (step === 260) engine.play();
    if (step === 420) engine.end('won');
    heard.push(...context.run(0.05));
    await vi.advanceTimersByTimeAsync(50);
  }
  expect(Math.max(...heard.map((part) => part.reduce((most, value) => Math.max(most, Math.abs(value)), 0)))).toBeGreaterThan(0.1);
  check({ round: hash(...heard) });
});
