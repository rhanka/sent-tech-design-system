import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { connectorPoints } from './test-support/connector-points.js';
import { createLayoutCache, isNarrowLayoutWidth } from '@sentropic/diagram-canvas';
import { cardLineMeasurer, defaultCardMeasure, lineBoxHeight, CARD_GEOMETRY } from '@sentropic/diagram-canvas/diagramCardModel';
import { ZOOM_STEP_RATIO } from '@sentropic/diagram-canvas/diagramSceneModel';
import SvelteScene from '../../components-svelte/src/lib/DiagramSceneFigure.svelte';
import VueScene from './DiagramSceneFigure.vue';
import { erdFixture } from '../../diagram-canvas/tests/host-support/erdFixture.js';
import { hCondInput } from '../../diagram-canvas/tests/layout/dc2a/h-cond.js';
import { flowFixture } from '../../diagram-canvas/test-support/flowFixture.js';

const hosts = [
  { name: 'Svelte', async mount(props: Record<string, unknown>) {
    const view = render(SvelteScene, props as never); await tick();
    return { element: view.container, flush: tick, update: (props: Record<string, unknown>) => view.rerender(props), dispose: () => view.unmount() };
  } },
  { name: 'Vue', async mount(props: Record<string, unknown>) {
    const view = mount(VueScene, { props: props as never }); await nextTick();
    return { element: view.element, flush: nextTick, update: (props: Record<string, unknown>) => view.setProps(props), dispose: () => view.unmount() };
  } },
];
function smallInput() {
  const source = hCondInput('architecture', false);
  const ids = ['control', 'server', 'agent'];
  return { registry: source.registry, bindings: source.bindings,
    document: { ...source.document, documentId: 'document:initial-fit', profileRefs: ['generic@2'],
      typeDefinitions: {}, ports: {}, resources: {}, extensions: [],
      entities: Object.fromEntries(ids.map(id => [`entity:${id}`, { id: `entity:${id}`, profile: 'generic@2', type: 'node', attributes: { name: { kind: 'text', value: id } } }])),
      relations: Object.fromEntries(ids.slice(1).map((id, i) => [`relation:${id}`, { id: `relation:${id}`, profile: 'generic@2', type: 'link',
        endpoints: [{ role: 'source', target: `entity:${ids[i]}` }, { role: 'target', target: `entity:${id}` }],
        attributes: { label: { kind: 'text', value: i === 0 ? 'API control' : 'k3s agent' } } }])),
    },
    presentation: { ...source.presentation, entities: Object.fromEntries(ids.map(id => [`occurrence:e.${id}`, { form: 'card', text: { title: id, body: 'k3s component' } }])) },
  };
}
const cases = [
  { name: 'three cards', input: smallInput },
  { name: 'numbered flows', input: () => {
    const fixture = flowFixture(3, { labels: true });
    return { document: fixture.document, registry: fixture.options.registry, bindings: fixture.options.bindings, presentation: fixture.presentation };
  } },
  ...[3, 6].map(count => ({ name: `numbered flows/${count === 6 ? 'bundled' : 'container'}`, input: () => {
    const fixture = flowFixture(count, { labels: true, folded: true, reverse: true });
    return { document: fixture.document, registry: fixture.options.registry, bindings: fixture.options.bindings,
      presentation: fixture.presentation, flows: { fanOutMax: 4 } };
  } })),
  ...(['architecture', 'ontology'] as const).flatMap(name => [false, true].map(folded => ({
    name: `${name}/${folded ? 'folded' : 'unfolded'}`, input: () => ({ ...hCondInput(name, folded), measureLines: undefined }),
  }))),
  { name: 'ontology through the flow host', input: () => ({ ...hCondInput('ontology', false), measureLines: undefined, flows: {} }) },
];
const cardlessCases = [
  { name: 'ERD', input: erdFixture, selector: '[data-scene-kind="erd"]', zoomIn: false },
  { name: 'ERD with explicit flows', input: () => ({ ...erdFixture(), flows: {} }), selector: '[data-scene-kind="erd"]', zoomIn: false },
  { name: 'label-only numbered flow', input: () => {
    const input = cases.find(scene => scene.name === 'numbered flows')!.input();
    const entities = Object.fromEntries(Object.entries(input.presentation.entities).map(([id, entry]) =>
      [id, { ...entry, text: { body: entry.text.title } }]));
    return { ...input, presentation: { ...input.presentation, entities } };
  }, selector: '[data-scene-kind="label"]' },
];
const rect = (el: HTMLElement) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top), width: parseFloat(el.style.width), height: parseFloat(el.style.height) });
function geometry(element: Element) {
  const figure = element.matches('figure') ? element as HTMLElement : element.querySelector<HTMLElement>('figure')!;
  const viewport = element.querySelector<HTMLElement>('.st-diagramSceneFigure-viewport')!;
  const extent = element.querySelector<HTMLElement>('.st-diagramSceneFigure-extent')!;
  const world = element.querySelector<HTMLElement>('.st-diagramSceneFigure-world')!;
  const zoom = Number(figure.dataset.zoom);
  const [tx, ty] = /translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)/.exec(world.style.transform)!.slice(1).map(Number);
  const boxes = [...element.querySelectorAll<HTMLElement>('[data-scene-occurrence],[data-scene-label]')].map(rect);
  const paths = [...element.querySelectorAll('[data-scene-edge]')].map(connectorPoints);
  const all = [...boxes, ...paths.flat().map(point => ({ ...point, width: 0, height: 0 }))];
  const left = Math.min(...all.map(box => box.x)), top = Math.min(...all.map(box => box.y));
  const right = Math.max(...all.map(box => box.x + box.width)), bottom = Math.max(...all.map(box => box.y + box.height));
  return { viewport, extent, world, zoom, tx, ty, boxes, paths, left, top, right, bottom, height: parseFloat(viewport.style.height) };
}
const undo: (() => void)[] = [];
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (document as Partial<Document>).fonts; for (const step of undo.splice(0)) step(); });

it.each(hosts)('should paint the same two footer lines and height as the layout in $name', async host => {
  const input = smallInput();
  const occurrence = 'occurrence:e.control';
  const entry = input.presentation.entities[occurrence]!;
  const footer = '@sentropic/engram · src/scrap/import.ts';
  const defaultLines = cardLineMeasurer(defaultCardMeasure);
  const view = await host.mount({ ...input, presentation: { ...input.presentation, entities: {
    ...input.presentation.entities, [occurrence]: { ...entry, text: { ...entry.text, footer } },
  } }, measureLines: (request: Parameters<typeof defaultLines>[0]) => request.role === 'footer'
    ? { lines: [request.text], width: request.text.length * 19, height: 31.1875, overflow: false }
    : defaultLines(request) });
  try {
    const node = view.element.querySelector<HTMLElement>(`[data-scene-occurrence="${occurrence}"]`)!;
    const card = node.querySelector<HTMLElement>('.st-diagramCard')!;
    const lines = [...card.querySelectorAll('.st-diagramCard-footerLine')].map(line => line.textContent);
    expect(lines).toEqual(['@sentropic/engram ·', 'src/scrap/import.ts']);
    expect(rect(node).height).toBe(CARD_GEOMETRY.height + lineBoxHeight(CARD_GEOMETRY.footer.size));
    expect(card.style.height).toBe(node.style.height);
    expect(card.title).toContain(footer);
    expect(card.getAttribute('aria-label')).toContain(footer);
  } finally {
    view.dispose();
  }
});

