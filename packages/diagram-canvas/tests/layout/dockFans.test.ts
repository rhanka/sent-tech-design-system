import { describe, expect, it } from "vitest";
import type { EntityRef, PortSide, RelationRef } from "@sentropic/diagram-core";

import { dockEdges, type FanEnd } from "../../src/layout/dock.js";
import type { LayoutGraph, LayoutNode } from "../../src/layout/graph.js";
import { DEFAULT_LAYOUT_METRICS } from "../../src/layout/types.js";

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

const entity = (id: string) => id as unknown as EntityRef;
const ref = (id: string) => id as unknown as RelationRef;
const sheet = (boxes: Readonly<Record<string, Box>>, relations: readonly (readonly [string, string, string])[]) => {
  const ids = Object.keys(boxes);
  const nodes = new Map<EntityRef, LayoutNode>(ids.map((id) => [entity(id), { id: entity(id), kind: "node", label: "", parent: undefined, children: [], depth: 0 }]));
  const graph: LayoutGraph = {
    nodes, roots: ids.map(entity),
    edges: relations.map(([id, source, target]) => ({ id: ref(id), source: { entity: entity(source) }, target: { entity: entity(target) } })),
  };
  return { graph, rects: new Map<EntityRef, Box>(ids.map((id) => [entity(id), boxes[id]!])) };
};
const dock = (
  boxes: Readonly<Record<string, Box>>, relations: readonly (readonly [string, string, string])[],
  more: Partial<Parameters<typeof dockEdges>[0]> = {},
) => dockEdges({
  ...sheet(boxes, relations), direction: "top-to-bottom", metrics: { ...DEFAULT_LAYOUT_METRICS, slotSpacing: 24 },
  labelSizes: new Map(), fixed: true, cornerInset: 17, ...more,
});

// A hub over a row of four targets.
const row = (count: number): Record<string, Box> => {
  const boxes: Record<string, Box> = { hub: { x: 300, y: 0, width: 260, height: 140 } };
  for (let index = 0; index < count; index += 1) boxes[`t${String(index)}`] = { x: index * 220, y: 400, width: 160, height: 100 };
  return boxes;
};
const spokes = (count: number): [string, string, string][] => Array.from({ length: count }, (_, index) => [`r${String(index)}`, "hub", `t${String(index)}`]);

describe("dockEdges fans", () => {
  it("gives the hub end of one fan a single port, every other end its own", () => {
    const fans = new Map<RelationRef, FanEnd>(["r0", "r1", "r2"].map((id) => [ref(id), { key: "composition|hub", end: "source" }]));
    const { docks } = dock(row(4), spokes(4), { fans });
    const hubPort = (id: string) => docks.get(ref(id))!.source.point;
    expect(hubPort("r1")).toEqual(hubPort("r0"));
    expect(hubPort("r2")).toEqual(hubPort("r0"));
    // The relation outside the fan keeps a port of its own, a slot away.
    expect(Math.abs(hubPort("r3").x - hubPort("r0").x)).toBeCloseTo(24, 6);
    // The far ends are untouched: one port per target.
    const targets = ["r0", "r1", "r2", "r3"].map((id) => docks.get(ref(id))!.target.point);
    expect(new Set(targets.map((point) => `${String(point.x)},${String(point.y)}`)).size).toBe(4);
  });

  it("orders the port of a fan among the others by where its members go", () => {
    // The fan goes to the two rightmost targets: its port sits right of the two ports of the left ones.
    const fans = new Map<RelationRef, FanEnd>(["r2", "r3"].map((id) => [ref(id), { key: "aggregation|hub", end: "source" }]));
    const { docks } = dock(row(4), spokes(4), { fans });
    const x = (id: string) => docks.get(ref(id))!.source.point.x;
    expect(x("r0")).toBeLessThan(x("r1"));
    expect(x("r1")).toBeLessThan(x("r2"));
    expect(x("r2")).toBe(x("r3"));
  });

  it("leaves relations without a fan exactly where they were", () => {
    const plain = dock(row(4), spokes(4));
    const empty = dock(row(4), spokes(4), { fans: new Map() });
    expect([...empty.docks]).toEqual([...plain.docks]);
  });
});

describe("dockEdges spill", () => {
  // A hub 80 wide holds two ports on its south side, two on each of its other sides.
  const narrow = (count: number): Record<string, Box> => {
    const boxes: Record<string, Box> = { hub: { x: 400, y: 0, width: 80, height: 60 } };
    for (let index = 0; index < count; index += 1) boxes[`t${String(index)}`] = { x: index * 120, y: 300, width: 80, height: 60 };
    return boxes;
  };
  const sidesOf = (outcome: ReturnType<typeof dock>, count: number): PortSide[] => Array.from({ length: count }, (_, index) => outcome.docks.get(ref(`r${String(index)}`))!.source.side);

  it("moves the outermost ends of a side over capacity to the neighbouring sides that have room", () => {
    const outcome = dock(narrow(6), spokes(6), { spill: {} });
    expect(sidesOf(outcome, 6)).toEqual(["west", "west", "south", "south", "east", "east"]);
    expect(outcome.fixedOverflows).toEqual([]);
    const ports = Array.from({ length: 6 }, (_, index) => outcome.docks.get(ref(`r${String(index)}`))!.source.point);
    expect(new Set(ports.map((point) => `${String(point.x)},${String(point.y)}`)).size).toBe(6);
  });

  it("never moves an end to a side it is told to avoid, and reports what stays over capacity", () => {
    const outcome = dock(narrow(6), spokes(6), { spill: { avoid: (_id, side) => side === "west" } });
    const sides = sidesOf(outcome, 6);
    expect(sides).not.toContain("west");
    expect(sides.filter((side) => side === "east")).toHaveLength(2);
    expect(outcome.fixedOverflows).toHaveLength(1);
    expect(outcome.fixedOverflows[0]).toMatchObject({ side: "south", required: 4, fitted: 2 });
  });

  it("changes nothing on a side that holds its ends", () => {
    const plain = dock(row(4), spokes(4));
    const spilled = dock(row(4), spokes(4), { spill: {} });
    expect([...spilled.docks]).toEqual([...plain.docks]);
  });
});

describe("dockEdges head-aware pitch", () => {
  it("widens the pitch between two ports whose heads would touch, and keeps the ports centred", () => {
    const plain = dock(row(3), spokes(3));
    const wide = dock(row(3), spokes(3), { headHalfWidth: (_edge, role) => (role === "source" ? 16 : 0) });
    const xs = (outcome: ReturnType<typeof dock>) => ["r0", "r1", "r2"].map((id) => outcome.docks.get(ref(id))!.source.point.x);
    expect(xs(plain)[1]! - xs(plain)[0]!).toBeCloseTo(24, 6);
    // Two heads 16 wide on each side of their line need 16 + 16 + 4 between their lines.
    expect(xs(wide)[1]! - xs(wide)[0]!).toBeCloseTo(36, 6);
    expect(xs(wide)[2]! - xs(wide)[1]!).toBeCloseTo(36, 6);
    expect((xs(wide)[0]! + xs(wide)[2]!) / 2).toBeCloseTo(430, 6);
  });

  it("keeps the uniform pitch when the heads fit it", () => {
    const plain = dock(row(3), spokes(3));
    const fitted = dock(row(3), spokes(3), { headHalfWidth: () => 7 });
    expect([...fitted.docks]).toEqual([...plain.docks]);
  });
});
