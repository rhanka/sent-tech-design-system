import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createEngine, type Effect } from '../src/engine.js';
import { CEILING, createMixer, PAUSE } from '../src/mixer.js';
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
  const peak = (seconds = 0.05) => measure(context.run(seconds)[0]).peak;
  return { audio, context, engine, source, peak, idle: context.nodes };
}

/** What the sampled piano of the games does: its output is made and connected at the first note, then kept for all the rounds. */
function piano({ audio, engine }: ReturnType<typeof setup>) {
  let output: GainNode | undefined;
  return (level = 0.02) => {
    if (!output) {
      output = audio.createGain();
      engine.connectEffect(output);
    }
    const note = audio.createBufferSource();
    note.buffer = audio.createBuffer(1, 1200, audio.sampleRate);
    note.buffer.getChannelData(0).fill(level);
    note.connect(output);
    note.onended = () => note.disconnect();
    note.start(audio.currentTime);
  };
}

it('rejects a foreign source and a closed context before connecting', () => {
  const { audio, context, engine, source, idle } = setup();
  const other = createTestAudio().audio.createGain();
  expect(() => engine.connectEffect(other)).toThrow(expect.objectContaining({ name: 'InvalidAccessError' }));
  const known = audio.createGain();
  const detach = engine.connectEffect(known);
  known.disconnect();
  context.state = 'closed';
  for (const node of [source, known]) expect(() => engine.connectEffect(node)).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));
  expect(detach).not.toThrow();
  expect(context.nodes).toBe(idle);
});

it('shares a route, respects effects volume and leaves the other outputs and the source to the caller', () => {
  const { audio, context, engine, source, peak, idle } = setup();
  const other = audio.createGain();
  source.connect(other);
  const listen = vi.spyOn(source, 'addEventListener');
  const remove = vi.spyOn(source, 'removeEventListener');
  const detach = engine.connectEffect(source);
  const once = peak();
  expect(engine.connectEffect(source)).toBe(detach);
  expect(peak()).toBe(once); // not twice as loud
  expect(listen).toHaveBeenCalledExactlyOnceWith('ended', detach);
  expect(engine.voices).toBe(0);
  engine.setVolumes(0, 1);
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

it.each([
  ['pause, then play', ({ engine }) => { engine.pause(); engine.play(); }],
  ['a cut, then play', ({ engine }) => { engine.pause(true); engine.play(); }],
  ['end, then open', ({ engine }) => { engine.end('done'); engine.open('next'); engine.play(); }],
  ['close, then open', ({ engine }) => { engine.close(); engine.open('next'); engine.play(); }],
] satisfies [string, (made: ReturnType<typeof setup>) => void][])('still plays through an output that the caller cached, after %s', (_, change) => {
  const made = setup();
  const { context, engine, peak } = made;
  const strike = piano(made);
  strike();
  expect(peak()).toBeGreaterThan(0.01);
  context.run(0.5, true);
  change(made);
  context.run(0.5, true);
  expect(peak()).toBe(0);
  strike();
  expect(peak()).toBeGreaterThan(0.01);
  // It is still the way through the effects volume and the ceiling.
  engine.setVolumes(1, 0);
  context.run(0.4, true);
  strike();
  expect(peak()).toBeLessThan(1e-6);
  engine.setVolumes(0, 1);
  context.run(0.4, true);
  strike(20);
  expect(peak()).toBeCloseTo(CEILING);
});

it.each(['pause', 'cut', 'open', 'end', 'close'] as const)('%s leaves a sounding source and its route to the caller', (action) => {
  const { context, engine, source, peak, idle } = setup();
  const detach = engine.connectEffect(source);
  const stop = vi.spyOn(source, 'stop');
  if (action === 'open') engine.open('next');
  else if (action === 'end') engine.end('done');
  else if (action === 'cut') engine.pause(true);
  else engine[action]();
  context.run(0.5, true); // longer than all the fades of the engine
  expect(peak()).toBeGreaterThan(0.01);
  expect(stop).not.toHaveBeenCalled();
  detach();
  expect(peak()).toBe(0);
  expect(context.nodes).toBe(idle);
});

it.each(['running', 'suspended', 'interrupted', 'closed'] as const)('hush keeps the routes while %s, and a cleanup accepts that the caller disconnected first', (state) => {
  const { audio, context } = createTestAudio();
  const mixer = createMixer(audio);
  const idle = context.nodes;
  const dry = audio.createGain();
  const room = audio.createGain();
  const detach = mixer.connectEffect(dry);
  const detachRoom = mixer.connectEffect(room);
  context.state = state;
  mixer.hush(PAUSE);
  expect(context.nodes).toBe(idle + 2);
  expect(vi.getTimerCount()).toBe(0);
  dry.disconnect();
  expect(detach).not.toThrow();
  detachRoom();
  expect(context.nodes).toBe(idle);
});

it('accepts a missing connection in a context of another window too, whose errors are of another class', () => {
  const { audio, engine } = setup();
  const output = audio.createGain();
  const detach = engine.connectEffect(output);
  output.disconnect = () => { throw Object.assign(new Error('Not connected'), { name: 'InvalidAccessError' }); };
  expect(detach).not.toThrow();
});

it('connects an output again after the caller disconnected it, with the same cleanup', () => {
  const { audio, context, engine, source, peak, idle } = setup();
  const output = audio.createGain();
  source.connect(output);
  const listen = vi.spyOn(output, 'addEventListener');
  const detach = engine.connectEffect(output);
  output.disconnect();
  expect(peak()).toBe(0);
  expect(engine.connectEffect(output)).toBe(detach);
  expect(peak()).toBeGreaterThan(0.01);
  expect(listen).toHaveBeenCalledOnce();
  detach();
  expect(peak()).toBe(0);
  expect(context.nodes).toBe(idle);
});

it('makes a new route after a cleanup, and the old cleanup cannot undo it', () => {
  const { audio, context, engine, source, peak, idle } = setup();
  const output = audio.createGain();
  source.connect(output);
  const old = engine.connectEffect(output);
  old();
  expect(peak()).toBe(0);
  const detach = engine.connectEffect(output);
  expect(detach).not.toBe(old);
  old();
  expect(peak()).toBeGreaterThan(0.01);
  detach();
  expect(peak()).toBe(0);
  expect(context.nodes).toBe(idle);
});

it('keeps the caller’s ended handler, which may disconnect the source, and removes the route of a finished source', () => {
  const { context, engine, source, idle } = setup();
  const remove = vi.spyOn(source, 'removeEventListener');
  const ended = vi.fn(() => source.disconnect());
  source.onended = ended;
  const detach = engine.connectEffect(source);
  source.stop(0.05);
  context.run(0.1);
  expect(ended).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledExactlyOnceWith('ended', detach);
  expect(context.nodes).toBe(idle);
});

it('still counts and finishes a built-in one-shot after close, next to an external source', async () => {
  const { context, engine, source, peak, idle } = setup();
  await vi.advanceTimersByTimeAsync(500);
  const detach = engine.connectEffect(source);
  engine.effect('win');
  expect(engine.voices).toBe(1);
  engine.close();
  expect(peak(0.1)).toBeGreaterThan(0.05);
  context.run(0.2);
  expect(engine.voices).toBe(0);
  expect(context.nodes).toBe(idle + 1);
  detach();
  expect(context.nodes).toBe(idle);
});
