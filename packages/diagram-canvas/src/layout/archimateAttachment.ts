import type { Rect, Vec2 } from "../transform.js";
import { polylineIntersectsRect } from "../geometry.js";
import { ARCHIMATE2_PROFILE_ID, notationForProfile, resolveNotationEntity, type Entity } from "@sentropic/diagram-core";
import { ARCHIMATE_CHEVRON_DEPTH, ARCHIMATE_OUTLINE as g } from "./archimateGeometry.js";

const notation = notationForProfile(ARCHIMATE2_PROFILE_ID);

/** Exclude the curved or bevelled ends before choosing an orthogonal port. */
export function archimateInset(entity: Entity, chevron: boolean): number {
  if (chevron) return ARCHIMATE_CHEVRON_DEPTH;
  const visual = resolveNotationEntity(notation, entity);
  switch (visual?.shape) {
    case "rect-rounded": return visual.icon === "service" || visual.icon === "event" ? g.pill : g.round;
    case "rect-chamfered": return g.chamfer;
    case "rect-dogear": return g.dogear;
    case "box-3d": return g.bevel;
    default: return 0;
  }
}

/** Intersect the final orthogonal approach with the painted edge, in local
 * coordinates. The adjacent waypoint distinguishes the two faces at corners. */
export function archimateDock(entity: Entity, box: Rect, point: Vec2, adjacent: Vec2, chevron: boolean): Vec2 {
  const { width: w, height: h } = box;
  const x = point.x - box.x, y = point.y - box.y;
  const vertical = point.x === adjacent.x;
  const far = vertical ? y > h / 2 : x > w / 2;
  const across = vertical ? Math.min(x, w - x) : Math.min(y, h - y);
  const inset = (d: number): Vec2 => vertical
    ? { x: point.x, y: box.y + (far ? h - d : d) }
    : { x: box.x + (far ? w - d : d), y: point.y };
  if (chevron) {
    const depth = ARCHIMATE_CHEVRON_DEPTH;
    if (vertical) return inset(Math.max(0, x - w + depth) * h / (2 * depth));
    const t = Math.abs(2 * y / h - 1);
    const fromRight = adjacent.x > box.x + w || (adjacent.x >= box.x && far);
    return { x: box.x + (fromRight ? w - depth * t : depth * (1 - t)), y: point.y };
  }
  const visual = resolveNotationEntity(notation, entity);
  switch (visual?.shape) {
    case "rect-wave": {
      if (!vertical || !far || visual.icon === "gap") break;
      // The painter's cubic runs right to left. Invert its monotone x(t)
      // before evaluating y(t), including off-centre fan docks.
      let lo = 0, hi = 1;
      for (let i = 0; i < 36; i++) {
        const t = (lo + hi) / 2;
        if (w * (1 - t * (0.75 + t * (0.75 - 0.5 * t))) > x) lo = t;
        else hi = t;
      }
      return inset(g.wave - 3 * g.waveK * lo * (1 - lo) * (1 - 2 * lo));
    }
    case "rect-rounded":
    case "circle-junction": {
      const r = visual.shape === "circle-junction" ? w / 2
        : Math.min(visual.icon === "service" || visual.icon === "event" ? g.pill : g.round, h / 2);
      if (across < r) return inset(r - Math.sqrt(Math.max(0, across * (2 * r - across))));
      break;
    }
    case "rect-chamfered": return inset(Math.max(0, g.chamfer - across));
    case "rect-dogear":
      if (vertical ? !far && x > w / 2 : far && y < h / 2) return inset(Math.max(0, g.dogear - across));
      break;
    case "box-3d":
      if ((x < w / 2) === (y < h / 2)) return inset(Math.max(0, g.bevel - across));
  }
  return point;
}

/** Approach the interior of a routed segment normal to its shaft. Keep the
 * last 24 units at either end free for heads and rounded bends. */
export function attachToShaft(
  box: Rect, shaft: readonly Vec2[], obstacles: readonly Rect[], joins: readonly Vec2[] = [],
  headers: readonly Rect[] = [], clearance = 0,
): Vec2[] | undefined {
  let best: Vec2[] | undefined;
  let cost = Infinity;
  let deviation = Infinity;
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
    const used = joins.map(swap).filter(p => p.y === start.y);
    const offsets = used.flatMap(p => [p.x - 24, p.x + 24]).filter(u => lo <= u && u <= hi);
    for (const u of [mid, Math.max(lo, Math.min(x, hi)), lo, hi, ...offsets]) {
      if (used.some(p => Math.abs(p.x - u) < 24)) continue;
      const dock = Math.abs(x - u) < width / 2 - 20 ? u : x;
      const turn = (y + start.y) / 2;
      let path = [{ x: dock, y }, ...(dock === u ? [] : [{ x: dock, y: turn }, { x: u, y: turn }]), { x: u, y: start.y }].map(swap);
      // The card and shaft can straddle a centred frame heading. When
      // their common vertical is blocked, turn just below the heading.
      if (horizontal && dock === u && y < start.y) {
        const header = headers.find(r => r.y > y && r.y + r.height < start.y &&
          u >= r.x - clearance && u <= r.x + r.width + clearance);
        if (header) {
          const margin = clearance + 12, cross = header.y + header.height + margin;
          if (start.y - cross < 24) continue;
          const sides = [header.x - margin, header.x + header.width + margin];
          const detour = sides.filter(side => Math.abs(side - x) <= width / 2 - 20)
            .sort((a, b) => Math.abs(a - u) - Math.abs(b - u))
            .map(side => [{ x: side, y }, { x: side, y: cross }, { x: u, y: cross }, { x: u, y: start.y }])
            .find(candidate => !obstacles.some(rect => polylineIntersectsRect(candidate, rect)));
          if (!detour) continue;
          path = detour;
        }
      }
      const score = Math.abs(start.y - y) + Math.abs(swap(path[0]!).x - u);
      const offset = Math.abs(u - mid);
      if (offset > deviation || (offset === deviation && score >= cost) || (start.y >= top.y && start.y <= bottom) || obstacles.some(rect => polylineIntersectsRect(path, rect))) continue;
      best = path;
      cost = score;
      deviation = offset;
    }
  }
  return best;
}
