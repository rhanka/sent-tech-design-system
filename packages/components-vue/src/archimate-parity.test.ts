// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { mount } from '@vue/test-utils';
import { createSSRApp, h, computed, nextTick, ref, shallowRef } from 'vue';
import { renderToString } from "@vue/server-renderer";
import { render, cleanup } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ARCHIMATE_MAX_DISPLAY_SCALE,
  ARCHIMATE_MIN_READABLE_SCALE,
  drawnLinks,
  LINK_STROKE,
  type LineMeasurer,
} from '@sentropic/diagram-canvas';
import { DEFAULT_SCENE_TARGET_WIDTH, shippedSceneBindings, shippedSceneRegistry, type SceneModel, type ScenePresentation } from '@sentropic/diagram-canvas/diagramSceneModel';
import {
  ARCHIMATE_CATALOGUE,
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  withFlowTypes,
  type Entity,
  type Relation,
  type SemanticDocument,
} from '../../diagram-core/dist/index.js';
import VueFigure from './DiagramSceneFigure.vue';
import SvelteFigure from '../../components-svelte/src/lib/DiagramSceneFigure.svelte';

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const ARCHIMATE_ROW = new Map(ARCHIMATE_CATALOGUE.map((row) => [row.id, row]));

function archiEntity(id: string, type: string, name: string): Entity {
  const row = ARCHIMATE_ROW.get(type);
  return {
    id: `entity:${id}` as Entity['id'],
    profile: 'archimate@2',
    type,
    attributes: {
      name: { kind: 'text', value: name },
      ...(row !== undefined && row.layer !== 'none' ? { layer: { kind: 'enum', value: row.layer } } : {}),
      ...(row !== undefined ? { aspect: { kind: 'enum', value: row.aspect } } : {}),
    },
  } as Entity;
}

function archiRelation(
  id: string,
  type: string,
  source: string,
  target: string,
  extra: Record<string, { kind: 'text'; value: string } | { kind: 'enum'; value: string } | { kind: 'boolean'; value: boolean }> = {},
): Relation {
  const isContainment = type === 'groupingContainment';
  return {
    id: `relation:${id}` as Relation['id'],
    profile: 'archimate@2',
    type,
    endpoints: [
      { role: isContainment ? 'parent' : 'source', target: `entity:${source}` as Entity['id'] },
      { role: isContainment ? 'child' : 'target', target: `entity:${target}` as Entity['id'] },
    ],
    attributes: extra,
  } as Relation;
}

function buildPureArchimateScene() {
  const document: SemanticDocument = {
    documentId: 'document:archimate-vue-unit' as SemanticDocument['documentId'],
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 0,
    profileRefs: ['archimate@2'],
    typeDefinitions: {},
    entities: {
      'entity:grp': archiEntity('grp', 'grouping', 'Application Layer'),
      'entity:app': archiEntity('app', 'application-component', 'Core CRM'),
      'entity:svc': archiEntity('svc', 'application-service', 'Customer Service'),
    },
    relations: {
      'relation:c1': archiRelation('c1', 'groupingContainment', 'grp', 'app'),
      'relation:c2': archiRelation('c2', 'groupingContainment', 'grp', 'svc'),
      'relation:r1': archiRelation('r1', 'realization', 'app', 'svc'),
    },
    ports: {},
    resources: {},
    extensions: [],
  };
  const presentation: ScenePresentation = {
    contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
    entities: {
      'occurrence:e.grp': { form: 'container', anatomy: 'v2', text: { kicker: 'GROUPING', title: 'Application Layer' } },
      'occurrence:e.app': { form: 'card', anatomy: 'v2', text: { kicker: 'APPLICATION COMPONENT', title: 'Core CRM' } },
      'occurrence:e.svc': { form: 'card', anatomy: 'v2', text: { kicker: 'APPLICATION SERVICE', title: 'Customer Service' } },
    },
    legends: {},
    categoryTokens: [],
  };
  return { document, presentation };
}

