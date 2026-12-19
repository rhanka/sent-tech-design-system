import {
  CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef, entityRef, foldGroupId, occurrenceRef, relationRef, viewRef,
  type Entity, type EntityOccurrence, type EntityPresentation, type Relation, type RelationOccurrence,
  type SemanticDocument, type ViewDocument, type VisualGroup,
} from "@sentropic/diagram-core";
import { persistableDiagramPresentation } from "./layout/persistablePresentation.js";

interface R7Box {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w?: number;
  readonly h?: number;
  readonly zone?: string | null;
  readonly title: string;
  readonly kicker?: string;
  readonly icon?: string;
  readonly footer?: string;
  readonly proposed?: boolean;
}

type Lines = string | readonly string[];
type Anchor = string | readonly [string, string, number?];
const linkStyles = ["link", "dashed", "key", "shadow", "journal"] as const;
interface R7Link {
  readonly id: string;
  readonly from: Anchor;
  readonly to: Anchor;
  readonly label?: Lines;
  readonly style?: typeof linkStyles[number];
  readonly heads?: "none" | "end";
}

/** Serializable inputs of the r7 kit's zone, card and edge calls. */
export interface R7Scene {
  readonly schema: "r7-scene/1";
  readonly id: string;
  readonly zones: readonly (R7Box & { w: number; h: number; subtitle?: string })[];
  readonly cards: readonly (R7Box & { body?: Lines })[];
  readonly links: readonly R7Link[];
}

const textOf = (lines?: Lines) => typeof lines === "string" ? lines : lines?.join("\n");
const endpoint = (anchor: Anchor) => typeof anchor === "string" ? anchor : anchor[0];

// Keep ordinary ids readable. Escape the prefix too, so a literal id and
// the encoding of e.g. "zone:one" cannot collide.
function local(id: string): string {
  if (typeof id !== "string" || !id.trim()) throw new Error("r7-scene: missing id");
  if (/^[a-zA-Z_][a-zA-Z0-9_.-]*$/.test(id) && !id.startsWith("encoded.")) return id;
  return "encoded." + Array.from(id, ch => ch.codePointAt(0)!.toString(16)).join(".");
}

/** Geometry stays entirely in the retained view. Links are routed afresh. */
export function convertR7Scene(scene: R7Scene) {
  if (scene.schema !== "r7-scene/1") throw new Error("r7-scene: unsupported schema");
  const profile = "generic@2";
  const entities: Record<string, Entity> = {};
  const relations: Record<string, Relation> = {};
  const entityOccurrences: Record<string, EntityOccurrence> = {};
  const relationOccurrences: Record<string, RelationOccurrence> = {};
  const groups: Record<string, VisualGroup> = {};
  const entries: Record<string, EntityPresentation & { proposed?: boolean }> = {};
  const zones = new Map(scene.zones.map(zone => [zone.id, zone]));
  const occ = (id: string) => occurrenceRef("e." + local(id));
  function add(box: R7Box, form: "card" | "container", content: { body?: string } | { subtitle?: string }) {
    const { id, x, y, title, kicker, footer, icon, proposed } = box;
    const w = box.w ?? (form === "card" ? 460 : NaN);
    const h = box.h ?? (form === "card" ? 200 : NaN);
    const entity = entityRef("box." + local(id));
    if (entities[entity]) throw new Error(`r7-scene: duplicate box ${id}`);
    if (!title?.trim() || title.length > 200 || ![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) {
      throw new Error(`r7-scene: invalid box ${id}`);
    }
    const occurrence = occ(id);
    entities[entity] = { id: entity, profile, type: form === "container" ? "container" : "node",
      attributes: { name: { kind: "text", value: title } } };
    entries[occurrence] = { form, text: { title, ...(kicker && { kicker }), ...(footer && { footer }), ...content },
      ...(icon && { icon }), ...(proposed && { proposed }) };
    if (form === "container") {
      const group = foldGroupId(occurrence);
      groups[group] = { id: group, occurrence };
    }
    if (box.zone != null) {
      const seen = new Set([id]);
      for (let parent: string | null | undefined = box.zone; parent != null; parent = zones.get(parent)?.zone) {
        if (!zones.has(parent) || seen.has(parent)) throw new Error(`r7-scene: invalid parent ${parent}`);
        seen.add(parent);
      }
      const containment = relationRef("contains." + local(id));
      relations[containment] = { id: containment, profile, type: "contains", attributes: {}, endpoints: [
        { role: "parent", target: entityRef("box." + local(box.zone)) }, { role: "child", target: entity },
      ] };
    }
    entityOccurrences[occurrence] = { id: occurrence, entity, geometry: { x, y, width: w, height: h },
      ...(box.zone == null ? {} : { group: foldGroupId(occ(box.zone)) }) };
  }
  for (const zone of scene.zones) add(zone, "container", zone.subtitle ? { subtitle: zone.subtitle } : {});
  for (const card of scene.cards) {
    const body = textOf(card.body);
    add(card, "card", body ? { body } : {});
  }
  for (const { id, from, to, label, heads, style } of scene.links) {
    if (style !== undefined && !linkStyles.includes(style)) throw new Error(`r7-scene: unsupported style on ${id}`);
    if (heads !== undefined && heads !== "none" && heads !== "end") throw new Error(`r7-scene: unsupported heads on ${id}`);
    const relation = relationRef("link." + local(id));
    if (relations[relation]) throw new Error(`r7-scene: duplicate link ${id}`);
    const ends = [{ role: "source", occurrence: occ(endpoint(from)) }, { role: "target", occurrence: occ(endpoint(to)) }];
    const value = textOf(label);
    if (value && value.length > 200) throw new Error(`r7-scene: label too long on ${id}`);
    relations[relation] = { id: relation, profile, type: "link",
      attributes: value ? { label: { kind: "text", value } } : {},
      endpoints: ends.map(({ role, occurrence }) => {
        const target = entityOccurrences[occurrence]?.entity;
        if (!target) throw new Error(`r7-scene: unknown endpoint on ${id}`);
        return { role, target };
      }) };
    const occurrence = occurrenceRef("r." + local(id));
    relationOccurrences[occurrence] = { id: occurrence, relation, endpoints: ends,
      strokeStyle: style === "shadow" || style === "dashed" ? "dashed" : "solid",
      arrowhead: heads === "none" ? "none" : "arrow",
      ...(style === "shadow" || style === "key" || style === "journal" ? { emphasis: "emphasis" as const } : {}) };
  }
  const document: SemanticDocument = {
    documentId: documentRef("doc." + local(scene.id)), schemaVersion: CURRENT_SCHEMA_VERSION, revision: 1,
    profileRefs: [profile], entities, relations, ports: {}, resources: {}, extensions: [], typeDefinitions: {},
  };
  const presentation = { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: entries, legends: {}, categoryTokens: [] };
  const view: ViewDocument = {
    viewId: viewRef("view." + local(scene.id)), semanticDocumentId: document.documentId, revision: document.revision,
    entityOccurrences, relationOccurrences, portOccurrences: {}, groups, filters: [],
    presentation: { camera: { x: 0, y: 0, zoom: 1 }, diagram: persistableDiagramPresentation(presentation, true) },
  };
  return { document, view, presentation, authoredGeometry: true as const };
}
