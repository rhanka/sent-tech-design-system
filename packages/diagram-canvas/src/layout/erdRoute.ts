/**
 * ERD orthogonal router (DESIGN-r2 §§6.3-6.5, 7, 8.2).
 *
 * One router owns port allocation, route geometry and label reservation, so a
 * pill is never placed by a second solver: the search for a route of a labelled
 * relationship only accepts a horizontal segment that can host its pill.
 *
 * Model: the routing tracks of the committed channel vector, plus the lines of
 * the candidate port stubs, form a finite lattice. A route is a chain of
 * maximal straight segments ("macro moves") between lattice nodes, with a
 * straight outward stub of at least 24 world units at both ends. Committed
 * routes are obstacles: no collinear overlap, no contact, and only proper
 * interior crossings at least 4 units from any bend or endpoint. A card interior
 * is never crossed. Pills and marker envelopes are reserved rectangles.
 *
 * Determinism: every iteration order is canonical (sorted coordinates, fixed
 * side order, canonical relation order); nothing reads the clock or a random
 * source. The work counter bounds the search instead of a wall-clock cutoff.
 */
import type { Rect } from '../transform.js';

export type ErdSide = 'north' | 'east' | 'south' | 'west';
export interface ErdPoint { readonly x: number; readonly y: number }

export const ERD_ROUTE_GEOMETRY = {
  stub: 24,
  slotPitch: 24,
  slotInset: 24,
  markerReach: 22,
  markerHalf: 8,
  pillClearance: 4,
  pillEndMargin: 8,
  crossingMargin: 4,
  bendCost: 300,
  unlimitedBendCost: 700,
  // A proper crossing is legal but expensive: the search prefers a long way
  // around (outer channels, gutter runs) to crossing a committed route, which
  // keeps the hub inside its crossing budget and core at zero.
  crossingCost: 10000,
  /** Facing side 0, then the other sides, in the cost the router pays to leave on them. */
  sideCost: { facing: 0, secondary: 500, other: 1100, opposite: 1800 },
  // Search bounds (§6.7): every one of them is a hard stop, so a dense schema
  // can never trade a silent overrun for an answer nobody paid for.
  /** Entries the A* frontier may hold before the search is abandoned. */
  maxFrontier: 120_000,
  /** Feasible arrivals one search may keep as rewrite candidates. */
  maxArrivals: 512,
  /**
   * Alternative arrangements one search state may hold (§6.7). The state key
   * folds the node, the direction, the pill flag and the bend count; a state
   * that also conflated the source port would lose one of two genuinely
   * different routes through the same node, because the plan commits the port
   * the chain left from and paints it as the endpoint. The identity therefore
   * carries the source side and the source slot. Measured on archi@1, that
   * identity costs 1.95× the candidate evaluations of a side-only bucket
   * (29.68M -> 57.97M) and routes the scene in 312 crossings instead of 318;
   * keying every state by port instead of bucketing them was 2.4× the wall time.
   */
  maxAlternativeStates: 2,
  /** Stretch verdicts the per-solve cache may hold; it is flushed past this. */
  maxEdgeCache: 400_000
} as const;

const SIDES: readonly ErdSide[] = ['north', 'east', 'south', 'west'];
const OUT: Record<ErdSide, ErdPoint> = { north: { x: 0, y: -1 }, east: { x: 1, y: 0 }, south: { x: 0, y: 1 }, west: { x: -1, y: 0 } };
const OPPOSITE: Record<ErdSide, ErdSide> = { north: 'south', east: 'west', south: 'north', west: 'east' };
const EPS = 1e-6;

export interface ErdRouteEnd {
  readonly entity: string;
  /** Absolute y of the visible field row the end is bound to, when it is. */
  readonly rowY?: number;
}

export interface ErdRouteRequest {
  readonly relation: string;
  readonly from: ErdRouteEnd;
  readonly to: ErdRouteEnd;
  readonly pill?: { readonly width: number; readonly height: number };
}

export interface ErdRouteProblem {
  readonly cards: ReadonlyMap<string, Rect>;
  readonly world: { readonly width: number; readonly height: number };
  readonly trackX: readonly number[];
  readonly trackY: readonly number[];
  readonly requests: readonly ErdRouteRequest[];
  /** Candidate evaluations left for this solve; decremented as the search works. */
  readonly budget: { remaining: number };
}

export interface ErdRoutedEnd {
  readonly entity: string;
  /**
   * The planned card this end draws on, when one entity has several: the phone
   * stack repeats the remote entity of a strip as a reference card (§9.4), and
   * the end must land on that occurrence, not on the entity's first card. Grid
   * ends leave it unset — one card per entity there.
   */
  readonly card?: number;
  readonly side: ErdSide;
  readonly index: number;
  readonly coordinate: number;
  readonly point: ErdPoint;
}

export type ErdRouteClass = 'straight' | 'corridor' | 'detour';

export interface ErdRoute {
  readonly relation: string;
  readonly points: readonly ErdPoint[];
  readonly from: ErdRoutedEnd;
  readonly to: ErdRoutedEnd;
  readonly pill?: Rect;
  readonly bends: number;
  readonly crossings: number;
  readonly routeClass: ErdRouteClass;
}

export interface ErdRouteSolution {
  readonly routes: ReadonlyMap<string, ErdRoute>;
  readonly failed: readonly string[];
  readonly crossings: number;
  /** Relations in each class, for the Phase A/B/C ordering of §6.6. */
  readonly classes: Readonly<Record<ErdRouteClass, number>>;
}

interface Segment { readonly a: ErdPoint; readonly b: ErdPoint; readonly horizontal: boolean }

const slotCount = (length: number): number => Math.max(0, Math.floor((length - 2 * ERD_ROUTE_GEOMETRY.slotInset) / ERD_ROUTE_GEOMETRY.slotPitch) + 1);
const sideLength = (rect: Rect, side: ErdSide): number => (side === 'north' || side === 'south' ? rect.width : rect.height);
const portPoint = (rect: Rect, side: ErdSide, coordinate: number): ErdPoint =>
  side === 'north' ? { x: rect.x + coordinate, y: rect.y }
    : side === 'south' ? { x: rect.x + coordinate, y: rect.y + rect.height }
      : side === 'west' ? { x: rect.x, y: rect.y + coordinate }
        : { x: rect.x + rect.width, y: rect.y + coordinate };
const same = (a: number, b: number): boolean => Math.abs(a - b) < EPS;
const inflate = (rect: Rect, by: number): Rect => ({ x: rect.x - by, y: rect.y - by, width: rect.width + 2 * by, height: rect.height + 2 * by });
const closedHit = (a: Rect, b: Rect): boolean =>
  a.x <= b.x + b.width + EPS && b.x <= a.x + a.width + EPS && a.y <= b.y + b.height + EPS && b.y <= a.y + a.height + EPS;

/** The marker envelope of §7 in front of a port: 22 outward and 16 across. */
export function erdMarkerEnvelope(point: ErdPoint, side: ErdSide): Rect {
  const reach = ERD_ROUTE_GEOMETRY.markerReach, half = ERD_ROUTE_GEOMETRY.markerHalf;
  return side === 'north' ? { x: point.x - half, y: point.y - reach, width: 2 * half, height: reach }
    : side === 'south' ? { x: point.x - half, y: point.y, width: 2 * half, height: reach }
      : side === 'west' ? { x: point.x - reach, y: point.y - half, width: reach, height: 2 * half }
        : { x: point.x, y: point.y - half, width: reach, height: 2 * half };
}

const toSegments = (points: readonly ErdPoint[]): Segment[] => {
  const out: Segment[] = [];
  for (let i = 1; i < points.length; i += 1) out.push({ a: points[i - 1]!, b: points[i]!, horizontal: same(points[i - 1]!.y, points[i]!.y) });
  return out;
};

interface Committed {
  readonly relation: string;
  readonly route: ErdRoute;
  readonly segments: readonly Segment[];
  /** What a connector may not touch: the pill grown by its clearance, and the marker envelopes. */
  readonly obstacles: readonly Rect[];
  readonly pill: Rect | undefined;
  readonly markers: readonly Rect[];
  /** Enclosing box of this route's segments and reservations: a stretch that misses it cannot meet the route. */
  readonly bounds: readonly [number, number, number, number];
}

interface Candidate {
  readonly entity: string;
  readonly side: ErdSide;
  readonly index: number;
  readonly coordinate: number;
  readonly point: ErdPoint;
  readonly stubEnd: ErdPoint;
  readonly cost: number;
}

/**
 * One obstacle of the §8.2 pill test, as the exact predicate of `pillOn` reads
 * it: a rectangle (card, marker envelope, committed pill), a committed segment,
 * or the end of a committed segment.
 */
