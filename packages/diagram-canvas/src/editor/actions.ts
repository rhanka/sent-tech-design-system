/** Resolve every UI request against the retained view. Never trust an endpoint, type or
 * semantic ID supplied by a projection. A candidate has no effect until the session commits it. */
import {
  allProfilesRegistry, applyTransaction, createPlacement, entityRef, occurrenceRef, relationRef,
  type AttributeValue, type Command, type OccurrenceRef, type Point, type ViewDocument, type ViewRef,
} from "@sentropic/diagram-core";
import { collectSubtreeOccurrences, type EditorAction, type EditorPack, type EditorPackContext,
  type EditorReason, type EditorRelationEnd } from "./core/contracts.js";
import { editorBindings, EDITOR_GEOMETRY_LIMIT } from "./core/project.js";
import type { EditorProjectV2 } from "./core/v2.js";
import { refuse } from "./messages.js";
import type { Geometry } from "@sentropic/diagram-core";
import { changeChoice, type ViewChoice } from "./view-choices.js";

export type ViewAction = ViewChoice
  | { kind: "add"; type: string; name?: string; operator?: "and" | "or"; at: Point; parent?: OccurrenceRef }
  | { kind: "rename"; id: OccurrenceRef; name: string }
  | { kind: "connect"; type: string; ends: readonly OccurrenceRef[]; label?: string }
  | { kind: "change-type"; id: OccurrenceRef; type: string }
  | { kind: "remove"; id: OccurrenceRef }
  | { kind: "move"; ids: readonly OccurrenceRef[]; delta: Point };

export const permission = (a: ViewAction): EditorAction =>
  a.kind === "rename" ? "edit-label" : a.kind === "change-type" ? "retype" : a.kind;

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

function label(pack: EditorPack, kind: "entity" | "relation", type: string, value: string) {
  const key = kind === "entity" ? "name" : "label";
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
  boxes?: ReadonlyMap<string, Geometry>) {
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
        if (e.attributes.name?.kind === "text" && e.attributes.name.value === a.name) refuse("unchanged");
        return semantic([{ kind: "update-entity-attributes", entity, attributes: label(pack, "entity", e.type, a.name) }], [a.id, entity]);
      }
      if (!relation) refuse("missing");
      const r = p.document.relations[relation]!;
      if (r.attributes.label?.kind === "text" && r.attributes.label.value === a.name) refuse("unchanged");
      return semantic([{ kind: "update-relation", relation, attributes: label(pack, "relation", r.type, a.name) }], [a.id, relation]);
    }
    case "change-type": {
      const entity = view.entityOccurrences[a.id]?.entity;
      if (!entity) refuse("missing");
      const option = pack.retypes({ context: ctx, entity, targetType: a.type })[0];
      requireLegal(option);
      return semantic([{ kind: "retype-entity", entity, type: a.type, attributes: option!.attributeMapping ?? {} }], [a.id, entity]);
    }
    case "remove": return remove(p, view, a.id);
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

/** Remove a drawing and its dependent drawings only. No cascading semantic deletion. */
function remove(p: EditorProjectV2, view: ViewDocument, id: OccurrenceRef) {
  if (!view.entityOccurrences[id] && !view.relationOccurrences[id]) refuse("missing");
  if (collectSubtreeOccurrences(view, id).length > 1) refuse("populated");
  const ids = new Set([id]), key = view.viewId;
  for (const port of Object.values(view.portOccurrences)) if (port.ownerOccurrence === id) ids.add(port.id);
  for (const r of Object.values(view.relationOccurrences)) if (r.endpoints.some(e => ids.has(e.occurrence))) ids.add(r.id);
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
  const moved = new Set(ids.flatMap(id => collectSubtreeOccurrences(view, id)));
  const retained = retainArchitecture(p, view, moved);
  const translate = <T extends Point>(point: T) => {
    const x = point.x + delta.x, y = point.y + delta.y;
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
    if (!r.endpoints.some(e => moved.has(e.occurrence))) continue;
    affected.add(r.id);
    if (r.endpoints.every(e => moved.has(e.occurrence))) {
      moved.add(r.id);
      if (r.waypoints) relationOccurrences[r.id] = { ...r, waypoints: r.waypoints.map(translate) };
    }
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
