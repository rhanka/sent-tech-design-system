import { normaliseRect } from '../geometry.js';
import type { Rect, Vec2 } from '../transform.js';
import { connectorCornerBounds } from './connectorPath.js';

/** Keep measured label sizes and routes; move only labels whose paint would
 * cover a connector. The same deterministic placement is used by both hosts.
 * When `limit` is set (narrow phone column, defect A F1), candidates outside
 * it are never taken: a clear candidate outside it steps toward the inside
 * instead of placing, so the label stays in the column or keeps its
 * on-segment placement (clear of node blockers by layout) when nothing
 * inside clears. Portrait scenes keep the width limit and may grow vertically
 * to clear their labels. */
export function clearSceneLabels<T extends { readonly box: Rect; readonly leader?: readonly Vec2[] }>(
  labels: readonly T[], routes: readonly (readonly Vec2[])[], shapes: readonly Rect[], clearance: number,
  cornerRadius = 0, routeExtraMargins?: readonly number[], limit?: Rect, allowVerticalOverflow = false,
): T[] {
  const bounds = shapes.map(normaliseRect);
  for (let r = 0; r < routes.length; r++) {
    const route = routes[r]!;
    const extra = Math.max(0, routeExtraMargins?.[r] ?? 0);
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1]!, b = route[i]!;
      bounds.push({
        x: Math.min(a.x, b.x) - extra,
        y: Math.min(a.y, b.y) - extra,
        width: Math.abs(a.x - b.x) + 2 * extra,
        height: Math.abs(a.y - b.y) + 2 * extra,
      });
    }
    if (cornerRadius > 0) {
      for (const bend of connectorCornerBounds(route, cornerRadius)) {
        bounds.push(extra > 0
          ? { x: bend.x - extra, y: bend.y - extra, width: bend.width + 2 * extra, height: bend.height + 2 * extra }
          : bend);
      }
    }
  }
  // Normalise each obstacle once, rather than allocating two rectangles for
  // every candidate/obstacle pair during the search. Use these same bounds
  // for candidate generation, including persisted negative extents.
  return labels.map((label, index) => {
    // A bounded search can keep a later label at its original placement.
    // Reserve that space before moving earlier labels.
    const fallbacks = allowVerticalOverflow ? labels.slice(index + 1).map(({ box }) => normaliseRect(box)) : [];
    const { box } = label;
    const rightmost = limit === undefined ? Infinity : limit.x + Math.max(0, limit.width - box.width);
    const inside = (x: number, y: number): boolean =>
      limit === undefined || (x >= limit.x && (allowVerticalOverflow
        ? x <= rightmost
        : x + box.width <= limit.x + limit.width && y >= limit.y && y + box.height <= limit.y + limit.height));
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
      const intersects = (obstacle: Rect): boolean => area.x < obstacle.x + obstacle.width && obstacle.x < right
        && area.y < obstacle.y + obstacle.height && obstacle.y < bottom;
      const hit = bounds.find(intersects) ?? fallbacks.find(intersects);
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
        // Step just past the contact boundary in portrait mode so rounding the
        // padded box cannot send the search back to the same obstacle.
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
    if (allowVerticalOverflow) bounds.push(normaliseRect(box));
    return label;
  });
}