type PillObstacle =
  | { readonly kind: 'rect'; readonly rect: Rect }
  | { readonly kind: 'segment'; readonly segment: Segment }
  | { readonly kind: 'point'; readonly point: ErdPoint };

/**
 * Height of one y band of the pill-obstacle index. A pill is at most
 * `pill.maxHeight` (56) tall, so its grown rectangle never spans more than
 * `2 * clearance + 56 = 64` world units: it can only meet the obstacles of the
 * bands it covers. The index is therefore a pure pre-filter — an obstacle whose
 * y range misses the pill's cannot forbid it, whatever its test is — and the
 * verdict stays byte-identical.
 */
const PILL_BAND = 64;
const bandOf = (value: number, count: number): number => {
  const band = Math.floor(value / PILL_BAND);
  return band < 0 ? 0 : band > count - 1 ? count - 1 : band;
};
const bucket = (bands: PillObstacle[][], y0: number, y1: number, obstacle: PillObstacle): void => {
  const count = bands.length;
  for (let band = bandOf(y0, count), last = bandOf(y1, count); band <= last; band += 1) bands[band]!.push(obstacle);
};

interface Context {
  readonly problem: ErdRouteProblem;
  readonly cardList: readonly (readonly [string, Rect])[];
  readonly committed: Committed[];
  readonly used: Map<string, Set<number>>;
  /** Stretch validations keyed by endpoints and committed count: committed only grows, so a verdict at one count is stale at the next. */
  readonly edgeCache: Map<string, number>;
  /** §8.2 pill obstacles by y band; `commit` appends to it, so it always mirrors `committed` plus the cards. */
  readonly pillBands: PillObstacle[][];
}

const slotKey = (entity: string, side: ErdSide): string => entity + '/' + side;

/** Rectangles a connector of another relationship may not touch: the grown pill and both marker envelopes. */
function reservedOf(route: ErdRoute): Rect[] {
  const out: Rect[] = [];
  if (route.pill !== undefined) out.push(inflate(route.pill, ERD_ROUTE_GEOMETRY.pillClearance));
  for (const end of [route.from, route.to]) out.push(erdMarkerEnvelope(end.point, end.side));
  return out;
}

/** Enclosing `[x0, y0, x1, y1]` of a route's polyline and reservations. */
function boundsOf(points: readonly ErdPoint[], obstacles: readonly Rect[]): readonly [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const point of points) {
    x0 = Math.min(x0, point.x); y0 = Math.min(y0, point.y);
    x1 = Math.max(x1, point.x); y1 = Math.max(y1, point.y);
  }
  for (const rect of obstacles) {
    x0 = Math.min(x0, rect.x); y0 = Math.min(y0, rect.y);
    x1 = Math.max(x1, rect.x + rect.width); y1 = Math.max(y1, rect.y + rect.height);
  }
  return [x0, y0, x1, y1];
}

/**
 * Test one straight stretch against cards and committed geometry. `open` lets
 * the caller ignore contacts at its own endpoints (lattice nodes carry their
 * own occupancy status). Returns the proper crossings, or undefined when the
 * stretch is forbidden: through a card, through a reservation, collinear with
 * or touching another route, or crossing too close to a bend.
 */
function testStretch(context: Context, a: ErdPoint, b: ErdPoint, open: boolean): number | undefined {
  const horizontal = same(a.y, b.y);
  const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
  const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
  const line = horizontal ? a.y : a.x;
  for (const [, rect] of context.cardList) {
    // A stretch on the border line of a card counts as being on the card.
    const insideLine = horizontal ? line >= rect.y - EPS && line <= rect.y + rect.height + EPS : line >= rect.x - EPS && line <= rect.x + rect.width + EPS;
    if (!insideLine) continue;
    const from = horizontal ? rect.x : rect.y, to = horizontal ? rect.x + rect.width : rect.y + rect.height;
    if (lo < to - EPS && hi > from + EPS) return undefined;
  }
  let crossings = 0;
  // The stretch as a zero-thickness rectangle, and the same start-trimmed by
  // EPS for the open case: built once per test, not once per obstacle.
  const box: Rect = horizontal ? { x: lo, y: line, width: hi - lo, height: 0 } : { x: line, y: lo, width: 0, height: hi - lo };
  const innerLo = lo + EPS, innerHi = hi - EPS;
  const inner: Rect = horizontal ? { x: innerLo, y: line, width: innerHi - innerLo, height: 0 } : { x: line, y: innerLo, width: 0, height: innerHi - innerLo };
  for (const entry of context.committed) {
    // One box test per committed route instead of one per obstacle: a route
    // whose envelope misses the stretch cannot forbid it, whatever its parts do.
    const [bx0, by0, bx1, by1] = entry.bounds;
    if (horizontal) {
      if (line < by0 - EPS || line > by1 + EPS || hi < bx0 - EPS || lo > bx1 + EPS) continue;
    } else if (line < bx0 - EPS || line > bx1 + EPS || hi < by0 - EPS || lo > by1 + EPS) continue;
    for (const reserved of entry.obstacles) {
      if (open) {
        // The stretch may touch a reservation only at its own endpoints, never along it.
        if (innerHi <= innerLo) continue;
        if (closedHit(inner, reserved)) return undefined;
      } else if (closedHit(box, reserved)) return undefined;
    }
    for (const segment of entry.segments) {
      if (segment.horizontal === horizontal) {
        const sLine = horizontal ? segment.a.y : segment.a.x;
        if (!same(sLine, line)) continue;
        const sLo = horizontal ? Math.min(segment.a.x, segment.b.x) : Math.min(segment.a.y, segment.b.y);
        const sHi = horizontal ? Math.max(segment.a.x, segment.b.x) : Math.max(segment.a.y, segment.b.y);
        // Collinear: any overlap, or a touch at a point, is forbidden.
        if (open ? (lo < sHi - EPS && hi > sLo + EPS) : (lo <= sHi + EPS && hi >= sLo - EPS)) return undefined;
        continue;
      }
      // Perpendicular: the crossing point must be interior to both.
      const cross = horizontal ? segment.a.x : segment.a.y;
      const along = horizontal ? segment.a.y : segment.a.x;
      void along;
      const sLo = horizontal ? Math.min(segment.a.y, segment.b.y) : Math.min(segment.a.x, segment.b.x);
      const sHi = horizontal ? Math.max(segment.a.y, segment.b.y) : Math.max(segment.a.x, segment.b.x);
      if (cross < lo - EPS || cross > hi + EPS || line < sLo - EPS || line > sHi + EPS) continue;
      const atMyEnd = same(cross, lo) || same(cross, hi);
      const atTheirEnd = same(line, sLo) || same(line, sHi);
      if (atTheirEnd) return undefined;
      if (atMyEnd) {
        if (open) continue;
        return undefined;
      }
      const margin = ERD_ROUTE_GEOMETRY.crossingMargin;
      if (line - sLo < margin || sHi - line < margin || cross - lo < margin || hi - cross < margin) return undefined;
      crossings += 1;
    }
  }
  return crossings;
}

/**
 * Cached stretch validation. The verdict depends on the committed set, which
 * only grows within one solve, so the key carries the committed count: a hit
 * at the current count is exact, and searches after the last commit of a pass
 * (the expensive failing ones) reuse each other's edge validations.
 * Returns the crossing count, or undefined when forbidden. A verdict is charged
 * when it is computed, not when it is read: one lattice search asks for the
 * same stretch thousands of times, and a cache hit is not new work.
 */
function testStretchCached(context: Context, a: ErdPoint, b: ErdPoint, open: boolean): number | undefined {
  const forward = a.x < b.x || (a.x === b.x && a.y <= b.y);
  const p = forward ? a : b, q = forward ? b : a;
  const key = (open ? 'o' : 'c') + p.x + ',' + p.y + '>' + q.x + ',' + q.y + '@' + context.committed.length;
  const hit = context.edgeCache.get(key);
  if (hit !== undefined) return hit < 0 ? undefined : hit;
  context.problem.budget.remaining -= 1;
  if (context.problem.budget.remaining < 0) return undefined;
  const value = testStretch(context, a, b, open);
  // Bounded cache: a dense schema would otherwise keep every verdict of every
  // search alive, so past the cap the cache is flushed instead of grown.
  if (context.edgeCache.size >= ERD_ROUTE_GEOMETRY.maxEdgeCache) context.edgeCache.clear();
  context.edgeCache.set(key, value === undefined ? -1 : value);
  return value;
}

