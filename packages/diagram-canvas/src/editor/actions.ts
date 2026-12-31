/** Resolve every UI request against the retained view. Never trust an endpoint, type or
 * semantic ID supplied by a projection. A candidate has no effect until the session commits it. */
import {
  allProfilesRegistry, applyTransaction, createPlacement, entityRef, occurrenceRef, relationRef,
  type AttributeValue, type Command, type OccurrenceRef, type Point, type ViewDocument, type ViewRef,
} from "@sentropic/diagram-core";
import { collectSubtreeOccurrences, type EditorAction, type EditorPack, type EditorPackContext,
  type EditorReason, type EditorRelationEnd } from "./core/contracts.js";
import { editorBindings, editorDigest, EDITOR_GEOMETRY_LIMIT } from "./core/project.js";
import type { EditorProjectV2 } from "./core/v2.js";
import { refuse } from "./messages.js";
import type { Geometry } from "@sentropic/diagram-core";
import { changeChoice, type ViewChoice } from "./view-choices.js";
import { bpmnNameField } from "./packs/bpmn/gestures.js";
import { BPMN_FILE_SCALE } from "../views/io/bpmn-coverage.js";
import type { Card, ViewPlan } from "../views/index.js";
import { tightest, wrapText } from "../views/text.js";
import { resizeEdges, resizeGeometry, type ResizeEdge } from "./resize.js";
import { deleteModel, type DeleteContents } from "./delete-model.js";

export type ViewAction = ViewChoice
  | { kind: "add"; type: string; name?: string; operator?: "and" | "or"; at: Point; parent?: OccurrenceRef }
  | { kind: "rename"; id: OccurrenceRef; name: string }
  | { kind: "connect"; type: string; ends: readonly OccurrenceRef[]; label?: string }
  | { kind: "reconnect"; id: OccurrenceRef; role: "source" | "target"; to: OccurrenceRef; point?: Point }
  | { kind: "route"; id: OccurrenceRef; points: readonly Point[] }
  | { kind: "move-label"; id: OccurrenceRef; bounds: Geometry }
  | { kind: "change-type"; id: OccurrenceRef; type: string }
  | { kind: "remove"; id: OccurrenceRef }
  | { kind: "delete-model"; id: OccurrenceRef; contents?: DeleteContents; acknowledgeWarnings?: boolean }
  | { kind: "resize"; id: OccurrenceRef; edge: ResizeEdge; delta: Point; fixedRatio: boolean }
  | { kind: "move"; ids: readonly OccurrenceRef[]; delta: Point };

export const permission = (a: ViewAction): EditorAction =>
  a.kind === "rename" ? "edit-label" : a.kind === "change-type" ? "retype" :
    a.kind === "delete-model" ? "remove" :
    a.kind === "reconnect" ? "connect" : a.kind === "route" || a.kind === "move-label" || a.kind === "resize" ? "move" : a.kind;

export function context(p: EditorProjectV2, activeViewId: ViewRef): EditorPackContext {
  return { document: p.document, views: p.views, placements: p.placements, activeViewId,
    collapsed: p.folds[activeViewId] ?? [], folds: p.folds };
}

function requireLegal(option?: { legal: boolean; reasons: readonly EditorReason[] }) {
  if (option?.legal) return;
  const detail = option?.reasons[0];
  refuse(detail?.code ?? "unsupported", detail);
}

function end(ctx: EditorPackContext, id: OccurrenceRef, role: string): EditorRelationEnd {
  const view = ctx.views[ctx.activeViewId]!;
  const target = view.entityOccurrences[id]?.entity ?? view.portOccurrences[id]?.port;
  if (!target) refuse("missing");
  return { occurrence: id, role, target };
}

// Only generic associations repeat the same role. ArchiMate associations are ordered pairs.
const roleFor = (pack: EditorPack, type: string, i: number) =>
  pack.profile === "generic@2" && type === "association" ? "member" : i === 0 ? "source" : "target";

export function targets(pack: EditorPack, ctx: EditorPackContext, type: string, selected: readonly OccurrenceRef[]) {
  const role = roleFor(pack, type, selected.length);
  const selectedEnds = selected.map((id, i) => end(ctx, id, roleFor(pack, type, i)));
  return pack.legalEnds({ context: ctx, selectedEnds, role, relationType: type });
}

export function kinds(pack: EditorPack, ctx: EditorPackContext, ids: readonly OccurrenceRef[]) {
  const ends = ids.map((id, i) => end(ctx, id, i ? "target" : "source"));
  const options = pack.relationKinds({ context: ctx, ends });
  if (pack.profile !== "generic@2") return options;
  const members = pack.relationKinds({ context: ctx, ends: ends.map(e => ({ ...e, role: "member" })) });
  const association = members.find(m => m.relationType === "association");
  return options.map(o => o.relationType !== "association" ? o : association ?? {
    ...o, legal: false, reasons: [{ code: "unsupported", message: "An association is unavailable for these members." }],
  });
}

