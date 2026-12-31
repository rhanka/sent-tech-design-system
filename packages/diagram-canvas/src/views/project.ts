import { type DiagramPlacement, type DiagramPresentation, type DiagramState, type Entity, type OccurrenceRef,
  type Relation, type SemanticDocument, type ViewDocument } from "@sentropic/diagram-core";
import { stateTransitionLabel } from "../presentation/lifecycle.js";
import { archimateMarkerPath } from "./archimate-types.js";
import type { Card, Graph, Link, Marker, Rect, Vec } from "./model.js";
import type { LayoutId, NotationId } from "./index.js";
import type { BpmnDrawing } from "./io/bpmn.js";
import { BPMN_FILE_SCALE, type BpmnOccurrence } from "./io/bpmn-coverage.js";

export const BPMN_SOURCE_NAMESPACE = "urn:sentropic:bpmn:source";

/** Read-only presentation facts needed to reproduce the XML reader's drawing.
 * Coordinates of model occurrences live in the corresponding ViewDocument. */
export interface BpmnSavedView {
  readonly name: string;
  readonly graph: Graph;
  readonly closed: readonly string[];
  readonly drawingLinks: readonly Link[];
  readonly placements: readonly (readonly [string, OccurrenceRef])[];
  readonly bare: readonly (Pick<BpmnOccurrence, "key" | "expanded" | "orientation"> &
    Partial<Pick<BpmnOccurrence, "bounds" | "label" | "waypoints">>)[];
}

export interface BpmnProject extends DiagramState {
  readonly bpmnViews: Readonly<Record<string, BpmnSavedView>>;
}

/** Retain the complete imported document and open one of its placed drawings
 * through the same editor capability used by the other DiagramView inputs. */
export function bpmnEditorProject(project: BpmnProject): import("../editor/core/v2.js").EditorProjectV2 {
  const defaults = { layout: "file", notation: "bpmn" } as const;
  const settings = Object.fromEntries(Object.keys(project.views).map(id => [id, { ...defaults, defaults, inactive: {}, version: 0 }]));
  const folds = Object.fromEntries(Object.entries(project.bpmnViews).map(([id, view]) => {
    const keys = new Map(view.placements);
    return [id, view.closed.flatMap(key => keys.get(key) ?? [])];
  }));
  return { ...project, schema: "ds:diagram-editor-project/2", profile: "bpmn@3", projectId: project.document.documentId,
    settings, placements: {}, presentations: {}, folds };
}

export function bpmnAttachment(project: BpmnProject) {
  return project.document.extensions.find(extension =>
    extension.namespace === BPMN_SOURCE_NAMESPACE && extension.schemaVersion === "1" && extension.scope.kind === "document");
}

/** Let a host persist the XML payload apart from the working project. */
export function detachBpmnSource(project: BpmnProject): { project: BpmnProject; source: string | undefined } {
  const attachment = bpmnAttachment(project);
  if (!attachment) return { project, source: undefined };
  const { source, ...descriptor } = attachment;
  return { source, project: { ...project, document: { ...project.document,
    extensions: project.document.extensions.map(extension => extension === attachment ? descriptor : extension),
  } } };
}

