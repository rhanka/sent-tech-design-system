/**
 * Synthetic congested fold-click scene, structure only (no client content):
 * 10 containers (4 root zones + 6 sub-zones), 60 cards, 39 links (29 numbered
 * flows with labels + 10 dashed structural links, no emphasis), matching the
 * density class of the reported live preset click: the "components" preset
 * opens 4 of the 10 containers (z2, z2a, z2b, z3) from the all-folded state.
 * The hints carry the authored root order the live DS scenes use.
 */
import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  occurrenceRef,
  relationRef,
  viewRef,
  type Entity,
  type EntityRef,
  type OccurrenceRef,
  type Relation,
  type RelationOccurrence,
  type SemanticDocument,
} from "@sentropic/diagram-core";

import type { LayoutHints } from "../../src/index.js";
import type { ScenePresentation, SceneView } from "../../src/presentation/diagramSceneModel.js";

const ROOTS = ["z1", "z2", "z3", "z4"] as const;
const SUBZONES: Readonly<Record<(typeof ROOTS)[number], readonly string[]>> = {
  z1: ["z1a", "z1b"],
  z2: ["z2a", "z2b"],
  z3: ["z3a"],
  z4: ["z4a"],
};
const CARDS_PER_SUBZONE = 10;

const entity = (id: string): EntityRef => entityRef(id);
const occurrence = (id: string): OccurrenceRef => occurrenceRef(id);

const containers: readonly string[] = [...ROOTS, ...ROOTS.flatMap((root) => SUBZONES[root])];
const subzones: readonly string[] = Object.values(SUBZONES).flat();
const cards: readonly string[] = subzones.flatMap(
  (sub) => Array.from({ length: CARDS_PER_SUBZONE }, (_, i) => `c-${sub}-${i + 1}`),
);
const cardZone: Readonly<Record<string, string>> = Object.fromEntries(
  cards.map((card) => [card, card.match(/^c-(z\w+)-\d+$/)![1]!]),
);

/** Fold sets of the two presets: all roots folded, then 4 containers open. */
export const FOLDED: readonly OccurrenceRef[] = ROOTS.map(occurrence);
export const COMPONENTS: readonly OccurrenceRef[] = ["z1", "z4", "z3a"].map(occurrence);

/** Numbered flows: ring over the z2a/z2b cards opened by the preset, wide labels. */
const flowLinks: readonly (readonly [string, string])[] = Array.from({ length: 29 }, (_, i) => [
  cards[20 + (i % 20)]!,
  cards[20 + ((i * 7 + 3) % 20)]!,
]);
/** Structural links: every 6th card to the card 23 slots ahead, dashed with arrow markers. */
const structuralLinks: readonly (readonly [string, string])[] = Array.from({ length: 10 }, (_, i) => [
  cards[i * 6]!,
  cards[(i * 6 + 23) % cards.length]!,
]);

export interface FoldClickScene {
  readonly document: SemanticDocument;
  readonly presentation: ScenePresentation;
  readonly view: SceneView;
  readonly hints: LayoutHints;
}

/**
 * Authored root order, the only non-fold input the live hosts pass here. A
 * composed `stage-columns` grid (one band over the 4 roots) is deliberately
 * NOT used: with it, the all-open state lays out in ~1 s while the 10
 * structural links are unstyled, but once they carry `strokeStyle: "dashed"`
 * + `arrowhead: "arrow"` the first layout does not return within 90 s. That
 * behaviour is already on main and is out of scope for the fold-click work.
 */
const HINTS: LayoutHints = { rootOrder: ROOTS.map(entity) };

