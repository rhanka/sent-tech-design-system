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
 * `roundedSurfaceOccluders`, `exposedInkSegments`, `inkSegmentDistance`,
 * `labelInkNeed`, `inkTouchesBox`, `sharedTrackCovers`,
 * `centreOnExposedStraight` and `pillInkFootprint`. `tools/diagram-first-paint/
 * geometry.mjs` is the harness twin of the first, second, fourth, fifth and
 * sixth (a browser bundle cannot import this module); the parity cases in
 * `labelInk.test.ts` pin the definitions together so neither can drift.
 */

/** A straight painted piece, `from`-`to`, in world units. */
export type InkSegment = readonly [Vec2, Vec2];

/** One corner disk of an opaque rounded surface, in world units. */
export interface InkDisk {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

/**
 * A shape an opaque surface painted above the connector layer hides ink with.
 * The gate never reads a rounded box as one rectangle: it keeps the exact
 * outline as two central rectangles and four corner disks, so a stroke along a
 * flat side is hidden while a stroke grazing a curved corner still paints.
 */
export type InkOccluder = Rect | InkDisk;

/**
 * The shapes `surface` hides ink with, exactly as the gate builds them
 * (`surfaceOccluders` in `tools/diagram-first-paint/geometry.mjs`): two central
 * rectangles and four corner disks, degenerating to the box itself when the
 * corner radius is zero. `cornerRadius` is in world units and is clamped to half
 * the shorter side, which is how a pill radius (`999px`) reads.
 */
export function roundedSurfaceOccluders(surface: Rect, cornerRadius: number): readonly InkOccluder[] {
  const radius = Math.min(Math.max(cornerRadius, 0), surface.width / 2, surface.height / 2);
  if (!(radius > 0)) return [surface];
  const { x, y, width, height } = surface;
  return [
    { x: x + radius, y, width: width - 2 * radius, height },
    { x, y: y + radius, width, height: height - 2 * radius },
    ...[x + radius, x + width - radius].flatMap((cornerX) =>
      [y + radius, y + height - radius].map((cornerY) => ({ x: cornerX, y: cornerY, radius }))),
  ];
}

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

/**
 * The `[enter, leave]` parameters of the portion of `a`-`b` inside `disk`, or
 * `undefined` when the segment misses it. A segment that only touches the disk
 * reports `[t, t]`, like `clipToRect`.
 */
function clipToDisk(disk: InkDisk, a: Vec2, b: Vec2): readonly [number, number] | undefined {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const x = a.x - disk.x;
  const y = a.y - disk.y;
  const length = dx * dx + dy * dy;
  const outside = x * x + y * y - disk.radius * disk.radius;
  if (length === 0) return outside <= 0 ? [0, 1] : undefined;
  const dot = x * dx + y * dy;
  const discriminant = dot * dot - length * outside;
  if (discriminant < 0) return undefined;
  const enter = Math.max(0, (-dot - Math.sqrt(discriminant)) / length);
  const leave = Math.min(1, (-dot + Math.sqrt(discriminant)) / length);
  return enter <= leave ? [enter, leave] : undefined;
}

function clipToOccluder(occluder: InkOccluder, a: Vec2, b: Vec2): readonly [number, number] | undefined {
  return "radius" in occluder ? clipToDisk(occluder, a, b) : clipToRect(occluder, a, b);
}

/** The pieces of `a`-`b` the occluders leave painted. */
export function exposedInkSegments(
  a: Vec2,
  b: Vec2,
  occluders: readonly InkOccluder[],
  halfStroke: number,
): readonly InkSegment[] {
  if (occluders.length === 0) return [[a, b]];
  const segMinX = a.x < b.x ? a.x : b.x;
  const segMaxX = a.x > b.x ? a.x : b.x;
  const segMinY = a.y < b.y ? a.y : b.y;
  const segMaxY = a.y > b.y ? a.y : b.y;
  let pieces: InkSegment[] = [[a, b]];
  for (let i = 0; i < occluders.length; i++) {
    const occluder = occluders[i]!;
    // The stroke disappears where its centreline is deeper than half a stroke
    // under the surface, so the interior shrinks by `halfStroke` — inward from
    // every side of a rectangle, and inward from a corner disk's rim.
    let interior: InkOccluder;
    if ("radius" in occluder) {
      const r = occluder.radius - halfStroke;
      if (!(r > 0)) continue;
      if (segMaxX < occluder.x - r || segMinX > occluder.x + r || segMaxY < occluder.y - r || segMinY > occluder.y + r) {
        continue;
      }
      interior = { x: occluder.x, y: occluder.y, radius: r };
    } else {
      const ix = occluder.x + halfStroke;
      const iy = occluder.y + halfStroke;
      const iw = occluder.width - 2 * halfStroke;
      const ih = occluder.height - 2 * halfStroke;
      if (!(iw > 0 && ih > 0)) continue;
      if (segMaxX < ix || segMinX > ix + iw || segMaxY < iy || segMinY > iy + ih) {
        continue;
      }
      interior = { x: ix, y: iy, width: iw, height: ih };
    }
    let next: InkSegment[] | undefined;
    for (let j = 0; j < pieces.length; j++) {
      const piece = pieces[j]!;
      const [from, to] = piece;
      const interval = clipToOccluder(interior, from, to);
      if (interval === undefined) {
        if (next) next.push(piece);
        continue;
      }
      if (!next) next = pieces.slice(0, j);
      const [enter, leave] = interval;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      if (enter > 0) next.push([from, { x: from.x + enter * dx, y: from.y + enter * dy }]);
      if (leave < 1) next.push([{ x: from.x + leave * dx, y: from.y + leave * dy }, to]);
    }
    if (next) {
      if (next.length === 0) return [];
      pieces = next;
    }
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
 * The seat search keeps a pill's centre on a straight piece of its own
 * *exposed* painted ink: a corner radius and an arrowhead pullback both stop
 * the painted stroke short of the route's ends, and a surface painted above the
 * connector layer cuts a gap out of it, so a seat inside those pockets would
 * paint a pill on top of a line that is not there. The bound is the gate's own
 * (1/64 CSS px).
 */
export const SEAT_ON_PATH_TOLERANCE = 1 / 64;

/**
 * Centres one straight run may offer the seat search: the measured seat, the
 * run ends, its mid-point, a 16-step ladder, then the nearest blocker escapes.
 * Generation is bounded per run so a dense scene cannot fan out into thousands
 * of boxes before the seat cap applies.
 */
export const SEAT_CENTRES_PER_RUN = 24;

/**
 * Candidates one pill's whole seat search may generate across every footprint
 * and every run. Each run is bounded on its own, but a wide pill on a many-run
 * route multiplies the runs by the footprints; the search charges this budget
 * as it enumerates and stops when it runs out, so generation — not just the
 * retained list — stays bounded.
 */
export const SEAT_GENERATION_BUDGET = 4096;

/** The generation budget one pill's seat search shares across its runs. */
export interface SeatSearchBudget {
  remaining: number;
  /**
   * Blocker entries the enumeration scanned. One run iterates its cards and
   * its ink pieces to seed escape seats; once `remaining` is spent those loops
   * stop, so a dense scene pays for one partial sweep instead of one sweep per
   * run and footprint. Callers that keep the counter can prove the bound.
   */
  visited?: number;
}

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

/**
 * Whether `point` sits on a straight *exposed* piece of painted ink, which is
 * the gate's membership rule for a pill centre: an axis-aligned exposed segment
 * of the pill's own connector, within `tolerance`. A pill over a gap in the
 * exposed ink, on a diagonal elbow or past an arrowhead pullback has no such
 * piece under it.
 */
export function centreOnExposedStraight(
  point: Vec2,
  segments: readonly InkSegment[],
  tolerance = SEAT_ON_PATH_TOLERANCE,
): boolean {
  const dot: Rect = { x: point.x, y: point.y, width: 0, height: 0 };
  return segments.some(([a, b]) =>
    (a.x === b.x || a.y === b.y) && inkSegmentDistance(dot, a, b) <= tolerance);
}

/**
 * The widest line of text a pill paints, measured at this zoom's label scale.
 * Both the seat search and the publication audit read it, so they widen a pill
 * by the same amount.
 */
export function pillLineWidth(lines: readonly string[], measureLine: (line: string) => number): number {
  let widest = 0;
  for (const line of lines) {
    const width = measureLine(line);
    if (width > widest) widest = width;
  }
  return widest;
}

/**
 * The box the gate measures for a pill: its own box, widened to `lineWidth`
 * when the text spills past its sides. The browser measures every text range,
 * so a pill whose text overflows paints ink its box does not cover. The seat
 * search and `paintLabelAuditViolations` both read this one construction, so a
 * pill the repair accepts cannot fail the audit that publishes it.
 */
export function pillInkFootprint(box: Rect, lineWidth: number): Rect {
  if (lineWidth <= box.width) return box;
  return { x: box.x + (box.width - lineWidth) / 2, y: box.y, width: lineWidth, height: box.height };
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
  /** The pill's own exposed ink: every seat centre stays on a straight piece of it. */
  readonly exposed: readonly InkSegment[];
  /** The candidate footprint's extent along the run. */
  readonly along: number;
  /** The candidate footprint's extent across the run. */
  readonly across: number;
  readonly cardNeed: number;
  readonly cards: readonly Rect[];
  /** Foreign ink: the search seeds an escape just clear of each piece in reach. */
  readonly ink: readonly InkExtent[];
  readonly limit: number;
  /**
   * The pill's whole search budget, shared across its runs and footprints. The
   * run charges one unit per candidate it generates and stops at zero.
   */
  readonly budget?: SeatSearchBudget;
  /**
   * Whether a seat centre is legal before it is retained: the zone guard and
   * the card invariant. An illegal centre is not worth one of the `limit`
   * slots, so it is dropped while enumerating rather than after truncation.
   */
  readonly admissible?: (centre: Vec2) => boolean;
}

/**
 * Keep the nearest `limit` candidates seen so far, without ever holding more
 * than `limit` of them: an enumeration can offer thousands of candidates and
 * still allocate one bounded slot per retained seat. Equal distances keep
 * enumeration order, which is the order a stable sort of the whole list would
 * then truncate to.
 */
export function retainNearest<T>(
  buffer: { value: T; distance: number }[],
  value: T,
  distance: number,
  limit: number,
): void {
  if (limit <= 0) return;
  if (buffer.length >= limit && distance >= buffer[buffer.length - 1]!.distance) return;
  let at = buffer.length;
  while (at > 0 && buffer[at - 1]!.distance > distance) at -= 1;
  buffer.splice(at, 0, { value, distance });
  if (buffer.length > limit) buffer.length = limit;
}

/**
 * The seat centres one straight run offers, nearest the measured seat first.
 * Inside the straight middle a centre is on the exposed paint by construction;
 * the end pockets between the run ends and the corner radii are measured
 * against the exposed pieces instead of assumed, because an arrowhead pullback
 * stops the paint further back than the corner radius does.
 *
 * Generation is bounded, not only its output: every candidate is charged to the
 * shared `budget` as it is produced, duplicates and illegal centres are dropped
 * on the way in, and the survivors are retained in a buffer of `limit` slots
 * instead of being allocated, sorted and truncated afterwards.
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
  const budget = request.budget ?? { remaining: SEAT_GENERATION_BUDGET };
  const retained: { value: Vec2; distance: number }[] = [];
  const seen = new Set<number>();
  const offer = (raw: number): void => {
    if (budget.remaining <= 0) return;
    budget.remaining -= 1;
    const clamped = Math.min(Math.max(raw, lo), hi);
    const key = Math.round(clamped * 100);
    if (seen.has(key)) return;
    seen.add(key);
    const seat = horizontal ? { x: clamped, y: coord } : { x: coord, y: clamped };
    if (!centreOnExposedStraight(seat, request.exposed)) return;
    if (request.admissible !== undefined && !request.admissible(seat)) return;
    retainNearest(retained, seat, Math.abs(clamped - request.centre), request.limit);
  };
  const band = (extentLo: number, extentHi: number, need: number): boolean =>
    extentHi + need >= coord - request.across / 2 && extentLo - need <= coord + request.across / 2;
  // Every enumeration below stops the moment the shared budget is spent: the
  // offer guard alone would leave the loops walking a dense scene's whole
  // blocker list (and every run and footprint after it) for nothing.
  const spent = (): boolean => budget.remaining <= 0;
  offer(request.centre);
  offer(lo);
  offer(hi);
  offer((lo + hi) / 2);
  for (let step = 0; step <= 16 && !spent(); step += 1) offer(lo + (hi - lo) * step / 16);
  // Escape seats: just clear of each blocker the run can meet — a card edge
  // (with its clearance) or the end of a piece of painted ink within reach
  // across the run. A blocker that misses the run's cross band, or whose
  // escape lands outside the straight middle, leaves that seat clamped onto
  // `lo` or `hi`, which the ladder already holds.
  for (const card of request.cards) {
    if (spent()) break;
    budget.visited = (budget.visited ?? 0) + 1;
    const cardLo = horizontal ? card.x : card.y;
    const cardHi = cardLo + (horizontal ? card.width : card.height);
    const cardCrossLo = horizontal ? card.y : card.x;
    const cardCrossHi = cardCrossLo + (horizontal ? card.height : card.width);
    if (!band(cardCrossLo, cardCrossHi, request.cardNeed)) continue;
    for (const escape of [cardLo - request.cardNeed - request.along / 2, cardHi + request.cardNeed + request.along / 2]) {
      if (escape > lo && escape < hi) offer(escape);
    }
  }
  for (const entry of request.ink) {
    if (spent()) break;
    budget.visited = (budget.visited ?? 0) + 1;
    if (!band(horizontal ? entry.minY : entry.minX, horizontal ? entry.maxY : entry.maxX, entry.need)) continue;
    const entryLo = horizontal ? entry.minX : entry.minY;
    const entryHi = horizontal ? entry.maxX : entry.maxY;
    for (const escape of [entryLo - entry.need - request.along / 2, entryHi + entry.need + request.along / 2]) {
      if (escape > lo && escape < hi) offer(escape);
    }
  }
  return retained.map((entry) => entry.value);
}

/**
 * Which preference a seat that clears the ink also keeps: `clear` holds the 6
 * CSS px card cushion as well, `zone` traded it away to clear the ink.
 */
export type InkSeatTier = "clear" | "zone";

/**
 * The tier a candidate belongs to, or `undefined` when it is inadmissible.
 *
 * Two invariants survive the repair: a pill never paints over a card (the ink
 * fix may not create the overlap the earlier placement avoided), and a
 * candidate never leaves the Option A zone the measured seat sits in — the
 * clearance contract does not outrank containment. Losing part of the 6 CSS px
 * card cushion is a preference trade the earlier placement already made, so it
 * only costs the candidate the `clear` tier.
 */
export function inkSeatTier(input: {
  /** The candidate keeps the full 6 CSS px card cushion. */
  readonly cardsClear: boolean;
  /** The candidate paints the pill over a card: never admissible. */
  readonly cardOverlap: boolean;
  /** The candidate stays inside the zone guard, or no guard applies. */
  readonly zoneClear: boolean;
}): InkSeatTier | undefined {
  if (input.cardOverlap) return undefined;
  if (!input.zoneClear) return undefined;
  if (input.cardsClear) return "clear";
  return "zone";
}
