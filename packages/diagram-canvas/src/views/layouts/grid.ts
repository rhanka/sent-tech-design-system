// Rows and columns: the common ground of lifecycle, class and entity views. Containers group cells.
import type { Card, Graph, Guide, Layout, LayoutInput, LayoutPlan, Link, Rect, Side } from "../model.js";
import { boxAt, centres, extent, hierarchy, labelGap, ranksOf, tracks, union } from "./tools.js";

export interface GridOptions {
  /** Column and row of a card. Defaults: rank and order. */
  readonly cell?: (card: Card, rank: ReadonlyMap<string, number>) => { readonly col: number; readonly row: number };
  readonly columnGap?: number; readonly rowGap?: number; readonly pad?: number;
  /** The frames are zones of the engine: its router goes around their headers. */
  readonly zones?: boolean;
  /** Free length around a label in a column gap: room for the turn of a second link. */
  readonly labelRoom?: number;
  readonly guides?: (input: LayoutInput, boxes: ReadonlyMap<string, Rect>) => readonly Guide[];
  readonly routes?: (input: LayoutInput, boxes: ReadonlyMap<string, Rect>) => ReadonlyMap<string, readonly { readonly x: number; readonly y: number }[]>;
}
/** A folded container takes the first column and the middle row of what it holds. */
export const seated = (graph: Graph, options: GridOptions = {}): Graph => {
  const h = hierarchy(graph), rank = ranksOf(graph.cards.filter((card) => !h.open(card) && card.attach === undefined), graph.links);
  const cells = (card: Card): { readonly col: number; readonly row: number }[] => (h.open(card) ? h.children(card.id).flatMap(cells) : [options.cell?.(card, rank) ?? { col: rank.get(card.id) ?? 0, row: card.order ?? 0 }]);
  return { ...graph, cards: graph.cards.map((card) => { if (!h.open(card)) return card; const own = cells(card), rows = own.map((cell) => cell.row); return { ...card, rank: Math.min(...own.map((cell) => cell.col)), order: Math.round(rows.reduce((sum, row) => sum + row, 0) / rows.length - 0.01) }; }) };
};
export const grid = (options: GridOptions = {}): Layout => ({
  prepare: (graph) => seated(graph, options),
  place(input): LayoutPlan {
    const { graph } = input, h = hierarchy(graph);
    const cards = graph.cards.filter((card) => !h.open(card) && card.attach === undefined);
    const rank = ranksOf(cards, graph.links);
    const cells = new Map(cards.map((card) => [card.id, options.cell?.(card, rank) ?? { col: rank.get(card.id)!, row: card.order ?? 0 }]));
    // Assign a free row when two unpositioned tables have the same graph rank.
    const taken = new Set<string>();
    for (const [id, cell] of cells) {
      let { col, row } = cell;
      while (taken.has(col + "/" + row)) row++;
      cells.set(id, { col, row });
      taken.add(col + "/" + row);
    }
    const groups = graph.cards.filter(h.open);
    const pad = options.pad ?? 26;
    const at = (link: Link) => ({ a: cells.get(link.from), b: cells.get(link.to) });
    // A gap also holds the frame of two neighbouring groups.
    const grouped = groups.length > 0 ? 2 * pad + input.gap + 34 : 0;
    const head = groups.length > 0 ? Math.max(...groups.map((group) => input.frame(group.id, "top").top)) : 0;
    // On a contiguous grid, make room for both domain insets and the pill.
    const room = groups.length && input.gap === 0 ? 2 * pad + 24 : 52;
    const cols = tracks([...cells].map(([id, cell]) => ({ at: cell.col, extent: extent(input, id).x })));
    const rows = tracks([...cells].map(([id, cell]) => ({ at: cell.row, extent: extent(input, id).y })));
    const x = centres(cols, (from) => Math.max(grouped, labelGap(input, graph.links, (link) => { const { a, b } = at(link); return a !== undefined && b !== undefined && a.col !== b.col && Math.min(a.col, b.col) === from; }, options.columnGap ?? 96, options.labelRoom ?? room)));
    const y = centres(rows, (from) => Math.max(groups.length > 0 ? 2 * pad + input.gap + head + 30 : 0, options.rowGap ?? 96, ...graph.links.filter((link) => { const { a, b } = at(link); return link.label !== undefined && a !== undefined && b !== undefined && a.row !== b.row && Math.min(a.row, b.row) === from; }).map((link) => input.labelSize(link).height + 72)));
    const boxes = new Map<string, Rect>([...cells].map(([id, cell]) => [id, boxAt(input, id, x.at.get(cell.col)!, y.at.get(cell.row)!)]));
    const headers = new Map<string, Side>();
    const wrap = (group: Card): Rect => {
      const known = boxes.get(group.id);
      if (known) return known;
      const inside = union(h.children(group.id).map((child) => (h.open(child) ? wrap(child) : boxes.get(child.id)!)));
      const frame = input.frame(group.id, "top");
      const width = Math.max(inside.width + 2 * pad, frame.least);
      const box = { x: inside.x - (width - inside.width) / 2, y: inside.y - pad - frame.top, width, height: inside.height + 2 * pad + frame.top };
      boxes.set(group.id, box); headers.set(group.id, "top");
      return box;
    };
    groups.forEach(wrap);
    return { boxes, headers, guides: options.guides?.(input, boxes) ?? [], routes: options.routes?.(input, boxes), ...(options.zones ? { zones: true } : {}) };
  },
});

/** Domain spacing shared by lazy and synchronous view planning. */
export const erd = grid({ rowGap: 92, columnGap: 150, pad: 28 });