type LinkEnd = "source" | "target";

function endpointIndex<T extends { role: string }>(ends: readonly T[], side: LinkEnd) {
  if (ends.length !== 2) return -1;
  return ends.every(end => end.role === "member") ? (side === "source" ? 0 : 1) : ends.findIndex(end => end.role === side);
}

function matchingOccurrences(drawing: ViewDocument, target: EditorRelationEnd["target"]) {
  return [...Object.values(drawing.entityOccurrences).filter(o => o.entity === target).map(o => o.id),
    ...Object.values(drawing.portOccurrences).filter(o => o.port === target).map(o => o.id)];
}

function trimOldEnd(points: readonly Point[], box: Geometry | undefined, side: LinkEnd, bpmn: boolean) {
  if (!box || !points.length) return points;
  const path = side === "source" ? points : [...points].reverse();
  const first = bpmn ? 1 : 0;
  const last = bpmn ? path.length - 1 : path.length;
  let i = first;
  for (; i < last; i++) {
    const { x, y } = path[i]!;
    if (x < box.x || x > box.x + box.width || y < box.y || y > box.y + box.height) break;
  }
  if (i === first) return points;
  const remaining = [...path.slice(0, first), ...path.slice(i)];
  return side === "source" ? remaining : remaining.reverse();
}

export function reconnectTargets(pack: EditorPack, ctx: EditorPackContext, id: OccurrenceRef, side: LinkEnd) {
  const view = ctx.views[ctx.activeViewId]!;
  const edge = view.relationOccurrences[id];
  const relation = edge && ctx.document.relations[edge.relation];
  if (!edge || !relation || edge.endpoints.length !== 2 || relation.endpoints.length !== 2) return [];
  const index = endpointIndex(edge.endpoints, side), semanticIndex = endpointIndex(relation.endpoints, side);
  const changing = edge.endpoints[index], kept = edge.endpoints[1 - index], semantic = relation.endpoints[semanticIndex];
  if (!changing || !kept || !semantic || !(view.entityOccurrences[kept.occurrence] || view.portOccurrences[kept.occurrence])) return [];
  const { [relation.id]: _, ...relations } = ctx.document.relations;
  const withoutEdge = { ...ctx, document: { ...ctx.document, relations } };
  const otherDrawings = Object.values(ctx.views).filter(drawing => Object.values(drawing.relationOccurrences)
    .some(o => o.relation === relation.id && (o.id !== id || drawing.viewId !== view.viewId)));
  const opposite = end(ctx, kept.occurrence, kept.role);
  const defaultSource = pack.profile === "bpmn@3" && side === "source" && Object.values(relations)
    .some(r => r.type === "DefaultFlow" && r.endpoints.some(e => e.role === "flow" && e.target === relation.id));
  return pack.legalEnds({ context: withoutEdge, relationType: relation.type, role: changing.role, selectedEnds: [opposite] })
    .map(option => {
      if (!option.legal) return option;
      if (option.occurrence === changing.occurrence)
        return { ...option, legal: false, reasons: [{ code: "unchanged", message: "The drawing is already in this state." }] };
      if (defaultSource && option.target !== semantic.target)
        return { ...option, legal: false, reasons: [{ code: "bpmn-default-source", message: "A default flow must keep its source." }] };
      if (option.target !== semantic.target && otherDrawings.some(drawing => matchingOccurrences(drawing, option.target).length !== 1))
        return { ...option, legal: false, reasons: [{ code: "reconnect-other-view", message: "Choose an end represented once in each affected view." }] };
      if (pack.profile === "bpmn@3") return option;
      const candidate = end(ctx, option.occurrence, changing.role);
      const pair = side === "source" ? [candidate, opposite] : [opposite, candidate];
      const rule = pack.relationKinds({ context: withoutEdge, ends: pair }).find(kind => kind.relationType === relation.type);
      return rule && !rule.legal ? { ...option, legal: false, reasons: rule.reasons } : option;
    });
}

function label(pack: EditorPack, kind: "entity" | "relation", type: string, value: string) {
  const key = pack.profile === "bpmn@3" ? bpmnNameField(type) : kind === "entity" ? "name" : "label";
  const field = pack.fields({ kind, type }).find(f => f.name === key);
  if (!field) refuse("unsupported");
  if (!value.trim() && field.required) refuse("name-required");
  if (field.maxLength && value.length > field.maxLength) refuse("label-too-long");
  return { [key]: { kind: "text", value } } as const;
}

function newId(p: EditorProjectV2, view: ViewDocument, sequence: number) {
  for (let n = sequence; ; n++) {
    const local = "edit-" + n, occurrence = occurrenceRef(local);
    if (!p.document.entities[entityRef(local)] && !p.document.relations[relationRef(local)] &&
        !view.entityOccurrences[occurrence] && !view.portOccurrences[occurrence] && !view.relationOccurrences[occurrence])
      return local;
  }
}

