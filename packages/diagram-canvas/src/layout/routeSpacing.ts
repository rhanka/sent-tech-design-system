import { segmentDistance } from "../geometry.js";
/**
 * Built-in geometric check for minimum route spacing (DE-2, OWNER-ADDENDA ask 2).
 *
 * Audits orthogonal routes against token-governed spacing invariants:
 * - No overlapping segments between distinct routes (`segment-overlap`)
 * - Parallel segments separated by at least `routeSpacing` (`parallel-segment-spacing`)
 * - Neighbouring elbows separated by at least `routeSpacing` (`elbow-spacing`)
 * - Distinct dock ports on an entity separated by at least `routeSpacing` (`port-spacing`)
 * - Arrowheads separated by at least `routeSpacing` (`arrowhead-spacing`)
 * - Link segments kept at least `borderClearance` from non-endpoint box borders (`link-to-border`)
 * - Longitudinal channel track demand checked against finite channel capacity (`channel-capacity-exceeded`)
 *
 * Pure geometry: zero DOM, zero external dependencies.
 */
import type { CanonicalArrowheadKind } from "@sentropic/diagram-core";

import type { Rect, Vec2 } from "../transform.js";
import { channelCapacity, type LayoutChannel } from "./channels.js";
import { DIAGRAM_SCENE_SPACING as spacing } from "./spacing.generated.js";

/** Default minimum spacing between parallel route segments, elbows, ports and arrowheads (world units). */
export const DEFAULT_ROUTE_SPACING = spacing.routeSpacing;
/** Default minimum clearance from routed link segments to non-endpoint borders (world units). */
export const DEFAULT_ROUTE_BORDER_CLEARANCE = spacing.routeBorderClearance;

const EPS = 1e-4;

export type RouteSpacingConflictKind =
  | "segment-overlap"
  | "parallel-segment-spacing"
  | "elbow-spacing"
  | "port-spacing"
  | "arrowhead-spacing"
  | "link-to-border"
  | "channel-capacity-exceeded"
  | "needless-frame-crossing";

/** How many times an orthogonal route goes through the frame of a box. Running along the frame is not going through it. */
export function frameCrossings(points: readonly Vec2[], frame: Rect): number {
  const [left, right, top, bottom] = [frame.x + 1, frame.x + frame.width - 1, frame.y + 1, frame.y + frame.height - 1];
  const inside = ({ x, y }: Vec2): boolean => x > left && x < right && y > top && y < bottom;
  return points.slice(1).reduce((count, to, index) => {
    const from = points[index]!;
    if (inside(from) !== inside(to)) return count + 1;
    const through = !inside(from) && Math.max(from.x, to.x) > left && Math.min(from.x, to.x) < right
      && Math.max(from.y, to.y) > top && Math.min(from.y, to.y) < bottom;
    return through ? count + 2 : count;
  }, 0);
}

export interface RouteSpacingConflict {
  readonly kind: RouteSpacingConflictKind;
  readonly routes: readonly string[];
  readonly entity?: string;
  readonly channelId?: string;
  readonly actual: number;
  readonly required: number;
  readonly message: string;
}

export interface ChannelCapacitySummary {
  readonly capacity: number;
  readonly demand: number;
  readonly gap: number;
}

export interface RouteSpacingReport {
  readonly conflictCount: number;
  readonly conflicts: readonly RouteSpacingConflict[];
  readonly routeSpacing: number;
  readonly borderClearance: number;
  readonly channelCapacity: Readonly<Record<string, ChannelCapacitySummary>>;
}

export interface CheckedRoute {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly points: readonly Vec2[];
  readonly sourcePort?: string;
  readonly targetPort?: string;
  readonly arrowhead?: CanonicalArrowheadKind;
  /** True when the route also carries a start-end arrowhead (e.g. bidirectional numbered flow bundle). */
  readonly startArrowhead?: boolean;
  readonly passable?: ReadonlySet<string>;
  /** Shared comb group id: segments, elbows, and docks shared by members of one comb are exempt among themselves (§4.6 step 7). */
  readonly combGroupId?: string;
  /** Shared archimate fan id: the members paint ONE head, so their shared dock point and trunk are exempt among themselves. */
  readonly fanGroupId?: string;
  /**
   * The end of the route that carries the shared fan head. Only the trunk that
   * leaves that head (its first segment and elbow) is exempt among the members;
   * everywhere else they are ordinary routes and owe each other `routeSpacing`.
   */
  readonly fanHubEnd?: "source" | "target";
}

export interface SpacingBarrier {
  readonly rect: Rect;
  /** Optional owner entity id whose first/last dock stub may touch this barrier's outer edge. */
  readonly entity?: string;
}

export interface CheckRouteSpacingInput {
  readonly rects: ReadonlyMap<string, Rect>;
  readonly routes: readonly CheckedRoute[];
  readonly routeSpacing?: number;
  readonly borderClearance?: number;
  readonly channels?: readonly LayoutChannel[];
  /** Impassable interior barriers (e.g. expanded zone title bands) audited for link-to-border clearance. */
  readonly barriers?: readonly (Rect | SpacingBarrier)[];
}