it('should publish numbered-flow content size once per change in world dimensions', async () => {
  const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
  vi.stubGlobal('innerHeight', 900);
  const input = cases.find(scene => scene.name === 'numbered flows/container')!.input();
  const notifications: string[] = [];
  const view = mount(VueScene, { props: { ...input,
    onLayout: () => notifications.push('layout'),
    onSizeChange: () => notifications.push('sizeChange'),
  } });
  try {
    await nextTick();
    expect(notifications).toEqual(['layout', 'sizeChange']);
    const emitted = () => view.emitted('sizeChange');
    const initial = emitted()?.[0];
    expect(initial?.[0]).toMatchObject({ width: expect.any(Number), height: expect.any(Number) });
    expect.soft(emitted()).toEqual([initial]);
    expect.soft(view.emitted('update:contentSize')).toEqual([initial]);

    width.mockReturnValue(500);
    window.dispatchEvent(new Event('resize'));
    await nextTick();
    expect.soft(emitted()).toEqual([initial]);
    expect.soft(view.emitted('update:contentSize')).toEqual([initial]);

    await view.setProps({ collapsed: ['occurrence:e.zone'] });
    const folded = emitted()?.at(-1);
    expect(folded).not.toEqual(initial);
    expect(emitted()).toEqual([initial, folded]);
    expect(view.emitted('update:contentSize')).toEqual([initial, folded]);
    expect(notifications).toEqual(['layout', 'sizeChange', 'layout', 'sizeChange']);
  } finally {
    view.unmount();
  }
});

/**
 * Painted rects for the jsdom hosts, derived from the rendered world
 * transform and never from camera state: a host that paints one scale and
 * measures with another reads wrong bounds here, as it does in a browser.
 * Edges land on the 1/64 CSS px layout grid, labels carry ink the model
 * geometry lacks, and the world origin moves by one LayoutUnit on every
 * other read: two consecutive reads of the same paint never agree.
 *
 * Connectors run on the outer perimeter of the boxes, as orthogonal routes
 * and self-relations do, with the stroke the scene stylesheet gives them
 * (jsdom resolves no custom property: the token values are inlined). Once
 * `ghosts` is on, the geometry that paints nothing (flow hit targets,
 * hidden focus targets, clipped descriptions) reports rects far outside.
 */
function paintOnLayoutGrid() {
  const original = Element.prototype.getBoundingClientRect;
  const snap = (px: number) => Math.round(px * 64) / 64;
  let reads = 0;
  let ghosts = false;
  const sheet = document.createElement('style');
  sheet.textContent = `
    .st-diagramSceneFigure-edge { fill: none; stroke: rgb(100, 116, 139); stroke-width: 1.5px; vector-effect: non-scaling-stroke; }
    .st-diagramSceneFigure-edge[data-flow-state="primary"] { stroke-width: 2.5px !important; }
    .st-diagramSceneFigure-edge[data-flow-state="related"] { stroke-width: 2px !important; }
    .st-diagramSceneFigure-flowHit { fill: none; stroke: rgba(0, 0, 0, 0); stroke-width: 16px; }
    .st-diagramSceneFigure-flowNode { opacity: 0; }
    .st-diagramSceneFigure-flowDescription { position: absolute; clip-path: inset(50%); width: 0; height: 0; overflow: hidden; }`;
  document.head.append(sheet);
  undo.push(() => sheet.remove());
  const perimeter = (world: HTMLElement, margin: number) => {
    const boxes = [...world.querySelectorAll<HTMLElement>('[data-scene-occurrence],[data-scene-label]')].map(rect);
    const x = Math.min(...boxes.map(box => box.x)) - margin, y = Math.min(...boxes.map(box => box.y)) - margin;
    return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) + margin - x, height: Math.max(...boxes.map(box => box.y + box.height)) + margin - y };
  };
  const GHOST = '[data-flow-hit],.st-diagramSceneFigure-flowNode,.st-diagramSceneFigure-flowDescription';
  const transformOf = (world: HTMLElement) => /translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)\s*scale\(([-\d.e+]+)\)/.exec(world.style.transform)!.slice(1).map(Number);
  const screen = (world: HTMLElement, box: { x: number; y: number; width: number; height: number }) => {
    const [tx, ty, scale] = transformOf(world);
    const left = snap(tx + box.x * scale), top = snap(ty + box.y * scale);
    return new DOMRect(left, top, snap(tx + (box.x + box.width) * scale) - left, snap(ty + (box.y + box.height) * scale) - top);
  };
  // jsdom has no Range#getClientRects: text ink is the ghosts' only.
  const range = Range.prototype as unknown as { getClientRects?: () => DOMRect[] };
  const hadClientRects = Object.getOwnPropertyDescriptor(range, 'getClientRects');
  range.getClientRects = function(this: Range) {
    const parent = this.startContainer instanceof Element ? this.startContainer : this.startContainer.parentElement;
    const world = parent?.closest<HTMLElement>('.st-diagramSceneFigure-world');
    return ghosts && world && parent?.closest(GHOST) ? [screen(world, perimeter(world, 200))] : [];
  };
  undo.push(() => { if (hadClientRects) Object.defineProperty(range, 'getClientRects', hadClientRects); else delete range.getClientRects; });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function(this: Element) {
    const world = this.closest<HTMLElement>('.st-diagramSceneFigure-world');
    if (!world) return original.call(this);
    const [tx, ty, scale] = /translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)\s*scale\(([-\d.e+]+)\)/.exec(world.style.transform)!.slice(1).map(Number);
    if (this === world) { reads++; return new DOMRect(snap(tx) - (reads % 2) / 64, snap(ty) - (reads % 2) / 64, 0, 0); }
    if (this.matches('[data-scene-edge]')) return screen(world, perimeter(world, 0));
    if (this.matches(GHOST)) return ghosts ? screen(world, perimeter(world, 200)) : new DOMRect();
    if (!(this instanceof HTMLElement) || !this.matches('[data-scene-occurrence],[data-scene-label]')) return new DOMRect();
    const box = rect(this);
    // Independently supplied painted overshoot, absent from model geometry.
    const top = this.hasAttribute('data-scene-label') ? box.y - 300 : box.y;
    const left = snap(tx + box.x * scale), topPx = snap(ty + top * scale);
    return new DOMRect(left, topPx, snap(tx + (box.x + box.width) * scale) - left, snap(ty + (box.y + box.height) * scale) - topPx);
  });
  return { reads: () => reads, ghosts(on: boolean) { ghosts = on; },
    // jsdom caches computed styles per document and drops them on a change
    // of the document only; the Vue host renders detached from it.
    restyle() { document.head.append(sheet); } };
}
/** A frame width whose painted fit is neither capped at 0.62 nor floored at 0.30, for both scenes below. */
const UNCAPPED_WIDTH = 550;

