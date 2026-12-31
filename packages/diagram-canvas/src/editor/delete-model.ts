import { allProfilesRegistry, applyTransaction, type Command, type EntityRef, type OccurrenceRef,
  type Relation, type RelationRef, type ViewDocument } from "@sentropic/diagram-core";
import { editorBindings } from "./core/project.js";
import type { EditorProjectV2 } from "./core/v2.js";
import { refuse } from "./messages.js";
import type { BpmnSavedView } from "../views/project.js";

export type DeleteContents = "keep" | "delete";
type Item = EntityRef | RelationRef;
const ownership = new Set(["Content", "ArtifactContent", "contains", "groupingContainment"]);
const endpoint = (relation: Relation, role: string) => relation.endpoints.find(end => end.role === role)?.target as Item | undefined;

function deletionScope(project: EditorProjectV2, view: ViewDocument, id: OccurrenceRef) {
  const root = view.entityOccurrences[id]?.entity ?? view.relationOccurrences[id]?.relation;
  if (!root) refuse("missing");
  const owned = Object.values(project.document.relations).filter(relation => ownership.has(relation.type));
  const children = new Map<Item, Set<Item>>();
  const add = (parent: Item | undefined, child: Item | undefined) => {
    if (!parent || !child || parent === child) return;
    if (!children.has(parent)) children.set(parent, new Set());
    children.get(parent)!.add(child);
  };
  for (const relation of owned) add(endpoint(relation, "parent"), endpoint(relation, "child"));
  for (const relation of Object.values(project.document.relations)) {
    if (relation.type === "LaneMember") add(endpoint(relation, "lane"), endpoint(relation, "member"));
  }
  for (const drawing of Object.values(project.views)) {
    for (const child of Object.values(drawing.entityOccurrences)) {
      const parent = child.group && drawing.groups[child.group]?.occurrence;
      if (parent) add(drawing.entityOccurrences[parent]?.entity, child.entity);
    }
    const file = project.bpmnRenderViews?.[drawing.viewId] ?? project.bpmnViews?.[drawing.viewId];
    if (!file) continue;
    const placements = new Map(file.placements);
    const entity = (id: string) => drawing.entityOccurrences[placements.get(id) ?? ""]?.entity;
    for (const card of file.graph.cards) if (card.parent) add(entity(card.parent), entity(card.id));
  }
  const hasCards = [...children.get(root) ?? []].some(child => Object.hasOwn(project.document.entities, child));
  return { root, owned, children, hasCards };
}

export function deletionHasContents(project: EditorProjectV2, view: ViewDocument, id: OccurrenceRef) {
  return deletionScope(project, view, id).hasCards;
}

/** I.Export, I.RoundTrip, F.bpmn.{Process,SubProcess}.flowElement,
 * F.bpmn.FlowNode.{incoming,outgoing}, F.bpmn.Lane.flowNodeRef,
 * F.bpmn.BoundaryEvent.attachedToRef, F.bpmn.BaseElement.{documentation,extensionElements},
 * F.bpmndi.BPMNShape.bpmnElement, F.bpmndi.BPMNEdge.bpmnElement. */
