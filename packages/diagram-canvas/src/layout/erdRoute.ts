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
  sideCost: { facing: 0, secondary: 500, other: 1100, opposite: 1800 }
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

interface Context {
  readonly problem: ErdRouteProblem;
  readonly cardList: readonly (readonly [string, Rect])[];
  readonly committed: Committed[];
  readonly used: Map<string, Set<number>>;
  /** Stretch validations keyed by endpoints and committed count: committed only grows, so a verdict at one count is stale at the next. */
  readonly edgeCache: Map<string, number>;
}

const slotKey = (entity: string, side: ErdSide): string => entity + '/' + side;

/** Rectangles a connector of another relationship may not touch: the grown pill and both marker envelopes. */
function reservedOf(route: ErdRoute): Rect[] {
  const out: Rect[] = [];
  if (route.pill !== undefined) out.push(inflate(route.pill, ERD_ROUTE_GEOMETRY.pillClearance));
  for (const end of [route.from, route.to]) out.push(erdMarkerEnvelope(end.point, end.side));
  return out;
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
  for (const entry of context.committed) {
    for (const reserved of entry.obstacles) {
      const box: Rect = horizontal ? { x: lo, y: line, width: hi - lo, height: 0 } : { x: line, y: lo, width: 0, height: hi - lo };
      if (open) {
        // The stretch may touch a reservation only at its own endpoints, never along it.
        const innerLo = lo + EPS, innerHi = hi - EPS;
        if (innerHi <= innerLo) continue;
        const inner: Rect = horizontal ? { x: innerLo, y: line, width: innerHi - innerLo, height: 0 } : { x: line, y: innerLo, width: 0, height: innerHi - innerLo };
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
 * Returns the crossing count (undefined when forbidden) and whether the
 * validation was actually computed, for budget accounting.
 */
function testStretchCached(context: Context, a: ErdPoint, b: ErdPoint, open: boolean): { value: number | undefined; computed: boolean } {
  const forward = a.x < b.x || (a.x === b.x && a.y <= b.y);
  const p = forward ? a : b, q = forward ? b : a;
  const key = (open ? 'o' : 'c') + p.x + ',' + p.y + '>' + q.x + ',' + q.y + '@' + context.committed.length;
  const hit = context.edgeCache.get(key);
  if (hit !== undefined) return { value: hit < 0 ? undefined : hit, computed: false };
  const value = testStretch(context, a, b, open);
  context.edgeCache.set(key, value === undefined ? -1 : value);
  return { value, computed: true };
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

function candidatesOf(context: Context, end: ErdRouteEnd, peer: Rect, perSide: number): Candidate[] {
  const rect = context.problem.cards.get(end.entity)!;
  const costs = facingCosts(rect, peer);
  const out: Candidate[] = [];
  for (const side of SIDES) {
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

/** A pill centred on a horizontal stretch, stubs and 8-unit margins excluded; undefined when it cannot sit there. */
function pillOn(context: Context, request: ErdRouteRequest, y: number, from: number, to: number, own: readonly Rect[]): Rect | undefined {
  const pill = request.pill;
  if (pill === undefined) return undefined;
  const lo = Math.min(from, to), hi = Math.max(from, to);
  if (hi - lo < pill.width + 2 * ERD_ROUTE_GEOMETRY.pillEndMargin - EPS) return undefined;
  const rect: Rect = { x: (lo + hi) / 2 - pill.width / 2, y: y - pill.height / 2, width: pill.width, height: pill.height };
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.width > context.problem.world.width || rect.y + rect.height > context.problem.world.height) return undefined;
  const grown = inflate(rect, ERD_ROUTE_GEOMETRY.pillClearance);
  for (const [, card] of context.cardList) if (overlapsOpen(grown, card)) return undefined;
  for (const marker of own) if (overlapsOpen(grown, marker)) return undefined;
  for (const entry of context.committed) {
    for (const marker of entry.markers) if (overlapsOpen(grown, marker)) return undefined;
    if (entry.pill !== undefined && overlapsOpen(grown, entry.pill)) return undefined;
    for (const segment of entry.segments) if (segmentThroughOpen(segment, grown)) return undefined;
    for (const segment of entry.segments) {
      // A committed segment must also stay 4 units from the pill, never end inside the grown rectangle.
      for (const end of [segment.a, segment.b])
        if (end.x > grown.x + EPS && end.x < grown.x + grown.width - EPS && end.y > grown.y + EPS && end.y < grown.y + grown.height - EPS) return undefined;
    }
  }
  return rect;
}

const classOf = (bends: number): ErdRouteClass => (bends === 0 ? 'straight' : bends <= 2 ? 'corridor' : 'detour');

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

function commit(context: Context, request: ErdRouteRequest, from: Candidate, to: Candidate, points: readonly ErdPoint[], pill: Rect | undefined, crossings: number): ErdRoute {
  const bends = Math.max(0, points.length - 2);
  const route: ErdRoute = {
    relation: request.relation, points, from: toEnd(from), to: toEnd(to),
    ...(pill === undefined ? {} : { pill }), bends, crossings, routeClass: classOf(bends)
  };
  context.committed.push({ relation: request.relation, route, segments: toSegments(points), obstacles: reservedOf(route), pill: route.pill, markers: [route.from, route.to].map(end => erdMarkerEnvelope(end.point, end.side)) });
  for (const end of [from, to]) {
    const key = slotKey(end.entity, end.side);
    const set = context.used.get(key) ?? new Set<number>();
    set.add(end.index);
    context.used.set(key, set);
  }
  return route;
}

/** Whole-route self check: the pill must clear the route's own other segments and markers. */
function pillClearsOwn(pill: Rect | undefined, points: readonly ErdPoint[], from: Candidate, to: Candidate): boolean {
  if (pill === undefined) return true;
  const grown = inflate(pill, ERD_ROUTE_GEOMETRY.pillClearance);
  for (const end of [from, to]) if (overlapsOpen(grown, erdMarkerEnvelope(end.point, end.side))) return false;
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
      if (usedA.has(ia)) continue;
      const ca = ERD_ROUTE_GEOMETRY.slotInset + ERD_ROUTE_GEOMETRY.slotPitch * ia;
      const pa = portPoint(a, sa, ca);
      const absolute = vertical ? pa.x : pa.y;
      const cb = absolute - (vertical ? b.x : b.y);
      const ib = (cb - ERD_ROUTE_GEOMETRY.slotInset) / ERD_ROUTE_GEOMETRY.slotPitch;
      if (!Number.isInteger(ib) || ib < 0 || ib >= slotCount(sideLength(b, sb)) || usedB.has(ib)) continue;
      const pb = portPoint(b, sb, cb);
      const crossings = testStretch(context, pa, pb, false);
      if (crossings === undefined) continue;
      const from: Candidate = { entity: request.from.entity, side: sa, index: ia, coordinate: ca, point: pa, stubEnd: pa, cost: 0 };
      const to: Candidate = { entity: request.to.entity, side: sb, index: ib, coordinate: cb, point: pb, stubEnd: pb, cost: 0 };
      let pill: Rect | undefined;
      if (request.pill !== undefined) {
        const own = [erdMarkerEnvelope(pa, sa), erdMarkerEnvelope(pb, sb)];
        pill = pillOn(context, request, pa.y, pa.x + OUT[sa].x * ERD_ROUTE_GEOMETRY.stub, pb.x + OUT[sb].x * ERD_ROUTE_GEOMETRY.stub, own);
        if (pill === undefined) continue;
      }
      const middle = (vertical ? (a.x + b.x) / 2 : (a.y + b.y) / 2);
      void middle;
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

class Heap<T> {
  private readonly items: { key: number; value: T }[] = [];
  get size(): number { return this.items.length; }
  push(key: number, value: T): void {
    const items = this.items;
    items.push({ key, value });
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent]!.key <= items[i]!.key) break;
      [items[parent], items[i]] = [items[i]!, items[parent]!];
      i = parent;
    }
  }
  pop(): { key: number; value: T } | undefined {
    const items = this.items;
    if (items.length === 0) return undefined;
    const top = items[0]!, last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < items.length && items[l]!.key < items[m]!.key) m = l;
        if (r < items.length && items[r]!.key < items[m]!.key) m = r;
        if (m === i) break;
        [items[m], items[i]] = [items[i]!, items[m]!];
        i = m;
      }
    }
    return top;
  }
}

interface SearchNode {
  readonly id: number;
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
const dirOf = (side: ErdSide): number => SIDES.indexOf(side);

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
      const { value: result, computed } = testStretchCached(context, a, b, true);
      if (computed) problem.budget.remaining -= 1;
      table[id] = result === undefined ? -1 : result;
    }
    return table[id]!;
  };
  const targetByNode = new Map<number, Candidate[]>();
  for (const target of targets) {
    const ix = xIndex.get(target.stubEnd.x)!, iy = yIndex.get(target.stubEnd.y)!;
    const list = targetByNode.get(idOf(ix, iy)) ?? [];
    list.push(target);
    targetByNode.set(idOf(ix, iy), list);
  }
  const heap = new Heap<SearchNode>();
  // A* lower bound: the Manhattan distance to the nearest target stub end.
  const heuristic = (point: ErdPoint): number => {
    let bound = Infinity;
    for (const target of targets) bound = Math.min(bound, Math.abs(point.x - target.stubEnd.x) + Math.abs(point.y - target.stubEnd.y));
    return bound;
  };
  const best = new Map<string, number>();
  const stateKey = (id: number, dir: number, pill: boolean, bends: number): string => id + ':' + dir + (pill ? 'p' : 'n') + (maxBends >= 99 ? 0 : bends);
  const bendCost = maxBends >= 99 ? ERD_ROUTE_GEOMETRY.unlimitedBendCost : ERD_ROUTE_GEOMETRY.bendCost;
  const labelled = request.pill !== undefined;
  let found: { cost: number; node: SearchNode; target: Candidate; pill: Rect | undefined; crossings: number } | undefined;
  // Every feasible arrival, cheapest first at the end: the cheapest arrival's
  // pill can collide with its own route's other segments, so the search keeps
  // alternatives instead of discarding the whole relation.
  const foundArrivals: { cost: number; node: SearchNode; target: Candidate; pill: Rect | undefined; crossings: number }[] = [];

  // A macro move from a node (or a source port) along `d`, ending at each legal lattice node.
  const expand = (start: ErdPoint, startIx: number, startIy: number, d: number, from: SearchNode | undefined, source: Candidate, fromPort: boolean): void => {
    const step = DIRS[d]!, horizontal = d === 1 || d === 3;
    const sourceMarker = erdMarkerEnvelope(source.point, source.side);
    let ix = startIx, iy = startIy, crossings = 0, length = 0;
    // From a source port the first node is the first lattice node outward.
    let previous = start;
    const baseBends = from === undefined ? 0 : from.bends + 1;
    if (baseBends > maxBends + (from === undefined ? 0 : 0)) return;
    for (;;) {
      const nextIx = ix + step.x, nextIy = iy + step.y;
      if (nextIx < 0 || nextIx >= nx || nextIy < 0 || nextIy >= ny) return;
      const node = { x: xs[nextIx]!, y: ys[nextIy]! };
      if (problem.budget.remaining < 0) return;
      if (length === 0 && fromPort) {
        // Stub from the port to the first lattice node; it needs its own test.
        const stubbed = testStretchCached(context, start, node, true);
        if (stubbed.computed) problem.budget.remaining -= 1;
        const stub = stubbed.value;
        if (stub === undefined) return;
        crossings += stub;
      } else {
        const edge = edgeOf(horizontal, Math.min(ix, nextIx), Math.min(iy, nextIy));
        if (edge < 0) return;
        crossings += edge;
      }
      length += Math.abs(node.x - previous.x) + Math.abs(node.y - previous.y);
      previous = node;
      ix = nextIx; iy = nextIy;
      const id = idOf(ix, iy), here = status[id]!;
      const distance = Math.abs(node.x - start.x) + Math.abs(node.y - start.y);
      // The segment's own start: from a port, the stub counts; from a node, it does not.
      const startsAtPort = fromPort || from === undefined;
      const stubLead = startsAtPort ? ERD_ROUTE_GEOMETRY.stub : 0;
      // Finish at a target whose stub ends at this node, arriving inward.
      const arrivals = targetByNode.get(id);
      if (arrivals !== undefined && here === 0) {
        for (const target of arrivals) {
          if (dirOf(target.side) !== (d + 2) % 4) continue;
          if (target.entity === source.entity && target.side === source.side && target.index === source.index) continue;
          if (distance < stubLead) continue;
          const closed = testStretchCached(context, node, target.point, true);
          if (closed.computed) problem.budget.remaining -= 1;
          const closing = closed.value;
          if (closing === undefined) continue;
          let pillRect: Rect | undefined = from?.pillRect, hosted = from?.pill ?? false;
          if (labelled && !hosted && horizontal) {
            // Only the chosen ports' own marker envelopes constrain this pill;
            // unchosen candidates reserve nothing.
            const own = [erdMarkerEnvelope(source.point, source.side), erdMarkerEnvelope(target.point, target.side)];
            const a = (startsAtPort ? start.x + step.x * ERD_ROUTE_GEOMETRY.stub : start.x), b = target.point.x - step.x * ERD_ROUTE_GEOMETRY.stub;
            pillRect = pillOn(context, request, node.y, a, b, own);
            hosted = pillRect !== undefined;
          }
          if (labelled && !hosted) continue;
          const bends = baseBends;
          if (bends > maxBends) continue;
          const total = (from?.cost ?? source.cost) + length + (target.cost) + crossings * ERD_ROUTE_GEOMETRY.crossingCost + closing * ERD_ROUTE_GEOMETRY.crossingCost + (from === undefined ? 0 : bendCost)
            + Math.max(0, bends - 2) * 6000 + ERD_ROUTE_GEOMETRY.stub;
          {
            const terminal: SearchNode = {
              id, ix, iy, dir: d, pill: hosted, bends, cost: total, parent: from, pillRect, crossings: (from?.crossings ?? 0) + crossings + closing, source
            };
            const arrival = { cost: total, node: terminal, target, pill: pillRect, crossings: terminal.crossings };
            foundArrivals.push(arrival);
            if (found === undefined || total < found.cost - EPS) found = arrival;
          }
        }
      }
      // Pass through, or end the macro here and turn.
      const canEnd = here === 0 && length > 0 && (!startsAtPort || distance >= ERD_ROUTE_GEOMETRY.stub);
      if (canEnd) {
        let pillRect = from?.pillRect, hosted = from?.pill ?? false;
        let ok = true;
        if (labelled && !hosted && horizontal) {
          const a = (startsAtPort ? start.x + step.x * ERD_ROUTE_GEOMETRY.stub : start.x);
          pillRect = pillOn(context, request, node.y, a, node.x, [sourceMarker]);
          hosted = pillRect !== undefined;
          void ok;
        }
        const cost = (from?.cost ?? source.cost) + length + crossings * ERD_ROUTE_GEOMETRY.crossingCost + (from === undefined ? 0 : bendCost) + Math.max(0, baseBends - 2) * 6000
;
        const key = stateKey(id, d, hosted, Math.min(baseBends, maxBends));
        if (baseBends <= maxBends && (best.get(key) ?? Infinity) > cost + EPS) {
          best.set(key, cost);
          heap.push(cost + heuristic(node), {
            id, ix, iy, dir: d, pill: hosted, bends: baseBends, cost, parent: from, pillRect, crossings: (from?.crossings ?? 0) + crossings, source
          });
        }
      }
      const compatible = here === 0 || (here === 1 && !horizontal) || (here === 2 && horizontal);
      if (!compatible) return;
      if (here !== 0) crossings += 1;
      if (problem.budget.remaining < 0) return;
    }
  };

  for (const source of sources) {
    const d = dirOf(source.side);
    // First lattice node outward of the port, found by scanning the lattice line.
    const lineIx = xIndex.get(source.point.x)!, lineIy = yIndex.get(source.point.y)!;
    expand(source.point, lineIx, lineIy, d, undefined, source, true);
    if (problem.budget.remaining < 0) return undefined;
  }
  const expansionCap = 25000;
  let expansions = 0;
  for (;;) {
    const entry = heap.pop();
    if (entry === undefined) break;
    if (found !== undefined && entry.key >= found.cost - EPS) break;
    const node = entry.value;
    if ((best.get(stateKey(node.id, node.dir, node.pill, Math.min(node.bends, maxBends))) ?? Infinity) < node.cost - EPS) continue;
    expansions += 1;
    // One search-state expansion per pop (§6.7); unit-edge validations are
    // counted where they are first computed in edgeOf.
    problem.budget.remaining -= 1;
    if (expansions > expansionCap || problem.budget.remaining < 0) return undefined;
    const turns = node.dir === 0 || node.dir === 2 ? [1, 3] : [0, 2];
    const here = { x: xs[node.ix]!, y: ys[node.iy]! };
    for (const d of turns) expand(here, node.ix, node.iy, d, node, node.source, false);
  }
  if (found === undefined) return undefined;
  // Rebuild node chains cheapest-first; a pill colliding with its own route's
  // other segments rejects only that arrival, not the relation.
  foundArrivals.sort((p, q) => p.cost - q.cost);
  for (const candidate of foundArrivals) {
    const chain: SearchNode[] = [];
    for (let n: SearchNode | undefined = candidate.node; n !== undefined; n = n.parent) chain.unshift(n);
    const nodes = chain.map(n => ({ x: xs[n.ix]!, y: ys[n.iy]! }));
    const source = candidate.node.source, target = candidate.target;
    const points = polyline(source, nodes, target);
    if (pillClearsOwn(candidate.pill, points, source, target))
      return commit(context, request, source, target, points, candidate.pill, candidate.crossings);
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
  let best: { cost: number; from: Candidate; to: Candidate; points: ErdPoint[]; pill: Rect | undefined; crossings: number } | undefined;
  const consider = (fromC: Candidate, toC: Candidate, bends: readonly ErdPoint[], portions: readonly { y: number; a: number; b: number }[]): void => {
    problem.budget.remaining -= 1;
    if (problem.budget.remaining < 0) return;
    const points = polyline(fromC, bends, toC);
    let crossings = 0, length = 0;
    for (const segment of toSegments(points)) {
      const result = testStretchCached(context, segment.a, segment.b, false).value;
      if (result === undefined) return;
      crossings += result;
      length += Math.abs(segment.b.x - segment.a.x) + Math.abs(segment.b.y - segment.a.y);
    }
    let pill: Rect | undefined;
    if (labelled) {
      const own = [erdMarkerEnvelope(fromC.point, fromC.side), erdMarkerEnvelope(toC.point, toC.side)];
      for (const portion of portions) {
        pill = pillOn(context, request, portion.y, portion.a, portion.b, own);
        if (pill !== undefined) break;
      }
      if (pill === undefined || !pillClearsOwn(pill, points, fromC, toC)) return;
    }
    const cost = crossings * ERD_ROUTE_GEOMETRY.crossingCost + length
      + Math.max(0, points.length - 2) * ERD_ROUTE_GEOMETRY.bendCost + fromC.cost + toC.cost;
    if (best === undefined || cost < best.cost - EPS)
      best = { cost, from: fromC, to: toC, points, pill, crossings };
  };
  for (const fromC of sources) {
    for (const toC of targets) {
      if (fromC.entity === toC.entity && fromC.side === toC.side && fromC.index === toC.index) continue;
      const fromH = fromC.side === 'east' || fromC.side === 'west';
      const toH = toC.side === 'east' || toC.side === 'west';
      if (fromH && toH) {
        const dirF = OUT[fromC.side].x, dirT = OUT[toC.side].x;
        // Channel tracks plus the two terminal stub lines (§6.5 visibility graph).
        const xs = [...new Set([...problem.trackX, fromC.stubEnd.x, toC.stubEnd.x])].sort((p, q) => p - q);
        for (const x of xs) {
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
  const context: Context = { problem, cardList, committed: [], used: new Map(), edgeCache: new Map() };
  const routes = new Map<string, ErdRoute>();
  let pending = [...problem.requests];
  for (const pass of [0, 1, 2] as const) {
    const next: ErdRouteRequest[] = [];
    for (const request of pending) {
      if (problem.budget.remaining < 0) { next.push(request); continue; }
      const route = pass === 0 ? (request.from.entity === request.to.entity ? undefined : tryStraight(context, request))
        : pass === 1 ? (request.from.entity === request.to.entity ? tryLattice(context, request, 99) : tryCorridor(context, request))
          : tryLattice(context, request, 99);
      if (route === undefined) next.push(request); else routes.set(request.relation, route);
    }
    pending = next;
  }
  const classes: Record<ErdRouteClass, number> = { straight: 0, corridor: 0, detour: 0 };
  let crossings = 0;
  for (const route of routes.values()) { classes[route.routeClass] += 1; crossings += route.crossings; }
  return { routes, failed: pending.map(request => request.relation), crossings, classes };
}
