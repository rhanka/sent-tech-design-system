import { describe, expect, it, vi } from "vitest";
import * as routing from "../../src/layout/route.js";
import {
  orderArchimateSheet,
  routeArchimateSheet,
  type ArchimateSheetFrame,
  type ArchimateSheetRelation,
  type ArchimateSheetRoutes,
} from "../../src/presentation/archimate-sheet.js";

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
type Point = { readonly x: number; readonly y: number };

const W = 260, H = 146.25, GX = 72, GY = 168, PAD = 14;
const cell = (col: number, row: number): Box => ({ x: GX + col * (W + GX), y: GY + row * (H + GY), width: W, height: H });
const rel = (id: string, source: string, target: string): ArchimateSheetRelation => ({ id, source, target });
/** The frame a host paints round the cells `cols` × `rows` from (`col`, `row`), with its tab over its first card. */
const frame = (col: number, row: number, cols: number, rows: number, tab = 120): ArchimateSheetFrame => {
  const first = cell(col, row), last = cell(col + cols - 1, row + rows - 1);
  return {
    rect: { x: first.x - PAD, y: first.y - 58, width: last.x + W - first.x + 2 * PAD, height: last.y + H - first.y + 102 },
    title: { x: first.x - PAD, y: first.y - 58, width: tab, height: 44 },
  };
};
const runs = (route: readonly Point[]) => route.slice(1).map((point, index) => {
  const a = route[index]!, horizontal = Math.abs(a.y - point.y) < 1e-6;
  return { horizontal, at: horizontal ? a.y : a.x, lo: horizontal ? Math.min(a.x, point.x) : Math.min(a.y, point.y), hi: horizontal ? Math.max(a.x, point.x) : Math.max(a.y, point.y) };
});
const crossings = (routes: ReadonlyMap<string, readonly Point[]>): number => {
  const all = [...routes.values()].map(runs);
  let count = 0;
  for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) {
    for (const a of all[i]!) for (const b of all[j]!) {
      if (a.horizontal === b.horizontal) continue;
      const [h, v] = a.horizontal ? [a, b] : [b, a];
      if (v.at > h.lo + 0.5 && v.at < h.hi - 0.5 && h.at > v.lo + 0.5 && h.at < v.hi - 0.5) count += 1;
    }
  }
  return count;
};
const length = (routes: ReadonlyMap<string, readonly Point[]>): number =>
  [...routes.values()].reduce((sum, route) => sum + runs(route).reduce((total, run) => total + run.hi - run.lo, 0), 0);
const onBorder = (point: Point, box: Box): boolean =>
  point.x >= box.x - 1e-6 && point.x <= box.x + box.width + 1e-6 && point.y >= box.y - 1e-6 && point.y <= box.y + box.height + 1e-6
  && (Math.abs(point.x - box.x) < 1e-6 || Math.abs(point.x - box.x - box.width) < 1e-6 || Math.abs(point.y - box.y) < 1e-6 || Math.abs(point.y - box.y - box.height) < 1e-6);
const within = (inner: Box, outer: Box): boolean =>
  inner.x >= outer.x - 1e-6 && inner.y >= outer.y - 1e-6 && inner.x + inner.width <= outer.x + outer.width + 1e-6 && inner.y + inner.height <= outer.y + outer.height + 1e-6;
const rectKey = (box: Box): string => `${String(box.x)},${String(box.y)},${String(box.width)},${String(box.height)}`;
const paintedBox = (placed: { readonly boxes: ReadonlyMap<string, Box>; readonly frames: readonly ArchimateSheetFrame[] }): { readonly width: number; readonly height: number; readonly aspect: number; readonly blank: number } => {
  const rects = [...placed.boxes.values(), ...placed.frames.map((each) => each.rect)];
  const width = Math.max(...rects.map((rect) => rect.x + rect.width)) - Math.min(...rects.map((rect) => rect.x));
  const height = Math.max(...rects.map((rect) => rect.y + rect.height)) - Math.min(...rects.map((rect) => rect.y));
  return { width, height, aspect: width / height, blank: width * height - [...placed.boxes.values()].reduce((sum, box) => sum + box.width * box.height, 0) };
};
/** The gaps between the rows of cards, top to bottom. */
const rowGaps = (boxes: ReadonlyMap<string, Box>): number[] => {
  const lines = [...new Set([...boxes.values()].map((box) => box.y))].sort((left, right) => left - right);
  return lines.slice(1).map((line, index) => line - lines[index]! - H);
};
const gridOf = (cols: number, rows: number): Map<string, Box> => {
  const boxes = new Map<string, Box>();
  for (let row = 0; row < rows; row += 1) for (let col = 0; col < cols; col += 1) boxes.set(`c${String(col)}r${String(row)}`, cell(col, row));
  return boxes;
};
/** Every route of a result joins the boxes the result says its cards stand on. */
const expectRoutesOnPlacement = (result: ArchimateSheetRoutes, relations: readonly ArchimateSheetRelation[]): void => {
  for (const relation of relations) {
    const route = result.routes.get(relation.id)!;
    expect(onBorder(route[0]!, result.placed!.boxes.get(relation.source)!)).toBe(true);
    expect(onBorder(route[route.length - 1]!, result.placed!.boxes.get(relation.target)!)).toBe(true);
  }
};

