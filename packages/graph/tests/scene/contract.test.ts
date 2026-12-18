import { expect, it } from "vitest";
import {
  applyTimeFilter, buildScene, buildGraphRendererPayload, relationEdgeLanes,
  closedTemporalBounds, overlapsClosedTemporalWindow, isStrongEdge,
  groupKeyForHierarchy, parseHierarchyKey, reconTwinPinOffset,
} from "../../src/scene";

it("keeps closed endpoints, rejecting inverted and malformed intervals", () => {
  expect(closedTemporalBounds({ t: 2, t_end: 1 })).toBeUndefined();
  expect(closedTemporalBounds({ t: 1, t_end: null })).toBeUndefined();
  expect(overlapsClosedTemporalWindow({ t: 1, t_end: 2 }, 2, 3)).toBe(true);
  const scene = buildScene({ nodes: [{ id: "a", t: 1, t_end: 2 }, { id: "b", t: 3 }] });
  expect(applyTimeFilter(scene, 2).nodes.map(n => n.id)).toEqual(["a"]);
});

it("separates parallel edges stably and preserves explicit lanes", () => {
  const edge = { source: "a", target: "b" };
  expect(relationEdgeLanes([{ ...edge, relation: "z" }, { ...edge, relation: "a" },
    { source: "b", target: "a" }, { ...edge, relation: "zz", curvature: 1 }], 0.15))
    .toEqual([0.27, 0.15, 0.15, 1]);
  expect(isStrongEdge({})).toBe(true);
  for (const assertion_basis of ["document_inferred", "heuristic_guess"]) {
    expect(isStrongEdge({ confidence: "EXTRACTED", assertion_basis })).toBe(false);
  }
});

it("accepts per-root encodings, measurements and theme colours", () => {
  const graph = { nodes: [{ id: "a", type: "A", fx: 1, fy: 2 }, { id: "b" }],
    edges: [{ source: "a", target: "b", relation: "r" }] };
  const scene = buildScene(graph, { profile: { shapes: { A: "star" }, dashes: { r: "dashed" } } });
  expect(scene.nodes[0]).toMatchObject({ shape: "star", fx: 1, fy: 2 });
  expect(scene.edges[0].dash).toBe("dashed");
  expect(buildGraphRendererPayload(scene, { palette: ["#010203"] }).style.nodeColors.slice(0, 4))
    .toEqual(new Uint8Array([1, 2, 3, 255]));
  expect(reconTwinPinOffset("x", "y", { measure: () => 200 })).toBeGreaterThan(100);
  expect(parseHierarchyKey(groupKeyForHierarchy("f:g", "n:x"))).toEqual({ forestKey: "f:g", nodeId: "n:x" });
});
