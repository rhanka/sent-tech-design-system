import { describe, expect, it } from "vitest";
import { routeArchimateSheet, type ArchimateSheetRelation } from "../../src/presentation/archimate-sheet.js";

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
type Point = { readonly x: number; readonly y: number };

const W = 260, H = 146.25, GAP = 72;
/** A grid of validated cards: `cell(col, row)`. */
const cell = (col: number, row: number): Box => ({ x: GAP + col * (W + GAP), y: GAP + row * (H + GAP), width: W, height: H });
const grid = (cols: number, rows: number) => {
  const boxes = new Map<string, Box>();
  for (let row = 0; row < rows; row += 1) for (let col = 0; col < cols; col += 1) boxes.set(`c${String(col)}r${String(row)}`, cell(col, row));
  return boxes;
};
const rel = (id: string, source: string, target: string): ArchimateSheetRelation => ({ id, source, target });
const key = (point: Point) => `${String(Math.round(point.x * 10) / 10)},${String(Math.round(point.y * 10) / 10)}`;
const ends = (routes: ReadonlyMap<string, readonly Point[]>) => [...routes.values()].flatMap((route) => [route[0]!, route.at(-1)!]);
/** True when the open segment a-b runs through the interior of `box`. */
const through = (a: Point, b: Point, box: Box): boolean => {
  const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x), top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
  return left < box.x + box.width - 0.5 && right > box.x + 0.5 && top < box.y + box.height - 0.5 && bottom > box.y + 0.5;
};
const onBorder = (point: Point, box: Box): boolean =>
  (Math.abs(point.x - box.x) < 1e-6 || Math.abs(point.x - box.x - box.width) < 1e-6 || Math.abs(point.y - box.y) < 1e-6 || Math.abs(point.y - box.y - box.height) < 1e-6) &&
  point.x >= box.x - 1e-6 && point.x <= box.x + box.width + 1e-6 && point.y >= box.y - 1e-6 && point.y <= box.y + box.height + 1e-6;
const crossings = (routes: ReadonlyMap<string, readonly Point[]>): number => {
  const all = [...routes.values()].map((route) => route.slice(1).map((point, index) => [route[index]!, point] as const));
  const side = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  let count = 0;
  for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) {
    for (const [a, b] of all[i]!) for (const [c, d] of all[j]!) if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) count += 1;
  }
  return count;
};

describe("routeArchimateSheet ports", () => {
  const boxes = grid(5, 2);
  const fan = [0, 1, 2, 3, 4].map((col) => rel(`r${String(col)}`, "c2r0", `c${String(col)}r1`));

  it("gives every relation end of a fan its own port, 24 apart, in the order of the opposite ends", () => {
    const { routes, crowded, obstructed } = routeArchimateSheet({ boxes, relations: fan });
    expect(crowded).toEqual([]);
    expect(obstructed).toEqual([]);
    const hub = boxes.get("c2r0")!;
    const ports = fan.map((relation) => routes.get(relation.id)![0]!);
    // All on the hub's south side, none shared.
    for (const port of ports) expect(port.y).toBeCloseTo(hub.y + hub.height, 6);
    expect(new Set(ports.map(key)).size).toBe(5);
    // Left target, left port: the fan never crosses itself on its way out.
    const xs = ports.map((port) => port.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    for (let index = 1; index < xs.length; index += 1) expect(xs[index]! - xs[index - 1]!).toBeCloseTo(24, 6);
    // Spread symmetrically about the centre of the side.
    expect((xs[0]! + xs[4]!) / 2).toBeCloseTo(hub.x + hub.width / 2, 6);
    expect(crossings(routes)).toBe(0);
  });

  it("shares no port across the whole sheet, each end sitting on the border of its own card", () => {
    const relations = [
      ...fan,
      rel("up0", "c0r1", "c0r0"), rel("up1", "c1r1", "c0r0"), rel("up2", "c4r1", "c0r0"),
      rel("row0", "c0r0", "c1r0"), rel("row1", "c1r0", "c2r0"), rel("far", "c0r0", "c4r0"),
    ];
    const { routes } = routeArchimateSheet({ boxes, relations });
    expect(routes.size).toBe(relations.length);
    const all = ends(routes);
    expect(new Set(all.map(key)).size).toBe(all.length);
    for (const relation of relations) {
      const route = routes.get(relation.id)!;
      expect(onBorder(route[0]!, boxes.get(relation.source)!)).toBe(true);
      expect(onBorder(route.at(-1)!, boxes.get(relation.target)!)).toBe(true);
    }
    // Two ports of one card side are never closer than the spacing.
    for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) {
      const distance = Math.hypot(all[i]!.x - all[j]!.x, all[i]!.y - all[j]!.y);
      expect(distance).toBeGreaterThanOrEqual(24 - 1e-6);
    }
  });

  it("keeps a straight run for the relation head at both ends", () => {
    const { routes } = routeArchimateSheet({ boxes, relations: fan });
    for (const route of routes.values()) {
      const first = Math.hypot(route[1]!.x - route[0]!.x, route[1]!.y - route[0]!.y);
      const last = Math.hypot(route.at(-1)!.x - route.at(-2)!.x, route.at(-1)!.y - route.at(-2)!.y);
      expect(first).toBeGreaterThanOrEqual(18);
      expect(last).toBeGreaterThanOrEqual(18);
    }
  });

  it("reports a side that cannot hold its ends 24 apart instead of hiding the shared port", () => {
    const narrow = new Map<string, Box>([["hub", { x: 400, y: 0, width: 80, height: 60 }]]);
    const relations: ArchimateSheetRelation[] = [];
    for (let index = 0; index < 8; index += 1) {
      narrow.set(`t${String(index)}`, { x: index * 120, y: 300, width: 80, height: 60 });
      relations.push(rel(`r${String(index)}`, "hub", `t${String(index)}`));
    }
    // Every end on the facing side (the L1 placement): eight ends on a side that holds two.
    const facing = routeArchimateSheet({ boxes: narrow, relations, trays: false });
    expect(facing.crowded).toHaveLength(1);
    expect(facing.crowded[0]).toMatchObject({ card: "hub", side: "south", required: 8 });
    expect(facing.crowded[0]!.fitted).toBeLessThan(8);
    // With the trays, the side gives its outermost ends to the two neighbouring sides: what is
    // left over capacity is still reported, never hidden.
    const { crowded, routes } = routeArchimateSheet({ boxes: narrow, relations });
    expect(crowded).toHaveLength(1);
    expect(crowded[0]).toMatchObject({ card: "hub", side: "south", required: 4, fitted: 2 });
    const hub = narrow.get("hub")!;
    const starts = relations.map((relation) => routes.get(relation.id)![0]!);
    expect(starts.filter((point) => point.x === hub.x)).toHaveLength(2);
    expect(starts.filter((point) => point.x === hub.x + hub.width)).toHaveLength(2);
  });
});

