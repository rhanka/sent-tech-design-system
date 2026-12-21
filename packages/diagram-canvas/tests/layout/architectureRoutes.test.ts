import { describe, expect, it } from "vitest";
import type { EntityRef, RelationRef } from "@sentropic/diagram-core";
import type { EdgeDocks } from "../../src/layout/dock.js";
import type { RouteRequest } from "../../src/layout/route.js";
import { architectureRoutes } from "../../src/layout/architectureRoutes.js";
import type { Rect } from "../../src/transform.js";

const E = (id: string) => id as EntityRef;
const R = (id: string) => id as RelationRef;

function req(
  id: string,
  pairKey: string,
  start: { x: number; y: number },
  end: { x: number; y: number },
  passable: readonly string[] = [],
  extra?: Partial<RouteRequest>,
): RouteRequest {
  return {
    id: R(id),
    pairKey,
    start,
    startExit: { x: 1, y: 0 },
    end,
    endExit: { x: -1, y: 0 },
    passable: new Set(passable.map(E)),
    ...extra,
  };
}

function dock(source: string, target: string, s: { x: number; y: number }, t: { x: number; y: number }): EdgeDocks {
  return {
    source: { entity: E(source), point: s, exit: { x: 1, y: 0 }, side: "east", order: 0, anchor: 0.5 },
    target: { entity: E(target), point: t, exit: { x: -1, y: 0 }, side: "west", order: 0, anchor: 0.5 },
  };
}

