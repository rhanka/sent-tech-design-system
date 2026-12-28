import type { DiagramPlacement, DiagramState, Entity, Relation, SemanticDocument, ViewDocument } from "@sentropic/diagram-core";
import { stateTransitionLabel } from "../presentation/lifecycle.js";
import type { Card, Graph, Link } from "./model.js";

const attr = (item: Entity | Relation, key: string) => {
  const a = item.attributes[key];
  return a?.kind === "text" || a?.kind === "enum" || a?.kind === "quantity" ? String(a.value) : undefined;
};
const order = (item: Entity | Relation, key: string) => Number(attr(item, key)) || 0;
const compare = (key: string) => (a: Entity | Relation, b: Entity | Relation) =>
  order(a, key) - order(b, key) || (a.id < b.id ? -1 : a.id === b.id ? 0 : 1);

export interface DocumentSource {
  readonly document: SemanticDocument;
  readonly view?: ViewDocument;
  /** Explicit opt-in to retained coordinates. Other sources keep computed placement. */
  readonly authored?: { readonly placement?: DiagramPlacement | undefined };
  readonly closed?: readonly string[];
}

export function sourceForView(state: DiagramState & {
  readonly placements?: Readonly<Record<string, DiagramPlacement>>;
  readonly folds?: Readonly<Record<string, readonly string[]>>;
}, id: string) {
  const view = state.views[id];
  if (!view || view.viewId !== id || view.semanticDocumentId !== state.document.documentId)
    throw Error("Unknown diagram view");
  return { document: state.document, view, authored: { placement: state.placements?.[id] }, closed: state.folds?.[id] ?? [] };
}

/** Project the selected occurrences. Resolve endpoints by role even when stored in reverse order. */
export function projectGraph({ document, view }: DocumentSource): Graph {
  const parents = new Map<string, string>(), links: Link[] = [];
  const entities = view ? Object.values(view.entityOccurrences).map(o => ({ id: String(o.id), entity: document.entities[o.entity]! }))
    : Object.values(document.entities).map(entity => ({ id: String(entity.id), entity }));
  const relations = view ? Object.values(view.relationOccurrences).map(o => ({ id: String(o.id), relation: document.relations[o.relation]!, ends: o.endpoints.map(e => ({ role: e.role, target: String(e.occurrence) })) }))
    : Object.values(document.relations).map(relation => ({ id: String(relation.id), relation, ends: relation.endpoints }));
  for (const { id, relation, ends } of relations.sort((a, b) => compare("step")(a.relation, b.relation))) {
    const end = (...roles: string[]) => ends.find(e => roles.includes(e.role))?.target;
    const parent = end("parent", "lane", "stage", "container"), child = end("child", "step", "node", "member");
    if (parent && child) { parents.set(child, parent); continue; }
    const from = end("source", "from"), to = end("target", "to");
    if (!from || !to) continue;
    const kind = attr(relation, "kind");
    links.push({
      id, from, to, type: relation.type === "message" ? kind ?? "message" : relation.type,
      ends: relation.profile === "erd@1" ? [attr(relation, "fromCardinality") ?? "1", attr(relation, "toCardinality") ?? "1"] : undefined,
      label: attr(relation, "label") ?? (relation.profile === "state@1" ? stateTransitionLabel(relation) : undefined),
    });
  }
  const cards: Card[] = [];
  const steps: Record<string, string> = { task: "task", start: "event-start", end: "event-end", decision: "choice", subprocess: "subprocess" };
  let table = 0;
  const cols = Math.ceil(Math.sqrt(entities.length));
  for (const { id, entity } of entities.sort((a, b) => compare("order")(a.entity, b.entity))) {
    if (entity.profile === "sequence@1" && entity.type !== "participant") continue;
    const number = attr(entity, "stepNumber"), icon = attr(entity, "icon");
    cards.push({
      id, type: entity.type === "step" ? steps[attr(entity, "kind") ?? "task"] ?? "task" : entity.type, title: attr(entity, "name") ?? entity.id, parent: parents.get(id),
      subtitle: attr(entity, "subtitle") ?? attr(entity, "format") ?? attr(entity, "description"), kicker: attr(entity, "kicker"),
      ...(entity.profile === "erd@1" ? { rank: table % cols, order: Math.floor(table++ / cols) } : { order: order(entity, "order") }), tone: attr(entity, "tone"),
      pins: entity.profile === "erd@1" ? { document, entity: entity.id } : entity.profile === "state@1" ? { mark: attr(entity, "kind") } : undefined,
      marker: number ? { kind: "number", value: number } : icon ? { kind: "icon", name: icon } : undefined,
    });
  }
  return { cards, links };
}
