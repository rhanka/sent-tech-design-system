import type { Card, CardPlan, Rect, Shape } from "../model.js";
import { path } from "./shared.js";

/** A strip owns its top edge. The next sibling paints the common edge once,
 * after its own fill. Header fill and body fill never paint a second outline. */
export function bandEdges(card: Card, box: Rect, plan: CardPlan, cards: readonly Card[], boxes: ReadonlyMap<string, Rect>, column: number): CardPlan {
  if (card.type !== "lane" && card.type !== "pool") return plan;
  const { width: w, height: h } = box;
  const same = (a: number, b: number) => Math.abs(a - b) < 0.01;
  const next = cards.some(other => {
    const b = boxes.get(other.id);
    return b && other.parent === card.parent && other.type === "lane" && card.type === "lane" &&
      same(b.y, box.y + h) && same(b.x, box.x) && same(b.width, w);
  });
  const [body, header] = plan.shapes;
  if (!body || body.tag !== "rect") return plan;
  const fillOnly = (shape: Shape): Shape => {
    const { stroke, "stroke-width": width, ...attrs } = shape.attrs;
    return { ...shape, attrs };
  };
  const edge = { stroke: body.attrs.stroke, "stroke-width": body.attrs["stroke-width"], fill: "none" };
  const shapes = plan.shapes.map(fillOnly);
  if (header) shapes.push(path(header.attrs.width === w ? `M0 ${header.attrs.height}H${w}` : `M${header.attrs.width} 0V${h}`, edge));
  const parent = card.parent ? boxes.get(card.parent) : undefined;
  const inside = parent && cards.find(c => c.id === card.parent)?.type === "pool";
  const top = !(inside && same(parent.y, box.y));
  const bottom = !(next || (inside && same(parent.y + parent.height, box.y + h)));
  const right = !(inside && same(parent.x + parent.width, box.x + w));
  const left = !(inside && same(parent.x + column, box.x));
  const d = [top && `M0 0H${w}`, right && `M${w} 0V${h}`, bottom && `M0 ${h}H${w}`, left && `M0 0V${h}`].filter(Boolean).join("");
  if (d) shapes.push(path(d, { ...edge, "data-frame": card.id }));
  return { ...plan, shapes };
}
