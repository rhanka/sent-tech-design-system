import { hashContent, type DiagramPlacement, type DiagramPresentation, type DiagramState, type Entity, type OccurrenceRef,
  type Relation, type SemanticDocument, type ViewDocument } from "@sentropic/diagram-core";
import { stateTransitionLabel } from "../presentation/lifecycle.js";
import { languageOf } from "../presentation/diagramSceneLabels.js";
import type { Card, Graph, Link, Rect, Vec } from "./model.js";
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

function bpmnAttachment(project: BpmnProject) {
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

/** Return the untouched source, checking embedded and host-provided payloads alike. */
export function saveBpmnSource(project: BpmnProject, options: { readonly source?: string; readonly locale?: string } = {}): string {
  const attachment = bpmnAttachment(project);
  const source = options.source ?? attachment?.source;
  const fr = languageOf(options.locale) === "fr";
  if (!attachment || source === undefined) throw new Error(fr
    ? "Le fichier BPMN original est manquant."
    : "The original BPMN attachment is missing.");
  if (hashContent(source) !== attachment.contentHash) throw new Error(fr
    ? "La somme de contrôle du fichier BPMN original ne correspond pas."
    : "The original BPMN attachment checksum does not match.");
  if (project.document.revision !== 0 || Object.values(project.views).some(view => view.revision !== 0)) throw new Error(fr
    ? "L’export BPMN prend en charge les projets intacts."
    : "BPMN export supports untouched projects.");
  return source;
}

/** Rebuild the reader's drawing from the saved view, even with detached XML. */
export function sourceForBpmnView(project: BpmnProject, id: string): BpmnDrawing {
  const view = project.views[id], drawing = project.bpmnViews[id];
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
  return { graph: drawing.graph, closed: [...closed], positions: {
    boxes, labels, routes, drawingLinks: drawing.drawingLinks,
    ends: new Map(drawing.graph.links.map(link => [link.id, [link.from, link.to]])),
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
}

export function sourceForView(state: DiagramState & {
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
  return { document: state.document, view, authored: { placement: state.placements?.[id],
    presentation: state.presentations?.[id] ?? view.presentation.diagram, summary: settings?.summary ?? false,
    ...(choice && { choice }) },
    closed: state.folds?.[id] ?? [] };
}

/** Project the selected occurrences. Resolve endpoints by role even when stored in reverse order. */
export function projectGraph({ document, view, authored }: DocumentSource, editable = false): Graph {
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
      marker: number ? { kind: "number", value: number } : icon ? { kind: "icon", name: icon } : undefined,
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
