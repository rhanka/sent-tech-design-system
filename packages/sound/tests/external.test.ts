import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createEngine, type Effect } from '../src/engine.js';
import { createMixer, PAUSE } from '../src/mixer.js';
import { samplesFor } from '../src/synthesis.js';
import { createTestAudio, measure } from '../src/testing.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function setup() {
  const { audio, context } = createTestAudio();
  const hit: Effect = { level: 0.1, make: () => samplesFor(0.2).fill(1) };
  const engine = createEngine(audio, { effects: { win: hit, end: hit }, pieces: () => new Promise<never>(() => {}) });
  const source = audio.createBufferSource();
  source.buffer = audio.createBuffer(1, 128, audio.sampleRate);
  source.buffer.getChannelData(0).fill(0.02);
  source.loop = true;
  source.start();
  return { audio, context, engine, source, idle: context.nodes };
}

it('rejects a foreign source and a closed context before connecting', () => {
  const { context, engine, source, idle } = setup();
  const other = createTestAudio().audio.createGain();
  expect(() => engine.connectEffect(other)).toThrow(expect.objectContaining({ name: 'InvalidAccessError' }));
  context.state = 'closed';
  expect(() => engine.connectEffect(source)).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));
  expect(context.nodes).toBe(idle);
});

it('shares a route, respects effects volume and leaves the other outputs and the source to the caller', () => {
  const { audio, context, engine, source, idle } = setup();
  const other = audio.createGain();
  source.connect(other);
  const connect = vi.spyOn(source, 'connect');
  const listen = vi.spyOn(source, 'addEventListener');
  const remove = vi.spyOn(source, 'removeEventListener');
  const detach = engine.connectEffect(source);
  expect(engine.connectEffect(source)).toBe(detach);
  expect(connect).toHaveBeenCalledOnce();
  expect(listen).toHaveBeenCalledExactlyOnceWith('ended', detach);
  expect(engine.voices).toBe(0);
  engine.setVolumes(0, 1);
  const peak = () => measure(context.run(0.05)[0]).peak;
  expect(peak()).toBeGreaterThan(0.01);
  engine.setVolumes(1, 0);
  context.run(0.4, true);
  expect(peak()).toBeLessThan(1e-6);
  engine.setVolumes(0, 1);
  expect(peak()).toBeGreaterThan(0.01);
  detach();
  detach();
  expect(remove).toHaveBeenCalledExactlyOnceWith('ended', detach);
  expect(context.nodes).toBe(idle);
  expect(peak()).toBe(0);
  other.connect(audio.destination);
  expect(peak()).toBeCloseTo(0.02);
});

it.each(['running', 'suspended', 'interrupted', 'closed'] as const)('hush releases all routes while %s, even if the caller disconnected first', (state) => {
  const { audio, context } = createTestAudio();
  const mixer = createMixer(audio);
  const idle = context.nodes;
  const dry = audio.createGain();
  const room = audio.createGain();
  const remove = vi.spyOn(room, 'removeEventListener');
  const detach = mixer.connectEffect(dry);
  const detachRoom = mixer.connectEffect(room);
  expect(context.nodes).toBe(idle + 2);
  dry.disconnect();
  context.state = state;
  mixer.hush(PAUSE);
  expect(context.nodes).toBe(idle);
  expect(remove).toHaveBeenCalledExactlyOnceWith('ended', detachRoom);
  expect(vi.getTimerCount()).toBe(0);
  if (state !== 'closed') {
    const fresh = mixer.connectEffect(dry);
    expect(fresh).not.toBe(detach);
    fresh();
    expect(context.nodes).toBe(idle);
  }
});

it.each(['pause', 'cut', 'open', 'end', 'close'] as const)('%s detaches immediately and an old cleanup cannot undo a new route', (action) => {
  const { context, engine, source, idle } = setup();
  const remove = vi.spyOn(source, 'removeEventListener');
  const old = engine.connectEffect(source);
  const stop = vi.spyOn(source, 'stop');
  if (action === 'open') engine.open('next');
  else if (action === 'end') engine.end('done');
  else if (action === 'cut') engine.pause(true);
  else engine[action]();
  expect(context.nodes).toBe(idle);
  expect(remove).toHaveBeenCalledExactlyOnceWith('ended', old);
  expect(stop).not.toHaveBeenCalled();
  expect(measure(context.run(0.05)[0]).peak).toBe(0);
  engine.connectEffect(source);
  old();
  expect(measure(context.run(0.05)[0]).peak).toBeGreaterThan(0.01);
  engine.close();
  expect(context.nodes).toBe(idle);
});

it('keeps the caller’s ended handler and releases a finished source without waiting for close', () => {
  const { context, engine, source, idle } = setup();
  const ended = vi.fn();
  source.onended = ended;
  engine.connectEffect(source);
  source.stop(0.05);
  context.run(0.1);
  expect(ended).toHaveBeenCalledOnce();
  expect(context.nodes).toBe(idle);
});

it('still counts and finishes a built-in one-shot when close removes a live external route', async () => {
  const { context, engine, source, idle } = setup();
  await vi.advanceTimersByTimeAsync(500);
  engine.connectEffect(source);
  engine.effect('win');
  expect(engine.voices).toBe(1);
  engine.close();
  expect(measure(context.run(0.1)[0]).peak).toBeGreaterThan(0.05);
  context.run(0.2);
  expect(engine.voices).toBe(0);
  expect(context.nodes).toBe(idle);
});
