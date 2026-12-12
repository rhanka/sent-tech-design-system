/**
 * Hand-built `generic@2` scenes for the RD-26 arrival-run and head-size tests.
 *
 * Three shapes, each the smallest scene that carries the property under test:
 * (a) two full cards side by side in one zone with one labelled link — the
 * shape of `a-01-architecture`; (b) twelve cards in three zones with four
 * labelled links across zones — the shape of `arch-12-cards-3-zones`; (c) two
 * links between the same two cards. The `emphasis` of one link is authored in
 * (a) so the `strong` head has a scene of its own.
 *
 * Every scene is a `generic@2` document with a one-entry view, v1 anatomy and
 * no authored relation style: the class the r7 route now owns (R26-06).
 */
import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  occurrenceRef,
  relationRef,
  type DiagramPresentation,
  type EntityRef,
  type RelationOccurrence,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";

import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../src/presentation/diagramCardModel.js";
import type { SceneLayoutInput } from "../src/presentation/diagramSceneModel.js";
import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";

export const arrivalMeasureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));

export interface ArrivalLink {
  readonly source: string;
  readonly target: string;
  readonly label?: string;
  readonly emphasis?: "emphasis";
}

export interface ArrivalCard {
  readonly id: string;
  readonly zone?: string;
}

/** A scene of named cards inside named zones, joined by the given links. */
export interface ArrivalScene {
  readonly input: SceneLayoutInput;
  readonly linkIds: readonly string[];
}

export type ArrivalShape = "side-by-side" | "three-zones" | "parallel-pair";

export interface ArrivalSceneOptions {
  /**
   * Opts the scene into the r7 label-box contract (`isR7LabelContract`): an
   * authored relation style, here the default `arrow` head, adds the contract
   * without touching geometry. Owner ruling of 12/12 (Rule A): the pill and
   * the readability floor belong to the scenes that ask for r7, so a test that
   * asserts them must ask for them.
   */
  readonly r7Label?: boolean;
}