/** Rebuild the reader's drawing from the saved view, even with detached XML. */
export function sourceForBpmnView(project: BpmnProject, id: string, retained = false, drawing = project.bpmnViews[id]): BpmnDrawing {
  const view = project.views[id];
  if (!view || !drawing || view.viewId !== id || view.semanticDocumentId !== project.document.documentId)
    throw new Error("Unknown BPMN project view");
  const boxes = new Map<string, Rect>(), labels = new Map<string, Rect>(), routes = new Map<string, readonly Vec[]>();
  const scale = ({ x, y }: Vec) => ({ x: x * BPMN_FILE_SCALE, y: y * BPMN_FILE_SCALE });
  const box = (value: Rect) => ({ ...scale(value), width: value.width * BPMN_FILE_SCALE, height: value.height * BPMN_FILE_SCALE });
  const closed = new Set(drawing.closed);
  for (const [key, occurrence] of drawing.placements) {
    const entity = view.entityOccurrences[occurrence], relation = view.relationOccurrences[occurrence];
    if (entity) {
      boxes.set(key, box(entity.geometry));
      if (entity.expanded === false) closed.add(key);
      else if (entity.expanded === true) closed.delete(key);
    }
    const label = entity?.labelBounds ?? relation?.labelBounds;
    if (label) labels.set(key, box(label));
    if (relation?.waypoints && relation.waypoints.length >= 2) routes.set(key, relation.waypoints.map(scale));
  }
  for (const placement of drawing.bare) {
    if (placement.bounds) boxes.set(placement.key, box(placement.bounds));
    if (placement.label) labels.set(placement.key, box(placement.label));
    if (placement.waypoints && placement.waypoints.length >= 2) routes.set(placement.key, placement.waypoints.map(scale));
  }
  const byKey = new Map(drawing.placements);
  const byOccurrence = new Map(drawing.placements.map(([key, occurrence]) => [occurrence, key]));
  const keyOf = (key: string) => retained ? byKey.get(key) ?? key : key;
  const cards = drawing.graph.cards.map(card => {
    const size = boxes.get(card.id);
    const placement = byKey.get(card.id);
    const occurrence = placement && view.entityOccurrences[placement];
    const entity = occurrence && project.document.entities[occurrence.entity];
    const title = entity ? attr(entity, entity.type === "TextAnnotation" ? "text" : "name") ?? card.title : card.title;
    return { ...card, id: keyOf(card.id), title,
      ...(card.parent && { parent: keyOf(card.parent) }), ...(card.attach && { attach: keyOf(card.attach) }),
      ...(card.pins?.fileSize && size ? { pins: { ...card.pins, fileSize: { width: size.width, height: size.height } } } : {}),
      ...(retained && !occurrence && !card.lockReason && { lockReason: "incomplete" as const }),
    };
  });
  const links = (items: readonly Link[]) => items.map(link => {
    const placement = byKey.get(link.id);
    const edge = placement && view.relationOccurrences[placement];
    const relation = edge && project.document.relations[edge.relation];
    const end = (role: string, original: string) => {
      const occurrence = edge && relation && ["SequenceFlow", "MessageFlow", "Association", "ConversationLink"].includes(relation.type) &&
        edge.endpoints.find(e => e.role === role)?.occurrence;
      return keyOf(occurrence && byOccurrence.get(occurrence) || original);
    };
    return { ...link, id: keyOf(link.id), from: end("source", link.from), to: end("target", link.to),
      ...(relation && { label: attr(relation, "name") ?? link.label }),
      ...(retained && edge ? { authored: { originals: [edge.id] } } : {}),
      ...(retained && !edge && !link.lockReason && { lockReason: "incomplete" as const }),
    };
  });
  const remap = <T>(map: ReadonlyMap<string, T>) => new Map([...map].map(([key, value]) => [keyOf(key), value]));
  const main = links(drawing.graph.links);
  return { graph: { ...drawing.graph, cards, links: main }, closed: [...closed].map(keyOf), positions: {
    boxes: remap(boxes), labels: remap(labels), routes: remap(routes), drawingLinks: links(drawing.drawingLinks),
    ends: new Map(main.map(link => [link.id, [link.from, link.to]])),
  } };
}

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
    readonly choice?: {
      readonly layout: LayoutId;
      readonly notation: NotationId;
      readonly manual?: readonly string[];
      readonly editorRendering?: true;
    };
  };
  readonly closed?: readonly string[];
  readonly bpmn?: BpmnDrawing;
}