export function execute(p: EditorProjectV2, viewId: ViewRef, pack: EditorPack, actor: string, sequence: number, a: ViewAction,
  boxes?: ReadonlyMap<string, Geometry>, drawn?: ViewPlan) {
  const ctx = context(p, viewId), view = p.views[viewId]!, profile = p.profile;
  function semantic(commands: Command[], affected: string[], source = view) {
    const result = applyTransaction({ document: p.document, views: { ...p.views, [viewId]: source } },
      { commandId: "edit-" + sequence, author: actor, baseRevision: p.document.revision, commands },
      { registry: allProfilesRegistry, bindings: editorBindings(profile) });
    if (result.status === "rejected") refuse(result.diagnostics[0]?.code ?? "invalid", result.diagnostics[0]);
    const project = { ...p, ...result.state };
    return { project: view === project.views[viewId] ? project : advance(project, viewId), affected };
  }

  switch (a.kind) {
    case "set-layout":
    case "set-notation": return changeChoice(p, viewId, a);
    case "add": {
      const type = a.type, item = pack.palette.find(row => row.id === type);
      if (!item) refuse("unsupported");
      const attrs: Record<string, AttributeValue> = {};
      for (const field of pack.fields({ kind: "entity", type })) {
        if (field.name === "name" && (field.required || a.name !== undefined))
          Object.assign(attrs, label(pack, "entity", type, a.name ?? ""));
        if (field.kind === "enum") {
          const value = field.name === "operator" ? a.operator : field.options?.length === 1 ? field.options[0] : undefined;
          if (value && field.options?.includes(value)) attrs[field.name] = { kind: "enum", value };
          else if (field.required) refuse("junction-operator-required");
        }
      }
      const local = newId(p, view, sequence), entity = entityRef(local), id = occurrenceRef(local);
      const commands: Command[] = [{ kind: "create-entity", entity: { id: entity, profile, type, attributes: attrs } }];
      let source = view, group: string | undefined;
      const affected: string[] = [id, entity];
      if (a.parent) {
        const parent = view.entityOccurrences[a.parent];
        if (!parent || !pack.palette.some(row => row.isContainer && row.id === p.document.entities[parent.entity]?.type)) refuse("parent");
        group = Object.values(view.groups).find(g => g.occurrence === a.parent)?.id;
        if (!group) {
          group = "group-" + local;
          if (view.groups[group]) refuse("parent");
          source = { ...view, groups: { ...view.groups, [group]: { id: group, occurrence: a.parent } } };
        }
        const containment = relationRef(local);
        commands.push({ kind: "create-relation", relation: { id: containment, profile, attributes: {},
          type: profile === "generic@2" ? "contains" : "groupingContainment",
          endpoints: [{ role: "parent", target: parent.entity }, { role: "child", target: entity }] } });
        affected.push(a.parent, containment);
      }
      const { width, height } = item.defaultSize ?? { width: 160, height: 96 };
      const geometry = { x: a.at.x, y: a.at.y, width, height };
      commands.push({ kind: "create-occurrence", view: viewId, occurrence: { of: "entity",
        occurrence: { id, entity, geometry, ...(group && { group }) } } });
      const result = semantic(commands, affected, source);
      return { ...result, project: markManual(result.project, viewId, [id]) };
    }
    case "connect": {
      const type = a.type;
      requireLegal(kinds(pack, ctx, a.ends).find(o => o.relationType === type));
      const ends = a.ends.map((id, i) => {
        requireLegal(targets(pack, ctx, type, a.ends.slice(0, i)).find(o => o.occurrence === id));
        return end(ctx, id, roleFor(pack, type, i));
      });
      const local = newId(p, view, sequence), relation = relationRef(local), id = occurrenceRef(local);
      const attributes = a.label === undefined ? {} : label(pack, "relation", type, a.label);
      return semantic([
        { kind: "create-relation", relation: { id: relation, profile, type, attributes,
          endpoints: ends.map(({ role, target }) => ({ role, target })) } },
        { kind: "create-occurrence", view: viewId, occurrence: { of: "relation", occurrence: { id, relation,
          endpoints: ends.map(({ role, occurrence }) => ({ role, occurrence })) } } },
      ], [id, relation, ...a.ends]);
    }
    case "rename": {
      const entity = view.entityOccurrences[a.id]?.entity, relation = view.relationOccurrences[a.id]?.relation;
      if (entity) {
        const e = p.document.entities[entity]!;
        const field = e.attributes[profile === "bpmn@3" ? bpmnNameField(e.type) : "name"];
        if (field?.kind === "text" && field.value === a.name) refuse("unchanged");
        return semantic([{ kind: "update-entity-attributes", entity, attributes: label(pack, "entity", e.type, a.name) }], [a.id, entity]);
      }
      if (!relation) refuse("missing");
      const r = p.document.relations[relation]!;
      if (profile === "archimate@2") {
        const occurrence = view.relationOccurrences[a.id]!;
        if ((occurrence.label ?? "") === a.name) refuse("unchanged");
        if (a.name.length > 200) refuse("label-too-long");
        return { project: advance({ ...p, views: { ...p.views, [viewId]: { ...view, relationOccurrences: {
          ...view.relationOccurrences, [a.id]: { ...occurrence, label: a.name },
        } } } }, viewId), affected: [a.id] };
      }
      const field = r.attributes[profile === "bpmn@3" ? "name" : "label"];
      if (field?.kind === "text" && field.value === a.name) refuse("unchanged");
      return semantic([{ kind: "update-relation", relation, attributes: label(pack, "relation", r.type, a.name) }], [a.id, relation]);
    }
    case "route": {
      const edge = view.relationOccurrences[a.id];
      if (!edge) refuse("missing");
      if (!a.points.every(point => [point.x, point.y].every(n => Number.isFinite(n) && Math.abs(n) <= EDITOR_GEOMETRY_LIMIT)))
        refuse("geometry");
      if (editorDigest(edge.waypoints ?? []) === editorDigest(a.points)) refuse("unchanged");
      return semantic([{ kind: "move-occurrence", view: viewId, occurrence: a.id,
        placement: { kind: "waypoints", waypoints: a.points } }], [a.id]);
    }
    case "move-label": {
      const edge = view.relationOccurrences[a.id], card = view.entityOccurrences[a.id];
      if (!edge && (!card || !profile.startsWith("bpmn@"))) refuse("missing");
      const { width, height } = a.bounds;
      if (width <= 0 || height <= 0 || !Object.values(a.bounds).every(n => Number.isFinite(n) && Math.abs(n) <= EDITOR_GEOMETRY_LIMIT))
        refuse("geometry");
      if (editorDigest((edge ?? card)!.labelBounds ?? null) === editorDigest(a.bounds)) refuse("unchanged");
      const next = edge ? { ...view, relationOccurrences: { ...view.relationOccurrences,
        [a.id]: { ...edge, labelBounds: a.bounds } } } : { ...view, entityOccurrences: { ...view.entityOccurrences,
        [a.id]: { ...card!, labelBounds: a.bounds } } };
      return { project: advance({ ...p, views: { ...p.views, [viewId]: next } }, viewId), affected: [a.id] };
    }
    case "reconnect": {
      const edge = view.relationOccurrences[a.id];
      const relation = edge && p.document.relations[edge.relation];
      if (!edge || !relation) refuse("missing");
      const previous = edge.endpoints[endpointIndex(edge.endpoints, a.role)];
      if (previous?.occurrence === a.to) refuse("unchanged");
      requireLegal(reconnectTargets(pack, ctx, a.id, a.role).find(option => option.occurrence === a.to));
      const target = end(ctx, a.to, a.role).target;
      const changedIndex = endpointIndex(relation.endpoints, a.role);
      const endpoints = relation.endpoints.map((endpoint, i) => i === changedIndex ? { ...endpoint, target } : endpoint);
      const semanticChange = endpoints.some((endpoint, i) => endpoint.target !== relation.endpoints[i]!.target);
      const affected: string[] = [relation.id, a.to];
      const views = Object.fromEntries(Object.entries(p.views).map(([key, drawing]) => {
        const occurrences = { ...drawing.relationOccurrences };
        let changed = false;
        for (const item of Object.values(occurrences)) {
          if (item.relation !== relation.id || (item.id !== a.id || key !== viewId) && !semanticChange) continue;
          const selected: boolean = key === viewId && item.id === a.id;
          const previousEnd = item.endpoints[endpointIndex(item.endpoints, a.role)];
          if (!previousEnd) continue;
          const possible: OccurrenceRef[] = selected ? [a.to] : matchingOccurrences(drawing, target);
          if (possible.length !== 1) refuse("reconnect-other-view");
          const occurrence = possible[0]!;
          const box = drawing.entityOccurrences[occurrence]?.geometry;
          const oldOwner = drawing.portOccurrences[previousEnd.occurrence]?.ownerOccurrence ?? previousEnd.occurrence;
          const oldBox = profile !== "bpmn@3" && selected ? boxes?.get(oldOwner) ?? drawing.entityOccurrences[oldOwner]?.geometry
            : drawing.entityOccurrences[oldOwner]?.geometry;
          const waypoints = item.waypoints && trimOldEnd(item.waypoints, oldBox, a.role, profile === "bpmn@3");
          const dock = box && waypoints && waypoints.length >= 2 && profile === "bpmn@3" ? (() => {
            const point = selected && a.point || { x: box.x + box.width / 2, y: box.y + box.height / 2 };
            const x = Math.max(box.x, Math.min(box.x + box.width, point.x));
            const y = Math.max(box.y, Math.min(box.y + box.height, point.y));
            const boundary = [{ x: box.x, y }, { x: box.x + box.width, y }, { x, y: box.y }, { x, y: box.y + box.height }]
              .sort((a, b) => Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y))[0]!;
            const index = a.role === "source" ? 0 : waypoints.length - 1;
            return waypoints.map((p, i) => i === index ? boundary : p);
          })() : undefined;
          occurrences[item.id] = { ...item,
            endpoints: item.endpoints.map(endpoint => endpoint === previousEnd ? { role: endpoint.role, occurrence } : endpoint),
            ...(waypoints && { waypoints: dock ?? waypoints }) };
          affected.push(item.id, previousEnd.occurrence);
          changed = true;
        }
        return [key, changed ? { ...drawing, relationOccurrences: occurrences } : drawing] as const;
      }));
      const candidate = { ...p, views };
      if (!semanticChange) return { project: advance(candidate, viewId), affected };
      const result = applyTransaction({ document: p.document, views },
        { commandId: "edit-" + sequence, author: actor, baseRevision: p.document.revision,
          commands: [{ kind: "update-relation", relation: relation.id, endpoints }] },
        { registry: allProfilesRegistry, bindings: editorBindings(profile) });
      if (result.status === "rejected") refuse(result.diagnostics[0]?.code ?? "invalid", result.diagnostics[0]);
      return { project: advance({ ...candidate, ...result.state }, viewId), affected };
    }
    case "change-type": {
      const entity = view.entityOccurrences[a.id]?.entity;
      if (!entity) refuse("missing");
      const option = pack.retypes({ context: ctx, entity, targetType: a.type })[0];
      requireLegal(option);
      return semantic([{ kind: "retype-entity", entity, type: a.type, attributes: option!.attributeMapping ?? {} }], [a.id, entity]);
    }
    case "remove": return remove(p, view, a.id);
    case "delete-model": return deleteModel(p, view, a.id, actor, sequence, a.contents);
    case "resize": return resize(p, view, a, drawn);
    case "move": return move(p, view, a.ids, a.delta, boxes);
  }
}