describe("architectureRoutes direct neighbours, wall clearance, and safety", () => {
  it("routes unobstructed side-by-side horizontal neighbours straight at shared mid-height", () => {
    const rects = new Map<EntityRef, Rect>([
      [E("a"), { x: 0, y: 0, width: 200, height: 100 }],
      [E("b"), { x: 360, y: 0, width: 200, height: 100 }],
    ]);
    const requests = [req("r1", "a|b", { x: 200, y: 50 }, { x: 360, y: 50 })];
    const docks = new Map<RelationRef, EdgeDocks>([
      [R("r1"), dock("a", "b", { x: 200, y: 50 }, { x: 360, y: 50 })],
    ]);
    const out = architectureRoutes(rects, [], requests, docks, 24, 15, 34, undefined, true, 48);
    expect(out).toBeDefined();
    expect(out!.routes.get(R("r1"))).toEqual([
      { x: 200, y: 50 },
      { x: 360, y: 50 },
    ]);
  });

  it("routes unobstructed stacked vertical neighbours straight at shared mid-width", () => {
    const rects = new Map<EntityRef, Rect>([
      [E("a"), { x: 0, y: 0, width: 200, height: 100 }],
      [E("b"), { x: 0, y: 220, width: 200, height: 100 }],
    ]);
    const requests = [
      req("r1", "a|b", { x: 100, y: 100 }, { x: 100, y: 220 }, [], { startExit: { x: 0, y: 1 }, endExit: { x: 0, y: -1 } }),
    ];
    const docks = new Map<RelationRef, EdgeDocks>([
      [R("r1"), {
        source: { entity: E("a"), point: { x: 100, y: 100 }, exit: { x: 0, y: 1 }, side: "south", order: 0, anchor: 0.5 },
        target: { entity: E("b"), point: { x: 100, y: 220 }, exit: { x: 0, y: -1 }, side: "north", order: 0, anchor: 0.5 },
      }],
    ]);
    const out = architectureRoutes(rects, [], requests, docks, 24, 15, 34, undefined, true, 48);
    expect(out).toBeDefined();
    expect(out!.routes.get(R("r1"))).toEqual([
      { x: 100, y: 100 },
      { x: 100, y: 220 },
    ]);
  });

  it("keeps long parallel bypass runs at least wallRunGap away from a zone wall", () => {
    const zone = { x: 0, y: 0, width: 640, height: 220 };
    const rects = new Map<EntityRef, Rect>([
      [E("z"), zone],
      [E("a"), { x: 20, y: 60, width: 160, height: 100 }],
      [E("mid"), { x: 240, y: 60, width: 160, height: 100 }],
      [E("b"), { x: 460, y: 60, width: 160, height: 100 }],
    ]);
    const requests = [req("bypass", "a|b", { x: 180, y: 110 }, { x: 460, y: 110 }, ["z"])];
    const docks = new Map<RelationRef, EdgeDocks>([
      [R("bypass"), dock("a", "b", { x: 180, y: 110 }, { x: 460, y: 110 })],
    ]);
    const out = architectureRoutes(rects, [], requests, docks, 24, 15, 34, undefined, true, 48);
    expect(out).toBeDefined();
    const pts = out!.routes.get(R("bypass"))!;
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1]!, b = pts[i]!;
      const horiz = Math.abs(a.y - b.y) < 1e-3;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (horiz && len > 24) {
        expect(Math.abs(a.y - zone.y)).toBeGreaterThan(24);
        expect(Math.abs(a.y - (zone.y + zone.height))).toBeGreaterThan(24);
      }
    }
  });

  it("prioritises paired opposite links cleanly alongside an unrelated direct neighbour", () => {
    const rects = new Map<EntityRef, Rect>([
      [E("a"), { x: 0, y: 0, width: 200, height: 100 }],
      [E("b"), { x: 340, y: 0, width: 200, height: 100 }],
      [E("c"), { x: 0, y: 200, width: 200, height: 100 }],
      [E("d"), { x: 340, y: 200, width: 200, height: 100 }],
    ]);
    const requests = [
      req("pair1", "a|b", { x: 200, y: 50 }, { x: 340, y: 50 }),
      req("pair2", "a|b", { x: 340, y: 50 }, { x: 200, y: 50 }),
      req("direct", "c|d", { x: 200, y: 250 }, { x: 340, y: 250 }),
    ];
    const docks = new Map<RelationRef, EdgeDocks>([
      [R("pair1"), dock("a", "b", { x: 200, y: 50 }, { x: 340, y: 50 })],
      [R("pair2"), dock("b", "a", { x: 340, y: 50 }, { x: 200, y: 50 })],
      [R("direct"), dock("c", "d", { x: 200, y: 250 }, { x: 340, y: 250 })],
    ]);
    const out = architectureRoutes(rects, [], requests, docks, 24, 15, 34, undefined, true, 48);
    expect(out).toBeDefined();
    expect(out!.routes.get(R("pair1"))).toHaveLength(2);
    expect(out!.routes.get(R("pair2"))).toHaveLength(2);
    expect(out!.routes.get(R("direct"))).toHaveLength(2);
    expect(out!.routes.get(R("pair1"))![0]!.y).not.toBe(out!.routes.get(R("pair2"))![0]!.y);
  });

  it("falls back to undefined cleanly when an endpoint is ported (triggering legacy south-U path)", () => {
    const rects = new Map<EntityRef, Rect>([
      [E("a"), { x: 0, y: 0, width: 200, height: 100 }],
      [E("b"), { x: 340, y: 0, width: 200, height: 100 }],
    ]);
    const requests = [req("r1", "a|b", { x: 200, y: 50 }, { x: 340, y: 50 })];
    const docks = new Map<RelationRef, EdgeDocks>([
      [R("r1"), {
        source: { entity: E("a"), port: "port:p1" as never, point: { x: 200, y: 50 }, exit: { x: 1, y: 0 }, side: "east", order: 0, anchor: 0.5 },
        target: { entity: E("b"), point: { x: 340, y: 50 }, exit: { x: -1, y: 0 }, side: "west", order: 0, anchor: 0.5 },
      }],
    ]);
    expect(architectureRoutes(rects, [], requests, docks, 24, 15, 34, undefined, true, 48)).toBeUndefined();
  });
});
