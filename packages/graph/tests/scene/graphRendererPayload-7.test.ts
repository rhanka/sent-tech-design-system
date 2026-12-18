import { describe, expect, it } from "vitest";
import { buildGraphRendererPayload } from "../scene/profile";
import { computeLayoutBuffer, LAYOUT_MODE_FORCE, LAYOUT_MODE_GRID, LAYOUT_MODE_LAYERS, LAYOUT_MODE_METRO, LAYOUT_MODE_RADIAL, LAYOUT_MODES, morphPositions, nodeTypesForPayload } from "../../src/scene";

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
  it("morphPositions: t=0 → bufA, t=1 → bufB, midpoint = average, all nodes moved", () => {
    const bufA = new Float32Array([0, 0, 10, 10, -4, 8]);
    const bufB = new Float32Array([2, 2, 30, -10, 0, 0]);
    expect(Array.from(morphPositions(bufA, bufB, 0))).toEqual(Array.from(bufA));
    expect(Array.from(morphPositions(bufA, bufB, 1))).toEqual(Array.from(bufB));
    const mid = morphPositions(bufA, bufB, 0.5);
    for (let i = 0; i < bufA.length; i += 1) {
      expect(mid[i]).toBeCloseTo((bufA[i] + bufB[i]) / 2, 5);
    }
    const nodeCount = bufA.length / 2;
    for (let n = 0; n < nodeCount; n += 1) {
      expect(mid[n * 2]).not.toBe(bufA[n * 2]);
      expect(mid[n * 2 + 1]).not.toBe(bufA[n * 2 + 1]);
    }
  });
  it("morphPositions clamps t to [0,1] and reuses a supplied out buffer", () => {
    const bufA = new Float32Array([0, 0]);
    const bufB = new Float32Array([10, 20]);
    expect(Array.from(morphPositions(bufA, bufB, -1))).toEqual([0, 0]);
    expect(Array.from(morphPositions(bufA, bufB, 2))).toEqual([10, 20]);
    const out = new Float32Array(2);
    const result = morphPositions(bufA, bufB, 1, out);
    expect(result).toBe(out);
    expect(Array.from(out)).toEqual([10, 20]);
  });
  it("morphPositions returns null on missing input", () => {
    expect(morphPositions(null, new Float32Array(2), 0.5)).toBeNull();
    expect(morphPositions(new Float32Array(2), null, 0.5)).toBeNull();
  });
  it("nodeTypesForPayload reads node_type node-order-keyed (parallel to nodeIds)", () => {
    const payload = buildGraphRendererPayload(makeTypedScene(), { nodeRadius: 3 });
    const types = nodeTypesForPayload(payload);
    expect(types.length).toBe(payload.renderGraph.nodeIds.length);
    for (let i = 0; i < types.length; i += 1) {
      const id = payload.renderGraph.nodeIds[i];
      expect(types[i]).toBe(payload.nodeById.get(id)?.node_type ?? null);
    }
    expect(types[payload.nodeIndexById.get("d")]).toBeNull();
  });
  it("computeLayoutBuffer('layers') bands typed nodes into swimlanes (2·n floats)", () => {
    const payload = buildGraphRendererPayload(makeTypedScene(), { nodeRadius: 3 });
    const n = payload.renderGraph.nodeIds.length;
    const layers = computeLayoutBuffer(payload, LAYOUT_MODE_LAYERS);
    expect(layers).toBeInstanceOf(Float32Array);
    expect(layers.length).toBe(n * 2);
    const iA = payload.nodeIndexById.get("a");
    const iB = payload.nodeIndexById.get("b");
    const iC = payload.nodeIndexById.get("c");
    expect(layers[iA * 2 + 1]).toBe(layers[iB * 2 + 1]);
    expect(layers[iA * 2 + 1]).not.toBe(layers[iC * 2 + 1]);
    expect(Array.from(layers)).not.toEqual(Array.from(payload.renderGraph.positions));
  });
  it("computeLayoutBuffer('force') returns a COPY of the cached buffer (no cold re-solve)", () => {
    const payload = buildGraphRendererPayload(makeTypedScene(), { nodeRadius: 3 });
    const n = payload.renderGraph.nodeIds.length;
    const cached = new Float32Array(n * 2).fill(3);
    const out = computeLayoutBuffer(payload, LAYOUT_MODE_FORCE, { forceBuffer: cached });
    expect(Array.from(out)).toEqual(Array.from(cached));
    expect(out).not.toBe(cached);
  });
  it("computeLayoutBuffer('force') falls back to the current positions without a cache", () => {
    const payload = buildGraphRendererPayload(makeTypedScene(), { nodeRadius: 3 });
    const out = computeLayoutBuffer(payload, LAYOUT_MODE_FORCE);
    expect(Array.from(out)).toEqual(Array.from(payload.renderGraph.positions));
  });
  it("computeLayoutBuffer degrades to null for a missing payload", () => {
    expect(computeLayoutBuffer(null, LAYOUT_MODE_LAYERS)).toBeNull();
  });
  it("the switcher offers Force / Radial / Layers / Grid / Metro", () => {
    const ids = LAYOUT_MODES.map((m) => m.id);
    expect(ids).toEqual([
      LAYOUT_MODE_FORCE,
      LAYOUT_MODE_RADIAL,
      LAYOUT_MODE_LAYERS,
      LAYOUT_MODE_GRID,
      LAYOUT_MODE_METRO,
    ]);
    expect(LAYOUT_MODES.map((m) => m.label)).toEqual(["Force", "Radial", "Layers", "Grid", "Metro"]);
  });
  it("every switcher mode yields a valid 2·n buffer via computeLayoutBuffer", () => {
    const payload = buildGraphRendererPayload(makeTypedScene(), { nodeRadius: 3 });
    const n = payload.renderGraph.nodeIds.length;
    const cached = new Float32Array(n * 2).fill(2);
    for (const mode of LAYOUT_MODES) {
      const buf = computeLayoutBuffer(payload, mode.id, { forceBuffer: cached });
      expect(buf, `mode ${mode.id}`).toBeInstanceOf(Float32Array);
      expect(buf.length, `mode ${mode.id}`).toBe(n * 2);
      for (const v of buf) expect(Number.isFinite(v)).toBe(true);
    }
  });
  it("computeLayoutBuffer('radial') hubs the highest-degree node at the origin", () => {
    const payload = buildGraphRendererPayload(makeTypedScene(), { nodeRadius: 3 });
    const n = payload.renderGraph.nodeIds.length;
    const radial = computeLayoutBuffer(payload, LAYOUT_MODE_RADIAL);
    expect(radial).toBeInstanceOf(Float32Array);
    expect(radial.length).toBe(n * 2);
    const iA = payload.nodeIndexById.get("a");
    expect(radial[iA * 2]).toBe(0);
    expect(radial[iA * 2 + 1]).toBe(0);
  });
});