function advance(p: EditorProjectV2, id: ViewRef) {
  const state = p.settings[id]!;
  return { ...p, settings: { ...p.settings, [id]: { ...state, version: state.version + 1 } } };
}

function markManual(p: EditorProjectV2, id: ViewRef, ids: Iterable<string>) {
  const state = p.settings[id]!;
  if (state.layout === "architecture") return p;
  const manual = [...new Set([...state.manual ?? [], ...ids])];
  return { ...p, settings: { ...p.settings, [id]: { ...state, manual } } };
}

function retainArchitecture(p: EditorProjectV2, view: ViewDocument, moved: ReadonlySet<OccurrenceRef>) {
  const viewId = view.viewId, state = p.settings[viewId]!;
  if (state.layout === "architecture") return p;
  const previous = state.inactive.architecture;
  const missing = [...moved].filter(id => !Object.hasOwn(previous?.boxes ?? {}, id));
  if (!missing.length) return p;
  const placement = p.placements[viewId];
  const snapshot = previous ?? {
    placement: placement ?? createPlacement({ viewId, documentId: p.document.documentId }), bends: {}, boxes: {},
    ...(placement === undefined && { noPlacement: true as const }),
  };
  const boxes = { ...snapshot.boxes, ...Object.fromEntries(missing.map(id => [id, view.entityOccurrences[id]!.geometry])) };
  return { ...p, settings: { ...p.settings, [viewId]: { ...state,
    inactive: { ...state.inactive, architecture: { ...snapshot, boxes } },
  } } };
}

