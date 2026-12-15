/**
 * hf-narrow r7 (owner 9:16, design §1): reserved corridors for the phone
 * layout.
 *
 * A phone level that packs two zones per row cannot spend its width on the
 * cards alone: every link between two zones needs a legal lane, and the lanes
 * of a two-column grid live in three vertical corridors (left of the left
 * column, between the two columns, right of the right column) plus one
 * horizontal corridor per row boundary. `narrowTwoUp` read a *column* as the
 * whole budget, so a paired drawing put its west lanes at world x = −155 for a
 * 800 px design column; a camera that frames ink wider than its column either
 * overflows the frame or drops under the readability floor (measured on
 * `hf-narrow-sentropic-tools` at 390 px).
 *
 * This module turns the placed boxes and the cross-zone links into that plan:
 * an envelope (`bounds`) wide enough for the corridors, the corridors
 * themselves with their track coordinates, the *maximum simultaneous load* of
 * every corridor (two links whose vertical spans are disjoint reuse one lane,
 * so demand is a segment maximum, never a total) and the reserves the pair
 * budget has to pay for. The router then receives `bounds` and the tracks, so
 * every route it emits stays inside the envelope — no ink outside the frame.
 *
 * Everything is pure arithmetic on rects a caller measured; the tokens are the
 * router's own (`routeBorderClearance` 15, `routeSpacing` 24), so
 * `narrowLaneWidth(n) = 2 · 15 + (n − 1) · 24` gives the design table
 * 30 / 54 / 78 / 102 / 126 / 150 px for 1 … 6 simultaneous lanes.
 */
import type { EntityRef, RelationRef } from "@sentropic/diagram-core";

import type { Rect } from "../transform.js";
import { narrowChannelCapacity } from "./channels.js";
import { DIAGRAM_SCENE_SPACING as spacing } from "./spacing.generated.js";

/** Border clearance a corridor keeps on both sides, world px (`routeBorderClearance`). */
export const NARROW_CORRIDOR_CLEARANCE = spacing.routeBorderClearance;
/** Pitch between two parallel tracks of a corridor, world px (`routeSpacing`). */
export const NARROW_CORRIDOR_PITCH = spacing.routeSpacing;
/** A corridor always holds at least this many tracks (one lane per side). */
export const NARROW_CORRIDOR_MIN_TRACKS = 1;
/**
 * Finest lane spacing any consumer of the plan can tell apart, world px: the
 * plan groups rows and columns on a 0.5 px tolerance (`EPS`) and
 * `narrowRoutesInside` allows it on every coordinate, so two lanes closer than
 * this are one lane downstream.
 */
export const NARROW_LANE_MIN_PITCH = 0.5;
/** Hard ceiling on one outward walk: 128 world px of envelope at the floor pitch. */
const NARROW_LANE_RUN_LIMIT = 256;

/** A placed box the corridors run beside. */
export interface NarrowCorridorBox {
  readonly entity: EntityRef;
  readonly rect: Rect;
}

/** A cross-level relation whose route has to cross the corridors. */
export interface NarrowCorridorLink {
  readonly relation: RelationRef;
  readonly source: EntityRef;
  readonly target: EntityRef;
  /** True when the link enters an expanded top-level container across its title band. */
  readonly crossesTitleBand?: boolean;
}

/**
 * One reserved corridor. `axis` is the direction it *runs*: a vertical
 * corridor (`"y"`) separates two columns and carries `tracks` x values; a
 * horizontal one (`"x"`) separates two rows and carries y values.
 */
export interface NarrowCorridor {
  readonly id: string;
  readonly axis: "x" | "y";
  readonly rect: Rect;
  /** World coordinates of the parallel tracks, ascending. */
  readonly tracks: readonly number[];
  /** Maximum number of links that need this corridor at the same place. */
  readonly demand: number;
  /** Tracks the corridor's fixed width can hold (`channelCapacity`). */
  readonly capacity: number;
  readonly links: readonly RelationRef[];
}

export interface NarrowCorridorPlan {
  /** Envelope every route of the level must stay inside, world px. */
  readonly bounds: Rect;
  readonly corridors: readonly NarrowCorridor[];
  /** Corridors each link crosses, in reading order. */
  readonly linkPaths: ReadonlyMap<RelationRef, readonly string[]>;
  /** Width the envelope spends left / right of the boxes for vertical lanes. */
  readonly leftReserve: number;
  readonly rightReserve: number;
  /** Lateral gutter width needed on each side to bypass skipped rows or zone titles. */
  readonly leftBypassReserve: number;
  readonly rightBypassReserve: number;
  /** Width the two-column gutter must give the router between two columns. */
  readonly centerReserve: number;
  /** Vertical corridor track x values, for the router's `lanes.xs`. */
  readonly laneXs: readonly number[];
  /** Horizontal corridor track y values, for the router's `lanes.ys`. */
  readonly laneYs: readonly number[];
  /** Interior corridors whose demand exceeds their capacity (a pair candidate is then illegal). */
  readonly saturated: readonly string[];
}