/** Free slots of a side nearest to a target coordinate, in canonical order. */
function nearestSlots(context: Context, entity: string, rect: Rect, side: ErdSide, target: number, take: number): { index: number; coordinate: number }[] {
  const count = slotCount(sideLength(rect, side));
  const used = context.used.get(slotKey(entity, side)) ?? new Set<number>();
  const free: { index: number; coordinate: number }[] = [];
  for (let index = 0; index < count; index += 1)
    if (!used.has(index)) free.push({ index, coordinate: ERD_ROUTE_GEOMETRY.slotInset + ERD_ROUTE_GEOMETRY.slotPitch * index });
  const nearest = [...free].sort((p, q) => Math.abs(p.coordinate - target) - Math.abs(q.coordinate - target) || p.index - q.index).slice(0, take);
  return nearest.sort((p, q) => p.index - q.index);
}

function facingCosts(rect: Rect, peer: Rect): Record<ErdSide, number> {
  const dx = peer.x + peer.width / 2 - (rect.x + rect.width / 2), dy = peer.y + peer.height / 2 - (rect.y + rect.height / 2);
  const horizontalFirst = Math.abs(dx) * rect.height >= Math.abs(dy) * rect.width;
  const primary: ErdSide = horizontalFirst ? (dx >= 0 ? 'east' : 'west') : (dy >= 0 ? 'south' : 'north');
  const secondary: ErdSide = horizontalFirst ? (dy >= 0 ? 'south' : 'north') : (dx >= 0 ? 'east' : 'west');
  const cost = ERD_ROUTE_GEOMETRY.sideCost;
  const out = {} as Record<ErdSide, number>;
  for (const side of SIDES)
    out[side] = side === primary ? cost.facing : side === secondary ? cost.secondary : side === OPPOSITE[primary] ? cost.opposite : cost.other;
  return out;
}

function candidatesOf(context: Context, end: ErdRouteEnd, peer: Rect, perSide: number, sides: readonly ErdSide[] = SIDES): Candidate[] {
  const rect = context.problem.cards.get(end.entity)!;
  const costs = facingCosts(rect, peer);
  const out: Candidate[] = [];
  for (const side of sides) {
    const vertical = side === 'north' || side === 'south';
    const target = vertical ? peer.x + peer.width / 2 - rect.x : peer.y + peer.height / 2 - rect.y;
    const wanted = end.rowY !== undefined && !vertical ? end.rowY - rect.y : target;
    for (const slot of nearestSlots(context, end.entity, rect, side, wanted, perSide)) {
      const point = portPoint(rect, side, slot.coordinate);
      const rowPenalty = end.rowY !== undefined ? (vertical ? 700 : Math.abs(slot.coordinate - (end.rowY - rect.y)) / ERD_ROUTE_GEOMETRY.slotPitch * 150) : 0;
      out.push({
        entity: end.entity, side, index: slot.index, coordinate: slot.coordinate, point,
        stubEnd: { x: point.x + OUT[side].x * ERD_ROUTE_GEOMETRY.stub, y: point.y + OUT[side].y * ERD_ROUTE_GEOMETRY.stub },
        cost: costs[side] + Math.abs(slot.coordinate - wanted) / ERD_ROUTE_GEOMETRY.slotPitch * 8 + rowPenalty
      });
    }
  }
  return out;
}

const toEnd = (candidate: Candidate): ErdRoutedEnd => ({ entity: candidate.entity, side: candidate.side, index: candidate.index, coordinate: candidate.coordinate, point: candidate.point });

const overlapsOpen = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width - EPS && a.x + a.width > b.x + EPS && a.y < b.y + b.height - EPS && a.y + a.height > b.y + EPS;
/** Does a straight segment pass through the interior of a rectangle? */
const segmentThroughOpen = (segment: Segment, rect: Rect): boolean => {
  if (segment.horizontal) {
    const lo = Math.min(segment.a.x, segment.b.x), hi = Math.max(segment.a.x, segment.b.x);
    return segment.a.y > rect.y + EPS && segment.a.y < rect.y + rect.height - EPS && lo < rect.x + rect.width - EPS && hi > rect.x + EPS;
  }
  const lo = Math.min(segment.a.y, segment.b.y), hi = Math.max(segment.a.y, segment.b.y);
  return segment.a.x > rect.x + EPS && segment.a.x < rect.x + rect.width - EPS && lo < rect.y + rect.height - EPS && hi > rect.y + EPS;
};

const pointInsideOpen = (point: ErdPoint, rect: Rect): boolean =>
  point.x > rect.x + EPS && point.x < rect.x + rect.width - EPS && point.y > rect.y + EPS && point.y < rect.y + rect.height - EPS;

/**
 * Does the axis-aligned run `a`-`b` pass through the interior of `rect`? The
 * scalar twin of `segmentThroughOpen`, for the walk: a route may never cross
 * its own pill, and proving that one step at a time keeps every arrival clean
 * instead of letting the search hunt for a needle among dirty endpoints.
 */
const runThroughOpen = (ax: number, ay: number, bx: number, by: number, rect: Rect): boolean =>
  ay === by
    ? ay > rect.y + EPS && ay < rect.y + rect.height - EPS
      && Math.min(ax, bx) < rect.x + rect.width - EPS && Math.max(ax, bx) > rect.x + EPS
    : ax > rect.x + EPS && ax < rect.x + rect.width - EPS
      && Math.min(ay, by) < rect.y + rect.height - EPS && Math.max(ay, by) > rect.y + EPS;

/**
 * A pill centred on a horizontal stretch, stubs and 8-unit margins excluded;
 * undefined when it cannot sit there. The obstacles are read from the y-band
 * index instead of the committed list: a rectangle, a segment or a segment end
 * that misses the pill's band cannot meet the grown pill either, so each test
 * visits the few obstacles of two bands rather than every committed one. The
 * predicates are unchanged, and only the visiting order differs.
 */
function pillOn(context: Context, request: ErdRouteRequest, y: number, from: number, to: number,
  ownA: Rect | undefined, ownB: Rect | undefined): Rect | undefined {
  const pill = request.pill;
  if (pill === undefined) return undefined;
  // Every pill check is charged: the obstacle index makes it cheap, not free.
  context.problem.budget.remaining -= 1;
  if (context.problem.budget.remaining < 0) return undefined;
  const lo = Math.min(from, to), hi = Math.max(from, to);
  if (hi - lo < pill.width + 2 * ERD_ROUTE_GEOMETRY.pillEndMargin - EPS) return undefined;
  const rect: Rect = { x: (lo + hi) / 2 - pill.width / 2, y: y - pill.height / 2, width: pill.width, height: pill.height };
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.width > context.problem.world.width || rect.y + rect.height > context.problem.world.height) return undefined;
  const grown = inflate(rect, ERD_ROUTE_GEOMETRY.pillClearance);
  const bands = context.pillBands, count = bands.length;
  for (let band = bandOf(grown.y, count), last = bandOf(grown.y + grown.height, count); band <= last; band += 1)
    for (const obstacle of bands[band]!)
      if (obstacle.kind === 'rect' ? overlapsOpen(grown, obstacle.rect)
        : obstacle.kind === 'segment' ? segmentThroughOpen(obstacle.segment, grown)
          : pointInsideOpen(obstacle.point, grown)) return undefined;
  if (ownA !== undefined && overlapsOpen(grown, ownA)) return undefined;
  if (ownB !== undefined && overlapsOpen(grown, ownB)) return undefined;
  return rect;
}

function classOf(points: readonly ErdPoint[], a: Rect, b: Rect): ErdRouteClass {
  const left = Math.min(a.x, b.x), right = Math.max(a.x + a.width, b.x + b.width);
  const top = Math.min(a.y, b.y), bottom = Math.max(a.y + a.height, b.y + b.height);
  if (points.length > 4 || points.some(p => p.x < left || p.x > right || p.y < top || p.y > bottom)) return 'detour';
  return points.length === 2 ? 'straight' : 'corridor';
}

const polyline = (from: Candidate, nodes: readonly ErdPoint[], to: Candidate): ErdPoint[] => {
  const raw = [from.point, ...nodes, to.point];
  const out: ErdPoint[] = [];
  for (const point of raw) {
    const last = out[out.length - 1];
    if (last !== undefined && same(last.x, point.x) && same(last.y, point.y)) continue;
    out.push({ x: point.x, y: point.y });
  }
  // Drop collinear interior points: only real bends stay.
  return out.filter((point, index) => {
    if (index === 0 || index === out.length - 1) return true;
    const before = out[index - 1]!, after = out[index + 1]!;
    return !((same(before.x, point.x) && same(point.x, after.x)) || (same(before.y, point.y) && same(point.y, after.y)));
  });
};