interface OrthSegment {
  readonly horizontal: boolean;
  readonly coord: number;
  readonly lo: number;
  readonly hi: number;
  readonly index: number;
  readonly a: Vec2;
  readonly b: Vec2;
}

function segmentsOf(points: readonly Vec2[]): OrthSegment[] {
  const out: OrthSegment[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (Math.abs(a.x - b.x) <= EPS && Math.abs(a.y - b.y) <= EPS) continue;
    if (Math.abs(a.y - b.y) <= EPS) {
      out.push({
        horizontal: true,
        coord: (a.y + b.y) / 2,
        lo: Math.min(a.x, b.x),
        hi: Math.max(a.x, b.x),
        index: i,
        a,
        b,
      });
    } else if (Math.abs(a.x - b.x) <= EPS) {
      out.push({
        horizontal: false,
        coord: (a.x + b.x) / 2,
        lo: Math.min(a.y, b.y),
        hi: Math.max(a.y, b.y),
        index: i,
        a,
        b,
      });
    }
  }
  return out;
}

/** Exact Euclidean distance between an axis-aligned segment and a closed rectangle (0 if intersecting). */
export function segmentToRectDistance(a: Vec2, b: Vec2, rect: Rect): number {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  const rRight = rect.x + rect.width;
  const rBottom = rect.y + rect.height;
  const dx = maxX < rect.x ? rect.x - maxX : minX > rRight ? minX - rRight : 0;
  const dy = maxY < rect.y ? rect.y - maxY : minY > rBottom ? minY - rBottom : 0;
  return Math.hypot(dx, dy);
}

/**
 * Euclidean distance from an orthogonal segment to the parallel border edges of
 * a passable expanded ancestor zone. Perpendicular wall crossings are allowed;
 * running parallel inside or outside a zone wall closer than `borderClearance` is caught.
 */
export function segmentToPassableBorderDistance(a: Vec2, b: Vec2, rect: Rect): number {
  const rRight = rect.x + rect.width;
  const rBottom = rect.y + rect.height;
  if (Math.abs(a.y - b.y) <= EPS && Math.abs(a.x - b.x) > EPS) {
    const lo = Math.min(a.x, b.x);
    const hi = Math.max(a.x, b.x);
    const y = (a.y + b.y) / 2;
    const dx = hi < rect.x ? rect.x - hi : lo > rRight ? lo - rRight : 0;
    return Math.min(Math.hypot(dx, Math.abs(y - rect.y)), Math.hypot(dx, Math.abs(y - rBottom)));
  }
  if (Math.abs(a.x - b.x) <= EPS && Math.abs(a.y - b.y) > EPS) {
    const lo = Math.min(a.y, b.y);
    const hi = Math.max(a.y, b.y);
    const x = (a.x + b.x) / 2;
    const dy = hi < rect.y ? rect.y - hi : lo > rBottom ? lo - rBottom : 0;
    return Math.min(Math.hypot(Math.abs(x - rect.x), dy), Math.hypot(Math.abs(x - rRight), dy));
  }
  return Number.POSITIVE_INFINITY;
}

function samePoint(left: Vec2, right: Vec2): boolean {
  return segmentDistance(left, right) <= EPS;
}

/**
 * True when the route really turns at `point`. A zero cross product means the run goes straight on
 * (no turn at all) or folds back on itself (a hairpin, which the audit keeps). The router may
 * subdivide one straight run differently on two routes, so a join nobody makes is no turn at all.
 */
function isTurn(before: Vec2, point: Vec2, after: Vec2): boolean {
  const ux = point.x - before.x, uy = point.y - before.y;
  const vx = after.x - point.x, vy = after.y - point.y;
  return Math.abs(ux * vy - uy * vx) > EPS || ux * vx + uy * vy < 0;
}

/**
 * The interior points where the route really TURNS, each with the elbow index the fan rules read
 * (`points[i]` is elbow `i - 1`, as `segmentsOf` counts them).
 */
function elbowsOf(points: readonly Vec2[]): { readonly point: Vec2; readonly index: number }[] {
  const elbows: { readonly point: Vec2; readonly index: number }[] = [];
  for (let index = 1; index + 1 < points.length; index += 1) {
    if (isTurn(points[index - 1]!, points[index]!, points[index + 1]!)) {
      elbows.push({ point: points[index]!, index: index - 1 });
    }
  }
  return elbows;
}

