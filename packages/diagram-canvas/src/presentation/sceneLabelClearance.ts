import { expandRect, normaliseRect, polylineIntersectsRect, rectCenter, rectContainsRect, rectsIntersect } from '../geometry.js';
import { placePackedLabel } from '../layout/labels.js';
import type { Rect, Vec2 } from '../transform.js';
import { connectorCornerBounds } from './connectorPath.js';

function routeBounds(route: readonly Vec2[], cornerRadius: number, extra: number): Rect[] {
  const bounds = route.slice(1).map((b, index) => {
    const a = route[index]!;
    return {
      x: Math.min(a.x, b.x) - extra,
      y: Math.min(a.y, b.y) - extra,
      width: Math.abs(a.x - b.x) + 2 * extra,
      height: Math.abs(a.y - b.y) + 2 * extra,
    };
  });
  for (const bend of connectorCornerBounds(route, cornerRadius)) {
    bounds.push(extra > 0 ? expandRect(bend, extra) : bend);
  }
  return bounds;
}

interface LabelBox {
  readonly box: Rect;
  readonly leader?: readonly Vec2[];
}

interface LabelRoute {
  readonly occurrence: string;
  readonly points: readonly Vec2[];
  readonly paintPoints: readonly Vec2[];
  readonly extraMargin: number;
}

/** Keep portrait labels on their carrier where there is room for both the
 * plaque and enough visible shaft. A short leader joins a nearby clear
 * plaque to the carrier in crowded channels. */
export function attachPortraitLabels<T extends LabelBox & { readonly occurrence: string }>(
  labels: readonly T[], routes: readonly LabelRoute[], shapes: readonly Rect[],
  clearance: number, cornerRadius: number, limit?: Rect,
): T[] {
  const obstacles = shapes.map(normaliseRect);
  const routeObstacles = routes.map(route => routeBounds(route.points, cornerRadius, route.extraMargin));
  const taken: Rect[] = [];
  return labels.map(label => {
    const index = routes.findIndex(route => route.occurrence === label.occurrence);
    const route = routes[index];
    if (route === undefined) return label;
    const foreign = [...obstacles, ...routeObstacles.filter((_, i) => i !== index).flat(), ...taken];
    const { box } = label;
    const canCoverShaft = (candidate: Rect) => {
      let covered = 0;
      let length = 0;
      for (const [index, b] of route.paintPoints.slice(1).entries()) {
        const a = route.paintPoints[index]!;
        const segmentLength = Math.hypot(b.x - a.x, b.y - a.y);
        length += segmentLength;
        if (a.x === b.x && a.x >= candidate.x && a.x <= candidate.x + candidate.width) {
          covered += Math.max(0, Math.min(Math.max(a.y, b.y), candidate.y + candidate.height) - Math.max(Math.min(a.y, b.y), candidate.y));
        } else if (a.y === b.y && a.y >= candidate.y && a.y <= candidate.y + candidate.height) {
          covered += Math.max(0, Math.min(Math.max(a.x, b.x), candidate.x + candidate.width) - Math.max(Math.min(a.x, b.x), candidate.x));
        }
      }
      return covered > 0 && covered < length / 2;
    };
    if ((limit === undefined || rectContainsRect(limit, box)) &&
        !foreign.some(shape => rectsIntersect(shape, expandRect(box, clearance))) &&
        canCoverShaft(box)) {
      taken.push(box);
      return label;
    }
    const placement = placePackedLabel({
      id: label.occurrence, route: route.paintPoints, size: box, ...(limit === undefined ? {} : { limit }),
    }, foreign, [], clearance, clearance, canCoverShaft);
    if (placement !== undefined) {
      taken.push(placement.box);
      return { ...label, box: placement.box };
    }
    const cleared = searchLabelClearance(label, [...foreign, ...routeObstacles[index]!], clearance, limit, true);
    taken.push(cleared.box);
    const centre = rectCenter(cleared.box);
    let leader: readonly Vec2[] | undefined;
    let distance = Infinity;
    let obstructed = true;
    for (const [index, b] of route.paintPoints.slice(1).entries()) {
      const a = route.paintPoints[index]!;
      const dx = b.x - a.x, dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      if (lengthSquared === 0) continue;
      const projected = ((centre.x - a.x) * dx + (centre.y - a.y) * dy) / lengthSquared;
      // Rounded turns are sampled in paintPoints. Attach at a curve sample
      // instead of interpolating on a chord that may lie off the paint.
      const t = dx !== 0 && dy !== 0 ? Number(projected >= 0.5) : Math.max(0, Math.min(1, projected));
      const anchor = { x: a.x + t * dx, y: a.y + t * dy };
      const end = {
        x: Math.max(cleared.box.x, Math.min(anchor.x, cleared.box.x + cleared.box.width)),
        y: Math.max(cleared.box.y, Math.min(anchor.y, cleared.box.y + cleared.box.height)),
      };
      const gap = Math.hypot(anchor.x - end.x, anchor.y - end.y);
      const path = [anchor, end];
      const crossesObstacle = foreign.some(shape => polylineIntersectsRect(path, shape));
      if ((crossesObstacle && !obstructed) || (crossesObstacle === obstructed && gap >= distance)) continue;
      distance = gap;
      obstructed = crossesObstacle;
      leader = path;
    }
    return leader === undefined || distance === 0 ? cleared : { ...cleared, leader };
  });
}

