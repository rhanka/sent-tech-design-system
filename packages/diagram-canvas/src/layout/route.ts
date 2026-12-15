import { permuteFlowRuns } from "./flow-order.js";
/**
 * Orthogonal routing between docked ends, around obstacles.
 *
 * L-R3 (429c92a2) — bends minimised after docking; the route is the one this
 * exact search returns. Docks are fixed first (`dock.ts`); the router searches
 * orthogonal routes on the grid formed by obstacle boundaries grown by
 * `clearance`, the midline of every channel between two consecutive
 * boundaries, and the clearance point of every dock. Cost is the ordered pair
 * `(bends, weighted length)`, compared lexicographically: no length saving,
 * however large, compensates for one extra bend, and no finite bend
 * coefficient is used. A grid unit already used by an edge of another
 * unordered pair costs three times its length; a unit used by an edge of the
 * same pair is forbidden outright (L-R9). A move that would make the route
 * transversally cross an already routed edge of the same pair is likewise
 * forbidden: the candidate's full route, as assembled and simplified (its two
 * dock-to-clearance joins included, see L-R9), may contain no point interior
 * to both one of its segments and one segment of that earlier route, and the
 * search must not return a route — grid part or dock-to-clearance join — that
 * contains such a point. The search is A* with the pair heuristic
 * `(t, |dx| + |dy|)` to the target clearance point — an admissible lower bound
 * on each component, since `m >= 1` — where `t` is the remaining-turns lower
 * bound below. Estimated totals are the componentwise sum `g + h`, themselves
 * compared lexicographically. The frontier is a heap ordered by (estimated
 * bends, estimated weighted length, state index); a state is closed when
 * popped and never reopened; a neighbour replaces the recorded cost and
 * parent only on a strictly smaller `(bends, weighted length)` pair, so on an
 * exact pair tie the parent recorded first — by the earliest popped
 * predecessor, neighbours tried east, south, west, north — is kept; the
 * virtual goal likewise keeps the first parent achieving the smallest closing
 * pair and is popped after every state of equal estimated pair. Requests are
 * routed in ascending relation id, so an earlier relation occupies the grid
 * first; the route is the parent chain of that goal, dock to dock with
 * collinear points removed. Nothing is reserved before the final choice
 * between the searched route and the fallback: the fixed route — searched
 * or fallback elbow — then reserves every grid unit it traverses, so a
 * fallback still penalises the routes that follow. The returned route is lexicographically minimal:
 * first the bend count, then the weighted length; among routes equal on both,
 * the heap discipline above selects the route. If the grid holds no route
 * admissible under L-R8 and L-R9 (the transversal ban included), the fallback
 * elbow is fixed (see below) and reported `route-obstructed` for that
 * relation: for that relation only the elbow is an accepted exception to
 * L-R8 *and* L-R9 (it may cross an obstacle interior, share a segment with a
 * same-pair edge, or transversally cross one); no claim is made that either
 * held for it, and every other relation keeps both.
 *
 * L-R8 — edges across containers. Every entity is an obstacle except the strict
 * ancestors of either end: an edge may cross only the boundaries of its own
 * ancestors. Every other node and container is an obstacle grown by
 * `clearance`, and a route segment runs ON a grown boundary at most, never
 * through an obstacle interior. The only accepted exception is the
 * `route-obstructed` fallback above, reported per relation.
 *
 * L-R9 (429c92a2) — parallel edges take distinct docking slots under L-R2 and
 * their slot order is the same at both ends. That order alone does not settle
 * crossings, and two further bans hold on the full simplified routes, dock to
 * dock, the dock-to-clearance joins (dock to its clearance point, dock + exit
 * · `clearance`, at both ends) included: they never share a segment — the
 * router forbids a grid unit already used by an edge of the same unordered
 * entity pair to the next such edge — and they never cross transversally: no
 * segment of one route meets a segment of another route of the pair at a
 * point interior to both segments. L-R3's search enforces both bans against
 * the routes already fixed (ascending relation id); when no route satisfying
 * them (and L-R8) remains, the relation takes the `route-obstructed`
 * fallback instead of a crossing route. The sole exception is that
 * `route-obstructed` elbow (L-R3), for that relation only.
 *
 * A route is [dock, dock + exit * clearance, ...grid corners..., clearance point,
 * dock], with collinear points removed.
 */

import type { EntityRef, RelationRef } from "@sentropic/diagram-core";

import type { Rect, Vec2 } from "../transform.js";

/**
 * One track of a cable tray assigned to a relation (`trays.ts`): the line the route runs on
 * between two turns. The gates of a request are ordered from its start to its end, and two
 * consecutive gates are perpendicular: a route that honours them is fully determined, turn by turn.
 */
export interface RouteGate {
  /** True when the track runs left-right: `track` is then a `y`. */
  readonly horizontal: boolean;
  readonly track: number;
  /** The tray the track was allocated in (`Tray.id` / `LayerCorridor.id`), for diagnostics. */
  readonly tray?: string;
}

export interface RouteRequest {
  readonly flowRank?: number;
  readonly flowRun?: string;
  readonly id: RelationRef;
  /** The two entities, sorted and joined: equal for parallel edges (L-R9). */
  readonly pairKey: string;
  readonly start: Vec2;
  readonly startExit: Vec2;
  /** Minimum straight departure before a rounded corner. */
  readonly startStubLength?: number;
  readonly end: Vec2;
  /** Unit vector the route would LEAVE the end along; it arrives along the opposite. */
  readonly endExit: Vec2;
  /** Minimum straight approach to reserve for an already sized arrowhead. */
  readonly endStubLength?: number;
  /** Entities that are not obstacles for this edge (L-R8). */
  readonly passable: ReadonlySet<EntityRef>;
  /**
   * The route stays inside this rectangle (DC-2a BF-3: the content box of the
   * expanded container both ends share). When no admissible route exists
   * inside it, the search runs once more without it and the relation is
   * reported in `RouteOutcome.escaped`.
   */
  readonly within?: Rect;
  /**
   * The frame stack both ends belong to (an archimate@2 layer stack): its own
   * envelope, never a sibling stack's. Scoped to this relation only — a relation
   * whose ends are not both inside a stack has no envelope and routes normally.
   * Unlike `within`, no search tier relaxes it here: a relation held in its
   * envelope that finds nothing comes back `obstructed` with the elbow fallback,
   * and the LAYOUT retries it once as an ordinary obstacle-aware route before
   * keeping that elbow (see the `route-corridor-escape` diagnostic).
   */
  readonly envelope?: Rect;
  /**
   * The tray tracks allocated to this relation, in the order it traverses them. A gated request is
   * tried on its gates first — dock, exit run, one turn per gate, arrival run, dock — and that walk
   * is accepted when it runs through no obstacle, leaves no envelope and shares no track with a
   * relation of another fan. Otherwise the request falls back to the search tiers, where the gate
   * lines stay available as ordinary grid lines. An empty list is a request with no tray to cross:
   * a straight run or a single turn.
   */
  readonly gates?: readonly RouteGate[];
  /**
   * The semantic fan this relation belongs to (archimate@2 composition, aggregation and
   * specialization around one hub): its members paint ONE head and may share a trunk. A grid unit
   * used only by relations of the same fan is not occupied for this request — it costs less than a
   * free one, so a member follows the trunk the earlier ones drew — and the spacing tiers do not
   * hold it clear of its own fan. Relations of different fans, and relations of no fan, stay apart.
   */
  readonly fan?: string;
}

/** A gap between two sibling layer zones, and the longitudinal tracks it offers. */
export interface LayerCorridor {
  /** Stable identifier: the scope, the orientation and the two rows or columns the gap separates. */
  readonly id?: string;
  /** True when the corridor runs left-right: the gap between vertically stacked zones. */
  readonly horizontal: boolean;
  readonly rect: Rect;
  /** Coordinates inside the corridor on the axis it separates (`y` for a horizontal corridor). */
  readonly tracks: readonly number[];
}

/**
 * One sibling stack of a layered diagram: the frames that share a parent, the
 * envelope they span and the corridors their gaps offer. Corridors are computed
 * inside ONE sibling group — an ancestor frame can never invalidate the
 * corridor a nested group legitimately offers.
 */
export interface LayerStackGroup {
  readonly frames: readonly EntityRef[];
  readonly envelope: Rect;
  readonly corridors: readonly LayerCorridor[];
}

/**
 * The frame stacks of a layered diagram (the archimate@2 layer bands).
 *
 * Inter-layer links belong in the corridors BETWEEN the frames of their own
 * stack: they never travel along or outside a frame edge. `labels` are the
 * painted frame tabs (exact, never inflated, so a route goes round its title
 * instead of through it) and each group carries the envelope its frames span
 * and the tracks its gaps offer; `frames` and `envelope` are the union of the
 * groups, used for the tab reserve and the label limit.
 */
export interface LayerStack {
  /** Every frame of every group: the union, in deterministic order. */
  readonly frames: readonly EntityRef[];
  /** One envelope per sibling group: a relation uses the smallest one holding both its ends. */
  readonly groups: readonly LayerStackGroup[];
  readonly labels: readonly Rect[];
  /** The union of the group envelopes. */
  readonly envelope: Rect;
}

export interface RouteOutcome {
  readonly routes: ReadonlyMap<RelationRef, readonly Vec2[]>;
  readonly obstructed: readonly RelationRef[];
  /** Relations routed outside their `within` rectangle because no route exists inside it. */
  readonly escaped: readonly RelationRef[];
  /** Relations drawn on the tray tracks allocated to them (`RouteRequest.gates`). */
  readonly gated?: readonly RelationRef[];
}

/** Strips a route may cross and never run along: the walls of a frame, its complete title band. */
export interface NoTravelStrips {
  /** No left-right run inside these (grown by the clearance above and below). */
  readonly horizontal?: readonly Rect[];
  /** No up-down run inside these (grown by the clearance left and right). */
  readonly vertical?: readonly Rect[];
}

/** L-R9 applies to full dock-to-dock routes, including clearance joins. */
export function routesConflict(left: readonly Vec2[], right: readonly Vec2[]): boolean {
  return fullSharesSegment(left, right) || left.slice(1).some((point, i) =>
    right.slice(1).some((other, j) => segmentsCrossTransversal(left[i]!, point, right[j]!, other)),
  );
}

const SPACING_EPS = 1e-4;

/**
 * Subdivide a clear corridor `[low, high]` (between two consecutive grown
 * boundaries) into parallel routing tracks spaced by at least `routeSpacing`.
 * Always deterministic and symmetric around the corridor midpoint.
 */
export function subdivideChannelTracks(low: number, high: number, routeSpacing: number): number[] {
  const span = high - low;
  if (!(span >= 0) || !Number.isFinite(span)) return [];
  const mid = (low + high) / 2;
  if (!(routeSpacing > 0) || !Number.isFinite(routeSpacing) || span < routeSpacing - SPACING_EPS) {
    return [mid];
  }
  const count = Math.min(16, Math.floor((span + SPACING_EPS) / routeSpacing) + 1);
  if (count <= 1) return [mid];
  const tracks: number[] = [];
  for (let k = 0; k < count; k += 1) {
    tracks.push(mid + (k - (count - 1) / 2) * routeSpacing);
  }
  return tracks;
}

/**
 * BF-6: try horizontal label channels without changing any box or gutter.
 * Dock joins keep their outward normals. Every full candidate is checked
 * against raw obstacles, containment, same-pair bans and optional minimum
 * route spacing / border clearance.
 */
