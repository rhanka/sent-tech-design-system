import type { Geometry, Point } from "@sentropic/diagram-core";

export const resizeEdges = {
  nw: { x: -1, y: -1 }, n: { x: 0, y: -1 }, ne: { x: 1, y: -1 }, e: { x: 1, y: 0 },
  se: { x: 1, y: 1 }, s: { x: 0, y: 1 }, sw: { x: -1, y: 1 }, w: { x: -1, y: 0 },
} as const;

export type ResizeEdge = keyof typeof resizeEdges;

export function resizeGeometry(box: Geometry, edge: ResizeEdge, delta: Point, fixedRatio: boolean,
  minimum: Pick<Geometry, "width" | "height">, contents?: Geometry): Geometry {
  const side = resizeEdges[edge];
  const minSpan = (start: number, size: number, sign: number, inside: number, span: number) =>
    sign < 0 ? start + size - inside : sign > 0 ? inside + span - start
      : 2 * Math.max(start + size / 2 - inside, inside + span - start - size / 2);
  const minWidth = Math.max(minimum.width, contents ? minSpan(box.x, box.width, side.x, contents.x, contents.width) : 0);
  const minHeight = Math.max(minimum.height, contents ? minSpan(box.y, box.height, side.y, contents.y, contents.height) : 0);
  const dx = side.x * delta.x, dy = side.y * delta.y;
  let width = side.x ? Math.max(minWidth, box.width + dx) : box.width;
  let height = side.y ? Math.max(minHeight, box.height + dy) : box.height;
  if (fixedRatio) {
    const w = side.x ? box.width : 0, h = side.y ? box.height : 0;
    const factor = Math.max(minWidth / box.width, minHeight / box.height, 1 + (w * dx + h * dy) / (w * w + h * h));
    width = box.width * factor;
    height = box.height * factor;
  }
  return {
    x: box.x + (box.width - width) * (1 - side.x) / 2,
    y: box.y + (box.height - height) * (1 - side.y) / 2,
    width, height,
  };
}
