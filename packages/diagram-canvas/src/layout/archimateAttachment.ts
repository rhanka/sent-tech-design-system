import type { Rect, Vec2 } from "../transform.js";
import { polylineIntersectsRect } from "../geometry.js";
import { ARCHIMATE_CHEVRON_DEPTH } from "./archimateGeometry.js";

/** Intersect an orthogonal dock stub with the two sloping sides of the stage. */
export function stageDock(box: Rect, point: Vec2): Vec2 {
  const depth = ARCHIMATE_CHEVRON_DEPTH;
  const t = Math.abs(2 * (point.y - box.y) / box.height - 1);
  if (Math.abs(point.x - box.x) < 0.01) return { ...point, x: box.x + depth * (1 - t) };
  if (Math.abs(point.x - box.x - box.width) < 0.01) return { ...point, x: point.x - depth * t };
  return point;
}

/** Approach the interior of a routed segment normal to its shaft. Keep the
 * last 24 units at either end free for heads and rounded bends. */
export function attachToShaft(box: Rect, shaft: readonly Vec2[], obstacles: readonly Rect[]): Vec2[] | undefined {
  let best: Vec2[] | undefined;
  let cost = Infinity;
  for (let i = 1; i < shaft.length; i++) {
    const a = shaft[i - 1]!, b = shaft[i]!;
    const horizontal = a.y === b.y;
    const swap = (p: Vec2) => horizontal ? p : { x: p.y, y: p.x };
    const start = swap(a), end = swap(b);
    const lo = Math.min(start.x, end.x) + 24, hi = Math.max(start.x, end.x) - 24;
    if (lo > hi) continue;
    const top = swap(box), width = horizontal ? box.width : box.height;
    const bottom = top.y + (horizontal ? box.height : box.width);
    const y = start.y < top.y ? top.y : bottom;
    const x = top.x + width / 2;
    const mid = (lo + hi) / 2;
    for (const u of [mid, Math.max(lo, Math.min(x, hi)), lo, hi]) {
      const dock = Math.abs(x - u) < width / 2 - 20 ? u : x;
      const turn = y + Math.sign(start.y - y) * Math.min(30, Math.abs(start.y - y) / 2);
      const path = [{ x: dock, y }, ...(dock === u ? [] : [{ x: dock, y: turn }, { x: u, y: turn }]), { x: u, y: start.y }].map(swap);
      const score = Math.abs(start.y - y) + Math.abs(dock - u) + Math.abs(u - mid) / 2;
      if (score >= cost || (start.y >= top.y && start.y <= bottom) || obstacles.some(rect => polylineIntersectsRect(path, rect))) continue;
      best = path;
      cost = score;
    }
  }
  return best;
}
