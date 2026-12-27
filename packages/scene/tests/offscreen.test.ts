import { expect, it, vi } from 'vitest';
import { createStore } from '../src/offscreen.js';

/** A context that is lost during the call named `at`: from there on it gives nothing, and says so. */
function losing(at: string, answer = 'COMPLETE') {
  const calls: string[] = [];
  let lost = false;
  const gl = new Proxy({}, {
    get: (_, key) => {
      const name = String(key);
      if (/^[A-Z0-9_]+$/.test(name)) return name === 'FRAMEBUFFER_COMPLETE' ? 'COMPLETE' : name;
      return () => {
        calls.push(name);
        if (name === at) lost = true;
        if (name === 'isContextLost') return lost;
        if (name === 'checkFramebufferStatus') return lost ? 0 : answer;
        return name.startsWith('create') ? (lost ? null : {}) : undefined;
      };
    },
  });
  return { calls, gl: gl as WebGL2RenderingContext };
}

it.each(['createRenderbuffer', 'renderbufferStorageMultisample', 'framebufferRenderbuffer', 'checkFramebufferStatus'])('goes through a context that is lost during %s, without a word: it comes back by itself', (at) => {
  const { calls, gl } = losing(at);
  expect(() => createStore(gl, 64, 64)).not.toThrow();
  expect(calls.at(-1)).toBe('isContextLost');
});

it('gives back what it took, then says why, when the device refuses the picture', () => {
  const { calls, gl } = losing('never', 'UNSUPPORTED');
  expect(() => createStore(gl, 64, 64)).toThrow('WebGL framebuffer: UNSUPPORTED');
  expect(calls.filter((name) => name.startsWith('delete'))).toEqual(['deleteRenderbuffer', 'deleteRenderbuffer', 'deleteFramebuffer']);
});

it('leaves no frame bound', () => {
  const bound = vi.fn();
  const { gl } = losing('never');
  createStore(new Proxy(gl, { get: (all, key) => (key === 'bindFramebuffer' ? bound : Reflect.get(all, key)) }), 8, 8);
  expect(bound.mock.lastCall![1]).toBeNull();
});
