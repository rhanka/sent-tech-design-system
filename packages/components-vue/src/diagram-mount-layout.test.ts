import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import VueScene from './DiagramSceneFigure.vue';
import { hCondInput } from '../../diagram-canvas/tests/layout/dc2a/h-cond.js';

const count = vi.hoisted(() => ({ layouts: 0 }));
vi.mock('./diagramSceneModel.js', async original => {
  const model = await original<typeof import('./diagramSceneModel.js')>();
  return { ...model, layoutScene: (input: Parameters<typeof model.layoutScene>[0]) => {
    count.layouts += 1;
    return model.layoutScene(input);
  } };
});

let style: HTMLStyleElement;
beforeEach(() => {
  count.layouts = 0;
  document.documentElement.lang = 'fr';
  style = document.createElement('style');
  style.textContent = '.st-diagramSceneFigure-frame { --st-component-diagramScene-gapBase: 97px }';
  document.head.append(style);
});
afterEach(() => { style.remove(); document.documentElement.removeAttribute('lang'); });

// A layout blocks the page. The theme and the page language are both unknown
// until the figure mounts, and must reach the drawing in one pass, not two.
it.each([['plain host', {}], ['flow host', { flows: {} }]])('lays out once more after mounting (%s)', async (_name, extra) => {
  const view = mount(VueScene, { attachTo: document.body,
    props: { ...hCondInput('architecture', true), measureLines: undefined, ...extra } as never });
  for (let i = 0; i < 4; i += 1) await nextTick();
  expect(view.element.getAttribute('lang') ?? view.element.querySelector('figure')?.getAttribute('lang')).toBe('fr');
  expect(count.layouts).toBe(2);
  view.unmount();
});
