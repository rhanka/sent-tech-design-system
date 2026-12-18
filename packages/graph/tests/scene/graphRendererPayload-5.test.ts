import { describe, expect, it } from "vitest";
import { buildGraphRendererPayload } from "../scene/profile";
import { edgeDensityScale, defaultEdgeOpacityFor, EDGE_ALPHA_FLOOR } from "../../src/scene";
import { makeTriangleScene } from "./graphRendererPayload-fixture1";

describe("graphRendererPayload", () => {
  it("dims non-incident edges FURTHER than nodes when hoveredNodeId is set", () => {
    const scene = makeTriangleScene();
    const payload = buildGraphRendererPayload(scene, { hoveredNodeId: "a", nodeRadius: 3 });
    const graph = payload.renderGraph;
    const iA = payload.nodeIndexById.get("a");
    const edgeCount = graph.edges.length / 2;
    for (let e = 0; e < edgeCount; e++) {
      const src = graph.edges[e * 2];
      const tgt = graph.edges[e * 2 + 1];
      const isIncident = src === iA || tgt === iA;
      const alpha = payload.style.edgeColors[e * 4 + 3];
      if (isIncident) {
        expect(alpha).toBe(179);
      } else {
        expect(alpha).toBe(38);
      }
    }
  });
  it("renders main-graph edges at ~0.5 alpha by default (no selection/hover/focus)", () => {
    const scene = makeTriangleScene();
    const payload = buildGraphRendererPayload(scene, { nodeRadius: 3 });
    const edgeCount = payload.renderGraph.edges.length / 2;
    for (let e = 0; e < edgeCount; e++) {
      expect(payload.style.edgeColors[e * 4 + 3]).toBe(128);
    }
  });
  it("fades the DEFAULT edge alpha on dense graphs so the layout stays visible", () => {
    expect(edgeDensityScale(1)).toBe(1);
    expect(edgeDensityScale(6000)).toBe(1);
    expect(edgeDensityScale(24000)).toBeCloseTo(0.5, 2);
    expect(edgeDensityScale(1_000_000)).toBe(0.35);
    expect(defaultEdgeOpacityFor(6000)).toBeCloseTo(0.5, 5);
    expect(defaultEdgeOpacityFor(24000)).toBeCloseTo(0.25, 2);
    const nodes = Array.from({ length: 200 }, (_, i) => ({ id: `n${i}`, x: i, y: i }));
    const edges = Array.from({ length: 24000 }, (_, i) => ({
      source: `n${i % 200}`,
      target: `n${(i * 7 + 1) % 200}`,
    }));
    const payload = buildGraphRendererPayload({ nodes, edges });
    expect(payload.style.edgeColors[3]).toBe(
      Math.round(255 * defaultEdgeOpacityFor(edges.length)),
    );
    expect(payload.style.edgeColors[3]).toBeLessThan(128);
  });
  it("lets an EXPLICIT edge opacity govern the base alpha, undiluted by density", () => {
    const nodes = Array.from({ length: 200 }, (_, i) => ({ id: `n${i}`, x: i, y: i }));
    const edges = Array.from({ length: 24000 }, (_, i) => ({
      source: `n${i % 200}`,
      target: `n${(i * 7 + 1) % 200}`,
    }));
    const alphaAt = (edgeOpacity) =>
      buildGraphRendererPayload({ nodes, edges }, { edgeOpacity }).style.edgeColors[3];
    expect(alphaAt(1)).toBe(255);
    expect(alphaAt(0.5)).toBe(128);
    expect(alphaAt(0.02)).toBe(5);
    const sparse = buildGraphRendererPayload(
      { nodes, edges: edges.slice(0, 100) },
      { edgeOpacity: 0.75 },
    );
    expect(sparse.style.edgeColors[3]).toBe(alphaAt(0.75));
    expect(alphaAt(1) - alphaAt(0.02)).toBeGreaterThan(240);
  });
  it("grades the density falloff via edgeAlphaShape (not the base alpha) at the dense endpoint", () => {
    const nodes = [
      { id: "hub", x: 0, y: 0 },
      { id: "mid", x: 0, y: 100 },
      { id: "low-a", x: 0, y: 200 },
      { id: "low-b", x: 100, y: 200 },
      ...Array.from({ length: 32 }, (_, i) => ({ id: `hub-${i}`, x: 100, y: i })),
      ...Array.from({ length: 8 }, (_, i) => ({ id: `mid-${i}`, x: 100, y: 100 + i })),
    ];
    const edges = [
      { source: "low-a", target: "low-b" },
      ...Array.from({ length: 32 }, (_, i) => ({ source: "hub", target: `hub-${i}` })),
      ...Array.from({ length: 8 }, (_, i) => ({ source: "mid", target: `mid-${i}` })),
    ];
    const payload = buildGraphRendererPayload({ nodes, edges });
    const renderedIndexOf = (inputIndex) =>
      Array.from(payload.renderGraph.edgeInputIndices).indexOf(inputIndex);
    const baseAlphaForInputEdge = (inputIndex) =>
      payload.baseStyle.edgeColors[renderedIndexOf(inputIndex) * 4 + 3];
    const sourceShapeForInputEdge = (inputIndex) =>
      payload.baseStyle.edgeAlphaShape[renderedIndexOf(inputIndex) * 3];
    expect(baseAlphaForInputEdge(0)).toBe(128);
    expect(baseAlphaForInputEdge(1)).toBe(128);
    expect(baseAlphaForInputEdge(33)).toBe(128);
    const lowShape = sourceShapeForInputEdge(0);
    const hubShape = sourceShapeForInputEdge(1);
    const midShape = sourceShapeForInputEdge(33);
    expect(lowShape).toBe(255);
    expect(midShape).toBeLessThan(lowShape);
    expect(hubShape).toBeLessThan(midShape);
    expect(hubShape).toBeGreaterThanOrEqual(Math.round(255 * EDGE_ALPHA_FLOOR));
  });
  it("dims non-neighbour nodes when a node is selected (selectedIds)", () => {
    const scene = makeTriangleScene();
    const payload = buildGraphRendererPayload(scene, { selectedIds: ["b"], nodeRadius: 3 });
    const iA = payload.nodeIndexById.get("a");
    const iB = payload.nodeIndexById.get("b");
    const iC = payload.nodeIndexById.get("c");
    const iD = payload.nodeIndexById.get("d");
    expect(payload.style.nodeColors[iA * 4 + 3]).toBe(255);
    expect(payload.style.nodeColors[iB * 4 + 3]).toBe(255);
    expect(payload.style.nodeColors[iD * 4 + 3]).toBe(255);
    expect(payload.style.nodeColors[iC * 4 + 3]).toBeLessThanOrEqual(90);
  });
});