describe("routeArchimateSheet arrange", () => {
  // Fifteen cards filled in the order of the data: the cards of the first row talk to the last rows.
  const ids = Array.from({ length: 15 }, (_, index) => `n${String(index).padStart(2, "0")}`);
  const boxes = new Map<string, Box>(ids.map((id, index) => [id, cell(index % 3, Math.floor(index / 3))]));
  const relations = [
    rel("a", "n00", "n12"), rel("b", "n00", "n13"), rel("c", "n01", "n12"), rel("d", "n01", "n14"), rel("e", "n02", "n13"),
    rel("f", "n02", "n09"), rel("g", "n03", "n10"), rel("h", "n04", "n11"), rel("i", "n05", "n14"), rel("j", "n06", "n00"),
  ];

  it("bounds the routing work for an arranged client grid", () => {
    const routeEdges = vi.spyOn(routing, "routeEdges");
    try {
      const result = routeArchimateSheet({ boxes, relations, arrange: true });
      expect(result.routes.size).toBe(relations.length);
      // One given placement, two orders and four compaction attempts. Each can
      // make two searches for trays, then retry once outside the envelope.
      expect(routeEdges.mock.calls.length).toBeGreaterThan(2);
      expect(routeEdges.mock.calls.length).toBeLessThanOrEqual(28);
    } finally {
      routeEdges.mockRestore();
    }
  });

  it("leaves the cards where the host put them without the option", () => {
    const plain = routeArchimateSheet({ boxes, relations });
    expect(plain.placed).toBeUndefined();
    const off = routeArchimateSheet({ boxes, relations, arrange: false });
    expect(off.placed).toBeUndefined();
    expect([...off.routes]).toEqual([...plain.routes]);
    // The L1 behaviour searches one relation at a time: it has no tracks to check an order against.
    expect(routeArchimateSheet({ boxes, relations, trays: false, arrange: true }).placed).toBeUndefined();
  });

  it("orders the grid by what its relations ask of the gaps, and routes the order it kept", () => {
    const authored = routeArchimateSheet({ boxes, relations });
    const arranged = routeArchimateSheet({ boxes, relations, arrange: { rows: false } });
    const placed = arranged.placed!;
    expect(placed.moved).toBe(true);
    // The same cells, every card on one of them.
    expect([...placed.boxes.keys()].sort()).toEqual([...boxes.keys()].sort());
    expect([...placed.boxes.values()].map(rectKey).sort()).toEqual([...boxes.values()].map(rectKey).sort());
    for (const [id, at] of placed.cells) expect(placed.boxes.get(id)).toEqual(cell(at.col, at.row));
    expectRoutesOnPlacement(arranged, relations);
    expect(arranged.obstructed).toEqual([]);
    expect(crossings(arranged.routes)).toBeLessThanOrEqual(crossings(authored.routes));
    expect(length(arranged.routes)).toBeLessThan(0.7 * length(authored.routes));
  });

  it("says so when the order of the host is kept", () => {
    const chain = [rel("a", "n00", "n01"), rel("b", "n01", "n02"), rel("c", "n00", "n03"), rel("d", "n03", "n06")];
    const plain = routeArchimateSheet({ boxes, relations: chain });
    const arranged = routeArchimateSheet({ boxes, relations: chain, arrange: { rows: false } });
    expect(arranged.placed!.moved).toBe(false);
    expect(arranged.placed!.boxes).toBe(boxes);
    expect(arranged.placed!.cells.get("n07")).toEqual({ col: 1, row: 2 });
    expect([...arranged.routes]).toEqual([...plain.routes]);
  });

  it("does not order a sheet that stands on no grid", () => {
    const uneven = new Map(boxes);
    uneven.set("n04", { ...cell(1, 1), width: W + 40 });
    const arranged = routeArchimateSheet({ boxes: uneven, relations, arrange: true });
    expect(arranged.placed!.moved).toBe(false);
    expect(arranged.placed!.cells.size).toBe(0);
    expect([...arranged.routes]).toEqual([...routeArchimateSheet({ boxes: uneven, relations }).routes]);
  });

  it("does not depend on the order of the cards and the relations", () => {
    const first = routeArchimateSheet({ boxes, relations, arrange: true });
    const second = routeArchimateSheet({ boxes: new Map([...boxes].reverse()), relations: [...relations].reverse(), arrange: true });
    expect([...second.placed!.boxes].sort(([left], [right]) => (left < right ? -1 : 1))).toEqual([...first.placed!.boxes].sort(([left], [right]) => (left < right ? -1 : 1)));
    for (const relation of relations) expect(second.routes.get(relation.id)).toEqual(first.routes.get(relation.id));
  });

  describe("with frames", () => {
    // Three bands of three cards, each in its frame: the top band talks to the bottom one.
    const banded = new Map<string, Box>();
    for (let row = 0; row < 3; row += 1) for (let col = 0; col < 3; col += 1) banded.set(`${"tmb"[row]!}${String(col)}`, cell(col, row));
    const frames = [frame(0, 0, 3, 1), frame(0, 1, 3, 1), frame(0, 2, 3, 1)];
    const barriers = frames.map((each) => each.title!);
    const across = [rel("a", "t0", "b2"), rel("b", "t1", "b0"), rel("c", "t2", "b1"), rel("d", "t0", "b1"), rel("e", "m0", "m2")];
    const members = [["t0", "t1", "t2"], ["m0", "m1", "m2"], ["b0", "b1", "b2"]];

    it("moves a frame with its cards and its tab, and never a card out of its frame", () => {
      const authored = routeArchimateSheet({ boxes: banded, relations: across, frames, barriers });
      const arranged = routeArchimateSheet({ boxes: banded, relations: across, frames, barriers, arrange: { rows: false } });
      const placed = arranged.placed!;
      expect(placed.moved).toBe(true);
      expect(placed.frames).toHaveLength(frames.length);
      placed.frames.forEach((each, index) => {
        // Same size, tab at the same place in the frame, the barrier of the same index is that tab.
        expect([each.rect.width, each.rect.height]).toEqual([frames[index]!.rect.width, frames[index]!.rect.height]);
        expect([each.title!.x - each.rect.x, each.title!.y - each.rect.y, each.title!.width, each.title!.height])
          .toEqual([frames[index]!.title!.x - frames[index]!.rect.x, frames[index]!.title!.y - frames[index]!.rect.y, frames[index]!.title!.width, frames[index]!.title!.height]);
        expect(placed.barriers[index]).toEqual(each.title);
        for (const id of members[index]!) expect(within(placed.boxes.get(id)!, each.rect)).toBe(true);
        expect(placed.groups[index]).toMatchObject({ cols: 3, rows: 1 });
      });
      // The bands that talk are neighbours now: the middle band moved out of their way.
      expect(Math.abs(placed.groups[0]!.row - placed.groups[2]!.row)).toBe(1);
      expectRoutesOnPlacement(arranged, across);
      expect(arranged.obstructed).toEqual([]);
      expect(arranged.bandOverlaps).toEqual([]);
      expect(length(arranged.routes)).toBeLessThan(length(authored.routes));
      expect(crossings(arranged.routes)).toBeLessThanOrEqual(crossings(authored.routes));
    });

    it("keeps the bands, the frames of a band or the cards the host says keep their order", () => {
      const bandsKept = routeArchimateSheet({ boxes: banded, relations: across, frames, barriers, arrange: { bands: false, rows: false } });
      expect(bandsKept.placed!.frames.map((each) => each.rect.y)).toEqual(frames.map((each) => each.rect.y));
      const allKept = routeArchimateSheet({ boxes: banded, relations: across, frames, barriers, arrange: { bands: false, groups: false, cards: false, rows: false } });
      expect(allKept.placed!.moved).toBe(false);
      // The cards of an `ordered` frame keep their cells in it, wherever the frame goes.
      const staged = frames.map((each, index) => (index === 0 ? { ...each, ordered: true } : each));
      const arranged = routeArchimateSheet({ boxes: banded, relations: across, frames: staged, barriers, arrange: true });
      const top = arranged.placed!.frames[0]!;
      for (const id of members[0]!) expect(arranged.placed!.boxes.get(id)!.x - top.rect.x).toBe(banded.get(id)!.x - frames[0]!.rect.x);
    });

    it("does not order a sheet whose barriers are not the tabs of its frames", () => {
      const stray = { x: 0, y: 0, width: 20, height: 20 };
      const arranged = routeArchimateSheet({ boxes: banded, relations: across, frames, barriers: [...barriers, stray], arrange: true });
      expect(arranged.placed!.moved).toBe(false);
    });
  });

  it("orders the cells of a host that places by cell", () => {
    const cells = new Map(ids.map((id, index) => [id, { col: index % 3, row: Math.floor(index / 3) }]));
    const order = orderArchimateSheet({ cells, relations });
    const arranged = routeArchimateSheet({ boxes, relations, arrange: true });
    expect(order.moved).toBe(true);
    expect([...arranged.placed!.cells.keys()]).toEqual([...order.cells.keys()]);
    // The sheet keeps the order whose routes are the best: this one, or the one that weighs crossings.
    const weighed = orderArchimateSheet({ cells, relations, crossings: 4 });
    const same = (left: ReadonlyMap<string, unknown>, right: ReadonlyMap<string, unknown>): boolean => JSON.stringify([...left]) === JSON.stringify([...right]);
    expect(same(arranged.placed!.cells, order.cells) || same(arranged.placed!.cells, weighed.cells)).toBe(true);
  });

  it("tries a second order that weighs the crossings, and keeps the one that crosses less once routed", () => {
    // Three framed bands whose order stays. The demand alone leaves two relations crossed.
    const banded = new Map<string, Box>();
    for (let row = 0; row < 3; row += 1) for (let col = 0; col < 3; col += 1) banded.set(`${"tmb"[row]!}${String(col)}`, cell(col, row));
    const frames = [frame(0, 0, 3, 1), frame(0, 1, 3, 1), frame(0, 2, 3, 1)];
    const barriers = frames.map((each) => each.title!);
    const relations = [rel("a", "m0", "t1"), rel("b", "t2", "m0"), rel("c", "t0", "b1")];
    const cells = new Map([...banded.keys()].map((id) => [id, { col: Number(id[1]), row: "tmb".indexOf(id[0]!) }]));
    const spans = [0, 1, 2].map((row) => ({ col: 0, row, cols: 3, rows: 1 }));
    const byDemand = orderArchimateSheet({ cells, groups: spans, relations, keep: { bands: true } });
    const demandBoxes = new Map([...byDemand.cells].map(([id, at]) => [id, cell(at.col, at.row)]));
    const demandFrames = { boxes: demandBoxes, relations, frames, barriers };
    const arranged = routeArchimateSheet({ boxes: banded, relations, frames, barriers, arrange: { bands: false, rows: false } });
    expect(arranged.placed!.moved).toBe(true);
    expect(crossings(arranged.routes)).toBeLessThan(crossings(routeArchimateSheet(demandFrames).routes));
    expect(crossings(arranged.routes)).toBeLessThan(crossings(routeArchimateSheet({ boxes: banded, relations, frames, barriers }).routes));
    expect(arranged.obstructed).toEqual([]);
  });
});

