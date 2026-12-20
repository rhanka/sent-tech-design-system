import { describe, expect, it } from "vitest";
import { orderSheetCells, type SheetCell, type SheetSpan } from "../../src/layout/sheetOrder.js";

type Relation = { readonly source: string; readonly target: string };

const cellsOf = (entries: readonly (readonly [string, number, number])[]): Map<string, SheetCell> =>
  new Map(entries.map(([id, col, row]) => [id, { col, row }]));
const key = (cell: SheetCell): string => `${String(cell.col)},${String(cell.row)}`;
const occupied = (cells: ReadonlyMap<string, SheetCell>): string[] => [...cells.values()].map(key).sort();
/** The relations that pass each row, squared and summed, plus what every relation travels: the measure of the module. */
const demand = (cells: ReadonlyMap<string, SheetCell>, relations: readonly Relation[]): number => {
  const passing = new Map<number, number>();
  let total = 0;
  for (const relation of relations) {
    const a = cells.get(relation.source)!, b = cells.get(relation.target)!;
    for (let row = Math.min(a.row, b.row) + 1; row < Math.max(a.row, b.row); row += 1) passing.set(row, (passing.get(row) ?? 0) + 1);
    total += Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
  }
  for (const count of passing.values()) total += count * count;
  return total;
};
const inside = (cell: SheetCell, span: SheetSpan): boolean =>
  cell.col >= span.col && cell.col < span.col + span.cols && cell.row >= span.row && cell.row < span.row + span.rows;

