import { describe, expect, it } from "vitest";
import { routeArchimateSheet, type ArchimateSheetFrame, type ArchimateSheetRelation } from "../../src/presentation/archimate-sheet.js";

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
/** The frame a host paints round a block of cells: 14 round the cards, a title band of 44 over a gap of 14. */
const frame = (col: number, row: number, cols: number, rows: number, tab = 180): ArchimateSheetFrame => {
  const rect = { x: GX + col * (W + GX) - 14, y: GY + row * (H + GY) - 58, width: cols * (W + GX) - GX + 28, height: rows * (H + GY) - GY + 102 };
  return { rect, title: { x: rect.x, y: rect.y, width: tab, height: 44 } };
};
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

describe("routeArchimateSheet sides and fans", () => {
  const boxes = grid(5, 4);

  it("turns a relation between two cards of one column back on one side, round the card between them", () => {
    const { routes, obstructed } = routeArchimateSheet({ boxes, relations: [rel("skip", "c2r0", "c2r2")] });
    expect(obstructed).toEqual([]);
    const route = routes.get("skip")!;
    expect(route).toHaveLength(4);
    // Both ends on the same side of the column, the run between them in the gap beside it.
    expect(route[0]!.x).toBe(route[3]!.x);
    expect([cell(2, 0).x, cell(2, 0).x + W]).toContain(route[0]!.x);
    expect(through(route, cell(2, 1))).toBe(false);
  });

  it("takes the outer side for that turn on the outermost column: nothing to cross out there", () => {
    const { routes } = routeArchimateSheet({ boxes, relations: [rel("left", "c0r0", "c0r3"), rel("right", "c4r0", "c4r2")] });
    expect(routes.get("left")![0]!.x).toBe(cell(0, 0).x);
    expect(routes.get("left")![1]!.x).toBeLessThan(cell(0, 0).x);
    expect(routes.get("right")![0]!.x).toBe(cell(4, 0).x + W);
    expect(routes.get("right")![1]!.x).toBeGreaterThan(cell(4, 0).x + W);
  });

  it("reaches a card far away on both axes with three turns: one vertical side, one horizontal side", () => {
    const { routes } = routeArchimateSheet({ boxes, relations: [rel("far", "c0r0", "c3r3")] });
    const route = routes.get("far")!;
    expect(route.length).toBeLessThanOrEqual(5);
    for (const [id, box] of boxes) if (id !== "c0r0" && id !== "c3r3") expect(through(route, box)).toBe(false);
  });

  it("docks the composition relations of one card on one port and lets them share their trunk", () => {
    const relations = [
      rel("p0", "c2r0", "c0r1", "composition"), rel("p1", "c2r0", "c2r1", "composition"), rel("p2", "c2r0", "c4r1", "composition"),
      rel("serve", "c2r0", "c3r1", "serving"),
    ];
    const { routes, fans } = routeArchimateSheet({ boxes, relations });
    expect(fans).toEqual([{ hub: "c2r0", type: "composition", relations: ["p0", "p1", "p2"] }]);
    const hubPort = routes.get("p0")![0]!;
    expect(routes.get("p1")![0]).toEqual(hubPort);
    expect(routes.get("p2")![0]).toEqual(hubPort);
    // The serving relation is no member of the fan: its own port, 24 away at least, and no line in common.
    const other = routes.get("serve")![0]!;
    expect(Math.hypot(other.x - hubPort.x, other.y - hubPort.y)).toBeGreaterThanOrEqual(24 - 1e-6);
    for (const id of ["p0", "p1", "p2"]) expect(shared(routes.get(id)!, routes.get("serve")!)).toBe(0);
  });

  it("puts the head of a specialization fan on its target, and keeps relations of two styles apart", () => {
    const relations = [rel("s0", "c0r1", "c2r0", "specialization"), rel("s1", "c4r1", "c2r0", "specialization")];
    const one = routeArchimateSheet({ boxes, relations });
    expect(one.fans).toEqual([{ hub: "c2r0", type: "specialization", relations: ["s0", "s1"] }]);
    expect(one.routes.get("s0")!.at(-1)).toEqual(one.routes.get("s1")!.at(-1));
    // Painted in two inks, they are two heads.
    const two = routeArchimateSheet({ boxes, relations: [{ ...relations[0]!, style: "existing" }, { ...relations[1]!, style: "planned" }] });
    expect(two.fans).toEqual([]);
    expect(two.routes.get("s0")!.at(-1)).not.toEqual(two.routes.get("s1")!.at(-1));
  });

  it("forms no fan without a type: the call of L1 keeps one port per relation", () => {
    const relations = [rel("a", "c2r0", "c0r1"), rel("b", "c2r0", "c2r1"), rel("c", "c2r0", "c4r1")];
    const { routes, fans } = routeArchimateSheet({ boxes, relations });
    expect(fans).toEqual([]);
    expect(new Set(relations.map((relation) => `${String(routes.get(relation.id)![0]!.x)},${String(routes.get(relation.id)![0]!.y)}`)).size).toBe(3);
  });
});

