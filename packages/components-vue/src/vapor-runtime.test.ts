import { ARCHIMATE_MAX_DISPLAY_SCALE } from '@sentropic/diagram-canvas';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { createVaporApp, nextTick, shallowRef, vaporInteropPlugin, type VaporComponent } from 'vue';
import { DiagramCard, DiagramZone, DiagramSceneFigure, ForceGraph, GraphCanvas, GraphLegend, DataTable, Button, LabelledIconButton, WebFrame, CopyButton, Toast, TreeView, Modal, Drawer } from '../dist/vapor/index.js';
import { ComposerEditor, RichTextEditor } from '../dist/vapor/rich-text-editor/index.js';
import { LockPresenceBadge } from '../dist/vapor/presence-badge/index.js';
import { parseFullMarkdown } from '@sentropic/design-system-rich-text';
import type { RichTextEditor as CoreEditor } from '@sentropic/design-system-rich-text/editor';
import { DiagramIcon, DIAGRAM_GLYPH_NAMES } from '../dist/vapor/diagram-icons/index.js';
import { BpmnCanvas } from '../dist/vapor/bpmn/index.js';
import { CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_CONTRACT_PIN, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, m3ProfileRegistry, shippedExecutorBindings } from '../../diagram-canvas/tests/scene-host-fixtures.js';
import { shippedSceneBindings, shippedSceneRegistry } from '@sentropic/diagram-canvas/diagramSceneModel';

import { flowFixture, flowMeasure } from '../../diagram-canvas/test-support/flowFixture.js';
import { legendWordLocales, legendWordsCases } from '../../diagram-canvas/test-support/legendWordsFixture.js';
import {
  PROJECTED_CHAIN_TARGET_WIDTH,
  PROJECTED_CHAIN_WINDOW_HEIGHT,
} from '../../diagram-canvas/test-support/projectedChainFixture.js';
import { runProjectedChainFoldContract } from '../../diagram-canvas/tests/host-support/projectedChainHostContract.js';

const engine = vi.hoisted(() => ({ create: vi.fn(), destroy: vi.fn() }));
const { createdCores } = vi.hoisted(() => ({ createdCores: [] as CoreEditor[] }));
vi.mock('@sentropic/design-system-rich-text/editor', async importOriginal => {
  const actual = await importOriginal<typeof import('@sentropic/design-system-rich-text/editor')>();
  return { ...actual, createRichTextEditor: (options: Parameters<typeof actual.createRichTextEditor>[0]) => {
    const result = actual.createRichTextEditor(options);
    if (result instanceof Promise) void result.then(core => createdCores.push(core));
    else createdCores.push(result);
    return result;
  } };
});
vi.mock('@sentropic/bpmn-canvas', () => ({ createBpmnCanvas: (...args: unknown[]) => engine.create(...args) }));
const apps: ReturnType<typeof createVaporApp>[] = [];
afterEach(() => { apps.splice(0).forEach(app => app.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function mount(component: VaporComponent, props: Record<string, unknown>, interop = false) {
  const root = document.createElement('div'); document.body.append(root);
  // Vapor raw props represent function-valued inputs as getter sources.
  const inputs = Object.fromEntries(Object.entries(props).map(([key, value]) => [key, typeof value === 'function' ? () => value : value]));
  const app = createVaporApp(component, inputs);
  if (interop) app.use(vaporInteropPlugin);
  apps.push(app);
  const vm = app.mount(root); return { root, vm };
}

for (const locale of legendWordLocales) {
  it.each(legendWordsCases(locale))(`${locale} Vue Vapor: $name`, async ({ props, rows, authored }) => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const { root } = mount(DiagramSceneFigure, props);
    await nextTick();
    const legend = root.querySelector(authored ? '[data-authored-legend]' : '[data-scene-legend]');
    expect(Array.from(legend?.querySelectorAll('.st-diagramSceneFigure-legendLabel') ?? [], (row) => row.textContent)).toEqual(rows);
    expect(Boolean(legend)).toBe(rows.length > 0);
    if (authored) {
      expect(root.querySelector('.st-diagramSceneFigure-legendKey')?.textContent).toBe('Core Services');
      expect(root.querySelector('[data-scene-legend]')).toBeNull();
    }
  });
}

it('warns on a long rendered Button label in native Vapor', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { root } = mount(Button, {});
  await nextTick();
  expect(warn).not.toHaveBeenCalled();
  const label = 'Save your drafts';
  const button = root.querySelector('button')!;
  button.append(label);
  await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining(label)));
  expect(button.textContent).toBe(label);
});