function sharedPortStub(
  left: CheckedRoute,
  leftSegIndex: number,
  leftLastIndex: number,
  right: CheckedRoute,
  rightSegIndex: number,
  rightLastIndex: number,
): boolean {
  if (
    leftSegIndex === 0 &&
    rightSegIndex === 0 &&
    left.source === right.source &&
    left.sourcePort !== undefined &&
    left.sourcePort === right.sourcePort &&
    samePoint(left.points[0]!, right.points[0]!)
  ) {
    return true;
  }
  if (
    leftSegIndex === leftLastIndex &&
    rightSegIndex === rightLastIndex &&
    left.target === right.target &&
    left.targetPort !== undefined &&
    left.targetPort === right.targetPort &&
    samePoint(left.points.at(-1)!, right.points.at(-1)!)
  ) {
    return true;
  }
  if (
    leftSegIndex === 0 &&
    rightSegIndex === rightLastIndex &&
    left.source === right.target &&
    left.sourcePort !== undefined &&
    left.sourcePort === right.targetPort &&
    samePoint(left.points[0]!, right.points.at(-1)!)
  ) {
    return true;
  }
  if (
    leftSegIndex === leftLastIndex &&
    rightSegIndex === 0 &&
    left.target === right.source &&
    left.targetPort !== undefined &&
    left.targetPort === right.sourcePort &&
    samePoint(left.points.at(-1)!, right.points[0]!)
  ) {
    return true;
  }
  return false;
}

/** The points of a route in the order they are travelled out of its fan hub end. */
function hubPoints(route: CheckedRoute, hubEnd: "source" | "target"): readonly Vec2[] {
  return hubEnd === "source" ? route.points : [...route.points].reverse();
}

/**
 * Distance from the fan hub end to every point of the route, in HUB order: index `0` is the point
 * that carries the shared head, whatever end of the route that is (`hubPoint`, `hubSegment` and
 * `hubElbow` map a hub-ordered index back to `route.points`). Every fan rule reads a route out of
 * its shared head, so the indexing must not depend on which end that is: scanning a target-hub
 * route by point index started at the point FARTHEST from the head and read the wrong split (P2-r4).
 */
function hubDistances(route: CheckedRoute): readonly number[] {
  const distances = route.points.map(() => 0);
  const last = route.points.length - 1;
  if (route.fanHubEnd === "target") {
    for (let index = last - 1; index >= 0; index -= 1) {
      distances[index] = distances[index + 1]! + segmentDistance(route.points[index]!, route.points[index + 1]!);
    }
    return distances.reverse();
  }
  for (let index = 1; index <= last; index += 1) {
    distances[index] = distances[index - 1]! + segmentDistance(route.points[index]!, route.points[index - 1]!);
  }
  return distances;
}

/**
 * How far two members of one fan really travel together out of their shared head, as a distance
 * along the route: the largest `L` whose whole run `[0, L]` both polylines cover. The two routes are
 * walked together segment by segment, always consuming the shorter of the two remaining runs, so the
 * answer is geometric: the same straight run subdivided differently on either side is ONE trunk,
 * where a point-prefix comparison would see two different point lists and call the run a conflict.
 * The walk stops at the first difference — a direction the two do not share, or a position they no
 * longer agree on — so two members that meet again further out share nothing past the split.
 */
function sharedTrunkLength(left: CheckedRoute, right: CheckedRoute): number {
  const hubEnd = left.fanHubEnd;
  if (hubEnd === undefined || hubEnd !== right.fanHubEnd) return 0;
  const a = hubPoints(left, hubEnd), b = hubPoints(right, hubEnd);
  if (a.length < 2 || b.length < 2 || !samePoint(a[0]!, b[0]!)) return 0;
  const unit = (from: Vec2, to: Vec2): Vec2 => {
    const length = segmentDistance(to, from) || 1;
    return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  };
  let i = 0, j = 0, usedA = 0, usedB = 0, shared = 0;
  while (i + 1 < a.length && j + 1 < b.length) {
    const lengthA = segmentDistance(a[i + 1]!, a[i]!);
    const lengthB = segmentDistance(b[j + 1]!, b[j]!);
    const runA = lengthA - usedA, runB = lengthB - usedB;
    if (runA <= EPS) { i += 1; usedA = 0; continue; }
    if (runB <= EPS) { j += 1; usedB = 0; continue; }
    const dirA = unit(a[i]!, a[i + 1]!), dirB = unit(b[j]!, b[j + 1]!);
    // Same direction of travel, and still on the same point `shared` out: two orthogonal runs that
    // leave one dock along one line coincide exactly there, and nowhere else.
    if (Math.abs(dirA.x - dirB.x) > EPS || Math.abs(dirA.y - dirB.y) > EPS) break;
    if (!samePoint({ x: a[i]!.x + dirA.x * usedA, y: a[i]!.y + dirA.y * usedA }, { x: b[j]!.x + dirB.x * usedB, y: b[j]!.y + dirB.y * usedB })) break;
    const step = Math.min(runA, runB);
    shared += step;
    usedA += step;
    usedB += step;
    if (runA <= runB + EPS) { i += 1; usedA = 0; }
    if (runB <= runA + EPS) { j += 1; usedB = 0; }
  }
  return shared > EPS ? shared : 0;
}

/**
 * The hub-ordered index of the first segment that reaches `shared`: the one where the two members
 * take leave of each other. A segment that ends exactly on the split (the common case when one
 * member is subdivided there) IS that segment; one that only starts there is the next one.
 * `distances` are hub distances in hub order, so the scan starts at the shared head.
 */
function splitSegment(distances: readonly number[], shared: number): number {
  for (let index = 0; index + 1 < distances.length; index += 1) {
    if (Math.max(distances[index]!, distances[index + 1]!) >= shared - EPS) return index;
  }
  return -1;
}

