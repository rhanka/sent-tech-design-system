// Rows and columns: the common ground of lifecycle, class and entity views. Containers group cells.
import { DIAGRAM_SCENE_SPACING as spacing } from "../../layout/spacing.generated.js";
import type { Card, Graph, Guide, Layout, LayoutInput, LayoutPlan, Link, Rect, Side } from "../model.js";
import { overlaps } from "../links.js";
import { boxAt, centres, extent, hierarchy, labelGap, ranksOf, shift, tracks, union, type Hierarchy, type Slot } from "./tools.js";

type Seat = { readonly col: number; readonly row: number };
type Span = { readonly first: Seat; readonly last: Seat };

/** Reserve the full overhang of two frames whose descendant tracks are disjoint. */
function reserveGap(tracks: ReadonlyMap<number, Slot>, gaps: Map<number, number>, axis: keyof Seat,
  a: Span, b: Span, start: number, end: number, otherStart: number, otherEnd: number): boolean {
  const from = a.last[axis];
  if (from < b.first[axis] && tracks.has(from) && tracks.has(b.first[axis])) {
    gaps.set(from, Math.max(gaps.get(from) ?? 0, end - otherStart + spacing.gapBase));
    return true;
  }
  if (b.last[axis] < a.first[axis])
    return reserveGap(tracks, gaps, axis, b, a, otherStart, otherEnd, start, end);
  return false;
}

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
export const seated = (graph: Graph, options: GridOptions = {}, phone = false): Graph => {
  const h = hierarchy(graph), rank = ranksOf(graph.cards.filter((card) => !h.open(card) && card.attach === undefined), graph.links);
  const cells = (card: Card): { readonly col: number; readonly row: number }[] => (h.open(card) ? h.children(card.id).flatMap(cells) : [options.cell?.(card, rank) ?? { col: rank.get(card.id) ?? 0, row: card.order ?? 0 }]);
  return { ...graph, cards: graph.cards.map(card => {
    if (!h.open(card)) return card;
    const own = cells(card);
    if (phone) {
      if (card.pins?.cell && card.rank !== undefined) return card;
      const first = own.sort(readingOrder)[0]!;
      return { ...card, rank: first.col, order: first.row };
    }
    const rows = own.map(cell => cell.row);
    return { ...card, rank: Math.min(...own.map(cell => cell.col)),
      order: Math.round(rows.reduce((sum, row) => sum + row, 0) / rows.length - 0.01) };
  }) };
};

const readingOrder = (a: Seat, b: Seat) => a.row - b.row || a.col - b.col;

function freeRows(cells: Map<string, Seat>) {
  const taken = new Set<string>();
  for (const [id, { col, row: preferred }] of cells) {
    let row = preferred;
    while (taken.has(col + "/" + row)) row++;
    cells.set(id, { col, row });
    taken.add(col + "/" + row);
  }
}

