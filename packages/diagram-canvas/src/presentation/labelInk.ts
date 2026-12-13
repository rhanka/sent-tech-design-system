import { distanceToSegment } from "../geometry.js";
import type { Rect, Vec2 } from "../transform.js";

/**
 * RD-26 r7: the painted-ink predicate behind the label clearance gate.
 *
 * The gate measures a pill against the connector ink actually painted: each
 * connector centreline clipped out of the opaque surfaces painted above the
 * connector layer, then the exact distance from the pill box to what is left,
 * against a need of the label margin plus half that connector's stroke. The
 * comb exemption lets a pill sit on the shared track of its own comb.
 *
 * Label placement asks the same questions, so the primitives live here once:
 * `exposedInkSegments`, `inkSegmentDistance`, `labelInkNeed`,
 * `inkTouchesBox` and `sharedTrackCovers`. `tools/diagram-first-paint/
 * geometry.mjs` is the harness twin of the first, fourth and fifth (a browser
 * bundle cannot import this module); `labelInk.parity.test.ts` pins the two
 * definitions together so neither can drift.
 */

/** A straight painted piece, `from`-`to`, in world units. */
export type InkSegment = readonly [Vec2, Vec2];

/**
 * The `[enter, leave]` parameters of the portion of `a`-`b` inside `box`
 * (Liang–Barsky), or `undefined` when the segment misses it. A segment that
 * only touches the box reports `[t, t]`: the gate counts a touching stroke as
 * intersecting.
 */
function clipToRect(box: Rect, a: Vec2, b: Vec2): readonly [number, number] | undefined {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let enter = 0;
  let leave = 1;
  for (const [start, delta, low, high] of [
    [a.x, dx, box.x, box.x + box.width],
    [a.y, dy, box.y, box.y + box.height],
  ] as const) {
    if (delta === 0) {
      if (start < low || start > high) return undefined;
      continue;
    }
    const first = (low - start) / delta;
    const second = (high - start) / delta;
    enter = Math.max(enter, Math.min(first, second));
    leave = Math.min(leave, Math.max(first, second));
    if (enter > leave) return undefined;
  }
  return [enter, leave];
}

function pointToBox(box: Rect, point: Vec2): number {
  return Math.hypot(
    Math.max(box.x - point.x, 0, point.x - (box.x + box.width)),
    Math.max(box.y - point.y, 0, point.y - (box.y + box.height)),
  );
}

/** The pieces of `a`-`b` the occluders leave painted. */
export function exposedInkSegments(
  a: Vec2,
  b: Vec2,
  occluders: readonly Rect[],
  halfStroke: number,
): readonly InkSegment[] {
  let pieces: InkSegment[] = [[a, b]];
  for (const occluder of occluders) {
    // The stroke disappears where its centreline is deeper than half a stroke
    // under the surface, so the interior shrinks by `halfStroke`.
    const interior: Rect = {
      x: occluder.x + halfStroke,
      y: occluder.y + halfStroke,
      width: occluder.width - 2 * halfStroke,
      height: occluder.height - 2 * halfStroke,
    };
    if (!(interior.width > 0 && interior.height > 0)) continue;
    pieces = pieces.flatMap(([from, to]) => {
      const interval = clipToRect(interior, from, to);
      if (interval === undefined) return [[from, to] as InkSegment];
      const [enter, leave] = interval;
      const at = (t: number): Vec2 => ({ x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y) });
      return [
        ...(enter > 0 ? [[from, at(enter)] as InkSegment] : []),
        ...(leave < 1 ? [[at(leave), to] as InkSegment] : []),
      ];
    });
  }
  return pieces;
}

/**
 * Shortest distance between an axis-aligned box and a segment: zero when they
 * meet, otherwise the nearest of each endpoint to the box and each box corner
 * to the segment. Unlike a bounding-box test this stays exact on the diagonal
 * samples of a rounded elbow.
 */
export function inkSegmentDistance(box: Rect, a: Vec2, b: Vec2): number {
  if (clipToRect(box, a, b) !== undefined) return 0;
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  return Math.min(
    pointToBox(box, a),
    pointToBox(box, b),
    distanceToSegment({ x: box.x, y: box.y }, a, b),
    distanceToSegment({ x: box.x, y: bottom }, a, b),
    distanceToSegment({ x: right, y: box.y }, a, b),
    distanceToSegment({ x: right, y: bottom }, a, b),
  );
}

/** The gate's need: the label margin plus half the connector's painted stroke. */
export function labelInkNeed(margin: number, strokeWidth: number): number {
  return margin + strokeWidth / 2;
}

/**
 * Whether any of `segments` comes closer than `need` to `box`. `skip` lets a
 * caller drop a segment the gate exempts (the comb's shared track) before the
 * exact distance is evaluated.
 */