/** The hub-ordered index of the first elbow at or past the split, walking out of the shared head. */
function splitElbow(route: CheckedRoute, shared: number): number {
  const points = hubPoints(route, route.fanHubEnd === "target" ? "target" : "source");
  const distances = hubDistances(route);
  for (let index = 1; index + 1 < points.length; index += 1) {
    // Same predicate as `elbowsOf`: a join in the middle of a straight run turns nothing, so it is
    // not where the members take leave of each other. Reading the first interior POINT made a
    // member's redundant subdivision the split, missed the real elbow 10 px past it and reported
    // the fan's own divergence as a clash (P2-r5).
    if (distances[index]! >= shared - EPS && isTurn(points[index - 1]!, points[index]!, points[index + 1]!)) return index - 1;
  }
  return -1;
}

/** The hub-ordered index of a point of the route (`0` carries the shared head). */
const hubPoint = (route: CheckedRoute, point: number): number =>
  route.fanHubEnd === "target" ? route.points.length - 1 - point : point;

/** The index of a segment counted from the hub (a target-hub route travels its points backwards). */
const hubSegment = (route: CheckedRoute, segment: number): number =>
  route.fanHubEnd === "target" ? route.points.length - 2 - segment : segment;

/** The index of an elbow (its point minus one) counted from the hub. */
const hubElbow = (route: CheckedRoute, elbow: number): number =>
  route.fanHubEnd === "target" ? route.points.length - 3 - elbow : elbow;

/**
 * Hub distance, on one segment of the route, of the point at `coord` on that segment's axis: the
 * segment carries one hub distance at each of its ends and runs straight between them, so the
 * position along it is linear in the hub distance. `distances` are hub distances in hub order.
 */
function hubDistanceAt(route: CheckedRoute, distances: readonly number[], segment: OrthSegment, coord: number): number {
  const from = segment.horizontal ? segment.a.x : segment.a.y;
  const to = segment.horizontal ? segment.b.x : segment.b.y;
  const start = distances[hubPoint(route, segment.index)]!;
  const end = distances[hubPoint(route, segment.index + 1)]!;
  const t = Math.abs(to - from) <= EPS ? 0 : (coord - from) / (to - from);
  return start + (end - start) * t;
}

/** The shared trunk out of one head: the only thing two members of a fan may coincide on. */
function sharesFanTrunk(left: CheckedRoute, leftIndex: number, right: CheckedRoute, rightIndex: number): boolean {
  if (left.fanGroupId === undefined || left.fanGroupId !== right.fanGroupId) return false;
  const shared = sharedTrunkLength(left, right);
  if (shared <= 0) return false;
  const within = (route: CheckedRoute, index: number): boolean => {
    const distances = hubDistances(route);
    const segment = hubSegment(route, index);
    return Math.max(distances[segment]!, distances[segment + 1]!) <= shared + EPS;
  };
  return within(left, leftIndex) && within(right, rightIndex);
}

/**
 * The piece of two collinear segments that really overlaps lies inside the shared trunk: both ends
 * of the overlapping interval are within `shared` of the head on BOTH routes, so every point of it
 * is on the run the two members travel together. Comparing whole segments instead reports the trunk
 * of a member that walks it in one step against a member that subdivides it — the same run counted
 * as an overlap because one of the two segments reaches past the split (P2-r4).
 */
function sharesFanTrunkInterval(left: CheckedRoute, leftSegment: OrthSegment, right: CheckedRoute, rightSegment: OrthSegment): boolean {
  if (left.fanGroupId === undefined || left.fanGroupId !== right.fanGroupId) return false;
  const shared = sharedTrunkLength(left, right);
  if (shared <= 0) return false;
  const lo = Math.max(leftSegment.lo, rightSegment.lo), hi = Math.min(leftSegment.hi, rightSegment.hi);
  if (hi - lo <= EPS) return false;
  const within = (route: CheckedRoute, segment: OrthSegment): boolean => {
    const distances = hubDistances(route);
    return Math.max(hubDistanceAt(route, distances, segment, lo), hubDistanceAt(route, distances, segment, hi)) <= shared + EPS;
  };
  return within(left, leftSegment) && within(right, rightSegment);
}

/** The joins where two members of a fan leave the trunk: the elbows ON the shared run. */
function sharesFanTrunkElbow(left: CheckedRoute, leftIndex: number, right: CheckedRoute, rightIndex: number): boolean {
  if (left.fanGroupId === undefined || left.fanGroupId !== right.fanGroupId) return false;
  const shared = sharedTrunkLength(left, right);
  if (shared <= 0) return false;
  const within = (route: CheckedRoute, elbow: number): boolean => hubDistances(route)[hubElbow(route, elbow) + 1]! <= shared + EPS;
  return within(left, leftIndex) && within(right, rightIndex);
}