describe("routeArchimateSheet frames and bounds", () => {
  const boxes = grid(4, 4);
  // Two frames side by side over the two top rows, one under them across the sheet.
  const frames = [frame(0, 0, 2, 2), frame(2, 0, 2, 2, 240), frame(0, 2, 4, 2, 300)];
  const relations = [
    rel("in", "c0r0", "c1r1", "serving"), rel("across", "c1r0", "c2r1", "flow"), rel("down", "c0r1", "c3r2", "serving"),
    rel("up", "c2r3", "c3r0", "realization"), rel("side", "c0r2", "c3r2", "flow"), rel("long", "c1r3", "c2r0", "serving"),
  ];
  const sheet = routeArchimateSheet({ boxes, relations, frames });

  it("crosses a frame wall and a title band, never runs along one", () => {
    expect(sheet.obstructed).toEqual([]);
    for (const route of sheet.routes.values()) {
      for (const run of runs(route)) for (const { rect, title } of frames) {
        const overlap = (lo: number, hi: number) => Math.min(run.hi, hi) - Math.max(run.lo, lo) > 1;
        if (run.horizontal) {
          // Inside the title band, or closer than 8 to it or to the bottom wall.
          if (overlap(rect.x, rect.x + rect.width)) {
            expect(run.at <= rect.y - 8 + 1e-6 || run.at >= rect.y + title!.height + 8 - 1e-6).toBe(true);
            expect(Math.abs(run.at - rect.y - rect.height)).toBeGreaterThanOrEqual(8 - 1e-6);
          }
        } else if (overlap(rect.y, rect.y + rect.height)) {
          expect(Math.abs(run.at - rect.x)).toBeGreaterThanOrEqual(8 - 1e-6);
          expect(Math.abs(run.at - rect.x - rect.width)).toBeGreaterThanOrEqual(8 - 1e-6);
        }
      }
    }
  });

  it("never draws across a painted tab", () => {
    for (const route of sheet.routes.values()) for (const { title } of frames) expect(through(route, title!)).toBe(false);
  });

  it("takes the tab of a frame as a barrier without being told twice", () => {
    const told = routeArchimateSheet({ boxes, relations, frames, barriers: frames.map((entry) => entry.title!) });
    expect([...told.routes]).toEqual([...sheet.routes]);
  });

  it("stays inside the sheet: a margin of one gap round the cards when the host gives no bounds", () => {
    const hub = [0, 1, 2, 3].flatMap((row) => [0, 1, 2, 3].filter((col) => col !== 0 || row !== 0).map((col) => rel(`h${String(col)}${String(row)}`, "c0r0", `c${String(col)}r${String(row)}`)));
    const { routes, escaped } = routeArchimateSheet({ boxes, relations: hub });
    expect(escaped).toEqual([]);
    const right = cell(3, 0).x + W + GX, bottom = cell(0, 3).y + H + GY;
    for (const route of routes.values()) for (const point of route) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(right);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(bottom);
    }
  });

  it("keeps every route inside the bounds of the host", () => {
    const bounds = { x: 40, y: 100, width: cell(3, 0).x + W - 40 + 30, height: cell(0, 3).y + H - 100 + 30 };
    const { routes, escaped } = routeArchimateSheet({ boxes, relations: [rel("l", "c0r0", "c0r3"), rel("t", "c0r0", "c3r0"), rel("r", "c3r1", "c3r3")], bounds });
    expect(escaped).toEqual([]);
    for (const route of routes.values()) for (const point of route) {
      expect(point.x).toBeGreaterThanOrEqual(bounds.x);
      expect(point.x).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(point.y).toBeGreaterThanOrEqual(bounds.y);
      expect(point.y).toBeLessThanOrEqual(bounds.y + bounds.height);
    }
  });

  it("reports two frames that overlap, not one that holds another", () => {
    const nested = { rect: { x: frames[0]!.rect.x + 20, y: frames[0]!.rect.y + 60, width: 200, height: 120 } };
    const sunk = { rect: { ...frames[2]!.rect, y: frames[2]!.rect.y - 80 } };
    expect(sheet.bandOverlaps).toEqual([]);
    expect(routeArchimateSheet({ boxes, relations: [], frames: [frames[0]!, frames[1]!, sunk, nested] }).bandOverlaps).toEqual([[0, 2], [1, 2]]);
  });
});