function snapshot(element: Element) {
  const { zoom, tx, ty, boxes, paths, viewport, extent } = geometry(element);
  return { zoom, tx, ty, boxes, paths, viewport: viewport.style.cssText, extent: extent.style.cssText,
    bundles: [...element.querySelectorAll('.st-diagramSceneFigure-bundleHeader,.st-diagramSceneFigure-bundleRelation')].map(el => el.textContent),
    zoneContent: [...element.querySelectorAll<HTMLElement>('.st-diagramZone-content')].map(el => el.style.cssText) };
}

for (const scene of cases) for (const width of [1440, 340]) it(`should give Svelte and Vue equal ${scene.name} cameras and geometry at ${width}, before and after fonts.ready`, async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  vi.stubGlobal('innerHeight', 900);
  let ready!: () => void;
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: new Promise<void>(resolve => { ready = resolve; }) } });
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', measureText: (text: string) => ({ width: text.length * 30, fontBoundingBoxAscent: 100, fontBoundingBoxDescent: 20 }) } as never);
  const cameras: unknown[][] = [[], []];
  const views = [];
  for (const [i, host] of hosts.entries()) views.push(await host.mount({ ...scene.input(), onCameraChange: (camera: unknown) => cameras[i].push(camera) }));
  const compare = () => {
    const labelTexts = (element: Element) => [...element.querySelectorAll('[data-scene-label]')].map(node => node.textContent);
    expect(labelTexts(views[1].element)).toEqual(labelTexts(views[0].element));
    const rows = (element: Element) => [...element.querySelectorAll('.st-diagramSceneFigure-fallback p')].map(row => row.textContent);
    expect(rows(views[0].element).length).toBeGreaterThan(0);
    expect(rows(views[1].element)).toEqual(rows(views[0].element));
    expect(cameras[1].at(-1)).toEqual(cameras[0].at(-1));
    expect(snapshot(views[1].element)).toEqual(snapshot(views[0].element));
  };
  compare();
  ready(); await Promise.resolve();
  for (const view of views) { await view.flush(); await view.flush(); }
  expect(canvas).toHaveBeenCalledTimes(2);
  compare();
  for (const view of views) view.dispose();
});

it('should apply all scene spacing tokens, metric overrides and bundle markup equally in numbered flows', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1440);
  vi.stubGlobal('innerHeight', 900);
  const tokens = { gapMin: 70, gapMinBlock: 75, gapBase: 80, gapBaseBlock: 85,
    trackSpacing: 36, trackSpacingBlock: 40, labelBand: 45, gapMax: 500,
    bundleLabelMaxWidth: 220, containerPadding: 63, labelPadding: 7 };
  const computedStyle = getComputedStyle;
  vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(element => {
    const style = computedStyle(element);
    if (element.matches('.st-diagramSceneFigure-frame')) for (const [key, value] of Object.entries(tokens))
      style.setProperty(`--st-component-diagramScene-${key}`, `${value}px`);
    return style;
  });
  for (const bundled of [true, false]) {
    const input = bundled ? { ...hCondInput('architecture', true), measureLines: undefined, flows: {} }
      : cases.find(scene => scene.name === 'numbered flows/container')!.input();
    const views = [];
    for (const host of hosts) views.push(await host.mount({ ...input, metrics: { containerPadding: 71 } }));
    expect(snapshot(views[1].element)).toEqual(snapshot(views[0].element));
    for (const view of views) {
      if (bundled) expect(view.element.querySelectorAll('.st-diagramSceneFigure-bundleHeader').length).toBeGreaterThan(0);
      else {
        const content = view.element.querySelector<HTMLElement>('.st-diagramZone-content')!;
        expect(content.style.left).toBe('calc(71px - var(--st-component-diagramZone-borderWidth, 1.5px))');
      }
      view.dispose();
    }
  }
});

