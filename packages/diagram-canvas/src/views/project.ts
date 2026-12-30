import type { DiagramPlacement, DiagramPresentation, DiagramState, Entity, Relation, SemanticDocument, ViewDocument } from "@sentropic/diagram-core";
import { stateTransitionLabel } from "../presentation/lifecycle.js";
import { archimateMarkerPath } from "./archimate-types.js";
import type { Card, Graph, Link, Marker } from "./model.js";

const attr = (item: Entity | Relation, key: string) => {
  const a = item.attributes[key];
  return a?.kind === "text" || a?.kind === "enum" || a?.kind === "quantity" ? String(a.value) : undefined;
};
const order = (item: Entity | Relation, key: string) => Number(attr(item, key)) || 0;
const compare = (key: string) => (a: Entity | Relation, b: Entity | Relation) =>
  order(a, key) - order(b, key) || (a.id < b.id ? -1 : a.id === b.id ? 0 : 1);
const ownership = (value: string | undefined) => value === "composite" ? "diamond-filled" : value === "shared" ? "diamond-hollow" : "none";

export interface DocumentSource {
  readonly document: SemanticDocument;
  readonly view?: ViewDocument;
  /** Explicit markers keyed by occurrence ID, or entity ID when no view is supplied. */
  readonly markers?: Readonly<Record<string, Marker>>;
  /** Explicit opt-in to retained coordinates. Other sources keep computed placement. */
  readonly authored?: {
    readonly placement?: DiagramPlacement | undefined;
    readonly presentation?: DiagramPresentation | undefined;
    readonly summary?: boolean;
  };
  readonly closed?: readonly string[];
}

export function sourceForView(state: DiagramState & {
  readonly placements?: Readonly<Record<string, DiagramPlacement>>;
  readonly presentations?: Readonly<Record<string, DiagramPresentation>>;
  readonly settings?: Readonly<Record<string, { readonly summary?: boolean }>>;
  readonly folds?: Readonly<Record<string, readonly string[]>>;
}, id: string) {
  const view = state.views[id];
  if (!view || view.viewId !== id || view.semanticDocumentId !== state.document.documentId)
    throw Error("Unknown diagram view");
  return { document: state.document, view, authored: { placement: state.placements?.[id],
    presentation: state.presentations?.[id] ?? view.presentation.diagram, summary: state.settings?.[id]?.summary ?? false },
    closed: state.folds?.[id] ?? [] };
}