it('should apply the V8 attribute, tooltip, fallback and icon contracts in native Vapor', async () => {
  const clicked = vi.fn(), table = mount(DataTable, { columns: [{ key: 'name' }], rows: [{ id: 'one', name: 'Ada' }], id: 'users', onClick: clicked });
  expect(table.root.querySelectorAll('#users')).toHaveLength(1);
  table.root.querySelector('td')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); expect(clicked).toHaveBeenCalledTimes(1);
  const button = mount(LabelledIconButton, { label: 'Comments', icon: 'comment', id: 'comments' });
  expect(button.root.querySelector('button')?.id).toBe('comments');
  const tooltip = button.root.querySelector('[role=tooltip]')!;
  expect(tooltip.getAttribute('aria-hidden')).toBe('true');
  button.root.querySelector('button')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); await nextTick();
  expect(tooltip.getAttribute('aria-hidden')).toBe('false');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(mount(LabelledIconButton, { label: 'Unknown', icon: 'missing-icon' }).root.querySelector('svg.st-icon')).not.toBeNull(); expect(warn).toHaveBeenCalled();
  expect(mount(LabelledIconButton, { label: 'Fallback', icon: 'comment', tooltipContent: '' }).root.querySelector('[role=tooltip]')?.textContent).toBe('Fallback');
  warn.mockClear();
  mount(LabelledIconButton, { label: '   ', icon: 'comment' });
  expect(warn).toHaveBeenCalled();
  const iconBtn = mount(Button, { icon: 'upload' });
  expect(iconBtn.root.querySelector('button svg.st-icon')?.getAttribute('aria-hidden')).toBe('true');
  const frame = mount(WebFrame, { frame: { src: 'about:blank' }, id: 'preview', class: 'custom' }); expect(frame.root.querySelector('iframe.custom')?.id).toBe('preview');
  const badge = mount(LockPresenceBadge, { lock: null, presence: null, capabilities: { currentActorId: 'self', canAcquire: false, canRequestUnlock: false, canForceUnlock: false }, messages: {}, nowIso: '2026-11-13T12:00:00Z', id: 'badge', class: 'custom' }); expect(badge.root.querySelector('.st-presence-badge.custom')?.id).toBe('badge');
  expect(mount(CopyButton, { value: 'Copy' }).root.querySelector('svg.st-icon')?.getAttribute('stroke-width')).toBe('2.25');
});

it('should keep once listeners and merged listener arrays usable in native Vapor', async () => {
  const first = vi.fn(), second = vi.fn(), close = vi.fn(), selected = vi.fn();
  const merged = mount(Toast, { title: 'Saved', onClose: [first, second] }); merged.root.querySelector('button')!.click(); expect(first).toHaveBeenCalledTimes(1); expect(second).toHaveBeenCalledTimes(1);
  const once = mount(Toast, { title: 'Saved', onCloseOnce: close }); once.root.querySelector('button')!.click(); once.root.querySelector('button')!.click(); expect(close).toHaveBeenCalledTimes(1);
  const tree = mount(TreeView, { nodes: [{ id: 'one', label: 'One' }], onSelectOnce: selected });
  const item = tree.root.querySelector('[role=treeitem]')!; expect(item.getAttribute('tabindex')).toBe('0'); item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); expect(selected).toHaveBeenCalledExactlyOnceWith('one');
});

const editorMessages = { editorLabel: 'Editor', placeholder: 'Write', preservedBlockLabel: 'Preserved {kind}', externalConflictLabel: 'Conflict' };
it('should await the pending full-profile mount, edit one paragraph and omit only the synthetic trailing paragraph in native Vapor', async () => {
  const input = 'First\n\nHard  \nbreak\n\n- item';
  const composer = mount(ComposerEditor, { value: input, profile: 'full', messages: editorMessages });
  expect(composer.vm.readiness().ready).toBe(false);
  const capture = composer.vm.captureComposer();
  expect((await capture).text).toBe(input);
  const core = createdCores.at(-1)!;
  const blocks = core.getDocument().blocks;
  expect(blocks.at(-1)).toMatchObject({ kind: 'paragraph', segments: [] });
  const doc = core.view.state.doc;
  expect(doc.child(doc.childCount - 2).type.name).toBe('bulletList');
  core.typeText(blocks[0].paragraphId, '!');
  expect((await composer.vm.captureComposer()).text).toBe('First!\n\nHard  \nbreak\n\n- item');
  // Once typed, the trailing paragraph becomes real content and is retained.
  core.typeText(blocks.at(-1)!.paragraphId, 'Tail');
  expect((await composer.vm.captureComposer()).text).toBe('First!\n\nHard  \nbreak\n\n- item\n\nTail');
});

