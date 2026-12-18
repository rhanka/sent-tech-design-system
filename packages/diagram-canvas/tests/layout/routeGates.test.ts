import { describe, expect, it } from "vitest";
import type { EntityRef, RelationRef } from "@sentropic/diagram-core";

import { routeEdges, type RouteRequest } from "../../src/layout/route.js";

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
type Point = { readonly x: number; readonly y: number };

const entity = (id: string) => id as unknown as EntityRef;
const ref = (id: string) => id as unknown as RelationRef;
const rects = (boxes: Readonly<Record<string, Box>>) => new Map<EntityRef, Box>(Object.entries(boxes).map(([id, box]) => [entity(id), box]));
const DOWN = { x: 0, y: 1 }, UP = { x: 0, y: -1 }, RIGHT = { x: 1, y: 0 }, LEFT = { x: -1, y: 0 };
const request = (id: string, start: Point, startExit: Point, end: Point, endExit: Point, more: Partial<RouteRequest> = {}): RouteRequest => ({
  id: ref(id), pairKey: id, start, startExit, startStubLength: 20, end, endExit, endStubLength: 20, passable: new Set<EntityRef>(), ...more,
});
/** Collinear overlap of two polylines, in world units. */
const shared = (left: readonly Point[], right: readonly Point[]): number => {
  let total = 0;
  for (let i = 1; i < left.length; i += 1) for (let j = 1; j < right.length; j += 1) {
    const a = left[i - 1]!, b = left[i]!, c = right[j - 1]!, d = right[j]!;
    if (a.y === b.y && c.y === d.y && a.y === c.y) total += Math.max(0, Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)));
    if (a.x === b.x && c.x === d.x && a.x === c.x) total += Math.max(0, Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)));
  }
  return total;
};

// Two rows of two boxes, a gap of 120 between the rows (y 100–220) and of 100 between the columns.
const boxes = rects({
  a: { x: 0, y: 0, width: 200, height: 100 }, b: { x: 300, y: 0, width: 200, height: 100 },
  c: { x: 0, y: 220, width: 200, height: 100 }, d: { x: 300, y: 220, width: 200, height: 100 },
});

describe("routeEdges gates", () => {
  it("draws a relation on the tracks allocated to it, turn by turn", () => {
    const outcome = routeEdges({
      rects: boxes, clearance: 15, routeSpacing: 24,
      requests: [request("r", { x: 100, y: 100 }, DOWN, { x: 400, y: 220 }, UP, { gates: [{ horizontal: true, track: 187, tray: "root:h0" }] })],
    });
    expect(outcome.routes.get(ref("r"))).toEqual([{ x: 100, y: 100 }, { x: 100, y: 187 }, { x: 400, y: 187 }, { x: 400, y: 220 }]);
    expect(outcome.gated).toEqual([ref("r")]);
    expect(outcome.obstructed).toEqual([]);
  });

  it("walks several gates in order, one turn per gate", () => {
    const outcome = routeEdges({
      rects: boxes, clearance: 15, routeSpacing: 24,
      requests: [request("z", { x: 200, y: 50 }, RIGHT, { x: 300, y: 270 }, LEFT, { gates: [{ horizontal: false, track: 240 }, { horizontal: true, track: 160 }, { horizontal: false, track: 262 }] })],
    });
    expect(outcome.routes.get(ref("z"))).toEqual([
      { x: 200, y: 50 }, { x: 240, y: 50 }, { x: 240, y: 160 }, { x: 262, y: 160 }, { x: 262, y: 270 }, { x: 300, y: 270 },
    ]);
    expect(outcome.gated).toEqual([ref("z")]);
  });

  it("searches a relation whose gates run through an obstacle, or leave its head no straight run", () => {
    const blocked = routeEdges({
      rects: boxes, clearance: 15, routeSpacing: 24,
      // The track at y = 50 would run through box b.
      requests: [request("r", { x: 200, y: 50 }, RIGHT, { x: 400, y: 220 }, UP, { gates: [{ horizontal: false, track: 250 }, { horizontal: true, track: 50 }] })],
    });
    expect(blocked.gated).toEqual([]);
    expect(blocked.obstructed).toEqual([]);
    const short = routeEdges({
      rects: boxes, clearance: 15, routeSpacing: 24,
      // A track 5 under the source leaves a run of 5 where the head needs 20.
      requests: [request("r", { x: 100, y: 100 }, DOWN, { x: 400, y: 220 }, UP, { gates: [{ horizontal: true, track: 105 }] })],
    });
    expect(short.gated).toEqual([]);
    const route = short.routes.get(ref("r"))!;
    expect(route[1]!.y - route[0]!.y).toBeGreaterThanOrEqual(20);
  });

  it("never lets a gated relation take a line another relation already owns", () => {
    const outcome = routeEdges({
      rects: boxes, clearance: 15, routeSpacing: 24,
      requests: [
        request("first", { x: 80, y: 100 }, DOWN, { x: 380, y: 220 }, UP, { gates: [{ horizontal: true, track: 160 }] }),
        request("second", { x: 120, y: 100 }, DOWN, { x: 420, y: 220 }, UP, { gates: [{ horizontal: true, track: 160 }] }),
      ],
    });
    expect(outcome.gated).toHaveLength(1);
    expect(shared(outcome.routes.get(ref("first"))!, outcome.routes.get(ref("second"))!)).toBe(0);
  });
});

