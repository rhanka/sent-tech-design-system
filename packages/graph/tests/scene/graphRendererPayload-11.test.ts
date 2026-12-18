import { describe, expect, it } from "vitest";
import { carryScenePositions, goldenAngleFan, resolveGroupFolds } from "../../src/scene";

describe("resolveGroupFolds — fold set + anchor rule", () => {
  const nodeIds = ["a", "b", "c", "g"];
const positions = new Float32Array([0, 0, 10, 0, 20, 0, 4, 4]);
  it("anchors on the group node's OWN position when it is on screen", () => {
    const info = resolveGroupFolds({
      nodeIds,
      positions,
      anchors: new Map([["a", "g"], ["b", "g"]]),
    });
    expect([...info.foldingSet].sort()).toEqual([0, 1]);
    expect(info.anchorPosByGroup.get("g")).toEqual({ x: 4, y: 4 });
  });
  it("falls back to the folding members' CENTROID when the group node is off screen", () => {
    const info = resolveGroupFolds({
      nodeIds: ["a", "b", "c"],
      positions: new Float32Array([0, 0, 10, 0, 20, 0]),
      anchors: new Map([["a", "g"], ["b", "g"]]),
    });
    expect(info.anchorPosByGroup.get("g")).toEqual({ x: 5, y: 0 });
  });
  it("returns null for empty anchors or when no folded child is on screen", () => {
    expect(resolveGroupFolds({ nodeIds, positions, anchors: new Map() })).toBeNull();
    expect(
      resolveGroupFolds({ nodeIds, positions, anchors: new Map([["zz", "g"]]) }),
    ).toBeNull();
  });
});

describe("carryScenePositions — by-id coordinate carry", () => {
  it("carries shared ids, applies explicit placements, and neighbour-centroids brand-new nodes", () => {
    const out = carryScenePositions({
      nodeIds: ["s", "grp", "new"],
      positions: new Float32Array([99, 99, 99, 99, 99, 99]),
      edges: new Uint32Array([2, 0]),
      carriedPosById: new Map([["s", { x: 1, y: 2 }]]),
      placedPosById: new Map([["grp", { x: 3, y: 4 }]]),
    });
    expect([out[0], out[1]]).toEqual([1, 2]);
    expect([out[2], out[3]]).toEqual([3, 4]);
    expect([out[4], out[5]]).toEqual([1, 2]);
  });
  it("leaves a brand-new node with no placed neighbour at its scene-baked position", () => {
    const out = carryScenePositions({
      nodeIds: ["s", "new"],
      positions: new Float32Array([0, 0, 7, 8]),
      edges: new Uint32Array([]),
      carriedPosById: new Map([["s", { x: 1, y: 1 }]]),
      placedPosById: new Map(),
    });
    expect([out[2], out[3]]).toEqual([7, 8]);
  });
});

describe("goldenAngleFan — deterministic sunflower", () => {
  it("is order-independent (sorted by id) and places child 0 at anchor+spacing", () => {
    const a = goldenAngleFan({ anchor: { x: 10, y: 20 }, childIds: ["b", "a"], spacing: 5 });
    const b = goldenAngleFan({ anchor: { x: 10, y: 20 }, childIds: ["a", "b"], spacing: 5 });
    expect([...a.entries()]).toEqual([...b.entries()]);
    expect(a.get("a").x).toBeCloseTo(15, 6);
    expect(a.get("a").y).toBeCloseTo(20, 6);
  });
  it("caps the radius", () => {
    const fan = goldenAngleFan({ anchor: { x: 0, y: 0 }, childIds: ["a", "b", "c"], spacing: 100, cap: 50 });
    for (const { x, y } of fan.values()) expect(Math.hypot(x, y)).toBeLessThanOrEqual(50 + 1e-6);
  });
});