describe("routeArchimateSheet closes the rows up", () => {
  const kept = { bands: false, groups: false, cards: false };

  it("gives back the room no relation holds, on a sheet taller than 16:9", () => {
    const boxes = gridOf(2, 5);
    const relations = [rel("a", "c0r0", "c1r0"), rel("b", "c0r1", "c0r2"), rel("c", "c1r3", "c1r4")];
    const open = routeArchimateSheet({ boxes, relations, arrange: { ...kept, rows: false } });
    const closed = routeArchimateSheet({ boxes, relations, arrange: kept });
    expect(open.placed!.moved).toBe(false);
    expect(rowGaps(open.placed!.boxes)).toEqual([GY, GY, GY, GY]);
    expect(closed.placed!.moved).toBe(true);
    // Two spacings between two rows of cards: a head run on each side.
    expect(rowGaps(closed.placed!.boxes)).toEqual([48, 48, 48, 48]);
    for (const [id, box] of closed.placed!.boxes) expect([box.x, box.width, box.height]).toEqual([boxes.get(id)!.x, W, H]);
    expect([...closed.placed!.cells]).toEqual([...open.placed!.cells]);
    expectRoutesOnPlacement(closed, relations);
    expect(closed.obstructed).toEqual([]);
    expect(closed.demands).toEqual([]);
    // A sparse sheet: far more than 15 % of its blank area goes.
    expect(paintedBox(closed.placed!).blank).toBeLessThan(0.85 * paintedBox(open.placed!).blank);
    expect(paintedBox(closed.placed!).aspect).toBeGreaterThan(paintedBox(open.placed!).aspect);
  });

  it("stops at 16:9 on a sheet that reaches it, and leaves a sheet already as wide alone", () => {
    const reaches = routeArchimateSheet({ boxes: gridOf(4, 3), relations: [rel("a", "c0r0", "c0r1"), rel("b", "c1r1", "c1r2")], arrange: kept });
    const aspect = paintedBox(reaches.placed!).aspect;
    expect(Math.abs(aspect / (16 / 9) - 1)).toBeLessThanOrEqual(0.02);
    const gaps = rowGaps(reaches.placed!.boxes);
    expect(gaps[0]).toBe(gaps[1]);
    expect(gaps[0]!).toBeGreaterThan(48);
    expect(gaps[0]!).toBeLessThan(GY);
    // A sheet without relations closes up too.
    expect(rowGaps(routeArchimateSheet({ boxes: gridOf(4, 3), relations: [], arrange: kept }).placed!.boxes)).toEqual(gaps);
    const wide = routeArchimateSheet({ boxes: gridOf(5, 2), relations: [rel("a", "c0r0", "c0r1")], arrange: kept });
    expect(wide.placed!.moved).toBe(false);
    expect(rowGaps(wide.placed!.boxes)).toEqual([GY]);
  });

  it("keeps in a gap the room its routes hold", () => {
    // Four relations cross over in the first gap, each on a level of its own.
    const boxes = gridOf(4, 4);
    const relations = [rel("a", "c0r0", "c3r1"), rel("b", "c1r0", "c2r1"), rel("c", "c2r0", "c0r1"), rel("d", "c3r0", "c1r1"), rel("e", "c0r2", "c0r3")];
    const open = routeArchimateSheet({ boxes, relations });
    const levels = new Set<number>();
    for (const route of open.routes.values()) for (const run of runs(route)) if (run.horizontal && run.hi - run.lo > 1e-6 && run.at > GY + H && run.at < 2 * GY + H) levels.add(run.at);
    expect(levels.size).toBeGreaterThan(1);
    const closed = routeArchimateSheet({ boxes, relations, arrange: kept });
    const gaps = rowGaps(closed.placed!.boxes);
    expect(gaps[0]).toBe(48 + (levels.size - 1) * 24);
    expect(gaps.slice(1)).toEqual([48, 48]);
    expect(closed.obstructed).toEqual([]);
    expect(closed.demands).toEqual([]);
    expect(crossings(closed.routes)).toBeLessThanOrEqual(crossings(open.routes));
  });

  it("keeps the margins of every frame round its cards, and a spacing between two frames", () => {
    const boxes = gridOf(2, 4);
    const frames = [frame(0, 0, 2, 1), frame(0, 1, 2, 2), frame(0, 3, 2, 1)];
    const barriers = frames.map((each) => each.title!);
    const relations = [rel("a", "c0r0", "c0r1"), rel("b", "c1r2", "c1r3"), rel("c", "c0r1", "c1r2")];
    const closed = routeArchimateSheet({ boxes, relations, frames, barriers, arrange: kept });
    const placed = closed.placed!;
    expect(placed.moved).toBe(true);
    // 44 under the last row of a frame, a spacing between two walls, 58 over the first row of the next: 126.
    expect(rowGaps(placed.boxes)).toEqual([126, 48, 126]);
    const rowsOfFrame = [[0, 0], [1, 2], [3, 3]];
    placed.frames.forEach((each, index) => {
      const first = placed.boxes.get(`c0r${String(rowsOfFrame[index]![0])}`)!, last = placed.boxes.get(`c1r${String(rowsOfFrame[index]![1])}`)!;
      expect(first.y - each.rect.y).toBe(58);
      expect(each.rect.y + each.rect.height - last.y - H).toBe(44);
      expect([each.rect.x, each.rect.width]).toEqual([frames[index]!.rect.x, frames[index]!.rect.width]);
      expect(placed.barriers[index]).toEqual({ ...frames[index]!.title!, y: each.rect.y });
    });
    expect(placed.frames[1]!.rect.y - placed.frames[0]!.rect.y - placed.frames[0]!.rect.height).toBe(24);
    expect(closed.bandOverlaps).toEqual([]);
    expect(closed.obstructed).toEqual([]);
    expectRoutesOnPlacement(closed, relations);
  });

  it("takes what it removed off the bounds the host gave", () => {
    const boxes = gridOf(2, 5);
    const bounds = { x: 0, y: 0, width: 2 * (W + GX) + GX, height: 5 * (H + GY) + GY };
    // The two ends of each relation stand far apart and keep their cells: the routes travel the rows.
    const relations = [rel("a", "c0r0", "c0r4"), rel("b", "c1r0", "c1r3"), rel("c", "c0r1", "c1r4")];
    const closed = routeArchimateSheet({ boxes, relations, bounds, arrange: kept });
    const removed = 4 * GY - rowGaps(closed.placed!.boxes).reduce((sum, gap) => sum + gap, 0);
    expect(removed).toBeGreaterThan(0);
    for (const route of closed.routes.values()) for (const point of route) {
      expect(point.y).toBeLessThanOrEqual(bounds.height - removed + 1e-6);
      expect(point.x).toBeLessThanOrEqual(bounds.width + 1e-6);
    }
    expect(closed.obstructed).toEqual([]);
  });
});

