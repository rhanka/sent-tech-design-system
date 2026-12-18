/**
 * DS placement record (M1.2).
 *
 * Proposed `ds:diagram-placement/1`, keyed by document and view. It owns
 * layout mode, versioned options and occurrence locks. A lock names an
 * occurrence of this exact retained view; its coordinates are the top-left
 * of the native retained rectangle in view-world units. A lock in another
 * view or on a missing occurrence refuses the save. No DOM, no dependency.
 */

import type { DocumentRef, EntityRef, OccurrenceRef } from "./refs.js";
import type { ViewDocument } from "./view.js";

export const DIAGRAM_PLACEMENT_SCHEMA = "ds:diagram-placement/1" as const;

export type DiagramPlacementLayoutMode = "manual" | "rank" | "bands";

export interface DiagramPlacementLock {
  readonly occurrence: OccurrenceRef;
  readonly x: number;
  readonly y: number;
  readonly w?: number;
  readonly h?: number;
}

export interface DiagramPlacement {
  readonly schema: typeof DIAGRAM_PLACEMENT_SCHEMA;
  readonly documentId: DocumentRef;
  readonly viewId: string;
  readonly layoutMode: DiagramPlacementLayoutMode;
  readonly locks: Readonly<Record<string, DiagramPlacementLock>>;
}

export function createPlacement(input: {
  readonly documentId: DocumentRef;
  readonly viewId: string;
  readonly layoutMode?: DiagramPlacementLayoutMode;
}): DiagramPlacement {
  return {
    schema: DIAGRAM_PLACEMENT_SCHEMA,
    documentId: input.documentId,
    viewId: input.viewId,
    layoutMode: input.layoutMode ?? "manual",
    locks: {},
  };
}

function validSize(value: number | undefined): boolean {
  return value === undefined || (Number.isFinite(value) && value > 0);
}

/** Pin one occurrence of this exact view: missing occurrences and foreign views refuse. */
export function pinOccurrence(
  placement: DiagramPlacement,
  view: ViewDocument,
  occurrence: OccurrenceRef,
  x: number,
  y: number,
  size: Pick<DiagramPlacementLock, "w" | "h"> = {},
): DiagramPlacement {
  if (view.viewId !== placement.viewId || view.semanticDocumentId !== placement.documentId) {
    throw new Error("diagram-placement: lock names another view");
  }
  const known =
    view.entityOccurrences[occurrence] !== undefined ||
    view.relationOccurrences[occurrence] !== undefined ||
    view.portOccurrences[occurrence] !== undefined;
  if (known === false) {
    throw new Error(`diagram-placement: unknown occurrence ${occurrence}`);
  }
  if (Number.isFinite(x) === false || Number.isFinite(y) === false) {
    throw new Error("diagram-placement: lock coordinates must be finite");
  }
  if (!validSize(size.w) || !validSize(size.h)) throw new Error("diagram-placement: dimensions must be finite and positive");
  return {
    ...placement,
    locks: { ...placement.locks, [occurrence]: { ...size, occurrence, x, y } },
  };
}

/** Release a lock; the current point stays in the retained view until a requested layout. */
export function unpinOccurrence(placement: DiagramPlacement, occurrence: OccurrenceRef): DiagramPlacement {
  if (placement.locks[occurrence] === undefined) return placement;
  const locks = { ...placement.locks };
  delete locks[occurrence];
  return { ...placement, locks };
}

/** Resolve every lock against this exact retained view; foreign locks refuse. */
export function verifyPlacementLocks(placement: DiagramPlacement, view: ViewDocument): readonly string[] {
  const problems: string[] = [];
  if (view.viewId !== placement.viewId || view.semanticDocumentId !== placement.documentId) {
    return [`lock names another view ${placement.viewId}`];
  }
  for (const id of Object.keys(placement.locks)) {
    const known =
      view.entityOccurrences[id as OccurrenceRef] !== undefined ||
      view.relationOccurrences[id as OccurrenceRef] !== undefined ||
      view.portOccurrences[id as OccurrenceRef] !== undefined;
    const lock = placement.locks[id]!;
    if (!lock || lock.occurrence !== id || !Number.isFinite(lock.x) || !Number.isFinite(lock.y) || !validSize(lock.w) || !validSize(lock.h)) {
      problems.push(`invalid lock ${id}`);
    }
    if (known === false) problems.push(`unknown occurrence ${id}`);
  }
  return problems;
}

/** Round-trip through plain JSON bytes (the durable store envelope). */
export function parsePlacement(bytes: string): DiagramPlacement {
  const parsed = JSON.parse(bytes) as DiagramPlacement;
  if (parsed.schema !== DIAGRAM_PLACEMENT_SCHEMA) {
    throw new Error("diagram-placement: schema mismatch");
  }
  return parsed;
}

export type { DocumentRef, EntityRef };
