import type { Rect } from "./model.js";
import { textWidth } from "./text.js";

/** The DI rectangle supplies the anchor, not a painted background. */
export const haloWidth = (size: number) => size / 3;

export function fileLabel(anchor: Rect, lines: readonly string[], size: number, obstacles: readonly Rect[]): Rect {
  const halo = haloWidth(size);
  const width = Math.ceil(lines.reduce((w, line) => Math.max(w, textWidth(line, "edge-label", size)), 0) + halo);
  // The baseline is five units below the centre at the default 18 px.
  // Include the ascent above the line box as well as the stroke.
  const height = Math.round(22 * size / 18) * lines.length + halo + 2 * size / 9;
  const box = { x: anchor.x + (anchor.width - width) / 2, y: anchor.y + (anchor.height - height) / 2, width, height };
  return nearestFree(box, obstacles);
}

/** In top-left coordinates each obstacle rules out an open rectangle.
 * A nearest free point is directly above/below the anchor or on a vertical
 * edge. At each such x, merge the blocked y intervals containing the anchor.
 * This also finds diagonal exits between overlapping obstacles, without a grid. */
export function nearestFree(box: Rect, obstacles: readonly Rect[]): Rect {
  const { x, y, width, height } = box;
  if (!obstacles.some(r => x < r.x + r.width && x + width > r.x && y < r.y + r.height && y + height > r.y)) return box;
  const blocked = obstacles.map(r => ({
    left: r.x - width, right: r.x + r.width, top: r.y - height, bottom: r.y + r.height,
  })).sort((a, b) => a.top - b.top);
  const xs = new Set([x, ...blocked.flatMap(r => [r.left, r.right])]);
  let best = box, distance = Infinity;
  for (const u of xs) {
    if (Math.abs(u - x) >= distance) continue;
    let top = Infinity, bottom = -Infinity;
    for (const r of blocked) {
      if (r.left >= u || r.right <= u) continue;
      if (r.top >= bottom) {
        if (bottom > y) break;
        top = r.top;
      }
      bottom = Math.max(bottom, r.bottom);
    }
    const v = top < y && y < bottom ? (y - top <= bottom - y ? top : bottom) : y;
    const d = Math.hypot(u - x, v - y);
    if (d === 0) return box;
    if (d < distance) { best = { ...box, x: u, y: v }; distance = d; }
  }
  return best;
}