export function buildFoldClickScene(): FoldClickScene {
  const entities: Record<string, Entity> = {};
  for (const id of containers) {
    entities[entity(id)] = {
      id: entity(id),
      profile: "generic@2",
      type: "container",
      attributes: { name: { kind: "text", value: id } },
    };
  }
  for (const id of cards) {
    entities[entity(id)] = {
      id: entity(id),
      profile: "generic@2",
      type: "node",
      attributes: { name: { kind: "text", value: id } },
    };
  }

  const parents: Readonly<Record<string, string>> = {
    ...Object.fromEntries(subzones.map((sub) => [sub, sub.slice(0, 2)])),
    ...Object.fromEntries(cards.map((card) => [card, cardZone[card]!])),
  };
  const relations: Record<string, Relation> = {};
  for (const [child, parent] of Object.entries(parents)) {
    const id = relationRef(`contains-${child}`);
    relations[id] = {
      id,
      profile: "generic@2",
      type: "contains",
      attributes: {},
      endpoints: [
        { role: "parent", target: entity(parent) },
        { role: "child", target: entity(child) },
      ],
    };
  }

  const relationOccurrences: Record<string, RelationOccurrence> = {};
  const relationStyles: Record<string, { strokeStyle?: "dashed"; arrowhead?: "arrow" }> = {};
  const addLink = (local: string, source: string, target: string, label?: string): void => {
    const id = relationRef(local);
    relations[id] = {
      id,
      profile: "generic@2",
      type: "link",
      endpoints: [
        { role: "source", target: entity(source) },
        { role: "target", target: entity(target) },
      ],
      attributes: label === undefined ? {} : {
        label: { kind: "text", value: label },
        weight: { kind: "quantity", unit: "unit", value: 1 },
      },
    };
    relationOccurrences[occurrence(local)] = {
      id: occurrence(local),
      relation: id,
      endpoints: [
        { role: "source", occurrence: occurrence(source) },
        { role: "target", occurrence: occurrence(target) },
      ],
    };
  };
  flowLinks.forEach(([source, target], i) => {
    addLink(`flow-${String(i + 1).padStart(2, "0")}`, source, target, `flow ${String(i + 1).padStart(2, "0")} synchronises state`);
  });
  structuralLinks.forEach(([source, target], i) => {
    const local = `struct-${String(i + 1).padStart(2, "0")}`;
    addLink(local, source, target);
    relationStyles[`relation:${local}`] = { strokeStyle: "dashed", arrowhead: "arrow" };
  });

  const document: SemanticDocument = {
    documentId: documentRef("fold-click"),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 1,
    profileRefs: ["generic@2"],
    typeDefinitions: {},
    entities,
    relations,
    ports: {},
    resources: {},
    extensions: [],
  };

  const text = (id: string): Record<string, string> => containers.includes(id)
    ? { kicker: "ZONE", title: id, subtitle: "synthetic", footer: "fold-click" }
    : { kicker: "CARD", title: id, body: "field one, field two", detail: "kind, state", footer: "fold-click" };
  const presentation: ScenePresentation = {
    contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
    legends: {},
    categoryTokens: [],
    relations: relationStyles,
    entities: Object.fromEntries([...containers, ...cards].map((id) => [occurrence(id), {
      form: containers.includes(id) ? "container" : "card",
      icon: containers.includes(id) ? "graph" : "document",
      text: text(id),
    }])),
  };

  const collapsed = new Set([...FOLDED, ...COMPONENTS]);
  const view: SceneView = {
    viewId: viewRef("fold-click"),
    semanticDocumentId: document.documentId,
    revision: 1,
    entityOccurrences: Object.fromEntries([...containers, ...cards].map((id) => [occurrence(id), {
      id: occurrence(id),
      entity: entity(id),
      geometry: { x: 0, y: 0, width: 460, height: 200 },
      z: 0,
      ...(parents[id] === undefined ? {} : { group: `grp.${parents[id]}` }),
    }])),
    relationOccurrences,
    portOccurrences: {},
    groups: Object.fromEntries(containers.map((id) => [`grp.${id}`, {
      id: `grp.${id}`,
      label: id,
      collapsed: collapsed.has(occurrence(id)),
      occurrence: occurrence(id),
      ...(parents[id] === undefined ? {} : { parent: `grp.${parents[id]}` }),
    }])),
    filters: [],
    presentation: { camera: { x: 0, y: 0, zoom: 1 }, diagram: presentation },
  };

  return { document, presentation, view, hints: HINTS };
}