function resizeTarget(p: EditorProjectV2, view: ViewDocument, a: Extract<ViewAction, { kind: "resize" }>,
  drawn?: ViewPlan) {
  const boxes = drawn?.facts.boxes ?? [];
  const item = view.entityOccurrences[a.id];
  const box = boxes.find(b => b.id === a.id);
  if (!item || !box) refuse("missing");
  const file = p.bpmnViews?.[view.viewId];
  if ((!file && !box.container) || box.strip || box.hung) refuse("unsupported");
  if (!Object.hasOwn(resizeEdges, a.edge) || !Number.isFinite(a.delta.x) || !Number.isFinite(a.delta.y)) refuse("geometry");
  const entity = p.document.entities[item.entity]!;
  const title = entity.attributes[bpmnNameField(entity.type)];
  const name = title?.kind === "text" ? title.value : "";
  const scale = file ? BPMN_FILE_SCALE : 1;
  const base = box.rect;
  const card = drawn?.root.children?.find(shape => shape.attrs["data-card"] === a.id);
  const face = card?.children?.find(shape => shape.tag === "svg") ?? card;
  const titleSizes = face?.children?.filter(shape => shape.attrs["data-slot"] === "title")
    .map(shape => Number(shape.attrs["font-size"])) ?? [];
  const font = Math.max(file ? Math.round(12 * scale) : 28, ...titleSizes);
  const task = file && (box.type.endsWith("task") || box.type === "call" || box.type.includes("subprocess"));
  const pad = file ? 14 * scale : 48;
  const minWidth = Math.max(file ? 32 * scale : 120, box.headerSide === "left" || !box.container && !task && box.type !== "annotation"
    ? 0 : Math.min(base.width, Math.max(tightest(name, "title", font), tightest(name, "body", font)) + pad));
  const lines = task ? wrapText(name, "body", font, minWidth - pad).length : 1;
  const minHeight = Math.max(file ? 24 * scale : 72, task ? lines * (font + 5) + 32
    : box.headerSide === "left" ? tightest(name, "title", 28, 2) + 92 : 0);
  const children = boxes.filter(b => b.parents.includes(a.id) && !b.hung).map(b => b.rect);
  const contents = children.length ? {
    x: Math.min(...children.map(b => b.x)),
    y: Math.min(...children.map(b => b.y)),
    width: Math.max(...children.map(b => b.x + b.width)) - Math.min(...children.map(b => b.x)),
    height: Math.max(...children.map(b => b.y + b.height)) - Math.min(...children.map(b => b.y)),
  } : undefined;
  // Keep the authored inset where a child's edge already reaches the frame.
  const margin = file ? 0 : 24;
  if (contents) {
    contents.width += Math.min(margin, Math.max(0, base.x + base.width - contents.x - contents.width));
    contents.height += Math.min(margin, Math.max(0, base.y + base.height - contents.y - contents.height));
  }
  const constrained = resizeGeometry(base, a.edge, a.delta, a.fixedRatio || box.outline === "ellipse",
    { width: minWidth, height: minHeight }, contents);
  return { item, file, base, constrained, scale };
}