export function labelDetour(input: {
  readonly request: RouteRequest;
  readonly shapes: readonly Rect[];
  readonly earlier: readonly (readonly Vec2[])[];
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly accepts: (points: readonly Vec2[]) => boolean;
  /** Dock exit stub length (defaults to 2 for legacy callers; measured layout passes `borderClearance`). */
  readonly step?: number;
  /** All other fixed routes to preserve cross-pair spacing against when `routeSpacing > 0`. */
  readonly allFixed?: readonly (readonly Vec2[])[];
  readonly routeSpacing?: number;
  readonly borderClearance?: number;
  /** Expanded ancestor zone rects whose parallel borders must keep `borderClearance` (crossings allowed). */
  readonly passableZones?: readonly Rect[];
  /** Opt-in 4-bend loop fallback when 1/2-bend detours cannot hold a label inside `within`. */
  readonly allowLoop?: boolean;
}): readonly Vec2[] | undefined {
  const { request, shapes, earlier } = input;
  const step = input.step ?? 2;
  const routeSpacing = input.routeSpacing ?? 0;
  const borderClearance = input.borderClearance ?? 0;
  const allFixed = input.allFixed ?? [];
  const passableZones = input.passableZones ?? [];
  const s = { x: request.start.x + step * request.startExit.x, y: request.start.y + step * request.startExit.y };
  // H-5: the arrival stub of the request is honoured, so a detour keeps its
  // straight run before the target border.
  const endStep = Math.max(step, request.endStubLength ?? 0);
  const t = { x: request.end.x + endStep * request.endExit.x, y: request.end.y + endStep * request.endExit.y };
  const clear = (points: readonly Vec2[]): boolean => {
    if (points.some(point => !inside(point))) return false;
    const lastIdx = points.length - 1;
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1]!;
      const b = points[i]!;
      if (!segOK(a, b, i === 1, i === lastIdx)) return false;
      // Reject a folded-back leg or a self intersection after simplification.
      for (let j = 1; j < i - 1; j += 1) {
        const c = points[j - 1]!;
        const d = points[j]!;
        if (fullSharesSegment([a, b], [c, d]) || segmentsCrossTransversal(a, b, c, d)) return false;
        if (routeSpacing > 0 && segmentsCloserThan(a, b, c, d, routeSpacing)) return false;
      }
    }
    for (let i = 1; i < lastIdx; i += 1) {
      if (!elbowOK(points[i]!)) return false;
    }
    const first = points[1]!;
    const last = points[points.length - 2]!;
    return (first.x - request.start.x) * request.startExit.x + (first.y - request.start.y) * request.startExit.y > 0
      && (last.x - request.end.x) * request.endExit.x + (last.y - request.end.y) * request.endExit.y > 0;
  };
  let best: readonly Vec2[] | undefined;
  let bestLength = Infinity;
  const tryRoute = (middle: readonly Vec2[]): void => {
    const points = simplifyRoute([request.start, s, ...middle, t, request.end]);
    if (best !== undefined && points.length > best.length) return;
    const length = points.slice(1).reduce((sum, p, i) => sum + Math.abs(p.x - points[i]!.x) + Math.abs(p.y - points[i]!.y), 0);
    if (best !== undefined && points.length === best.length && length >= bestLength) return;
    if (!clear(points) || !input.accepts(points)) return;
    best = points;
    bestLength = length;
  };
  // In the loop search, bends on distinct interior abscissas and on a row
  // different from all four endpoint ordinates survive simplification.
  // Their prefix and suffix can fail the same per-segment checks as clear().
  // Visit the degenerate cases as before, since their bends can disappear.
  const xs = input.xs;
  const ys = input.ys;
  const nx = xs.length;
  const ny = ys.length;
  const start = request.start;
  const end = request.end;
  const isAxis = (v: Vec2): boolean => (v.x === 0) !== (v.y === 0);
  const prunable = step > 0 && isAxis(request.startExit) && isAxis(request.endExit);
  const startH = request.startExit.y === 0;
  const endH = request.endExit.y === 0;
  const endpointsApart = prunable && start.x !== t.x && start.x !== end.x && s.x !== t.x && s.x !== end.x;
  const within = request.within;
  const envelope = request.envelope;
  const inside = (p: Vec2): boolean =>
    (within === undefined
      || !(p.x < within.x || p.x > within.x + within.width || p.y < within.y || p.y > within.y + within.height))
    // A label detour moves a route the router already placed: it may never take that route out of
    // the frame stack the router kept it in.
    && (envelope === undefined
      || !(p.x < envelope.x - SPACING_EPS || p.x > envelope.x + envelope.width + SPACING_EPS
        || p.y < envelope.y - SPACING_EPS || p.y > envelope.y + envelope.height + SPACING_EPS));
  /** Per-segment conjuncts of `clear()`, in its order. */
  const segOK = (a: Vec2, b: Vec2, isFirst: boolean, isLast: boolean): boolean => {
    if (shapes.some((r) => a.y === b.y
      ? a.y > r.y && a.y < r.y + r.height && Math.max(Math.min(a.x, b.x), r.x) < Math.min(Math.max(a.x, b.x), r.x + r.width)
      : a.x > r.x && a.x < r.x + r.width && Math.max(Math.min(a.y, b.y), r.y) < Math.min(Math.max(a.y, b.y), r.y + r.height))) return false;
    if (borderClearance > 0) {
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      const minY = Math.min(a.y, b.y);
      const maxY = Math.max(a.y, b.y);
      for (const r of shapes) {
        if (isFirst && pointOnRectBorder(request.start, r)) continue;
        if (isLast && pointOnRectBorder(request.end, r)) continue;
        const dx = maxX < r.x ? r.x - maxX : minX > r.x + r.width ? minX - (r.x + r.width) : 0;
        const dy = maxY < r.y ? r.y - maxY : minY > r.y + r.height ? minY - (r.y + r.height) : 0;
        if (Math.hypot(dx, dy) < borderClearance - SPACING_EPS) return false;
      }
      for (const z of passableZones) {
        if (isFirst && pointOnRectBorder(request.start, z)) continue;
        if (isLast && pointOnRectBorder(request.end, z)) continue;
        if (Math.abs(a.y - b.y) <= SPACING_EPS && Math.abs(a.x - b.x) > SPACING_EPS) {
          const y = (a.y + b.y) / 2;
          const dx = maxX < z.x ? z.x - maxX : minX > z.x + z.width ? minX - (z.x + z.width) : 0;
          if (Math.hypot(dx, Math.abs(y - z.y)) < borderClearance - SPACING_EPS
            || Math.hypot(dx, Math.abs(y - (z.y + z.height))) < borderClearance - SPACING_EPS) return false;
        } else if (Math.abs(a.x - b.x) <= SPACING_EPS && Math.abs(a.y - b.y) > SPACING_EPS) {
          const x = (a.x + b.x) / 2;
          const dy = maxY < z.y ? z.y - maxY : minY > z.y + z.height ? minY - (z.y + z.height) : 0;
          if (Math.hypot(Math.abs(x - z.x), dy) < borderClearance - SPACING_EPS
            || Math.hypot(Math.abs(x - (z.x + z.width)), dy) < borderClearance - SPACING_EPS) return false;
        }
      }
    }
    if (sharesSamePair(a, b, earlier) || crossesSamePair(a, b, earlier)) return false;
    if (routeSpacing > 0 && violatesParallelSpacing(a, b, allFixed, routeSpacing)) return false;
    return true;
  };
  /** Interior-point conjunct of `clear()`: elbow spacing against the other routes' elbows. */
  const elbowOK = (p: Vec2): boolean => {
    if (!(routeSpacing > 0)) return true;
    for (const other of allFixed) {
      for (let k = 1; k < other.length - 1; k += 1) {
        const elbow = other[k]!;
        if (Math.hypot(p.x - elbow.x, p.y - elbow.y) < routeSpacing - SPACING_EPS) return false;
      }
    }
    return true;
  };
  /** G(x): x is no endpoint abscissa, so no collinear merge can swallow the corner built on it. */
  const generic = new Uint8Array(nx);
  const everyColumn = Array.from({ length: nx }, (_, index) => index);
  const endpointColumns: number[] = [];
  for (let i = 0; i < nx; i += 1) {
    const x = xs[i]!;
    generic[i] = prunable && x !== s.x && x !== start.x && x !== t.x && x !== end.x ? 1 : 0;
    if (generic[i] === 0) endpointColumns.push(i);
  }
  // Memo tables: 0 unknown, 1 pass, 2 fail.
  const preMemo = new Uint8Array(nx);
  const postMemo = new Uint8Array(nx);
  const abMemo = new Uint8Array(nx * ny);
  const cdMemo = new Uint8Array(nx * ny);
  /** Prefix start -> (s) -> A=(x, s.y): segments ending in A, A as elbow, first-exit direction. */
  const pre = (i: number): boolean => {
    if (preMemo[i] !== 0) return preMemo[i] === 1;
    const A = { x: xs[i]!, y: s.y };
    const ok = startH
      ? inside(A) && (A.x - start.x) * request.startExit.x + (A.y - start.y) * request.startExit.y > 0
        && segOK(start, A, true, false) && elbowOK(A)
      : inside(s) && inside(A) && (s.x - start.x) * request.startExit.x + (s.y - start.y) * request.startExit.y > 0
        && segOK(start, s, true, false) && segOK(s, A, false, false) && elbowOK(s) && elbowOK(A);
    preMemo[i] = ok ? 1 : 2;
    return ok;
  };
  /** Leg A=(x, s.y) -> B=(x, y), B as elbow. Only consulted when y !== s.y. */
  const ab = (i: number, j: number): boolean => {
    const k = i * ny + j;
    if (abMemo[k] !== 0) return abMemo[k] === 1;
    const B = { x: xs[i]!, y: ys[j]! };
    const ok = inside(B) && segOK({ x: xs[i]!, y: s.y }, B, false, false) && elbowOK(B);
    abMemo[k] = ok ? 1 : 2;
    return ok;
  };
  /** Suffix D=(x, t.y) -> (t) -> end. */
  const post = (i: number): boolean => {
    if (postMemo[i] !== 0) return postMemo[i] === 1;
    const D = { x: xs[i]!, y: t.y };
    const ok = endH
      ? inside(D) && (D.x - end.x) * request.endExit.x + (D.y - end.y) * request.endExit.y > 0
        && segOK(D, end, false, true) && elbowOK(D)
      : inside(D) && inside(t) && (t.x - end.x) * request.endExit.x + (t.y - end.y) * request.endExit.y > 0
        && segOK(D, t, false, false) && segOK(t, end, false, true) && elbowOK(D) && elbowOK(t);
    postMemo[i] = ok ? 1 : 2;
    return ok;
  };
  /** Leg C=(x, y) -> D=(x, t.y), C as elbow. Only consulted when y !== t.y. */
  const cd = (i: number, j: number): boolean => {
    const k = i * ny + j;
    if (cdMemo[k] !== 0) return cdMemo[k] === 1;
    const C = { x: xs[i]!, y: ys[j]! };
    const ok = inside(C) && segOK(C, { x: xs[i]!, y: t.y }, false, false) && elbowOK(C);
    cdMemo[k] = ok ? 1 : 2;
    return ok;
  };
  for (let j = 0; j < ny; j += 1) {
    const y = ys[j]!;
    tryRoute([{ x: s.x, y }, { x: t.x, y }]);
    const prefixRow = y !== s.y && y !== t.y && y !== end.y;
    const suffixRow = y !== t.y && y !== s.y && y !== start.y;
    for (let i = 0; i < nx; i += 1) {
      const x = xs[i]!;
      const interiorColumn = generic[i] === 1;
      if (!interiorColumn || !prefixRow || (pre(i) && ab(i, j))) {
        tryRoute([{ x, y: s.y }, { x, y }, { x: t.x, y }]);
      }
      if (!interiorColumn || !suffixRow || (post(i) && cd(i, j))) {
        tryRoute([{ x: s.x, y }, { x, y }, { x, y: t.y }]);
      }
    }
  }
  if (best !== undefined || !input.allowLoop) return best;

  const suffixColumns = new Map<number, readonly number[]>();
  for (let i1 = 0; i1 < nx; i1 += 1) {
    const x1 = xs[i1]!;
    for (let j = 0; j < ny; j += 1) {
      const y = ys[j]!;
      const interiorRow = y !== s.y && y !== t.y && y !== start.y && y !== end.y;
      if (interiorRow && generic[i1] === 1 && (!pre(i1) || !ab(i1, j))) continue;
      // On an exit row the horizontal run simplifies to a two-turn candidate
      // already rejected above. Retain endpoint columns where points can coincide.
      if (prunable && y === t.y && y !== s.y && generic[i1] === 1) continue;
      const onStartRow = prunable && y === s.y && y !== t.y;
      const onBothRows = endpointsApart && y === s.y && y === t.y && generic[i1] === 1;
      let columns: readonly number[] = onStartRow || onBothRows ? endpointColumns : everyColumn;
      if (interiorRow) {
        let suffix = suffixColumns.get(j);
        if (suffix === undefined) {
          suffix = everyColumn.filter(i2 => generic[i2] === 0 || (post(i2) && cd(i2, j)));
          suffixColumns.set(j, suffix);
        }
        columns = suffix;
      }
      for (const i2 of columns) {
        const x2 = xs[i2]!;
        if (x2 === x1) continue;
        tryRoute([{ x: x1, y: s.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: t.y }]);
      }
    }
  }
  return best;
}

const OVERLAP_PENALTY = 2;
/** Cost of a grid unit already drawn by the request's own fan, per unit of length: the trunk is cheaper than free ground. */
const FAN_TRUNK_COST = 0.25;
const DX = [1, 0, -1, 0] as const;
const DY = [0, 1, 0, -1] as const;

