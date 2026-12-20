/**
 * Separation of retained expanded source, folded projection, and authored
 * route intent (Stage 1 / G02).
 *
 * Rules:
 *   - Folding or expanding changes ONLY the `collapsed` set; the retained
 *     expanded `source` view is never overwritten by projected output.
 *   - Absent `waypoints` (auto-route) and empty `waypoints: []` (explicitly
 *     no hint) are distinct and preserved byte-for-byte.
 *   - Computed layout waypoints, projected displacements, and generated docks
 *     are never copied back into `source`.
 */

import {
  canonicalise,
  projectView,
  type DiagramPlacement,
  type DiagramPlacementLock,
  type Geometry,
  type OccurrenceRef,
  type Point,
  type RelationOccurrence,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";

export type RouteWaypointIntent =
  | { readonly present: false }
  | { readonly present: true; readonly waypoints: readonly Point[] };

export type RouteIntentMap = Readonly<Record<string, RouteWaypointIntent>>;

export interface EditorViewProjectionState {
  /** Retained expanded author source. Never mutated by folding or layout. */
  readonly source: ViewDocument;
  /** Active fold set, deduplicated and sorted canonically. */
  readonly collapsed: readonly OccurrenceRef[];
  /** Ephemeral projected view derived from `(document, source, collapsed)`. */
  readonly projected: ViewDocument;
}

function cloneCanonical<T>(value: T): T {
  return JSON.parse(canonicalise(value)) as T;
}

function normaliseCollapsed(collapsed: readonly OccurrenceRef[]): readonly OccurrenceRef[] {
  return [...new Set(collapsed)].sort();
}

export function createProjectionState(
  document: SemanticDocument,
  source: ViewDocument,
  collapsed: readonly OccurrenceRef[] = [],
): EditorViewProjectionState {
  const retainedSource = cloneCanonical(source);
  const foldSet = normaliseCollapsed(collapsed);
  const projected = projectView(document, retainedSource, foldSet);
  return { source: retainedSource, collapsed: foldSet, projected };
}

/**
 * Update only the collapsed set while keeping `source` byte-identical.
 * Expanding restores the exact original boxes and route intent.
 */
export function setCollapsedOccurrences(
  document: SemanticDocument,
  state: EditorViewProjectionState,
  nextCollapsed: readonly OccurrenceRef[],
): EditorViewProjectionState {
  const foldSet = normaliseCollapsed(nextCollapsed);
  const projected = projectView(document, state.source, foldSet);
  return { source: state.source, collapsed: foldSet, projected };
}

/**
 * Capture authored waypoint intent per relation occurrence while explicitly
 * distinguishing absent `waypoints` from empty `waypoints: []`.
 */
export function extractRouteIntent(view: ViewDocument): RouteIntentMap {
  const result: Record<string, RouteWaypointIntent> = {};
  for (const key of Object.keys(view.relationOccurrences).sort()) {
    const occ = view.relationOccurrences[key as OccurrenceRef]!;
    if (Object.hasOwn(occ, "waypoints") && occ.waypoints !== undefined) {
      result[key] = {
        present: true,
        waypoints: occ.waypoints.map((p) => ({ x: p.x, y: p.y })),
      };
    } else {
      result[key] = { present: false };
    }
  }
  return result;
}

/**
 * Apply captured route intent back onto a view, strictly preserving key
 * presence (absent stays absent, empty `[]` stays `[]`).
 */
export function applyRouteIntent(
  view: ViewDocument,
  routeIntent: RouteIntentMap,
): ViewDocument {
  const relationOccurrences: Record<string, RelationOccurrence> = {};
  for (const key of Object.keys(view.relationOccurrences).sort()) {
    const occ = view.relationOccurrences[key as OccurrenceRef]!;
    const intent = routeIntent[key];
    if (intent === undefined) {
      relationOccurrences[key] = cloneCanonical(occ);
      continue;
    }
    if (!intent.present) {
      const { waypoints: _dropped, ...rest } = occ;
      void _dropped;
      relationOccurrences[key] = cloneCanonical(rest);
    } else {
      relationOccurrences[key] = {
        ...cloneCanonical(occ),
        waypoints: intent.waypoints.map((p) => ({ x: p.x, y: p.y })),
      };
    }
  }
  return { ...cloneCanonical(view), relationOccurrences };
}

/**
 * Ensure computed layout results (projected displacements, folded bounds,
 * generated docks, or automatic elbows) are NEVER written back as author
 * intent into `source`. Always returns a canonical clone of `source` with its
 * exact original rectangles and waypoint key presence.
 */
export function stripGeneratedLayout(
  source: ViewDocument,
  _computedLayoutView: ViewDocument,
): ViewDocument {
  void _computedLayoutView;
  return applyRouteIntent(source, extractRouteIntent(source));
}

/**
 * Update a moved occurrence's absolute world rectangle in `source` and update
 * its lock in `placement`, retaining existing `w`/`h` size overrides unless
 * the rectangle's width/height changed explicitly.
 */
export function mergeAuthorGeometryUpdate(
  source: ViewDocument,
  placement: DiagramPlacement,
  occurrence: OccurrenceRef,
  rect: Geometry,
): { readonly source: ViewDocument; readonly placement: DiagramPlacement } {
  const existing = source.entityOccurrences[occurrence];
  if (existing === undefined) {
    throw new Error(`projection-state: unknown occurrence "${occurrence}"`);
  }
  if (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) {
    throw new Error(`projection-state: invalid geometry for "${occurrence}"`);
  }

  const nextSource: ViewDocument = {
    ...cloneCanonical(source),
    entityOccurrences: {
      ...cloneCanonical(source.entityOccurrences),
      [occurrence]: {
        ...cloneCanonical(existing),
        geometry: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      },
    },
  };

  const prevLock = placement.locks[occurrence] as
    | (DiagramPlacementLock & { readonly w?: number; readonly h?: number })
    | undefined;
  // A size override survives a plain move: when the incoming rect keeps the
  // SOURCE GEOMETRY size, the author only moved the occurrence, so the
  // previous lock w/h still applies on top of the new position. The override
  // is dropped or replaced only when the rect dimension differs from the
  // source geometry, i.e. the author explicitly resized.
  const sourceGeometry = existing.geometry;
  const preserveW =
    prevLock?.w !== undefined
      ? rect.width === sourceGeometry.width
        ? prevLock.w
        : rect.width
      : undefined;
  const preserveH =
    prevLock?.h !== undefined
      ? rect.height === sourceGeometry.height
        ? prevLock.h
        : rect.height
      : undefined;
  const nextLock: DiagramPlacementLock & { readonly w?: number; readonly h?: number } = {
    occurrence,
    x: rect.x,
    y: rect.y,
    ...(preserveW === undefined ? {} : { w: preserveW }),
    ...(preserveH === undefined ? {} : { h: preserveH }),
  };

  const nextPlacement: DiagramPlacement = {
    ...cloneCanonical(placement),
    locks: {
      ...cloneCanonical(placement.locks),
      [occurrence]: nextLock,
    },
  };

  return { source: nextSource, placement: nextPlacement };
}