export function deleteModel(project: EditorProjectV2, view: ViewDocument, id: OccurrenceRef,
  actor: string, sequence: number, contents?: DeleteContents) {
  const { root, owned, children, hasCards } = deletionScope(project, view, id);
  if (hasCards && contents !== "keep" && contents !== "delete") refuse("delete-choice");
  const deleted = new Set<Item>([root]);
  if (contents === "delete") for (const item of deleted) for (const child of children.get(item) ?? []) deleted.add(child);
  // A boundary event cannot survive the activity it is attached to.
  for (const relation of Object.values(project.document.relations)) {
    const activity = endpoint(relation, "activity"), event = endpoint(relation, "event");
    if (relation.type === "BorderAttachment" && activity && deleted.has(activity) && event) deleted.add(event);
  }
  const commands: Command[] = [];
  if (contents === "keep") {
    const parent = owned.find(edge => endpoint(edge, "child") === root);
    const outer = parent && endpoint(parent, "parent");
    if (outer) for (const edge of owned) {
      const child = endpoint(edge, "child");
      if (endpoint(edge, "parent") !== root || !child || deleted.has(child)) continue;
      if (owned.some(other => endpoint(other, "parent") === outer && endpoint(other, "child") === child)) continue;
      commands.push({ kind: "update-relation", relation: edge.id,
        endpoints: edge.endpoints.map(end => end.role === "parent" ? { ...end, target: outer } : end) });
    }
  }
  const bindings = editorBindings(project.profile);
  // Delete owned links before entities. The semantic kernel removes all other
  // incident links and occurrences in every retained view in the same transaction.
  for (const item of deleted) if (project.document.relations[item])
    commands.push({ kind: "delete-relation", relation: item as RelationRef, policy: { occurrences: "cascade" } });
  for (const item of [...deleted].reverse()) if (project.document.entities[item])
    commands.push({ kind: "delete-entity", entity: item as EntityRef, policy: { occurrences: "cascade", relations: "cascade", ports: "cascade" } });
  const result = applyTransaction(project, { commandId: "delete-" + sequence, author: actor,
    baseRevision: project.document.revision, commands }, { registry: allProfilesRegistry, bindings });
  if (result.status === "rejected") refuse(result.diagnostics[0]?.code ?? "invalid", result.diagnostics[0]);

  const affected = new Set<string>(deleted);
  const next = { ...project, ...result.state, views: { ...result.state.views }, settings: { ...project.settings },
    placements: { ...project.placements }, folds: { ...project.folds } };
  const bpmnRenderViews = project.bpmnViews && { ...project.bpmnRenderViews };
  for (const [key, drawing] of Object.entries(result.state.views)) {
    const before = project.views[key]!;
    if (drawing === before) continue;
    const survives = (id: string) => !!(drawing.entityOccurrences[id] || drawing.relationOccurrences[id] || drawing.portOccurrences[id]);
    const keep = <T>(entries: Readonly<Record<string, T>>) =>
      Object.fromEntries(Object.entries(entries).filter(([id]) => survives(id)));
    for (const map of [before.entityOccurrences, before.relationOccurrences, before.portOccurrences])
      for (const id of Object.keys(map)) if (!survives(id)) affected.add(id);
    if (contents === "keep") {
      const reparented = { ...drawing.entityOccurrences };
      for (const item of Object.values(reparented)) {
        const formerGroup = before.entityOccurrences[item.id]?.group;
        const formerParent = formerGroup && before.groups[formerGroup]?.occurrence;
        const group = formerParent && !survives(formerParent) && before.entityOccurrences[formerParent]?.group;
        if (group && drawing.groups[group]) reparented[item.id] = { ...item, group };
      }
      next.views[key] = { ...drawing, entityOccurrences: reparented };
    }
    const placement = project.placements[key], state = project.settings[key]!;
    if (placement) next.placements[key] = { ...placement, locks: keep(placement.locks) };
    const groups = next.views[key]!.groups;
    const parents = new Set(Object.values(next.views[key]!.entityOccurrences).map(o => o.group && groups[o.group]?.occurrence));
    next.folds[key] = (project.folds[key] ?? []).filter(id => bpmnRenderViews ? survives(id) : parents.has(id));
    const manual = (ids?: readonly string[]) => ids && { manual: ids.filter(survives) };
    next.settings[key] = { ...state, version: state.version + 1, ...manual(state.manual),
      inactive: Object.fromEntries(Object.entries(state.inactive).map(([name, saved]) => [name, {
        ...saved, ...manual(saved.manual), boxes: keep(saved.boxes), bends: keep(saved.bends),
        placement: { ...saved.placement, locks: keep(saved.placement.locks) },
      }])) };
    const file = bpmnRenderViews?.[key] ?? project.bpmnViews?.[key];
    if (bpmnRenderViews && file) bpmnRenderViews[key] = trimBpmnDrawing(file, survives, deleted, contents === "delete");
  }
  return { project: { ...next, ...(bpmnRenderViews && { bpmnRenderViews }) }, affected: [...affected] };
}

function trimBpmnDrawing(drawing: BpmnSavedView, survives: (id: string) => boolean, deleted: ReadonlySet<Item>,
  cascade: boolean): BpmnSavedView {
  const removed = new Set(drawing.placements.filter(([, id]) => !survives(id)).map(([key]) => key));
  for (const card of drawing.graph.cards) if (deleted.has(("entity:" + card.id) as EntityRef)) removed.add(card.id);
  const parents = new Map(drawing.graph.cards.map(card => [card.id, card.parent]));
  function parentOf(parent: string | undefined) {
    while (parent && removed.has(parent)) parent = parents.get(parent);
    return parent;
  }
  if (cascade) {
    const children = new Map<string, string[]>();
    for (const card of drawing.graph.cards) if (card.parent) children.set(card.parent, [...children.get(card.parent) ?? [], card.id]);
    for (const key of removed) for (const child of children.get(key) ?? []) removed.add(child);
  }
  const cards = drawing.graph.cards.filter(card => !removed.has(card.id) && !(card.attach && removed.has(card.attach)))
    .map(card => {
      const { parent, ...rest } = card;
      const next = parentOf(parent);
      return { ...rest, ...(next && { parent: next }) };
    });
  const keepLinks = (links: BpmnSavedView["graph"]["links"]) => links.filter(link =>
    !removed.has(link.id) && !removed.has(link.from) && !removed.has(link.to) &&
    !deleted.has(("relation:" + link.id) as RelationRef));
  return { ...drawing, graph: { ...drawing.graph, cards, links: keepLinks(drawing.graph.links) },
    drawingLinks: keepLinks(drawing.drawingLinks), placements: drawing.placements.filter(([key]) => !removed.has(key)),
    closed: drawing.closed.filter(key => !removed.has(key)), bare: drawing.bare.filter(placement => !removed.has(placement.key)) };
}
