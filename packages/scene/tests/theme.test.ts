import { afterEach, expect, it, vi } from 'vitest';
import { createPerspectiveCamera } from '../src/camera.js';
import { fontOf } from '../src/atlas.js';
import { SceneRenderer } from '../src/renderer.js';
import { createRecordingRenderer3D, testTheme as plain } from '../src/testing.js';
import type { Color, Renderer3D, SceneTheme } from '../src/types.js';
import { setup, VIEW } from './context.js';
import { testTheme } from './theme.js';

afterEach(() => vi.unstubAllGlobals());

const camera = createPerspectiveCamera(VIEW, { target: [0, 0, 0], distance: 10 });
const RED: Color = [0.8, 0.1, 0.1, 1];
const draw = (r3: Renderer3D) => {
  r3.begin(camera);
  r3.box(0, 0, 0, 1, 1, 1, RED);
  r3.shadow(0, -0.5, 0, 2, 2);
};

it('takes a key that it does not know, leaves it where it is, and draws the same', () => {
  const more = { ...plain, felt: RED, 'matter.of.a.game': { gloss: 1 } };
  const theme: SceneTheme = more;
  const recorder = createRecordingRenderer3D({ theme });
  expect(recorder.theme).toBe(more);
  expect(recorder.record({ render3d: draw }).shapes()).toEqual(createRecordingRenderer3D({ theme: plain }).record({ render3d: draw }).shapes());
});

it('reads by their names the colours and the fonts that it says, and nothing else', () => {
  const read = new Set<string>();
  const theme = new Proxy({ ...testTheme, dark: true }, { get: (all, key) => { read.add(String(key)); return Reflect.get(all, key); } });
  for (const broken of [undefined, 'keyColor']) { // with the lights, then on a device without them
    const { renderer } = setup(true, broken, undefined, VIEW, SceneRenderer);
    renderer.theme = theme;
    renderer.frame((r) => r.text('a', 10, 10, 8, RED, { weight: 'title' }), draw);
    renderer.theme = new Proxy({ ...testTheme, dark: false }, { get: (all, key) => { read.add(String(key)); return Reflect.get(all, key); } });
    renderer.frame(() => {}, draw);
  }
  expect([...read].sort()).toEqual(['background', 'dark', 'fontFamily', 'inverse', 'labelFamily', 'titleFamily']);
});

it('chooses the colour of the soft discs, and nothing else, by `dark`', () => {
  const discs = (dark: boolean) => createRecordingRenderer3D({ theme: { ...testTheme, dark } }).record({ render3d: draw }).shapes();
  const [day, evening] = [discs(false), discs(true)];
  const is = (color: Color) => color.slice(0, 3).map((value) => Math.fround(value));
  expect(day.find(({ shape }) => shape === 'shadow')!.color.slice(0, 3)).toEqual(is(testTheme.inverse));
  expect(evening.find(({ shape }) => shape === 'shadow')!.color.slice(0, 3)).toEqual(is(testTheme.background));
  expect(day.filter(({ shape }) => shape !== 'shadow')).toEqual(evening.filter(({ shape }) => shape !== 'shadow'));
});

it('writes with a plain font when the caller names none', () => {
  expect(fontOf({}, 'normal', 10)).toBe('400 10px sans-serif');
  expect(fontOf({ fontFamily: 'A' }, 'title', 10)).toBe('400 10px A');
  expect(fontOf({ fontFamily: 'A', labelFamily: 'B' }, 'label', 10)).toBe('700 10px B');
});