for (const component of [Modal, Drawer]) {
  it(`should initialize and clean up an initially open ${component.name} in native Vapor`, async () => {
    document.body.style.overflow = 'auto';
    const onClose = vi.fn(), view = mount(component, { open: true, onClose, 'aria-label': 'Consumer title' });
    expect(document.body.style.overflow).toBe('hidden');
    expect(view.root.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('Consumer title');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    apps.pop()!.unmount();
    expect(document.body.style.overflow).toBe('auto');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    document.body.style.overflow = '';
    const labeled = mount(component, { open: true, 'aria-labelledby': 'consumer-heading' });
    const dialog = labeled.root.querySelector('[role=dialog]')!;
    expect(dialog.getAttribute('aria-labelledby')).toBe('consumer-heading');
    expect(dialog.hasAttribute('aria-label')).toBe(false);
  });
}
for (const profile of ['p0', 'full']) it(`should capture initialized ${profile} editors and intercept Enter before ProseMirror in native Vapor`, async () => {
  const onKeydown = vi.fn(() => true), input = profile === 'full' ? 'First\n\nHard  \nbreak\n\n- item' : 'Draft';
  const composer = mount(ComposerEditor, { value: input, profile, messages: editorMessages, onKeydown, class: 'custom', id: 'discard', role: 'textbox' });
  expect((await composer.vm.captureComposer()).text).toBe(input);
  const native = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); composer.root.querySelector('.ProseMirror')!.dispatchEvent(native);
  expect(onKeydown).toHaveBeenCalledTimes(1); expect(onKeydown.mock.calls[0][0]).not.toBeInstanceOf(KeyboardEvent); expect(native.defaultPrevented).toBe(true); expect((await composer.vm.captureComposer()).text).toBe(input);
  expect(composer.root.querySelector('#discard')).toBeNull(); expect(composer.root.querySelectorAll('[role=textbox]')).toHaveLength(1);
  const value = profile === 'full' ? parseFullMarkdown('Draft', () => 'p:1').document : { format: 'focus.markdown.p0@1', blocks: [{ paragraphId: 'p:1', kind: 'paragraph', text: 'Draft' }] };
  const editor = mount(RichTextEditor, { value, profile, messages: editorMessages, id: 'discard', role: 'textbox', class: 'custom' });
  const block = (await editor.vm.captureDocument()).document.blocks[0];
  expect(block.text ?? block.segments?.map((segment: { text?: string }) => segment.text ?? '').join('')).toBe('Draft'); expect(editor.root.querySelectorAll('[role=textbox]')).toHaveLength(1);
});

it('should execute published Vapor card, zone, icon and legend modules and emit once', async () => {
  const onSelect = vi.fn();
  const card = mount(DiagramCard, { entityId: 'one', title: 'One', body: [], onSelect });
  card.root.querySelector('.st-diagramCard')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(onSelect).toHaveBeenCalledExactlyOnceWith({ entityId: 'one' });
  const onDiagnostic = vi.fn();
  mount(DiagramZone, { entityId: 'zone', title: 'Zone', collapsed: true, icon: 'unmapped', onDiagnostic });
  await nextTick();
  // The missing-glyph diagnostic accompanies the zone-specific diagnostic.
  expect(onDiagnostic.mock.calls).toEqual([
    [{ code: 'card-icon-missing', slot: 'icon', entityId: 'zone', neededPx: 1, allocatedPx: 0 }],
    [{ code: 'zone-icon-unknown', slot: 'icon', entityId: 'zone', neededPx: 1, allocatedPx: 0 }],
  ]);
  const icon = mount(DiagramIcon, { name: DIAGRAM_GLYPH_NAMES[0] }); expect(icon.root.querySelector('svg')).not.toBeNull();
  const legend = mount(GraphLegend, { entries: [{ label: 'Nodes', shape: 'star' }] }); expect(legend.root.textContent).toContain('Nodes');
});

it('should execute published Vapor graph modules with native wheel and frame teardown', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const onSelect = vi.fn(), onOpenEntity = vi.fn(), onNodeHover = vi.fn(), onEdgeHover = vi.fn();
  const graph = mount(ForceGraph, { label: 'Graph', nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ source: 'a', target: 'b' }], iterations: 1, onSelect, onOpenEntity, onNodeHover, onEdgeHover });
  const dot = graph.root.querySelector('.st-forceGraph__dot')!;
  dot.dispatchEvent(new MouseEvent('click', { bubbles: true })); expect(onSelect).toHaveBeenCalledTimes(1);
  dot.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); expect(onOpenEntity).toHaveBeenCalledTimes(1);
  dot.dispatchEvent(new FocusEvent('focus')); expect(onNodeHover).toHaveBeenCalledTimes(1);
  graph.root.querySelector('.st-forceGraph__edgeHit')!.dispatchEvent(new MouseEvent('mouseenter')); expect(onEdgeHover).toHaveBeenCalledTimes(1);
  const svg = graph.root.querySelector('svg')!;
  vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 480, height: 360 } as DOMRect);
  const wheel = new WheelEvent('wheel', { cancelable: true, deltaY: -1 }); svg.dispatchEvent(wheel);
  await nextTick(); expect(wheel.defaultPrevented).toBe(true); expect(graph.root.querySelector('.st-forceGraph__resetBtn')).not.toBeNull();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const frames = new Set<number>(); let sequence = 0;
  vi.stubGlobal('requestAnimationFrame', () => { frames.add(++sequence); return sequence; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  const canvas = mount(GraphCanvas, { label: 'Canvas', graph: { nodeIds: [], positions: new Float32Array(), edges: new Uint32Array() }, styles: {} });
  expect(canvas.root.querySelector('canvas')?.getAttribute('aria-label')).toBe('Canvas');
  expect(typeof canvas.vm.invalidateGraph).toBe('function'); expect(frames.size).toBe(1);
  apps.at(-1)!.unmount(); apps.pop(); expect(frames.size).toBe(0);
});