export interface NarrowCorridorInput {
  readonly boxes: readonly NarrowCorridorBox[];
  readonly links: readonly NarrowCorridorLink[];
  /** Gutter the row grid leaves between two columns (world px, the zone gutter). */
  readonly columnGutter: number;
  /** Gutter the row grid leaves between two rows (world px). */
  readonly rowGutter: number;
  readonly clearance?: number;
  readonly pitch?: number;
  /** An envelope the caller already committed to; the derived one is used when absent. */
  readonly bounds?: Rect;
}

/**
 * World width of a corridor that carries `tracks` parallel lanes:
 * `2 · clearance + (tracks − 1) × pitch`, the design's §1 table
 * (1 → 30, 2 → 54, 3 → 78, 4 → 102, 6 → 150).
 */
export function narrowLaneWidth(
  tracks: number,
  clearance: number = NARROW_CORRIDOR_CLEARANCE,
  pitch: number = NARROW_CORRIDOR_PITCH,
): number {
  if (!(tracks > 0)) return 0;
  return 2 * clearance + (tracks - 1) * pitch;
}

/** Tracks a corridor of `width` holds at the router's spacing (`channelCapacity`). */
export function narrowTrackCapacity(
  width: number,
  clearance: number = NARROW_CORRIDOR_CLEARANCE,
  pitch: number = NARROW_CORRIDOR_PITCH,
): number {
  return narrowChannelCapacity(width, pitch, clearance);
}

/**
 * Track coordinates of a corridor starting at `start` and `width` wide: the
 * router runs its lanes exactly `clearance` from each side and `pitch` apart,
 * and a corridor never holds more tracks than its width does.
 */
export function narrowCorridorTracks(
  start: number,
  width: number,
  tracks: number,
  clearance: number = NARROW_CORRIDOR_CLEARANCE,
  pitch: number = NARROW_CORRIDOR_PITCH,
): number[] {
  const capacity = narrowTrackCapacity(width, clearance, pitch);
  const wanted = Math.max(0, Math.min(Math.floor(tracks), capacity));
  return Array.from({ length: wanted }, (_, index) => start + clearance + index * pitch);
}

/**
 * Lane coordinates from `edge` outward, `pitch` apart, while they stay at or
 * past `limit` — the extra outer tracks a phone envelope offers the router
 * beside its columns, `planNarrowCorridors`' `laneXs` filled out to the edge
 * of the bounds.
 *
 * r7 P1: `pitch > 0` does not terminate on its own. `Number.MIN_VALUE` is
 * positive and `352 + Number.MIN_VALUE === 352`, so a walk that accumulates the
 * pitch never advances; a merely small one (1e-8) would need 3·10¹⁰ steps. Three
 * guards, each independent of the others:
 *
 * 1. a pitch finer than `NARROW_LANE_MIN_PITCH` is not a pitch: it is below what
 *    any consumer of the plan can resolve, so it emits no lane at all rather
 *    than converting broken metrics into thousands of cotangent tracks;
 * 2. the walk is bounded by the span divided by that pitch, so its iteration
 *    count is `O(span / 0.5)` however the envelope is sized;
 * 3. a step that does not move `x` ends the walk — accumulation stalls at the
 *    coordinate's own ulp long before a finite bound is reached.
 */
export function narrowLaneRun(edge: number, limit: number, pitch: number): number[] {
  if (!Number.isFinite(edge) || !Number.isFinite(limit) || !(pitch >= NARROW_LANE_MIN_PITCH)) return [];
  const outward = limit < edge ? -1 : 1;
  const step = pitch * outward;
  // `Math.abs(limit - edge)` overflows to Infinity for finite but opposite
  // extremes; the ceiling keeps that case finite too.
  const maxSteps = Math.min(
    Math.ceil(Math.abs(limit - edge) / NARROW_LANE_MIN_PITCH) + 1,
    NARROW_LANE_RUN_LIMIT,
  );
  const lanes: number[] = [];
  let x = edge;
  for (let count = 0; count < maxSteps; count += 1) {
    if (outward < 0 ? x < limit : x > limit) break;
    lanes.push(x);
    const next = x + step;
    if (next === x) break;
    x = next;
  }
  return lanes;
}