/** Each level reserves tracks for whole child frames before placing their parent. */
function nestedGrid(input: LayoutInput, h: Hierarchy, options: GridOptions, cellOf: (card: Card) => Seat, pad: number, phone = false) {
  const block = (siblings: readonly Card[]): Map<string, Rect> => {
    const cells = new Map(siblings.map(card => [card.id, cellOf(card)]));
    if (phone && new Set([...cells.values()].map(seat => seat.col)).size > 2) {
      [...cells].sort(([, a], [, b]) => readingOrder(a, b)).forEach(([id], index) => {
        cells.set(id, { col: index % 2, row: Math.floor(index / 2) });
      });
    }
    freeRows(cells);
    const descendants = new Map<string, Map<string, Rect>>();
    const bounds = new Map<string, Rect>();
    const owners = new Map<string, string>();
    for (const card of siblings) {
      const { id } = card;
      owners.set(id, id);
      if (!h.open(card)) continue;
      const children = block(h.children(id));
      const body = union([...children.values()]);
      const frame = input.frame(id, "top");
      bounds.set(id, { x: 0, y: 0, width: Math.max(frame.least, body.width + 2 * pad + frame.left + frame.right),
        height: body.height + 2 * pad + frame.top + frame.bottom });
      descendants.set(id, new Map([...children].map(([child, box]) => {
        owners.set(child, id);
        return [child, shift(box, pad + frame.left - body.x, pad + frame.top - body.y)];
      })));
    }
    const parts = [...cells].map(([id, seat]) => {
      const frame = bounds.get(id);
      const own = frame ? { x: { before: frame.width / 2, after: frame.width / 2 },
        y: { before: frame.height / 2, after: frame.height / 2 } } : extent(input, id);
      return { id, seat, own };
    });
    const crosses = (link: Link, axis: keyof Seat, from: number) => {
      const a = cells.get(owners.get(link.from)!), b = cells.get(owners.get(link.to)!);
      return !!a && !!b && a[axis] !== b[axis] && Math.min(a[axis], b[axis]) === from;
    };
    const x = centres(tracks(parts.map(({ seat, own }) => ({ at: seat.col, extent: own.x }))), from =>
      labelGap(input, input.graph.links, link => crosses(link, "col", from), options.columnGap ?? spacing.gapMin,
        Math.max(options.labelRoom ?? 0, 52)));
    const y = centres(tracks(parts.map(({ seat, own }) => ({ at: seat.row, extent: own.y }))), from =>
      Math.max(options.rowGap ?? spacing.gapMinBlock, ...input.graph.links.filter(link =>
        link.label !== undefined && crosses(link, "row", from)).map(link => input.labelSize(link).height + 2 * spacing.routeSpacing)));
    const boxes = new Map<string, Rect>();
    for (const { id, seat } of parts) {
      const { width, height } = bounds.get(id) ?? input.size(id);
      const box = { x: x.at.get(seat.col)! - width / 2, y: y.at.get(seat.row)! - height / 2, width, height };
      boxes.set(id, box);
      for (const [child, rect] of descendants.get(id) ?? []) boxes.set(child, shift(rect, box.x, box.y));
    }
    return boxes;
  };
  return block(h.roots);
}

export function phoneCells(input: LayoutInput): LayoutPlan {
  const boxes = nestedGrid(input, hierarchy(input.graph), { labelRoom: spacing.gapBase },
    card => ({ col: card.rank ?? 0, row: card.order ?? 0 }), spacing.routeSpacing, true);
  return { boxes, guides: [], zones: true };
}