it('should preserve exposed scene camera and BPMN readiness in published Vapor modules', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const scene = mount(DiagramSceneFigure, {
    document: { documentId: 'document:runtime', schemaVersion: CURRENT_SCHEMA_VERSION, revision: 1, profileRefs: ['generic@2'], typeDefinitions: {}, entities: {}, relations: {}, ports: {}, resources: {}, extensions: [] },
    presentation: { contractPin: DIAGRAM_PRESENTATION_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
    registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
  });
  expect(typeof scene.vm.setZoom).toBe('function'); scene.vm.setZoom(1); expect(scene.vm.getCamera().zoom).toBeGreaterThan(0);
  let finish!: () => void;
  const ready = new Promise<void>(resolve => { finish = resolve; });
  engine.create.mockReturnValue({ ready, destroy: engine.destroy, getDiagnostics: () => [] });
  const envelope = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../elements/tests/fixtures/bpmn-order-process.json'), 'utf8'));
  const bpmn = mount(BpmnCanvas, { envelope }); const terminal = vi.fn(); void bpmn.vm.ready.then(terminal);
  await vi.waitFor(() => expect(engine.create).toHaveBeenCalledTimes(1));
  expect(bpmn.vm.state).toBe('rendering'); expect(terminal).not.toHaveBeenCalled();
  finish(); await vi.waitFor(() => expect(bpmn.vm.state).toBe('rendered'));
  expect(terminal).toHaveBeenCalledTimes(1);
});

it('should preserve numbered flow navigation through the published Vapor scene entry', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const fixture = flowFixture(2), onStepChange = vi.fn();
  const scene = mount(DiagramSceneFigure, {
    document: fixture.document, registry: fixture.options.registry,
    bindings: fixture.options.bindings, presentation: fixture.presentation,
    measureLines: flowMeasure, onStepChange,
  });
  await nextTick();
  expect(scene.root.querySelectorAll('[data-flow-badge]')).toHaveLength(2);
  const next = [...scene.root.querySelectorAll('button')].find(button => button.textContent === 'Next step')!;
  next.click(); await nextTick();
  expect(onStepChange).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ relation: 'relation:z' }));
  scene.vm.setZoom(1); expect(scene.vm.getCamera().zoom).toBeGreaterThan(0);
  expect(typeof scene.vm.toggleViewAll).toBe('function');
  expect(typeof scene.vm.toggleFullscreen).toBe('function');
  const viewAllBtn = scene.root.querySelector<HTMLButtonElement>('.st-diagramSceneFigure-viewAll')!;
  const fullscreenBtn = scene.root.querySelector<HTMLButtonElement>('.st-diagramSceneFigure-fullscreen')!;
  expect(viewAllBtn.getAttribute('aria-pressed')).toBe('false');
  expect(fullscreenBtn.getAttribute('aria-pressed')).toBe('false');
  viewAllBtn.click(); await nextTick();
  expect(viewAllBtn.getAttribute('aria-pressed')).toBe('true');
  expect(scene.root.querySelector('figure')?.getAttribute('data-view-all')).toBe('true');
  fullscreenBtn.click(); await nextTick(); await nextTick();
  expect(fullscreenBtn.getAttribute('aria-pressed')).toBe('true');
  expect(scene.root.querySelector('figure')?.getAttribute('data-fullscreen')).toBe('fallback');
  viewAllBtn.click(); await nextTick(); await nextTick();
  expect(viewAllBtn.getAttribute('aria-pressed')).toBe('false');
  expect(fullscreenBtn.getAttribute('aria-pressed')).toBe('false');
  expect(scene.root.querySelector('figure')?.getAttribute('data-view-all')).toBeNull();
  expect(scene.root.querySelector('figure')?.getAttribute('data-fullscreen')).toBeNull();
});