function commit(context: Context, request: ErdRouteRequest, from: Candidate, to: Candidate, points: readonly ErdPoint[], pill: Rect | undefined, crossings: number): ErdRoute | undefined {
  // Final whole-polyline check: a route may not cross or overlap itself. The
  // search validates one lattice stretch at a time, so this is the only place
  // that sees the whole polyline; a self-intersecting one is never committed.
  if (selfIntersects(points)) return undefined;
  // A pill that does not clear the whole polyline is never committed either,
  // whatever pass found the route: the invariant belongs to the geometry the
  // drawing publishes, not to one solver's candidate ordering.
  if (pill !== undefined && !pillClearsOwn(pill, points, [from, to])) return undefined;
  const bends = Math.max(0, points.length - 2);
  const route: ErdRoute = {
    relation: request.relation, points, from: toEnd(from), to: toEnd(to),
    ...(pill === undefined ? {} : { pill }), bends, crossings, routeClass: classOf(points, context.problem.cards.get(from.entity)!, context.problem.cards.get(to.entity)!)
  };
  const segments = toSegments(points);
  const obstacles = reservedOf(route);
  const markers = [route.from, route.to].map(end => erdMarkerEnvelope(end.point, end.side));
  const bounds = boundsOf(points, obstacles);
  context.committed.push({ relation: request.relation, route, segments, obstacles, pill: route.pill, markers, bounds });
  // Index the pill obstacles of this route once, so no later pill test has to walk it.
  const bands = context.pillBands;
  for (const marker of markers) bucket(bands, marker.y, marker.y + marker.height, { kind: 'rect', rect: marker });
  if (route.pill !== undefined) bucket(bands, route.pill.y, route.pill.y + route.pill.height, { kind: 'rect', rect: route.pill });
  for (const segment of segments) {
    bucket(bands, Math.min(segment.a.y, segment.b.y), Math.max(segment.a.y, segment.b.y), { kind: 'segment', segment });
    bucket(bands, segment.a.y, segment.a.y, { kind: 'point', point: segment.a });
    bucket(bands, segment.b.y, segment.b.y, { kind: 'point', point: segment.b });
  }
  for (const end of [from, to]) {
    const key = slotKey(end.entity, end.side);
    const set = context.used.get(key) ?? new Set<number>();
    set.add(end.index);
    context.used.set(key, set);
  }
  return route;
}

/** Two axis-aligned segments share more than a point: collinear overlap, or a proper crossing. */
function segmentsOverlapOpen(p: Segment, q: Segment): boolean {
  if (p.horizontal === q.horizontal) {
    if (p.horizontal ? !same(p.a.y, q.a.y) : !same(p.a.x, q.a.x)) return false;
    const [p0, p1] = p.horizontal ? [Math.min(p.a.x, p.b.x), Math.max(p.a.x, p.b.x)] : [Math.min(p.a.y, p.b.y), Math.max(p.a.y, p.b.y)];
    const [q0, q1] = p.horizontal ? [Math.min(q.a.x, q.b.x), Math.max(q.a.x, q.b.x)] : [Math.min(q.a.y, q.b.y), Math.max(q.a.y, q.b.y)];
    return Math.min(p1, q1) - Math.max(p0, q0) > EPS;
  }
  const h = p.horizontal ? p : q, v = p.horizontal ? q : p;
  const x = v.a.x, y = h.a.y;
  return x > Math.min(h.a.x, h.b.x) + EPS && x < Math.max(h.a.x, h.b.x) - EPS
    && y > Math.min(v.a.y, v.b.y) + EPS && y < Math.max(v.a.y, v.b.y) - EPS;
}

/**
 * Whole-polyline self check (§6.4): a route may touch itself only at the joins
 * of consecutive segments. Collinear overlap and proper self-crossings are
 * refused, so no committed route ever doubles back over its own run — the
 * lattice validates one stretch at a time and cannot see this by construction.
 */
function selfIntersects(points: readonly ErdPoint[]): boolean {
  const segments = toSegments(points);
  for (let i = 0; i < segments.length; i += 1)
    for (let j = i + 2; j < segments.length; j += 1) {
      // First and last segments of a closed (self-relationship) route may meet
      // at the port they share.
      if (i === 0 && j === segments.length - 1 && same(segments[i]!.a.x, segments[j]!.b.x) && same(segments[i]!.a.y, segments[j]!.b.y)) continue;
      if (segmentsOverlapOpen(segments[i]!, segments[j]!)) return true;
    }
  return false;
}

/**
 * Whole-route self check: the pill must clear the route's own other segments and
 * markers. Exported so the invariant is testable on its own: a corridor whose
 * only pill placements overlap the route itself must be refused, never committed
 * because no clear placement was found (r2's `bestClear ?? best`).
 */
export function pillClearsOwn(pill: Rect | undefined, points: readonly ErdPoint[], ends: readonly { readonly point: ErdPoint; readonly side: ErdSide }[]): boolean {
  if (pill === undefined) return true;
  const grown = inflate(pill, ERD_ROUTE_GEOMETRY.pillClearance);
  for (const end of ends) if (overlapsOpen(grown, erdMarkerEnvelope(end.point, end.side))) return false;
  const centre = pill.y + pill.height / 2, middle = pill.x + pill.width / 2;
  for (const segment of toSegments(points)) {
    const hosts = segment.horizontal && same(segment.a.y, centre)
      && Math.min(segment.a.x, segment.b.x) <= middle + EPS && Math.max(segment.a.x, segment.b.x) >= middle - EPS;
    if (hosts) continue;
    if (segmentThroughOpen(segment, grown)) return false;
  }
  return true;
}

/** Pass 1: a single segment between two facing ports at equal coordinate. */
function tryStraight(context: Context, request: ErdRouteRequest): ErdRoute | undefined {
  const a = context.problem.cards.get(request.from.entity)!, b = context.problem.cards.get(request.to.entity)!;
  const pairs: { sa: ErdSide; sb: ErdSide }[] = [];
  if (a.x + a.width <= b.x + EPS) pairs.push({ sa: 'east', sb: 'west' });
  if (b.x + b.width <= a.x + EPS) pairs.push({ sa: 'west', sb: 'east' });
  if (request.pill === undefined) {
    if (a.y + a.height <= b.y + EPS) pairs.push({ sa: 'south', sb: 'north' });
    if (b.y + b.height <= a.y + EPS) pairs.push({ sa: 'north', sb: 'south' });
  }
  let best: { cost: number; from: Candidate; to: Candidate; points: ErdPoint[]; pill: Rect | undefined; crossings: number } | undefined;
  for (const { sa, sb } of pairs) {
    const vertical = sa === 'north' || sa === 'south';
    const countA = slotCount(sideLength(a, sa));
    const usedA = context.used.get(slotKey(request.from.entity, sa)) ?? new Set<number>();
    const usedB = context.used.get(slotKey(request.to.entity, sb)) ?? new Set<number>();
    const wantedA = request.from.rowY !== undefined && !vertical ? request.from.rowY - a.y : undefined;
    const wantedB = request.to.rowY !== undefined && !vertical ? request.to.rowY - b.y : undefined;
    for (let ia = 0; ia < countA; ia += 1) {
      // Every port pair is a straight candidate: charge it before it is tested.
      context.problem.budget.remaining -= 1;
      if (context.problem.budget.remaining < 0) break;
      if (usedA.has(ia)) continue;
      const ca = ERD_ROUTE_GEOMETRY.slotInset + ERD_ROUTE_GEOMETRY.slotPitch * ia;
      const pa = portPoint(a, sa, ca);
      const absolute = vertical ? pa.x : pa.y;
      const cb = absolute - (vertical ? b.x : b.y);
      const ib = (cb - ERD_ROUTE_GEOMETRY.slotInset) / ERD_ROUTE_GEOMETRY.slotPitch;
      if (!Number.isInteger(ib) || ib < 0 || ib >= slotCount(sideLength(b, sb)) || usedB.has(ib)) continue;
      const pb = portPoint(b, sb, cb);
      context.problem.budget.remaining -= 1;
      const crossings = testStretch(context, pa, pb, false);
      if (crossings === undefined) continue;
      const from: Candidate = { entity: request.from.entity, side: sa, index: ia, coordinate: ca, point: pa, stubEnd: pa, cost: 0 };
      const to: Candidate = { entity: request.to.entity, side: sb, index: ib, coordinate: cb, point: pb, stubEnd: pb, cost: 0 };
      let pill: Rect | undefined;
      if (request.pill !== undefined) {
        pill = pillOn(context, request, pa.y, pa.x + OUT[sa].x * ERD_ROUTE_GEOMETRY.stub, pb.x + OUT[sb].x * ERD_ROUTE_GEOMETRY.stub,
          erdMarkerEnvelope(pa, sa), erdMarkerEnvelope(pb, sb));
        if (pill === undefined) continue;
      }
      const cost = crossings * ERD_ROUTE_GEOMETRY.crossingCost
        + (wantedA === undefined ? 0 : Math.abs(ca - wantedA)) + (wantedB === undefined ? 0 : Math.abs(cb - wantedB))
        + (wantedA === undefined && wantedB === undefined ? Math.abs(ca - sideLength(a, sa) / 2) * 0.01 : 0);
      if (best === undefined || cost < best.cost - EPS) best = { cost, from, to, points: [pa, pb], pill, crossings };
    }
  }
  if (best === undefined) return undefined;
  return commit(context, request, best.from, best.to, best.points, best.pill, best.crossings);
}