export function resizePreview(p: EditorProjectV2, viewId: ViewRef, a: Extract<ViewAction, { kind: "resize" }>,
  drawn: ViewPlan) {
  return resizeTarget(p, p.views[viewId]!, a, drawn).constrained;
}

/** V.ExactBoxes, V.ExactRoutes, F.dc.Bounds.{x,y,width,height},
 * F.di.Edge.waypoint, F.dc.Point.{x,y}, F.bpmn.BoundaryEvent.attachedToRef. */
function resize(p: EditorProjectV2, view: ViewDocument, a: Extract<ViewAction, { kind: "resize" }>, drawn?: ViewPlan) {
  const { item, file, base, constrained, scale } = resizeTarget(p, view, a, drawn);
  if (editorDigest(constrained) === editorDigest(base)) refuse("unchanged");
  const original = item.geometry;
  const retained = p.settings[view.viewId]!.layout === "architecture";
  const geometry = file || retained ? {
    x: original.x + (constrained.x - base.x) / scale, y: original.y + (constrained.y - base.y) / scale,
    width: file ? constrained.width / scale : original.width + constrained.width - base.width,
    height: file ? constrained.height / scale : original.height + constrained.height - base.height,
  } : constrained;
  if (geometry.width <= 0 || geometry.height <= 0 ||
      Object.values(geometry).some(value => !Number.isFinite(value) || Math.abs(value) > EDITOR_GEOMETRY_LIMIT))
    refuse("geometry");
  const entityOccurrences = { ...view.entityOccurrences, [a.id]: { ...item, geometry } };
  const relationOccurrences = { ...view.relationOccurrences };
  const affected = new Set<string>([a.id]);
  if (file) {
    const byKey = new Map(file.placements), key = file.placements.find(([, id]) => id === a.id)?.[0];
    const attachedEntities = new Set(Object.values(p.document.relations)
      .filter(relation => relation.type === "BorderAttachment" && relation.endpoints.some(end => end.role === "activity" && end.target === item.entity))
      .flatMap(relation => relation.endpoints.filter(end => end.role === "event").map(end => end.target)));
    const follow = (at: Point) => ({
      x: geometry.x + (at.x - original.x) * geometry.width / original.width,
      y: geometry.y + (at.y - original.y) * geometry.height / original.height,
    });
    const transforms = new Map<OccurrenceRef, (at: Point) => Point>([[a.id, follow]]);
    for (const card of file.graph.cards) {
      const id = byKey.get(card.id);
      const attached = id && entityOccurrences[id];
      if (!(key && card.attach === key) && !(attached && attachedEntities.has(attached.entity))) continue;
      if (!attached || !id) refuse("bpmn-move-child");
      const bounds = attached.geometry, centre = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      const moved = follow(centre);
      const translate = (at: Point) => ({ x: at.x + moved.x - centre.x, y: at.y + moved.y - centre.y });
      transforms.set(id, translate);
      entityOccurrences[id] = { ...attached, geometry: { ...bounds, ...translate(bounds) },
        ...(attached.labelBounds && { labelBounds: { ...attached.labelBounds, ...translate(attached.labelBounds) } }) };
      affected.add(id);
    }
    for (const edge of Object.values(relationOccurrences)) {
      const from = edge.endpoints.find(end => end.role === "source");
      const to = edge.endpoints.find(end => end.role === "target");
      const start = from && transforms.get(from.occurrence), end = to && transforms.get(to.occurrence);
      if (!edge.waypoints || !start && !end) continue;
      relationOccurrences[edge.id] = { ...edge, waypoints: edge.waypoints.map((point, i, all) =>
        i === 0 && start ? start(point) : i === all.length - 1 && end ? end(point) : point) };
      affected.add(edge.id);
    }
  }
  const id = view.viewId, placement = p.placements[id] ??
    (!file && !retained ? createPlacement({ viewId: id, documentId: p.document.documentId }) : undefined);
  const previousLock = placement?.locks[a.id];
  const pin = previousLock && retained ? {
    x: previousLock.x + geometry.x - original.x, y: previousLock.y + geometry.y - original.y,
    w: (previousLock.w ?? original.width) + geometry.width - original.width,
    h: (previousLock.h ?? original.height) + geometry.height - original.height,
  } : {
    x: geometry.x, y: geometry.y, w: geometry.width, h: geometry.height,
  };
  const project = advance({ ...retainArchitecture(p, view, new Set([a.id])),
    views: { ...p.views, [id]: { ...view, entityOccurrences, relationOccurrences } },
    ...((previousLock || (!file && !retained)) && { placements: { ...p.placements, [id]: { ...placement!, locks: { ...placement!.locks,
      [a.id]: { occurrence: a.id, ...pin },
    } } } }),
  }, id);
  return { project: markManual(project, id, [a.id]), affected: [...affected] };
}