it('should render DE-2 connectors, right-anchored link legend, and live fold/unfold updates in native Vapor', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const document = {
    documentId: 'document:vapor-de2-connectors',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 1,
    profileRefs: ['generic@2'],
    typeDefinitions: {},
    entities: {
      'entity:zone': { id: 'entity:zone', profile: 'generic@2', type: 'container', attributes: { name: { kind: 'text', value: 'Core' } } },
      'entity:a': { id: 'entity:a', profile: 'generic@2', type: 'node', attributes: { name: { kind: 'text', value: 'Alpha' } } },
      'entity:b': { id: 'entity:b', profile: 'generic@2', type: 'node', attributes: { name: { kind: 'text', value: 'Beta' } } },
      'entity:ext': { id: 'entity:ext', profile: 'generic@2', type: 'node', attributes: { name: { kind: 'text', value: 'External' } } },
    },
    relations: {
      'relation:c.a': { id: 'relation:c.a', profile: 'generic@2', type: 'contains', endpoints: [{ role: 'parent', target: 'entity:zone' }, { role: 'child', target: 'entity:a' }], attributes: {} },
      'relation:c.b': { id: 'relation:c.b', profile: 'generic@2', type: 'contains', endpoints: [{ role: 'parent', target: 'entity:zone' }, { role: 'child', target: 'entity:b' }], attributes: {} },
      'relation:r-emph': { id: 'relation:r-emph', profile: 'generic@2', type: 'link', endpoints: [{ role: 'source', target: 'entity:a' }, { role: 'target', target: 'entity:b' }], attributes: { label: { kind: 'text', value: 'critical' } } },
      'relation:r-dashed': { id: 'relation:r-dashed', profile: 'generic@2', type: 'link', endpoints: [{ role: 'source', target: 'entity:a' }, { role: 'target', target: 'entity:ext' }], attributes: { label: { kind: 'text', value: 'proposed' } } },
      'relation:r-dotted': { id: 'relation:r-dotted', profile: 'generic@2', type: 'link', endpoints: [{ role: 'source', target: 'entity:b' }, { role: 'target', target: 'entity:ext' }], attributes: { label: { kind: 'text', value: 'audit' } } },
    },
    ports: {},
    resources: {},
    extensions: [],
  };
  const presentation = {
    contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
    entities: {
      'occurrence:e.zone': { form: 'container', anatomy: 'v2', text: { title: 'Core', subtitle: 'Zone' } },
      'occurrence:e.a': { form: 'card', anatomy: 'v2', text: { title: 'Alpha', body: 'A' } },
      'occurrence:e.b': { form: 'card', anatomy: 'v2', text: { title: 'Beta', body: 'B' } },
      'occurrence:e.ext': { form: 'card', anatomy: 'v2', text: { title: 'External', body: 'Peer' } },
    },
    relations: {
      'relation:r-emph': { strokeStyle: 'solid', arrowhead: 'none', emphasis: 'emphasis' },
      'relation:r-dashed': { strokeStyle: 'dashed', arrowhead: 'arrow' },
      'relation:r-dotted': { strokeStyle: 'dotted', arrowhead: 'arrow' },
    },
    legends: {},
    categoryTokens: [],
  };
  const scene = mount(DiagramSceneFigure, {
    document,
    presentation,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    measureLines: flowMeasure,
  });
  await nextTick();
  expect(scene.root.querySelectorAll('polyline[data-scene-edge]')).toHaveLength(0);
  expect(scene.root.querySelectorAll('path[data-scene-edge]')).toHaveLength(3);
  expect(scene.root.querySelector('[data-scene-edge="occurrence:r.r-emph"]')?.getAttribute('data-edge-emphasis')).toBe('emphasis');
  expect(scene.root.querySelector('[data-scene-edge="occurrence:r.r-emph"]')?.getAttribute('marker-end')).toBeNull();
  expect(scene.root.querySelector('[data-scene-edge="occurrence:r.r-dashed"]')?.getAttribute('stroke-dasharray')).toBe('8 6');
  expect(scene.root.querySelector('[data-scene-edge="occurrence:r.r-dotted"]')?.getAttribute('stroke-dasharray')).toBe('2 5');

  const legendStyles = () => [...scene.root.querySelectorAll('[data-scene-legend] [data-legend-style]')].map(el => el.getAttribute('data-legend-style'));
  expect(scene.root.querySelector('[data-scene-legend]')?.getAttribute('data-legend-anchor')).toBe('right');
  expect(legendStyles()).toEqual(['solid:none:emphasis', 'dashed:arrow:default', 'dotted:arrow:default']);

  // Fold the zone: internal emphasis edge hides, dashed + dotted lifted edges stay separate and legend updates.
  scene.root.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')!.click();
  await nextTick();
  expect(scene.root.querySelectorAll('path[data-scene-edge]')).toHaveLength(2);
  expect(legendStyles()).toEqual(['dashed:arrow:default', 'dotted:arrow:default']);

  // Unfold restores all 3 edges and the 3-style legend.
  scene.root.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')!.click();
  await nextTick();
  expect(scene.root.querySelectorAll('path[data-scene-edge]')).toHaveLength(3);
  expect(legendStyles()).toEqual(['solid:none:emphasis', 'dashed:arrow:default', 'dotted:arrow:default']);
});

