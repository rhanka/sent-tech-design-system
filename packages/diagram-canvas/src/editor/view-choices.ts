import { createPlacement, type DiagramPlacement, type ViewRef } from "@sentropic/diagram-core";
import { layoutNames, missingLayoutData, notationNames } from "../views/choices.js";
import type { LayoutId, NotationId } from "../views/index.js";
import { projectGraph, sourceForView } from "../views/project.js";
import type { EditorProjectV2, LayoutSnapshot } from "./core/v2.js";
import { reason, refuse } from "./messages.js";

export type ViewChoice = { kind: "set-layout"; layout: LayoutId } | { kind: "set-notation"; notation: NotationId };

export function choices(project: EditorProjectV2, id: ViewRef, locale?: string) {
  const state = project.settings[id]!;
  const graph = projectGraph(sourceForView(project, id));
  const positioned = state.layout === "file" || !!Object.keys(state.inactive.file?.boxes ?? {}).length;
  const lang = locale?.toLowerCase().startsWith("fr") ? 1 : 0;
  return {
    layouts: (Object.keys(layoutNames) as LayoutId[]).map(value => {
      const code = value === state.layout ? undefined : missingLayoutData(value, graph, positioned);
      return { value, label: layoutNames[value][lang], reason: code && reason(locale, code) };
    }),
    notations: (Object.keys(notationNames) as NotationId[]).map(value => ({ value, label: notationNames[value][lang] })),
  };
}

export function changeChoice(p: EditorProjectV2, id: ViewRef, action: ViewChoice) {
  const state = p.settings[id]!;
  const update = (next: typeof state) => ({ ...p, settings: { ...p.settings, [id]: { ...next, version: state.version + 1 } } });
  const affected = [id];
  if (action.kind === "set-notation") {
    if (!Object.hasOwn(notationNames, action.notation)) refuse("unsupported");
    if (action.notation === state.notation) refuse("unchanged");
    return { project: update({ ...state, notation: action.notation }), affected };
  }
  if (action.layout === state.layout) refuse("unchanged");
  const option = choices(p, id).layouts.find(option => option.value === action.layout);
  if (!option) refuse("unsupported");
  if (option.reason) refuse(option.reason.code);

  const view = p.views[id]!, entities = Object.values(view.entityOccurrences), links = Object.values(view.relationOccurrences);
  const outgoing: LayoutSnapshot = {
    boxes: Object.fromEntries(entities.map(o => [o.id, o.geometry])),
    bends: Object.fromEntries(links.flatMap(o => o.waypoints === undefined ? [] : [[o.id, o.waypoints]])),
    placement: p.placements[id] ?? createPlacement({ viewId: id, documentId: p.document.documentId }),
    ...(state.manual && { manual: state.manual }),
    ...(p.placements[id] === undefined && { noPlacement: true }),
  };
  const incoming = state.inactive[action.layout];
  const inactive = { ...state.inactive, [state.layout]: outgoing };
  delete inactive[action.layout];
  const { manual: _manual, ...next } = state;
  const manual = incoming?.manual ?? Object.keys(incoming?.boxes ?? {});
  const project = update({ ...next, layout: action.layout, inactive, ...(action.layout !== "architecture" && { manual }) });
  const placements: Record<string, DiagramPlacement> = { ...p.placements };
  delete placements[id];
  if (incoming && !incoming.noPlacement) placements[id] = incoming.placement;
  return { project: { ...project, placements, views: { ...p.views, [id]: { ...view,
    entityOccurrences: Object.fromEntries(entities.map(o => [o.id, { ...o, geometry: incoming?.boxes[o.id] ?? o.geometry }])),
    relationOccurrences: Object.fromEntries(links.map(({ waypoints: _waypoints, ...o }) =>
      [o.id, Object.hasOwn(incoming?.bends ?? {}, o.id) ? { ...o, waypoints: incoming!.bends[o.id]! } : o])),
  } } }, affected };
}
