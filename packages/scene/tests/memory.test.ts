import { afterEach, expect, it, vi } from 'vitest';
import { FluidMeter, keyOf } from '../src/fluidMeter.js';
import { QualityMeter } from '../src/quality.js';

afterEach(() => vi.unstubAllGlobals());

const keeper = () => {
  const kept = new Map<string, string>();
  return { kept, store: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) } };
};
const slow = (meter: { begin(): boolean; add(interval: number, work?: number): boolean; end(): void }) => {
  meter.begin();
  for (let i = 0; i < 600; i++) meter.add(60);
  meter.end();
};

it('writes only at the key of the caller, and at this key and the name of a game', () => {
  const { kept, store } = keeper(), memory = { key: 'any.key', store };
  slow(new QualityMeter(memory));
  slow(new FluidMeter('kites', undefined, memory));
  expect([...kept.keys()].sort()).toEqual(['any.key', 'any.key.kites']);
  expect(keyOf(memory, 'kites')).toBe('any.key.kites');
});

it('finds again under the same key what an earlier page wrote there', () => {
  const { store } = keeper(), memory = { key: 'any.key', store };
  slow(new QualityMeter(memory));
  expect(new QualityMeter(memory).level).not.toBe('high');
  expect(new QualityMeter({ key: 'another', store }).level).toBe('high');
});

it('never looks for a storage by itself', () => {
  const touched = vi.fn();
  vi.stubGlobal('localStorage', new Proxy({}, { get: touched, set: () => { touched(); return true; } }));
  slow(new QualityMeter());
  slow(new FluidMeter('kites'));
  expect(touched).not.toHaveBeenCalled();
});
