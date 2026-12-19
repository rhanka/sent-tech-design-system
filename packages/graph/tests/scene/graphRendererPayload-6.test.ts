import { focusColor, buildGraphRendererPayload } from "../scene/profile";
import { describe, expect, it } from "vitest";
import { cssColorToRgba, interpolateGroupFadeStyle, interpolateMergeStyle } from "../../src/scene";
import { makeTriangleScene } from "./graphRendererPayload-fixture1";

describe("graphRendererPayload", () => {
  it("emits the primary halo over the exact selected-node 1-hop neighbourhood", () => {
    const scene = makeTriangleScene();
    const payload = buildGraphRendererPayload(scene, { selectedIds: ["b"], nodeRadius: 3 });
    const halo = payload.style.haloMask;
    const edgeHalo = payload.style.edgeHaloMask;
    const iA = payload.nodeIndexById.get("a");
    const iB = payload.nodeIndexById.get("b");
    const iC = payload.nodeIndexById.get("c");
    const iD = payload.nodeIndexById.get("d");
    expect([...halo]).toEqual([1, 1, 0, 1]);
    expect([...edgeHalo]).toEqual([1, 0, 1]);
    expect([...payload.style.haloColor]).toEqual([...focusColor]);
        expect(focusColor).toEqual(cssColorToRgba("oklch(50% 0.134 242.749)"));
    expect([...payload.style.nodeColors.slice(iA * 4, iA * 4 + 3)]).toEqual(
      [...payload.baseStyle.nodeColors.slice(iA * 4, iA * 4 + 3)],
    );
    expect([...payload.style.nodeColors.slice(iB * 4, iB * 4 + 3)]).toEqual(
      [...payload.baseStyle.nodeColors.slice(iB * 4, iB * 4 + 3)],
    );
    expect(halo[iC]).toBe(0);
    expect(halo[iD]).toBe(1);
    expect(payload.style.edgeWidths[0]).toBeGreaterThan(payload.baseStyle.edgeWidths[0]);
  });
  it("does NOT dim anything when neither selectedIds nor hoveredNodeId are provided", () => {
    const scene = makeTriangleScene();
    const payload = buildGraphRendererPayload(scene, { nodeRadius: 3 });
    const nodeCount = payload.renderGraph.nodeIds.length;
    for (let i = 0; i < nodeCount; i++) {
      expect(payload.style.nodeColors[i * 4 + 3]).toBe(255);
    }
  });
  it("fades the merging source node and its incident edges during merge", () => {
    const payload = buildGraphRendererPayload({
      nodes: [
        { id: "candidate", label: "Candidate", x: 0, y: 0, weight: 1 },
        { id: "canonical", label: "Canonical", x: 100, y: 40, weight: 1 },
        { id: "neighbor", label: "Neighbor", x: -20, y: 10, weight: 1 },
      ],
      edges: [
        { source: "candidate", target: "neighbor", relation: "mentions" },
        { source: "canonical", target: "neighbor", relation: "seen_by" },
      ],
      stats: { nodeCount: 3, edgeCount: 2, weakEdgeCount: 0, communityCount: 1 },
    });
    const style = interpolateMergeStyle(payload, { from: "candidate", into: "canonical" }, 0.5);
    expect(style.nodeColors[3]).toBe(128);
    expect(style.edgeColors[3]).toBe(64);
    expect(style.edgeColors[7]).toBe(128);
    expect(payload.style.nodeColors[3]).toBe(255);
  });
});

describe("interpolateGroupFadeStyle (collapse/expand fade)", () => {
  const makePayload = () =>
    buildGraphRendererPayload({
      nodes: [
        { id: "a", label: "A", x: 0, y: 0, weight: 1 },
        { id: "b", label: "B", x: 100, y: 40, weight: 1 },
        { id: "c", label: "C", x: -20, y: 10, weight: 1 },
      ],
      edges: [
        { source: "a", target: "c", relation: "mentions" },
        { source: "b", target: "c", relation: "seen_by" },
      ],
      stats: { nodeCount: 3, edgeCount: 2, weakEdgeCount: 0, communityCount: 1 },
    });
  it("fades + shrinks the folding set and its incident edges, leaving others intact", () => {
    const payload = makePayload();
    const baseSizeA = payload.style.nodeSizes[0];
    const style = interpolateGroupFadeStyle(payload, new Set([0]), 0.5, 0.5);
    expect(style.nodeColors[3]).toBe(128);
    expect(style.nodeSizes[0]).toBeCloseTo(baseSizeA * 0.5, 5);
    expect(style.nodeColors[7]).toBe(255);
    expect(style.nodeSizes[1]).toBe(payload.style.nodeSizes[1]);
    expect(style.edgeColors[3]).toBe(64);
    expect(style.edgeColors[7]).toBe(128);
    expect(payload.style.nodeColors[3]).toBe(255);
    expect(payload.style.nodeSizes[0]).toBe(baseSizeA);
  });
  it("t=0 fully hides (alpha 0) and t=1 (scale 1) is byte-identical to base alpha", () => {
    const payload = makePayload();
    const hidden = interpolateGroupFadeStyle(payload, new Set([0]), 0, 1);
    expect(hidden.nodeColors[3]).toBe(0);
    expect(hidden.edgeColors[3]).toBe(0);
    const full = interpolateGroupFadeStyle(payload, new Set([0]), 1, 1);
    expect(full.nodeColors[3]).toBe(payload.style.nodeColors[3]);
    expect(full.edgeColors[3]).toBe(payload.style.edgeColors[3]);
  });
  it("returns the base style unchanged when the folding set is empty", () => {
    const payload = makePayload();
    expect(interpolateGroupFadeStyle(payload, new Set(), 0.5)).toBe(payload.style);
  });
  it("clamps alpha/size scales to [0,1] and accepts any iterable of indices", () => {
    const payload = makePayload();
    const style = interpolateGroupFadeStyle(payload, [0], 5, -3);
    expect(style.nodeColors[3]).toBe(255);
    expect(style.nodeSizes[0]).toBe(0);
  });
});