/**
 * The piece where two members of one fan take leave of each other: the first segment past their
 * shared trunk, or the first elbow at or past it. Both start on the last point they agree on, so the
 * part of it they have in common is exactly the trunk's own continuation — a fan that splits at 40
 * and at 90 px out is one run for 40 px, not two overlapping routes. It is NOT a licence for the
 * rest of that segment (past the shorter member's turn the run is that member's alone) nor for any
 * later one: the audit still reports a member that doubles back onto another's route further out.
 * Both sides are compared in HUB order, so the same geometry gives the same answer whichever end
 * carries the head.
 */
function sharesFanDivergence(left: CheckedRoute, leftIndex: number, right: CheckedRoute, rightIndex: number): boolean {
  if (left.fanGroupId === undefined || left.fanGroupId !== right.fanGroupId) return false;
  if (left.fanHubEnd === undefined || left.fanHubEnd !== right.fanHubEnd) return false;
  const shared = sharedTrunkLength(left, right);
  if (shared <= 0) return false;
  return hubSegment(left, leftIndex) === splitSegment(hubDistances(left), shared)
    && hubSegment(right, rightIndex) === splitSegment(hubDistances(right), shared);
}

/** The split seen from the other end of the routes: the first elbow the two members take apart. */
function sharesFanDivergenceElbow(left: CheckedRoute, leftIndex: number, right: CheckedRoute, rightIndex: number): boolean {
  if (left.fanGroupId === undefined || left.fanGroupId !== right.fanGroupId) return false;
  if (left.fanHubEnd === undefined || left.fanHubEnd !== right.fanHubEnd) return false;
  const shared = sharedTrunkLength(left, right);
  if (shared <= 0) return false;
  return hubElbow(left, leftIndex) === splitElbow(left, shared)
    && hubElbow(right, rightIndex) === splitElbow(right, shared);
}

/**
 * Audit every route against the minimum route spacing and link-to-border
 * tokens, plus longitudinal channel capacity. Returns every conflict and the
 * exact `conflictCount`.
 */