/** Remove a drawing and its dependent drawings only. No cascading semantic deletion. */
function remove(p: EditorProjectV2, view: ViewDocument, id: OccurrenceRef) {
  if (!view.entityOccurrences[id] && !view.relationOccurrences[id]) refuse("missing");
  if (collectSubtreeOccurrences(view, id).length > 1) refuse("populated");
  const ids = new Set([id]), key = view.viewId;
  for (const port of Object.values(view.portOccurrences)) if (port.ownerOccurrence === id) ids.add(port.id);
  for (let grown = true; grown;) {
    grown = false;
    for (const r of Object.values(view.relationOccurrences)) {
      if (!ids.has(r.id) && r.endpoints.some(e => ids.has(e.occurrence) || (e.sourceOccurrence !== undefined && ids.has(e.sourceOccurrence)))) {
        ids.add(r.id);
        grown = true;
      }
    }
  }
  const keep = <T>(map: Readonly<Record<string, T>>) =>
    Object.fromEntries(Object.entries(map).filter(([k]) => !ids.has(k as OccurrenceRef)));
  const groups = Object.fromEntries(Object.entries(view.groups).filter(([, g]) => g.occurrence !== id));
  const next = { ...view, groups, entityOccurrences: keep(view.entityOccurrences), portOccurrences: keep(view.portOccurrences),
    relationOccurrences: keep(view.relationOccurrences) };
  const placement = p.placements[key], state = p.settings[key]!;
  const withoutRemoved = (manual?: readonly string[]) => manual && { manual: manual.filter(key => !ids.has(key as OccurrenceRef)) };
  const inactive = Object.fromEntries(Object.entries(state.inactive).map(([layout, s]) => [layout, {
    ...s, ...withoutRemoved(s.manual), boxes: keep(s.boxes), bends: keep(s.bends),
    placement: { ...s.placement, locks: keep(s.placement.locks) },
  }]));
  const parents = new Set(Object.values(next.entityOccurrences).map(o => o.group && groups[o.group]?.occurrence));
  const folds = (p.folds[key] ?? []).filter(o => parents.has(o));
  const project = advance({ ...p, views: { ...p.views, [key]: next }, folds: { ...p.folds, [key]: folds },
    settings: { ...p.settings, [key]: { ...state, ...withoutRemoved(state.manual), inactive } },
    placements: placement ? { ...p.placements, [key]: { ...placement, locks: keep(placement.locks) } } : p.placements }, key);
  return { project, affected: [...ids] };
}

