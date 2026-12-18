import { describe, expect, it } from "vitest";
import { buildGraphRendererPayload } from "../scene/profile";
import { computeLayoutBuffer, DEFAULT_EDGE_CURVATURE, findNearestEdge, LAYOUT_MODE_GRID, LAYOUT_MODES, morphPositions } from "../../src/scene";

describe("layout switcher seam (Lot 1) — morphPositions / computeLayoutBuffer", () => {
  const makeTypedScene = () => ({
    nodes: [
      { id: "a", label: "A", type: "Character", x: 10, y: 10, weight: 1 },
      { id: "b", label: "B", type: "Character", x: 20, y: 20, weight: 1 },
      { id: "c", label: "C", type: "Location", x: 30, y: 30, weight: 1 },
      { id: "d", label: "D", x: 40, y: 40, weight: 1 },
    ],
    edges: [{ source: "a", target: "b", relation: "knows" }],
    stats: { nodeCount: 4, edgeCount: 1, weakEdgeCount: 0, communityCount: 1 },
  });
  it("computeLayoutBuffer('grid') lays nodes on a centred ceil(√n) grid", () => {
    const payload = buildGraphRendererPayload(makeTypedScene(), { nodeRadius: 3 });
    const n = payload.renderGraph.nodeIds.length;
    const grid = computeLayoutBuffer(payload, LAYOUT_MODE_GRID);
    expect(grid).toBeInstanceOf(Float32Array);
    expect(grid.length).toBe(n * 2);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < grid.length; i += 2) {
      minX = Math.min(minX, grid[i]); maxX = Math.max(maxX, grid[i]);
      minY = Math.min(minY, grid[i + 1]); maxY = Math.max(maxY, grid[i + 1]);
    }
    expect(minX + maxX).toBeCloseTo(0, 5);
    expect(minY + maxY).toBeCloseTo(0, 5);
    expect(Array.from(grid)).not.toEqual(Array.from(payload.renderGraph.positions));
  });
  describe("edge hover after a layout settles (remark 3)", () => {
    const makeRingScene = (n = 8) => {
      const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, label: `N${i}` }));
      const edges = Array.from({ length: n }, (_, i) => ({ source: `n${i}`, target: `n${(i + 1) % n}` }));
      return { nodes, edges };
    };
    for (const mode of LAYOUT_MODES) {
      it(`findNearestEdge hits an edge midpoint right after settling "${mode.id}"`, () => {
        const scene = makeRingScene();
        const payload = buildGraphRendererPayload(scene, { nodeRadius: 3 });
        const forceBase = new Float32Array(payload.renderGraph.positions);
        const settled = computeLayoutBuffer(payload, mode.id, { forceBuffer: forceBase });
        payload.renderGraph.positions.set(settled);
        const iA = payload.nodeIndexById.get("n0");
        const iB = payload.nodeIndexById.get("n1");
        const midX = (payload.renderGraph.positions[iA * 2] + payload.renderGraph.positions[iB * 2]) / 2;
        const midY = (payload.renderGraph.positions[iA * 2 + 1] + payload.renderGraph.positions[iB * 2 + 1]) / 2;
        const hit = findNearestEdge(payload, midX, midY, 40);
        expect(hit, `mode ${mode.id}`).not.toBeNull();
        expect([hit.edge.source, hit.edge.target]).toEqual(["n0", "n1"]);
      });
      it(`findNearestEdge still hits after a payload REBUILD re-applies the settled "${mode.id}" buffer`, () => {
        const scene = makeRingScene();
        let payload = buildGraphRendererPayload(scene, { nodeRadius: 3 });
        const forceBase = new Float32Array(payload.renderGraph.positions);
        const settled = computeLayoutBuffer(payload, mode.id, { forceBuffer: forceBase });
        payload.renderGraph.positions.set(settled);
        const activeLayoutBuffer = new Float32Array(settled);
        const rebuilt = buildGraphRendererPayload(scene, { selectedIds: ["n0"], nodeRadius: 3 });
        rebuilt.renderGraph.positions.set(activeLayoutBuffer);
        const iA = rebuilt.nodeIndexById.get("n0");
        const iB = rebuilt.nodeIndexById.get("n1");
        const midX = (rebuilt.renderGraph.positions[iA * 2] + rebuilt.renderGraph.positions[iB * 2]) / 2;
        const midY = (rebuilt.renderGraph.positions[iA * 2 + 1] + rebuilt.renderGraph.positions[iB * 2 + 1]) / 2;
        const hit = findNearestEdge(rebuilt, midX, midY, 40);
        expect(hit, `mode ${mode.id}`).not.toBeNull();
        expect([hit.edge.source, hit.edge.target]).toEqual(["n0", "n1"]);
      });
    }
  });
});

describe("Curved-links toggle (Lot 4, R3)", () => {
  const makeEdgeScene = () => ({
    nodes: [
      { id: "a", label: "A", x: 0, y: 0, weight: 1, group: "G1" },
      { id: "b", label: "B", x: 100, y: 0, weight: 1, group: "G1" },
    ],
    edges: [{ source: "a", target: "b", relation: "links" }],
    stats: { nodeCount: 2, edgeCount: 1, weakEdgeCount: 0, communityCount: 1 },
  });
  it("defaults to the current curved behaviour (0.15) when the option is unset", () => {
    const payload = buildGraphRendererPayload(makeEdgeScene(), { nodeRadius: 3 });
    expect(payload.style.edgeCurvatures[0]).toBeCloseTo(DEFAULT_EDGE_CURVATURE, 6);
    expect(DEFAULT_EDGE_CURVATURE).toBe(0.15);
    expect(payload.edges[0].curvature).toBeCloseTo(0.15, 6);
  });
  it("OFF → 0 (straight) and ON → 0.15, flipping the curvature the builder emits", () => {
    const straight = buildGraphRendererPayload(makeEdgeScene(), { nodeRadius: 3, curvedLinks: false });
    const curved = buildGraphRendererPayload(makeEdgeScene(), { nodeRadius: 3, curvedLinks: true });
    expect(straight.style.edgeCurvatures[0]).toBe(0);
    expect(curved.style.edgeCurvatures[0]).toBeCloseTo(0.15, 6);
    expect(straight.edges[0].curvature).toBe(0);
    expect(curved.edges[0].curvature).toBeCloseTo(0.15, 6);
  });
  it("explicit curvedLinks:true is byte-identical to the unset default", () => {
    const def = buildGraphRendererPayload(makeEdgeScene(), { nodeRadius: 3 });
    const on = buildGraphRendererPayload(makeEdgeScene(), { nodeRadius: 3, curvedLinks: true });
    expect(Array.from(on.style.edgeCurvatures)).toEqual(Array.from(def.style.edgeCurvatures));
  });
});