describe('ArchiMate Vue/Svelte parity and unit contracts', () => {
  it('keeps ArchiMate CSS selectors and rules in DiagramDrawing.vue aligned with Svelte without overriding the ghost button', () => {
    const styleOf = (path: string) => readFileSync(path, 'utf8').split('<style>')[1]!.split('</style>')[0]!;
    const rules = (css: string) =>
      css
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split('}')
        .map((r) => r.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .sort();
    const selectors = (list: readonly string[]) => list.flatMap((rule) => rule.split('{')[0]!.split(',').map((selector) => selector.trim())).filter((selector) => selector.startsWith('.st-diagramArchimate-')).sort();

    const svelteStyle = styleOf('../components-svelte/src/lib/DiagramDrawing.svelte');
    const svelteArchimateRules = rules(svelteStyle).filter((rule) => rule.startsWith('.st-diagramArchimate-'));
    const vueArchimateRules = rules(styleOf('src/DiagramDrawing.vue'));

    expect(selectors(vueArchimateRules)).toEqual(['.st-diagramArchimate-svg', '.st-diagramArchimate-svg svg']);
    expect(vueArchimateRules).toEqual(svelteArchimateRules);
    // The shared ghost button owns focus and hover in both hosts.
  });

  it('applies ArchiMate camera scale bounds to pure ArchiMate scenes in both Vue hosts, matching Svelte, and leaves mixed-profile camera defaults untouched', async () => {
    const { document: archiDoc, presentation: archiPres } = buildPureArchimateScene();
    const baseProps = {
      document: archiDoc,
      presentation: archiPres,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
    };

    const svelteCameras: { maxZoom: number; minZoom: number; fitZoom: number }[] = [];
    const svelteView = render(SvelteFigure, {
      ...baseProps,
      onCameraChange: (cam: { maxZoom: number; minZoom: number; fitZoom: number }) => svelteCameras.push(cam),
    });
    const vueStandard = mount(VueFigure, { props: baseProps, attachTo: document.body });
    const vueNumbered = mount(VueFigure, { props: { ...baseProps, flows: {} }, attachTo: document.body });
    try {
      await tick();
      await nextTick();
      const svelteCam = svelteCameras.at(-1)!;
      const stdCam = vueStandard.vm.getCamera();
      const numCam = vueNumbered.vm.getCamera();

      expect(stdCam.maxZoom).toBeCloseTo(ARCHIMATE_MAX_DISPLAY_SCALE, 6);
      expect(numCam.maxZoom).toBeCloseTo(ARCHIMATE_MAX_DISPLAY_SCALE, 6);
      expect(stdCam.maxZoom).toBeCloseTo(svelteCam.maxZoom, 6);
      expect(stdCam.minZoom).toBeCloseTo(svelteCam.minZoom, 6);
      expect(numCam.minZoom).toBeCloseTo(svelteCam.minZoom, 6);
      expect(stdCam.fitZoom).toBeLessThanOrEqual(ARCHIMATE_MAX_DISPLAY_SCALE + 1e-6);
      expect(stdCam.fitZoom).toBeGreaterThanOrEqual(ARCHIMATE_MIN_READABLE_SCALE - 1e-6);
    } finally {
      vueStandard.unmount();
      vueNumbered.unmount();
      svelteView.unmount();
    }

    // Mixed-profile document: ArchiMate node still gets Sparx card, generic node gets generic card,
    // and camera bounds must NOT apply pure-ArchiMate ARCHIMATE_MAX_DISPLAY_SCALE override.
    const mixedDoc: SemanticDocument = {
      documentId: 'document:mixed-profile' as SemanticDocument['documentId'],
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 0,
      profileRefs: ['archimate@2', 'generic@2'],
      typeDefinitions: {},
      entities: {
        'entity:app': archiEntity('app', 'application-component', 'Sparx App'),
        'entity:gen': {
          id: 'entity:gen' as Entity['id'],
          profile: 'generic@2',
          type: 'node',
          attributes: { name: { kind: 'text', value: 'Generic Node' } },
        } as Entity,
      },
      relations: {},
      ports: {},
      resources: {},
      extensions: [],
    };
    const mixedPres: ScenePresentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      entities: {
        'occurrence:e.app': { form: 'card', anatomy: 'v2', text: { kicker: 'APPLICATION COMPONENT', title: 'Sparx App' } },
        'occurrence:e.gen': { form: 'card', anatomy: 'v2', text: { title: 'Generic Node', body: 'Ordinary card' } },
      },
      legends: {},
      categoryTokens: [],
    };
    const mixedVue = mount(VueFigure, {
      props: {
        document: mixedDoc,
        presentation: mixedPres,
        registry: shippedSceneRegistry,
        bindings: shippedSceneBindings,
        targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
      },
      attachTo: document.body,
    });
    try {
      await nextTick();
      expect(mixedVue.element.querySelectorAll('[data-archimate-type="application-component"]')).toHaveLength(1);
      expect(mixedVue.element.querySelectorAll('.st-diagramCard')).toHaveLength(1);
      expect(mixedVue.vm.getCamera().maxZoom).not.toBeCloseTo(ARCHIMATE_MAX_DISPLAY_SCALE, 3);
    } finally {
      mixedVue.unmount();
    }
  });

  it('forwards custom measureLines to expanded ArchiMate zones so tabs follow custom line widths', async () => {
    const { document: archiDoc, presentation: archiPres } = buildPureArchimateScene();
    const wideCalls: string[] = [];
    const customMeasureLines: LineMeasurer = Object.assign(
      (request: Parameters<LineMeasurer>[0]) => {
        wideCalls.push(`${request.role}:${request.text}`);
        return { lines: [request.text], width: request.text.length * 14, height: 24, overflow: false };
      },
      { version: 'archimate-zone-measure-test' },
    );

    const view = mount(VueFigure, {
      props: {
        document: archiDoc,
        presentation: archiPres,
        registry: shippedSceneRegistry,
        bindings: shippedSceneBindings,
        measureLines: customMeasureLines,
        targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
      },
      attachTo: document.body,
    });
    try {
      await nextTick();
      const tabAttr = view.element.querySelector('[data-archimate-tab]')?.getAttribute('data-archimate-tab');
      const toggle = (view.element as Element).querySelector<HTMLElement>('.st-diagramArchimate-toggle')!;
      expect(tabAttr).toBeDefined();
      expect(toggle.matches('button.st-iconButton--sm.st-iconButton--ghost')).toBe(true);
      expect(toggle.querySelector('.lucide-minus')).not.toBeNull();
      // Wide 14px/char measurement widens the expanded zone tab beyond the default width.
      expect(parseFloat(tabAttr!)).toBeGreaterThan(220);
      expect(wideCalls.some((entry) => entry.includes('Application Layer'))).toBe(true);
    } finally {
      view.unmount();
    }
  });

  it('redraws ArchiMate shafts and heads when scene or corner radius changes and exports LINK_STROKE', () => {
    expect(LINK_STROKE).toBe('var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))');

    const scene = shallowRef<SceneModel | undefined>(undefined);
    const radius = ref(8);
    const drawn = computed(() => drawnLinks(scene.value ?? { edges: [] } as unknown as SceneModel, { radius: radius.value }));
    const hasArchimateEdges = computed(() => drawn.value.heads.length > 0);
    const shafts = computed(() => new Map([...drawn.value.shafts].map(([occurrence, { markup }]) => [occurrence, markup])));
    const heads = computed(() => drawn.value.heads.map(({ markup }) => markup).join(''));

    expect(hasArchimateEdges.value).toBe(false);
    expect(shafts.value.size).toBe(0);
    expect(heads.value).toBe('');

    const elbowEdge = {
      occurrence: 'occurrence:r.e1',
      relation: 'relation:e1',
      points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 120 }],
      r7: true,
      directed: false,
      arrows: [],
      archimate: { type: 'realization', style: { line: 'dotted', target: 'triangle' } },
    } as unknown as SceneModel['edges'][number];

    scene.value = { edges: [elbowEdge] } as unknown as SceneModel;
    expect(hasArchimateEdges.value).toBe(true);
    const shaftAt8 = shafts.value.get('occurrence:r.e1');
    const headsAt8 = heads.value;
    expect(shaftAt8).toContain(LINK_STROKE);
    expect(headsAt8).toContain('data-archimate-head="triangle"');

    radius.value = 20;
    const shaftAt20 = shafts.value.get('occurrence:r.e1');
    expect(shaftAt20).toBeDefined();
    expect(shaftAt20).not.toBe(shaftAt8);

    // Non-ArchiMate scene clears outputs.
    scene.value = {
      edges: [{ occurrence: 'occurrence:r.plain', points: [{ x: 0, y: 0 }, { x: 50, y: 0 }] }],
    } as unknown as SceneModel;
    expect(hasArchimateEdges.value).toBe(false);
    expect(shafts.value.size).toBe(0);
    expect(heads.value).toBe('');
  });

  it('never double-toggles an ArchiMate zone in DiagramNumberedScene when active flow-steps exist', async () => {
    const baseDoc = withFlowTypes({
      documentId: 'document:mixed-archi-flow' as SemanticDocument['documentId'],
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 1,
      profileRefs: ['archimate@2', 'generic@2'],
      typeDefinitions: {},
      entities: {
        'entity:grp': archiEntity('grp', 'grouping', 'Payments'),
        'entity:app': archiEntity('app', 'application-component', 'Billing'),
        'entity:ext': {
          id: 'entity:ext' as Entity['id'],
          profile: 'generic@2',
          type: 'node',
          attributes: { name: { kind: 'text', value: 'External' } },
        } as Entity,
        'entity:peer': {
          id: 'entity:peer' as Entity['id'],
          profile: 'generic@2',
          type: 'node',
          attributes: { name: { kind: 'text', value: 'Peer' } },
        } as Entity,
      },
      relations: {
        'relation:c1': archiRelation('c1', 'groupingContainment', 'grp', 'app'),
        'relation:f1': {
          id: 'relation:f1' as Relation['id'],
          profile: 'generic@2',
          type: 'flow-step',
          endpoints: [
            { role: 'source', target: 'entity:ext' as Entity['id'] },
            { role: 'target', target: 'entity:peer' as Entity['id'] },
          ],
          attributes: { step: { kind: 'quantity', value: 1, unit: 'unit' } },
        } as Relation,
      },
      ports: {},
      resources: {},
      extensions: [],
    }).document;

    const presentation: ScenePresentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      entities: {
        'occurrence:e.grp': { form: 'container', anatomy: 'v2', text: { kicker: 'GROUPING', title: 'Payments' } },
        'occurrence:e.app': { form: 'card', anatomy: 'v2', text: { kicker: 'APPLICATION COMPONENT', title: 'Billing' } },
        'occurrence:e.ext': { form: 'card', anatomy: 'v2', text: { title: 'External' } },
        'occurrence:e.peer': { form: 'card', anatomy: 'v2', text: { title: 'Peer' } },
      },
      legends: {},
      categoryTokens: [],
    };

    const onFoldChange = vi.fn();
    const onSelect = vi.fn();
    const view = mount(VueFigure, {
      props: {
        document: baseDoc,
        presentation,
        registry: shippedSceneRegistry,
        bindings: shippedSceneBindings,
        flows: {},
        onFoldChange,
        onSelect,
      },
      attachTo: document.body,
    });
    try {
      await nextTick();
      // Active flow navigator proves steps.length > 0, so captureClick is active!
      expect(view.element.querySelector('.st-diagramSceneFigure-flowNavigator')).not.toBeNull();
      const toggle = (view.element as Element).querySelector<HTMLButtonElement>('.st-diagramArchimate-toggle')!;
      expect(toggle).not.toBeNull();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');

      toggle.click();
      await nextTick();
      expect(onFoldChange).toHaveBeenCalledTimes(1);
      expect(onFoldChange.mock.calls[0]![1]).toEqual({ occurrence: 'occurrence:e.grp', collapsed: true });
      expect(onSelect).toHaveBeenCalledTimes(0);

      const collapsedToggle = (view.element as Element).querySelector<HTMLButtonElement>('.st-diagramArchimate-toggle')!;
      expect(collapsedToggle.getAttribute('aria-expanded')).toBe('false');
      expect(collapsedToggle.querySelector('.lucide-plus')).not.toBeNull();
      expect(view.element.querySelector('[data-archimate-zone="collapsed"][data-archimate-card]')).not.toBeNull();
      collapsedToggle.click();
      await nextTick();
      expect(onFoldChange).toHaveBeenCalledTimes(2);
      expect(onFoldChange.mock.calls[1]![1]).toEqual({ occurrence: 'occurrence:e.grp', collapsed: false });

      // Clicking the ArchiMate card emits selection exactly once.
      (view.element as Element).querySelector<HTMLElement>('[data-scene-occurrence="occurrence:e.app"] .st-diagramArchimate-svg')!.click();
      await nextTick();
      expect(onSelect).toHaveBeenCalledExactlyOnceWith({ entityId: 'entity:app' });
    } finally {
      view.unmount();
    }
  });
});

