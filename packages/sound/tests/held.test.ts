import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createEngine, type Effect } from '../src/engine.js';
import { loopOf, noiseLoop, RATE, samplesFor } from '../src/synthesis.js';
import { createMixer } from '../src/mixer.js';
import { createTestAudio, measure } from '../src/testing.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const quiet: Effect = { level: 0.2, make: () => samplesFor(0.1) };
const EFFECTS = { win: quiet, end: quiet };
const HELD = {
  hum: { level: 0.1, make: () => loopOf(0.5, [{ frequency: 46, level: 1 }, { frequency: 92, level: 0.6 }]) },
  air: { level: 0.1, make: () => noiseLoop(1.6, 250, 1300) },
};
type Long = keyof typeof HELD;
const NAMES = Object.keys(HELD) as Long[];
const pieces = () => Promise.reject(new Error('no music here'));

async function setup() {
  const { context, audio } = createTestAudio();
  const engine = createEngine(audio, { effects: EFFECTS, held: HELD, pieces });
  await vi.advanceTimersByTimeAsync(500);
  for (const name of NAMES) engine.hold(name, 0);
  await vi.advanceTimersByTimeAsync(500);
  /** Decibels of some seconds, told at each step. */
  const play = async (seconds: number, tell: () => void = () => {}) => {
    let power = 0;
    for (let i = 0; i < seconds * 20; i++) {
      tell();
      power += 10 ** (measure(context.run(0.05)[0]).level / 10);
      await vi.advanceTimersByTimeAsync(50);
    }
    return 10 * Math.log10(power / (seconds * 20));
  };
  return { context, engine, play };
}

it.each(NAMES)('makes %s without beginning or end, always the same', (name) => {
  const samples = HELD[name].make();
  expect(samples.every(Number.isFinite)).toBe(true);
  expect(HELD[name].make()).toEqual(samples);
  expect(samples.length / RATE).toBeLessThanOrEqual(2);
  // From its last sample to its first one, no larger step than those inside.
  let step = 0;
  for (let i = 1; i < samples.length; i++) step = Math.max(step, Math.abs(samples[i] - samples[i - 1]));
  expect(Math.abs(samples[0] - samples[samples.length - 1])).toBeLessThanOrEqual(step);
});

it('makes them only for a game that asks', async () => {
  const { context, audio } = createTestAudio();
  const made = vi.spyOn(context, 'createBuffer');
  const engine = createEngine(audio, { effects: EFFECTS, held: HELD, pieces });
  await vi.advanceTimersByTimeAsync(500);
  const before = made.mock.calls.length;
  engine.hold('hum', 1);
  expect(made).toHaveBeenCalledTimes(before); // never inside a frame
  expect(engine.voices).toBe(0);
  await vi.advanceTimersByTimeAsync(500);
  expect(made).toHaveBeenCalledTimes(before + NAMES.length);
});

it('dies away without news, leaves nothing behind, and comes back', async () => {
  const { context, engine, play } = await setup();
  expect(engine.voices).toBe(0);
  expect(await play(1, () => engine.hold('hum', 1))).toBeGreaterThan(-50);
  expect(engine.voices).toBe(1);
  await play(1.4);
  expect(context.sources.size).toBe(0);
  expect(await play(0.5)).toBeLessThan(-90);
  expect(await play(1, () => engine.hold('hum', 1))).toBeGreaterThan(-50);
});

it('frees a sound that is told to be silent again and again', async () => {
  const { context, engine, play } = await setup();
  const tell = (air: number) => () => { engine.hold('hum', 0.4); engine.hold('air', air); };
  await play(1, tell(1));
  expect(context.sources.size).toBe(2);
  await play(3, tell(0));
  expect(context.sources.size).toBe(1);
  await play(0.5, tell(1));
  expect(context.sources.size).toBe(2);
});

it('fades at the end of a round and when it is left', async () => {
  const { context, engine, play } = await setup();
  for (const end of [() => engine.end('done'), () => engine.close()]) {
    await play(1, () => NAMES.forEach((name) => engine.hold(name, 1)));
    end();
    context.run(0.26);
    expect(engine.voices).toBe(0);
  }
});

it('stops with a pause and with a page that leaves', async () => {
  const { context, engine, play } = await setup();
  const all = () => NAMES.forEach((name) => engine.hold(name, 1));
  for (const cut of [false, true]) {
    await play(1, all);
    expect(engine.voices).toBe(2);
    engine.pause(cut);
    context.run(cut ? 0.05 : 0.3);
    expect(engine.voices).toBe(0);
  }
  expect(vi.getTimerCount()).toBe(0);
});

it('takes no rate that is not a speed, and nothing at all without sounds that last', async () => {
  const { engine, play } = await setup();
  for (const rate of [Number.NaN, Infinity, 0, -1]) expect(await play(0.5, () => engine.hold('hum', 1, rate)), String(rate)).toBeGreaterThan(-60);
  const bare = createEngine(createTestAudio().audio, { effects: EFFECTS, pieces });
  expect(() => (bare.hold as (name: string, level: number) => void)('hum', 1)).not.toThrow();
});

it('takes no short effect for a sound that lasts', async () => {
  const { context, engine } = await setup();
  for (const name of ['win', 'toString', 'nothing']) expect(() => (engine.hold as (name: string, level: number) => void)(name, 1), name).not.toThrow();
  expect(context.sources.size).toBe(0);
});

it('goes two octaves up at most', async () => {
  const { context, engine, play } = await setup();
  await play(1, () => engine.hold('hum', 1, 1e6));
  expect([...context.sources].map((source) => source.playbackRate.at(context.currentTime))).toEqual([expect.closeTo(4, 1)]);
});

it('starts nothing in a group that closes', () => {
  const { context, audio } = createTestAudio();
  const { effects, hush } = createMixer(audio);
  hush(0.1);
  const late = effects.hold(audio.createBuffer(1, 100, 24_000));
  late.set(1, 1);
  late.leave();
  expect(late.over).toBe(true);
  expect(context.sources.size).toBe(0);
});