export function sourceForView(state: DiagramState & {
  readonly bpmnViews?: BpmnProject["bpmnViews"];
  readonly bpmnRenderViews?: BpmnProject["bpmnViews"];
  readonly placements?: Readonly<Record<string, DiagramPlacement>>;
  readonly presentations?: Readonly<Record<string, DiagramPresentation>>;
  readonly settings?: Readonly<Record<string, { readonly summary?: boolean } & NonNullable<NonNullable<DocumentSource["authored"]>["choice"]>>>;
  readonly folds?: Readonly<Record<string, readonly string[]>>;
}, id: string) {
  const view = state.views[id];
  if (!view || view.viewId !== id || view.semanticDocumentId !== state.document.documentId)
    throw Error("Unknown diagram view");
  const settings = state.settings?.[id];
  const choice = settings && { layout: settings.layout, notation: settings.notation,
    ...(settings.manual && { manual: settings.manual }),
    ...(settings.editorRendering && { editorRendering: settings.editorRendering }) };
  const bpmn = state.bpmnViews && sourceForBpmnView({ ...state, bpmnViews: state.bpmnViews }, id, true, state.bpmnRenderViews?.[id]);
  return { document: state.document, view, authored: { placement: state.placements?.[id],
    presentation: state.presentations?.[id] ?? view.presentation.diagram, summary: settings?.summary ?? false,
    ...(choice && { choice }) },
    closed: state.folds?.[id] ?? bpmn?.closed ?? [], ...(bpmn && { bpmn }) };
}

/** Project the selected occurrences. Resolve endpoints by role even when stored in reverse order. */
export function projectGraph({ document, view, authored, markers }: DocumentSource, editable = false, typeKey = false): Graph {
  const choice = authored?.choice;
  const computed = choice && choice.layout !== "architecture" && (editable || choice.manual || choice.layout === "file");
  const manual = new Set(choice?.manual);
  const tablesWithRows = choice ? new Set(Object.values(document.ports).filter(port => port.type === "field").map(port => port.owner)) : undefined;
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
    const label = attr(relation, "label") ?? view?.relationOccurrences[id]?.label ??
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
    const step = relation.attributes.step;
    links.push({
      id, from: fromPort?.ownerOccurrence ?? from, to: toPort?.ownerOccurrence ?? to,
      type: relation.type === "message" ? kind ?? "message" : relation.type,
      ends: relation.profile === "erd@1" ? [attr(relation, "fromCardinality") ?? "1", attr(relation, "toCardinality") ?? "1"] : undefined,
      ...(relation.profile === "uml@2" && relation.type === "association" && {
        classEnds: [ownership(attr(relation, "sourceAggregation")), ownership(attr(relation, "targetAggregation"))],
      }),
      label,
      ...(choice && step?.kind === "quantity" && { messageOrder: step.value }),
      ...(retained && { authored: { originals: [id], relation, fromPort, toPort, bends: retained.waypoints,
        labelBounds: retained.labelBounds },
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
    const geometry = lock ? { x: lock.x, y: lock.y, width: lock.w ?? occurrence?.geometry.width ?? 1,
      height: lock.h ?? occurrence?.geometry.height ?? 1 } : occurrence?.geometry;
    const date = entity.attributes.createdAt;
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
      ...(choice && date?.kind === "date" && { start: Date.parse(date.value) }),
      ...(occurrence && {
        ...(!computed && { authored: geometry! }),
        ...(computed && (manual.has(id) || lock || choice.layout === "file" && !choice.manual) && { manual: geometry! }),
        pins: entity.profile === "archimate@2" ? { document, entity: entity.id } :
          choice && entity.profile === "erd@1" ? { document, entity: entity.id, hasFieldRows: tablesWithRows?.has(entity.id) } :
          { align: presentation?.align ?? "center" },
      }),
    });
  }
  return { cards: [...cards, ...junctions], links, ...(choice && cards.some(card => card.start !== undefined) &&
    { axis: { unit: "ms", base: 0 } as const }) };
}
