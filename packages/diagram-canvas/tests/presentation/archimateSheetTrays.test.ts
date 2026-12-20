import { describe, expect, it } from "vitest";
import { routeArchimateSheet, type ArchimateSheetRelation } from "../../src/presentation/archimate-sheet.js";

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
type Point = { readonly x: number; readonly y: number };
type Routes = ReadonlyMap<string, readonly Point[]>;

const W = 260, H = 146.25, GX = 72, GY = 168;
/** The grid of a host: a gap of margin all round, like the gap between two cards. */
const cell = (col: number, row: number, gx = GX, gy = GY): Box => ({ x: gx + col * (W + gx), y: gy + row * (H + gy), width: W, height: H });
const grid = (cols: number, rows: number, gx = GX, gy = GY) => {
  const boxes = new Map<string, Box>();
  for (let row = 0; row < rows; row += 1) for (let col = 0; col < cols; col += 1) boxes.set(`c${String(col)}r${String(row)}`, cell(col, row, gx, gy));
  return boxes;
};
const rel = (id: string, source: string, target: string, type?: string): ArchimateSheetRelation => ({ id, source, target, ...(type === undefined ? {} : { type }) });
const runs = (route: readonly Point[]) => route.slice(1).map((point, index) => {
  const a = route[index]!, horizontal = Math.abs(a.y - point.y) < 1e-6;
  return { horizontal, at: horizontal ? a.y : a.x, lo: horizontal ? Math.min(a.x, point.x) : Math.min(a.y, point.y), hi: horizontal ? Math.max(a.x, point.x) : Math.max(a.y, point.y) };
});
/** Collinear overlap of two routes, in world units. */
const shared = (left: readonly Point[], right: readonly Point[]): number => {
  let total = 0;
  for (const a of runs(left)) for (const b of runs(right)) {
    if (a.horizontal === b.horizontal && Math.abs(a.at - b.at) < 0.5) total += Math.max(0, Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo));
  }
  return total;
};
const crossings = (routes: Routes): number => {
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
const through = (route: readonly Point[], box: Box): boolean => runs(route).some((run) => (run.horizontal
  ? run.at > box.y + 0.5 && run.at < box.y + box.height - 0.5 && run.lo < box.x + box.width - 0.5 && run.hi > box.x + 0.5
  : run.at > box.x + 0.5 && run.at < box.x + box.width - 0.5 && run.lo < box.y + box.height - 0.5 && run.hi > box.y + 0.5));

describe("routeArchimateSheet trays", () => {
  const boxes = grid(5, 4);
  const relations = [
    rel("a", "c0r0", "c4r3"), rel("b", "c1r0", "c1r3"), rel("c", "c2r0", "c2r2"), rel("d", "c4r0", "c0r3"),
    rel("e", "c0r1", "c3r1"), rel("f", "c3r0", "c3r2"), rel("g", "c2r1", "c2r3"), rel("h", "c1r1", "c4r2"), rel("i", "c0r2", "c3r0"),
  ];

  it("gives every relation a line of its own: no two routes share a stretch", () => {
    const { routes, obstructed } = routeArchimateSheet({ boxes, relations });
    expect(obstructed).toEqual([]);
    const ids = [...routes.keys()];
    for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) expect(shared(routes.get(ids[i]!)!, routes.get(ids[j]!)!)).toBe(0);
    for (const relation of relations) {
      for (const [id, box] of boxes) if (id !== relation.source && id !== relation.target) expect(through(routes.get(relation.id)!, box)).toBe(false);
    }
  });

  it("turns far less than the search alone, for a few crossings more at most", () => {
    const tracked = routeArchimateSheet({ boxes, relations });
    const searched = routeArchimateSheet({ boxes, relations, trays: false });
    const turns = (routes: Routes) => [...routes.values()].reduce((sum, route) => sum + route.length - 2, 0);
    // 25 turns against 34 on this sheet: a relation between two cards of a column is one bracket, not a staircase.
    expect(turns(tracked.routes)).toBeLessThanOrEqual(turns(searched.routes) - 8);
    expect(crossings(tracked.routes)).toBeLessThanOrEqual(crossings(searched.routes) + 4);
  });

  it("keeps two relations that travel one gap together twice the spacing apart while the gap has the room", () => {
    const { routes, demands, growth } = routeArchimateSheet({ boxes, relations: [rel("x", "c0r0", "c3r1"), rel("y", "c1r0", "c4r1")] });
    expect(demands).toEqual([]);
    expect(growth).toEqual({ columnGap: 0, rowGap: 0 });
    const level = (id: string) => runs(routes.get(id)!).find((run) => run.horizontal)!.at;
    expect(Math.abs(level("x") - level("y"))).toBeGreaterThanOrEqual(48 - 1e-6);
  });

  it("says which gap is too narrow for its relations, and what a uniform grid has to add", () => {
    // Ten relations out of one card to the row under it, through one row gap of 96: room for three tracks.
    const tight = grid(5, 2, 72, 96);
    const many = [0, 1, 2, 3, 4].flatMap((col) => [rel(`o${String(col)}`, "c2r0", `c${String(col)}r1`), rel(`p${String(col)}`, "c0r0", `c${String(col)}r1`)]);
    const { routes, demands, growth, obstructed } = routeArchimateSheet({ boxes: tight, relations: many });
    expect(obstructed).toEqual([]);
    expect(demands.length).toBeGreaterThan(0);
    const row = demands.find((demand) => demand.tray === "root:h0")!;
    expect(row).toMatchObject({ horizontal: true, gap: 96 });
    expect(row.pitch).toBeLessThan(24);
    expect(row.required).toBeGreaterThan(96);
    expect(growth.rowGap).toBeCloseTo(Math.max(...demands.filter((demand) => demand.horizontal).map((demand) => demand.required - demand.gap)), 6);
    // Over capacity the tracks are tightened, never merged.
    const ids = [...routes.keys()];
    for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) expect(shared(routes.get(ids[i]!)!, routes.get(ids[j]!)!)).toBe(0);
    // The same relations on the grid the demand asks for leave nothing to ask in that gap.
    const roomy = routeArchimateSheet({ boxes: grid(5, 2, 72, 96 + Math.ceil(growth.rowGap)), relations: many });
    expect(roomy.demands.filter((demand) => demand.tray === "root:h0")).toEqual([]);
  });

  it("does not depend on the order of the relations", () => {
    const forward = routeArchimateSheet({ boxes, relations });
    const backward = routeArchimateSheet({ boxes, relations: [...relations].reverse() });
    for (const relation of relations) expect(backward.routes.get(relation.id)).toEqual(forward.routes.get(relation.id));
    expect(backward.demands).toEqual(forward.demands);
  });
});
