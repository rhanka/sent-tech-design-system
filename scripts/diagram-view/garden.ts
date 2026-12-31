import {
  createDocument, createView, documentRef, entityRef, occurrenceRef, relationRef, viewRef,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  type Entity, type EntityOccurrence, type EntityPresentation, type VisualGroup, type Relation, type RelationOccurrence,
} from "@sentropic/diagram-core";
import type { Project } from "@sentropic/diagram-canvas/editor/core";

export const gardenView = viewRef("garden");

/** A fictional shared garden. The retained map groups work by place, and
 * Workflow groups it by who hands off to whom. There are no dated steps. */
export function gardenProject(locale: string): Project {
  const fr = locale === "fr";
  const documentId = documentRef("garden"), profile = "archimate@2";
  const entities: Record<string, Entity> = {}, entityOccurrences: Record<string, EntityOccurrence> = {};
  const relations: Record<string, Relation> = {}, relationOccurrences: Record<string, RelationOccurrence> = {};
  const groups: Record<string, VisualGroup> = {};
  const presentation: Record<string, EntityPresentation> = {};
  const width = 370, height = 176, left = 118, right = 675;
  const icons: Record<string, string> = { greenhouse: "cluster", beds: "map", shed: "release" };
  function card(key: string, name: string, box: EntityOccurrence["geometry"], group?: string) {
    const id = entityRef(key), occurrence = occurrenceRef(key);
    entities[id] = { id, profile, type: group ? "business-process" : "grouping", attributes: {
      name: { kind: "text", value: name },
      ...(group && { layer: { kind: "enum", value: "business" } }),
    } };
    entityOccurrences[occurrence] = { id: occurrence, entity: id, geometry: box, ...(group && { group }) };
    presentation[occurrence] = { form: group ? "card" : "container", text: {}, icon: icons[group ?? key]! };
    if (!group) groups[key] = { id: key, occurrence };
  }
  function connect(from: string, to: string, label?: string, type = "triggering") {
    const key = from + "-" + to, id = relationRef(key), occurrence = occurrenceRef(key);
    const roles = label ? ["source", "target"] : ["parent", "child"];
    relations[id] = { id, profile, type: label ? type : "groupingContainment", attributes: {}, endpoints: [
      { role: roles[0]!, target: entityRef(from) }, { role: roles[1]!, target: entityRef(to) },
    ] };
    if (label) relationOccurrences[occurrence] = { id: occurrence, relation: id, label, endpoints: [
      { role: roles[0]!, occurrence: occurrenceRef(from) }, { role: roles[1]!, occurrence: occurrenceRef(to) },
    ] };
  }
  const zones = [
    { id: "greenhouse", name: fr ? "Serre" : "Seeds", cards: [
      ["seed", fr ? "Semis" : "Sowing", left, 90],
      ["grow", fr ? "Levée" : "Sprouting", right, 90],
      ["water", fr ? "Arrosage" : "Watering", left, 370],
    ] },
    { id: "beds", name: fr ? "Bacs" : "Beds", cards: [
      ["mulch", fr ? "Paillage" : "Mulching", left, 90],
      ["transplant", fr ? "Repiquage" : "Planting", right, 90],
      ["soil", fr ? "Préparation" : "Soil prep", right, 370],
    ] },
    { id: "shed", name: fr ? "Abri" : "Shed", cards: [
      ["tools", fr ? "Prêt" : "Tool loan", left, 90],
      ["return", fr ? "Retour" : "Tool return", right, 90],
    ] },
  ] as const;
  let y = 0;
  for (const zone of zones) {
    const zoneHeight = zone.cards.length > 2 ? 610 : 340;
    card(zone.id, zone.name, { x: 0, y, width: 1105, height: zoneHeight });
    for (const [key, title, x, offset] of zone.cards) {
      card(key, title, { x, y: y + offset, width, height }, zone.id);
      connect(zone.id, key);
    }
    y += zoneHeight + 34;
  }
  connect("seed", "grow", fr ? "Graines" : "Seeds");
  connect("seed", "transplant", fr ? "Plants" : "Starts", "flow");
  connect("water", "grow", fr ? "Brume" : "Mist", "association");
  connect("water", "transplant", fr ? "Eau" : "Water", "flow");
  connect("soil", "transplant", fr ? "Terre" : "Soil", "association");
  connect("soil", "mulch", fr ? "Paille" : "Straw");
  connect("tools", "transplant", fr ? "Outils" : "Tools", "flow");
  connect("tools", "return", fr ? "Retour" : "Back", "association");

  const initial = { layout: "architecture", notation: "atlas" } as const;
  return {
    schema: "ds:diagram-editor-project/2", profile, projectId: "garden",
    document: { ...createDocument({ documentId, profileRefs: [profile] }), entities, relations },
    views: { [gardenView]: { ...createView({ viewId: gardenView, semanticDocumentId: documentId }),
      entityOccurrences, relationOccurrences, groups } },
    folds: {}, placements: {}, presentations: { [gardenView]: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: presentation, legends: {}, categoryTokens: [],
    } },
    settings: { [gardenView]: { ...initial, version: 0, defaults: initial, inactive: {} } },
  };
}