// ---------------------------------------------------------------- lattice search

/**
 * Binary min-heap of the A* frontier. Keys and values live in two parallel
 * arrays: the frontier grows to tens of thousands of entries per search, and a
 * wrapper object per push is a large share of the garbage the solve produces.
 */
class Heap<T> {
  private readonly keys: number[] = [];
  private readonly values: (T | undefined)[] = [];
  get size(): number { return this.keys.length; }
  push(key: number, value: T): void {
    const keys = this.keys, values = this.values;
    keys.push(key);
    values.push(value);
    let i = keys.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (keys[parent]! <= keys[i]!) break;
      const swapKey = keys[parent]!, swapValue = values[parent];
      keys[parent] = keys[i]!; values[parent] = values[i];
      keys[i] = swapKey; values[i] = swapValue;
      i = parent;
    }
  }
  pop(): { key: number; value: T } | undefined {
    const keys = this.keys, values = this.values;
    if (keys.length === 0) return undefined;
    const topKey = keys[0]!, topValue = values[0]!, lastKey = keys.pop()!, lastValue = values.pop();
    if (keys.length > 0) {
      keys[0] = lastKey; values[0] = lastValue;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < keys.length && keys[l]! < keys[m]!) m = l;
        if (r < keys.length && keys[r]! < keys[m]!) m = r;
        if (m === i) break;
        const swapKey = keys[m]!, swapValue = values[m];
        keys[m] = keys[i]!; values[m] = values[i];
        keys[i] = swapKey; values[i] = swapValue;
        i = m;
      }
    }
    return { key: topKey, value: topValue as T };
  }
}

interface SearchNode {
  readonly ix: number;
  readonly iy: number;
  /** Direction of the macro that arrived here: 0 north, 1 east, 2 south, 3 west; -1 at a source port. */
  readonly dir: number;
  readonly pill: boolean;
  readonly bends: number;
  readonly cost: number;
  readonly parent: SearchNode | undefined;
  readonly pillRect: Rect | undefined;
  readonly crossings: number;
  /** Source candidate this chain started from. */
  readonly source: Candidate;
}

const DIRS: readonly ErdPoint[] = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];
/** The two directions a macro arriving north/south (resp. east/west) may turn into. */
const TURNS_HORIZONTAL: readonly number[] = [1, 3];
const TURNS_VERTICAL: readonly number[] = [0, 2];
const dirOf = (side: ErdSide): number => SIDES.indexOf(side);

/**
 * Arrangements kept per (node, direction, pill flag, bends) bucket, i.e. the
 * bounded alternative states of §6.7. A bucket holds one entry per (source
 * side, source slot, pill position): those are what make two chains through one
 * node different routes, and conflating them loses an arrangement the arrival
 * dedup cannot recover. Two source ports of one side are as distinct as two
 * sides — the plan commits one of them and the painted route starts on it — so
 * the slot is part of the identity, not just the side. The bucket is capped, so
 * the state space stays `limit` entries per base instead of one per slot.
 */
export interface ErdAlternativeStates {
  /**
   * Slot of one identity under `base`; with `reserve` a new identity claims the
   * next free slot, and -1 means the bucket is full or the identity unknown.
   */
  slotOf(base: number, side: number, slot: number, pillRect: Rect | undefined, reserve: boolean): number;
  /** Best cost belongs to the identity for the lifetime of this search. */
  at(base: number, index: number): { best: number } | undefined;
  /** Identities kept under `base`, 0 when the base was never seen. */
  count(base: number): number;
}

/**
 * Lattice bases are consecutive integers. Allocate the index once, then only
 * materialise buckets and costs for visited states. A slot is never evicted,
 * so a queued node can check its cost directly when popped.
 */
export const createAlternativeStates = (limit: number, bases = 0): ErdAlternativeStates => {
  interface State { side: number; slot: number; x: number; y: number; best: number }
  const seen: State[][] = new Array(bases);
  return {
    slotOf(base, side, slot, pillRect, reserve) {
      const px = pillRect === undefined ? -1 : pillRect.x, py = pillRect === undefined ? -1 : pillRect.y;
      let bucket = seen[base];
      if (bucket === undefined) {
        if (!reserve) return -1;
        seen[base] = bucket = [];
      }
      for (let index = 0; index < bucket.length; index += 1) {
        const state = bucket[index]!;
        if (state.side === side && state.slot === slot && state.x === px && state.y === py) return index;
      }
      if (!reserve || bucket.length >= limit) return -1;
      bucket.push({ side, slot, x: px, y: py, best: Infinity });
      return bucket.length - 1;
    },
    at(base, index) { return seen[base]?.[index]; },
    count(base) { return seen[base]?.length ?? 0; }
  };
};

