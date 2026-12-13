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
  | "channel-capacity-exceeded";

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
  return Math.hypot(left.x - right.x, left.y - right.y) <= EPS;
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

/**
 * How many segments two members of one fan really share before they diverge: the longest common
 * leading run of points out of a shared source head, or trailing run into a shared target head.
 * The trunk is whatever the two routes agree on — not a fixed segment count, not a fixed elbow —
 * so members that leave their head along several shared segments are exempt on every one of them,
 * and members that diverge at their first bend are exempt on nothing after it.
 */
function sharedTrunkSegments(left: CheckedRoute, right: CheckedRoute): number {
  if (left.fanHubEnd === undefined || left.fanHubEnd !== right.fanHubEnd) return 0;
  const a = left.points, b = right.points;
  let points = 0;
  if (left.fanHubEnd === "source") {
    while (points < a.length && points < b.length && samePoint(a[points]!, b[points]!)) points += 1;
  } else {
    while (points < a.length && points < b.length && samePoint(a[a.length - 1 - points]!, b[b.length - 1 - points]!)) points += 1;
  }
  return Math.max(0, points - 1);
}

/** The shared trunk out of one head: the only thing two members of a fan may coincide on. */
function sharesFanTrunk(left: CheckedRoute, leftIndex: number, right: CheckedRoute, rightIndex: number): boolean {
  if (left.fanGroupId === undefined || left.fanGroupId !== right.fanGroupId) return false;
  const trunk = sharedTrunkSegments(left, right);
  if (trunk <= 0) return false;
  return left.fanHubEnd === "source"
    ? leftIndex < trunk && rightIndex < trunk
    : leftIndex >= left.points.length - 1 - trunk && rightIndex >= right.points.length - 1 - trunk;
}

/** The one join where two members of a fan leave the trunk: an elbow ON the shared run. */
function sharesFanTrunkElbow(left: CheckedRoute, leftIndex: number, right: CheckedRoute, rightIndex: number): boolean {
  if (left.fanGroupId === undefined || left.fanGroupId !== right.fanGroupId) return false;
  const trunk = sharedTrunkSegments(left, right);
  if (trunk <= 0) return false;
  // Elbow `i` of a route is its point `i + 1` (`segmentsOf` skips nothing here: an elbow is
  // always a real turn between two real segments).
  return left.fanHubEnd === "source"
    ? leftIndex + 1 <= trunk && rightIndex + 1 <= trunk
    : leftIndex + 1 >= left.points.length - 1 - trunk && rightIndex + 1 >= right.points.length - 1 - trunk;
}

/**
 * The segment where two members of one fan take leave of each other: the first segment past their
 * shared trunk. Both start on the last point they agree on, so the part of it they have in common
 * is exactly the trunk's own continuation — a fan that splits at 40 and at 90 px out is one run
 * for 40 px, not two overlapping routes. It is NOT a licence for the rest of that segment (past the
 * shorter member's turn the run is that member's alone) nor for any later one: the audit still
 * reports a member that doubles back onto another's route further out.
 */
function sharesFanDivergence(left: CheckedRoute, leftIndex: number, right: CheckedRoute, rightIndex: number): boolean {
  if (left.fanGroupId === undefined || left.fanGroupId !== right.fanGroupId) return false;
  if (left.fanHubEnd === undefined || left.fanHubEnd !== right.fanHubEnd) return false;
  const trunk = sharedTrunkSegments(left, right);
  const a = left.points, b = right.points;
  if (left.fanHubEnd === "source") {
    if (!samePoint(a[0]!, b[0]!)) return false;
    return leftIndex === trunk && rightIndex === trunk;
  }
  if (!samePoint(a[a.length - 1]!, b[b.length - 1]!)) return false;
  return leftIndex === a.length - 2 - trunk && rightIndex === b.length - 2 - trunk;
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
    elbows: route.points.length > 2 ? route.points.slice(1, -1) : [],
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
      for (let e1i = 0; e1i < left.elbows.length; e1i += 1) {
        const e1 = left.elbows[e1i]!;
        for (let e2i = 0; e2i < right.elbows.length; e2i += 1) {
          const e2 = right.elbows[e2i]!;
          const dist = Math.hypot(e1.x - e2.x, e1.y - e2.y);
          // Shared trunk/hub join elbows of the same comb, or the one join where
          // two members of an archimate fan leave their shared head, are exempt
          // among themselves (§4.6 step 7).
          // The split itself belongs to that run: the two corners where the members take their own
          // way sit on the diverging segments, so they are one join however far apart they land.
          if (sameFan && sharesFanDivergence(left.route, e1i, right.route, e2i)) continue;
          const fanTrunkJoin = sameFan && sharesFanTrunkElbow(left.route, e1i, right.route, e2i);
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
        const dist = Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y);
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
      const dist = Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y);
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
