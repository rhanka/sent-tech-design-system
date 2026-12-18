import {
  DIAGRAM_PLACEMENT_SCHEMA, parentOccurrenceOf, verifyPlacementLocks,
  type DiagramPlacement, type EntityRef, type OccurrenceRef, type ViewDocument,
} from "@sentropic/diagram-core";
import { rectContainsRect, rectsIntersect } from "../geometry.js";
import type { Rect } from "../transform.js";
import type { ComposedGutter } from "./compose.js";
import type { LayoutOptions } from "./types.js";
import type { LayoutGraph } from "./graph.js";

/** A supplied grid owns placement. Otherwise a retained ArchiMate drawing
 * keeps its coordinates unless the caller explicitly requests repacking. */
export function placementOptions(
  profiles: readonly string[], options: LayoutOptions, view?: ViewDocument,
): LayoutOptions {
  if (options.authoredGeometry === undefined && view && !options.hints?.composition &&
      profiles.length === 1 && profiles[0] === "archimate@2") {
    return { ...options, authoredGeometry: true };
  }
  return options;
}

export function retainedRects(view: ViewDocument, input: true | DiagramPlacement): Map<OccurrenceRef, Rect> | string {
  if (input !== true) {
    if (input.schema !== DIAGRAM_PLACEMENT_SCHEMA || !input.locks) return "invalid placement schema";
    const [problem] = verifyPlacementLocks(input, view);
    if (problem) return problem;
  }
  const rects = new Map<OccurrenceRef, Rect>();
  for (const { id, geometry } of Object.values(view.entityOccurrences)) {
    const lock = input === true ? undefined : input.locks[id];
    const x = lock?.x ?? geometry?.x;
    const y = lock?.y ?? geometry?.y;
    const width = lock?.w ?? geometry?.width;
    const height = lock?.h ?? geometry?.height;
    if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
      return `invalid rectangle for ${id}`;
    }
    rects.set(id, { x, y, width, height });
  }
  return rects;
}

// The router indexes obstacles by entity. Give additional drawings private
// keys so two occurrences of one entity can have independent docks and folds.
export function occurrenceGraph(graph: LayoutGraph, view: ViewDocument, visible: ReadonlySet<string>) {
  const nodes = new Map(graph.nodes);
  const keys = new Map<OccurrenceRef, EntityRef>();
  const counts = new Map<EntityRef, number>();
  const used = new Set<EntityRef>();
  for (const id of Object.keys(view.entityOccurrences).sort() as OccurrenceRef[]) {
    const entity = view.entityOccurrences[id]!.entity;
    counts.set(entity, (counts.get(entity) ?? 0) + 1);
    if (!visible.has(id) || !nodes.has(entity)) continue;
    // Occurrence and entity namespaces are disjoint.
    keys.set(id, used.has(entity) ? id as unknown as EntityRef : entity);
    used.add(entity);
  }
  for (const [id, key] of keys) {
    const node = graph.nodes.get(view.entityOccurrences[id]!.entity)!;
    const group = parentOccurrenceOf(view, id);
    // A repeated entity can have a root drawing even when another drawing is hidden.
    const fallback = counts.get(node.id) === 1 ? node.parent : undefined;
    const parent = group === undefined ? fallback : keys.get(group);
    nodes.set(key, { ...node, id: key, parent });
  }
  // A visual group can disagree with the semantic hierarchy. Never hand
  // a cyclic parent chain to the docking and routing code.
  for (const key of keys.values()) {
    const seen = new Set<EntityRef>();
    for (let id: EntityRef | undefined = key; id; id = nodes.get(id)?.parent) {
      if (seen.has(id)) return `cyclic placement parent at ${id}`;
      seen.add(id);
    }
  }
  return { graph: { ...graph, nodes }, keys };
}

/** Only a new collision with a folded wrapper can displace a sibling.
 * Move the whole sibling subtree to the closest free boundary, preferring
 * positions inside its parent. Stable iteration breaks equal-distance ties. */
