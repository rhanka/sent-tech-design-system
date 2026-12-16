export interface EdgePoint { readonly x: number; readonly y: number }

/**
 * Route points of a drawn connector in either host form: the v1 `<polyline
 * points>` or the r7 rounded `<path d>` (`M x y L x y Q cx cy x y ... L x y`).
 *
 * A rounded path reads back as the elbow route it was drawn from: the `M`
 * start, every `L` point and the control point of every `Q` corner (which is
 * the original elbow vertex); a `Q` end point lies on the next leg and is not
 * a vertex. When a
 * separate head is drawn, the path stops at the head base and the route ends
 * at the head tip (`data-edge-tip`), the point that touches the target.
 */
export function edgePointsOf(edge: Element): EdgePoint[] {
  const polyline = edge.getAttribute("points");
  if (polyline !== null) {
    return polyline.trim().split(/\s+/).filter(Boolean).map((pair) => {
      const [x, y] = pair.split(",").map(Number);
      return { x: x!, y: y! };
    });
  }
  const segments = [...(edge.getAttribute("d") ?? "").matchAll(/([MLQ])([^MLQ]*)/g)].map((match) => ({
    command: match[1]!,
    numbers: (match[2]!.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number),
  }));
  const out: EdgePoint[] = segments.map(({ numbers }) => ({ x: numbers[0]!, y: numbers[1]! }));
  const tip = edge.getAttribute("data-edge-tip");
  if (tip !== null && out.length > 0) {
    const [x, y] = tip.split(",").map(Number);
    out[out.length - 1] = { x: x!, y: y! };
  }
  return out;
}