for (const host of hosts) describe(`${host.name} load without interaction`, () => {
  for (const name of ['three cards', 'numbered flows']) {
    it(`should layout ${name} once and fit on resize without touching the layout cache`, async () => {
      const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
      vi.stubGlobal('innerHeight', 900);
      const layoutCache = createLayoutCache();
      const onLayout = vi.fn();
      const input = cases.find(scene => scene.name === name)!.input();
      const view = await host.mount({ ...input, targetWidth: 1440, layoutCache, onLayout });
      try {
        await view.flush();
        expect.soft(onLayout).toHaveBeenCalledTimes(1);
        expect.soft(layoutCache.stats()).toMatchObject({ entries: 1, misses: 1 });
        const initial = geometry(view.element).zoom;
        const stats = layoutCache.stats();

        width.mockReturnValue(340);
        window.dispatchEvent(new Event('resize'));
        await view.flush();
        expect(geometry(view.element).zoom).toBeLessThan(initial);
        expect.soft(onLayout).toHaveBeenCalledTimes(1);
        expect.soft(layoutCache.stats()).toEqual(stats);

        await view.update({ targetWidth: 1024 });
        await view.flush();
        expect(onLayout).toHaveBeenCalledTimes(2);
      } finally {
        view.dispose();
      }
    });
  }
  it.each([[390, 844], [414, 736], [432, 768]])('should pair siblings, keep full descriptions accessible and preserve card proportions on a %i × %i phone', async (phoneWidth, phoneHeight) => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
    vi.stubGlobal('innerHeight', phoneHeight);
    const input = smallInput();
    const body = 'The control plane reconciles deployment state across all registered clusters and reports the result to the operations team.';
    input.presentation.entities['occurrence:e.control']!.text.body = body;
    const view = await host.mount(input);
    try {
      width.mockReturnValue(phoneWidth);
      window.dispatchEvent(new Event('resize'));
      await view.flush();

      const rows = new Map<number, number>();
      for (const box of view.element.querySelectorAll<HTMLElement>('[data-scene-occurrence]')) {
        const { y } = rect(box);
        rows.set(y, (rows.get(y) ?? 0) + 1);
      }
      expect([...rows.values()].sort()).toEqual([1, 2]);
      const lines = [...view.element.querySelectorAll('[data-scene-occurrence="occurrence:e.control"] .st-diagramCard-line')];
      expect(lines.length).toBeGreaterThan(1);
      const card = view.element.querySelector<HTMLElement>('[data-scene-occurrence="occurrence:e.control"]')!;
      expect([rect(card).width, rect(card).height]).toEqual([460, 200]);
      expect(card.querySelector('[role="group"]')?.getAttribute('aria-label')).toContain(body);
      expect(body.startsWith(lines.map(line => line.textContent).join(' ').replace(/…$/, ''))).toBe(true);
      const fitted = geometry(view.element);
      expect(fitted.zoom).toBe(.45);
      expect(fitted.viewport.style.overflowX).toBe('auto');
    } finally {
      view.dispose();
    }
  });
  it('should use numbered-flow icon bindings and the supplied glyph resolver', async () => {
    const glyph = { face: 'M1 1H63V63H1Z' };
    const resolveGlyph = vi.fn(() => glyph);
    const view = await host.mount({ ...cases.find(scene => scene.name === 'numbered flows')!.input(),
      iconBindings: { node: { icon: 'pr291-custom' } }, resolveGlyph });
    expect(resolveGlyph).toHaveBeenCalledWith('pr291-custom');
    expect(view.element.querySelectorAll('[data-diagram-icon="pr291-custom"]')).toHaveLength(2);
    expect([...view.element.querySelectorAll('[data-diagram-icon="pr291-custom"] path')].map(path => path.getAttribute('d'))).toContain(glyph.face);
    view.dispose();
  });
  it('should suppress unresolved numbered-flow icons when strictIcons is false', async () => {
    const view = await host.mount({ ...cases.find(scene => scene.name === 'numbered flows')!.input(),
      iconBindings: { node: { role: 'unbound' } }, strictIcons: false });
    expect(view.element.querySelectorAll('[data-diagram-icon]')).toHaveLength(0);
    view.dispose();
  });
  for (const scene of cases.filter(scene => ['numbered flows', 'ontology/unfolded'].includes(scene.name))) it(`should follow the fitted ${scene.name} bounds when the initial font becomes ready`, async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(scene.name === 'numbered flows' ? 500 : 1800);
    vi.stubGlobal('innerHeight', 1000);
    let ready!: () => void;
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: new Promise<void>(resolve => { ready = resolve; }) } });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', measureText: (text: string) => ({ width: text.length * 30, fontBoundingBoxAscent: scene.name === 'numbered flows' ? 1000 : 100, fontBoundingBoxDescent: 20 }) } as never);
    const cameras: { zoom: number; fitZoom: number }[] = [];
    const view = await host.mount({ ...scene.input(),
      onCameraChange: (camera: { zoom: number; fitZoom: number }) => cameras.push(camera) });
    const initialFit = cameras.at(-1)!.fitZoom;
    const { viewport } = geometry(view.element);
    viewport.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    await view.flush();
    expect(geometry(view.element).zoom).toBeGreaterThan(initialFit);
    viewport.scrollLeft = 40;
    viewport.scrollTop = 20;
    ready(); await Promise.resolve(); await view.flush(); await view.flush();
    expect(cameras.at(-1)!.fitZoom).not.toBe(initialFit);
    expect(cameras.at(-1)!.zoom).toBe(cameras.at(-1)!.fitZoom);
    expect(viewport.scrollLeft).toBe(0);
    expect(viewport.scrollTop).toBe(0);
    const before = geometry(view.element).zoom;
    [...view.element.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Fit')!.click();
    await view.flush();
    expect(geometry(view.element).zoom).toBe(before);
    view.dispose();
  });
  for (const scene of cases) for (const width of [1206, 1440, 340]) {
    it(`should initially fit ${scene.name} at ${width}, with axis-only scrolling below the floor and an idempotent Ajuster`, async () => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
      vi.stubGlobal('innerHeight', 900);
      const view = await host.mount({ ...scene.input(), targetWidth: 1440, labels: { fit: 'Ajuster' } });
      const initial = geometry(view.element);
      const rawFit = Math.min(.62, (width - 2) / (initial.right - initial.left),
        (Math.min(width * 9 / 16, 900 * .85) - 2) / (initial.bottom - initial.top));
      const floor = isNarrowLayoutWidth(width) && !scene.name.startsWith('numbered flows') ? .45 : .30;
      expect(initial.zoom).toBeGreaterThanOrEqual(floor);
      expect(initial.zoom).toBeLessThanOrEqual(.62);
      const overX = (initial.right - initial.left) * initial.zoom > width + .5;
      const overY = (initial.bottom - initial.top) * initial.zoom > initial.height + .5;
      if (rawFit >= floor) {
        expect([overX, overY]).toEqual([false, false]);
        expect(initial.viewport.dataset.pans).toBe('false');
      } else expect(initial.zoom).toBe(floor);
      expect(initial.viewport.style.overflowX).toBe(overX ? 'auto' : 'hidden');
      expect(initial.viewport.style.overflowY).toBe(overY ? 'auto' : 'hidden');
      expect(initial.height - (initial.bottom - initial.top) * initial.zoom).toBeLessThanOrEqual(2.1 + 8 * initial.zoom);
      for (const label of view.element.querySelectorAll<HTMLElement>('[data-scene-label]')) {
        const box = rect(label);
        // On overflowing axes the scrollable frame must contain every label.
        expect(initial.tx + box.x * initial.zoom).toBeGreaterThanOrEqual(.75 + 4 * initial.zoom);
        expect(initial.ty + box.y * initial.zoom).toBeGreaterThanOrEqual(.75 + 4 * initial.zoom);
        expect(initial.tx + (box.x + box.width) * initial.zoom).toBeLessThanOrEqual(Math.max(width, parseFloat(initial.extent.style.width)) - .75 - 4 * initial.zoom);
        expect(initial.ty + (box.y + box.height) * initial.zoom).toBeLessThanOrEqual(Math.max(initial.height, parseFloat(initial.extent.style.height)) - .75 - 4 * initial.zoom);
      }
      const snapshot = () => [geometry(view.element).zoom, initial.viewport.style.cssText, initial.extent.style.cssText, initial.world.style.transform];
      const before = snapshot();
      [...view.element.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Ajuster')!.click();
      await view.flush();
      expect(snapshot()).toEqual(before);
      view.dispose();
    });
  }
  for (const scene of cases.filter(scene => ['three cards', 'numbered flows'].includes(scene.name))) it(`should stay at fit while initial ${scene.name} painted bounds settle, before Ajuster`, async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
    vi.stubGlobal('innerHeight', 900);
    paintOnLayoutGrid();
    const cameras: { zoom: number; fitZoom: number }[] = [];
    const view = await host.mount({ ...scene.input(), onCameraChange: (camera: { zoom: number; fitZoom: number }) => cameras.push(camera) });
    await view.flush();
    expect(cameras.at(-1)!.zoom).toBe(cameras.at(-1)!.fitZoom);
    const before = geometry(view.element).zoom;
    [...view.element.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Fit')!.click();
    await view.flush();
    expect(geometry(view.element).zoom).toBe(before);
    view.dispose();
  });
  // Both Vue hosts: `three cards` renders through the base scene host,
  // `numbered flows` through the numbered one. 1206 px caps the fit at 0.62;
  // the narrower frame lands between the 0.30 floor and the cap.
  for (const [name, width, capped] of [['three cards', 1206, true], ['three cards', UNCAPPED_WIDTH, false],
    ['numbered flows', 1206, true], ['numbered flows', UNCAPPED_WIDTH, false]] as const) {
    it(`should keep one scale and a single fixed point across repeated Ajuster on ${name} at ${width}`, async () => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
      vi.stubGlobal('innerHeight', 900);
      const painted = paintOnLayoutGrid();
      const cameras: { zoom: number; fitZoom: number; minZoom: number }[] = [];
      const view = await host.mount({ ...cases.find(scene => scene.name === name)!.input(), labels: { fit: 'Ajuster' },
        onCameraChange: (camera: { zoom: number; fitZoom: number; minZoom: number }) => cameras.push(camera) });
      await view.flush(); await view.flush();
      const state = () => {
        const current = geometry(view.element);
        return { zoom: current.zoom, transform: current.world.style.transform, viewport: current.viewport.style.cssText,
          extent: current.extent.style.cssText, camera: cameras.at(-1) };
      };
      const ajuster = async () => {
        [...view.element.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Ajuster')!.click();
        await view.flush(); await view.flush();
      };
      const settled = state();
      // The painted overshoot was read: the fit is no longer the model fit.
      expect(painted.reads()).toBeGreaterThan(0);
      if (capped) expect(settled.zoom).toBe(.62);
      else {
        expect(settled.zoom).toBeGreaterThan(.30);
        expect(settled.zoom).toBeLessThan(.62);
      }
      for (let repeat = 0; repeat < 5; repeat++) {
        const reads = painted.reads();
        await ajuster();
        // Every click reads the paint again, one LayoutUnit away…
        expect(painted.reads()).toBe(reads + 1);
        // …and lands on the same fit.
        expect(state(), `Ajuster ${repeat + 1}`).toEqual(settled);
      }
      // One scale: the painted transform, data-zoom, the camera and the CSS
      // custom property all carry the same number, on the 1e-3 fit grid.
      const scale = Number(/scale\(([-\d.e+]+)\)/.exec(settled.transform)![1]);
      expect(scale).toBe(settled.zoom);
      expect(scale).toBe(Number(scale.toFixed(3)));
      expect([settled.camera!.zoom, settled.camera!.fitZoom, settled.camera!.minZoom]).toEqual([scale, scale, scale]);
      expect(geometry(view.element).viewport.style.getPropertyValue('--st-diagram-zoom')).toBe(String(scale));
      if (!capped) {
        // From an interactive zoom the read goes through another transform.
        geometry(view.element).viewport.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
        await view.flush();
        expect(geometry(view.element).zoom).toBeGreaterThan(settled.zoom);
        expect(Number(/scale\(([-\d.e+]+)\)/.exec(geometry(view.element).world.style.transform)![1])).toBe(geometry(view.element).zoom);
        await ajuster();
        expect(state(), 'Ajuster after zoom').toEqual(settled);
      }
      // The connector stroke is read, with the width the stylesheet gives it.
      const edges = [...view.element.querySelectorAll('[data-scene-edge]')];
      expect(edges.length).toBeGreaterThan(0);
      expect(getComputedStyle(edges[0]).vectorEffect).toBe('non-scaling-stroke');
      // Geometry that paints nothing does not move the fit, wherever it is.
      painted.ghosts(true);
      await ajuster();
      expect(state(), 'Ajuster over unpainted geometry').toEqual(settled);
      if (name === 'numbered flows') {
        expect(view.element.querySelectorAll('[data-flow-hit]').length).toBeGreaterThan(0);
        expect(view.element.querySelectorAll('.st-diagramSceneFigure-flowNode').length).toBeGreaterThan(0);
        expect(view.element.querySelectorAll('.st-diagramSceneFigure-flowDescription').length).toBeGreaterThan(0);
        // A selected flow step is drawn thicker: the highlight is transient
        // and « Ajuster » keeps the fit.
        view.element.querySelector<HTMLElement>('[data-flow-badge]')!.click();
        await view.flush();
        painted.restyle();
        const primary = view.element.querySelector('[data-scene-edge][data-flow-state="primary"]')!;
        expect(getComputedStyle(primary).strokeWidth).toBe('2.5px');
        const highlighted = state();
        expect([highlighted.zoom, highlighted.transform, highlighted.extent]).toEqual([settled.zoom, settled.transform, settled.extent]);
        await ajuster();
        expect(state(), 'Ajuster with a highlighted flow step').toEqual(highlighted);
        expect([state().zoom, state().transform, state().extent]).toEqual([settled.zoom, settled.transform, settled.extent]);
      }
      view.dispose();
    });
  }
  it.each(['width', 'height'] as const)('should keep a manual zoom through scrollbar changes and refit when the container %s changes', async dimension => {
    let frameWidth = 500;
    let frameHeight = 200;
    let viewportOuterHeight = frameHeight;
    let scrollbarSize = 0;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.matches('.st-diagramSceneFigure-viewport') ? frameWidth - scrollbarSize : frameWidth;
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.matches('.st-diagramSceneFigure-viewport')) return viewportOuterHeight - scrollbarSize;
      return this.matches('.st-diagramSceneFigure-frame') ? frameHeight : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.matches('.st-diagramSceneFigure-viewport') ? viewportOuterHeight : 0;
    });
    vi.stubGlobal('innerHeight', 900);
    let notifyResize = () => {};
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { notifyResize = callback; }
      observe() {}
      disconnect() {}
    });
    const view = await host.mount(cases.find(scene => scene.name === 'numbered flows')!.input());
    const initial = geometry(view.element);
    initial.viewport.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    await view.flush();
    const userZoom = geometry(view.element).zoom;
    expect(userZoom).toBeGreaterThan(initial.zoom);

    initial.viewport.scrollLeft = 40;
    initial.viewport.scrollTop = 20;
    scrollbarSize = 15;
    viewportOuterHeight += scrollbarSize;
    frameHeight += scrollbarSize;
    notifyResize();
    await view.flush();
    expect(geometry(view.element).zoom).toBe(userZoom);
    expect(initial.viewport.scrollLeft).toBe(40);
    expect(initial.viewport.scrollTop).toBe(20);

    if (dimension === 'height') frameHeight = 150;
    else frameWidth = 550;
    notifyResize();
    await view.flush();
    const resized = geometry(view.element);
    if (dimension === 'height') expect.soft(resized.zoom).toBe(initial.zoom);
    else expect.soft(resized.zoom).not.toBe(userZoom);
    expect.soft(resized.viewport.dataset.pans).toBe('false');
    expect.soft(resized.tx + resized.right * resized.zoom).toBeLessThanOrEqual(frameWidth);
    expect.soft(resized.viewport.scrollLeft).toBe(0);
    expect.soft(resized.viewport.scrollTop).toBe(0);
    view.dispose();
  });

  it('should refit numbered flows and reset scrolling on a window resize', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(340);
    vi.stubGlobal('innerHeight', 900);
    let floor = '.30';
    const computedStyle = getComputedStyle;
    vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(element => {
      const style = computedStyle(element);
      if (element.matches('.st-diagramSceneFigure-frame')) style.setProperty('--st-component-diagramScene-minReadableScale', floor);
      return style;
    });
    const view = await host.mount(cases.find(scene => scene.name === 'numbered flows')!.input());
    const initial = geometry(view.element);
    initial.viewport.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    await view.flush();
    expect(geometry(view.element).zoom).toBeGreaterThan(.30);
    expect(geometry(view.element).zoom).toBeLessThan(.6);
    floor = '.6'; window.dispatchEvent(new Event('resize')); await view.flush();
    const repacked = geometry(view.element);
    expect(repacked.zoom).toBeGreaterThanOrEqual(.6);
    expect(repacked.viewport.style.overflowX).toBe('hidden');
    initial.viewport.scrollLeft = 40;
    initial.viewport.scrollTop = 20;
    floor = '.30'; window.dispatchEvent(new Event('resize')); await view.flush();
    expect(geometry(view.element).zoom).toBe(initial.zoom);
    expect(initial.viewport.scrollLeft).toBe(0);
    expect(initial.viewport.scrollTop).toBe(0);
    view.dispose();
  });
  it('should reset numbered-flow font measurement and camera for a new document', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(340);
    vi.stubGlobal('innerHeight', 900);
    const fonts = { ready: Promise.resolve() };
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', measureText: (text: string) => ({ width: text.length * 30, fontBoundingBoxAscent: 100, fontBoundingBoxDescent: 20 }) } as never);
    const input = cases.find(scene => scene.name === 'numbered flows')!.input();
    const cameras: { zoom: number; fitZoom: number }[] = [];
    const view = await host.mount({ ...input, onCameraChange: (camera: { zoom: number; fitZoom: number }) => cameras.push(camera) });
    await Promise.resolve(); await view.flush(); await view.flush();
    expect(canvas).toHaveBeenCalledTimes(1);
    expect(geometry(view.element).viewport.style.getPropertyValue('--st-diagram-label-line-height')).toBe('90px');
    geometry(view.element).viewport.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    await view.flush();
    expect(cameras.at(-1)!.zoom).toBeGreaterThan(cameras.at(-1)!.fitZoom);
    let ready!: () => void;
    fonts.ready = new Promise<void>(resolve => { ready = resolve; });
    await view.update({ document: { ...input.document, documentId: 'document:next-numbered-flow' } });
    await view.flush();
    expect(cameras.at(-1)!.zoom).toBe(cameras.at(-1)!.fitZoom);
    expect(geometry(view.element).viewport.style.getPropertyValue('--st-diagram-label-line-height')).toBe('22px');
    ready(); await Promise.resolve(); await view.flush(); await view.flush();
    expect(canvas).toHaveBeenCalledTimes(2);
    expect(geometry(view.element).viewport.style.getPropertyValue('--st-diagram-label-line-height')).toBe('90px');
    expect(cameras.at(-1)!.zoom).toBe(cameras.at(-1)!.fitZoom);
    view.dispose();
  });
  for (const { name, input, selector, zoomIn } of cardlessCases) {
    it(`should preserve manual zoom and pan on ${name} until a new font load`, async () => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(340);
      vi.stubGlobal('innerHeight', 900);
      const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() });
      Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
      const props = input();
      const view = await host.mount(props);
      try {
        await view.flush(); await view.flush();
        expect(view.element.querySelector(selector)).not.toBeNull();
        expect(view.element.querySelector('.st-diagramCard, .st-diagramZone--expanded')).toBeNull();
        const initial = geometry(view.element);
        const { viewport } = initial;
        // §6.1/§9: an ERD opens at the scale its plan routed at, which is also
        // its camera ceiling at a phone width — the manual step it offers is a
        // zoom out, exactly one ZOOM_STEP_RATIO below the committed scale.
        viewport.dispatchEvent(new KeyboardEvent('keydown', { key: zoomIn === false ? '-' : '+', bubbles: true }));
        await view.flush();
        const manual = geometry(view.element).zoom;
        if (zoomIn === false) expect(manual * ZOOM_STEP_RATIO).toBeCloseTo(initial.zoom, 10);
        else expect(manual).toBeGreaterThan(initial.zoom);
        viewport.scrollLeft = 40;
        viewport.scrollTop = 20;
        const camera = () => [geometry(view.element).zoom, viewport.scrollLeft, viewport.scrollTop];

        await view.update({ metrics: { labelMargin: 7 } });
        await view.flush(); await view.flush();
        expect.soft(camera()).toEqual([manual, 40, 20]);

        fonts.dispatchEvent(new Event('loadingdone'));
        await view.flush(); await view.flush();
        expect.soft(camera()).toEqual([manual, 40, 20]);

        fonts.ready = Promise.resolve();
        fonts.dispatchEvent(new Event('loadingdone'));
        await view.flush(); await view.flush();
        expect(camera()).toEqual([initial.zoom, 0, 0]);
      } finally {
        view.dispose();
      }
    });
  }
  for (const scene of cases) it(`should initially clear foreign connectors and attach each ${scene.name} label`, async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1440);
    const view = await host.mount(scene.input());
    const { paths } = geometry(view.element);
    const edges = [...view.element.querySelectorAll('[data-scene-edge]')];
    const labels = [...view.element.querySelectorAll<HTMLElement>('[data-scene-label]')];
    if (scene.name.startsWith('numbered flows')) expect(view.element.querySelectorAll('[data-flow-badge]').length).toBeGreaterThan(0);
    else expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      const box = rect(label);
      for (const [index, path] of paths.entries()) {
        if (label.hasAttribute('data-on-route') && label.dataset.sceneLabel === edges[index]!.getAttribute('data-scene-edge')) {
          const repaired = label.hasAttribute('data-repaired-label');
          const x = box.x + box.width / 2, y = box.y + box.height / 2;
          expect(path.slice(1).some((b, j) => {
            const a = path[j]!;
            if (repaired && a.x === b.x) return a.x >= box.x && a.x <= box.x + box.width
              && Math.min(a.y, b.y) < box.y && Math.max(a.y, b.y) > box.y + box.height;
            if (repaired && a.y === b.y) return a.y >= box.y && a.y <= box.y + box.height
              && Math.min(a.x, b.x) < box.x && Math.max(a.x, b.x) > box.x + box.width;
            return Math.abs(Math.hypot(a.x - x, a.y - y) + Math.hypot(b.x - x, b.y - y) - Math.hypot(a.x - b.x, a.y - b.y)) < .001;
          })).toBe(true);
          continue;
        }
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1]!, b = path[i]!;
          // All layout routes are orthogonal; include token clearance and stroke.
          const dx = Math.max(box.x - Math.max(a.x, b.x), Math.min(a.x, b.x) - box.x - box.width, 0);
          const dy = Math.max(box.y - Math.max(a.y, b.y), Math.min(a.y, b.y) - box.y - box.height, 0);
          expect(Math.hypot(dx, dy), `${label.dataset.sceneLabel} / ${edges[index]!.getAttribute('data-scene-edge')} segment ${i}`).toBeGreaterThanOrEqual(4);
        }
      }
    }
    view.dispose();
  });

  // Owner 21/11: « Diag - je veux pour voir dit total sans limit pour vraiment tout voir sans scroll » (Track 01M7ZN6TME8E8V6BPKXXSA6SNS).
  for (const sceneName of ['ontology/unfolded', 'ontology through the flow host'] as const) {
    it(`should fit ${sceneName} in « Tout voir » mode with no floor, no scroll, pinch/zoom, fullscreen fallback/native and default restore`, async () => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
      vi.stubGlobal('innerHeight', 844);
      vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
      const view = await host.mount({
        ...cases.find(scene => scene.name === sceneName)!.input(),
        labels: { fit: 'Ajuster', viewAll: 'Tout voir', fullscreen: 'Plein écran' },
      });
      try {
        const figure = (view.element.matches('figure') ? view.element : view.element.querySelector('figure')) as HTMLElement;
        const button = (name: string) =>
          [...view.element.querySelectorAll('button')].find(el => el.getAttribute('aria-label') === name || el.textContent?.trim() === name) as HTMLButtonElement;
        const viewAllBtn = button('Tout voir');
        const fullscreenBtn = button('Plein écran');
        const fitBtn = button('Ajuster');
        const zoomInBtn = button('Zoom in');
        const zoomOutBtn = button('Zoom out');

        // Phone architecture stays floored at 0.45 with scrolling.
        const initial = geometry(view.element);
        expect(initial.zoom).toBe(0.45);
        expect(initial.viewport.dataset.pans).toBe('true');
        expect(initial.viewport.style.overflowX).toBe('auto');
        expect(viewAllBtn.getAttribute('aria-pressed')).toBe('false');
        expect(fullscreenBtn.getAttribute('aria-pressed')).toBe('false');

        // Enter « Tout voir »: fits the whole scene below 0.30 with overflow hidden and zero scroll.
        viewAllBtn.click();
        await view.flush();
        const whole = geometry(view.element);
        expect(viewAllBtn.getAttribute('aria-pressed')).toBe('true');
        expect(figure.dataset.viewAll).toBe('true');
        expect(whole.zoom).toBeLessThan(0.30);
        expect(whole.zoom).toBeGreaterThan(0);
        expect(whole.viewport.dataset.pans).toBe('false');
        expect(whole.viewport.style.overflowX).toBe('hidden');
        expect(whole.viewport.style.overflowY).toBe('hidden');
        expect(whole.viewport.scrollLeft).toBe(0);
        expect(whole.viewport.scrollTop).toBe(0);
        expect(whole.tx + whole.left * whole.zoom).toBeGreaterThanOrEqual(-0.5);
        expect(whole.ty + whole.top * whole.zoom).toBeGreaterThanOrEqual(-0.5);
        expect(whole.tx + whole.right * whole.zoom).toBeLessThanOrEqual(390 + 0.5);
        expect(whole.ty + whole.bottom * whole.zoom).toBeLessThanOrEqual(whole.height + 0.5);

        // Zoom buttons and two-finger pinch zoom keep working for detail.
        expect(zoomOutBtn.disabled).toBe(true);
        zoomInBtn.click();
        await view.flush();
        expect(geometry(view.element).zoom).toBeGreaterThan(whole.zoom);
        expect(zoomOutBtn.disabled).toBe(false);
        zoomOutBtn.click();
        await view.flush();
        expect(geometry(view.element).zoom).toBeCloseTo(whole.zoom, 10);

        const touch = (type: string, pointerId: number, clientX: number) =>
          Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerId, pointerType: 'touch', clientX, clientY: 0 });
        whole.viewport.dispatchEvent(touch('pointerdown', 1, 0));
        whole.viewport.dispatchEvent(touch('pointerdown', 2, 100));
        whole.viewport.dispatchEvent(touch('pointermove', 2, 240));
        await view.flush();
        expect(geometry(view.element).zoom).toBeGreaterThan(whole.zoom);
        whole.viewport.dispatchEvent(touch('pointerup', 2, 240));
        whole.viewport.dispatchEvent(touch('pointerup', 1, 0));

        fitBtn.click();
        await view.flush();
        expect(geometry(view.element).zoom).toBe(whole.zoom);
        expect(geometry(view.element).viewport.dataset.pans).toBe('false');

        // Fullscreen toggle (fallback overlay when Fullscreen API is unavailable in jsdom).
        fullscreenBtn.click();
        await view.flush();
        await view.flush();
        expect(fullscreenBtn.getAttribute('aria-pressed')).toBe('true');
        expect(figure.dataset.fullscreen).toBe('fallback');
        expect(figure.classList.contains('st-diagramSceneFigure--fullscreenFallback')).toBe(true);
        const fsGeo = geometry(view.element);
        expect(fsGeo.height).toBeGreaterThan(whole.height);
        expect(fsGeo.viewport.dataset.pans).toBe('false');
        expect(fsGeo.viewport.style.overflowX).toBe('hidden');
        expect(fsGeo.viewport.style.overflowY).toBe('hidden');

        // Escape exits fallback fullscreen while keeping « Tout voir ».
        figure.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await view.flush();
        await view.flush();
        expect(fullscreenBtn.getAttribute('aria-pressed')).toBe('false');
        expect(figure.dataset.fullscreen).toBeUndefined();
        expect(viewAllBtn.getAttribute('aria-pressed')).toBe('true');

        // Native Fullscreen API path when available.
        let activeFs: Element | null = null;
        Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true });
        Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => activeFs });
        const reqFs = vi.fn(async () => { activeFs = figure; document.dispatchEvent(new Event('fullscreenchange')); });
        const exitFs = vi.fn(async () => { activeFs = null; document.dispatchEvent(new Event('fullscreenchange')); });
        Object.defineProperty(figure, 'requestFullscreen', { configurable: true, value: reqFs });
        Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFs });
        fullscreenBtn.click();
        await Promise.resolve();
        await view.flush();
        await view.flush();
        expect(reqFs).toHaveBeenCalledTimes(1);
        expect(figure.dataset.fullscreen).toBe('native');
        expect(fullscreenBtn.getAttribute('aria-pressed')).toBe('true');

        // Leaving « Tout voir » exits fullscreen and restores default 0.45 fit identically.
        viewAllBtn.click();
        await Promise.resolve();
        await view.flush();
        await view.flush();
        expect(exitFs).toHaveBeenCalledTimes(1);
        expect(viewAllBtn.getAttribute('aria-pressed')).toBe('false');
        expect(fullscreenBtn.getAttribute('aria-pressed')).toBe('false');
        expect(figure.dataset.viewAll).toBeUndefined();
        expect(figure.dataset.fullscreen).toBeUndefined();
        const restored = geometry(view.element);
        expect(restored.zoom).toBe(initial.zoom);
        expect(restored.height).toBe(initial.height);
        expect(restored.viewport.dataset.pans).toBe('true');
        expect(restored.viewport.style.overflowX).toBe('auto');
      } finally {
        delete (document as { fullscreenEnabled?: boolean }).fullscreenEnabled;
        delete (document as { fullscreenElement?: Element | null }).fullscreenElement;
        delete (document as { exitFullscreen?: () => Promise<void> }).exitFullscreen;
        view.dispose();
      }
    });
  }

  for (const targetScale of [0.23, 0.12] as const) {
    it(`should keep painted-bounds fixed point and exact exit-restore at « Tout voir » scale ${targetScale}`, async () => {
      const snap = (px: number) => Math.round(px * 64) / 64;
      const originalRect = Element.prototype.getBoundingClientRect;
      const sheet = document.createElement('style');
      sheet.textContent = '.st-diagramSceneFigure-edge { fill: none; stroke: rgb(100, 116, 139); stroke-width: 1.5px; vector-effect: non-scaling-stroke; }';
      document.head.append(sheet);
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const world = this.closest<HTMLElement>('.st-diagramSceneFigure-world');
        if (world === null) return originalRect.call(this);
        const match = /translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)\s*scale\(([-\d.e+]+)\)/.exec(world.style.transform);
        if (match === null) return new DOMRect();
        const [tx, ty, scale] = match.slice(1).map(Number) as [number, number, number];
        if (this === world) return new DOMRect(snap(tx), snap(ty), 0, 0);
        if (this.matches('[data-scene-edge]')) {
          const pts = connectorPoints(this).map(({ x, y }) => [x, y] as const);
          if (pts.length === 0) return new DOMRect();
          const xs = pts.map(([x]) => x), ys = pts.map(([, y]) => y);
          const left = snap(tx + Math.min(...xs) * scale), top = snap(ty + Math.min(...ys) * scale);
          return new DOMRect(left, top, snap(tx + Math.max(...xs) * scale) - left, snap(ty + Math.max(...ys) * scale) - top);
        }
        if (!(this instanceof HTMLElement) || !this.matches('[data-scene-occurrence],[data-scene-label]')) return new DOMRect();
        const x = parseFloat(this.style.left), y = parseFloat(this.style.top);
        const w = parseFloat(this.style.width), h = parseFloat(this.style.height);
        const left = snap(tx + x * scale), top = snap(ty + y * scale);
        return new DOMRect(left, top, snap(tx + (x + w) * scale) - left, snap(ty + (y + h) * scale) - top);
      });
      // ontology/unfolded spans ~5700 world units wide; size clientWidth so
      // unconstrained « Tout voir » lands right at targetScale (0.23 or 0.12).
      // Keep the wide scene geometry fixed while the measured frame changes.
      const props = {
        ...cases.find(scene => scene.name === 'ontology/unfolded')!.input(),
        targetWidth: 1440,
        labels: { fit: 'Ajuster', viewAll: 'Tout voir', fullscreen: 'Plein écran' },
      };
      // At overview zoom the 8 CSS px minimum can rewrap a label.
      // Measure at the requested scale before choosing the frame dimensions.
      const probe = await host.mount(props);
      await probe.flush();
      const probeGeo = geometry(probe.element);
      const sceneWidth = probeGeo.right - probeGeo.left;
      const sceneHeight = probeGeo.bottom - probeGeo.top;
      probe.dispose();

      const frameFor = (width: number, height: number) => Math.round(Math.max(width * targetScale + 2, (height * targetScale + 2) * (16 / 9)));
      const measureWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(frameFor(sceneWidth, sceneHeight));
      const overview = await host.mount(props);
      [...overview.element.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === 'Tout voir' || button.textContent?.trim() === 'Tout voir')!.click();
      await overview.flush();
      await overview.flush();
      const fit = geometry(overview.element);
      // Damp the correction because the floor makes text wider in world
      // units as the frame shrinks.
      const frameWidth = Math.round(frameFor(sceneWidth, sceneHeight) * Math.sqrt(targetScale / fit.zoom));
      overview.dispose();
      const winHeight = Math.max(900, Math.ceil((frameWidth * 9 / 16) / 0.85) + 100);
      measureWidth.mockReturnValue(frameWidth);
      vi.stubGlobal('innerHeight', winHeight);
      vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
      const view = await host.mount(props);
      try {
        await view.flush();
        await view.flush();
        const button = (name: string) =>
          [...view.element.querySelectorAll('button')].find(el => el.getAttribute('aria-label') === name || el.textContent?.trim() === name) as HTMLButtonElement;
        const viewAllBtn = button('Tout voir');
        const fitBtn = button('Ajuster');
        const zoomInBtn = button('Zoom in');
        const snapshot = () => {
          const geo = geometry(view.element);
          return {
            zoom: geo.zoom,
            height: geo.height,
            transform: geo.world.style.transform,
            extent: geo.extent.style.cssText,
            pans: geo.viewport.dataset.pans,
            overflowX: geo.viewport.style.overflowX,
            overflowY: geo.viewport.style.overflowY,
          };
        };

        const initial = snapshot();
        expect(initial.zoom).toBe(isNarrowLayoutWidth(frameWidth) ? 0.45 : 0.30);
        expect(initial.pans).toBe('true');

        // Enter « Tout voir » at sub-0.30 scale (0.23 or 0.12) and settle.
        viewAllBtn.click();
        await view.flush();
        await view.flush();
        fitBtn.click();
        await view.flush();
        await view.flush();
        const settled = snapshot();
        expect(settled.zoom).toBeCloseTo(targetScale, 2);
        expect(settled.zoom).toBeLessThan(0.30);
        expect(settled.pans).toBe('false');
        expect(settled.overflowX).toBe('hidden');
        expect(settled.overflowY).toBe('hidden');

        // Repeated Ajuster and interactive zoom-in -> Ajuster stay at one fixed point.
        for (let i = 0; i < 3; i++) {
          fitBtn.click();
          await view.flush();
          await view.flush();
          expect(snapshot(), `${host.name} repeat Ajuster ${i} at ${targetScale}`).toEqual(settled);
        }
        zoomInBtn.click();
        await view.flush();
        zoomInBtn.click();
        await view.flush();
        expect(snapshot().zoom).toBeGreaterThan(settled.zoom);
        fitBtn.click();
        await view.flush();
        await view.flush();
        expect(snapshot(), `${host.name} Ajuster after zoom-in at ${targetScale}`).toEqual(settled);

        // Exiting « Tout voir » re-reads at the default scale and restores exact initial height and transform.
        viewAllBtn.click();
        await view.flush();
        await view.flush();
        expect(snapshot(), `${host.name} exact exit-restore from ${targetScale}`).toEqual(initial);
      } finally {
        sheet.remove();
        view.dispose();
      }
    });
  }
});