export const grid = (options: GridOptions = {}): Layout => ({
  prepare: (graph) => seated(graph, options),
  place(input): LayoutPlan {
    const { graph } = input, h = hierarchy(graph);
    const cards = graph.cards.filter((card) => !h.open(card) && card.attach === undefined);
    const rank = ranksOf(cards, graph.links);
    const cellOf = (card: Card) => options.cell?.(card, rank) ?? { col: rank.get(card.id) ?? card.rank ?? 0, row: card.order ?? 0 };
    const cells = new Map(cards.map((card) => [card.id, cellOf(card)]));
    // Assign a free row when two unpositioned tables have the same graph rank.
    freeRows(cells);
    const groups = graph.cards.filter(h.open);
    const pad = options.pad ?? 26;
    const at = (link: Link) => ({ a: cells.get(link.from), b: cells.get(link.to) });
    // A group needs padding at its edges only. Charging every interior
    // row for the header leaves a blank header-sized strip between cards.
    const edges = groups.map(group => {
      const inside = cards.filter(c => c.parent === group.id).map(c => cells.get(c.id)!);
      return {
        first: Math.min(...inside.map(p => p.col)), last: Math.max(...inside.map(p => p.col)),
        top: Math.min(...inside.map(p => p.row)), bottom: Math.max(...inside.map(p => p.row)),
        header: input.frame(group.id, "top").top,
      };
    });
    // On a contiguous grid, make room for both domain insets and the pill.
    const room = groups.length && input.gap === 0 ? 2 * pad + 24 : 52;
    // A half-column represents a common superclass centred on its two
    // children. It doesn't reserve another column in the children's row.
    const columns = new Set([...cells.values()].map(c => c.col));
    const between = (col: number) => !Number.isInteger(col) &&
      columns.has(Math.floor(col)) && columns.has(Math.ceil(col));
    const cols = tracks([...cells].filter(([, c]) => !between(c.col))
      .map(([id, cell]) => ({ at: cell.col, extent: extent(input, id).x })));
    const rows = tracks([...cells].map(([id, cell]) => ({ at: cell.row, extent: extent(input, id).y })));
    const columnGap = (from: number, to: number) => {
      const borders = Number(edges.some(g => g.last === from)) + Number(edges.some(g => g.first === to));
      return Math.max(borders * pad + (borders ? spacing.gapBase : 0), labelGap(input, graph.links, link => {
        const { a, b } = at(link);
        return !!a && !!b && a.col !== b.col && Math.min(a.col, b.col) === from;
      }, options.columnGap ?? spacing.gapMin, Math.max(options.labelRoom ?? 0, room)));
    };
    const rowGap = (from: number, to: number) => {
      const header = Math.max(0, ...edges.filter(g => g.top === to).map(g => g.header));
      const borders = Number(edges.some(g => g.bottom === from)) + Number(header > 0);
      // Where a label crosses a group edge, allow for the border as well
      // as the arrowhead. Interior rows keep the normal spacing.
      const labelRoom = 2 * spacing.routeSpacing + borders * spacing.gapBaseBlock;
      return Math.max(borders * pad + header + (borders ? spacing.gapBase : 0), options.rowGap ?? spacing.gapMinBlock,
        ...graph.links.filter(link => {
          const { a, b } = at(link);
          return link.label !== undefined && !!a && !!b && a.row !== b.row && Math.min(a.row, b.row) === from;
        }).map(link => input.labelSize(link).height + labelRoom));
    };
    const headers = new Map<string, Side>();
    const spans = new Map<string, Span>([...cells].map(([id, cell]) => [id, { first: cell, last: cell }]));
    const extraColumns = new Map<number, number>(), extraRows = new Map<number, number>();
    const place = () => {
      const x = centres(cols, (from, to) => columnGap(from, to) + (extraColumns.get(from) ?? 0));
      const y = centres(rows, (from, to) => rowGap(from, to) + (extraRows.get(from) ?? 0));
      const cx = (col: number) => x.at.get(col) ?? (x.at.get(Math.floor(col))! + x.at.get(Math.ceil(col))!) / 2;
      const boxes = new Map<string, Rect>([...cells].map(([id, cell]) => [id, boxAt(input, id, cx(cell.col), y.at.get(cell.row)!)]));
      groups.forEach(group => wrap(group, boxes));
      return boxes;
    };
    const wrap = (group: Card, boxes: Map<string, Rect>): Rect => {
      const known = boxes.get(group.id);
      if (known) return known;
      const children = h.children(group.id);
      const inside = union(children.map(child => h.open(child) ? wrap(child, boxes) : boxes.get(child.id)!));
      const own = children.map(child => spans.get(child.id)!);
      spans.set(group.id, {
        first: { col: Math.min(...own.map(span => span.first.col)), row: Math.min(...own.map(span => span.first.row)) },
        last: { col: Math.max(...own.map(span => span.last.col)), row: Math.max(...own.map(span => span.last.row)) },
      });
      const frame = input.frame(group.id, "top");
      const width = Math.max(inside.width + 2 * pad, frame.least);
      const box = { x: inside.x - (width - inside.width) / 2, y: inside.y - pad - frame.top, width, height: inside.height + 2 * pad + frame.top };
      boxes.set(group.id, box); headers.set(group.id, "top");
      return box;
    };
    let boxes = place();
    const collisions = () => groups.flatMap(group => {
      const siblings = group.parent ? h.children(group.parent) : h.roots;
      return siblings.filter(sibling => sibling !== group && overlaps(boxes.get(group.id)!, boxes.get(sibling.id)!))
        .map(sibling => [group.id, sibling.id] as const);
    });
    if (options.zones) {
      for (const [id, sibling] of collisions()) {
        const a = boxes.get(id)!, b = boxes.get(sibling)!;
        const own = spans.get(id)!, other = spans.get(sibling)!;
        if (!reserveGap(cols, extraColumns, "col", own, other, a.x, a.x + a.width, b.x, b.x + b.width))
          reserveGap(rows, extraRows, "row", own, other, a.y, a.y + a.height, b.y, b.y + b.height);
      }
      if (extraColumns.size || extraRows.size) boxes = place();
      // Interleaved descendant cells can require independent sibling tracks.
      if (collisions().length) boxes = nestedGrid(input, h, options, cellOf, pad);
    }
    return { boxes, headers, guides: options.guides?.(input, boxes) ?? [], routes: options.routes?.(input, boxes), ...(options.zones ? { zones: true } : {}) };
  },
});

/** Leave space for the two cardinality markers even when a table is folded. */
export const erd = grid({
  columnGap: spacing.gapMin + 2 * spacing.routeSpacing, pad: spacing.routeSpacing, labelRoom: spacing.gapBase,
});