it("resolves the page language for automatic ArchiMate labels across Svelte and both Vue hosts", async () => {
  const { document: source, presentation } = buildPureArchimateScene();
  const props = {
    document: source,
    presentation: {
      ...presentation,
      entities: {
        ...presentation.entities,
        "occurrence:e.grp": { form: "container", anatomy: "v2", text: { title: "Application Layer" } },
        "occurrence:e.app": { form: "card", anatomy: "v2", text: { title: "Core CRM" } },
      },
    } satisfies ScenePresentation,
    registry: shippedSceneRegistry,
    bindings: shippedSceneBindings,
    labels: { fit: "Cadrage" },
  };
  const previous = document.documentElement.lang;
  document.documentElement.lang = "fr-CA";
  const svelteView = render(SvelteFigure, props);
  const vueStandard = mount(VueFigure, { props, attachTo: document.body });
  const vueNumbered = mount(VueFigure, { props: { ...props, flows: {} }, attachTo: document.body });
  try {
    await tick();
    await nextTick();
    const figures: readonly Element[] = [svelteView.container, vueStandard.element, vueNumbered.element];
    for (const figure of figures) {
      const kicker = (id: string) => Array.from(
        figure.querySelectorAll(`[data-scene-occurrence="occurrence:e.${id}"] [data-archimate-role="kicker"]`), (node) => node.textContent,
      ).join(" ");
      expect(figure.querySelector('[aria-label="Diagramme"]')).toBeTruthy();
      expect(figure.querySelector('[aria-label="Zoom avant"]')).toBeTruthy();
      expect(figure.textContent).toContain("Cadrage");
      expect(figure.textContent).toContain("Tout voir");
      expect(kicker("app")).toBe("COMPOSANT APPLICATIF");
      expect(kicker("svc")).toBe("APPLICATION SERVICE");
      expect(kicker("grp")).toBe("REGROUPEMENT");
      expect(figure.querySelector(".st-diagramSceneFigure-fallback")?.textContent).toContain("réalisation");
      expect(figure.textContent).toContain("Core CRM");
    }
    await svelteView.rerender({ ...props, locale: "en-GB" });
    await vueStandard.setProps({ locale: "en-GB" });
    await vueNumbered.setProps({ locale: "en-GB" });
    for (const figure of figures) {
      expect(figure.querySelector('[aria-label="Zoom in"]')).toBeTruthy();
      expect(figure.querySelector('[aria-label="Zoom avant"]')).toBeNull();
      expect(figure.querySelector(".st-diagramSceneFigure-fallback")?.textContent).toContain("Realization");
    }
    document.documentElement.lang = "";
    await svelteView.rerender({ ...props, locale: undefined });
    await vueStandard.setProps({ locale: undefined });
    await vueNumbered.setProps({ locale: undefined });
    await tick();
    await nextTick();
    for (const figure of figures) {
      expect(figure.querySelector(".st-diagramSceneFigure-fallback")?.textContent).toContain("realization");
    }
    document.documentElement.lang = "en-CA";
    await tick();
    await nextTick();
    for (const figure of figures) {
      expect(figure.querySelector(".st-diagramSceneFigure-fallback")?.textContent).toContain("Realization");
    }
  } finally {
    svelteView.unmount();
    vueStandard.unmount();
    vueNumbered.unmount();
    document.documentElement.lang = previous;
  }
});

it("hydrates Vue in the declared host language before reading the page lang", async () => {
  const props = { ...buildPureArchimateScene(), registry: shippedSceneRegistry, bindings: shippedSceneBindings, hostLocale: "fr_CA" };
  const makeApp = () => createSSRApp({ render: () => h(VueFigure, props) });
  const html = await renderToString(makeApp());
  expect(html).toContain('aria-label="Zoom avant"');
  const target = document.createElement("div");
  target.innerHTML = html;
  document.body.append(target);
  const zoom = target.querySelector('button[aria-label="Zoom avant"]');
  const app = makeApp();
  app.mount(target);
  try {
    expect(target.querySelector('button[aria-label="Zoom avant"]')).toBe(zoom);
    expect(target.querySelector("figure")?.lang).toBe("fr");
    await nextTick();
    expect(target.querySelector('button[aria-label="Zoom avant"]')).toBe(zoom);
  } finally {
    app.unmount();
    target.remove();
  }
});