export function checkRouteSpacing(input: CheckRouteSpacingInput): RouteSpacingReport {
  const routeSpacing = input.routeSpacing ?? DEFAULT_ROUTE_SPACING;
  const borderClearance = input.borderClearance ?? DEFAULT_ROUTE_BORDER_CLEARANCE;
  const conflicts: RouteSpacingConflict[] = [];

  const parsed = input.routes.map((route) => ({
    route,
    segments: segmentsOf(route.points),
    elbows: elbowsOf(route.points),
  }));

  // 1 & 2. Segment overlaps and parallel segment spacing (cross-route and self-hairpins).
  for (let i = 0; i < parsed.length; i += 1) {
    const left = parsed[i]!;
    const leftLast = Math.max(0, left.route.points.length - 2);
    // Self-parallel hairpin check (non-adjacent segments on the same route).
    for (let s1 = 0; s1 < left.segments.length; s1 += 1) {
      const segA = left.segments[s1]!;
      for (let s2 = s1 + 2; s2 < left.segments.length; s2 += 1) {
        const segB = left.segments[s2]!;
        if (segA.horizontal !== segB.horizontal) continue;
        const overlap = Math.min(segA.hi, segB.hi) - Math.max(segA.lo, segB.lo);
        if (overlap <= EPS) continue;
        const sep = Math.abs(segA.coord - segB.coord);
        if (sep <= EPS) {
          conflicts.push({
            kind: "segment-overlap",
            routes: [left.route.id],
            actual: 0,
            required: routeSpacing,
            message: `route ${left.route.id} folds back onto itself with overlapping segments`,
          });
        } else if (sep < routeSpacing - EPS) {
          conflicts.push({
            kind: "parallel-segment-spacing",
            routes: [left.route.id],
            actual: Math.round(sep * 1000) / 1000,
            required: routeSpacing,
            message: `parallel segments of ${left.route.id} are ${sep.toFixed(1)} apart (< ${routeSpacing})`,
          });
        }
      }
    }

    for (let j = i + 1; j < parsed.length; j += 1) {
      const right = parsed[j]!;
      const sameComb =
        left.route.combGroupId !== undefined && left.route.combGroupId === right.route.combGroupId;
      // Fan members share the trunk out of their one head, like comb members —
      // and nothing else: past that trunk they owe each other the full spacing.
      const sameFan =
        left.route.fanGroupId !== undefined && left.route.fanGroupId === right.route.fanGroupId;
      const rightLast = Math.max(0, right.route.points.length - 2);
      let reportedOverlap = false;
      let minParallelGap = Number.POSITIVE_INFINITY;
      for (const segA of left.segments) {
        for (const segB of right.segments) {
          if (segA.horizontal !== segB.horizontal) continue;
          const overlap = Math.min(segA.hi, segB.hi) - Math.max(segA.lo, segB.lo);
          if (overlap <= EPS) continue;
          const sep = Math.abs(segA.coord - segB.coord);
          // Segments shared by members of the same comb (trunk / hub segment) are exempt among themselves (§4.6 step 7).
          if ((sameComb || sharesFanTrunk(left.route, segA.index, right.route, segB.index)
            || sharesFanTrunkInterval(left.route, segA, right.route, segB)
            || sharesFanDivergence(left.route, segA.index, right.route, segB.index)) && sep <= EPS) continue;
          // A shared port can have a short escape stub. Long overlaps and
          // coincident straight routes remain conflicts.
          if (
            overlap <= routeSpacing + borderClearance + EPS &&
            (leftLast > 0 || rightLast > 0) &&
            sharedPortStub(left.route, segA.index, leftLast, right.route, segB.index, rightLast)
          ) continue;
          if (sep <= EPS) {
            reportedOverlap = true;
          } else if (sep < routeSpacing - EPS && sep < minParallelGap) {
            minParallelGap = sep;
          }
        }
      }
      if (reportedOverlap) {
        conflicts.push({
          kind: "segment-overlap",
          routes: [left.route.id, right.route.id],
          actual: 0,
          required: routeSpacing,
          message: `routes ${left.route.id} and ${right.route.id} share an overlapping segment`,
        });
      } else if (minParallelGap < routeSpacing - EPS) {
        conflicts.push({
          kind: "parallel-segment-spacing",
          routes: [left.route.id, right.route.id],
          actual: Math.round(minParallelGap * 1000) / 1000,
          required: routeSpacing,
          message: `parallel segments of ${left.route.id} and ${right.route.id} are ${minParallelGap.toFixed(1)} apart (< ${routeSpacing})`,
        });
      }

      // 3. Neighbouring elbows between distinct routes.
      let minElbowDist = Number.POSITIVE_INFINITY;
      for (const e1 of left.elbows) {
        for (const e2 of right.elbows) {
          const dist = segmentDistance(e1.point, e2.point);
          // Shared trunk/hub join elbows of the same comb, or the one join where
          // two members of an archimate fan leave their shared head, are exempt
          // among themselves (§4.6 step 7).
          // The split itself belongs to that run: the two corners where the members take their own
          // way sit on the diverging segments, so they are one join however far apart they land.
          if (sameFan && sharesFanDivergenceElbow(left.route, e1.index, right.route, e2.index)) continue;
          const fanTrunkJoin = sameFan && sharesFanTrunkElbow(left.route, e1.index, right.route, e2.index);
          if ((sameComb || fanTrunkJoin) && dist <= EPS) continue;
          if (dist < minElbowDist) minElbowDist = dist;
        }
      }
      if (minElbowDist < routeSpacing - EPS) {
        conflicts.push({
          kind: "elbow-spacing",
          routes: [left.route.id, right.route.id],
          actual: Math.round(minElbowDist * 1000) / 1000,
          required: routeSpacing,
          message: `neighbouring elbows of ${left.route.id} and ${right.route.id} are ${minElbowDist.toFixed(1)} apart (< ${routeSpacing})`,
        });
      }
    }
  }

  // 4. Port / dock spacing per entity.
  interface DockPoint {
    readonly routeId: string;
    readonly entity: string;
    readonly point: Vec2;
    readonly port: string | undefined;
    readonly isArrowhead: boolean;
    readonly combGroupId: string | undefined;
    readonly fanGroupId: string | undefined;
    /** True for the end of the route that carries the fan's one shared head. */
    readonly fanHub: boolean;
  }
  const docksByEntity = new Map<string, DockPoint[]>();
  const arrowheads: DockPoint[] = [];
  for (const { route } of parsed) {
    if (route.points.length < 2) continue;
    const start = route.points[0]!;
    const end = route.points[route.points.length - 1]!;
    const hasStartArrow = route.startArrowhead === true;
    const hasEndArrow = route.arrowhead !== "none";
    const pushDock = (entry: DockPoint) => {
      const list = docksByEntity.get(entry.entity) ?? [];
      list.push(entry);
      docksByEntity.set(entry.entity, list);
    };
    const startEntry: DockPoint = {
      routeId: route.id,
      entity: route.source,
      point: start,
      port: route.sourcePort,
      isArrowhead: hasStartArrow,
      combGroupId: route.combGroupId,
      fanGroupId: route.fanGroupId,
      fanHub: route.fanHubEnd === "source",
    };
    const endEntry: DockPoint = {
      routeId: route.id,
      entity: route.target,
      point: end,
      port: route.targetPort,
      isArrowhead: hasEndArrow,
      combGroupId: route.combGroupId,
      fanGroupId: route.fanGroupId,
      fanHub: route.fanHubEnd === "target",
    };
    pushDock(startEntry);
    pushDock(endEntry);
    if (hasStartArrow) arrowheads.push(startEntry);
    if (hasEndArrow) arrowheads.push(endEntry);
  }
  for (const [entity, docks] of docksByEntity) {
    for (let i = 0; i < docks.length; i += 1) {
      const a = docks[i]!;
      for (let j = i + 1; j < docks.length; j += 1) {
        const b = docks[j]!;
        if (a.port !== undefined && a.port === b.port && samePoint(a.point, b.point)) continue;
        // Shared hub dock of members in the same comb is exempt among themselves (§4.6 step 7).
        if (a.combGroupId !== undefined && a.combGroupId === b.combGroupId && samePoint(a.point, b.point)) continue;
        // Members of one archimate fan share one head, hence one dock point — at the HUB end only.
        // Their far docks are ordinary docks and owe each other `routeSpacing` like any other.
        if (a.fanGroupId !== undefined && a.fanGroupId === b.fanGroupId && a.fanHub && b.fanHub && samePoint(a.point, b.point)) continue;
        // Pairs of arrowhead tips on the same entity are counted once below as `arrowhead-spacing`.
        if (a.isArrowhead && b.isArrowhead) continue;
        const dist = segmentDistance(a.point, b.point);
        if (dist < routeSpacing - EPS) {
          conflicts.push({
            kind: "port-spacing",
            routes: a.routeId === b.routeId ? [a.routeId] : [a.routeId, b.routeId],
            entity,
            actual: Math.round(dist * 1000) / 1000,
            required: routeSpacing,
            message: `ports on ${entity} for ${a.routeId} and ${b.routeId} are ${dist.toFixed(1)} apart (< ${routeSpacing})`,
          });
        }
      }
    }
  }

  // 5. Arrowhead spacing across all directed tips (including backward flowArrow start tips).
  for (let i = 0; i < arrowheads.length; i += 1) {
    const a = arrowheads[i]!;
    for (let j = i + 1; j < arrowheads.length; j += 1) {
      const b = arrowheads[j]!;
      if (a.entity === b.entity && a.port !== undefined && a.port === b.port && samePoint(a.point, b.point)) continue;
      const dist = segmentDistance(a.point, b.point);
      if (dist < routeSpacing - EPS) {
        conflicts.push({
          kind: "arrowhead-spacing",
          routes: a.routeId === b.routeId ? [a.routeId] : [a.routeId, b.routeId],
          ...(a.entity === b.entity ? { entity: a.entity } : {}),
          actual: Math.round(dist * 1000) / 1000,
          required: routeSpacing,
          message: `arrowheads of ${a.routeId} and ${b.routeId} are ${dist.toFixed(1)} apart (< ${routeSpacing})`,
        });
      }
    }
  }

  // 6. Link-to-border clearance against all entity boxes (including parallel walls of passable ancestor zones) and title barriers.
  for (const { route, segments } of parsed) {
    const lastIdx = Math.max(0, route.points.length - 2);
    for (const [entity, rect] of input.rects) {
      const isPassable = route.passable?.has(entity) === true;
      let minDist = Number.POSITIVE_INFINITY;
      for (const seg of segments) {
        if (entity === route.source && seg.index === 0) continue;
        if (entity === route.target && seg.index === lastIdx) continue;
        const dist = isPassable
          ? segmentToPassableBorderDistance(seg.a, seg.b, rect)
          : segmentToRectDistance(seg.a, seg.b, rect);
        if (dist < minDist) minDist = dist;
      }
      if (minDist < borderClearance - EPS) {
        conflicts.push({
          kind: "link-to-border",
          routes: [route.id],
          entity,
          actual: Math.round(minDist * 1000) / 1000,
          required: borderClearance,
          message: `route ${route.id} clears ${entity} by ${minDist.toFixed(1)} (< ${borderClearance})`,
        });
      }
    }
    for (let bIdx = 0; bIdx < (input.barriers?.length ?? 0); bIdx += 1) {
      const rawBarrier = input.barriers![bIdx]!;
      const barrier = "rect" in rawBarrier ? rawBarrier.rect : rawBarrier;
      const barrierEntity = "rect" in rawBarrier ? rawBarrier.entity : undefined;
      let minDist = Number.POSITIVE_INFINITY;
      for (const seg of segments) {
        if (barrierEntity !== undefined) {
          if (barrierEntity === route.source && seg.index === 0) continue;
          if (barrierEntity === route.target && seg.index === lastIdx) continue;
        }
        const dist = segmentToRectDistance(seg.a, seg.b, barrier);
        if (dist < minDist) minDist = dist;
      }
      if (minDist < borderClearance - EPS) {
        conflicts.push({
          kind: "link-to-border",
          routes: [route.id],
          entity: barrierEntity ?? `barrier:${String(bIdx)}`,
          actual: Math.round(minDist * 1000) / 1000,
          required: borderClearance,
          message: `route ${route.id} clears title barrier ${bIdx} by ${minDist.toFixed(1)} (< ${borderClearance})`,
        });
      }
    }
  }

  // 7. Finite longitudinal channel capacity report.
  const channelSummary: Record<string, ChannelCapacitySummary> = {};
  const rectList = [...input.rects.values()];
  for (const channel of input.channels ?? []) {
    const cap = channelCapacity(channel.gap, routeSpacing, borderClearance);
    // Longitudinal routes run along the channel strip (vertical segments in a horizontal-gap channel,
    // horizontal segments in a vertical-gap channel). Compute max concurrent demand along the
    // physically bounded intervals of each strip (where boxes border both sides of the gap; an
    // empty quadrant beside a partial shelf is open space, not a `gap`-wide gutter).
    const wantHorizontal = channel.axis === "vertical";
    const events: { readonly pos: number; readonly delta: number; readonly routeId: string }[] = [];
    const longitudinalRoutes = new Set<string>();
    const boundedSpansOf = (strip: Rect): (readonly [number, number])[] => {
      const crossLo = wantHorizontal ? strip.y : strip.x;
      const crossHi = wantHorizontal ? strip.y + strip.height : strip.x + strip.width;
      const stripLo = wantHorizontal ? strip.x : strip.y;
      const stripHi = wantHorizontal ? strip.x + strip.width : strip.y + strip.height;
      const sideA: (readonly [number, number])[] = [];
      const sideB: (readonly [number, number])[] = [];
      for (const r of rectList) {
        const rCrossLo = wantHorizontal ? r.y : r.x;
        const rCrossHi = wantHorizontal ? r.y + r.height : r.x + r.width;
        const rLongLo = wantHorizontal ? r.x : r.y;
        const rLongHi = wantHorizontal ? r.x + r.width : r.y + r.height;
        const lo = Math.max(stripLo, rLongLo);
        const hi = Math.min(stripHi, rLongHi);
        if (hi - lo <= EPS) continue;
        if (Math.abs(rCrossHi - crossLo) <= 1) sideA.push([lo, hi]);
        if (Math.abs(rCrossLo - crossHi) <= 1) sideB.push([lo, hi]);
      }
      if (sideA.length === 0 || sideB.length === 0) return [[stripLo, stripHi]];
      const raw: [number, number][] = [];
      for (const [a0, a1] of sideA) {
        for (const [b0, b1] of sideB) {
          const lo = Math.max(a0, b0);
          const hi = Math.min(a1, b1);
          if (hi - lo > EPS) raw.push([lo, hi]);
        }
      }
      if (raw.length === 0) return [[stripLo, stripHi]];
      raw.sort((u, v) => u[0] - v[0] || u[1] - v[1]);
      const merged: [number, number][] = [raw[0]!];
      for (let k = 1; k < raw.length; k += 1) {
        const prev = merged[merged.length - 1]!;
        const curr = raw[k]!;
        if (curr[0] <= prev[1] + EPS) prev[1] = Math.max(prev[1], curr[1]);
        else merged.push([curr[0], curr[1]]);
      }
      return merged;
    };
    const combTrackIntervals = new Map<string, [number, number][]>();
    for (const strip of channel.strips) {
      const spans = boundedSpansOf(strip);
      for (const { route, segments } of parsed) {
        for (const seg of segments) {
          if (seg.horizontal !== wantHorizontal) continue;
          const insideCross = wantHorizontal
            ? seg.coord >= strip.y - EPS && seg.coord <= strip.y + strip.height + EPS
            : seg.coord >= strip.x - EPS && seg.coord <= strip.x + strip.width + EPS;
          if (!insideCross) continue;
          for (const [spanLo, spanHi] of spans) {
            const lo = Math.max(seg.lo, spanLo);
            const hi = Math.min(seg.hi, spanHi);
            if (hi - lo <= EPS) continue;
            longitudinalRoutes.add(route.id);
            if (route.combGroupId !== undefined) {
              // Merge overlapping longitudinal segments of one comb on one track line so its shared trunk counts as 1 track (§4.6 step 4).
              const trackKey = `${route.combGroupId}|${String(Math.round(seg.coord * 100) / 100)}`;
              const list = combTrackIntervals.get(trackKey) ?? [];
              list.push([lo, hi]);
              combTrackIntervals.set(trackKey, list);
            } else {
              events.push({ pos: lo, delta: 1, routeId: route.id });
              events.push({ pos: hi, delta: -1, routeId: route.id });
            }
          }
        }
      }
    }
    for (const [trackKey, rawIntervals] of combTrackIntervals) {
      rawIntervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const merged: [number, number][] = [rawIntervals[0]!];
      for (let k = 1; k < rawIntervals.length; k += 1) {
        const prev = merged[merged.length - 1]!;
        const curr = rawIntervals[k]!;
        if (curr[0] <= prev[1] + EPS) prev[1] = Math.max(prev[1], curr[1]);
        else merged.push([curr[0], curr[1]]);
      }
      for (const [lo, hi] of merged) {
        events.push({ pos: lo, delta: 1, routeId: trackKey });
        events.push({ pos: hi, delta: -1, routeId: trackKey });
      }
    }
    events.sort((a, b) => a.pos - b.pos || a.delta - b.delta);
    let active = 0;
    let peak = 0;
    for (const event of events) {
      active += event.delta;
      if (active > peak) peak = active;
    }
    channelSummary[channel.id] = { capacity: cap, demand: peak, gap: channel.gap };
    if (peak > cap) {
      conflicts.push({
        kind: "channel-capacity-exceeded",
        routes: [...longitudinalRoutes].sort(),
        channelId: channel.id,
        actual: peak,
        required: cap,
        message: `channel ${channel.id} (gap ${channel.gap}) carries ${peak} parallel tracks, exceeding capacity ${cap}`,
      });
    }
  }

  return {
    conflictCount: conflicts.length,
    conflicts,
    routeSpacing,
    borderClearance,
    channelCapacity: channelSummary,
  };
}