function searchLattice(context: Context, request: ErdRouteRequest, maxBends: number, sources: readonly Candidate[], targets: readonly Candidate[]): ErdRoute | undefined {
  const problem = context.problem;
  const xset = new Set<number>(problem.trackX), yset = new Set<number>(problem.trackY);
  for (const c of [...sources, ...targets]) {
    xset.add(c.point.x); yset.add(c.point.y); xset.add(c.stubEnd.x); yset.add(c.stubEnd.y);
  }
  const xs = [...xset].filter(x => x >= 0 && x <= problem.world.width).sort((p, q) => p - q);
  const ys = [...yset].filter(y => y >= 0 && y <= problem.world.height).sort((p, q) => p - q);
  const nx = xs.length, ny = ys.length;
  const xIndex = new Map(xs.map((x, i) => [x, i])), yIndex = new Map(ys.map((y, i) => [y, i]));
  const idOf = (ix: number, iy: number): number => ix * ny + iy;
  // Node status: 0 free, 1 a committed horizontal passes, 2 a committed vertical passes, 3 unusable.
  const status = new Uint8Array(nx * ny);
  const markNode = (ix: number, iy: number, value: number): void => {
    const id = idOf(ix, iy);
    status[id] = status[id] === 0 || status[id] === value ? value : 3;
  };
  // Index range of a sorted coordinate list inside [lo, hi], by scan: lists
  // are short and cards few, so this beats an nx*ny*cards triple loop.
  const spanOf = (values: readonly number[], lo: number, hi: number): [number, number] => {
    let start = values.length, end = -1;
    for (let i = 0; i < values.length; i += 1) {
      const v = values[i]!;
      if (v >= lo - EPS && v <= hi + EPS) {
        if (start === values.length) start = i;
        end = i;
      }
    }
    return [start, end];
  };
  const blockRect = (rect: Rect): void => {
    const [ix0, ix1] = spanOf(xs, rect.x, rect.x + rect.width);
    const [iy0, iy1] = spanOf(ys, rect.y, rect.y + rect.height);
    for (let ix = ix0; ix <= ix1; ix += 1)
      for (let iy = iy0; iy <= iy1; iy += 1) status[idOf(ix, iy)] = 3;
  };
  for (const [, rect] of context.cardList) blockRect(rect);
  for (const entry of context.committed) {
    for (const reserved of entry.obstacles) blockRect(reserved);
    for (const segment of entry.segments) {
      if (segment.horizontal) {
        const iy = yIndex.get(segment.a.y);
        if (iy === undefined) continue;
        const lo = Math.min(segment.a.x, segment.b.x), hi = Math.max(segment.a.x, segment.b.x);
        for (let ix = 0; ix < nx; ix += 1) {
          const x = xs[ix]!;
          if (x < lo - EPS || x > hi + EPS) continue;
          markNode(ix, iy, same(x, lo) || same(x, hi) ? 3 : 1);
        }
      } else {
        const ix = xIndex.get(segment.a.x);
        if (ix === undefined) continue;
        const lo = Math.min(segment.a.y, segment.b.y), hi = Math.max(segment.a.y, segment.b.y);
        for (let iy = 0; iy < ny; iy += 1) {
          const y = ys[iy]!;
          if (y < lo - EPS || y > hi + EPS) continue;
          markNode(ix, iy, same(y, lo) || same(y, hi) ? 3 : 2);
        }
      }
    }
  }
  // Unit edges: crossing count, or -1 when forbidden. h: (ix,iy)->(ix+1,iy); v: (ix,iy)->(ix,iy+1).
  const hEdge = new Int16Array(nx * ny).fill(-2), vEdge = new Int16Array(nx * ny).fill(-2);
  const edgeOf = (horizontal: boolean, ix: number, iy: number): number => {
    const table = horizontal ? hEdge : vEdge, id = idOf(ix, iy);
    if (table[id] === -2) {
      const a = { x: xs[ix]!, y: ys[iy]! }, b = horizontal ? { x: xs[ix + 1]!, y: ys[iy]! } : { x: xs[ix]!, y: ys[iy + 1]! };
      const result = testStretchCached(context, a, b, true);
      table[id] = result === undefined ? -1 : result;
    }
    return table[id]!;
  };
  // Targets of each node, by node id: a plain array lookup in the walk, which
  // runs millions of times, instead of a map probe per lattice step.
  const targetsAt: (Candidate[] | undefined)[] = new Array(nx * ny);
  for (const target of targets) {
    const ix = xIndex.get(target.stubEnd.x)!, iy = yIndex.get(target.stubEnd.y)!;
    const nodeId = ix * ny + iy;
    const list = targetsAt[nodeId] ?? [];
    list.push(target);
    targetsAt[nodeId] = list;
  }
  // Source and target marker envelopes are fixed for the whole search.
  const markers = new Map<Candidate, Rect>();
  const markerOf = (candidate: Candidate): Rect => {
    const known = markers.get(candidate);
    if (known !== undefined) return known;
    const marker = erdMarkerEnvelope(candidate.point, candidate.side);
    markers.set(candidate, marker);
    return marker;
  };
  // A* lower bound: the Manhattan distance to the nearest target stub end.
  const heuristic = (x: number, y: number): number => {
    let bound = Infinity;
    for (const target of targets) bound = Math.min(bound, Math.abs(x - target.stubEnd.x) + Math.abs(y - target.stubEnd.y));
    return bound;
  };
  const bendBuckets = maxBends >= 99 ? 1 : maxBends + 1;
  // Four arrival directions and two pill flags per lattice point, as in stateBase.
  const alternatives = createAlternativeStates(ERD_ROUTE_GEOMETRY.maxAlternativeStates, nx * ny * 8 * bendBuckets);
  const stateBase = (id: number, dir: number, pill: boolean, bends: number): number =>
    ((id * 4 + dir) * 2 + (pill ? 1 : 0)) * bendBuckets + (bendBuckets === 1 ? 0 : bends);
  const bendCost = maxBends >= 99 ? ERD_ROUTE_GEOMETRY.unlimitedBendCost : ERD_ROUTE_GEOMETRY.bendCost;
  const labelled = request.pill !== undefined;
  interface Arrival { cost: number; node: SearchNode; target: Candidate; pill: Rect | undefined; crossings: number }
  // The frontier, the incumbent, the cheapest arrival of any kind and the
  // hard-stop flags of this search (00a76.7 bounds).
  // All improvements of an identity share its cost. Terminal arrivals never enter the heap.
  const heap = new Heap<SearchNode & { state: { best: number } }>();
  let found: Arrival | undefined;
  // Every feasible arrival, cheapest first at the end: the cheapest arrival's
  // pill can collide with its own route's other segments, so the search keeps
  // alternatives instead of discarding the whole relation.
  let foundArrivals: Arrival[] = [];
  const keptArrivals = new Set<string>();
  let exhausted = false;
  // Cheapest arrival seen, feasible or not: a pill that cannot clear its own
  // route may never be committed, but its cost still bounds the search, so the
  // enumeration ends where the geometry does instead of at the edge of the
  // lattice. Read through calls: `expand` writes both from a closure, and a
  // direct read would still be narrowed to the `undefined` written above it.
  let bound: number | undefined;
  const incumbent = (): Arrival | undefined => found;
  const heldBound = (): number | undefined => bound;

  /** The finished polyline of a chain that ends at `target`, collapsed exactly as `commit` will. */
  const chainPoints = (node: SearchNode, target: Candidate): ErdPoint[] => {
    const nodes: ErdPoint[] = [];
    for (let n: SearchNode | undefined = node; n !== undefined; n = n.parent) nodes.unshift({ x: xs[n.ix]!, y: ys[n.iy]! });
    return polyline(node.source, nodes, target);
  };

  // A macro move from a node (or a source port) along `d`, ending at each legal lattice node.
  // Coordinates stay scalars until a branch actually needs a point, because this
  // walk runs millions of times on a hub scene and one allocation per step is
  // most of the garbage the solve produces.
  const expand = (startX: number, startY: number, startIx: number, startIy: number, d: number, from: SearchNode | undefined, source: Candidate, fromPort: boolean): void => {
    // Starting one macro traversal is one candidate operation.
    problem.budget.remaining -= 1;
    if (problem.budget.remaining < 0 || exhausted) return;
    const step = DIRS[d]!, horizontal = d === 1 || d === 3, stepX = step.x, stepY = step.y;
    const sourceMarker = markerOf(source), sourceSide = dirOf(source.side);
    const parentPill = from?.pill ?? false, parentPillRect = from?.pillRect, parentCost = from?.cost ?? source.cost;
    const parentCrossings = from?.crossings ?? 0;
    // The segment's own start: from a port, the stub counts; from a node, it does not.
    const startsAtPort = fromPort || from === undefined;
    const stubLead = startsAtPort ? ERD_ROUTE_GEOMETRY.stub : 0;
    const baseBends = from === undefined ? 0 : from.bends + 1;
    if (baseBends > maxBends) return;
    // A route may not cross the pill it already hosts: the grown pill is fixed
    // for this macro, so each step is one rectangle test against scalars.
    const ownGrown = parentPillRect === undefined ? undefined : inflate(parentPillRect, ERD_ROUTE_GEOMETRY.pillClearance);
    let ix = startIx, iy = startIy, crossings = 0, length = 0;
    let previousX = startX, previousY = startY;
    for (;;) {
      const nextIx = ix + stepX, nextIy = iy + stepY;
      if (nextIx < 0 || nextIx >= nx || nextIy < 0 || nextIy >= ny) return;
      const nodeX = xs[nextIx]!, nodeY = ys[nextIy]!;
      // Every lattice step is one candidate operation, however cheap the cached
      // edge verdict makes it: the walk is the work, so the counter counts it
      // and the budget stops the walk at the step that spends the last charge.
      problem.budget.remaining -= 1;
      if (problem.budget.remaining < 0 || exhausted) return;
      if (length === 0 && fromPort) {
        // Stub from the port to the first lattice node; it needs its own test.
        const stub = testStretchCached(context, { x: startX, y: startY }, { x: nodeX, y: nodeY }, true);
        if (stub === undefined) return;
        crossings += stub;
      } else {
        const edge = edgeOf(horizontal, Math.min(ix, nextIx), Math.min(iy, nextIy));
        if (edge < 0) return;
        crossings += edge;
      }
      if (ownGrown !== undefined && runThroughOpen(previousX, previousY, nodeX, nodeY, ownGrown)) return;
      length += Math.abs(nodeX - previousX) + Math.abs(nodeY - previousY);
      previousX = nodeX; previousY = nodeY;
      ix = nextIx; iy = nextIy;
      const id = nextIx * ny + nextIy, here = status[id]!;
      const distance = Math.abs(nodeX - startX) + Math.abs(nodeY - startY);
      // Finish at a target whose stub ends at this node, arriving inward.
      const arrivals = targetsAt[id];
      if (arrivals !== undefined && here === 0) {
        for (const target of arrivals) {
          if (dirOf(target.side) !== (d + 2) % 4) continue;
          if (target.entity === source.entity && target.side === source.side && target.index === source.index) continue;
          if (distance < stubLead) continue;
          const closing = testStretchCached(context, { x: nodeX, y: nodeY }, target.point, true);
          if (closing === undefined) continue;
          if (ownGrown !== undefined && runThroughOpen(nodeX, nodeY, target.point.x, target.point.y, ownGrown)) continue;
          let pillRect: Rect | undefined = parentPillRect, hosted = parentPill;
          if (labelled && !hosted && horizontal) {
            // Only the chosen ports' own marker envelopes constrain this pill;
            // unchosen candidates reserve nothing.
            const a = (startsAtPort ? startX + stepX * ERD_ROUTE_GEOMETRY.stub : startX), b = target.point.x - stepX * ERD_ROUTE_GEOMETRY.stub;
            pillRect = pillOn(context, request, nodeY, a, b, sourceMarker, markerOf(target));
            hosted = pillRect !== undefined;
          }
          if (labelled && !hosted) continue;
          const bends = baseBends;
          if (bends > maxBends) continue;
          const total = parentCost + length + (target.cost) + crossings * ERD_ROUTE_GEOMETRY.crossingCost + closing * ERD_ROUTE_GEOMETRY.crossingCost + (from === undefined ? 0 : bendCost)
            + Math.max(0, bends - 2) * 6000 + ERD_ROUTE_GEOMETRY.stub;
          // The arrival is complete, so its pill can be tested against the whole
          // polyline right now: an arrival whose pill collides with its own route
          // is refused here, and never becomes the answer.
          problem.budget.remaining -= 1;
          if (problem.budget.remaining < 0) return;
          const terminal: SearchNode = {
            ix, iy, dir: d, pill: hosted, bends, cost: total, parent: from, pillRect, crossings: parentCrossings + crossings + closing, source
          };
          const points = chainPoints(terminal, target);
          if (!pillClearsOwn(pillRect, points, [source, target])) continue;
          // The bound is what ends the search, so only an arrival the router
          // would actually commit may lower it (§6.7): the whole polyline is
          // validated here — pill clearance AND self-intersection — because
          // `commit` refuses a self-intersecting route, and pricing the search
          // with an arrival that will be refused prunes the shapes that fit.
          if (selfIntersects(points)) continue;
          if (bound === undefined || total < bound - EPS) bound = total;
          // Bounded arrivals: a search that keeps more feasible endpoints than
          // this stops, and the cheapest one it already holds is committed.
          // Arrivals are told apart by their target port *and* their pill's
          // position, so two arrangements of the same relationship are both
          // kept: only an identical pair is a duplicate.
          const arrivalKey = target.entity + '/' + target.side + '/' + target.index + '@'
            + (pillRect === undefined ? '-' : pillRect.x + ',' + pillRect.y);
          if (keptArrivals.has(arrivalKey)) continue;
          if (foundArrivals.length >= ERD_ROUTE_GEOMETRY.maxArrivals) { exhausted = true; return; }
          keptArrivals.add(arrivalKey);
          const arrival = { cost: total, node: terminal, target, pill: pillRect, crossings: terminal.crossings };
          foundArrivals.push(arrival);
          if (found === undefined || total < found.cost - EPS) found = arrival;
        }
      }
      // Pass through, or end the macro here and turn.
      const canEnd = here === 0 && length > 0 && (!startsAtPort || distance >= ERD_ROUTE_GEOMETRY.stub);
      if (canEnd) {
        let pillRect = parentPillRect, hosted = parentPill;
        if (labelled && !hosted && horizontal) {
          const a = (startsAtPort ? startX + stepX * ERD_ROUTE_GEOMETRY.stub : startX);
          pillRect = pillOn(context, request, nodeY, a, nodeX, sourceMarker, undefined);
          hosted = pillRect !== undefined;
        }
        const cost = parentCost + length + crossings * ERD_ROUTE_GEOMETRY.crossingCost + (from === undefined ? 0 : bendCost) + Math.max(0, baseBends - 2) * 6000;
        const base = stateBase(id, d, hosted, Math.min(baseBends, maxBends));
        // The source slot is part of the identity: two chains that leave the
        // same side from different ports land on different painted routes.
        const slot = alternatives.slotOf(base, sourceSide, source.index, pillRect, true);
        const state = slot < 0 ? undefined : alternatives.at(base, slot);
        // A bucket that already holds `maxAlternativeStates` arrangements keeps
        // them: the extra arrangement is dropped rather than grown, so the state
        // space stays bounded whatever the lattice holds.
        if (state !== undefined && state.best > cost + EPS) {
          // The frontier is bounded too: past its cap the search stops and the
          // relation is reported as failed instead of growing without limit.
          if (heap.size >= ERD_ROUTE_GEOMETRY.maxFrontier) { exhausted = true; return; }
          state.best = cost;
          heap.push(cost + heuristic(nodeX, nodeY), {
            state, ix, iy, dir: d, pill: hosted, bends: baseBends, cost, parent: from, pillRect, crossings: parentCrossings + crossings, source
          });
        }
      }
      const compatible = here === 0 || (here === 1 && !horizontal) || (here === 2 && horizontal);
      if (!compatible) return;
      if (here !== 0) crossings += 1;
      if (problem.budget.remaining < 0) return;
    }
  };

  // One search over every source port: the source ordinal is part of the state
  // key, so two chains that reach a node by different ports never deduplicate,
  // and the lattice is paid for once instead of once per port.
  for (const source of sources) {
    const d = dirOf(source.side);
    const lineIx = xIndex.get(source.point.x)!, lineIy = yIndex.get(source.point.y)!;
    expand(source.point.x, source.point.y, lineIx, lineIy, d, undefined, source, true);
    if (problem.budget.remaining < 0) return undefined;
  }
  while (!exhausted) {
    const entry = heap.pop();
    if (entry === undefined) break;
    const limit = heldBound();
    if (limit !== undefined && entry.key >= limit - EPS) break;
    // A stale entry is a candidate operation like any other: the pop is charged
    // before the staleness test, so a stream of dead entries is never free. One
    // search-state expansion per popped entry (§6.7); unit-edge validations are
    // counted where they are computed, in testStretchCached. The shared budget
    // is the only stop: a per-search cap would strand a dense schema whose hard
    // relationship needs more states than a sparse one spends in total.
    problem.budget.remaining -= 1;
    if (problem.budget.remaining < 0) return undefined;
    const node = entry.value;
    if (node.state.best < node.cost - EPS) continue;
    const turns = node.dir === 0 || node.dir === 2 ? TURNS_HORIZONTAL : TURNS_VERTICAL;
    const hereX = xs[node.ix]!, hereY = ys[node.iy]!;
    for (const turn of turns) expand(hereX, hereY, node.ix, node.iy, turn, node, node.source, false);
  }
  if (incumbent() === undefined) return undefined;
  // Every kept arrival already clears its own pill; `commit` still refuses a
  // self-intersecting polyline, so a slightly dearer arrival may win on the
  // whole-route check.
  foundArrivals.sort((p, q) => p.cost - q.cost);
  for (const candidate of foundArrivals) {
    const route = commit(context, request, candidate.node.source, candidate.target,
      chainPoints(candidate.node, candidate.target), candidate.pill, candidate.crossings);
    if (route !== undefined) return route;
  }
  return undefined;
}