it('should match renderSceneSvg and fold/unfold inner and outer zones live on the E1 projected chain in native Vapor (REQ-R7-19, REQ-R7-26)', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} takeRecords() { return []; } });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('innerHeight', PROJECTED_CHAIN_WINDOW_HEIGHT);
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => PROJECTED_CHAIN_TARGET_WIDTH,
  });
  try {
    await runProjectedChainFoldContract(
      (props) => {
        const view = mount(DiagramSceneFigure, { ...props });
        return { container: view.root };
      },
      nextTick,
      'Vue Vapor',
    );
  } finally {
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  }
});

it('should render process@1 simple boxes, lanes, dashed retry edges, and step table fallback in native Vapor', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const document = {
    documentId: 'document:vapor-process',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 0,
    profileRefs: ['process@1'],
    typeDefinitions: {},
    entities: {
      'entity:l1': { id: 'entity:l1', profile: 'process@1', type: 'lane', attributes: { name: { kind: 'text', value: 'Intake' } } },
      'entity:s1': { id: 'entity:s1', profile: 'process@1', type: 'step', attributes: { name: { kind: 'text', value: 'Start' }, kind: { kind: 'enum', value: 'start' } } },
      'entity:s2': { id: 'entity:s2', profile: 'process@1', type: 'step', attributes: { name: { kind: 'text', value: 'Review' }, kind: { kind: 'enum', value: 'decision' } } },
      'entity:s3': { id: 'entity:s3', profile: 'process@1', type: 'step', attributes: { name: { kind: 'text', value: 'Done' }, kind: { kind: 'enum', value: 'end' } } },
    },
    relations: {
      'relation:l1.s1': { id: 'relation:l1.s1', profile: 'process@1', type: 'inLane', endpoints: [{ role: 'lane', target: 'entity:l1' }, { role: 'step', target: 'entity:s1' }], attributes: {} },
      'relation:s1.s2': { id: 'relation:s1.s2', profile: 'process@1', type: 'transition', endpoints: [{ role: 'source', target: 'entity:s1' }, { role: 'target', target: 'entity:s2' }], attributes: { label: { kind: 'text', value: 'Submit' } } },
      'relation:s2.s1': { id: 'relation:s2.s1', profile: 'process@1', type: 'transition', endpoints: [{ role: 'source', target: 'entity:s2' }, { role: 'target', target: 'entity:s1' }], attributes: { label: { kind: 'text', value: 'Retry' }, kind: { kind: 'enum', value: 'retry' } } },
      'relation:s2.s3': { id: 'relation:s2.s3', profile: 'process@1', type: 'transition', endpoints: [{ role: 'source', target: 'entity:s2' }, { role: 'target', target: 'entity:s3' }], attributes: {} },
    },
    ports: {},
    resources: {},
    extensions: [],
  };
  const scene = mount(DiagramSceneFigure, {
    document,
    presentation: { contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN }, entities: {}, legends: {}, categoryTokens: [] },
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    measureLines: flowMeasure,
  });
  await nextTick();
  expect(scene.root.querySelector('figure')?.getAttribute('data-zoom')).toBe('1');
  expect(scene.root.querySelector('figure')?.getAttribute('data-zoom-readout')).toBe('100');
  expect(scene.root.querySelectorAll('[data-scene-kind="process"]')).toHaveLength(4);
  expect(scene.root.querySelectorAll('.st-diagramProcessBox')).toHaveLength(3);
  expect(scene.root.querySelectorAll('.st-diagramProcessLane')).toHaveLength(1);
  expect(scene.root.querySelector('[data-edge-stroke="dashed"]')).not.toBeNull();
  expect(scene.root.querySelectorAll('.st-diagramProcess-fallback details.st-diagramProcessTable tbody tr')).toHaveLength(3);
});