/** Keep measured label sizes and routes; move only labels whose paint would
 * cover a connector. The same deterministic placement is used by both hosts.
 * When `limit` is set (narrow phone column, defect A F1), candidates outside
 * it are never taken: a clear candidate outside it steps toward the inside
 * instead of placing, so the label stays in the column or keeps its
 * on-segment placement (clear of node blockers by layout) when nothing
 * inside clears. */
export function clearSceneLabels<T extends LabelBox>(
  labels: readonly T[], routes: readonly (readonly Vec2[])[], shapes: readonly Rect[], clearance: number,
  cornerRadius = 0, routeExtraMargins?: readonly number[], limit?: Rect,
): T[] {
  const bounds = shapes.map(normaliseRect);
  for (let r = 0; r < routes.length; r++) {
    bounds.push(...routeBounds(routes[r]!, cornerRadius, Math.max(0, routeExtraMargins?.[r] ?? 0)));
  }
  return labels.map(label => searchLabelClearance(label, bounds, clearance, limit));
}

function searchLabelClearance<T extends LabelBox>(
  label: T, bounds: Rect[], clearance: number, limit?: Rect, allowVerticalOverflow = false,
): T {
  // Normalise each obstacle once, rather than allocating two rectangles for
  // every candidate/obstacle pair during the search. Use these same bounds
  // for candidate generation, including persisted negative extents.
  const { box } = label;
  const rightmost = limit === undefined ? Infinity : limit.x + Math.max(0, limit.width - box.width);
  const inside = (x: number, y: number): boolean => limit === undefined || (x >= limit.x &&
    (allowVerticalOverflow ? x <= rightmost : y >= limit.y &&
      x + box.width <= limit.x + limit.width && y + box.height <= limit.y + limit.height));
  const padded = (x: number, y: number): Rect => ({ x: x - clearance, y: y - clearance, width: box.width + 2 * clearance, height: box.height + 2 * clearance });
  const startX = allowVerticalOverflow && limit !== undefined
    ? Math.min(Math.max(box.x, limit.x), rightmost) : box.x;
  const candidates = [{ x: startX, y: box.y, cost: Math.abs(startX - box.x) }];
  type Candidate = typeof candidates[number];
  const compare = (a: Candidate, b: Candidate): number => a.cost - b.cost || a.y - b.y || a.x - b.x;
  const visited = new Set<string>([`${startX},${box.y}`]);
  const add = (x: number, y: number) => {
    if (!inside(x, y)) return;
    const key = `${x},${y}`;
    if (visited.has(key)) return;
    visited.add(key);
    const candidate = { x, y, cost: Math.abs(x - box.x) + Math.abs(y - box.y) };
    let index = candidates.length;
    candidates.push(candidate);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (compare(candidates[parent]!, candidate) <= 0) break;
      candidates[index] = candidates[parent]!;
      index = parent;
    }
    candidates[index] = candidate;
  };
  // Expand only boundaries of obstacles actually hit. Coordinates come
  // from a finite set of rectangle edges; no unbounded nudge loop or
  // quadratic Cartesian grid is needed for dense scenes.
  while (candidates.length > 0) {
    // A min-heap preserves the exact cost/y/x order without sorting and
    // shifting the entire frontier at every visited position.
    const choice = candidates[0]!;
    const last = candidates.pop()!;
    if (candidates.length > 0) {
      let index = 0;
      while (2 * index + 1 < candidates.length) {
        let child = 2 * index + 1;
        if (child + 1 < candidates.length && compare(candidates[child + 1]!, candidates[child]!) < 0) child++;
        if (compare(last, candidates[child]!) <= 0) break;
        candidates[index] = candidates[child]!;
        index = child;
      }
      candidates[index] = last;
    }
    const area = normaliseRect(padded(choice.x, choice.y));
    const right = area.x + area.width, bottom = area.y + area.height;
    const hitIndex = bounds.findIndex(obstacle => area.x < obstacle.x + obstacle.width && obstacle.x < right
      && area.y < obstacle.y + obstacle.height && obstacle.y < bottom);
    const hit = bounds[hitIndex];
    if (hit === undefined && inside(choice.x, choice.y)) {
      const placed = { ...box, x: choice.x, y: choice.y };
      bounds.push(normaliseRect(placed));
      if (choice.cost === 0) return label;
      // Keep the route anchor and attach the last segment to the moved box.
      const anchor = label.leader?.at(-2);
      const leader = anchor === undefined ? undefined : [
        ...label.leader!.slice(0, -1),
        { x: Math.max(placed.x, Math.min(anchor.x, placed.x + placed.width)),
          y: Math.max(placed.y, Math.min(anchor.y, placed.y + placed.height)) },
      ];
      return { ...label, box: placed, ...(leader === undefined ? {} : { leader }) };
    }
    if (hit !== undefined) {
      const slack = allowVerticalOverflow ? 1e-7 : 0;
      add(hit.x - clearance - box.width - slack, choice.y);
      add(hit.x + hit.width + clearance + slack, choice.y);
      add(choice.x, hit.y - clearance - box.height - slack);
      add(choice.x, hit.y + hit.height + clearance + slack);
    } else {
      // Clear of everything but outside the narrow column: step inside.
      // `limit` is set whenever a choice can be outside it.
      const column = limit!;
      const x = box.width >= column.width ? column.x
        : Math.min(Math.max(choice.x, column.x), column.x + column.width - box.width);
      const y = box.height >= column.height ? column.y
        : Math.min(Math.max(choice.y, column.y), column.y + column.height - box.height);
      add(x, y);
    }
  }
  return label;
}
