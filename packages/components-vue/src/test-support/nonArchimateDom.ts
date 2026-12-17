import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { DEFAULT_SCENE_TARGET_WIDTH, shippedSceneBindings, shippedSceneRegistry } from '@sentropic/diagram-canvas/diagramSceneModel';
import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  type SemanticDocument,
} from '../../../diagram-core/dist/index.js';
import VueFigure from '../DiagramSceneFigure.vue';
import { flowMeasure } from '../../../diagram-canvas/test-support/flowFixture.js';

// Non-ArchiMate fixtures: a linked generic@2 scene (zone + cards + r7 edges
// with heads and leader labels) and an edgeless two-card scene. Both mount in
// the standard host (no `flows` prop) and in the numbered host (explicit
// `flows: {}`), which is the pair of hosts PR #458 touched for archimate@2.
function linkedFixture() {
  const document = {
    documentId: 'document:non-archimate-linked',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 1,
    profileRefs: ['generic@2'],
    typeDefinitions: {},
    entities: {
      'entity:zone': { id: 'entity:zone', profile: 'generic@2', type: 'container', attributes: { name: { kind: 'text', value: 'Core' } } },
      'entity:a': { id: 'entity:a', profile: 'generic@2', type: 'node', attributes: { name: { kind: 'text', value: 'Alpha' } } },
      'entity:b': { id: 'entity:b', profile: 'generic@2', type: 'node', attributes: { name: { kind: 'text', value: 'Beta' } } },
    },
    relations: {
      'relation:c.a': { id: 'relation:c.a', profile: 'generic@2', type: 'contains', endpoints: [{ role: 'parent', target: 'entity:zone' }, { role: 'child', target: 'entity:a' }], attributes: {} },
      'relation:c.b': { id: 'relation:c.b', profile: 'generic@2', type: 'contains', endpoints: [{ role: 'parent', target: 'entity:zone' }, { role: 'child', target: 'entity:b' }], attributes: {} },
      'relation:r1': { id: 'relation:r1', profile: 'generic@2', type: 'link', endpoints: [{ role: 'source', target: 'entity:a' }, { role: 'target', target: 'entity:b' }], attributes: { label: { kind: 'text', value: 'related' } } },
      'relation:r2': { id: 'relation:r2', profile: 'generic@2', type: 'link', endpoints: [{ role: 'source', target: 'entity:a' }, { role: 'target', target: 'entity:zone' }], attributes: { label: { kind: 'text', value: 'escapes' } } },
    },
    ports: {},
    resources: {},
    extensions: [],
  } as unknown as SemanticDocument;
  const presentation = {
    contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
    entities: {
      'occurrence:e.zone': { form: 'container', anatomy: 'v2', text: { title: 'Core', subtitle: 'Zone' } },
      'occurrence:e.a': { form: 'card', anatomy: 'v2', text: { title: 'Alpha', body: 'A' } },
      'occurrence:e.b': { form: 'card', anatomy: 'v2', text: { title: 'Beta', body: 'B' } },
    },
    relations: {
      'relation:r1': { strokeStyle: 'solid', arrowhead: 'arrow' },
      'relation:r2': { strokeStyle: 'dashed', arrowhead: 'arrow' },
    },
    legends: {},
    categoryTokens: [],
  };
  return { document, presentation };
}

function emptyFixture() {
  const document = {
    documentId: 'document:non-archimate-empty',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 1,
    profileRefs: ['generic@2'],
    typeDefinitions: {},
    entities: {
      'entity:a': { id: 'entity:a', profile: 'generic@2', type: 'node', attributes: { name: { kind: 'text', value: 'Alpha' } } },
      'entity:b': { id: 'entity:b', profile: 'generic@2', type: 'node', attributes: { name: { kind: 'text', value: 'Beta' } } },
    },
    relations: {},
    ports: {},
    resources: {},
    extensions: [],
  } as unknown as SemanticDocument;
  const presentation = {
    contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
    entities: {
      'occurrence:e.a': { form: 'card', anatomy: 'v2', text: { title: 'Alpha', body: 'A' } },
      'occurrence:e.b': { form: 'card', anatomy: 'v2', text: { title: 'Beta', body: 'B' } },
    },
    relations: {},
    legends: {},
    categoryTokens: [],
  };
  return { document, presentation };
}

const FIXTURES = [
  ['linked', linkedFixture],
  ['empty', emptyFixture],
] as const;

/**
 * Serialise both hosts for every non-ArchiMate fixture, in a fixed mount
 * order (standard before numbered, fixture order above). The order is part
 * of the contract: Vue `useId` counters advance across mounts in a process,
 * so the committed baselines are only reproducible with this exact sequence.
 * Exported for the one-off baseline capture against 73c9cef21.
 */
export async function serializeNonArchimateHosts(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [name, build] of FIXTURES) {
    const { document, presentation } = build();
    const baseProps = {
      document,
      presentation,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      measureLines: flowMeasure,
      targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
    };
    const standard = mount(VueFigure, { props: baseProps, attachTo: document.body });
    await nextTick();
    await nextTick();
    out[`${name}-standard`] = standard.element.outerHTML;
    standard.unmount();
    const numbered = mount(VueFigure, { props: { ...baseProps, flows: {} }, attachTo: document.body });
    await nextTick();
    await nextTick();
    out[`${name}-numbered`] = numbered.element.outerHTML;
    numbered.unmount();
  }
  return out;
}