export function arrivalScene(shape: ArrivalShape, options: ArrivalSceneOptions = {}): ArrivalScene {
  const layout = shape === "side-by-side"
    ? {
        zones: ["zone-work"],
        cards: [{ id: "ledger", zone: "zone-work" }, { id: "loan", zone: "zone-work" }] as ArrivalCard[],
        links: [{ source: "ledger", target: "loan", label: "inscrit le prêt" }] as ArrivalLink[],
      }
    : shape === "three-zones"
      ? {
          zones: ["zone-atelier", "zone-credit", "zone-archive"],
          cards: [
            { id: "atelier-1", zone: "zone-atelier" }, { id: "atelier-2", zone: "zone-atelier" },
            { id: "atelier-3", zone: "zone-atelier" }, { id: "atelier-4", zone: "zone-atelier" },
            { id: "credit-1", zone: "zone-credit" }, { id: "credit-2", zone: "zone-credit" },
            { id: "credit-3", zone: "zone-credit" }, { id: "credit-4", zone: "zone-credit" },
            { id: "archive-1", zone: "zone-archive" }, { id: "archive-2", zone: "zone-archive" },
            { id: "archive-3", zone: "zone-archive" }, { id: "archive-4", zone: "zone-archive" },
          ] as ArrivalCard[],
          links: [
            { source: "atelier-1", target: "credit-2", label: "saisit" },
            { source: "credit-1", target: "archive-2", label: "classe" },
            { source: "atelier-4", target: "archive-4", label: "transmet" },
            { source: "credit-4", target: "atelier-3", label: "renvoie" },
          ] as ArrivalLink[],
        }
      : {
          zones: ["zone-work"],
          cards: [{ id: "ledger", zone: "zone-work" }, { id: "loan", zone: "zone-work" }] as ArrivalCard[],
          links: [
            { source: "ledger", target: "loan", label: "inscrit le prêt" },
            { source: "ledger", target: "loan", label: "clôture" },
          ] as ArrivalLink[],
        };

  const relationKey = (id: string): string => id.replace(/[^a-z0-9-]/g, "-");
  const entityOf = (id: string): EntityRef => entityRef(id);
  const occurrenceOf = (id: string): ReturnType<typeof occurrenceRef> => occurrenceRef(`e.${id}`);

  const entities: Record<string, SemanticDocument["entities"][string]> = {};
  for (const zone of layout.zones) {
    entities[entityOf(zone)] = {
      id: entityOf(zone), profile: "generic@2", type: "container",
      attributes: { name: { kind: "text", value: zone.replace(/^zone-/, "") } },
    };
  }
  for (const card of layout.cards) {
    entities[entityOf(card.id)] = {
      id: entityOf(card.id), profile: "generic@2", type: "node",
      attributes: { name: { kind: "text", value: card.id } },
    };
  }
  const relations: Record<string, SemanticDocument["relations"][string]> = {};
  for (const card of layout.cards) {
    if (card.zone === undefined) continue;
    const id = relationRef(`contains-${relationKey(card.id)}`);
    relations[id] = {
      id, profile: "generic@2", type: "contains", attributes: {},
      endpoints: [{ role: "parent", target: entityOf(card.zone) }, { role: "child", target: entityOf(card.id) }],
    };
  }
  const linkIds: string[] = [];
  layout.links.forEach((link, index) => {
    const local = `lnk-${String(index + 1).padStart(2, "0")}`;
    const id = relationRef(local);
    linkIds.push(`occurrence:r.${local}`);
    relations[id] = {
      id, profile: "generic@2", type: "link",
      endpoints: [{ role: "source", target: entityOf(link.source) }, { role: "target", target: entityOf(link.target) }],
      attributes: link.label === undefined ? {} : { label: { kind: "text", value: link.label } },
    };
  });

  const document: SemanticDocument = {
    documentId: documentRef(`rd26-${shape}`),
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

  const presentation = {
    // Authored relation styles only persist under the @2 pin; every other shape
    // keeps the @1 pin the reference scenes were captured with.
    contractPin: options.r7Label === true
      ? { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN }
      : { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
    entities: Object.fromEntries([
      ...layout.zones.map((zone) => [occurrenceOf(zone), { form: "container" as const, text: { title: zone.replace(/^zone-/, "") } }]),
      ...layout.cards.map((card) => [occurrenceOf(card.id), { form: "card" as const, text: { title: card.id } }]),
    ]),
    legends: {},
    categoryTokens: [],
    ...(options.r7Label === true
      ? { relations: Object.fromEntries(linkIds.map((id) => [id, { arrowhead: "arrow" as const }])) }
      : {}),
  } as DiagramPresentation;

  const relationOccurrences: Record<string, RelationOccurrence> = {};
  layout.links.forEach((link, index) => {
    const local = `lnk-${String(index + 1).padStart(2, "0")}`;
    relationOccurrences[`occurrence:r.${local}`] = {
      id: occurrenceRef(`r.${local}`),
      relation: relationRef(local),
      endpoints: [
        { role: "source", occurrence: occurrenceOf(link.source) },
        { role: "target", occurrence: occurrenceOf(link.target) },
      ],
      ...(link.emphasis === undefined ? {} : { emphasis: link.emphasis }),
    };
  });

  const view: ViewDocument = {
    viewId: "view:rd26" as ViewDocument["viewId"],
    semanticDocumentId: document.documentId,
    revision: 1,
    entityOccurrences: Object.fromEntries([
      ...layout.zones.map((zone) => [occurrenceOf(zone), {
        id: occurrenceOf(zone), entity: entityOf(zone), geometry: { x: 0, y: 0, width: 900, height: 400 }, z: 0,
      }]),
      ...layout.cards.map((card) => {
        const group = card.zone === undefined ? {} : { group: `grp.${card.zone}` };
        return [occurrenceOf(card.id), {
          id: occurrenceOf(card.id), entity: entityOf(card.id), geometry: { x: 0, y: 0, width: 260, height: 120 }, z: 1, ...group,
        }];
      }),
    ]),
    relationOccurrences,
    portOccurrences: {},
    groups: Object.fromEntries(layout.zones.map((zone) => [`grp.${zone}`, {
      id: `grp.${zone}`, label: zone.replace(/^zone-/, ""), collapsed: false, occurrence: occurrenceOf(zone),
    }])),
    filters: [],
    presentation: { camera: { x: 0, y: 0, zoom: 1 }, diagram: presentation },
  };

  return {
    input: {
      document,
      view,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines: arrivalMeasureLines,
      collapsed: [],
      targetWidth: 1440,
    },
    linkIds,
  };
}

/** The card rects of a scene input, by entity id, as the view authored them. */
export function cardLocalOf(occurrence: string): string {
  return occurrence.replace(/^occurrence:e\./, "");
}
