import type { Card, Layout, Rect, Vec } from "../model.js";
import { hierarchy, ranksOf } from "./tools.js";

/** Keep sibling order stable through a fold, including when the author
 * supplied the cards out of order. Only the flat Atlas flow opts in. */
export const steps: Layout = {
  prepare(graph) {
    const h = hierarchy(graph);
    const rank = new Map<string, number>();
    function order(cards: readonly Card[]) {
      for (const [id, index] of ranksOf(cards, graph.links)) rank.set(id, index);
      for (const card of cards) if (h.open(card)) order(h.children(card.id));
    }
    order(h.roots);
    return { ...graph, cards: graph.cards.map(card => ({ ...card, rank: rank.get(card.id) })) };
  },
  place(input) {
    const { graph } = input, h = hierarchy(graph);
    const boxes = new Map<string, Rect>(), routes = new Map<string, Vec[]>();
    const gaps = new Map<string, number>();
    for (const link of graph.links) if (link.label)
      gaps.set(link.from, Math.max(gaps.get(link.from) ?? 0, input.labelSize(link).height + 40));
    // Every child shares its parent's centre. Measure a frame from the
    // stacked children so the same rule works for open and folded steps.
    function column(cards: readonly Card[], top: number, left: number) {
      let y = top, width = 0;
      const ordered = [...cards].sort((a, b) => a.rank! - b.rank! || (a.order ?? 0) - (b.order ?? 0));
      for (const card of ordered) {
        let size = input.size(card.id);
        if (h.open(card)) {
          const frame = input.frame(card.id, "top");
          const inside = column(h.children(card.id), y + frame.top, left + frame.left);
          size = { width: Math.max(frame.least, inside.width + frame.left + frame.right), height: frame.top + inside.height + frame.bottom };
        }
        boxes.set(card.id, { x: left, y, width: size.width, height: size.height });
        width = Math.max(width, size.width);
        y += size.height;
        if (card !== ordered.at(-1)) y += gaps.get(card.id) ?? 28;
      }
      for (let i = 1; i < ordered.length; i++) {
        const from = ordered[i - 1]!.id, to = ordered[i]!.id;
        const links = graph.links.filter(l => l.from === from && l.to === to);
        if (links.length !== 1) continue;
        const a = boxes.get(from)!, b = boxes.get(to)!;
        const x = left + a.width / 2;
        routes.set(links[0]!.id, [{ x, y: a.y + a.height }, { x, y: b.y }]);
      }
      return { width, height: y - top };
    }
    column(h.roots, 0, 0);
    return { boxes, routes, guides: [] };
  },
};