export function inkTouchesBox(
  box: Rect,
  segments: readonly InkSegment[],
  need: number,
  skip?: (a: Vec2, b: Vec2) => boolean,
): boolean {
  const left = box.x - need;
  const right = box.x + box.width + need;
  const top = box.y - need;
  const bottom = box.y + box.height + need;
  for (const [a, b] of segments) {
    if (Math.min(a.x, b.x) > right || Math.max(a.x, b.x) < left
      || Math.min(a.y, b.y) > bottom || Math.max(a.y, b.y) < top) continue;
    if (skip !== undefined && skip(a, b)) continue;
    if (inkSegmentDistance(box, a, b) < need) return true;
  }
  return false;
}

/**
 * The comb exemption: a straight foreign segment lies on the shared track of
 * the pill's own connector, so the two paint the same stroke. `box` is the
 * pill grown by the reach the gate buffers, `own` the pill's own exposed
 * segments.
 */
export function sharedTrackCovers(
  box: Rect,
  a: Vec2,
  b: Vec2,
  own: readonly InkSegment[],
  tolerance: number,
): boolean {
  const horizontal = a.y === b.y && a.x !== b.x;
  const vertical = a.x === b.x && a.y !== b.y;
  if (!horizontal && !vertical) return false;
  const overlap = clipToRect(box, a, b);
  if (overlap === undefined) return false;
  const along = horizontal ? "x" : "y";
  const across = horizontal ? "y" : "x";
  const from = horizontal ? a.x : a.y;
  const to = horizontal ? b.x : b.y;
  const offset = horizontal ? a.y : a.x;
  return own.some(([c, d]) => {
    if (c[along] === d[along] || c[across] !== d[across]) return false;
    if (Math.abs(offset - c[across]) > tolerance) return false;
    const low = Math.min(c[along], d[along]) - tolerance;
    const high = Math.max(c[along], d[along]) + tolerance;
    return overlap.every((t) => {
      const coordinate = from + t * (to - from);
      return coordinate >= low && coordinate <= high;
    });
  });
}

/**
 * The seat search keeps a pill's centre on its own painted path: a corner
 * radius and an arrowhead pullback both stop the painted stroke short of the
 * route's ends, so a seat inside those end pockets would paint a pill on top of
 * a line that is not there.
 */
export const SEAT_ON_PATH_TOLERANCE = 1 / 2;

/**
 * Centres one straight run may offer the seat search: the measured seat, the
 * run ends, its mid-point, a 16-step ladder, then the nearest blocker escapes.
 * Generation is bounded per run so a dense scene cannot fan out into thousands
 * of boxes before the seat cap applies.
 */
export const SEAT_CENTRES_PER_RUN = 24;

function samePoint(a: Vec2, b: Vec2): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Drop repeated and collinear samples from a painted polyline. A collinear
 * point only goes when the run keeps its direction: a reversal adds length the
 * distance still has to see, so its middle point stays.
 */
export function compactPaintedPath(points: readonly Vec2[]): Vec2[] {
  const compact: Vec2[] = [];
  for (const point of points) {
    const last = compact[compact.length - 1];
    if (last !== undefined && samePoint(last, point)) continue;
    if (last !== undefined && compact.length >= 2) {
      const previous = compact[compact.length - 2]!;
      const cross = (last.x - previous.x) * (point.y - previous.y) - (last.y - previous.y) * (point.x - previous.x);
      const forward = (last.x - previous.x) * (point.x - last.x) + (last.y - previous.y) * (point.y - last.y);
      if (cross === 0 && forward > 0) {
        compact[compact.length - 1] = point;
        continue;
      }
    }
    compact.push(point);
  }
  return compact;
}

/** Whether `point` sits on the painted polyline (within `tolerance`). */
export function centreOnPainted(
  point: Vec2,
  painted: readonly Vec2[],
  tolerance = SEAT_ON_PATH_TOLERANCE,
): boolean {
  const dot: Rect = { x: point.x, y: point.y, width: 0, height: 0 };
  return painted.slice(1).some((to, index) => inkSegmentDistance(dot, painted[index]!, to) <= tolerance);
}