function pointOnRectBorder(point: Vec2, rect: Rect): boolean {
  const onX = (Math.abs(point.x - rect.x) <= SPACING_EPS || Math.abs(point.x - (rect.x + rect.width)) <= SPACING_EPS)
    && point.y >= rect.y - SPACING_EPS && point.y <= rect.y + rect.height + SPACING_EPS;
  const onY = (Math.abs(point.y - rect.y) <= SPACING_EPS || Math.abs(point.y - (rect.y + rect.height)) <= SPACING_EPS)
    && point.x >= rect.x - SPACING_EPS && point.x <= rect.x + rect.width + SPACING_EPS;
  return onX || onY;
}

function segmentsCloserThan(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2, minSpacing: number): boolean {
  if (Math.abs(a1.y - a2.y) <= SPACING_EPS && Math.abs(b1.y - b2.y) <= SPACING_EPS) {
    if (Math.abs(a1.y - b1.y) >= minSpacing - SPACING_EPS) return false;
    const overlap = Math.min(Math.max(a1.x, a2.x), Math.max(b1.x, b2.x)) - Math.max(Math.min(a1.x, a2.x), Math.min(b1.x, b2.x));
    return overlap > SPACING_EPS;
  }
  if (Math.abs(a1.x - a2.x) <= SPACING_EPS && Math.abs(b1.x - b2.x) <= SPACING_EPS) {
    if (Math.abs(a1.x - b1.x) >= minSpacing - SPACING_EPS) return false;
    const overlap = Math.min(Math.max(a1.y, a2.y), Math.max(b1.y, b2.y)) - Math.max(Math.min(a1.y, a2.y), Math.min(b1.y, b2.y));
    return overlap > SPACING_EPS;
  }
  return false;
}

function violatesParallelSpacing(a1: Vec2, a2: Vec2, routes: readonly (readonly Vec2[])[], minSpacing: number): boolean {
  if (Math.abs(a1.x - a2.x) <= SPACING_EPS && Math.abs(a1.y - a2.y) <= SPACING_EPS) return false;
  for (const route of routes) {
    for (let j = 1; j < route.length; j += 1) {
      if (segmentsCloserThan(a1, a2, route[j - 1]!, route[j]!, minSpacing)) return true;
    }
  }
  return false;
}

/** Two orthogonal full routes share a segment: a collinear overlap of positive length. */
export function fullSharesSegment(left: readonly Vec2[], right: readonly Vec2[]): boolean {
  for (let i = 1; i < left.length; i += 1) {
    for (let j = 1; j < right.length; j += 1) {
      const a1 = left[i - 1]!;
      const a2 = left[i]!;
      const b1 = right[j - 1]!;
      const b2 = right[j]!;
      if (a1.y === a2.y && b1.y === b2.y && a1.y === b1.y) {
        const overlap =
          Math.min(Math.max(a1.x, a2.x), Math.max(b1.x, b2.x)) - Math.max(Math.min(a1.x, a2.x), Math.min(b1.x, b2.x));
        if (overlap > 0) return true;
      }
      if (a1.x === a2.x && b1.x === b2.x && a1.x === b1.x) {
        const overlap =
          Math.min(Math.max(a1.y, a2.y), Math.max(b1.y, b2.y)) - Math.max(Math.min(a1.y, a2.y), Math.min(b1.y, b2.y));
        if (overlap > 0) return true;
      }
    }
  }
  return false;
}

/** One horizontal and one vertical segment meet at a point interior to both. */
function segmentsCrossTransversal(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean {
  const aHoriz = a1.y === a2.y && a1.x !== a2.x;
  const aVert = a1.x === a2.x && a1.y !== a2.y;
  const bHoriz = b1.y === b2.y && b1.x !== b2.x;
  const bVert = b1.x === b2.x && b1.y !== b2.y;
  if (aHoriz && bVert) {
    const x = b1.x;
    const y = a1.y;
    return (
      x > Math.min(a1.x, a2.x) && x < Math.max(a1.x, a2.x) && y > Math.min(b1.y, b2.y) && y < Math.max(b1.y, b2.y)
    );
  }
  if (aVert && bHoriz) {
    const x = a1.x;
    const y = b1.y;
    return (
      x > Math.min(b1.x, b2.x) && x < Math.max(b1.x, b2.x) && y > Math.min(a1.y, a2.y) && y < Math.max(a1.y, a2.y)
    );
  }
  return false;
}

/** A candidate segment meets any earlier same-pair segment transversally. */
function crossesSamePair(
  a1: Vec2,
  a2: Vec2,
  earlier: readonly (readonly Vec2[])[],
): boolean {
  if (a1.x === a2.x && a1.y === a2.y) return false;
  for (const route of earlier) {
    for (let j = 1; j < route.length; j += 1) {
      if (segmentsCrossTransversal(a1, a2, route[j - 1]!, route[j]!)) return true;
    }
  }
  return false;
}

/** A candidate segment shares positive length with any earlier same-pair segment. */
function sharesSamePair(
  a1: Vec2,
  a2: Vec2,
  earlier: readonly (readonly Vec2[])[],
): boolean {
  if (a1.x === a2.x && a1.y === a2.y) return false;
  for (const route of earlier) {
    for (let j = 1; j < route.length; j += 1) {
      const b1 = route[j - 1]!;
      const b2 = route[j]!;
      if (a1.y === a2.y && b1.y === b2.y && a1.y === b1.y) {
        const overlap =
          Math.min(Math.max(a1.x, a2.x), Math.max(b1.x, b2.x)) - Math.max(Math.min(a1.x, a2.x), Math.min(b1.x, b2.x));
        if (overlap > 0) return true;
      } else if (a1.x === a2.x && b1.x === b2.x && a1.x === b1.x) {
        const overlap =
          Math.min(Math.max(a1.y, a2.y), Math.max(b1.y, b2.y)) - Math.max(Math.min(a1.y, a2.y), Math.min(b1.y, b2.y));
        if (overlap > 0) return true;
      }
    }
  }
  return false;
}

const headingOf = (vector: Vec2): number =>
  vector.x > 0 ? 0 : vector.y > 0 ? 1 : vector.x < 0 ? 2 : 3;

/** Fewest turns from `p` heading `h` to `t` arriving heading `ht`, ignoring obstacles, capped at 2. */
function turnsLowerBound(px: number, py: number, h: number, tx: number, ty: number, ht: number): number {
  const vx = tx - px;
  const vy = ty - py;
  if (vx === 0 && vy === 0) return h === ht ? 0 : (h + 2) % 4 === ht ? 2 : 1;
  const along = vx * DX[h]! + vy * DY[h]!;
  const across = vx * DY[h]! - vy * DX[h]!;
  if (h === ht && across === 0 && along > 0) return 0;
  if (h % 2 !== ht % 2 && along >= 0 && vx * DX[ht]! + vy * DY[ht]! >= 0) return 1;
  return 2;
}

/** Remove repeated and collinear points. */
export function simplifyRoute(points: readonly Vec2[]): Vec2[] {
  const unique: Vec2[] = [];
  for (const point of points) {
    const last = unique[unique.length - 1];
    if (last === undefined || last.x !== point.x || last.y !== point.y) unique.push(point);
  }
  const result: Vec2[] = [];
  for (const point of unique) {
    while (result.length >= 2) {
      const a = result[result.length - 2]!;
      const b = result[result.length - 1]!;
      const collinear = (a.x === b.x && b.x === point.x) || (a.y === b.y && b.y === point.y);
      if (!collinear) break;
      result.pop();
    }
    result.push(point);
  }
  return result;
}

/** Bends of an orthogonal route: its interior points once collinear ones are removed. */
export function bendCount(points: readonly Vec2[]): number {
  return Math.max(0, simplifyRoute(points).length - 2);
}

/**
 * Frontier heap ordered by (estimated bends, estimated weighted length, state
 * index), with strict componentwise comparisons exactly as specified: an
 * exact pair tie keeps the first-recorded parent, and the heap discipline
 * above selects the route among routes equal on both. The state index is
 * the largest on a tie for the virtual goal, so it pops after every state
 * of equal estimated pair. The backing arrays are kept across requests with
 * a logical count (never cleared, no `pop()`): only `count` resets.
 */
class LexHeap {
  private readonly bends: number[] = [];
  private readonly lens: number[] = [];
  private readonly states: number[] = [];
  private count = 0;

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.count = 0;
  }

  push(estBends: number, estLen: number, state: number): void {
    const bends = this.bends;
    const lens = this.lens;
    const states = this.states;
    let index = this.count++;
    if (index < bends.length) {
      bends[index] = estBends;
      lens[index] = estLen;
      states[index] = state;
    } else {
      bends.push(estBends);
      lens.push(estLen);
      states.push(state);
    }
    while (index > 0) {
      const parent = (index - 1) >> 1;
      const pb = bends[parent]!;
      const pl = lens[parent]!;
      const ps = states[parent]!;
      const less = estBends !== pb ? estBends < pb : estLen !== pl ? estLen < pl : state < ps;
      if (!less) break;
      bends[index] = pb;
      lens[index] = pl;
      states[index] = ps;
      index = parent;
    }
    bends[index] = estBends;
    lens[index] = estLen;
    states[index] = state;
  }

  pop(): number {
    const bends = this.bends;
    const lens = this.lens;
    const states = this.states;
    const top = states[0]!;
    const length = --this.count;
    const lastB = bends[length]!;
    const lastL = lens[length]!;
    const lastS = states[length]!;
    if (length > 0) {
      let index = 0;
      for (;;) {
        const left = 2 * index + 1;
        if (left >= length) break;
        const right = left + 1;
        let child = left;
        if (right < length) {
          const lb = bends[left]!;
          const ll = lens[left]!;
          const ls = states[left]!;
          const rb = bends[right]!;
          const rl = lens[right]!;
          const rs = states[right]!;
          const rightLess = rb !== lb ? rb < lb : rl !== ll ? rl < ll : rs < ls;
          if (rightLess) child = right;
        }
        const cb = bends[child]!;
        const cl = lens[child]!;
        const cs = states[child]!;
        const childLess = cb !== lastB ? cb < lastB : cl !== lastL ? cl < lastL : cs < lastS;
        if (!childLess) break;
        bends[index] = cb;
        lens[index] = cl;
        states[index] = cs;
        index = child;
      }
      bends[index] = lastB;
      lens[index] = lastL;
      states[index] = lastS;
    }
    return top;
  }
}

interface Obstacle {
  readonly id: EntityRef;
  readonly iL: number;
  readonly iR: number;
  readonly jT: number;
  readonly jB: number;
}

interface RouteSearchResult {
  readonly points: readonly Vec2[];
  readonly units: readonly number[];
  readonly fallback?: readonly Vec2[];
  readonly escaped: boolean;
  readonly index: number;
  readonly gated?: boolean;
}

interface ObstacleMask {
  readonly horizontal: Uint8Array;
  readonly vertical: Uint8Array;
}

interface RepairGrid {
  readonly searches: Map<string, RouteSearchResult>;
  readonly masks: Map<string, ObstacleMask>;
}

/** Owned by a single repair round, whose obstacles, spacing and reservations are fixed. */
export function createRouteRepairMemo() {
  return { grids: new Map<string, RepairGrid>(), nextIndex: 0 };
}