/**
 * Pass 2 (§6.5): enumerate the zero-, one- and two-bend candidates over legal
 * port pairs and channel tracks instead of searching a lattice. Shapes:
 * H-V-H and V-H-V through a track, plus the two one-bend L shapes. A labelled
 * candidate is only feasible when a horizontal segment hosts its pill (§8.2).
 * Cost follows §6.5: crossings first, then length and bends; port costs carry
 * the facing-side and exact-row preferences of §6.3.
 */
function tryCorridor(context: Context, request: ErdRouteRequest): ErdRoute | undefined {
  const problem = context.problem;
  const a = problem.cards.get(request.from.entity)!, b = problem.cards.get(request.to.entity)!;
  const sources = candidatesOf(context, request.from, b, 3);
  const targets = candidatesOf(context, request.to, a, 3);
  const labelled = request.pill !== undefined;
  const stub = ERD_ROUTE_GEOMETRY.stub;
  type Shape = { cost: number; from: Candidate; to: Candidate; points: ErdPoint[]; pill: Rect | undefined; crossings: number };
  // A pill that overlaps a card, a marker, another pill or its own route is not
  // a shape the router may commit (§8.2): the candidate is refused outright and
  // the caller's Phase C answers by widening the channel the pill needs, so the
  // geometry it commits is always one it can paint. A schema whose labels have
  // nowhere to sit inside the channel bound is refused as a whole rather than
  // published with an overlapping pill.
  let best: Shape | undefined;
  const consider = (fromC: Candidate, toC: Candidate, bends: readonly ErdPoint[], portions: readonly { y: number; a: number; b: number }[]): void => {
    problem.budget.remaining -= 1;
    if (problem.budget.remaining < 0) return;
    const points = polyline(fromC, bends, toC);
    let crossings = 0, length = 0;
    for (const segment of toSegments(points)) {
      const result = testStretchCached(context, segment.a, segment.b, false);
      if (result === undefined) return;
      crossings += result;
      length += Math.abs(segment.b.x - segment.a.x) + Math.abs(segment.b.y - segment.a.y);
    }
    let pill: Rect | undefined;
    if (labelled) {
      const ownA = erdMarkerEnvelope(fromC.point, fromC.side), ownB = erdMarkerEnvelope(toC.point, toC.side);
      for (const portion of portions) {
        pill = pillOn(context, request, portion.y, portion.a, portion.b, ownA, ownB);
        if (pill !== undefined) break;
      }
      if (pill === undefined) return;
      if (!pillClearsOwn(pill, points, [fromC, toC])) return;
    }
    const cost = crossings * ERD_ROUTE_GEOMETRY.crossingCost + length
      + Math.max(0, points.length - 2) * ERD_ROUTE_GEOMETRY.bendCost + fromC.cost + toC.cost;
    if (best === undefined || cost < best.cost - EPS) best = { cost, from: fromC, to: toC, points, pill, crossings };
  };
  // Three central slots span only 48 units. For overlapping columns,
  // search the facing edges independently of the small general candidate
  // set. Only jogs long enough to carry the pill can be legal.
  if (request.pill && a.x < b.x + b.width && b.x < a.x + a.width
    && (a.y + a.height + 2 * stub <= b.y || b.y + b.height + 2 * stub <= a.y)) {
    const side = a.y < b.y ? 'south' : 'north';
    const facing = candidatesOf(context, request.from, b, Infinity, [side]);
    const opposite = candidatesOf(context, request.to, a, Infinity, [OPPOSITE[side]]);
    const needed = request.pill.width + 2 * ERD_ROUTE_GEOMETRY.pillEndMargin;
    const low = Math.min(a.y + a.height, b.y + b.height) + stub;
    const high = Math.max(a.y, b.y) - stub;
    const tracks = [...new Set([low, ...problem.trackY.filter(y => y > low && y < high), high])];
    for (const from of facing) {
      if (problem.budget.remaining < 0) break;
      for (const to of opposite) {
        if (--problem.budget.remaining < 0) break;
        if (Math.abs(from.point.x - to.point.x) < needed - EPS) continue;
        for (const y of tracks) {
          if (problem.budget.remaining < 0) break;
          consider(from, to, [{ x: from.point.x, y }, { x: to.point.x, y }], [{ y, a: from.point.x, b: to.point.x }]);
        }
      }
    }
  }
  for (const fromC of sources) {
    if (problem.budget.remaining < 0) break;
    for (const toC of targets) {
      // No track is enumerated once the budget is spent (§6.7).
      if (problem.budget.remaining < 0) break;
      if (fromC.entity === toC.entity && fromC.side === toC.side && fromC.index === toC.index) continue;
      const fromH = fromC.side === 'east' || fromC.side === 'west';
      const toH = toC.side === 'east' || toC.side === 'west';
      if (fromH && toH) {
        const dirF = OUT[fromC.side].x, dirT = OUT[toC.side].x;
        // Channel tracks plus the two terminal stub lines (§6.5 visibility graph).
        const xs = [...new Set([...problem.trackX, fromC.stubEnd.x, toC.stubEnd.x])].sort((p, q) => p - q);
        for (const x of xs) {
          // Each channel track is an enumerated candidate: charge it, hit or miss.
          problem.budget.remaining -= 1;
          if (problem.budget.remaining < 0) break;
          if ((x - fromC.point.x) * dirF < stub - EPS || (x - toC.point.x) * dirT < stub - EPS) continue;
          consider(fromC, toC, [{ x, y: fromC.point.y }, { x, y: toC.point.y }], [
            { y: fromC.point.y, a: fromC.point.x + dirF * stub, b: x },
            { y: toC.point.y, a: x, b: toC.point.x + dirT * stub }
          ]);
        }
      } else if (!fromH && !toH) {
        const dirF = OUT[fromC.side].y, dirT = OUT[toC.side].y;
        const ys = [...new Set([...problem.trackY, fromC.stubEnd.y, toC.stubEnd.y])].sort((p, q) => p - q);
        for (const y of ys) {
          problem.budget.remaining -= 1;
          if (problem.budget.remaining < 0) break;
          if ((y - fromC.point.y) * dirF < stub - EPS || (y - toC.point.y) * dirT < stub - EPS) continue;
          consider(fromC, toC, [{ x: fromC.point.x, y }, { x: toC.point.x, y }], [
            { y, a: fromC.point.x, b: toC.point.x }
          ]);
        }
      } else if (fromH) {
        const dirF = OUT[fromC.side].x;
        if ((toC.point.x - fromC.point.x) * dirF < stub - EPS) continue;
        if ((fromC.point.y - toC.point.y) * OUT[toC.side].y < stub - EPS) continue;
        consider(fromC, toC, [{ x: toC.point.x, y: fromC.point.y }], [
          { y: fromC.point.y, a: fromC.point.x + dirF * stub, b: toC.point.x }
        ]);
      } else {
        const dirT = OUT[toC.side].x;
        if ((toC.point.y - fromC.point.y) * OUT[fromC.side].y < stub - EPS) continue;
        if ((fromC.point.x - toC.point.x) * dirT < stub - EPS) continue;
        consider(fromC, toC, [{ x: fromC.point.x, y: toC.point.y }], [
          { y: toC.point.y, a: fromC.point.x, b: toC.point.x + dirT * stub }
        ]);
      }
    }
  }
  if (best === undefined) return undefined;
  return commit(context, request, best.from, best.to, best.points, best.pill, best.crossings);
}