/** The reach and the box of one piece of ink competing for the same run. */
export interface InkExtent {
  readonly need: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** One straight run of a pill's own route, and what a seat on it must clear. */
export interface RunSeatRequest {
  /** The run, as consecutive route points. */
  readonly run: readonly [Vec2, Vec2];
  /** The measured seat centre, expressed on the run's axis. */
  readonly centre: number;
  readonly cornerRadius: number;
  /** The pill's own painted path: every seat centre stays on it. */
  readonly painted: readonly Vec2[];
  /** The candidate footprint's extent along the run. */
  readonly along: number;
  /** The candidate footprint's extent across the run. */
  readonly across: number;
  readonly cardNeed: number;
  readonly cards: readonly Rect[];
  /** Foreign ink: the search seeds an escape just clear of each piece in reach. */
  readonly ink: readonly InkExtent[];
  readonly limit: number;
}

/**
 * The seat centres one straight run offers, nearest the measured seat first.
 * Inside the straight middle a centre is on the painted path by construction;
 * the end pockets between the run ends and the corner radii are measured
 * against the painted path instead of assumed, because an arrowhead pullback
 * stops the paint further back than the corner radius does.
 */
export function runSeatCentres(request: RunSeatRequest): readonly Vec2[] {
  const [a, b] = request.run;
  const horizontal = a.y === b.y && a.x !== b.x;
  const vertical = a.x === b.x && a.y !== b.y;
  if (!horizontal && !vertical) return [];
  const segLo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
  const segHi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
  const straight = segHi - segLo > 2 * request.cornerRadius;
  const lo = straight ? segLo + request.cornerRadius : segLo;
  const hi = straight ? segHi - request.cornerRadius : segHi;
  if (!(hi > lo)) return [];
  const coord = horizontal ? a.y : a.x;
  const band = (extentLo: number, extentHi: number, need: number): boolean =>
    extentHi + need >= coord - request.across / 2 && extentLo - need <= coord + request.across / 2;
  const raw: number[] = [request.centre, lo, hi, (lo + hi) / 2];
  for (let step = 0; step <= 16; step += 1) raw.push(lo + (hi - lo) * step / 16);
  // Escape seats: just clear of each blocker the run can meet — a card edge
  // (with its clearance) or the end of a piece of painted ink within reach
  // across the run. A blocker that misses the run's cross band, or whose
  // escape lands outside the straight middle, leaves that seat clamped onto
  // `lo` or `hi`, which the ladder already holds.
  for (const card of request.cards) {
    const cardLo = horizontal ? card.x : card.y;
    const cardHi = cardLo + (horizontal ? card.width : card.height);
    const cardCrossLo = horizontal ? card.y : card.x;
    const cardCrossHi = cardCrossLo + (horizontal ? card.height : card.width);
    if (!band(cardCrossLo, cardCrossHi, request.cardNeed)) continue;
    for (const escape of [cardLo - request.cardNeed - request.along / 2, cardHi + request.cardNeed + request.along / 2]) {
      if (escape > lo && escape < hi) raw.push(escape);
    }
  }
  for (const entry of request.ink) {
    if (!band(horizontal ? entry.minY : entry.minX, horizontal ? entry.maxY : entry.maxX, entry.need)) continue;
    const entryLo = horizontal ? entry.minX : entry.minY;
    const entryHi = horizontal ? entry.maxX : entry.maxY;
    for (const escape of [entryLo - entry.need - request.along / 2, entryHi + entry.need + request.along / 2]) {
      if (escape > lo && escape < hi) raw.push(escape);
    }
  }
  const origin = request.centre;
  const ordered = raw
    .map((value) => Math.min(Math.max(value, lo), hi))
    .sort((left, right) => Math.abs(left - origin) - Math.abs(right - origin));
  const centres: Vec2[] = [];
  const seen = new Set<number>();
  for (const clamped of ordered) {
    if (centres.length >= request.limit) break;
    const key = Math.round(clamped * 100);
    if (seen.has(key)) continue;
    seen.add(key);
    const seat = horizontal ? { x: clamped, y: coord } : { x: coord, y: clamped };
    if (!centreOnPainted(seat, request.painted)) continue;
    centres.push(seat);
  }
  return centres;
}

/** Which preference a seat that clears the ink also keeps. */
export type InkSeatTier = "clear" | "cards" | "zone" | "ink";

/**
 * The tier a candidate belongs to, or `undefined` when it is inadmissible.
 *
 * Two invariants survive the repair: a pill never paints over a card (the ink
 * fix may not create the overlap the earlier placement avoided), and a
 * candidate never leaves the Option A zone the measured seat sits in. Losing
 * part of the 6 CSS px card cushion is a preference trade the earlier
 * placement already made, so it only costs the candidate the `clear` tier.
 */
export function inkSeatTier(input: {
  /** The candidate keeps the full 6 CSS px card cushion. */
  readonly cardsClear: boolean;
  /** The candidate paints the pill over a card: never admissible. */
  readonly cardOverlap: boolean;
  readonly zoneClear: boolean;
  readonly guard: { readonly zone: boolean };
}): InkSeatTier | undefined {
  if (input.cardOverlap) return undefined;
  if (!input.zoneClear && input.guard.zone) return undefined;
  if (input.cardsClear && input.zoneClear) return "clear";
  if (input.cardsClear) return "cards";
  if (input.zoneClear) return "zone";
  return "ink";
}
