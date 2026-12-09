/**
 * Reference copy of `labelDetour` BEFORE the F1 pruning (PR 383), kept
 * verbatim for the differential test only: its candidate enumeration is the
 * full xs × ys (+ xs × ys × xs for `allowLoop`) grid, with the same `clear`,
 * `tryRoute` and tie-break order as the shipped implementation. The shipped
 * `labelDetour` prunes candidates whose route prefix or suffix already fails a
 * per-segment conjunct; this copy is the oracle that proves the pruning picks
 * the same route, byte for byte, on every fold state of the synthetic scene.
 *
 * The only edits are mechanical: TypeScript types (this file is compiled by
 * `tsconfig.check.json`, `src` is not) and the helpers it needs from
 * `layout/route.ts`, which are not exported (`SPACING_EPS`, `sharesSamePair`,
 * `crossesSamePair`, `violatesParallelSpacing`, `pointOnRectBorder`,
 * `segmentsCloserThan`, `simplifyRoute`). Those are copied verbatim below the
 * router. Nothing here is imported by `src`.
 */
import type { Rect, Vec2 } from "../../src/transform.js";
import type { RouteRequest } from "../../src/layout/route.js";

type LabelDetourInput = {
  readonly request: RouteRequest;
  readonly shapes: readonly Rect[];
  readonly earlier: readonly (readonly Vec2[])[];
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly accepts: (points: readonly Vec2[]) => boolean;
  readonly step?: number;
  readonly allFixed?: readonly (readonly Vec2[])[];
  readonly routeSpacing?: number;
  readonly borderClearance?: number;
  readonly passableZones?: readonly Rect[];
  readonly allowLoop?: boolean;
};

export function labelDetourReference(input: LabelDetourInput): readonly Vec2[] | undefined {
  const { request, shapes, earlier } = input;
  const step = input.step ?? 2;
  const routeSpacing = input.routeSpacing ?? 0;
  const borderClearance = input.borderClearance ?? 0;
  const allFixed = input.allFixed ?? [];
  const passableZones = input.passableZones ?? [];
  const s = { x: request.start.x + step * request.startExit.x, y: request.start.y + step * request.startExit.y };
  const endStep = Math.max(step, request.endStubLength ?? 0);
  const t = { x: request.end.x + endStep * request.endExit.x, y: request.end.y + endStep * request.endExit.y };
  const clear = (points: readonly Vec2[]): boolean => {
    const within = request.within;
    if (within !== undefined && points.some((p) => p.x < within.x || p.x > within.x + within.width || p.y < within.y || p.y > within.y + within.height)) return false;
    const lastIdx = points.length - 1;
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1]!;
      const b = points[i]!;
      if (shapes.some((r) => a.y === b.y
        ? a.y > r.y && a.y < r.y + r.height && Math.max(Math.min(a.x, b.x), r.x) < Math.min(Math.max(a.x, b.x), r.x + r.width)
        : a.x > r.x && a.x < r.x + r.width && Math.max(Math.min(a.y, b.y), r.y) < Math.min(Math.max(a.y, b.y), r.y + r.height))) return false;
      if (borderClearance > 0) {
        const minX = Math.min(a.x, b.x);
        const maxX = Math.max(a.x, b.x);
        const minY = Math.min(a.y, b.y);
        const maxY = Math.max(a.y, b.y);
        const isFirst = i === 1;
        const isLast = i === lastIdx;
        for (const r of shapes) {
          // Endpoint boxes legitimately touch the start/end dock of the first/last leg.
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
      // Reject a folded-back leg or a self intersection after simplification.
      for (let j = 1; j < i - 1; j += 1) {
        const c = points[j - 1]!;
        const d = points[j]!;
        if (fullSharesSegment([a, b], [c, d]) || segmentsCrossTransversal(a, b, c, d)) return false;
        if (routeSpacing > 0 && segmentsCloserThan(a, b, c, d, routeSpacing)) return false;
      }
    }
    if (routeSpacing > 0 && points.length > 2) {
      for (let i = 1; i < points.length - 1; i += 1) {
        const elbow = points[i]!;
        for (const other of allFixed) {
          for (let k = 1; k < other.length - 1; k += 1) {
            if (Math.hypot(elbow.x - other[k]!.x, elbow.y - other[k]!.y) < routeSpacing - SPACING_EPS) return false;
          }
        }
      }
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
  for (const y of input.ys) {
    tryRoute([{ x: s.x, y }, { x: t.x, y }]);
    for (const x of input.xs) {
      tryRoute([{ x, y: s.y }, { x, y }, { x: t.x, y }]);
      tryRoute([{ x: s.x, y }, { x, y }, { x, y: t.y }]);
    }
  }
  if (best === undefined && input.allowLoop) {
    for (const x1 of input.xs) {
      for (const y1 of input.ys) {
        for (const x2 of input.xs) {
          if (x2 === x1) continue;
          tryRoute([{ x: x1, y: s.y }, { x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: t.y }]);
        }
      }
    }
  }
  return best;
}

// --- verbatim copies of the unexported helpers of layout/route.ts ---

const SPACING_EPS = 1e-4;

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
function fullSharesSegment(left: readonly Vec2[], right: readonly Vec2[]): boolean {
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

/** Same-pair routes never share a segment (L-R9). */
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

/** Same-pair routes never cross transversally (L-R9). */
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

function simplifyRoute(points: readonly Vec2[]): Vec2[] {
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