describe("routeArchimateSheet respects what the author wrote", () => {
  // Fifteen cards filled in the order of the data: the cards of the first row talk to the last rows.
  const ids = Array.from({ length: 15 }, (_, index) => `n${String(index).padStart(2, "0")}`);
  const boxes = new Map<string, Box>(ids.map((id, index) => [id, cell(index % 3, Math.floor(index / 3))]));
  const relations = [
    rel("a", "n00", "n12"), rel("b", "n00", "n13"), rel("c", "n01", "n12"), rel("d", "n01", "n14"), rel("e", "n02", "n13"),
    rel("f", "n02", "n09"), rel("g", "n03", "n10"), rel("h", "n04", "n11"), rel("i", "n05", "n14"), rel("j", "n06", "n00"),
  ];
  const cellsOf = (result: ArchimateSheetRoutes): string => [...result.placed!.cells].map(([id, at]) => `${id}:${String(at.col)},${String(at.row)}`).join(" ");
  const movedIds = (result: ArchimateSheetRoutes, from: ReadonlyMap<string, Box>): string[] =>
    [...from.keys()].filter((id) => rectKey(result.placed!.boxes.get(id)!) !== rectKey(from.get(id)!)).sort();
  // The sheet as nobody wrote it: every card may move. These three do.
  const free = routeArchimateSheet({ boxes, relations, arrange: { rows: false } });
  const written = ["n00", "n13", "n14"];

  it("keeps the cells the author wrote and orders the other cards, without any option", () => {
    for (const id of written) expect(movedIds(free, boxes)).toContain(id);
    for (const arrange of [true, { rows: false }] as const) {
      const respected = routeArchimateSheet({ boxes, relations, authored: { cells: written }, arrange });
      const placed = respected.placed!;
      for (const id of written) {
        expect(placed.cells.get(id)).toEqual({ col: ids.indexOf(id) % 3, row: Math.floor(ids.indexOf(id) / 3) });
        expect(placed.boxes.get(id)!.x).toBe(boxes.get(id)!.x);
      }
      // The rest is ordered round them.
      expect(placed.moved).toBe(true);
      expect(placed.override).toBeUndefined();
      expect(placed.overridden).toBeUndefined();
      expectRoutesOnPlacement(respected, relations);
      expect(respected.obstructed).toEqual([]);
    }
    const respected = routeArchimateSheet({ boxes, relations, authored: { cells: written }, arrange: { rows: false } });
    expect(movedIds(respected, boxes).filter((id) => written.includes(id))).toEqual([]);
    expect(movedIds(respected, boxes).length).toBeGreaterThan(0);
    expect(length(respected.routes)).toBeLessThan(length(routeArchimateSheet({ boxes, relations }).routes));
  });

  it("moves no card of a sheet whose every cell is written", () => {
    const respected = routeArchimateSheet({ boxes, relations, authored: { cells: true }, arrange: { rows: false } });
    expect(respected.placed!.moved).toBe(false);
    expect(respected.placed!.boxes).toBe(boxes);
    // The rows may still close up: every card stays on its cell.
    const closed = routeArchimateSheet({ boxes, relations, authored: { cells: true }, arrange: true });
    expect(cellsOf(closed)).toBe(cellsOf(respected));
    for (const [id, box] of closed.placed!.boxes) expect(box.x).toBe(boxes.get(id)!.x);
    // An id that is no card of the sheet is no declaration.
    expect(cellsOf(routeArchimateSheet({ boxes, relations, authored: { cells: ["zz"] }, arrange: { rows: false } }))).toBe(cellsOf(free));
  });

  it("reads a declaration generously: in doubt the cards stay", () => {
    // A host in plain JavaScript that declares with another value than true still declares.
    for (const cells of ["all", 1, {}] as const) {
      const respected = routeArchimateSheet({ boxes, relations, authored: { cells: cells as unknown as boolean }, arrange: { rows: false } });
      expect(respected.placed!.moved).toBe(false);
    }
    for (const cells of [false, undefined, null, 0, "", []] as const) {
      expect(cellsOf(routeArchimateSheet({ boxes, relations, authored: { cells: cells as unknown as boolean }, arrange: { rows: false } }))).toBe(cellsOf(free));
    }
  });

  it("reads what the author wrote with arrange only", () => {
    const plain = routeArchimateSheet({ boxes, relations });
    const declared = routeArchimateSheet({ boxes, relations, authored: { cells: written, grouping: true, captions: true } });
    expect(declared.placed).toBeUndefined();
    expect([...declared.routes]).toEqual([...plain.routes]);
  });

  describe("the override", () => {
    it("is the requester's word: true, and nothing else", () => {
      const respected = routeArchimateSheet({ boxes, relations, authored: { cells: written }, arrange: { rows: false } });
      for (const override of [false, undefined, "true", 1, "override", {}] as const) {
        const result = routeArchimateSheet({ boxes, relations, authored: { cells: written }, arrange: { rows: false, override: override as unknown as boolean } });
        expect(cellsOf(result)).toBe(cellsOf(respected));
        expect(result.placed!.override).toBeUndefined();
        expect(result.placed!.overridden).toBeUndefined();
      }
      // Every other option of the sheet leaves the authored cells where they are.
      for (const arrange of [true, { bands: true, groups: true, cards: true, rows: true }, { rows: false }] as const) {
        const result = routeArchimateSheet({ boxes, relations, authored: { cells: written }, arrange });
        for (const id of written) expect(result.placed!.cells.get(id)).toEqual(respected.placed!.cells.get(id));
        expect(result.placed!.override).toBeUndefined();
      }
    });

    it("orders the authored cells too, and lists every authored card it moved", () => {
      const overridden = routeArchimateSheet({ boxes, relations, authored: { cells: written }, arrange: { rows: false, override: true } });
      const placed = overridden.placed!;
      // The same sheet as the one nobody wrote.
      expect(cellsOf(overridden)).toBe(cellsOf(free));
      expect([...overridden.routes]).toEqual([...free.routes]);
      expect(placed.override).toBe(true);
      expect(placed.overridden!.frames).toEqual([]);
      expect(placed.overridden!.cards.map((card) => card.id)).toEqual(written);
      for (const card of placed.overridden!.cards) {
        expect(card.from).toEqual({ col: ids.indexOf(card.id) % 3, row: Math.floor(ids.indexOf(card.id) / 3) });
        expect(card.to).toEqual(placed.cells.get(card.id));
        expect(card.to).not.toEqual(card.from);
        expect(placed.boxes.get(card.id)).toEqual(cell(card.to.col, card.to.row));
      }
      // A card nobody wrote the cell of is not in the list, wherever it went; an authored card that stayed is not either.
      const all = routeArchimateSheet({ boxes, relations, authored: { cells: true }, arrange: { rows: false, override: true } });
      expect(all.placed!.overridden!.cards.map((card) => card.id)).toEqual(movedIds(free, boxes));
      expect(all.placed!.overridden!.cards.map((card) => card.id)).not.toContain("n01");
    });

    it("says it was used when it moved nothing the author wrote", () => {
      const none = routeArchimateSheet({ boxes, relations, arrange: { rows: false, override: true } });
      expect(none.placed!.override).toBe(true);
      expect(none.placed!.overridden).toEqual({ cards: [], frames: [] });
      expect(cellsOf(none)).toBe(cellsOf(free));
      // A sheet on no grid moves nothing: the report is there, empty.
      const uneven = new Map(boxes);
      uneven.set("n04", { ...cell(1, 1), width: W + 40 });
      const still = routeArchimateSheet({ boxes: uneven, relations, authored: { cells: true }, arrange: { override: true } });
      expect(still.placed!.moved).toBe(false);
      expect(still.placed!.override).toBe(true);
      expect(still.placed!.overridden).toEqual({ cards: [], frames: [] });
      // Without tracks there is no order to check, and no placement to report.
      expect(routeArchimateSheet({ boxes, relations, trays: false, authored: { cells: true }, arrange: { override: true } }).placed).toBeUndefined();
    });
  });

  describe("with frames", () => {
    // Three bands of three cards, each in its frame: the top band talks to the bottom one.
    const banded = new Map<string, Box>();
    for (let row = 0; row < 3; row += 1) for (let col = 0; col < 3; col += 1) banded.set(`${"tmb"[row]!}${String(col)}`, cell(col, row));
    const frames = [frame(0, 0, 3, 1), frame(0, 1, 3, 1), frame(0, 2, 3, 1)];
    const barriers = frames.map((each) => each.title!);
    const across = [rel("a", "t0", "b2"), rel("b", "t1", "b0"), rel("c", "t2", "b1"), rel("d", "t0", "b1"), rel("e", "m0", "m2")];
    const sheet = { boxes: banded, relations: across, frames, barriers };
    const unwritten = routeArchimateSheet({ ...sheet, arrange: { rows: false } });

    it("keeps the bands and the frames of a grouping the author wrote, and orders the cards inside them", () => {
      // Nobody wrote it: the middle band moves out of the way.
      expect(unwritten.placed!.groups.map((span) => span.row)).not.toEqual([0, 1, 2]);
      const respected = routeArchimateSheet({ ...sheet, authored: { grouping: true }, arrange: { rows: false } });
      const placed = respected.placed!;
      expect(placed.groups.map((span) => [span.col, span.row])).toEqual([[0, 0], [0, 1], [0, 2]]);
      expect(placed.frames.map((each) => each.rect)).toEqual(frames.map((each) => each.rect));
      expect(placed.barriers).toEqual(barriers);
      // The same sheet as the flags that keep the bands and the groups.
      expect(cellsOf(respected)).toBe(cellsOf(routeArchimateSheet({ ...sheet, arrange: { bands: false, groups: false, rows: false } })));
      expect(placed.moved).toBe(true);
      for (const [id, at] of placed.cells) expect(at.row).toBe("tmb".indexOf(id[0]!));
      expect(placed.override).toBeUndefined();
      // Declared with another value than true, the grouping is still declared.
      expect(cellsOf(routeArchimateSheet({ ...sheet, authored: { grouping: "written" as unknown as boolean }, arrange: { rows: false } }))).toBe(cellsOf(respected));
    });

    it("requires an own override flag to move authored bands", () => {
      const arrange = Object.assign(Object.create({ override: true }), { rows: false });
      const { placed } = routeArchimateSheet({ ...sheet, authored: { grouping: true }, arrange });
      expect(placed!.override).toBeUndefined();
      expect(placed!.groups.map(span => span.row)).toEqual([0, 1, 2]);
    });

    it("moves an authored grouping with the override only, and lists the frames it moved", () => {
      const overridden = routeArchimateSheet({ ...sheet, authored: { grouping: true }, arrange: { rows: false, override: true } });
      const placed = overridden.placed!;
      expect(cellsOf(overridden)).toBe(cellsOf(unwritten));
      expect(placed.override).toBe(true);
      expect(placed.overridden!.cards).toEqual([]);
      const moved = placed.overridden!.frames;
      expect(moved.length).toBeGreaterThan(0);
      for (const entry of moved) {
        expect(entry.from).toEqual({ col: 0, row: entry.index, cols: 3, rows: 1 });
        expect(entry.to).toEqual({ col: placed.groups[entry.index]!.col, row: placed.groups[entry.index]!.row, cols: 3, rows: 1 });
        expect(entry.to.row).not.toBe(entry.from.row);
      }
      // Every frame that stands on other cells is listed, and no other.
      expect(moved.map((entry) => entry.index)).toEqual([0, 1, 2].filter((index) => placed.groups[index]!.row !== index));
      // A grouping nobody wrote is no authored frame: the same move, nothing to list.
      expect(routeArchimateSheet({ ...sheet, arrange: { rows: false, override: true } }).placed!.overridden).toEqual({ cards: [], frames: [] });
    });

    it("keeps the flags of the requester under the override", () => {
      const overridden = routeArchimateSheet({ ...sheet, authored: { grouping: true }, arrange: { bands: false, rows: false, override: true } });
      expect(overridden.placed!.groups.map((span) => span.row)).toEqual([0, 1, 2]);
      expect(overridden.placed!.overridden!.frames).toEqual([]);
    });

    it("lists the cards of an ordered frame the override took out of their order", () => {
      const staged = frames.map((each, index) => (index === 0 ? { ...each, ordered: true } : each));
      const respected = routeArchimateSheet({ ...sheet, frames: staged, arrange: { rows: false } });
      const top = respected.placed!.groups[0]!;
      // The frame may move; its cards keep their place in it.
      for (const id of ["t0", "t1", "t2"]) expect(respected.placed!.cells.get(id)).toEqual({ col: top.col + Number(id[1]), row: top.row });
      expect(top.fixed).toBe(true);
      const overridden = routeArchimateSheet({ ...sheet, frames: staged, arrange: { rows: false, override: true } });
      const placed = overridden.placed!;
      expect(cellsOf(overridden)).toBe(cellsOf(unwritten));
      expect(placed.groups[0]!.fixed).toBe(true);
      const out = ["t0", "t1", "t2"].filter((id) => placed.cells.get(id)!.col - placed.groups[0]!.col !== Number(id[1]));
      expect(out.length).toBeGreaterThan(0);
      expect(placed.overridden!.cards.map((card) => card.id)).toEqual(out);
      for (const card of placed.overridden!.cards) expect(card.to).toEqual(placed.cells.get(card.id));
    });

    it("does not list the cards of an ordered frame that moved as a whole", () => {
      // The middle band is the sequence: the override moves it out of the way, its cards in their order.
      const staged = frames.map((each, index) => (index === 1 ? { ...each, ordered: true } : each));
      const talk = across.filter((relation) => relation.id !== "e");
      const overridden = routeArchimateSheet({ ...sheet, relations: talk, frames: staged, arrange: { cards: false, rows: false, override: true } });
      const placed = overridden.placed!;
      expect(placed.groups[1]!.row).not.toBe(1);
      for (const id of ["m0", "m1", "m2"]) expect(placed.cells.get(id)).toEqual({ col: Number(id[1]), row: placed.groups[1]!.row });
      expect(placed.overridden).toEqual({ cards: [], frames: [] });
    });
  });

  describe("captions", () => {
    const kept = { bands: false, groups: false, cards: false };
    const boxes = gridOf(2, 5);
    const relations = [rel("a", "c0r0", "c1r0"), rel("b", "c0r1", "c0r2"), rel("c", "c1r3", "c1r4")];

    it("keeps the room of a caption under its card: the gap under its row does not close", () => {
      expect(rowGaps(routeArchimateSheet({ boxes, relations, arrange: kept }).placed!.boxes)).toEqual([48, 48, 48, 48]);
      expect(rowGaps(routeArchimateSheet({ boxes, relations, authored: { captions: ["c0r1"] }, arrange: kept }).placed!.boxes)).toEqual([48, GY, 48, 48]);
      expect(rowGaps(routeArchimateSheet({ boxes, relations, authored: { captions: ["c1r0", "c0r3"] }, arrange: kept }).placed!.boxes)).toEqual([GY, 48, 48, GY]);
      // A caption under every card: the rows stay where the host put them.
      const every = routeArchimateSheet({ boxes, relations, authored: { captions: true }, arrange: kept });
      expect(every.placed!.moved).toBe(false);
      expect(rowGaps(every.placed!.boxes)).toEqual([GY, GY, GY, GY]);
    });

    it("keeps that room under the override too", () => {
      const overridden = routeArchimateSheet({ boxes, relations, authored: { captions: ["c0r1"] }, arrange: { ...kept, override: true } });
      expect(rowGaps(overridden.placed!.boxes)).toEqual([48, GY, 48, 48]);
      expect(overridden.placed!.overridden).toEqual({ cards: [], frames: [] });
    });

    it("follows a captioned card to the row the order gives it", () => {
      // The two ends of each relation stand far apart: the cards move, the caption goes with its card.
      const far = [rel("a", "c0r0", "c0r4"), rel("b", "c1r0", "c1r3"), rel("c", "c0r1", "c1r4")];
      const arranged = routeArchimateSheet({ boxes, relations: far, authored: { captions: ["c0r0"] }, arrange: true });
      const placed = arranged.placed!;
      const row = placed.cells.get("c0r0")!.row;
      expect(row).not.toBe(0);
      expect(row).toBeLessThan(4);
      const gaps = rowGaps(placed.boxes);
      expect(gaps[row]).toBe(GY);
      expect(gaps.filter((gap) => gap < GY)).toHaveLength(3);
    });
  });
});