function move(p: EditorProjectV2, view: ViewDocument, ids: readonly OccurrenceRef[], delta: Point,
  boxes?: ReadonlyMap<string, Geometry>) {
  if (!Number.isFinite(delta.x) || !Number.isFinite(delta.y)) refuse("geometry");
  if (!delta.x && !delta.y) refuse("unchanged");
  if (!ids.length || ids.some(id => !view.entityOccurrences[id])) refuse("missing");
  if (p.bpmnViews) return moveFileItems(p, view, ids, delta);
  const moved = new Set(ids.flatMap(id => collectSubtreeOccurrences(view, id)));
  const retained = retainArchitecture(p, view, moved);
  const translate = <T extends Point>(point: T, weight = 1) => {
    const x = point.x + delta.x * weight, y = point.y + delta.y * weight;
    if (Math.max(Math.abs(x), Math.abs(y)) > EDITOR_GEOMETRY_LIMIT) refuse("geometry");
    return { ...point, x, y };
  };
  const entityOccurrences = { ...view.entityOccurrences }, relationOccurrences = { ...view.relationOccurrences };
  for (const id of moved) {
    const occ = entityOccurrences[id]!;
    const { x, y } = boxes?.get(id) ?? occ.geometry;
    entityOccurrences[id] = { ...occ, geometry: translate({ ...occ.geometry, x, y }) };
  }
  for (const port of Object.values(view.portOccurrences)) if (moved.has(port.ownerOccurrence)) moved.add(port.id);
  const affected = new Set(moved);
  for (const r of Object.values(relationOccurrences)) {
    const count = r.endpoints.filter(e => moved.has(e.occurrence)).length;
    if (!count) continue;
    affected.add(r.id);
    const all = count === r.endpoints.length;
    if (all) moved.add(r.id);
    if (r.labelBounds || all && r.waypoints) relationOccurrences[r.id] = { ...r,
      ...(all && r.waypoints && { waypoints: r.waypoints.map(point => translate(point)) }),
      ...(r.labelBounds && { labelBounds: translate(r.labelBounds, count / r.endpoints.length) }),
    };
  }
  const key = view.viewId, placement = p.placements[key];
  const locks = { ...placement?.locks };
  for (const id of moved) if (locks[id]) {
    if (boxes?.has(id)) {
      const { x, y } = entityOccurrences[id]!.geometry;
      locks[id] = { ...locks[id], x, y };
    } else locks[id] = translate(locks[id]);
  }
  const project = markManual(advance({ ...retained, views: { ...p.views, [key]: { ...view, entityOccurrences, relationOccurrences } },
    placements: placement ? { ...p.placements, [key]: { ...placement, locks } } : p.placements }, key), key,
  [...moved].filter(id => view.entityOccurrences[id]));
  return { project, affected: [...affected] };
}

function moveFileItems(p: EditorProjectV2, view: ViewDocument, ids: readonly OccurrenceRef[], delta: Point) {
  const drawing = p.bpmnViews![view.viewId]!;
  const byKey = new Map(drawing.placements);
  const byOccurrence = new Map(drawing.placements.map(([key, occurrence]) => [occurrence, key]));
  const children = new Map<string, Card[]>();
  for (const card of drawing.graph.cards) {
    const parent = card.attach ?? card.parent;
    if (!parent) continue;
    const siblings = children.get(parent);
    if (siblings) siblings.push(card);
    else children.set(parent, [card]);
  }
  const moved = new Set(ids);
  for (const id of moved) for (const card of children.get(byOccurrence.get(id) ?? "") ?? []) {
    const occurrence = byKey.get(card.id);
    if (!occurrence || !view.entityOccurrences[occurrence]) refuse("bpmn-move-child");
    moved.add(occurrence);
  }
  const translate = <T extends Point>(position: T, weight = 1): T =>
    ({ ...position, x: position.x + delta.x * weight / BPMN_FILE_SCALE, y: position.y + delta.y * weight / BPMN_FILE_SCALE });
  const entityOccurrences = { ...view.entityOccurrences }, relationOccurrences = { ...view.relationOccurrences };
  for (const id of moved) {
    const item = entityOccurrences[id]!;
    entityOccurrences[id] = { ...item, geometry: translate(item.geometry),
      ...(item.labelBounds && { labelBounds: translate(item.labelBounds) }) };
  }
  const affected = new Set(moved);
  for (const edge of Object.values(relationOccurrences)) {
    const from = edge.endpoints.some(end => end.role === "source" && moved.has(end.occurrence));
    const to = edge.endpoints.some(end => end.role === "target" && moved.has(end.occurrence));
    if (!from && !to) continue;
    const last = (edge.waypoints?.length ?? 0) - 1;
    relationOccurrences[edge.id] = { ...edge,
      ...(last >= 1 && { waypoints: edge.waypoints!.map((point, index) =>
        (from && to || from && index === 0 || to && index === last) ? translate(point) : point) }),
      ...(edge.labelBounds && { labelBounds: translate(edge.labelBounds, from && to ? 1 : 0.5) }),
    };
    affected.add(edge.id);
  }
  return { project: advance({ ...p, views: { ...p.views, [view.viewId]: { ...view, entityOccurrences, relationOccurrences } } },
    view.viewId), affected: [...affected] };
}
