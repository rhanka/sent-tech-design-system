// Tree. Containment drawn as levels: the parent sits above the middle of its children, one trunk per
// family. Nothing contains anything here, so no card has a toggle.
import { DIAGRAM_SCENE_SPACING as spacing } from "../../layout/spacing.generated.js";
import type { Card, Graph, Layout, Link, Rect, Vec } from "../model.js";
import { extent } from "./tools.js";

const LEVEL = spacing.gapMinBlock, SIBLING = 2 * spacing.containerPadding, COUSIN = spacing.gapBase;
export const tree: Layout = {
  prepare(graph) {
    const cards = graph.cards.filter((card) => !card.attach && card.pins?.tree !== false);
    const ids = new Set(cards.map((card) => card.id));
    const links: Link[] = cards.filter((card) => card.parent && ids.has(card.parent)).map((card) => ({ id: `in-${card.id}`, from: card.parent!, to: card.id, type: "contains" }));
    return { cards: cards.map((card) => ({ ...card, parent: undefined, container: undefined })), links: links.length > 0 ? links : graph.links };
  },
  place(input) {
    const { graph } = input;
    const children = new Map<string, Card[]>(), below = new Set<string>();
    for (const link of graph.links) { const to = graph.cards.find((card) => card.id === link.to)!; children.set(link.from, [...(children.get(link.from) ?? []), to]); below.add(link.to); }
    const boxes = new Map<string, Rect>(), routes = new Map<string, Vec[]>();
    const depth = new Map<string, number>(), heights: number[] = [];
    const walk = (card: Card, level: number) => { if (depth.has(card.id)) throw new Error("Expected a tree"); depth.set(card.id, level); const e = extent(input, card.id).y; heights[level] = Math.max(heights[level] ?? 0, e.before + e.after); for (const child of children.get(card.id) ?? []) walk(child, level + 1); };
    const roots = graph.cards.filter((card) => !below.has(card.id));
    roots.forEach((root) => walk(root, 0));
    if (depth.size !== graph.cards.length) throw new Error("Expected an acyclic tree");
    const top = heights.map((_, level) => heights.slice(0, level).reduce((sum, value) => sum + value + LEVEL, 0));
    const width = (card: Card) => { const e = extent(input, card.id).x; return 2 * Math.max(e.before, e.after); };
    let cursor = 0, last: string | undefined;
    const centre = new Map<string, number>();
    const put = (card: Card, family: string): number => {
      const kids = children.get(card.id) ?? [];
      let cx: number;
      if (kids.length === 0) {
        if (last !== undefined) cursor += last === family ? SIBLING : COUSIN;
        cx = cursor + width(card) / 2; cursor += width(card); last = family;
      } else { const at = kids.map((kid) => put(kid, card.id)); cx = (at[0]! + at.at(-1)!) / 2; }
      centre.set(card.id, cx);
      const size = input.size(card.id);
      boxes.set(card.id, { x: cx - size.width / 2, y: top[depth.get(card.id)!]!, ...size });
      return cx;
    };
    roots.forEach((root) => put(root, ""));
    for (const link of graph.links) {
      const a = boxes.get(link.from)!, b = boxes.get(link.to)!, level = depth.get(link.to)!;
      const x0 = a.x + a.width / 2, x1 = b.x + b.width / 2, bus = top[level]! - LEVEL / 2;
      routes.set(link.id, Math.abs(x0 - x1) < 1 ? [{ x: x0, y: a.y + a.height }, { x: x1, y: b.y }] : [{ x: x0, y: a.y + a.height }, { x: x0, y: bus }, { x: x1, y: bus }, { x: x1, y: b.y }]);
    }
    return { boxes, guides: [], routes, plain: new Set(graph.links.map((link) => link.id)) };
  },
};

/** Use containment first, then a spanning forest of the remaining graph.
 * Cross-links keep their identity and are routed alongside the branches. */
function branches(graph: Graph): Link[] {
  const parents = new Map<string, string>();
  return graph.links.filter(link => {
    if (parents.has(link.to)) return false;
    for (let at: string | undefined = link.from; at !== undefined; at = parents.get(at)) {
      if (at === link.to) return false;
    }
    parents.set(link.to, link.from);
    return true;
  });
}

export const retainedTree: Layout = {
  prepare(graph) {
    const flat = tree.prepare!(graph);
    const existing = new Set(graph.links.map(link => JSON.stringify([link.from, link.to])));
    const containment = flat.links.filter(link => !existing.has(JSON.stringify([link.from, link.to])));
    return { ...flat, links: [...containment, ...graph.links] };
  },
  place(input) {
    return tree.place({ ...input, graph: { ...input.graph, links: branches(input.graph) } });
  },
};
