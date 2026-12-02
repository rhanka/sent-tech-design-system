import { normaliseRect } from '../geometry.js';
import { pad, placePackedLabel } from '../layout/labels.js';
import type { Rect, Vec2 } from '../transform.js';
import { connectorCornerBounds, connectorPath, parseConnectorPath } from './connectorPath.js';

interface LabelConnector {
  readonly occurrence: string;
  readonly combCarrier?: string;
  readonly points: readonly Vec2[];
  readonly strokeWidth: number;
  readonly cornerRadius: number;
  readonly endTrim: number;
}

/** Prefer a centred pill where the route has room. Keep a clear adjacent
 * position when a junction, another label, or a node occupies that space. */
export function placeSceneLinkLabels<T extends { readonly occurrence: string; readonly box: Rect; readonly leader?: readonly Vec2[] }>(
  labels: readonly T[], connectors: readonly LabelConnector[], shapes: readonly Rect[],
  margin: number, pillPadding: number, limit?: Rect,
): (T & { readonly onRoute?: true })[] {
  const routes = connectors.map(({ occurrence, combCarrier, points, strokeWidth, cornerRadius, endTrim }) => {
    // The sampled curve chords are diagonal. The packing search only uses the
    // straight runs between the actual painted elbows and the trimmed head.
    const painted = parseConnectorPath(connectorPath(points, cornerRadius, endTrim));
    const corners = connectorCornerBounds(points, cornerRadius);
    const strokes = painted.slice(1).map((point, index) => {
      const a = painted[index]!;
      return { x: Math.min(a.x, point.x), y: Math.min(a.y, point.y),
        width: Math.abs(point.x - a.x), height: Math.abs(point.y - a.y) };
    });
    return { occurrence, combCarrier, painted, strokes, corners, halfStroke: strokeWidth / 2 };
  });
  const ink = routes.flatMap(route => [...route.strokes, ...route.corners].map(box => pad(box, route.halfStroke)));
  // The line box can be a little smaller than browser glyph bounds. Leave
  // room for the text inside the rounded surface in both orientations.
  const pills = labels.map(label => ({ ...label, box: pad(label.box, pillPadding) }));
  const adjacent = clearSceneLabels(pills, [], [...shapes, ...ink], margin, 0, undefined, limit);
  const taken: Rect[] = [];
  // Give the widest pills first choice of straight runs; shorter labels have
  // more freedom to move around a junction.
  const ordered = [...adjacent].sort((a, b) => b.box.width - a.box.width);
  const placed = new Map<string, T & { readonly onRoute?: true }>();
  for (const [index, label] of ordered.entries()) {
    const route = routes.find(edge => edge.occurrence === label.occurrence);
    if (route === undefined) continue;
    const unbounded = { id: label.occurrence, route: route.painted, size: label.box, centered: true };
    const entry = limit === undefined ? unbounded : { ...unbounded, limit };
    const otherInk = routes.filter(edge => edge !== route).flatMap(edge => {
      // Coincident straight runs within a comb paint a single shared track.
      const strokes = route.combCarrier !== undefined && edge.combCarrier === route.combCarrier
        ? edge.strokes.filter(segment => !route.strokes.some(own =>
          (own.width === 0 || own.height === 0) && own.x <= segment.x && own.y <= segment.y
          && own.x + own.width >= segment.x + segment.width && own.y + own.height >= segment.y + segment.height))
        : edge.strokes;
      return [...strokes, ...edge.corners].map(box => pad(box, edge.halfStroke));
    });
    // Keep every pending label's clear fallback available.
    const reserved = [...taken, ...ordered.slice(index + 1).map(other => other.box)];
    const blockers = [...shapes, ...otherInk];
    const inkWithMargin = otherInk.map(box => pad(box, margin));
    const placement = placePackedLabel(entry, blockers, reserved, margin)
      ?? placePackedLabel(entry, [...shapes, ...inkWithMargin], reserved, 0)
      ?? placePackedLabel(unbounded, [...shapes, ...inkWithMargin], reserved, 0)
      ?? placePackedLabel(entry, inkWithMargin, reserved, 0);
    const positioned = placement === undefined ? label : { ...label, box: placement.box, onRoute: true as const };
    taken.push(positioned.box);
    placed.set(label.occurrence, positioned);
  }
  return adjacent.map(label => placed.get(label.occurrence) ?? label);
}

/** Keep measured label sizes and routes; move only labels whose paint would
 * cover a connector. The same deterministic placement is used by both hosts.
 * When `limit` is set (narrow phone column, defect A F1), candidates outside
 * it are never taken: a clear candidate outside it steps toward the inside
 * instead of placing, so the label stays in the column or keeps its
 * on-segment placement (clear of node blockers by layout) when nothing
 * inside clears. */
export function clearSceneLabels<T extends { readonly box: Rect; readonly leader?: readonly Vec2[] }>(
  labels: readonly T[], routes: readonly (readonly Vec2[])[], shapes: readonly Rect[], clearance: number,
  cornerRadius = 0, routeExtraMargins?: readonly number[], limit?: Rect,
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
  return labels.map(label => {
    const { box } = label;
    const inside = (x: number, y: number): boolean =>
      limit === undefined ||
      (x >= limit.x && y >= limit.y &&
        x + box.width <= limit.x + limit.width && y + box.height <= limit.y + limit.height);
    const padded = (x: number, y: number): Rect => ({ x: x - clearance, y: y - clearance, width: box.width + 2 * clearance, height: box.height + 2 * clearance });
    const candidates = [{ x: box.x, y: box.y, cost: 0 }];
    type Candidate = typeof candidates[number];
    const compare = (a: Candidate, b: Candidate): number => a.cost - b.cost || a.y - b.y || a.x - b.x;
    const visited = new Set<string>([`${box.x},${box.y}`]);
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
        add(hit.x - clearance - box.width, choice.y);
        add(hit.x + hit.width + clearance, choice.y);
        add(choice.x, hit.y - clearance - box.height);
        add(choice.x, hit.y + hit.height + clearance);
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
  });
}
