import { polylineIntersectsRect, rectsIntersect } from "../geometry.js";
import type { LineMeasurer } from "../layout/measure.js";
import type { Rect } from "../transform.js";
import type { SceneEdgeModel, SceneLabelModel, SceneNodeModel } from "./diagramSceneModel.js";

/** Presentation captions include associations to another relation. Place them
 * after all shafts are known, then let the standard DS label layer paint them. */
export function archimateCaptions(
  captions: ReadonlyMap<string, string>, edges: readonly SceneEdgeModel[], nodes: readonly SceneNodeModel[],
  occupied: readonly SceneLabelModel[], measure: LineMeasurer, scale: number,
): SceneLabelModel[] {
  const labels: SceneLabelModel[] = [];
  const taken = occupied.map(l => l.box);
  for (const edge of edges) {
    const style = edge.archimate?.style;
    for (const p of [style?.source && edge.points[0], style?.target && edge.points.at(-1)]) {
      if (p) taken.push({ x: p.x - 18, y: p.y - 18, width: 36, height: 36 });
    }
  }
  function clear(box: Rect) {
    const pad = { x: box.x - 6, y: box.y - 6, width: box.width + 12, height: box.height + 12 };
    return !taken.some(other => rectsIntersect(pad, other)) &&
      !edges.some(e => polylineIntersectsRect(e.points, pad)) &&
      nodes.every(({ kind, rect: r, collapsed }) => !rectsIntersect(r, pad) ||
        (kind === "zone" && !collapsed && pad.x >= r.x && pad.y >= r.y + 72 &&
         pad.x + pad.width <= r.x + r.width && pad.y + pad.height <= r.y + r.height));
  }
  for (const { occurrence, points } of edges) {
    const text = captions.get(occurrence);
    if (!text) continue;
    const size = measure({ text, role: "edge-label", availableWidth: 400, allocatedLines: 4, folded: false });
    const width = Math.ceil((size.width + 20) * scale), height = Math.ceil((size.height + 4) * scale);
    const segments = points.slice(1).map((b, i) => {
      const a = points[i]!;
      return { a, b, length: Math.abs(b.x - a.x) + Math.abs(b.y - a.y) };
    }).sort((a, b) => b.length - a.length);
    let box: Rect | undefined;
    // Slide along a segment before looking farther away from the line.
    search: for (const distance of [10, 22, 40, 64, 96]) for (const { a, b, length } of segments) {
      const vertical = a.x === b.x;
      for (let d = 0; d <= length / 2; d += 4) for (const shift of d ? [d, -d] : [0]) for (const sign of [1, -1]) {
        const x = (a.x + b.x - width) / 2 + (vertical ? sign * (width / 2 + distance) : shift);
        const y = (a.y + b.y - height) / 2 + (vertical ? shift : sign * (height / 2 + distance));
        const candidate = { x, y, width, height };
        if (clear(candidate)) {
          box = candidate;
          break search;
        }
      }
    }
    if (!box) {
      // A packed scene can exhaust every adjacent lane. Keep its caption
      // visible in the margin instead of painting over a card or frame.
      const y = Math.max(...nodes.map(n => n.rect.y + n.rect.height), ...taken.map(b => b.y + b.height)) + 12;
      box = { x: points[0]!.x, y, width, height };
    }
    taken.push(box);
    labels.push({ occurrence, lines: size.lines, box });
  }
  return labels;
}