/**
 * The maximum number of intervals that overlap at one point: the load a
 * corridor actually carries on its busiest segment. Two links whose spans are
 * disjoint reuse one track, so a corridor is never sized on the total number
 * of relations of the level.
 */
export function narrowMaxSimultaneous(intervals: readonly (readonly [number, number])[]): number {
  const edges = intervals
    .map(([low, high]) => [Math.min(low, high), Math.max(low, high)] as const)
    .sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  let best = 0;
  for (let index = 0; index < edges.length; index += 1) {
    const start = edges[index]![0];
    let load = 0;
    for (const [low, high] of edges) {
      if (low <= start && start < high) load += 1;
    }
    best = Math.max(best, load);
  }
  return best;
}

interface NarrowRow {
  readonly top: number;
  readonly bottom: number;
  readonly boxes: readonly NarrowCorridorBox[];
}

const EPS = 0.5;

/** Group the boxes into rows: two boxes share a row when their vertical extents overlap. */
function rowsOf(boxes: readonly NarrowCorridorBox[]): NarrowRow[] {
  const rows: { top: number; bottom: number; boxes: NarrowCorridorBox[] }[] = [];
  for (const box of [...boxes].sort((left, right) => left.rect.y - right.rect.y || left.rect.x - right.rect.x)) {
    const row = rows.find((candidate) => box.rect.y < candidate.bottom - EPS && box.rect.y + box.rect.height > candidate.top + EPS);
    if (row === undefined) rows.push({ top: box.rect.y, bottom: box.rect.y + box.rect.height, boxes: [box] });
    else {
      row.top = Math.min(row.top, box.rect.y);
      row.bottom = Math.max(row.bottom, box.rect.y + box.rect.height);
      row.boxes.push(box);
    }
  }
  return rows.sort((left, right) => left.top - right.top);
}

interface NarrowColumn {
  readonly left: number;
  readonly right: number;
  readonly boxes: readonly NarrowCorridorBox[];
}

/** Group the boxes into columns: two boxes share a column when their horizontal extents overlap. */
function columnsOf(boxes: readonly NarrowCorridorBox[]): NarrowColumn[] {
  const columns: { left: number; right: number; boxes: NarrowCorridorBox[] }[] = [];
  for (const box of [...boxes].sort((left, right) => left.rect.x - right.rect.x || left.rect.y - right.rect.y)) {
    const column = columns.find((candidate) => box.rect.x < candidate.right - EPS && box.rect.x + box.rect.width > candidate.left + EPS);
    if (column === undefined) columns.push({ left: box.rect.x, right: box.rect.x + box.rect.width, boxes: [box] });
    else {
      column.left = Math.min(column.left, box.rect.x);
      column.right = Math.max(column.right, box.rect.x + box.rect.width);
      column.boxes.push(box);
    }
  }
  return columns.sort((left, right) => left.left - right.left);
}

/** Union of the vertical extents of two boxes: the span one link occupies in a vertical corridor. */
function verticalSpan(source: Rect, target: Rect): readonly [number, number] {
  return [Math.min(source.y, target.y), Math.max(source.y + source.height, target.y + target.height)];
}

/** Union of the horizontal extents of two boxes: the span one link occupies in a horizontal corridor. */
function horizontalSpan(source: Rect, target: Rect): readonly [number, number] {
  return [Math.min(source.x, target.x), Math.max(source.x + source.width, target.x + target.width)];
}

/**
 * The corridor plan of one phone level.
 *
 * The vertical corridors are the gaps the two-column grid leaves (and one lane
 * pair on each side of the drawing); the horizontal corridors are the row
 * gutters. Each corridor's demand is the maximum simultaneous load of the
 * links whose route has to cross it, its capacity is what its width holds at
 * the router's spacing. The side reserves pay for the load the interior
 * corridors cannot take: `spill = max(0, columnLoad − columnCapacity)` halves
 * over the two sides, so a saturated gutter widens the envelope instead of
 * pushing ink outside it.
 */