export function routeEdges(input: {
  readonly rects: ReadonlyMap<EntityRef, Rect>;
  readonly requests: readonly RouteRequest[];
  readonly clearance: number;
  /**
   * Minimum world-unit spacing between parallel segments and neighbouring elbows
   * across all routes (DE-2 ask 2). When positive, channels are subdivided into
   * parallel tracks at this pitch and A* runs a strict-spacing tier before
   * falling back to cross-pair relaxation if capacity is exhausted.
   */
  readonly routeSpacing?: number;
  /**
   * With `routeSpacing`, the length of travel closer than the route spacing to another relation
   * that is worth one more turn, in world units — in place of the strict-spacing tier, which
   * refuses that travel whatever the way round costs. The search still counts turns first, a
   * crowded stretch counting as the share of a turn its length is of `crowding`: a relation leaves
   * a full gap for a free one when the way round costs fewer turns than the crowd it avoids, and
   * stays in it otherwise. Used to find the turns of a drawing before its trays allocate the
   * tracks (`allocateTrays`).
   */
  readonly crowding?: number;
  /** Inflation applied to `barriers` (title bands); defaults to `clearance`. */
  readonly barrierClearance?: number;
  /**
   * Rectangles no route may cross, whatever its ends: they belong to no
   * entity, so no request can list them as passable. The row-pack path passes
   * the title band of every expanded container (a route may cross the wall of
   * its own ancestor, never the title drawn inside it).
   */
  readonly barriers?: readonly Rect[];
  /**
   * Extra grid lines, beside the ones the obstacles give. The row-pack path
   * passes horizontal lanes outside the drawing, one label pitch apart, so
   * routes that would otherwise share the single clearance line round the
   * drawing each take their own lane — and each lane holds its own label.
   */
  readonly lanes?: { readonly xs: readonly number[]; readonly ys: readonly number[] };
  /**
   * Sibling layer frames (archimate@2 layer bands) and the corridors between
   * them. Given a stack, the search adds one grid line per corridor track,
   * treats each frame label as an exact obstacle, and refuses any unit that
   * runs outside the frames envelope — so an inter-layer link goes through a
   * corridor instead of hugging or leaving a frame edge.
   */
  readonly layerStack?: LayerStack;
  /**
   * Strips no route travels along, whatever its ends, and any route may cross: a frame wall (a
   * link never hugs a frame edge) and the complete title band of a frame (a link enters under a
   * title where no tab is painted, it never runs inside the band). The painted tab itself stays a
   * `barriers` rectangle, or a `layerStack` label.
   */
  readonly noTravel?: NoTravelStrips;
  /** Clearance kept on both sides of a `noTravel` strip; defaults to `clearance`. */
  readonly noTravelClearance?: number;
  /** Measured layouts avoid raw interiors even when routing is obstructed. */
  readonly avoidFallbackInteriors?: boolean;
  /** Optional priority subset routed before other requests (deterministic conflict repair). */
  readonly priority?: ReadonlySet<RelationRef>;
  /** Pre-reserved orthogonal routes (e.g. comb trunks & branches) that plain routes stay `routeSpacing` clear of. */
  readonly reservedRoutes?: readonly (readonly Vec2[])[];
  /** Existing routes that new requests for the same pair cannot cross or share. */
  readonly reservedPairRoutes?: ReadonlyMap<string, readonly (readonly Vec2[])[]>;
  /** Stop at the first obstructed route and keep containment hard for a trial detour. */
  readonly requireComplete?: boolean;
  /** Shared grid-cell budget for optional trials at paint time. */
  readonly trialBudget?: { remainingCells: number };
  readonly repairMemo?: ReturnType<typeof createRouteRepairMemo>;
}): RouteOutcome {
  const { rects, requests, clearance } = input;
  const routeSpacing = input.routeSpacing !== undefined && input.routeSpacing > 0 ? input.routeSpacing : 0;
  const useSpacing = routeSpacing > 0;
  const crowding = useSpacing ? Math.max(0, input.crowding ?? 0) : 0;
  /** A turn, in the units the search counts turns in: finer than one when a crowded stretch counts as a share of a turn. */
  const bendUnit = crowding > 0 ? 1024 : 1;
  const barrierPad = input.barrierClearance ?? clearance;
  const entities = [...rects.keys()].sort();

  const grow = (id: EntityRef, rect: Rect, pad: number = clearance) => ({
    id,
    left: rect.x - pad,
    right: rect.x + rect.width + pad,
    top: rect.y - pad,
    bottom: rect.y + rect.height + pad,
  });
  const grown = [
    ...entities.map((id) => grow(id, rects.get(id)!, clearance)),
    // Synthetic ids: never an entity reference, hence never in `passable`.
    ...(input.barriers ?? []).map((rect, index) => grow(`barrier:${String(index)}` as EntityRef, rect, barrierPad)),
    // A frame label is exact: inflating it by the border clearance would swallow
    // the corridor track that runs alongside the frame.
    ...(input.layerStack?.labels ?? []).map((rect, index) => grow(`layer-label:${String(index)}` as EntityRef, rect, 0)),
  ];
  // A layered diagram keeps a link inside the frame stack its two ends belong to: travel along a
  // row or a column outside that envelope is what hugs or leaves a frame edge. The constraint is
  // per request (see `RouteRequest.envelope`): a relation outside every stack keeps none.
  const outsideColumn = (x: number, envelope: Rect | undefined): boolean =>
    envelope !== undefined && (x < envelope.x - SPACING_EPS || x > envelope.x + envelope.width + SPACING_EPS);
  const outsideRow = (y: number, envelope: Rect | undefined): boolean =>
    envelope !== undefined && (y < envelope.y - SPACING_EPS || y > envelope.y + envelope.height + SPACING_EPS);

  const withChannels = (pairs: readonly (readonly [number, number])[]): number[] => {
    const starts = new Set<number>();
    const ends = new Set<number>();
    const values: number[] = [];
    for (const [lo, hi] of pairs) {
      starts.add(lo);
      ends.add(hi);
      values.push(lo, hi);
    }
    const sorted = [...new Set(values)].sort((a, b) => a - b);
    const tracks: number[] = [];
    for (let index = 1; index < sorted.length; index += 1) {
      const low = sorted[index - 1]!;
      const high = sorted[index]!;
      const span = high - low;
      if (useSpacing) {
        const isCorridor = ends.has(low) && starts.has(high);
        if (isCorridor && span <= 300) {
          tracks.push(...subdivideChannelTracks(low, high, routeSpacing));
        } else {
          tracks.push((low + high) / 2);
          if (isCorridor) {
            if (low + routeSpacing < high - routeSpacing) {
              tracks.push(low + routeSpacing, high - routeSpacing);
            }
          }
        }
      } else {
        tracks.push((low + high) / 2);
      }
    }
    return [...sorted, ...tracks];
  };
  const clearancePoint = (point: Vec2, exit: Vec2, length = clearance): Vec2 => ({
    x: point.x + exit.x * length,
    y: point.y + exit.y * length,
  });

  const xValues = withChannels(grown.map((box) => [box.left, box.right] as const));
  const yValues = withChannels(grown.map((box) => [box.top, box.bottom] as const));
  // When spacing is active, add outer perimeter tracks spaced by `routeSpacing`
  // around the drawing so routes overflowing an interior channel can detour cleanly,
  // plus inner clearance lines for passable ancestor zones.
  if (useSpacing && rects.size > 0) {
    const passableIds = new Set<EntityRef>();
    for (const req of requests) for (const id of req.passable) passableIds.add(id);
    for (const id of passableIds) {
      const r = rects.get(id);
      if (r === undefined) continue;
      if (r.width > 2 * clearance) xValues.push(r.x + clearance, r.x + r.width - clearance);
      if (r.height > 2 * clearance) yValues.push(r.y + clearance, r.y + r.height - clearance);
    }
    if (requests.length > 1) {
      const rawList = [...rects.values()];
      const minX = Math.min(...rawList.map((r) => r.x)) - clearance;
      const maxX = Math.max(...rawList.map((r) => r.x + r.width)) + clearance;
      const minY = Math.min(...rawList.map((r) => r.y)) - clearance;
      const maxY = Math.max(...rawList.map((r) => r.y + r.height)) + clearance;
      const perimeterTracks = Math.min(Math.max(4, Math.ceil(requests.length / 3)), 6);
      for (let k = 1; k <= perimeterTracks; k += 1) {
        xValues.push(minX - k * routeSpacing, maxX + k * routeSpacing);
        yValues.push(minY - k * routeSpacing, maxY + k * routeSpacing);
      }
    }
  }
  for (const request of requests) {
    for (const point of [clearancePoint(request.start, request.startExit, Math.max(clearance, request.startStubLength ?? 0)),
      clearancePoint(request.end, request.endExit, Math.max(clearance, request.endStubLength ?? 0))]) {
      xValues.push(point.x);
      yValues.push(point.y);
    }
  }
  for (const x of input.lanes?.xs ?? []) xValues.push(x);
  for (const y of input.lanes?.ys ?? []) yValues.push(y);
  // One grid line per allocated tray track: a gated route turns on lines of its own.
  for (const request of requests) {
    for (const gate of request.gates ?? []) (gate.horizontal ? yValues : xValues).push(gate.track);
  }
  // The two edges of every closed strip: a route may run ON the edge, never inside.
  const noTravelPad = input.noTravelClearance ?? clearance;
  const closedH = input.noTravel?.horizontal ?? [];
  const closedV = input.noTravel?.vertical ?? [];
  for (const strip of closedH) yValues.push(strip.y - noTravelPad, strip.y + strip.height + noTravelPad);
  for (const strip of closedV) xValues.push(strip.x - noTravelPad, strip.x + strip.width + noTravelPad);
  // One grid line per corridor track, so an inter-layer route has a line of its
  // own between two frames instead of the clearance line that hugs a frame edge.
  for (const corridor of (input.layerStack?.groups ?? []).flatMap((group) => group.corridors)) {
    if (corridor.horizontal) yValues.push(...corridor.tracks);
    else xValues.push(...corridor.tracks);
  }
  const xs = [...new Set(xValues)].sort((a, b) => a - b);
  const ys = [...new Set(yValues)].sort((a, b) => a - b);
  const nx = xs.length;
  const ny = ys.length;
  const { trialBudget } = input;
  if (trialBudget !== undefined) {
    const cells = nx * ny * requests.length;
    if (cells > trialBudget.remainingCells) {
      trialBudget.remainingCells = 0;
      return { routes: new Map(), obstructed: requests.map(request => request.id), escaped: [], gated: [] };
    }
    trialBudget.remainingCells -= cells;
  }
  const xIndex = new Map(xs.map((value, index) => [value, index]));
  const yIndex = new Map(ys.map((value, index) => [value, index]));
  const repairMemo = input.requireComplete || input.reservedPairRoutes !== undefined ? undefined : input.repairMemo;
  const gridKey = repairMemo === undefined ? undefined : JSON.stringify([xs, ys]);
  let grid = gridKey === undefined ? undefined : repairMemo!.grids.get(gridKey);
  if (gridKey !== undefined && grid === undefined) {
    grid = { searches: new Map(), masks: new Map() };
    if (repairMemo!.grids.size >= 4) {
      repairMemo!.grids.delete(repairMemo!.grids.keys().next().value!);
    }
    repairMemo!.grids.set(gridKey, grid);
  }
  const searches = grid?.searches;

  // Coverage of every grid unit by obstacle interiors, by 2D difference arrays.
  const obstacles: Obstacle[] = grown.map((box) => ({
    id: box.id,
    iL: xIndex.get(box.left)!,
    iR: xIndex.get(box.right)!,
    jT: yIndex.get(box.top)!,
    jB: yIndex.get(box.bottom)!,
  }));
  const stride = nx + 1;
  const diffH = new Int32Array((nx + 1) * (ny + 1));
  const diffV = new Int32Array((nx + 1) * (ny + 1));
  const addRange = (diff: Int32Array, i0: number, i1: number, j0: number, j1: number) => {
    if (i0 > i1 || j0 > j1) return;
    diff[j0 * stride + i0]! += 1;
    diff[j0 * stride + i1 + 1]! -= 1;
    diff[(j1 + 1) * stride + i0]! -= 1;
    diff[(j1 + 1) * stride + i1 + 1]! += 1;
  };
  for (const o of obstacles) {
    addRange(diffH, o.iL, o.iR - 1, o.jT + 1, o.jB - 1);
    addRange(diffV, o.iL + 1, o.iR - 1, o.jT, o.jB - 1);
  }
  const coverH = new Int32Array(nx * ny);
  const coverV = new Int32Array(nx * ny);
  for (let j = 0; j < ny; j += 1) {
    let rowH = 0;
    let rowV = 0;
    for (let i = 0; i < nx; i += 1) {
      rowH += diffH[j * stride + i]!;
      rowV += diffV[j * stride + i]!;
      const above = j > 0 ? 1 : 0;
      coverH[j * nx + i] = rowH + (above ? coverH[(j - 1) * nx + i]! : 0);
      coverV[j * nx + i] = rowV + (above ? coverV[(j - 1) * nx + i]! : 0);
    }
  }
  // The running sums above accumulate row prefix sums over a column prefix:
  // standard 2D prefix of a difference array.
  // A closed strip covers the units that run ALONG it only: the units that cross it stay free.
  if (closedH.length > 0 || closedV.length > 0) {
    const firstAbove = (values: readonly number[], target: number): number => {
      let lo = 0;
      let hi = values.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (values[mid]! <= target + SPACING_EPS) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };
    for (const strip of closedH) {
      const top = strip.y - noTravelPad;
      const bottom = strip.y + strip.height + noTravelPad;
      for (let j = firstAbove(ys, top); j < ny && ys[j]! < bottom - SPACING_EPS; j += 1) {
        for (let i = Math.max(0, firstAbove(xs, strip.x) - 1); i < nx - 1 && xs[i]! < strip.x + strip.width - SPACING_EPS; i += 1) {
          if (xs[i + 1]! > strip.x + SPACING_EPS) coverH[j * nx + i]! += 1;
        }
      }
    }
    for (const strip of closedV) {
      const left = strip.x - noTravelPad;
      const right = strip.x + strip.width + noTravelPad;
      for (let i = firstAbove(xs, left); i < nx && xs[i]! < right - SPACING_EPS; i += 1) {
        for (let j = Math.max(0, firstAbove(ys, strip.y) - 1); j < ny - 1 && ys[j]! < strip.y + strip.height - SPACING_EPS; j += 1) {
          if (ys[j + 1]! > strip.y + SPACING_EPS) coverV[j * nx + i]! += 1;
        }
      }
    }
  }

  const coversH = (o: Obstacle, i: number, j: number) => i >= o.iL && i <= o.iR - 1 && j > o.jT && j < o.jB;
  const coversV = (o: Obstacle, i: number, j: number) => i > o.iL && i < o.iR && j >= o.jT && j <= o.jB - 1;

  const nPoints = nx * ny;
  const nStates = nPoints * 4;
  // Lexicographic `g`: bend count first, weighted length next. No finite bend
  // coefficient is used (429c92a2).
  const gBends = new Int32Array(nStates);
  const gLen = new Float64Array(nStates);
  // Start of the current straight run, as grid indices: the last bend point,
  // or the start clearance point while the run has not bent yet. Used to check
  // the whole simplified segment — not just the new unit — against earlier
  // same-pair routes, so a crossing at a collinear joint (interior to the
  // simplified segment, endpoint of its units) is still forbidden.
  const runSI = new Int32Array(nStates);
  const runSJ = new Int32Array(nStates);
  const stamp = new Int32Array(nStates);
  const closed = new Int32Array(nStates);
  const parent = new Int32Array(nStates);
  // Integer pair ids intern `pairKey` strings once per direction: occupancy
  // equality is by id, never by string compare on the hot path. The mapping
  // is a bijection, so the exact sharing/penalty semantics are unchanged.
  // The primary store is an `Int32Array(2·nx·ny)` holding `firstPairId + 1`
  // (0 when empty); a `Map` keeps only the extra pair ids of units used by
  // more than one pair. Grid, costs and comparator are unchanged.
  const pairIds = new Map<string, number>();
  const firstUser = new Int32Array(2 * nx * ny);
  const extraUsers = new Map<number, number[]>();
  const isOccupied = (unit: number): boolean => firstUser[unit]! !== 0;
  const isUsedBy = (unit: number, pid: number): boolean => {
    const first = firstUser[unit]!;
    if (first === 0) return false;
    if (first === pid + 1) return true;
    const extra = extraUsers.get(unit);
    return extra !== undefined && extra.includes(pid);
  };
  const addUser = (unit: number, pid: number): void => {
    const first = firstUser[unit]!;
    if (first === 0) {
      firstUser[unit] = pid + 1;
      return;
    }
    if (first === pid + 1) return;
    const extra = extraUsers.get(unit);
    if (extra === undefined) extraUsers.set(unit, [pid]);
    else if (!extra.includes(pid)) extra.push(pid);
  };
  // Fans: `unitFan` holds `fan id + 1` while every user of the unit belongs to that one fan, and
  // -1 as soon as a relation of another fan, or of no fan, uses it. Allocated only when a request
  // names a fan: a layout without fans pays nothing.
  const fanIds = new Map<string, number>();
  for (const request of requests) {
    if (request.fan !== undefined && !fanIds.has(request.fan)) fanIds.set(request.fan, fanIds.size);
  }
  const unitFan = fanIds.size > 0 ? new Int32Array(2 * nx * ny) : undefined;
  const markFan = (unit: number, fan: number): void => {
    if (unitFan === undefined) return;
    const current = unitFan[unit]!;
    unitFan[unit] = current === 0 ? fan + 1 : current === fan + 1 ? current : -1;
  };
  // Reserve every grid unit of an orthogonal grid path (consecutive points
  // share an `x` or a `y`): the fallback elbow's units, like a searched
  // route's, penalise later pairs.
  const reserveGridPath = (points: readonly Vec2[], pid: number, fan: number = -1): void => {
    for (let k = 1; k < points.length; k += 1) {
      const a = points[k - 1]!;
      const b = points[k]!;
      const ai = xIndex.get(a.x);
      const aj = yIndex.get(a.y);
      const bi = xIndex.get(b.x);
      const bj = yIndex.get(b.y);
      if (ai === undefined || aj === undefined || bi === undefined || bj === undefined) continue;
      if (aj === bj) {
        const lo = Math.min(ai, bi);
        const hi = Math.max(ai, bi);
        for (let u = lo; u < hi; u += 1) { addUser((aj * nx + u) * 2, pid); markFan((aj * nx + u) * 2, fan); }
      } else if (ai === bi) {
        const lo = Math.min(aj, bj);
        const hi = Math.max(aj, bj);
        for (let u = lo; u < hi; u += 1) { addUser((u * nx + ai) * 2 + 1, pid); markFan((u * nx + ai) * 2 + 1, fan); }
      }
    }
  };
  // Full simplified routes per unordered pair, dock to dock, joins included:
  // the L-R9 bans (shared segment, transversal crossing) are enforced against
  // these, and reserved through them.
  const pairFull = new Map([...(input.reservedPairRoutes ?? [])].map(([pair, routes]) => [pair, [...routes]]));
  // Cross-pair spacing state (active only when `useSpacing` is true).
  const fixedH: { readonly y: number; readonly lo: number; readonly hi: number; readonly fan: number }[] = [];
  const fixedV: { readonly x: number; readonly lo: number; readonly hi: number; readonly fan: number }[] = [];
  const fixedElbows: (Vec2 & { readonly fan: number })[] = [];
  const recordFixedRoute = (full: readonly Vec2[], fan: number = -1): void => {
    if (!useSpacing) return;
    for (let k = 1; k < full.length; k += 1) {
      const a = full[k - 1]!;
      const b = full[k]!;
      if (Math.abs(a.y - b.y) <= SPACING_EPS && Math.abs(a.x - b.x) > SPACING_EPS) {
        fixedH.push({ y: (a.y + b.y) / 2, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x), fan });
      } else if (Math.abs(a.x - b.x) <= SPACING_EPS && Math.abs(a.y - b.y) > SPACING_EPS) {
        fixedV.push({ x: (a.x + b.x) / 2, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y), fan });
      }
    }
    for (let k = 1; k + 1 < full.length; k += 1) {
      fixedElbows.push({ x: full[k]!.x, y: full[k]!.y, fan });
    }
  };
  for (const reserved of input.reservedRoutes ?? []) {
    recordFixedRoute(reserved);
  }
  let generation = 0;
  const heap = new LexHeap();

  const routes = new Map<RelationRef, readonly Vec2[]>();
  const obstructed: RelationRef[] = [];
  const escaped: RelationRef[] = [];
  const gated: RelationRef[] = [];

  const elbowFor = (startPoint: Vec2, endPoint: Vec2, startExit: Vec2): Vec2[] => {
    if (startPoint.x === endPoint.x || startPoint.y === endPoint.y) return [];
    return startExit.x !== 0 ? [{ x: endPoint.x, y: startPoint.y }] : [{ x: startPoint.x, y: endPoint.y }];
  };
  // MAJ-2: blind single-elbow fallback sliced through cards. Test both elbow
  // orientations and outer-perimeter 2-bend detours against the raw
  // (uninflated) obstacle rectangles before falling back.
  const rawRects: Rect[] = [...rects.values(), ...(input.barriers ?? []), ...(input.layerStack?.labels ?? [])];
  const throughRaw = (a: Vec2, b: Vec2): number => {
    let hits = 0;
    for (const rect of rawRects) {
      const left = rect.x;
      const right = rect.x + rect.width;
      const top = rect.y;
      const bottom = rect.y + rect.height;
      if (a.y === b.y) {
        if (a.y > top && a.y < bottom && Math.max(Math.min(a.x, b.x), left) < Math.min(Math.max(a.x, b.x), right)) hits += 1;
      } else if (a.x === b.x) {
        if (a.x > left && a.x < right && Math.max(Math.min(a.y, b.y), top) < Math.min(Math.max(a.y, b.y), bottom)) hits += 1;
      }
    }
    return hits;
  };
  const crossingsOf = (points: readonly Vec2[]): number => {
    let total = 0;
    for (let i = 1; i < points.length; i += 1) total += throughRaw(points[i - 1]!, points[i]!);
    return total;
  };
  const bestFallback = (start: Vec2, startPoint: Vec2, endPoint: Vec2, end: Vec2, startExit: Vec2): Vec2[] => {
    const candidates: Vec2[][] = [];
    if (startPoint.x !== endPoint.x && startPoint.y !== endPoint.y) {
      candidates.push([{ x: endPoint.x, y: startPoint.y }]);
      candidates.push([{ x: startPoint.x, y: endPoint.y }]);
    }
    // Outer-perimeter 2-bend detours round the whole obstacle field.
    if (rawRects.length > 0) {
      const minX = Math.min(...rawRects.map((r) => r.x)) - clearance - 4;
      const maxX = Math.max(...rawRects.map((r) => r.x + r.width)) + clearance + 4;
      const minY = Math.min(...rawRects.map((r) => r.y)) - clearance - 4;
      const maxY = Math.max(...rawRects.map((r) => r.y + r.height)) + clearance + 4;
      candidates.push([
        { x: startPoint.x, y: minY },
        { x: endPoint.x, y: minY },
      ]);
      candidates.push([
        { x: startPoint.x, y: maxY },
        { x: endPoint.x, y: maxY },
      ]);
      candidates.push([
        { x: minX, y: startPoint.y },
        { x: minX, y: endPoint.y },
      ]);
      candidates.push([
        { x: maxX, y: startPoint.y },
        { x: maxX, y: endPoint.y },
      ]);
    }
    let best: Vec2[] = elbowFor(startPoint, endPoint, startExit);
    let bestScore = Number.POSITIVE_INFINITY;
    for (const elbow of candidates) {
      const full = simplifyRoute([start, startPoint, ...elbow, endPoint, end]);
      const score = crossingsOf(full);
      if (score < bestScore) {
        bestScore = score;
        best = elbow;
        if (score === 0) break;
      }
    }
    return best;
  };

  const priority = input.priority;
  const orderedRequests = permuteFlowRuns(
    [...requests].sort((a, b) => {
      // A gated request owns its tracks: it is drawn before any request that has to search.
      const aGated = a.gates !== undefined ? 0 : 1;
      const bGated = b.gates !== undefined ? 0 : 1;
      if (aGated !== bGated) return aGated - bGated;
      if (useSpacing) {
        if (priority !== undefined) {
          const aPri = priority.has(a.id) ? 0 : 1;
          const bPri = priority.has(b.id) ? 0 : 1;
          if (aPri !== bPri) return aPri - bPri;
        }
        const aInternal = a.within !== undefined ? 0 : 1;
        const bInternal = b.within !== undefined ? 0 : 1;
        if (aInternal !== bInternal) return aInternal - bInternal;
        const aDist = Math.abs(a.start.x - a.end.x) + Math.abs(a.start.y - a.end.y);
        const bDist = Math.abs(b.start.x - b.end.x) + Math.abs(b.start.y - b.end.y);
        if (Math.abs(aDist - bDist) > SPACING_EPS) return aDist - bDist;
      }
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    }),
    (request) => request.flowRun,
    (request) => request.flowRank!,
  );
  // Precompute fixed dock stubs for every request so earlier routes never walk
  // across or drop elbows onto a later request's already-fixed dock exit.
  const samePoint = (a: Vec2, b: Vec2): boolean =>
    Math.abs(a.x - b.x) <= SPACING_EPS && Math.abs(a.y - b.y) <= SPACING_EPS;
  const dockStubs = orderedRequests.map((req) => {
    const sp = clearancePoint(req.start, req.startExit, Math.max(clearance, req.startStubLength ?? 0));
    const ep = clearancePoint(req.end, req.endExit, Math.max(clearance, req.endStubLength ?? 0));
    return { start: req.start, startPoint: sp, end: req.end, endPoint: ep };
  });
  const stubKeys = searches === undefined ? [] : dockStubs.map((stub) => JSON.stringify(stub));
  let prefix = "";
  const sharedBlockedElbow = useSpacing ? new Uint8Array(nx * ny) : undefined;
  const sharedStrictH = useSpacing ? new Uint8Array(nx * ny) : undefined;
  const sharedStrictV = useSpacing ? new Uint8Array(nx * ny) : undefined;
  const lowerBound = (arr: readonly number[], target: number): number => {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (arr[mid]! < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  for (let reqIndex = 0; reqIndex < orderedRequests.length; reqIndex += 1) {
    const request = orderedRequests[reqIndex]!;
    let goalParent = -1;
    let pairId = pairIds.get(request.pairKey);
    if (pairId === undefined) {
      pairId = pairIds.size;
      pairIds.set(request.pairKey, pairId);
    }
    const pid = pairId;
    const fan = request.fan === undefined ? -1 : fanIds.get(request.fan)!;
    /** True when every relation that drew `unit` belongs to this request's fan: its trunk. */
    const isTrunk = (unit: number): boolean => fan >= 0 && unitFan![unit] === fan + 1;
    const earlier: readonly (readonly Vec2[])[] = pairFull.get(request.pairKey) ?? [];
    const hasSamePair = earlier.length > 0;
    const startPoint = dockStubs[reqIndex]!.startPoint;
    const endPoint = dockStubs[reqIndex]!.endPoint;
    const passableKey = JSON.stringify([[...request.passable].sort(), request.envelope ?? null]);
    // The ordered prefix determines the occupied units, pair routes and fixed
    // bends. Remaining stubs only mark coverage, so their order is immaterial.
    const searchKey = searches === undefined ? undefined : JSON.stringify([
      { ...request, passable: passableKey },
      prefix,
      stubKeys.slice(reqIndex + 1).sort(),
    ]);
    const accept = (result: RouteSearchResult) => {
      if (result.escaped) escaped.push(request.id);
      if (result.gated === true) gated.push(request.id);
      if (result.fallback !== undefined) {
        obstructed.push(request.id);
        reserveGridPath(result.fallback, pid, fan);
      }
      for (const unit of result.units) { addUser(unit, pid); markFan(unit, fan); }
      routes.set(request.id, result.points);
      const list = pairFull.get(request.pairKey) ?? [];
      list.push(result.points);
      pairFull.set(request.pairKey, list);
      recordFixedRoute(result.points, fan);
      if (searches !== undefined) prefix += `/${result.index}`;
    };
    const remember = (points: readonly Vec2[], units: readonly number[], escaped: boolean, fallback?: readonly Vec2[], onGates?: boolean) => {
      const result = {
        points, units, escaped, index: repairMemo === undefined ? 0 : repairMemo.nextIndex++,
        ...(fallback === undefined ? {} : { fallback }),
        ...(onGates === true ? { gated: true } : {}),
      };
      if (searchKey !== undefined) {
        if (searches!.size >= 256) searches!.delete(searches!.keys().next().value!);
        searches!.set(searchKey, result);
      }
      accept(result);
    };
    const memoHit = searchKey === undefined ? undefined : searches!.get(searchKey);
    if (memoHit !== undefined) {
      accept(memoHit);
      continue;
    }
    // Precompute O(1) grid-unit strict-spacing masks once per request,
    // combining already-routed segments/elbows with remaining requests' fixed dock stubs.
    let nearH: ({ readonly y: number; readonly lo: number; readonly hi: number }[])[] | undefined;
    let nearV: ({ readonly x: number; readonly lo: number; readonly hi: number }[])[] | undefined;
    let blockedElbow: Uint8Array | undefined;
    let strictUnitH: Uint8Array | undefined;
    let strictUnitV: Uint8Array | undefined;
    const futurePointH: { readonly y: number; readonly x: number }[] = [];
    const futurePointV: { readonly x: number; readonly y: number }[] = [];
    if (useSpacing) {
      const futureH: { readonly y: number; readonly lo: number; readonly hi: number }[] = [];
      const futureV: { readonly x: number; readonly lo: number; readonly hi: number }[] = [];
      const futureClearancePts: Vec2[] = [];
      const pushStub = (dock: Vec2, cp: Vec2) => {
        // Skip stubs sharing the exact same port point as the current request.
        if (samePoint(dock, request.start) || samePoint(dock, request.end)) return;
        if (Math.abs(dock.y - cp.y) <= SPACING_EPS && Math.abs(dock.x - cp.x) > SPACING_EPS) {
          futureH.push({ y: (dock.y + cp.y) / 2, lo: Math.min(dock.x, cp.x), hi: Math.max(dock.x, cp.x) });
          futurePointV.push({ x: cp.x, y: cp.y });
        } else if (Math.abs(dock.x - cp.x) <= SPACING_EPS && Math.abs(dock.y - cp.y) > SPACING_EPS) {
          futureV.push({ x: (dock.x + cp.x) / 2, lo: Math.min(dock.y, cp.y), hi: Math.max(dock.y, cp.y) });
          futurePointH.push({ y: cp.y, x: cp.x });
        }
        futureClearancePts.push(cp);
      };
      for (let otherIdx = reqIndex + 1; otherIdx < dockStubs.length; otherIdx += 1) {
        const stub = dockStubs[otherIdx]!;
        pushStub(stub.start, stub.startPoint);
        pushStub(stub.end, stub.endPoint);
      }
      // The request's own fan is its trunk, not a neighbour to keep clear of.
      const foreignH = fan < 0 ? fixedH : fixedH.filter((segment) => segment.fan !== fan);
      const foreignV = fan < 0 ? fixedV : fixedV.filter((segment) => segment.fan !== fan);
      const foreignElbows = fan < 0 ? fixedElbows : fixedElbows.filter((elbow) => elbow.fan !== fan);
      const allH = futureH.length > 0 ? [...foreignH, ...futureH] : foreignH;
      const allV = futureV.length > 0 ? [...foreignV, ...futureV] : foreignV;
      const allElbows = futureClearancePts.length > 0 ? [...foreignElbows, ...futureClearancePts] : foreignElbows;
      if (allH.length > 0 || allV.length > 0 || allElbows.length > 0) {
        const r = routeSpacing - SPACING_EPS;
        nearH = Array.from({ length: ny }, () => []);
        strictUnitH = sharedStrictH!;
        strictUnitH.fill(0);
        for (const seg of allH) {
          const iLo = Math.max(0, lowerBound(xs, seg.lo + SPACING_EPS) - 1);
          for (let j = lowerBound(ys, seg.y - r); j < ny && ys[j]! < seg.y + r; j += 1) {
            nearH[j]!.push(seg);
            const rowOff = j * nx;
            for (let ui = iLo; ui < nx - 1 && xs[ui]! < seg.hi - SPACING_EPS; ui += 1) {
              if (xs[ui + 1]! > seg.lo + SPACING_EPS) strictUnitH[rowOff + ui] = 1;
            }
          }
        }
        for (const pt of futurePointH) {
          const j = yIndex.get(pt.y);
          if (j === undefined) continue;
          const rowOff = j * nx;
          const iStart = Math.max(0, lowerBound(xs, pt.x - SPACING_EPS) - 1);
          for (let ui = iStart; ui < nx - 1 && xs[ui]! <= pt.x + SPACING_EPS; ui += 1) {
            if (xs[ui + 1]! >= pt.x - SPACING_EPS) strictUnitH[rowOff + ui] = 1;
          }
        }
        nearV = Array.from({ length: nx }, () => []);
        strictUnitV = sharedStrictV!;
        strictUnitV.fill(0);
        for (const seg of allV) {
          const jLo = Math.max(0, lowerBound(ys, seg.lo + SPACING_EPS) - 1);
          for (let i = lowerBound(xs, seg.x - r); i < nx && xs[i]! < seg.x + r; i += 1) {
            nearV[i]!.push(seg);
            for (let uj = jLo; uj < ny - 1 && ys[uj]! < seg.hi - SPACING_EPS; uj += 1) {
              if (ys[uj + 1]! > seg.lo + SPACING_EPS) strictUnitV[uj * nx + i] = 1;
            }
          }
        }
        for (const pt of futurePointV) {
          const i = xIndex.get(pt.x);
          if (i === undefined) continue;
          const jStart = Math.max(0, lowerBound(ys, pt.y - SPACING_EPS) - 1);
          for (let uj = jStart; uj < ny - 1 && ys[uj]! <= pt.y + SPACING_EPS; uj += 1) {
            if (ys[uj + 1]! >= pt.y - SPACING_EPS) strictUnitV[uj * nx + i] = 1;
          }
        }
        blockedElbow = sharedBlockedElbow!;
        blockedElbow.fill(0);
        if (allElbows.length > 0) {
          const r2 = r * r;
          for (const e of allElbows) {
            const jStart = lowerBound(ys, e.y - r);
            const iStart = lowerBound(xs, e.x - r);
            for (let j = jStart; j < ny && ys[j]! < e.y + r; j += 1) {
              const dy = ys[j]! - e.y;
              const dy2 = dy * dy;
              const rowOff = j * nx;
              for (let i = iStart; i < nx && xs[i]! < e.x + r; i += 1) {
                const dx = xs[i]! - e.x;
                if (dx * dx + dy2 < r2) blockedElbow[rowOff + i] = 1;
              }
            }
          }
        }
      }
    }
    const violatesFixedH = (j: number, xA: number, xB: number): boolean => {
      const list = nearH?.[j];
      const lo = Math.min(xA, xB);
      const hi = Math.max(xA, xB);
      if (hi - lo <= SPACING_EPS) return false;
      if (list !== undefined) {
        for (const seg of list) {
          if (Math.min(hi, seg.hi) - Math.max(lo, seg.lo) > SPACING_EPS) return true;
        }
      }
      const y = ys[j]!;
      for (const pt of futurePointH) {
        if (Math.abs(y - pt.y) <= SPACING_EPS && pt.x >= lo - SPACING_EPS && pt.x <= hi + SPACING_EPS) {
          return true;
        }
      }
      return false;
    };
    const violatesFixedV = (i: number, yA: number, yB: number): boolean => {
      const list = nearV?.[i];
      const lo = Math.min(yA, yB);
      const hi = Math.max(yA, yB);
      if (hi - lo <= SPACING_EPS) return false;
      if (list !== undefined) {
        for (const seg of list) {
          if (Math.min(hi, seg.hi) - Math.max(lo, seg.lo) > SPACING_EPS) return true;
        }
      }
      const x = xs[i]!;
      for (const pt of futurePointV) {
        if (Math.abs(x - pt.x) <= SPACING_EPS && pt.y >= lo - SPACING_EPS && pt.y <= hi + SPACING_EPS) {
          return true;
        }
      }
      return false;
    };
    const violatesFixedSegment = (a: Vec2, b: Vec2): boolean => {
      if (Math.abs(a.y - b.y) <= SPACING_EPS) {
        const j = yIndex.get(a.y);
        if (j !== undefined) return violatesFixedH(j, a.x, b.x);
        const lo = Math.min(a.x, b.x);
        const hi = Math.max(a.x, b.x);
        return hi - lo > SPACING_EPS && fixedH.some((seg) => (fan < 0 || seg.fan !== fan) && Math.abs(seg.y - a.y) < routeSpacing - SPACING_EPS && Math.min(hi, seg.hi) - Math.max(lo, seg.lo) > SPACING_EPS);
      }
      if (Math.abs(a.x - b.x) <= SPACING_EPS) {
        const i = xIndex.get(a.x);
        if (i !== undefined) return violatesFixedV(i, a.y, b.y);
        const lo = Math.min(a.y, b.y);
        const hi = Math.max(a.y, b.y);
        return hi - lo > SPACING_EPS && fixedV.some((seg) => (fan < 0 || seg.fan !== fan) && Math.abs(seg.x - a.x) < routeSpacing - SPACING_EPS && Math.min(hi, seg.hi) - Math.max(lo, seg.lo) > SPACING_EPS);
      }
      return false;
    };
    const overlapsAnyFixedSegment = (a: Vec2, b: Vec2): boolean => {
      if (Math.abs(a.y - b.y) <= SPACING_EPS) {
        const lo = Math.min(a.x, b.x);
        const hi = Math.max(a.x, b.x);
        if (hi - lo <= SPACING_EPS) return false;
        const j = yIndex.get(a.y);
        const list = j !== undefined ? nearH?.[j] : fixedH;
        return list !== undefined && list.some((seg) => (fan < 0 || (seg as { fan?: number }).fan !== fan) && Math.abs(seg.y - a.y) <= SPACING_EPS && Math.min(hi, seg.hi) - Math.max(lo, seg.lo) > SPACING_EPS);
      }
      if (Math.abs(a.x - b.x) <= SPACING_EPS) {
        const lo = Math.min(a.y, b.y);
        const hi = Math.max(a.y, b.y);
        if (hi - lo <= SPACING_EPS) return false;
        const i = xIndex.get(a.x);
        const list = i !== undefined ? nearV?.[i] : fixedV;
        return list !== undefined && list.some((seg) => (fan < 0 || (seg as { fan?: number }).fan !== fan) && Math.abs(seg.x - a.x) <= SPACING_EPS && Math.min(hi, seg.hi) - Math.max(lo, seg.lo) > SPACING_EPS);
      }
      return false;
    };
    // Search tiers (DE-2 + BF-3):
    // 1. Strict route spacing inside `within` (no cross-pair overlap, 15px border clearance).
    // 2. Relaxed spacing inside `within` while still forbidding cross-pair collinear overlap
    //    (keeping containment intact; deterministic repair reorders/re-docks if any conflict remains).
    // 3. Inside `within` allowing cross-pair overlap (still forbidding same-pair overlap/crossing).
    // 4. Only when `within` admits no obstacle-free route at all, fall back to unclamped tiers.
    interface SearchTier {
      readonly clamp: Rect | undefined;
      readonly strictSpacing: boolean;
      readonly allowCrossPairOverlap: boolean;
    }
    const tiers: SearchTier[] = [];
    if (useSpacing) {
      const hasOtherGeometry = nearH !== undefined && crowding === 0;
      if (request.within !== undefined) {
        if (hasOtherGeometry) {
          tiers.push({ clamp: request.within, strictSpacing: true, allowCrossPairOverlap: false });
        }
        tiers.push({ clamp: request.within, strictSpacing: false, allowCrossPairOverlap: false });
        tiers.push({ clamp: request.within, strictSpacing: false, allowCrossPairOverlap: true });
        if (!input.requireComplete) {
          if (hasOtherGeometry) {
            tiers.push({ clamp: undefined, strictSpacing: true, allowCrossPairOverlap: false });
          }
          tiers.push({ clamp: undefined, strictSpacing: false, allowCrossPairOverlap: false });
          tiers.push({ clamp: undefined, strictSpacing: false, allowCrossPairOverlap: true });
        }
      } else {
        if (hasOtherGeometry) {
          tiers.push({ clamp: undefined, strictSpacing: true, allowCrossPairOverlap: false });
        }
        tiers.push({ clamp: undefined, strictSpacing: false, allowCrossPairOverlap: false });
        tiers.push({ clamp: undefined, strictSpacing: false, allowCrossPairOverlap: true });
      }
    } else if (request.within !== undefined) {
      tiers.push({ clamp: request.within, strictSpacing: false, allowCrossPairOverlap: true });
      if (!input.requireComplete) tiers.push({ clamp: undefined, strictSpacing: false, allowCrossPairOverlap: true });
    } else {
      tiers.push({ clamp: undefined, strictSpacing: false, allowCrossPairOverlap: true });
    }
    let terminalObstructed = false;
    let winningClamp: Rect | undefined = request.within;
    const envelope = request.envelope;
    const excluded = obstacles.filter((o) => request.passable.has(o.id));
    const excludedEmpty = excluded.length === 0;
    const passableRects: Rect[] = useSpacing
      ? excluded.map((o) => rects.get(o.id)).filter((r): r is Rect => r !== undefined)
      : [];
    const passWallRow = passableRects.length > 0 ? new Uint8Array(ny) : undefined;
    const passWallCol = passableRects.length > 0 ? new Uint8Array(nx) : undefined;
    if (passWallRow !== undefined && passWallCol !== undefined) {
      const c = clearance - SPACING_EPS;
      for (const r of passableRects) {
        for (const wy of [r.y, r.y + r.height]) {
          for (let j = lowerBound(ys, wy - c); j < ny && ys[j]! < wy + c; j += 1) passWallRow[j] = 1;
        }
        for (const wx of [r.x, r.x + r.width]) {
          for (let i = lowerBound(xs, wx - c); i < nx && xs[i]! < wx + c; i += 1) passWallCol[i] = 1;
        }
      }
    }
    // Obstacle and wall coverage depends on the grid and passable boxes, not
    // on the repair order or the current search tier. Cache units lazily.
    let mask = grid?.masks.get(passableKey);
    if (!excludedEmpty && mask === undefined && nPoints <= 200_000) {
      mask = { horizontal: new Uint8Array(nPoints), vertical: new Uint8Array(nPoints) };
      if (grid !== undefined) {
        if (grid.masks.size >= 4) grid.masks.delete(grid.masks.keys().next().value!);
        grid.masks.set(passableKey, mask);
      }
    }
    const passableWallBlockedH = (ui: number, j: number): boolean => {
      if (passWallRow![j] === 0) return false;
      const y = ys[j]!;
      const xLo = xs[ui]!;
      const xHi = xs[ui + 1]!;
      for (const r of passableRects) {
        if (xHi <= r.x - clearance + SPACING_EPS || xLo >= r.x + r.width + clearance - SPACING_EPS) continue;
        if (Math.abs(y - r.y) < clearance - SPACING_EPS || Math.abs(y - (r.y + r.height)) < clearance - SPACING_EPS) {
          return true;
        }
      }
      return false;
    };
    const passableWallBlockedV = (i: number, uj: number): boolean => {
      if (passWallCol![i] === 0) return false;
      const x = xs[i]!;
      const yLo = ys[uj]!;
      const yHi = ys[uj + 1]!;
      for (const r of passableRects) {
        if (yHi <= r.y - clearance + SPACING_EPS || yLo >= r.y + r.height + clearance - SPACING_EPS) continue;
        if (Math.abs(x - r.x) < clearance - SPACING_EPS || Math.abs(x - (r.x + r.width)) < clearance - SPACING_EPS) {
          return true;
        }
      }
      return false;
    };
    const startViolatesStrict = useSpacing && violatesFixedSegment(request.start, startPoint);
    const endViolatesStrict = useSpacing && violatesFixedSegment(endPoint, request.end);
    const blockedH = (i: number, j: number) => {
      const unit = j * nx + i;
      const known = mask?.horizontal[unit];
      if (known === 1 || known === 2) return known === 2;
      let count = coverH[unit]!;
      for (const o of excluded) if (coversH(o, i, j)) count -= 1;
      const blocked = count > 0 || outsideRow(ys[j]!, envelope) || (passableRects.length > 0 && passableWallBlockedH(i, j));
      if (mask !== undefined) mask.horizontal[unit] = blocked ? 2 : 1;
      return blocked;
    };
    const blockedV = (i: number, j: number) => {
      const unit = j * nx + i;
      const known = mask?.vertical[unit];
      if (known === 1 || known === 2) return known === 2;
      let count = coverV[unit]!;
      for (const o of excluded) if (coversV(o, i, j)) count -= 1;
      const blocked = count > 0 || outsideColumn(xs[i]!, envelope) || (passableRects.length > 0 && passableWallBlockedV(i, j));
      if (mask !== undefined) mask.vertical[unit] = blocked ? 2 : 1;
      return blocked;
    };
    const blockedHFast = (i: number, j: number) => coverH[j * nx + i]! > 0 || outsideRow(ys[j]!, envelope);
    const blockedVFast = (i: number, j: number) => coverV[j * nx + i]! > 0 || outsideColumn(xs[i]!, envelope);
    const isBlockedH = excludedEmpty ? blockedHFast : blockedH;
    const isBlockedV = excludedEmpty ? blockedVFast : blockedV;

    // Tier 0 — the tray tracks allocated to the request. The gates fix every turn, so there is
    // nothing to search: the walk is built, then checked unit by unit like any searched route
    // (obstacles, closed strips, envelope, same-pair bans) and refused when one of its units is
    // already drawn by a relation outside its fan — an allocated track is owned, never shared.
    if (request.gates !== undefined) {
      const walk = ((): { readonly corners: readonly Vec2[]; readonly units: readonly number[] } | undefined => {
        const corners: Vec2[] = [];
        let current = request.start;
        let horizontalRun = request.startExit.y === 0;
        for (const gate of request.gates) {
          if (gate.horizontal === horizontalRun) return undefined;
          current = horizontalRun ? { x: gate.track, y: current.y } : { x: current.x, y: gate.track };
          corners.push(current);
          horizontalRun = !horizontalRun;
        }
        if ((request.endExit.y === 0) === horizontalRun) {
          // The last run is the arrival run itself: it has to lie on the arrival line.
          if (Math.abs(horizontalRun ? current.y - request.end.y : current.x - request.end.x) > SPACING_EPS) return undefined;
        } else {
          current = horizontalRun ? { x: request.end.x, y: current.y } : { x: current.x, y: request.end.y };
          corners.push(current);
        }
        // Both end runs leave their card along its exit, at least as far as the clearance point.
        const first = corners[0] ?? request.end;
        const last = corners[corners.length - 1] ?? request.start;
        const startRun = (first.x - request.start.x) * request.startExit.x + (first.y - request.start.y) * request.startExit.y;
        const endRun = (last.x - request.end.x) * request.endExit.x + (last.y - request.end.y) * request.endExit.y;
        const startStub = Math.abs(startPoint.x - request.start.x) + Math.abs(startPoint.y - request.start.y);
        const endStub = Math.abs(endPoint.x - request.end.x) + Math.abs(endPoint.y - request.end.y);
        if (corners.length === 0) {
          if (startRun < startStub + endStub - SPACING_EPS || endRun < startStub + endStub - SPACING_EPS) return undefined;
        } else if (startRun < startStub - SPACING_EPS || endRun < endStub - SPACING_EPS) return undefined;
        for (let k = 1; k < corners.length; k += 1) {
          if (Math.abs(corners[k]!.x - corners[k - 1]!.x) + Math.abs(corners[k]!.y - corners[k - 1]!.y) <= SPACING_EPS) return undefined;
        }
        const full = [request.start, ...corners, request.end];
        if (hasSamePair) {
          for (let k = 1; k < full.length; k += 1) {
            if (sharesSamePair(full[k - 1]!, full[k]!, earlier) || crossesSamePair(full[k - 1]!, full[k]!, earlier)) return undefined;
          }
        }
        // The grid part runs between the two clearance points.
        const path = [startPoint, ...corners, endPoint];
        const units: number[] = [];
        for (let k = 1; k < path.length; k += 1) {
          const a = path[k - 1]!;
          const b = path[k]!;
          const ai = xIndex.get(a.x), aj = yIndex.get(a.y), bi = xIndex.get(b.x), bj = yIndex.get(b.y);
          if (ai === undefined || aj === undefined || bi === undefined || bj === undefined) return undefined;
          if (aj === bj) {
            for (let u = Math.min(ai, bi); u < Math.max(ai, bi); u += 1) {
              const unit = (aj * nx + u) * 2;
              if (isBlockedH(u, aj) || (isOccupied(unit) && !isTrunk(unit))) return undefined;
              units.push(unit);
            }
          } else if (ai === bi) {
            for (let u = Math.min(aj, bj); u < Math.max(aj, bj); u += 1) {
              const unit = (u * nx + ai) * 2 + 1;
              if (isBlockedV(ai, u) || (isOccupied(unit) && !isTrunk(unit))) return undefined;
              units.push(unit);
            }
          } else return undefined;
        }
        return { corners, units };
      })();
      if (walk !== undefined) {
        remember(simplifyRoute([request.start, ...walk.corners, request.end]), walk.units, false, undefined, true);
        continue;
      }
    }
    for (const tier of tiers) {
    if (goalParent >= 0 || terminalObstructed) break;
    const { clamp, strictSpacing, allowCrossPairOverlap } = tier;
    // O(1) feasibility pre-check for strictSpacing: if either fixed dock stub
    // already violates strict spacing with an existing route, no strict path can
    // close; skip straight to the next tier instead of exhausting A*.
    if (strictSpacing && (startViolatesStrict || endViolatesStrict)) continue;
    const insideClamp = (x: number, y: number): boolean =>
      clamp === undefined ||
      (x >= clamp.x && x <= clamp.x + clamp.width && y >= clamp.y && y <= clamp.y + clamp.height);
    if (!insideClamp(startPoint.x, startPoint.y) || !insideClamp(endPoint.x, endPoint.y)) continue;
    generation += 1;
    heap.clear();

    const si = xIndex.get(startPoint.x)!;
    const sj = yIndex.get(startPoint.y)!;
    const ti = xIndex.get(endPoint.x)!;
    const tj = yIndex.get(endPoint.y)!;
    const startHeading = headingOf(request.startExit);
    const arrival = headingOf({ x: -request.endExit.x, y: -request.endExit.y });
    if (strictSpacing && blockedElbow !== undefined && blockedElbow[tj * nx + ti] === 1 && !(si === ti && sj === tj && startHeading === arrival)) {
      // Turning at the target clearance point is forbidden; only a straight arrival
      // along `arrival` can close. Check if that single incoming unit is passable.
      const pi = ti - DX[arrival]!;
      const pj = tj - DY[arrival]!;
      let straightIncomingOk = pi >= 0 && pj >= 0 && pi < nx && pj < ny && insideClamp(xs[pi]!, ys[pj]!);
      if (straightIncomingOk) {
        if (arrival % 2 === 0) {
          const ui = Math.min(pi, ti);
          const u = (tj * nx + ui) * 2;
          if (isBlockedH(ui, tj) || (isOccupied(u) && !isTrunk(u)) || (strictUnitH !== undefined && strictUnitH[tj * nx + ui] === 1)) {
            straightIncomingOk = false;
          }
        } else {
          const uj = Math.min(pj, tj);
          const u = (uj * nx + ti) * 2 + 1;
          if (isBlockedV(ti, uj) || (isOccupied(u) && !isTrunk(u)) || (strictUnitV !== undefined && strictUnitV[uj * nx + ti] === 1)) {
            straightIncomingOk = false;
          }
        }
      }
      if (!straightIncomingOk) continue;
    }
    const goalState = nStates; // virtual

    // The two dock-to-clearance joins are fixed by docking: when either
    // already shares a segment with — or transversally crosses — an earlier
    // same-pair route, no admissible route remains for this relation.
    const terminalBlocked =
      hasSamePair &&
      (sharesSamePair(request.start, startPoint, earlier) ||
        crossesSamePair(request.start, startPoint, earlier) ||
        sharesSamePair(endPoint, request.end, earlier) ||
        crossesSamePair(endPoint, request.end, earlier));
    if (terminalBlocked) {
      terminalObstructed = true;
      break;
    }

    // Pair heuristic `(t, |dx| + |dy|)`: an admissible lower bound on each
    // component, since `m >= 1`.
    const heuristicB = (i: number, j: number, h: number): number =>
      bendUnit * turnsLowerBound(xs[i]!, ys[j]!, h, endPoint.x, endPoint.y, arrival);
    const unitCost = fan < 0 ? 1 : FAN_TRUNK_COST;
    const heuristicL = (i: number, j: number): number =>
      (Math.abs(endPoint.x - xs[i]!) + Math.abs(endPoint.y - ys[j]!)) * unitCost;

    const startState = (sj * nx + si) * 4 + startHeading;
    gBends[startState] = 0;
    gLen[startState] = 0;
    runSI[startState] = si;
    runSJ[startState] = sj;
    stamp[startState] = generation;
    parent[startState] = -1;
    heap.push(heuristicB(si, sj, startHeading), heuristicL(si, sj), startState);
    let goalBends = Number.POSITIVE_INFINITY;
    let goalLen = Number.POSITIVE_INFINITY;

    let pops = 0;
    while (heap.size > 0) {
      const state = heap.pop();
      if (state === goalState) break;
      if (closed[state] === generation) continue;
      closed[state] = generation;
      if (strictSpacing && ++pops > 24000) break;
      const h = state & 3;
      const point = state >> 2;
      const i = point % nx;
      const j = (point - i) / nx;
      const gb = gBends[state]!;
      const gl = gLen[state]!;
      if (i === ti && j === tj) {
        if ((h + 2) % 4 !== arrival) {
          let closeAllowed = true;
          if (strictSpacing) {
            if (h === arrival) {
              const straightStart = runSI[state]! === si && runSJ[state]! === sj && h === startHeading;
              const a1: Vec2 = straightStart ? request.start : { x: xs[runSI[state]!]!, y: ys[runSJ[state]!]! };
              if (violatesFixedSegment(a1, request.end)) closeAllowed = false;
            } else {
              if (blockedElbow !== undefined && blockedElbow[tj * nx + ti] === 1) closeAllowed = false;
              else if (violatesFixedSegment(endPoint, request.end)) closeAllowed = false;
              else if (si === ti && sj === tj && violatesFixedSegment(request.start, startPoint)) closeAllowed = false;
            }
          } else if (!allowCrossPairOverlap) {
            if (h === arrival) {
              const straightStart = runSI[state]! === si && runSJ[state]! === sj && h === startHeading;
              const a1: Vec2 = straightStart ? request.start : { x: xs[runSI[state]!]!, y: ys[runSJ[state]!]! };
              if (overlapsAnyFixedSegment(a1, request.end)) closeAllowed = false;
            } else if (overlapsAnyFixedSegment(endPoint, request.end)) {
              closeAllowed = false;
            }
          }
          // When the arrival is straight (`h === arrival`), `simplifyRoute`
          // merges the last grid run with the target dock-to-clearance join
          // (endPoint to dock, same line): the closing check runs on the
          // merged run-start-to-dock segment, so a crossing at the clearance
          // point is still forbidden (L-R9, joins included).
          if (!closeAllowed) {
            // Try another arrival heading or track.
          } else if (hasSamePair && h === arrival) {
            const a1: Vec2 = { x: xs[runSI[state]!]!, y: ys[runSJ[state]!]! };
            if (crossesSamePair(a1, request.end, earlier) || sharesSamePair(a1, request.end, earlier)) {
              // No closing via this straight arrival: another heading or a
              // longer run may still close admissibly.
            } else {
              const totalB = gb;
              const totalL = gl;
              // The virtual goal keeps the first parent achieving the
              // smallest closing pair on strict comparison.
              if (totalB < goalBends || (totalB === goalBends && totalL < goalLen)) {
                goalBends = totalB;
                goalLen = totalL;
                goalParent = state;
                heap.push(totalB, totalL, goalState);
              }
            }
          } else {
            const totalB = gb + (h === arrival ? 0 : bendUnit);
            const totalL = gl;
            if (totalB < goalBends || (totalB === goalBends && totalL < goalLen)) {
              goalBends = totalB;
              goalLen = totalL;
              goalParent = state;
              heap.push(totalB, totalL, goalState);
            }
          }
        }
      }
      const rsx = runSI[state]!;
      const rsy = runSJ[state]!;
      for (let nh = 0; nh < 4; nh += 1) {
        if (nh === (h + 2) % 4) continue;
        const ni = i + DX[nh]!;
        const nj = j + DY[nh]!;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
        if (clamp !== undefined && !insideClamp(xs[ni]!, ys[nj]!)) continue;
        let unit: number;
        let length: number;
        if (nh % 2 === 0) {
          const ui = Math.min(i, ni);
          if (isBlockedH(ui, j)) continue;
          unit = (j * nx + ui) * 2;
          length = xs[ui + 1]! - xs[ui]!;
        } else {
          const uj = Math.min(j, nj);
          if (isBlockedV(i, uj)) continue;
          unit = (uj * nx + i) * 2 + 1;
          length = ys[uj + 1]! - ys[uj]!;
        }
        const trunk = isTrunk(unit);
        const occupied = !trunk && isOccupied(unit);
        if (occupied && (!allowCrossPairOverlap || isUsedBy(unit, pid))) continue;
        if (trunk && isUsedBy(unit, pid)) continue;
        // The candidate's current straight run, from its last bend (or the
        // start clearance point) to the new point: the transversal and
        // terminal-sharing bans are checked on this whole simplified segment,
        // joins included via `earlier`, so a crossing at a collinear joint is
        // still caught. When the run starts at the start clearance point and
        // continues straight along the start exit, `simplifyRoute` merges the
        // dock-to-clearance join (dock to clearance, same line) into it: the
        // check then runs on the merged dock-to-new segment, so a crossing at
        // the clearance point — endpoint of the grid run, interior of the
        // merged full segment — is still forbidden (L-R9, joins included).
        let nrsx: number;
        let nrsy: number;
        if (nh === h) {
          nrsx = rsx;
          nrsy = rsy;
        } else {
          nrsx = i;
          nrsy = j;
        }
        if (strictSpacing) {
          if (nh !== h) {
            if (blockedElbow !== undefined && blockedElbow[j * nx + i] === 1) continue;
            if (i === si && j === sj && violatesFixedSegment(request.start, startPoint)) continue;
          }
          if (nh % 2 === 0) {
            if (strictUnitH !== undefined && strictUnitH[j * nx + Math.min(i, ni)] === 1) continue;
            if (i === si && j === sj && nh === startHeading && violatesFixedH(j, request.start.x, startPoint.x)) continue;
          } else {
            if (strictUnitV !== undefined && strictUnitV[Math.min(j, nj) * nx + i] === 1) continue;
            if (i === si && j === sj && nh === startHeading && violatesFixedV(i, request.start.y, startPoint.y)) continue;
          }
        } else if (!allowCrossPairOverlap) {
          if (i === si && j === sj && nh === startHeading && overlapsAnyFixedSegment(request.start, startPoint)) continue;
        }
        const crowded = crowding > 0 && !strictSpacing && !trunk && (nh % 2 === 0
          ? strictUnitH !== undefined && strictUnitH[j * nx + Math.min(i, ni)] === 1
          : strictUnitV !== undefined && strictUnitV[Math.min(j, nj) * nx + i] === 1);
        if (hasSamePair) {
          const straightStart = nrsx === si && nrsy === sj && nh === startHeading;
          const a1: Vec2 = straightStart ? request.start : { x: xs[nrsx]!, y: ys[nrsy]! };
          const a2: Vec2 = { x: xs[ni]!, y: ys[nj]! };
          if (crossesSamePair(a1, a2, earlier) || sharesSamePair(a1, a2, earlier)) continue;
        }
        const nb = gb + (nh === h ? 0 : bendUnit) + (crowded ? Math.round((length / crowding) * bendUnit) : 0);
        const hb = heuristicB(ni, nj, nh);
        if (strictSpacing && nb + hb > 12 * bendUnit) continue;
        const nl = gl + length * (trunk ? FAN_TRUNK_COST : occupied ? 1 + OVERLAP_PENALTY : 1);
        const next = (nj * nx + ni) * 4 + nh;
        if (stamp[next] === generation) {
          const rb = gBends[next]!;
          const rl = gLen[next]!;
          // Strictly smaller `(bends, weighted length)` only: on an exact
          // pair tie the first-recorded parent is kept — earliest popped
          // predecessor, neighbours east, south, west, north.
          if (nb > rb || (nb === rb && nl >= rl)) continue;
        }
        if (closed[next] === generation) continue;
        stamp[next] = generation;
        gBends[next] = nb;
        gLen[next] = nl;
        runSI[next] = nrsx;
        runSJ[next] = nrsy;
        parent[next] = state;
        heap.push(nb + hb, nl + heuristicL(ni, nj), next);
      }
    }

    if (goalParent >= 0) winningClamp = clamp;
    }

    const didEscape = goalParent >= 0 && winningClamp === undefined && request.within !== undefined;

    if (goalParent < 0) {
      // MAJ-2: retry with reduced 2 px inflation is covered by the outer-lane
      // grid (clearance-point lanes); here at least avoid raw interiors.
      if (input.requireComplete) {
        obstructed.push(request.id);
        return { routes, obstructed, escaped, gated };
      }
      const elbow = input.avoidFallbackInteriors === true
        ? bestFallback(request.start, startPoint, endPoint, request.end, request.startExit)
        : elbowFor(startPoint, endPoint, request.startExit);
      const full = simplifyRoute([request.start, startPoint, ...elbow, endPoint, request.end]);
      remember(full, [], didEscape, [startPoint, ...elbow, endPoint]);
      continue;
    }

    const chain: number[] = [];
    for (let state = goalParent; state >= 0; state = parent[state]!) chain.push(state);
    chain.reverse();
    const corners: Vec2[] = [];
    // No reservation happens above: units are collected below and reserved
    // only at the final choice between this searched route and the fallback.
    const pending: number[] = [];
    for (let index = 0; index < chain.length; index += 1) {
      const point = chain[index]! >> 2;
      const i = point % nx;
      const j = (point - i) / nx;
      corners.push({ x: xs[i]!, y: ys[j]! });
      if (index > 0) {
        const previous = chain[index - 1]! >> 2;
        const pi = previous % nx;
        const pj = (previous - pi) / nx;
        pending.push(pj === j ? (j * nx + Math.min(i, pi)) * 2 : (Math.min(j, pj) * nx + i) * 2 + 1);
      }
    }
    const full = simplifyRoute([request.start, ...corners, request.end]);
    // Full-route safety net (dock-to-clearance joins included): the search
    // above already forbids every violating run, so this holds; when it does
    // not, the only admissible exit is `route-obstructed`.
    let violates = false;
    if (hasSamePair) {
      for (const other of earlier) {
        if (fullSharesSegment(full, other)) {
          violates = true;
          break;
        }
        let crossed = false;
        for (let a = 1; a < full.length && !crossed; a += 1) {
          for (let b = 1; b < other.length; b += 1) {
            if (segmentsCrossTransversal(full[a - 1]!, full[a]!, other[b - 1]!, other[b]!)) {
              crossed = true;
              break;
            }
          }
        }
        if (crossed) {
          violates = true;
          break;
        }
      }
    }
    if (violates) {
      if (input.requireComplete) {
        obstructed.push(request.id);
        return { routes, obstructed, escaped, gated };
      }
      const elbow = input.avoidFallbackInteriors === true
        ? bestFallback(request.start, startPoint, endPoint, request.end, request.startExit)
        : elbowFor(startPoint, endPoint, request.startExit);
      const fallback = simplifyRoute([request.start, startPoint, ...elbow, endPoint, request.end]);
      remember(fallback, [], didEscape, [startPoint, ...elbow, endPoint]);
      continue;
    }
    remember(full, pending, didEscape);
  }

  return { routes, obstructed, escaped, gated };
}
