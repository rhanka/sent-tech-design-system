import { afterEach, expect, it, vi } from 'vitest';
import { measureRenderedSceneFont as svelteMeasure } from '../../components-svelte/src/lib/diagramFontMeasure.js';
import { measureRenderedSceneFont as vueMeasure } from './diagramFontMeasure.js';
import { measureRenderedSceneFont as preactMeasure } from '../../components-preact/src/diagram/diagramFontMeasure.js';
import type { SceneModel, ScenePresentation } from '@sentropic/diagram-canvas/diagramSceneModel';
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from '@sentropic/diagram-canvas/diagramCardModel';
import { hCondInput } from '../../diagram-canvas/tests/layout/dc2a/h-cond.js';
import { layoutScene, resolveScene } from '@sentropic/diagram-canvas/diagramSceneModel';
afterEach(() => vi.restoreAllMocks());
for (const [host, measure] of [['Svelte', svelteMeasure], ['Vue', vueMeasure], ['Preact', preactMeasure]] as const) {
  it(`should size ${host} rel-arch-16 from the font line box, including the probe's 2px overshoot`, () => {
    const input = hCondInput('architecture', true), result = layoutScene(input);
    if (result.status !== 'laid-out') throw new Error('refused');
    const scene = resolveScene(result, input);
    const label = scene.labels.find(label => label.occurrence === 'occurrence:rel-arch-16')!;
    const frame = document.createElement('div');
    frame.innerHTML = '<div class="st-diagramCard" style="font:400 24px Noto Sans"></div>';
    // The recorded probe has a 24px text box inside a 22px chip: one
    // pixel overshoot on each side, i.e. 0.62px at the desktop zoom.
    const context = {
      font: '',
      measureText() {
        const connectorSize = this.font.includes('18px');
        return { width: connectorSize ? 450 : 600, fontBoundingBoxAscent: connectorSize ? 18 : 25, fontBoundingBoxDescent: connectorSize ? 6 : 7 };
      },
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    const measured = sceneCardMeasure(measure(frame, scene, sceneCardMeasure(defaultCardMeasure))!);
    const layout = cardLineMeasurer(measured)({ text: label.lines.join(' '), role: 'edge-label', availableWidth: 400, allocatedLines: 1 });
    expect(layout.height / layout.lines.length).toBe(24);
    const refit = layoutScene({ ...input, measureLines: cardLineMeasurer(measured) });
    if (refit.status !== 'laid-out') throw new Error('refused');
    const rendered = resolveScene(refit, { ...input, measureLines: cardLineMeasurer(measured) });
    expect(rendered.labels.find(l => l.occurrence === label.occurrence)?.box.height).toBeGreaterThanOrEqual(24);
  });
  it(`measures a ${host} theme override at the painted edge-label size`, () => {
    const frame = document.createElement('div');
    frame.innerHTML = '<div class="st-diagramCard"></div><span class="st-diagramSceneFigure-edgeLabel" style="font:600 20px Inter"></span>';
    const context = { font: '', measureText: vi.fn(() => ({ width: 100 })) };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    const scene = { nodes: [], labels: [], r7Connectors: true } as unknown as SceneModel;
    measure(frame, scene, sceneCardMeasure(defaultCardMeasure))?.edgeLabel?.('Link', 500, 1);
    expect(context.font).toContain('20px');
  });
  it(`refits a wrapped ${host} title only once and respects explicit clipping`, () => {
    const frame = document.createElement('div');
    frame.innerHTML = '<div class="st-diagramCard" data-scene-kind="card" data-scene-occurrence="task"><span class="st-diagramCard-title">Coordination interservices</span></div>';
    const title = frame.querySelector('span')!;
    const presentation = { form: 'card', completeTitle: true };
    const scene = { nodes: [{ occurrence: 'task', presentation }] } as unknown as SceneModel;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 100 }) } as never);
    Object.defineProperties(title, { clientWidth: { value: 120 }, clientHeight: { value: 20 } });
    const first = measure(frame, scene)!;
    expect(first.refitOverflowingTitle?.(frame, scene)).toBeUndefined();
    Object.defineProperty(title, 'scrollHeight', { value: 40 });
    const refitted = first.refitOverflowingTitle?.(frame, scene);
    expect(refitted).toBeTypeOf('function');
    expect(refitted?.refitOverflowingTitle).toBeUndefined();
    presentation.completeTitle = false;
    expect(first.refitOverflowingTitle?.(frame, scene)).toBeUndefined();
  });
  it(`prewarms ${host} leaf titles at the theme size when only a compact zone is visible`, () => {
    const frame = document.createElement('div');
    frame.innerHTML = `<div data-scene-kind="zone"><div class="st-diagramCard">
      <span class="st-diagramCard-title" style="font:700 24px Inter">Zone</span>
    </div></div>`;
    const context = { font: '', measureText: () => ({ width: 100 }) };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    const cards = (completeTitle: boolean) => ({
      entities: { leaf: { form: 'card', completeTitle, text: { title: 'Leaf' } } },
    } as unknown as ScenePresentation);
    const probe = (prewarm?: ScenePresentation, size?: string) => {
      const sample = frame.cloneNode(true) as HTMLElement;
      if (size) sample.querySelector('span')!.style.setProperty('--st-component-diagramCard-titleFontSize', size);
      measure(sample, {} as SceneModel, undefined, { prewarm })?.('Leaf', 'title', 1000, 1);
      return context.font;
    };
    expect(probe()).toContain('24px');
    expect(probe(cards(false))).toContain('24px');
    expect(probe(cards(true))).toContain('32px');
    expect(probe(cards(true), '30px')).toContain('30px');
  });
  it(`uses the ${host} leaf title font when explicitly requested`, () => {
    const frame = document.createElement('div');
    frame.innerHTML = `<div class="st-diagramCard"><span class="st-diagramCard-title" style="font:700 24px Inter">Zone</span></div>
      <div class="st-diagramCard" data-scene-kind="card"><span class="st-diagramCard-title" style="font:700 20px Inter">Leaf</span></div>`;
    const optedIn = frame.cloneNode(true) as HTMLElement;
    optedIn.querySelector<HTMLElement>('.st-diagramCard')!.style.setProperty('--st-diagramScene-measureLeafTitle', '1');
    const context = { font: '', measureText: () => ({ width: 100 }) };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    const scene = {} as SceneModel;
    measure(frame, scene, defaultCardMeasure)?.('Title', 'title', 1000, 1);
    expect(context.font).toContain('24px');
    measure(optedIn, scene, defaultCardMeasure)?.('Title', 'title', 1000, 1);
    expect(context.font).toContain('32px');
  });
  it(`should measure missing ${host} slots at their rendered role sizes rather than the inherited 16px font (Carbon B2)`, () => {
    const frame = document.createElement('div');
    frame.innerHTML = '<div class="st-diagramCard" style="font:400 16px Inter"><span class="st-diagramCard-title" style="font:700 32px Inter">Title</span></div>';
    const context = { font: '', measureText: () => ({ width: 200 }) };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    const scene = { nodes: [], labels: [{ lines: ['force remeasurement'], box: { width: 1, height: 1 } }] } as unknown as SceneModel;
    const measured = measure(frame, scene, sceneCardMeasure(defaultCardMeasure))!;
    for (const [role, size, weight] of [['kicker', 22, 400], ['title', 32, 700], ['body', 24, 400], ['footer', 24, 700]] as const) {
      measured('sample', role, 1000, 1);
      expect(context.font).toContain(`${size}px`);
      expect(context.font).toContain(String(weight));
    }
  });
}
