// Nested zones, as in the architecture view of the engine: header on top, cards in rows, zones side by side.
import { DIAGRAM_SCENE_SPACING as spacing } from "../../layout/spacing.generated.js";
import type { Card, Layout, Rect, Side } from "../model.js";
import { grid, seated } from "./grid.js";
import { retained } from "./retained.js";
import { centres, extent, frozen, hierarchy, labelGap, shift, tracks } from "./tools.js";

const PAD = spacing.routeSpacing;
/** Cells given by the author, as in an authored scene of the engine. */
const authored = grid({ zones: true, pad: PAD, labelRoom: spacing.gapBase });
export const architecture: Layout = {
  prepare: (graph) => (graph.cards.some((card) => card.pins?.cell === true) ? seated(graph) : frozen(graph)),
  place(input) {
    if (input.graph.cards.some(card => card.authored)) {
      const partial = input.naturalCards?.size && input.graph.cards.some(card => !card.authored && !card.junctionFor);
      if (!partial) return retained(input);
      const graph = { ...input.graph, cards: input.graph.cards.map(({ authored: _, ...card }) => card) };
      return retained(input, architecture.place({ ...input, graph }).boxes);
    }
    const { graph } = input, h = hierarchy(graph);
    if (graph.cards.some((card) => card.pins?.cell === true)) return authored.place(input);
    const headers = new Map<string, Side>();
    const mean = (card: Card): number => card.rank ?? 0;
    const inside = (id: string, root: string): boolean => id === root || (h.card(id)?.parent !== undefined && inside(h.card(id).parent!, root));
    interface Block { readonly width: number; readonly height: number; readonly boxes: ReadonlyMap<string, Rect> }
    const block = (items: readonly Card[], root: boolean): Block => {
      const sorted = [...items].sort((a, b) => mean(a) - mean(b));
      const parts = new Map(sorted.map((card) => [card.id, h.open(card) ? zone(card) : undefined]));
      const across = root ? sorted.length : sorted.some((card) => parts.get(card.id)) ? sorted.length : sorted.length > 3 ? 2 : sorted.length > 2 ? 2 : 1;
      const cells = sorted.map((card, index) => {
        const part = parts.get(card.id), own = part ? { x: { before: part.width / 2, after: part.width / 2 }, y: { before: part.height / 2, after: part.height / 2 } } : extent(input, card.id);
        // Rows fill in reading order; every second row turns back so that neighbours stay neighbours.
        const row = Math.floor(index / across), seat = index % across;
        return { card, own, col: row % 2 === 0 ? seat : across - 1 - seat, row };
      });
      const between = (link: { from: string; to: string }, axis: "col" | "row", at: number) => { const a = cells.find((cell) => inside(link.from, cell.card.id)), b = cells.find((cell) => inside(link.to, cell.card.id)); return a !== undefined && b !== undefined && a !== b && a[axis] !== b[axis] && Math.min(a[axis], b[axis]) === at; };
      const x = centres(tracks(cells.map((cell) => ({ at: cell.col, extent: cell.own.x }))), (from) => labelGap(input, graph.links, (link) => between(link, "col", from), spacing.gapMin, spacing.gapBase));
      const y = centres(tracks(cells.map((cell) => ({ at: cell.row, extent: cell.own.y }))), (from) => Math.max(spacing.gapMinBlock, ...graph.links.filter((link) => link.label && between(link, "row", from)).map((link) => input.labelSize(link).height + 2 * spacing.routeSpacing)));
      const boxes = new Map<string, Rect>();
      for (const cell of cells) {
        const part = parts.get(cell.card.id), size = part ?? input.size(cell.card.id);
        const at = { x: x.at.get(cell.col)! - size.width / 2, y: y.at.get(cell.row)! - size.height / 2, width: size.width, height: size.height };
        boxes.set(cell.card.id, at);
        if (part) for (const [id, box] of part.boxes) boxes.set(id, shift(box, at.x, at.y));
      }
      return { width: x.length, height: y.length, boxes };
    };
    const zone = (card: Card): Block => {
      const body = block(h.children(card.id), false), frame = input.frame(card.id, "top");
      headers.set(card.id, "top");
      const width = Math.max(body.width + 2 * PAD + frame.left, frame.least), dx = frame.left + (width - frame.left - body.width) / 2;
      return { width, height: frame.top + body.height + 2 * PAD + frame.bottom, boxes: new Map([...body.boxes].map(([id, box]) => [id, shift(box, dx, frame.top + PAD)])) };
    };
    return { boxes: block(h.roots, true).boxes, headers, guides: [] };
  },
};