describe("orderSheetCells", () => {
  // Six cards in a column, filled in the order of the data: every relation passes the rows between its ends.
  const column = cellsOf([["a", 0, 0], ["b", 0, 1], ["c", 0, 2], ["d", 0, 3], ["e", 0, 4], ["f", 0, 5]]);
  const far: Relation[] = [{ source: "a", target: "f" }, { source: "b", target: "e" }, { source: "a", target: "e" }, { source: "c", target: "d" }];

  it("lowers the channel demand of a grid without frames, on the same cells", () => {
    const order = orderSheetCells({ cells: column, relations: far });
    expect(order.moved).toBe(true);
    expect(order.demand.before).toBe(demand(column, far));
    expect(order.demand.after).toBe(demand(order.cells, far));
    expect(order.demand.after).toBeLessThan(order.demand.before);
    expect(occupied(order.cells)).toEqual(occupied(column));
    expect([...order.cells.keys()].sort()).toEqual([...column.keys()].sort());
  });

  it("returns the placement it was given when no move lowers the demand", () => {
    const chain: Relation[] = [{ source: "a", target: "b" }, { source: "b", target: "c" }, { source: "c", target: "d" }];
    const order = orderSheetCells({ cells: column, relations: chain });
    expect(order.moved).toBe(false);
    expect(order.demand.after).toBe(order.demand.before);
    expect([...order.cells]).toEqual([...column].sort(([left], [right]) => (left < right ? -1 : 1)));
    expect(orderSheetCells({ cells: column, relations: [] }).moved).toBe(false);
    expect(orderSheetCells({ cells: cellsOf([["a", 0, 0]]), relations: [{ source: "a", target: "a" }] }).moved).toBe(false);
  });

  // Three bands of two columns: the top band talks to the bottom one, across the middle band.
  const banded = cellsOf([
    ["t1", 0, 0], ["t2", 1, 0],
    ["m1", 0, 1], ["m2", 1, 1], ["m3", 0, 2], ["m4", 1, 2],
    ["b1", 0, 3], ["b2", 1, 3],
  ]);
  const groups: SheetSpan[] = [
    { col: 0, row: 0, cols: 2, rows: 1 },
    { col: 0, row: 1, cols: 2, rows: 2 },
    { col: 0, row: 3, cols: 2, rows: 1 },
  ];
  const across: Relation[] = [{ source: "t1", target: "b1" }, { source: "t2", target: "b2" }, { source: "t1", target: "b2" }, { source: "m1", target: "m3" }];

  it("chooses the same card swaps when the frames are listed in reverse order", () => {
    const cells = cellsOf([["0", 0, 0], ["1", 1, 0], ["2", 2, 0], ["3", 0, 1], ["4", 1, 1], ["5", 2, 1]]);
    const groups = [{ col: 0, row: 0, cols: 3, rows: 1 }, { col: 0, row: 1, cols: 3, rows: 1 }];
    const input = { cells, relations: [{ source: "1", target: "3" }], keep: { bands: true } };
    const forward = orderSheetCells({ ...input, groups });
    const reverse = orderSheetCells({ ...input, groups: [...groups].reverse() });
    expect(forward.moved).toBe(true);
    expect(reverse.cells).toEqual(forward.cells);
    expect(reverse.groups).toEqual([...forward.groups].reverse());
  });

  it("moves a band next to the band it talks to, and every card with its group", () => {
    const order = orderSheetCells({ cells: banded, groups, relations: across });
    expect(order.moved).toBe(true);
    expect(order.demand.after).toBeLessThan(order.demand.before);
    // The groups keep their size, the bands still fill the same rows, no two groups share a cell.
    expect(order.groups.map((span) => [span.cols, span.rows])).toEqual(groups.map((span) => [span.cols, span.rows]));
    expect(occupied(order.cells)).toEqual(occupied(banded));
    const groupOf = (id: string, cells: ReadonlyMap<string, SheetCell>, spans: readonly SheetSpan[]): number => spans.findIndex((span) => inside(cells.get(id)!, span));
    for (const id of banded.keys()) expect(groupOf(id, order.cells, order.groups)).toBe(groupOf(id, banded, groups));
    // The two bands that talk are now neighbours: no relation passes a row of the middle band.
    expect(Math.abs(order.groups[0]!.row - order.groups[2]!.row)).toBe(1);
  });

  it("keeps what the host says keeps its order", () => {
    const kept = orderSheetCells({ cells: banded, groups, relations: across, keep: { bands: true, groups: true, cards: true } });
    expect(kept.moved).toBe(false);
    const bandsKept = orderSheetCells({ cells: banded, groups, relations: across, keep: { bands: true } });
    expect(bandsKept.groups.map((span) => span.row)).toEqual(groups.map((span) => span.row));
    // A group whose order is a sequence keeps every card on its cell of the group, wherever the group goes.
    const staged = groups.map((span, index) => (index === 1 ? { ...span, fixed: true } : span));
    const order = orderSheetCells({ cells: banded, groups: staged, relations: [...across, { source: "m4", target: "t1" }, { source: "m4", target: "t2" }] });
    for (const id of ["m1", "m2", "m3", "m4"]) {
      expect(order.cells.get(id)!.col - order.groups[1]!.col).toBe(banded.get(id)!.col - groups[1]!.col);
      expect(order.cells.get(id)!.row - order.groups[1]!.row).toBe(banded.get(id)!.row - groups[1]!.row);
    }
    expect(order.groups[1]!.fixed).toBe(true);
  });

  it("trades the places of two groups of one band, and carries a nested group with its frame", () => {
    // One band: a group of two columns left of a group of one; a card under them talks to the left group's far card.
    const cells = cellsOf([["l1", 0, 0], ["l2", 1, 0], ["r1", 2, 0], ["u1", 0, 1], ["u2", 1, 1], ["u3", 2, 1]]);
    const spans: SheetSpan[] = [
      { col: 0, row: 0, cols: 2, rows: 1 },
      { col: 2, row: 0, cols: 1, rows: 1 },
      { col: 1, row: 0, cols: 1, rows: 1 }, // nested in the first group, round l2
      { col: 0, row: 1, cols: 3, rows: 1 },
    ];
    const relations: Relation[] = [{ source: "r1", target: "u1" }, { source: "l1", target: "u3" }, { source: "l2", target: "u3" }];
    const order = orderSheetCells({ cells, groups: spans, relations, keep: { cards: true, bands: true } });
    expect(order.moved).toBe(true);
    expect(order.groups[1]!.col).toBe(0);
    expect(order.groups[0]!.col).toBe(1);
    // The nested frame is still round the same card, at the same place in its outer frame.
    expect(order.groups[2]!.col - order.groups[0]!.col).toBe(1);
    expect(inside(order.cells.get("l2")!, order.groups[2]!)).toBe(true);
    expect(order.cells.get("r1")).toEqual({ col: 0, row: 0 });
  });

  it("gives the same order whatever the order of the records", () => {
    const first = orderSheetCells({ cells: banded, groups, relations: across });
    const second = orderSheetCells({ cells: new Map([...banded].reverse()), groups, relations: [...across].reverse() });
    expect([...second.cells]).toEqual([...first.cells]);
    expect(second.groups).toEqual(first.groups);
    expect(second.demand).toEqual(first.demand);
  });

  it("counts the crossings of the straight lines when the host weighs them", () => {
    // Three bands of three cards. The demand alone leaves two relations crossed: uncrossing them costs
    // as much travel as it saves.
    const cells = cellsOf([["a", 0, 0], ["b", 1, 0], ["c", 2, 0], ["d", 0, 1], ["e", 1, 1], ["f", 2, 1], ["g", 0, 2], ["h", 1, 2], ["i", 2, 2]]);
    const spans: SheetSpan[] = [0, 1, 2].map((row) => ({ col: 0, row, cols: 3, rows: 1 }));
    const relations: Relation[] = [{ source: "d", target: "b" }, { source: "c", target: "d" }, { source: "a", target: "h" }];
    const turn = (order: ReadonlyMap<string, SheetCell>, a: string, b: string, p: string): number => {
      const from = order.get(a)!, to = order.get(b)!, at = order.get(p)!;
      return Math.sign((to.col - from.col) * (at.row - from.row) - (to.row - from.row) * (at.col - from.col));
    };
    const straight = (order: ReadonlyMap<string, SheetCell>): number => {
      let count = 0;
      for (let i = 0; i < relations.length; i += 1) for (let j = i + 1; j < relations.length; j += 1) {
        const first = relations[i]!, second = relations[j]!;
        if (new Set([first.source, first.target, second.source, second.target]).size < 4) continue;
        if (turn(order, first.source, first.target, second.source) * turn(order, first.source, first.target, second.target) < 0
          && turn(order, second.source, second.target, first.source) * turn(order, second.source, second.target, first.target) < 0) count += 1;
      }
      return count;
    };
    const plain = orderSheetCells({ cells, groups: spans, relations, keep: { bands: true } });
    const weighed = orderSheetCells({ cells, groups: spans, relations, keep: { bands: true }, crossings: 4 });
    expect(straight(plain.cells)).toBe(1);
    expect(straight(weighed.cells)).toBe(0);
    expect(weighed.groups.map((span) => span.row)).toEqual([0, 1, 2]);
  });

  it("keeps a pinned card on its cell and orders the others round it", () => {
    const free = orderSheetCells({ cells: column, relations: far });
    // Without a pin both ends of the long relations move.
    expect(key(free.cells.get("a")!)).not.toBe(key(column.get("a")!));
    const order = orderSheetCells({ cells: column, relations: far, pinned: ["a", "f"] });
    expect(order.moved).toBe(true);
    expect(order.cells.get("a")).toEqual(column.get("a"));
    expect(order.cells.get("f")).toEqual(column.get("f"));
    expect(occupied(order.cells)).toEqual(occupied(column));
    expect(order.demand.after).toBe(demand(order.cells, far));
    expect(order.demand.after).toBeLessThan(order.demand.before);
    // The pins cost something: the free order is at least as low.
    expect(free.demand.after).toBeLessThanOrEqual(order.demand.after);
    // An id that is no card of the sheet pins nothing.
    expect([...orderSheetCells({ cells: column, relations: far, pinned: ["zz"] }).cells]).toEqual([...free.cells]);
  });

  it("returns the placement it was given when every card is pinned", () => {
    const order = orderSheetCells({ cells: column, relations: far, pinned: column.keys() });
    expect(order.moved).toBe(false);
    expect([...order.cells]).toEqual([...column].sort(([left], [right]) => (left < right ? -1 : 1)));
  });

  it("does not move a band or a group that holds a pinned card", () => {
    const across: Relation[] = [{ source: "t1", target: "b1" }, { source: "t2", target: "b2" }, { source: "t1", target: "b2" }];
    const free = orderSheetCells({ cells: banded, groups, relations: across });
    // The top band and the bottom one come together: one of them moves.
    expect(free.groups.map((span) => span.row)).not.toEqual(groups.map((span) => span.row));
    for (const pin of ["t1", "m2", "b2"]) {
      const order = orderSheetCells({ cells: banded, groups, relations: across, pinned: [pin] });
      expect(order.cells.get(pin)).toEqual(banded.get(pin));
      for (const [id, cell] of order.cells) expect(inside(cell, order.groups[id.startsWith("t") ? 0 : id.startsWith("m") ? 1 : 2]!)).toBe(true);
    }
    // A pin in the middle band holds the three bands: moving any of them would shift it.
    const held = orderSheetCells({ cells: banded, groups, relations: across, pinned: ["m2"] });
    expect(held.groups.map((span) => span.row)).toEqual(groups.map((span) => span.row));
  });
});