function loadArchimateSparxFixture(name: string) {
  const raw = JSON.parse(readFileSync(resolve(import.meta.dirname, `../../diagram-canvas/tests/fixtures/archimate-sparx/${name}.scene.json`), 'utf8')) as {
    title: string;
    scene: { extensions: { namespace: string; source: string }[] } & Record<string, unknown>;
  };
  const presExt = raw.scene.extensions.find((ext) => ext.namespace === 'sentropic:diagram-presentation');
  const parsed = presExt ? JSON.parse(presExt.source) as { entities?: Record<string, { text?: Record<string, unknown> }> } : {};
  const relations = (raw.scene['relations'] ?? {}) as Record<string, { type: string; endpoints: { role: string; target: string }[] }>;
  const parents = new Set(
    Object.values(relations)
      .filter((rel) => rel.type === 'groupingContainment')
      .map((rel) => rel.endpoints.find((ep) => ep.role === 'parent')?.target)
      .filter((id): id is string => id !== undefined),
  );
  const entities = Object.fromEntries(
    Object.entries(parsed.entities ?? {}).map(([entityId, cfg]) => [
      entityId.replace(/^entity:/, 'occurrence:e.'),
      { form: parents.has(entityId) ? 'container' : 'card', anatomy: 'v2', text: cfg.text ?? {} },
    ]),
  );
  return {
    title: raw.title,
    document: raw.scene,
    presentation: { contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN }, entities, legends: {}, categoryTokens: [] },
  };
}

it('should render Sparx archimate@2 nodes, shared relation heads, reactive scene updates, and live button folding in native Vapor', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const loadFixture = loadArchimateSparxFixture;
  const org = loadFixture('organization');
  const cross = loadFixture('cross-layer-relationships');

  const onFoldChange = vi.fn();
  const onSelect = vi.fn();
  const root = document.createElement('div');
  document.body.append(root);
  const currentDoc = shallowRef(org.document);
  const currentPres = shallowRef(org.presentation);
  const app = createVaporApp(DiagramSceneFigure, {
    document: () => currentDoc.value,
    presentation: () => currentPres.value,
    registry: () => shippedSceneRegistry,
    bindings: () => shippedSceneBindings,
    targetWidth: () => 1280,
    onFoldChange: () => onFoldChange,
    onSelect: () => onSelect,
  });
  apps.push(app);
  const vm = app.mount(root) as unknown as { getCamera: () => { maxZoom: number; minZoom: number; zoom: number } };
  await nextTick();

  // Initial organization scene: Sparx zones + cards in real SVG namespace, no generic cards.
  expect(root.querySelectorAll('[data-archimate-type]').length).toBeGreaterThan(0);
  expect(root.querySelectorAll('.st-diagramCard, .st-diagramZone, [data-diagram-icon]')).toHaveLength(0);
  for (const el of root.querySelectorAll('[data-archimate-type]')) {
    expect(el.namespaceURI).toBe(SVG_NS);
  }
  expect(vm.getCamera().maxZoom).toBeCloseTo(ARCHIMATE_MAX_DISPLAY_SCALE, 6);

  // Fold the first zone via its ghost toggle and verify live relayout + single foldChange.
  const toggle = root.querySelector<HTMLButtonElement>('.st-diagramArchimate-toggle')!;
  expect(toggle).not.toBeNull();
  const paintedTab = toggle.closest('[data-scene-occurrence]')!.querySelector('[data-archimate-tab]')!.getAttribute('data-archimate-tab');
  expect(paintedTab).toMatch(/^\d+x\d+$/);
  expect(toggle.matches('button.st-iconButton--sm.st-iconButton--ghost')).toBe(true);
  expect(toggle.querySelector('.lucide-minus')).not.toBeNull();
  const expandedCount = root.querySelectorAll('[data-archimate-zone="expanded"]').length;
  toggle.click();
  await nextTick();
  expect(onFoldChange).toHaveBeenCalledTimes(1);
  expect(root.querySelectorAll('[data-archimate-zone="collapsed"]').length).toBe(1);
  expect(root.querySelectorAll('[data-archimate-zone="expanded"]').length).toBeLessThan(expandedCount);

  // Folding the sole parent hides every child. Reopen before selecting one.
  expect(root.querySelector('[data-scene-kind="card"]')).toBeNull();
  const collapsedToggle = root.querySelector<HTMLButtonElement>('.st-diagramArchimate-toggle[aria-expanded="false"]')!;
  expect(collapsedToggle.querySelector('.lucide-plus')).not.toBeNull();
  expect(collapsedToggle.style.left).toBe('8px');
  collapsedToggle.click();
  await nextTick();
  expect(onFoldChange).toHaveBeenCalledTimes(2);
  expect(root.querySelectorAll('[data-archimate-zone="collapsed"]').length).toBe(0);

  // Selection on a card emits once.
  root.querySelector<HTMLElement>('[data-scene-kind="card"] .st-diagramArchimate-svg')!.click();
  await nextTick();
  expect(onSelect).toHaveBeenCalledTimes(1);

  // Reactive scene switch to cross-layer-relationships renders shafts + shared head layer in SVG namespace.
  currentDoc.value = cross.document;
  currentPres.value = cross.presentation;
  await nextTick();
  await nextTick();
  expect(root.querySelectorAll('[data-archimate-relation]').length).toBeGreaterThan(0);
  expect(root.querySelectorAll('[data-archimate-head]').length).toBeGreaterThan(0);
  expect(root.querySelectorAll('[data-archimate-live-heads]').length).toBe(1);
  for (const el of root.querySelectorAll('[data-archimate-relation], [data-archimate-head]')) {
    expect(el.namespaceURI).toBe(SVG_NS);
  }
  expect(root.querySelectorAll('[data-connector-part="head"]')).toHaveLength(0);
});

