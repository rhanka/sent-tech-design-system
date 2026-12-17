/**
 * A synthetic Ontology Explorer source: 40 entities, three lineage lanes, four
 * ERD frames, provenance refs with both allowed and refused href schemes, and a
 * few dangling neighbour references.
 *
 * It is hand-built from index arithmetic — no `Math.random`, no client data —
 * so every test that reads it is deterministic on every runtime.
 */
import type {
  ExplorerLinkRef,
  ExplorerSourceDocument,
  ExplorerSourceEntity,
  ExplorerSourceGroup
} from '../src/presentation/ontologyTypes.js';

export const ONTOLOGY_FIXTURE_ENTITY_COUNT = 40;

const LANES: readonly { readonly id: string; readonly label: string; readonly bands: readonly { readonly id: string; readonly label: string; readonly from: number; readonly to: number }[] }[] = [
  {
    id: 'lane-ingestion',
    label: 'Ingestion',
    bands: [
      { id: 'band-sources', label: 'Sources', from: 1, to: 8 },
      { id: 'band-raw', label: 'Raw layer', from: 9, to: 14 }
    ]
  },
  {
    id: 'lane-transformation',
    label: 'Transformation',
    bands: [
      { id: 'band-staging', label: 'Staging', from: 15, to: 24 },
      { id: 'band-rules', label: 'Business rules', from: 25, to: 31 }
    ]
  },
  {
    id: 'lane-diffusion',
    label: 'Diffusion',
    bands: [{ id: 'band-products', label: 'Exposed products', from: 32, to: 40 }]
  }
];

const FRAMES: readonly { readonly id: string; readonly label: string; readonly from: number; readonly to: number }[] = [
  { id: 'frame-ordering', label: 'Ordering', from: 1, to: 12 },
  { id: 'frame-billing', label: 'Billing', from: 13, to: 22 },
  { id: 'frame-catalogue', label: 'Catalogue', from: 23, to: 33 },
  { id: 'frame-reference', label: 'Reference', from: 34, to: 40 }
];

const entityId = (index: number): string => `entity-${String(index).padStart(2, '0')}`;

/** A synthetic display label: a domain-shaped phrase, never an identifier. */
const entityLabel = (index: number): string =>
  ['Customer', 'Order', 'Invoice', 'Product', 'Address', 'Shipment', 'Contract', 'Region'][index % 8] +
  ' ' +
  ['profile', 'history', 'snapshot', 'ledger', 'registry', 'rollup'][Math.floor(index / 8) % 6] +
  ' ' +
  String(index).padStart(2, '0');

/**
 * Provenance refs of one entity. Index 3 carries TWO refused schemes
 * (`javascript:` and `data:`) so the scheme filter always has something to drop,
 * and every entity carries one allowed external link and one `#anchor`.
 */
const provenanceOf = (index: number): readonly ExplorerLinkRef[] => [
  { label: 'Source registry', href: `https://registry.test/objects/${index}` },
  {
    label: 'Index entry',
    href: '#index-entry',
    anchor: { label: '§4.2', href: '#section-4-2' }
  },
  ...(index === 3
    ? ([
        { label: 'Broken export', href: 'javascript:alert(1)' },
        { label: 'Pasted data', href: 'data:text/html,<b>x</b>' }
      ] as const)
    : [])
];

const entity = (index: number): ExplorerSourceEntity => ({
  id: entityId(index),
  label: entityLabel(index),
  kindLabel: index % 3 === 0 ? 'Concept' : index % 3 === 1 ? 'Data model' : 'Flow',
  detail: `Synthetic description of ${entityLabel(index)}.`,
  searchTerms: [`zone ${Math.ceil(index / 8)}`],
  properties: [
    { label: 'Domain', value: index % 2 === 0 ? 'Operations' : 'Finance' },
    { label: 'Owner', value: 'Data governance office' }
  ],
  provenance: provenanceOf(index),
  slideRefs:
    index % 4 === 0
      ? [{ label: 'Quarterly review, slide 12' }]
      : [{ label: 'Quarterly review, slide 12', href: '#slide-12' }],
  workbookRefs: index % 5 === 0 ? [{ label: 'Cost workbook, sheet 3' }] : [],
  neighbours:
    index === ONTOLOGY_FIXTURE_ENTITY_COUNT
      ? [
          { entityId: entityId(1), label: 'stale label', direction: 'in' },
          { entityId: 'entity-missing', label: 'Dangling', direction: 'out' }
        ]
      : [{ entityId: entityId((index % ONTOLOGY_FIXTURE_ENTITY_COUNT) + 1), label: 'stale label', direction: 'out' }]
});

const group = (
  spec: { readonly id: string; readonly label: string; readonly from: number; readonly to: number },
  kind: 'band' | 'frame'
): ExplorerSourceGroup => ({
  id: spec.id,
  label: spec.label,
  kind,
  entities: Array.from({ length: spec.to - spec.from + 1 }, (_, offset) => entityId(spec.from + offset))
});

/** The fixture source document, rebuilt per call so a test can mutate its copy. */
export function ontologyFixtureDocument(): ExplorerSourceDocument {
  const entities: Record<string, ExplorerSourceEntity> = {};
  for (let index = 1; index <= ONTOLOGY_FIXTURE_ENTITY_COUNT; index += 1) entities[entityId(index)] = entity(index);
  return {
    entities,
    lineage: LANES.map((lane) => ({
      id: lane.id,
      label: lane.label,
      kind: 'lane',
      children: lane.bands.map((band) => group(band, 'band'))
    })),
    erd: FRAMES.map((frame) => group(frame, 'frame'))
  };
}

/** Ids of the fixture's entities, in document order. */
export const ONTOLOGY_FIXTURE_IDS: readonly string[] = Array.from(
  { length: ONTOLOGY_FIXTURE_ENTITY_COUNT },
  (_, offset) => entityId(offset + 1)
);
