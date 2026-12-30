// Nested zones, as in the architecture view of the engine: header on top, cards in rows, zones side by side.
import { DIAGRAM_SCENE_SPACING as spacing } from "../../layout/spacing.generated.js";
import { narrowCardRows } from "../../layout/pack.js";
import type { Card, Layout, Rect, Side } from "../model.js";
import { grid, seated } from "./grid.js";
import { retained } from "./retained.js";
import { centres, extent, frozen, hierarchy, labelGap, shift, tracks } from "./tools.js";

const PAD = spacing.routeSpacing;
/** Cells given by the author, as in an authored scene of the engine. */
const authored = grid({ zones: true, pad: PAD, labelRoom: spacing.gapBase });
function architectureLayout(portrait: boolean): Layout {
  return {
    prepare: (graph) => (graph.cards.some((card) => card.pins?.cell === true) ? seated(graph) : frozen(graph)),
    place(input) {
      if (input.graph.cards.some(card => card.authored)) return retained(input);
      const { graph } = input, h = hierarchy(graph);
      if (graph.cards.some((card) => card.pins?.cell === true)) return authored.place(input);
      const headers = new Map<string, Side>();
      const mean = (card: Card): number => card.rank ?? 0;
      const inside = (id: string, root: string): boolean => id === root || (h.card(id)?.parent !== undefined && inside(h.card(id).parent!, root));
      interface Block { readonly width: number; readonly height: number; readonly boxes: ReadonlyMap<string, Rect>; readonly spansRow: boolean }
      const block = (items: readonly Card[], root: boolean): Block => {
        const sorted = [...items].sort((a, b) => mean(a) - mean(b));
        const parts = new Map(sorted.map((card) => [card.id, h.open(card) ? zone(card) : undefined]));
        const across = root || sorted.some((card) => parts.get(card.id)) ? sorted.length : sorted.length > 2 ? 2 : 1;
        const entries = sorted.map((card) => {
          const part = parts.get(card.id), own = part ? { x: { before: part.width / 2, after: part.width / 2 }, y: { before: part.height / 2, after: part.height / 2 } } : extent(input, card.id);
          return { card, own, span: portrait && part?.spansRow === true };
        });
        const rows = portrait
          ? narrowCardRows(sorted.map(card => parts.get(card.id) ?? input.size(card.id)), Infinity,
              index => entries[index]!.span || entries[index + 1]!.span ? Infinity : 0)
          : Array.from({ length: Math.ceil(entries.length / across) }, (_, row) =>
              entries.slice(row * across, (row + 1) * across).map((_, seat) => row * across + seat));
        // Every second full row turns back so neighbours stay neighbours.
        // A single portrait card always starts at the first column.
        const cells = rows.flatMap((items, row) => items.map((index, seat) => ({
          ...entries[index]!, col: row % 2 === 0 || (portrait && items.length === 1)
            ? seat : (portrait ? 2 : across) - 1 - seat, row,
        })));
        const between = (link: { from: string; to: string }, axis: "col" | "row", at: number) => { const a = cells.find((cell) => inside(link.from, cell.card.id)), b = cells.find((cell) => inside(link.to, cell.card.id)); return a !== undefined && b !== undefined && a !== b && a[axis] !== b[axis] && Math.min(a[axis], b[axis]) === at; };
        const x = centres(tracks(cells.filter(cell => !cell.span).map((cell) => ({ at: cell.col, extent: cell.own.x }))), (from) => labelGap(input, graph.links, (link) => between(link, "col", from), spacing.gapMin, spacing.gapBase));
        const width = Math.max(x.length, ...cells.filter(cell => cell.span).map(cell => cell.own.x.before + cell.own.x.after));
        const columnInset = portrait && x.at.size === 1 ? 0 : (width - x.length) / 2;
        const y = centres(tracks(cells.map((cell) => ({ at: cell.row, extent: cell.own.y }))), (from) => Math.max(spacing.gapMinBlock, ...graph.links.filter((link) => link.label && between(link, "row", from)).map((link) => input.labelSize(link).height + 2 * spacing.routeSpacing)));
        const boxes = new Map<string, Rect>();
        for (const cell of cells) {
          const part = parts.get(cell.card.id), size = part ?? input.size(cell.card.id);
          const cx = cell.span ? width / 2 : x.at.get(cell.col)! + columnInset;
          const at = { x: cx - size.width / 2, y: y.at.get(cell.row)! - size.height / 2, width: size.width, height: size.height };
          boxes.set(cell.card.id, at);
          if (part) for (const [id, box] of part.boxes) boxes.set(id, shift(box, at.x, at.y));
        }
        return { width, height: y.length, boxes, spansRow: sorted.length > 1 || entries.some(entry => entry.span) };
      };
      const zone = (card: Card): Block => {
        const body = block(h.children(card.id), false), frame = input.frame(card.id, "top");
        headers.set(card.id, "top");
        const width = Math.max(body.width + 2 * PAD + frame.left, frame.least), dx = frame.left + (width - frame.left - body.width) / 2;
        return { width, height: frame.top + body.height + 2 * PAD + frame.bottom, spansRow: body.spansRow, boxes: new Map([...body.boxes].map(([id, box]) => [id, shift(box, dx, frame.top + PAD)])) };
      };
      return { boxes: block(h.roots, true).boxes, headers, guides: [] };
    },
  };
}

export const architecture = architectureLayout(false);
export const portraitArchitecture = architectureLayout(true);
