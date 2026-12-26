import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createEngine, type Effect, type Piece } from '../src/engine.js';
import { samplesFor } from '../src/synthesis.js';
import { createTestAudio, measure } from '../src/testing.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const line = (melody: string) => ({ chords: 'C', lines: { lead: melody } });
const tune: Piece = {
  id: 'tune', title: 'Tune', tempo: 120, beats: 4, key: 'C', mode: 'major', gain: 1,
  tracks: { lead: { instrument: 'marimba', gain: 1 } },
  sections: { a: { chords: 'C', lines: { melody: 'C5q D5 E5 G5' } } }, opening: { section: 'a', melody: 'lead' }, form: [{ section: 'a', melody: 'lead' }], turns: [0],
  figures: { won: line('C6w'), lost: line('C5w'), done: line('E5w') },
};

it('plays the effects and the pieces that it is given, and no others', async () => {
  const made: string[] = [];
  const effect = (name: string): Effect => ({ level: 0.2, make: () => { made.push(name); return samplesFor(0.1).fill(0.5); } });
  const { context, audio } = createTestAudio();
  const engine = createEngine(audio, { effects: { ding: effect('ding'), win: effect('win'), end: effect('end') }, pieces: () => tune });
  expect(made, 'nothing is made inside the call').toEqual([]);
  await vi.advanceTimersByTimeAsync(500);
  expect(made).toEqual(['ding', 'win', 'end']);
  engine.effect('ding');
  expect(engine.voices).toBe(1);
  context.run(1, true);
  // Without any music, each end has its effect.
  engine.end('done');
  engine.end('won');
  expect(engine.voices).toBe(2);
  context.run(1, true);

  engine.open('tune');
  engine.play();
  await vi.advanceTimersByTimeAsync(500);
  expect(engine.voices).toBeGreaterThan(0);
  engine.pause(true);
  context.run(0.1, true);
  expect(context.sources.size).toBe(0);
  expect(made).toHaveLength(3);
});

it('waits for a piece that is still to be loaded, and goes on without one that cannot be', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const quiet: Effect = { level: 0.2, make: () => samplesFor(0.1) };
  const { audio } = createTestAudio();
  let arrive = (_: Piece) => {};
  const pieces = (id: 'far' | 'lost') => (id === 'far' ? new Promise<Piece>((resolve) => { arrive = resolve; }) : Promise.reject(new Error('offline')));
  const engine = createEngine(audio, { effects: { win: quiet, end: quiet }, pieces });
  engine.play();
  engine.open('far');
  await vi.advanceTimersByTimeAsync(500);
  expect(engine.voices).toBe(0);
  arrive(tune);
  await vi.advanceTimersByTimeAsync(500);
  expect(engine.voices).toBeGreaterThan(0);
  engine.open('lost');
  await vi.advanceTimersByTimeAsync(500);
  expect(warn).toHaveBeenCalledOnce();
  engine.close();
  warn.mockRestore();
});

/** The level of a second of sound, in decibels, after what `tell` asks for. */
async function heard(tell: (hit: (force?: number) => void, wait: (seconds: number) => void) => void) {
  const { context, audio } = createTestAudio();
  const knock: Effect = { level: 0.3, make: () => samplesFor(0.2).fill(0.5) };
  const engine = createEngine(audio, { effects: { knock, win: knock, end: knock }, pieces: () => tune });
  await vi.advanceTimersByTimeAsync(500);
  context.run(1, true);
  tell((force) => engine.effect('knock', 0, undefined, force), (seconds) => context.run(seconds, true));
  const [left] = context.run(0.02);
  return { samples: left, level: measure(left).level, voices: engine.voices };
}

it('hits as hard as it is told, and at its whole level without a word', async () => {
  const whole = await heard((hit) => hit());
  const levels: number[] = [];
  for (const force of [0, 0.25, 0.5, 0.75]) levels.push((await heard((hit) => hit(force))).level);
  for (const [i, level] of levels.entries()) expect(levels[i + 1] ?? whole.level).toBeGreaterThan(level + 1);
  expect(whole.level - levels[0]).toBeGreaterThan(14);
  // Not a number, or out of the range.
  for (const force of [1, undefined, Number.NaN, Infinity, -Infinity, 7]) expect((await heard((hit) => hit(force))).samples, String(force)).toEqual(whole.samples);
  expect((await heard((hit) => hit(-3))).samples).toEqual((await heard((hit) => hit(0))).samples);
});

it('is not tired by touches as by hits, and lets a hit through right after a touch', async () => {
  const after = (force: number) => heard((hit, wait) => {
    for (let i = 0; i < 8; i++) { hit(force); wait(0.25); }
    hit();
  });
  expect((await after(0.1)).level).toBeGreaterThan((await after(1)).level + 3);
  expect((await heard((hit) => { hit(0.1); hit(1); })).voices).toBe(2);
  expect((await heard((hit) => { hit(1); hit(0.1); hit(1); })).voices).toBe(1);
});