describe("routeEdges closed strips", () => {
  // A frame round the bottom row: its title band is the top 44 units of the frame, right under the row gap.
  const frame = { x: -14, y: 162, width: 528, height: 172 };
  const noTravel = { horizontal: [{ x: frame.x, y: frame.y, width: frame.width, height: 44 }] };

  it("crosses a title band, never runs inside it", () => {
    const outcome = routeEdges({
      rects: boxes, clearance: 15, routeSpacing: 24, noTravel, noTravelClearance: 8,
      requests: [request("r", { x: 100, y: 100 }, DOWN, { x: 400, y: 220 }, UP)],
    });
    const route = outcome.routes.get(ref("r"))!;
    expect(outcome.obstructed).toEqual([]);
    for (let index = 1; index < route.length; index += 1) {
      const a = route[index - 1]!, b = route[index]!;
      // No horizontal run inside the band or closer than 8 to it.
      if (a.y === b.y) expect(a.y <= frame.y - 8 || a.y >= frame.y + 44 + 8).toBe(true);
    }
    // The route still ends on the card under the band: it went through it.
    expect(route.at(-1)).toEqual({ x: 400, y: 220 });
  });

  it("takes the same route when no strip is closed across its way", () => {
    const free = routeEdges({ rects: boxes, clearance: 15, routeSpacing: 24, requests: [request("r", { x: 200, y: 50 }, RIGHT, { x: 300, y: 50 }, LEFT)] });
    const closed = routeEdges({ rects: boxes, clearance: 15, routeSpacing: 24, noTravel, noTravelClearance: 8, requests: [request("r", { x: 200, y: 50 }, RIGHT, { x: 300, y: 50 }, LEFT)] });
    expect(closed.routes.get(ref("r"))).toEqual(free.routes.get(ref("r")));
  });
});

describe("routeEdges fans", () => {
  const out = (id: string, to: Point, fan?: string) => request(id, { x: 100, y: 100 }, DOWN, to, UP, fan === undefined ? {} : { fan });

  it("lets the members of one fan share their trunk, where two other relations keep their spacing", () => {
    const fanned = routeEdges({
      rects: boxes, clearance: 15, routeSpacing: 24,
      requests: [out("m1", { x: 60, y: 220 }, "f"), out("m2", { x: 400, y: 220 }, "f")],
    });
    expect(fanned.obstructed).toEqual([]);
    // One port, one stub: the two members leave the hub on the same line.
    expect(shared(fanned.routes.get(ref("m1"))!, fanned.routes.get(ref("m2"))!)).toBeGreaterThanOrEqual(20);
    const apart = routeEdges({
      rects: boxes, clearance: 15, routeSpacing: 24,
      requests: [
        request("p", { x: 80, y: 100 }, DOWN, { x: 380, y: 220 }, UP, { fan: "f" }),
        request("q", { x: 120, y: 100 }, DOWN, { x: 420, y: 220 }, UP, { fan: "g" }),
      ],
    });
    expect(shared(apart.routes.get(ref("p"))!, apart.routes.get(ref("q"))!)).toBe(0);
  });
});

describe("routeEdges crowding", () => {
  // Three columns: the gap between the first two is 60 wide (one track of room once the clearances are taken),
  // the next one is wide open.
  const tall = rects({
    a: { x: 0, y: 0, width: 200, height: 100 }, b: { x: 260, y: 0, width: 200, height: 600 }, c: { x: 0, y: 500, width: 200, height: 100 },
    w: { x: 0, y: 140, width: 200, height: 320 },
  });
  const first = request("first", { x: 200, y: 40 }, RIGHT, { x: 200, y: 560 }, RIGHT);
  const second = request("second", { x: 200, y: 64 }, RIGHT, { x: 200, y: 536 }, RIGHT);

  it("keeps a relation in the gap its shortest route takes when the way round is not worth the crowd", () => {
    const outcome = routeEdges({ rects: tall, clearance: 15, routeSpacing: 24, crowding: 100000, requests: [first, second] });
    for (const id of ["first", "second"]) {
      const route = outcome.routes.get(ref(id))!;
      expect(route).toHaveLength(4);
      expect(route[1]!.x).toBeGreaterThan(200);
      expect(route[1]!.x).toBeLessThan(260);
    }
    expect(shared(outcome.routes.get(ref("first"))!, outcome.routes.get(ref("second"))!)).toBe(0);
  });

  it("never refuses a relation a full gap: it is drawn, beside its neighbour", () => {
    const strict = routeEdges({ rects: tall, clearance: 15, routeSpacing: 24, requests: [first, second] });
    const soft = routeEdges({ rects: tall, clearance: 15, routeSpacing: 24, crowding: 600, requests: [first, second] });
    expect(soft.obstructed).toEqual([]);
    expect(strict.obstructed).toEqual([]);
    const turns = (outcome: typeof soft) => [...outcome.routes.values()].reduce((sum, route) => sum + route.length - 2, 0);
    // The strict search sends the second relation round the tall box; the crowd-aware one keeps both to two turns.
    expect(turns(soft)).toBeLessThanOrEqual(turns(strict));
    expect(turns(soft)).toBe(4);
  });
});