export function placeAuthored(
  source: ReadonlyMap<OccurrenceRef, Rect>,
  ids: readonly EntityRef[],
  occurrenceOf: (id: EntityRef) => OccurrenceRef,
  parentOf: (id: EntityRef) => EntityRef | undefined,
  foldedSize: (id: EntityRef) => Pick<Rect, "width" | "height"> | undefined,
): Map<EntityRef, Rect> {
  const boxes = new Map<EntityRef, Rect>();
  const siblings = new Map<EntityRef | undefined, EntityRef[]>();
  const folded = new Set<EntityRef>();
  for (const id of ids) {
    const parent = parentOf(id);
    if (!siblings.has(parent)) siblings.set(parent, []);
    siblings.get(parent)!.push(id);
    const size = foldedSize(id);
    if (size) folded.add(id);
    boxes.set(id, { ...source.get(occurrenceOf(id))!, ...size });
  }
  const move = (id: EntityRef, dx: number, dy: number): void => {
    const rect = boxes.get(id)!;
    boxes.set(id, { ...rect, x: rect.x + dx, y: rect.y + dy });
    for (const child of siblings.get(id) ?? []) move(child, dx, dy);
  };
  for (const anchor of folded) {
    const after = boxes.get(anchor)!;
    // An earlier fold may already have translated this whole subtree.
    const before = { ...source.get(occurrenceOf(anchor))!, x: after.x, y: after.y };
    if (after.width <= before.width && after.height <= before.height) continue;
    const parent = parentOf(anchor);
    const frame = parent === undefined ? undefined : boxes.get(parent);
    const peers = siblings.get(parent)!;
    for (const id of peers) {
      const box = boxes.get(id)!;
      if (id === anchor || !rectsIntersect(after, box) || rectsIntersect(before, box)) continue;
      const others = peers.filter(key => key !== id).map(key => boxes.get(key)!);
      const xs = [box.x, ...others.flatMap(r => [r.x + r.width, r.x - box.width])];
      const ys = [box.y, ...others.flatMap(r => [r.y + r.height, r.y - box.height])];
      let best: Rect | undefined;
      let distance = Infinity;
      let contained = false;
      for (const x of xs) for (const y of ys) {
        const candidate = { ...box, x, y };
        const inside = !frame || rectContainsRect(frame, candidate);
        const d = (x - box.x) ** 2 + (y - box.y) ** 2;
        if ((contained && !inside) || (inside === contained && d >= distance)) continue;
        if (others.some(other => rectsIntersect(other, candidate))) continue;
        best = candidate;
        distance = d;
        contained = inside;
      }
      if (best) move(id, best.x - box.x, best.y - box.y);
    }
  }
  return boxes;
}

/** Find clear strips between siblings for the existing comb trunk solver.
 * A fixed strip has no widening budget. */
export function authoredGutters(rects: ReadonlyMap<EntityRef, Rect>, parentOf: (id: EntityRef) => EntityRef | undefined) {
  const levels = new Map<EntityRef | undefined, Rect[]>();
  for (const [id, box] of rects) {
    const parent = parentOf(id);
    if (!levels.has(parent)) levels.set(parent, []);
    levels.get(parent)!.push(box);
  }
  const gutters: ComposedGutter[] = [];
  for (const boxes of levels.values()) for (const horizontal of [true, false]) {
    const start = (r: Rect) => horizontal ? r.y : r.x;
    const end = (r: Rect) => start(r) + (horizontal ? r.height : r.width);
    const lo = Math.min(...boxes.map(r => horizontal ? r.x : r.y));
    const hi = Math.max(...boxes.map(r => horizontal ? r.x + r.width : r.y + r.height));
    let edge = -Infinity;
    for (const box of [...boxes].sort((a, b) => start(a) - start(b))) {
      const gap = start(box) - edge;
      if (gap > 0 && Number.isFinite(gap)) {
        const strip = horizontal ? { x: lo, y: edge, width: hi - lo, height: gap }
          : { x: edge, y: lo, width: gap, height: hi - lo };
        gutters.push({ id: `fixed-${gutters.length}`, horizontal, strips: [strip], gap,
          base: gap, max: gap, authoredBase: false, zone: false });
      }
      edge = Math.max(edge, end(box));
    }
  }
  return gutters;
}