describe("routeArchimateSheet ends under a tab", () => {
  it("moves every end whose head would stand under the tab, the ones the spread brings there too", () => {
    // Three relations leave the first card of a frame by its top side, under the tab for two of them.
    // The two that move give their ports back: the third one is spread to the centre, under the tab.
    const boxes = new Map<string, Box>();
    for (let row = 0; row < 2; row += 1) for (let col = 0; col < 3; col += 1) boxes.set(`c${String(col)}r${String(row)}`, cell(col, row));
    const band = frame(0, 1, 3, 1, 150);
    const relations = [rel("a", "c0r1", "c0r0"), rel("b", "c0r1", "c1r0"), rel("c", "c0r1", "c2r0")];
    const { routes, obstructed } = routeArchimateSheet({ boxes, relations, barriers: [band.title!], frames: [band] });
    expect(obstructed).toEqual([]);
    const card = boxes.get("c0r1")!, tab = band.title!;
    for (const relation of relations) {
      const start = routes.get(relation.id)![0]!;
      const underTab = Math.abs(start.y - card.y) < 1e-6 && start.x < tab.x + tab.width + 8;
      expect(underTab).toBe(false);
      for (const run of runs(routes.get(relation.id)!)) {
        const crossesTab = run.horizontal
          ? run.at > tab.y && run.at < tab.y + tab.height && run.lo < tab.x + tab.width && run.hi > tab.x
          : run.at > tab.x && run.at < tab.x + tab.width && run.lo < tab.y + tab.height && run.hi > tab.y;
        expect(crossesTab).toBe(false);
      }
    }
  });
});