/** Project the selected occurrences. Resolve endpoints by role even when stored in reverse order. */
export function projectGraph({ document, view, authored, markers }: DocumentSource, typeKey = false): Graph {
  const parents = new Map<string, string>(), links: Link[] = [];
  const junctions: Card[] = [];
  if (view && authored) {
    for (const o of Object.values(view.entityOccurrences)) {
      const parent = o.group && view.groups[o.group]?.occurrence;
      if (parent) parents.set(o.id, parent);
    }
  }
  const entities = view ? Object.values(view.entityOccurrences).map(o => ({ id: String(o.id), entity: document.entities[o.entity]! }))
    : Object.values(document.entities).map(entity => ({ id: String(entity.id), entity }));
  const relations = view ? Object.values(view.relationOccurrences).map(o => ({ id: String(o.id), relation: document.relations[o.relation]!, ends: o.endpoints.map(e => ({ role: e.role, target: String(e.occurrence) })) }))
    : Object.values(document.relations).map(relation => ({ id: String(relation.id), relation, ends: relation.endpoints }));
  for (const { id, relation, ends } of relations.sort((a, b) => compare("step")(a.relation, b.relation))) {
    const end = (...roles: string[]) => ends.find(e => roles.includes(e.role))?.target;
    const parent = end("parent", "lane", "stage", "container"), child = end("child", "step", "node", "member");
    if (parent && child) { parents.set(child, parent); continue; }
    let from = end("source", "from"), to = end("target", "to");
    const label = view?.relationOccurrences[id]?.label ?? attr(relation, "label") ??
      (relation.profile === "state@1" ? stateTransitionLabel(relation) : undefined);
    const retained = view && authored && view.relationOccurrences[id];
    if (retained && relation.profile === "generic@2" && relation.type === "association") {
      const members = ends.filter(e => e.role === "member");
      if (members.length > 2) {
        // Never enter the occurrence namespace with projection-only IDs.
        const hub = "junction/" + id;
        junctions.push({ id: hub, junctionFor: id, type: "junction", title: "" });
        members.forEach((m, index) => links.push({ id: "member/" + index + "/" + id, type: "association",
          from: m.target, to: hub, label: index === 0 ? label : undefined,
          authored: { originals: [id], relation, member: index } }));
        continue;
      }
      from = members[0]?.target;
      to = members[1]?.target;
    }
    if (!from || !to) continue;
    const fromPort = retained && view?.portOccurrences[from], toPort = retained && view?.portOccurrences[to];
    const kind = attr(relation, "kind");
    links.push({
      id, from: fromPort?.ownerOccurrence ?? from, to: toPort?.ownerOccurrence ?? to,
      type: relation.type === "message" ? kind ?? "message" : relation.type,
      ends: relation.profile === "erd@1" ? [attr(relation, "fromCardinality") ?? "1", attr(relation, "toCardinality") ?? "1"] : undefined,
      ...(relation.profile === "uml@2" && relation.type === "association" && {
        classEnds: [ownership(attr(relation, "sourceAggregation")), ownership(attr(relation, "targetAggregation"))],
      }),
      label,
      ...(retained && { authored: { originals: [id], relation, fromPort, toPort, bends: retained.waypoints },
        proposed: retained.strokeStyle === "dashed", emphasis: retained.emphasis === "emphasis" }),
    });
  }
  const cards: Card[] = [];
  const steps: Record<string, string> = { task: "task", start: "event-start", end: "event-end", decision: "choice", subprocess: "subprocess" };
  let table = 0;
  const cols = Math.ceil(Math.sqrt(entities.length));
  for (const { id, entity } of entities.sort((a, b) => compare("order")(a.entity, b.entity))) {
    if (entity.profile === "sequence@1" && entity.type !== "participant") continue;
    const presentation = authored?.presentation?.entities[id];
    const number = attr(entity, "stepNumber"), icon = presentation?.icon ?? attr(entity, "icon");
    const occurrence = view && authored && view.entityOccurrences[id];
    const lock = authored?.placement?.locks[id];
    cards.push({
      id, type: entity.type === "step" ? steps[attr(entity, "kind") ?? "task"] ?? "task" : entity.type,
      title: attr(entity, "name") ?? presentation?.text.title ?? (occurrence ? attr(entity, "operator") ?? "" : entity.id),
      parent: parents.get(id),
      subtitle: attr(entity, "subtitle") ?? attr(entity, "format") ?? attr(entity, "description") ?? presentation?.text.subtitle,
      kicker: attr(entity, "kicker") ?? presentation?.text.kicker,
      ...(presentation && { body: presentation.text.body, detail: presentation.text.detail, footer: presentation.text.footer }),
      ...(entity.profile === "erd@1" ? { rank: table % cols, order: Math.floor(table++ / cols) } : { order: order(entity, "order") }), tone: attr(entity, "tone"),
      pins: entity.profile === "erd@1" ? { document, entity: entity.id } : entity.profile === "state@1" ? { mark: attr(entity, "kind") }
        : entity.profile === "sequence@1" ? { participantKind: attr(entity, "kind") } : undefined,
      marker: (markers && Object.hasOwn(markers, id) ? markers[id] : undefined) ??
        (typeKey && entity.profile === "archimate@2" && archimateMarkerPath(entity.type)
          ? { kind: "archimate", name: entity.type }
          : number ? { kind: "number", value: number } : icon ? { kind: "icon", name: icon } : undefined),
      ...(occurrence && {
        authored: lock ? { x: lock.x, y: lock.y, width: lock.w ?? occurrence.geometry.width,
          height: lock.h ?? occurrence.geometry.height } : occurrence.geometry,
        pins: entity.profile === "archimate@2" ? { document, entity: entity.id } : { align: presentation?.align ?? "center" },
      }),
    });
  }
  return { cards: [...cards, ...junctions], links };
}