function tryLattice(context: Context, request: ErdRouteRequest, maxBends: number): ErdRoute | undefined {
  const a = context.problem.cards.get(request.from.entity)!, b = context.problem.cards.get(request.to.entity)!;
  if (request.from.entity === request.to.entity) {
    // A self relationship leaves and re-enters one side on two distinct slots (§6.3).
    const pill = request.pill;
    const gap = pill === undefined ? 1 : Math.max(1, Math.ceil((pill.width + 2 * ERD_ROUTE_GEOMETRY.pillEndMargin) / ERD_ROUTE_GEOMETRY.slotPitch));
    for (const side of ['south', 'east', 'north', 'west'] as const) {
      const count = slotCount(sideLength(a, side));
      const used = context.used.get(slotKey(request.from.entity, side)) ?? new Set<number>();
      for (let i = 0; i + gap < count; i += 1) {
        if (used.has(i) || used.has(i + gap)) continue;
        const make = (index: number): Candidate => {
          const coordinate = ERD_ROUTE_GEOMETRY.slotInset + ERD_ROUTE_GEOMETRY.slotPitch * index;
          const point = portPoint(a, side, coordinate);
          return { entity: request.from.entity, side, index, coordinate, point, stubEnd: { x: point.x + OUT[side].x * ERD_ROUTE_GEOMETRY.stub, y: point.y + OUT[side].y * ERD_ROUTE_GEOMETRY.stub }, cost: 0 };
        };
        const route = searchLattice(context, request, 99, [make(i)], [make(i + gap)]);
        if (route !== undefined) return route;
      }
    }
    return undefined;
  }
  const sources = candidatesOf(context, request.from, b, 3), targets = candidatesOf(context, request.to, a, 3);
  return searchLattice(context, request, maxBends, sources, targets);
}

/** The three passes of §6.6: every straight route first, then minimal corridors, then structural routes. */
export function routeErd(problem: ErdRouteProblem): ErdRouteSolution {
  const cardList = [...problem.cards.entries()].sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0));
  // One band per 64 world units of height, so a pill only ever reads the few
  // obstacles its own bands hold (see `PILL_BAND`).
  const pillBands: PillObstacle[][] = Array.from({ length: Math.max(1, Math.ceil(problem.world.height / PILL_BAND) + 1) }, () => []);
  for (const [, card] of cardList) bucket(pillBands, card.y, card.y + card.height, { kind: 'rect', rect: card });
  const context: Context = { problem, cardList, committed: [], used: new Map(), edgeCache: new Map(), pillBands };
  const routes = new Map<string, ErdRoute>();
  const failed: string[] = [];
  let pending = [...problem.requests];
  let spent = false;
  for (const pass of [0, 1, 2] as const) {
    if (spent) break;
    const next: ErdRouteRequest[] = [];
    for (let index = 0; index < pending.length; index += 1) {
      // The budget is a hard stop (§6.7): the enumeration ends at once, and every
      // relation it did not reach is reported as failed instead of being retried
      // by a solver that has already given up.
      if (problem.budget.remaining < 0) {
        // Everything this pass has already deferred is as unroutable as what it
        // never reached: both lists are reported, so the refusal is total and
        // `routes.size + failed.length === requests.length` holds on every exit.
        for (const deferred of next) failed.push(deferred.relation);
        for (let rest = index; rest < pending.length; rest += 1) failed.push(pending[rest]!.relation);
        spent = true;
        break;
      }
      const request = pending[index]!;
      const route = pass === 0 ? (request.from.entity === request.to.entity ? undefined : tryStraight(context, request))
        : pass === 1 ? (request.from.entity === request.to.entity ? tryLattice(context, request, 99) : tryCorridor(context, request))
          : tryLattice(context, request, 99);
      if (route === undefined) next.push(request); else routes.set(request.relation, route);
    }
    if (!spent) pending = next;
  }
  if (!spent) for (const request of pending) failed.push(request.relation);
  const classes: Record<ErdRouteClass, number> = { straight: 0, corridor: 0, detour: 0 };
  let crossings = 0;
  for (const route of routes.values()) { classes[route.routeClass] += 1; crossings += route.crossings; }
  return { routes, failed, crossings, classes };
}
