import { describe, expect, it } from "vitest";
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
    const arranged = routeArchimateSheet({ boxes, relations, arrange: true });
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
    const arranged = routeArchimateSheet({ boxes, relations: chain, arrange: true });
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
      const arranged = routeArchimateSheet({ boxes: banded, relations: across, frames, barriers, arrange: true });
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
      const bandsKept = routeArchimateSheet({ boxes: banded, relations: across, frames, barriers, arrange: { bands: false } });
      expect(bandsKept.placed!.frames.map((each) => each.rect.y)).toEqual(frames.map((each) => each.rect.y));
      const allKept = routeArchimateSheet({ boxes: banded, relations: across, frames, barriers, arrange: { bands: false, groups: false, cards: false } });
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
    expect([...order.cells]).toEqual([...arranged.placed!.cells]);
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
