import { describe, expect, it } from "vitest";
import { applyVisibilityToScene } from "../../src/scene";
import { hidden } from "./entityVisibility-fixture1";

describe("applyVisibilityToScene — scene filter", () => {
  const scene = () => ({
    nodes: [{ id: "a" }, { id: "b" }, { id: "c" }],
    edges: [
      { source: "a", target: "b" },
      { source: "b", target: "c", weak: true },
    ],
    stats: { nodeCount: 3, edgeCount: 2, weakEdgeCount: 1, communityCount: 2 },
  });
  it("drops hidden nodes + dangling edges and recomputes counts", () => {
    const out = applyVisibilityToScene(scene(), new Set(["b"]));
    expect(out.nodes.map((n) => n.id)).toEqual(["a", "c"]);
    expect(out.edges).toEqual([]);
    expect(out.stats.nodeCount).toBe(2);
    expect(out.stats.edgeCount).toBe(0);
    expect(out.stats.weakEdgeCount).toBe(0);
    expect(out.stats.communityCount).toBe(2);
  });
  it("an EMPTY mask returns the SAME scene reference (byte-identity fast path)", () => {
    const s = scene();
    expect(applyVisibilityToScene(s, new Set())).toBe(s);
    expect(applyVisibilityToScene(s, [])).toBe(s);
  });
  it("hide-EVERYTHING yields a graceful empty scene (no crash, no refit)", () => {
    const out = applyVisibilityToScene(scene(), new Set(["a", "b", "c"]));
    expect(out.nodes).toEqual([]);
    expect(out.edges).toEqual([]);
    expect(out.stats.nodeCount).toBe(0);
  });
});