it('should render Sparx archimate@2 notation and live button folding in native Vapor through the numbered host (explicit flows: {})', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const org = loadArchimateSparxFixture('organization');
  const cross = loadArchimateSparxFixture('cross-layer-relationships');

  // Explicit `flows: {}` routes the published Vapor entry to the numbered
  // host (DiagramNumberedScene), unlike the standard-host case above.
  const onFoldChange = vi.fn();
  const onSelect = vi.fn();
  const root = document.createElement('div');
  document.body.append(root);
  const currentDoc = shallowRef(org.document);
  const currentPres = shallowRef(org.presentation);
  const app = createVaporApp(DiagramSceneFigure, {
    document: () => currentDoc.value,
    presentation: () => currentPres.value,
    registry: () => shippedSceneRegistry,
    bindings: () => shippedSceneBindings,
    flows: {},
    targetWidth: () => 1280,
    onFoldChange: () => onFoldChange,
    onSelect: () => onSelect,
  });
  apps.push(app);
  const vm = app.mount(root) as unknown as { getCamera: () => { maxZoom: number; minZoom: number; zoom: number } };
  await nextTick();

  // Sparx notation in the numbered host: SVG-namespace zones/cards, no generic cards.
  expect(root.querySelectorAll('[data-archimate-type]').length).toBeGreaterThan(0);
  expect(root.querySelectorAll('.st-diagramCard, .st-diagramZone, [data-diagram-icon]')).toHaveLength(0);
  for (const el of root.querySelectorAll('[data-archimate-type]')) {
    expect(el.namespaceURI).toBe(SVG_NS);
  }
  expect(vm.getCamera().maxZoom).toBeCloseTo(ARCHIMATE_MAX_DISPLAY_SCALE, 6);

  // Fold then unfold the first zone through its ghost toggle.
  const toggle = root.querySelector<HTMLButtonElement>('.st-diagramArchimate-toggle')!;
  expect(toggle).not.toBeNull();
  const occurrence = toggle.closest('[data-scene-occurrence]')!.getAttribute('data-scene-occurrence');
  const expandedCount = root.querySelectorAll('[data-archimate-zone="expanded"]').length;
  toggle.click();
  await nextTick();
  expect(onFoldChange).toHaveBeenCalledTimes(1);
  expect(onFoldChange.mock.calls[0]![1]).toEqual({ occurrence, collapsed: true });
  expect(root.querySelectorAll('[data-archimate-zone="collapsed"]').length).toBe(1);
  expect(root.querySelectorAll('[data-archimate-zone="expanded"]').length).toBeLessThan(expandedCount);

  const collapsedToggle = root.querySelector<HTMLButtonElement>('.st-diagramArchimate-toggle[aria-expanded="false"]')!;
  expect(collapsedToggle.querySelector('.lucide-plus')).not.toBeNull();
  expect(root.querySelector('[data-archimate-zone="collapsed"][data-archimate-card]')).not.toBeNull();
  collapsedToggle.click();
  await nextTick();
  expect(onFoldChange).toHaveBeenCalledTimes(2);
  expect(onFoldChange.mock.calls[1]![1]).toEqual({ occurrence, collapsed: false });
  expect(root.querySelectorAll('[data-archimate-zone="collapsed"]').length).toBe(0);

  // Selection on a card emits exactly once in the numbered host.
  root.querySelector<HTMLElement>('[data-scene-kind="card"] .st-diagramArchimate-svg')!.click();
  await nextTick();
  expect(onSelect).toHaveBeenCalledTimes(1);

  // Reactive switch renders shafts + the single shared head layer, no generic heads.
  currentDoc.value = cross.document;
  currentPres.value = cross.presentation;
  await nextTick();
  await nextTick();
  expect(root.querySelectorAll('[data-archimate-relation]').length).toBeGreaterThan(0);
  expect(root.querySelectorAll('[data-archimate-head]').length).toBeGreaterThan(0);
  expect(root.querySelectorAll('[data-archimate-live-heads]').length).toBe(1);
  for (const el of root.querySelectorAll('[data-archimate-relation], [data-archimate-head]')) {
    expect(el.namespaceURI).toBe(SVG_NS);
  }
  expect(root.querySelectorAll('[data-connector-part="head"]')).toHaveLength(0);
});
