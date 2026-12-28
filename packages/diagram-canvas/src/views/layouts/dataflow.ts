// Data flow. Stages are columns, a stage keeps its header on top, flows cross from left to right. A
// stage may hold containers: each one is a block of the column, with its own header.
import { DIAGRAM_SCENE_SPACING as spacing } from "../../layout/spacing.generated.js";
import type { Card, Layout, Rect, Side, Vec } from "../model.js";
import { channelGap, channels } from "./channel.js";
import { centres, extent, frozen, hierarchy, labelGap, shift, tracks } from "./tools.js";

/** NEXT: the shortest gap the engine router crosses with a straight arrow. */
const PAD = spacing.routeSpacing, ROW_GAP = 2 * spacing.containerPadding, NEXT = spacing.gapMinBlock;
interface Block { readonly width: number; readonly height: number; readonly boxes: ReadonlyMap<string, Rect> }

export const dataflow: Layout = {
  prepare(graph) {
    const h = hierarchy(graph), fixed = frozen(graph);
    return { ...fixed, cards: fixed.cards.map((card) => (h.open(h.card(card.id)) ? { ...card, pins: { ...card.pins, row: true } } : card)) };
  },
  place(input) {
    const { graph } = input, h = hierarchy(graph), headers = new Map<string, Side>();
    const inside = (id: string, root: string): boolean => id === root || (h.card(id)?.parent !== undefined && h.card(h.card(id).parent!) !== undefined && inside(h.card(id).parent!, root));
    /** Cards of one stage, one under the other, in the order of the content. */
    const stack = (cards: readonly Card[]): Block => {
      const list = [...cards].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.rank ?? 0) - (b.rank ?? 0));
      const parts = list.map((card): Block & { readonly before: number } => {
        if (h.open(card)) { const own = framed(card); return { ...own, before: own.height / 2 }; }
        const { x, y } = extent(input, card.id), size = input.size(card.id), width = 2 * Math.max(x.before, x.after);
        return { width, height: y.before + y.after, before: y.before, boxes: new Map([[card.id, { x: (width - size.width) / 2, y: y.before - size.height / 2, ...size }]]) };
      });
      const y = centres(tracks(parts.map((part, index) => ({ at: index, extent: { before: part.before, after: part.height - part.before } }))), (a, b) => {
        const between = graph.links.filter((link) => [[list[a]!.id, list[b]!.id], [list[b]!.id, list[a]!.id]].some(([p, q]) => inside(link.from, p!) && inside(link.to, q!)));
        return Math.max(ROW_GAP, ...between.map((link) => Math.max(NEXT, input.labelSize(link).height + 2 * spacing.routeSpacing)));
      });
      const width = Math.max(0, ...parts.map((part) => part.width)), boxes = new Map<string, Rect>();
      parts.forEach((part, index) => part.boxes.forEach((box, id) => boxes.set(id, shift(box, (width - part.width) / 2, y.at.get(index)! - part.before))));
      return { width, height: y.length, boxes };
    };
    const framed = (card: Card): Block => {
      const body = stack(h.children(card.id)), frame = input.frame(card.id, "top"), width = Math.max(body.width + 2 * PAD, frame.least), height = frame.top + body.height + 2 * PAD + frame.bottom;
      headers.set(card.id, "top");
      return { width, height, boxes: new Map([[card.id, { x: 0, y: 0, width, height }], ...[...body.boxes].map(([id, box]) => [id, shift(box, (width - body.width) / 2, frame.top + PAD)] as const)]) };
    };

    // The stages: what the only root holds when it holds containers, the roots otherwise.
    const only = h.roots.length === 1 ? h.roots[0]! : undefined;
    const shell = only && h.open(only) && h.children(only.id).some((card) => card.pins?.row === true) ? only : undefined;
    const columns = shell ? h.children(shell.id) : h.roots;
    const bodies = columns.map((column) => stack(h.open(column) ? h.children(column.id) : [column]));
    const of = new Map(graph.cards.filter((card) => card !== shell && card.attach === undefined).map((card) => [card.id, columns.findIndex((column) => inside(card.id, column.id))]));
    const inner = Math.max(...bodies.map((body) => body.height)), g = Math.max(16, input.gap);
    const head = Math.max(0, ...columns.map((column) => (h.open(column) ? input.frame(column.id, "top").top : 0)));
    const around = shell ? input.frame(shell.id, "top") : undefined, top = around ? around.top + g : 0;
    const boxes = new Map<string, Rect>();
    // When every flow goes to the next column, the layout draws them all, in the channels between columns.
    const crossing = graph.links.filter((link) => of.has(link.from) && of.has(link.to) && of.get(link.from) !== of.get(link.to));
    const regular = crossing.every((link) => of.get(link.to) === of.get(link.from)! + 1);
    let x = around ? around.left + g : 0;
    columns.forEach((column, index) => {
      if (index > 0) x += labelGap(input, crossing, (link) => Math.min(of.get(link.from)!, of.get(link.to)!) === index - 1, regular ? channelGap(input, crossing.filter((link) => of.get(link.from) === index - 1)) : spacing.gapMin, 2 * spacing.routeSpacing);
      const open = h.open(column), body = bodies[index]!, width = Math.max(body.width + (open ? 2 * PAD : 0), open ? input.frame(column.id, "top").least : 0);
      for (const [id, box] of body.boxes) boxes.set(id, shift(box, x + (width - body.width) / 2, top + head + PAD + (inner - body.height) / 2));
      if (open) { headers.set(column.id, "top"); boxes.set(column.id, { x, y: top, width, height: head + inner + 2 * PAD }); }
      x += width;
    });
    if (shell) {
      const width = Math.max(x + g, around!.least), spare = (width - x - g) / 2;
      if (spare > 0) for (const [id, box] of boxes) boxes.set(id, shift(box, spare, 0));
      headers.set(shell.id, "top"); boxes.set(shell.id, { x: 0, y: 0, width, height: top + head + inner + 2 * PAD + g + around!.bottom });
    }
    const routes = new Map<string, Vec[]>(), labels = new Map<string, Vec>();
    if (regular) columns.slice(1).forEach((column, i) => {
      const edge = (card: Card) => boxes.get(card.id)!, a = edge(columns[i]!), drawn = channels(input, crossing.filter((link) => of.get(link.from) === i), boxes, a.x + a.width, edge(column).x);
      for (const [id, route] of drawn.routes) routes.set(id, route);
      for (const [id, at] of drawn.labels) labels.set(id, at);
    });
    return { boxes, headers, guides: [], routes, labels };
  },
};