export function planNarrowCorridors(input: NarrowCorridorInput): NarrowCorridorPlan {
  const clearance = input.clearance ?? NARROW_CORRIDOR_CLEARANCE;
  const pitch = input.pitch ?? NARROW_CORRIDOR_PITCH;
  const boxes = input.boxes;
  if (boxes.length === 0) {
    return {
      bounds: input.bounds ?? { x: 0, y: 0, width: 0, height: 0 },
      corridors: [], linkPaths: new Map(), leftReserve: 0, rightReserve: 0, leftBypassReserve: 0, rightBypassReserve: 0, centerReserve: 0,
      laneXs: [], laneYs: [], saturated: [],
    };
  }
  const rects = new Map<EntityRef, Rect>(boxes.map((box) => [box.entity, box.rect]));
  const links = input.links.filter((link) => link.source !== link.target && rects.has(link.source) && rects.has(link.target));
  const columns = columnsOf(boxes);
  const rows = rowsOf(boxes);
  const columnOf = new Map<EntityRef, number>();
  columns.forEach((column, index) => column.boxes.forEach((box) => columnOf.set(box.entity, index)));
  const rowOf = new Map<EntityRef, number>();
  rows.forEach((row, index) => row.boxes.forEach((box) => rowOf.set(box.entity, index)));
  const left = Math.min(...boxes.map((box) => box.rect.x));
  const right = Math.max(...boxes.map((box) => box.rect.x + box.rect.width));
  const top = Math.min(...boxes.map((box) => box.rect.y));
  const bottom = Math.max(...boxes.map((box) => box.rect.y + box.rect.height));

  // ---- vertical corridors between two columns (the gutter the grid leaves) --
  const interiorColumns: NarrowCorridor[] = [];
  for (let index = 0; index + 1 < columns.length; index += 1) {
    const start = columns[index]!.right;
    const width = columns[index + 1]!.left - start;
    if (!(width > 0)) continue;
    const crossing = links.filter((link) => {
      const source = columnOf.get(link.source)!;
      const target = columnOf.get(link.target)!;
      return (source <= index && target > index) || (target <= index && source > index);
    });
    const demand = narrowMaxSimultaneous(crossing.map((link) => verticalSpan(rects.get(link.source)!, rects.get(link.target)!)));
    const capacity = narrowTrackCapacity(width, clearance, pitch);
    interiorColumns.push({
      id: `corridor|y|${String(index + 1)}`,
      axis: "y",
      rect: { x: start, y: top, width, height: bottom - top },
      tracks: narrowCorridorTracks(start, width, Math.min(demand, capacity), clearance, pitch),
      demand,
      capacity,
      links: crossing.map((link) => link.relation),
    });
  }

  // ---- side corridors: the load the interior gutters cannot take spills out --
  // On a single-column stack (no interior centre gutter), links that skip an
  // intervening row or enter an expanded container across its full-width title
  // band need a lateral bypass lane outside the box edge so they never cut
  // through a folded box or a zone title. On multi-column grids every column
  // already borders an interior gutter, so skip-row and title-band routes use
  // that interior gutter unless it saturates (`spill > 0`).
  const singleColumnSpans: (readonly [number, number])[] = [];
  if (columns.length === 1) {
    for (const link of links) {
      const sourceRow = rowOf.get(link.source)!;
      const targetRow = rowOf.get(link.target)!;
      const skipsRow = Math.abs(sourceRow - targetRow) >= 2;
      if (!skipsRow && link.crossesTitleBand !== true) continue;
      singleColumnSpans.push(verticalSpan(rects.get(link.source)!, rects.get(link.target)!));
    }
  }
  const singleColumnDemand = narrowMaxSimultaneous(singleColumnSpans);
  const leftBypassDemand = Math.ceil(singleColumnDemand / 2);
  const rightBypassDemand = singleColumnDemand > 0 ? Math.max(1, Math.floor(singleColumnDemand / 2)) : 0;

  const columnLoad = Math.max(0, ...interiorColumns.map((corridor) => corridor.demand));
  const columnCapacity = interiorColumns.length === 0 ? 0 : Math.min(...interiorColumns.map((corridor) => corridor.capacity));
  const spill = Math.max(0, columnLoad - columnCapacity);
  const leftSideTracks = Math.max(NARROW_CORRIDOR_MIN_TRACKS, Math.ceil(spill / 2), leftBypassDemand);
  const rightSideTracks = Math.max(NARROW_CORRIDOR_MIN_TRACKS, Math.ceil(spill / 2), rightBypassDemand);
  const leftReserve = narrowLaneWidth(leftSideTracks, clearance, pitch);
  const rightReserve = narrowLaneWidth(rightSideTracks, clearance, pitch);
  const leftBypassReserve = leftBypassDemand > 0 ? clearance + (leftBypassDemand - 1) * pitch : 0;
  const rightBypassReserve = rightBypassDemand > 0 ? clearance + (rightBypassDemand - 1) * pitch : 0;

  // ---- horizontal corridors between two rows (the gutter the grid leaves) ----
  const interiorRows: NarrowCorridor[] = [];
  for (let index = 0; index + 1 < rows.length; index += 1) {
    const start = rows[index]!.bottom;
    const width = rows[index + 1]!.top - start;
    if (!(width > 0)) continue;
    const crossing = links.filter((link) => {
      const source = rowOf.get(link.source)!;
      const target = rowOf.get(link.target)!;
      return (source <= index && target > index) || (target <= index && source > index);
    });
    const demand = narrowMaxSimultaneous(crossing.map((link) => horizontalSpan(rects.get(link.source)!, rects.get(link.target)!)));
    const capacity = narrowTrackCapacity(width, clearance, pitch);
    interiorRows.push({
      id: `corridor|x|row-${String(index + 1)}`,
      axis: "x",
      rect: { x: left - leftReserve, y: start, width: right - left + leftReserve + rightReserve, height: width },
      tracks: narrowCorridorTracks(start, width, Math.min(demand, capacity), clearance, pitch),
      demand,
      capacity,
      links: crossing.map((link) => link.relation),
    });
  }

  const leftCorridor: NarrowCorridor = {
    id: "corridor|y|left",
    axis: "y",
    rect: { x: left - leftReserve, y: top, width: leftReserve, height: bottom - top },
    tracks: narrowCorridorTracks(left - leftReserve, leftReserve, leftSideTracks, clearance, pitch),
    demand: Math.max(spill, leftBypassDemand),
    capacity: leftSideTracks,
    links: [],
  };
  const rightCorridor: NarrowCorridor = {
    id: "corridor|y|right",
    axis: "y",
    rect: { x: right, y: top, width: rightReserve, height: bottom - top },
    tracks: narrowCorridorTracks(right, rightReserve, rightSideTracks, clearance, pitch),
    demand: Math.max(spill, rightBypassDemand),
    capacity: rightSideTracks,
    links: [],
  };

  const corridors = [...interiorColumns, leftCorridor, rightCorridor, ...interiorRows];
  const linkPaths = new Map<RelationRef, readonly string[]>();
  for (const link of links) {
    const sourceColumn = columnOf.get(link.source)!;
    const targetColumn = columnOf.get(link.target)!;
    const sourceRow = rowOf.get(link.source)!;
    const targetRow = rowOf.get(link.target)!;
    const path: string[] = [];
    const near = Math.min(sourceColumn, targetColumn);
    const far = Math.max(sourceColumn, targetColumn);
    for (let index = near; index < far; index += 1) path.push(`corridor|y|${String(index + 1)}`);
    const firstRow = Math.min(sourceRow, targetRow);
    const lastRow = Math.max(sourceRow, targetRow);
    for (let index = firstRow; index < lastRow; index += 1) path.push(`corridor|x|row-${String(index + 1)}`);
    if (path.length === 0 && spill > 0) {
      // Same cell, the lane pair on the side the two ends are nearest to.
      path.push((rects.get(link.source)!.x + rects.get(link.target)!.x) / 2 < (left + right) / 2 ? leftCorridor.id : rightCorridor.id);
    }
    linkPaths.set(link.relation, path);
  }

  const centerReserve = narrowLaneWidth(columnLoad, clearance, pitch);
  const bounds: Rect = input.bounds ?? {
    x: left - leftReserve,
    y: top - clearance,
    width: right - left + leftReserve + rightReserve,
    height: bottom - top + 2 * clearance,
  };
  return {
    bounds,
    corridors,
    linkPaths,
    leftReserve,
    rightReserve,
    leftBypassReserve,
    rightBypassReserve,
    centerReserve,
    laneXs: [...new Set([...interiorColumns, leftCorridor, rightCorridor].flatMap((corridor) => corridor.tracks))].sort((a, b) => a - b),
    laneYs: [...new Set(interiorRows.flatMap((corridor) => corridor.tracks))].sort((a, b) => a - b),
    saturated: [...interiorColumns, ...interiorRows].filter((corridor) => corridor.demand > corridor.capacity).map((corridor) => corridor.id),
  };
}

/** True when every point of every route stays inside `bounds` (0.5 px tolerance). */
export function narrowRoutesInside(
  routes: ReadonlyMap<RelationRef, readonly { readonly x: number; readonly y: number }[]>,
  bounds: Rect,
): boolean {
  for (const points of routes.values()) {
    for (const point of points) {
      if (point.x < bounds.x - EPS || point.x > bounds.x + bounds.width + EPS) return false;
      if (point.y < bounds.y - EPS || point.y > bounds.y + bounds.height + EPS) return false;
    }
  }
  return true;
}