describe("routeArchimateSheet routes", () => {
  const boxes = grid(5, 4);
  const relations = [
    rel("a", "c0r0", "c4r3"), rel("b", "c1r0", "c1r3"), rel("c", "c2r0", "c2r2"), rel("d", "c4r0", "c0r3"),
    rel("e", "c0r1", "c3r1"), rel("f", "c3r0", "c3r2"), rel("g", "c2r1", "c2r3"),
  ];

  it("goes round every card: no route runs through a box, its own ends included", () => {
    const { routes, obstructed } = routeArchimateSheet({ boxes, relations });
    expect(obstructed).toEqual([]);
    for (const route of routes.values()) {
      for (let index = 1; index < route.length; index += 1) {
        const a = route[index - 1]!, b = route[index]!;
        expect(Math.abs(a.x - b.x) < 1e-6 || Math.abs(a.y - b.y) < 1e-6).toBe(true);
        for (const box of boxes.values()) expect(through(a, b, box)).toBe(false);
      }
    }
  });

  it("keeps parallel runs of two relations 24 apart", () => {
    const { routes } = routeArchimateSheet({ boxes, relations });
    const segments = [...routes.entries()].flatMap(([id, route]) => route.slice(1).map((point, index) => ({ id, a: route[index]!, b: point })));
    for (const left of segments) for (const right of segments) {
      if (left.id >= right.id) continue;
      const horizontal = Math.abs(left.a.y - left.b.y) < 1e-6 && Math.abs(right.a.y - right.b.y) < 1e-6;
      const vertical = Math.abs(left.a.x - left.b.x) < 1e-6 && Math.abs(right.a.x - right.b.x) < 1e-6;
      if (!horizontal && !vertical) continue;
      const span = (p: Point, q: Point) => (horizontal ? [Math.min(p.x, q.x), Math.max(p.x, q.x)] : [Math.min(p.y, q.y), Math.max(p.y, q.y)]) as [number, number];
      const [l0, l1] = span(left.a, left.b), [r0, r1] = span(right.a, right.b);
      if (Math.min(l1, r1) - Math.max(l0, r0) <= 1) continue; // not facing each other
      const distance = horizontal ? Math.abs(left.a.y - right.a.y) : Math.abs(left.a.x - right.a.x);
      expect(distance).toBeGreaterThanOrEqual(24 - 1e-6);
    }
  });

  it("goes round a frame tab given as a barrier", () => {
    // Two rows 168 apart: the tab of the lower frame sits in the gap, right under the upper card.
    const upper: Box = { x: 100, y: 0, width: W, height: H }, lower: Box = { x: 100, y: H + 168, width: W, height: H };
    const framed = new Map<string, Box>([["upper", upper], ["lower", lower]]);
    const tab = { x: lower.x - 26, y: lower.y - 58, width: 200, height: 44 };
    const straight = routeArchimateSheet({ boxes: framed, relations: [rel("down", "upper", "lower")] }).routes.get("down")!;
    expect(straight.some((point, index) => index > 0 && through(straight[index - 1]!, point, tab))).toBe(true);
    const { routes, obstructed } = routeArchimateSheet({ boxes: framed, relations: [rel("down", "upper", "lower")], barriers: [tab] });
    expect(obstructed).toEqual([]);
    const route = routes.get("down")!;
    for (let index = 1; index < route.length; index += 1) expect(through(route[index - 1]!, route[index]!, tab)).toBe(false);
    expect(onBorder(route[0]!, upper)).toBe(true);
    expect(onBorder(route.at(-1)!, lower)).toBe(true);
    // The tab covers the middle of the lower card's north side: the end moves to a free side.
    expect(route.at(-1)!.y).toBeGreaterThan(lower.y);
    expect(route[0]!.y).toBeCloseTo(upper.y + upper.height, 6);
  });

  it("does not depend on the order of the relations, and leaves out a relation whose card is unknown", () => {
    const forward = routeArchimateSheet({ boxes, relations: [...relations, rel("ghost", "c0r0", "nowhere")] });
    const backward = routeArchimateSheet({ boxes, relations: [...relations].reverse() });
    expect(forward.routes.has("ghost")).toBe(false);
    expect([...forward.routes].sort()).toEqual([...backward.routes].sort());
  });
});
