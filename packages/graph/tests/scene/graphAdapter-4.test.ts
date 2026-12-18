import { describe, expect, it } from "vitest";
import { buildScene } from "../scene/profile";

describe("computeGodClass — Character-gated box-label class", () => {
  const GRAPH = {
    nodes: [
      { id: "sherlock", label: "Sherlock Holmes", type: "Character" },
      { id: "watson", label: "John Watson", type: "Character" },
      { id: "memoirs", label: "The Memoirs", type: "Work" },
      { id: "baker", label: "221B", type: "Location" },
    ],
    links: [
      { source: "sherlock", target: "watson", relation: "assists" },
      { source: "sherlock", target: "memoirs", relation: "appears_in" },
      { source: "sherlock", target: "baker", relation: "located_in" },
      { source: "watson", target: "memoirs", relation: "appears_in" },
    ],
  };
  it("buildScene overrides god-class hubs to the box glyph (others keep base shapes)", async () => {
    const { buildScene } = await import("./profile");
    const s = buildScene(GRAPH);
    const byId = new Map(s.nodes.map((n) => [n.id, n]));
    expect(byId.get("sherlock").shape).toBe("roundedbox");
    expect(byId.get("watson").shape).toBe("roundedbox");
    expect(byId.get("memoirs").shape).toBe("hexagon");
    expect(byId.get("baker").shape).toBe("triangle");
  });
  it("does not box-label non-Character hubs even when they dominate the graph", async () => {
    const { buildScene, computeGodClass, computeDegrees } = await import("./profile");
    const flipped = {
      nodes: [
        { id: "p1", type: "Paper" },
        { id: "p2", type: "Paper" },
        { id: "lab", type: "Lab" },
      ],
      links: [
        { source: "lab", target: "p1" },
        { source: "lab", target: "p2" },
      ],
    };
    const degree = computeDegrees(flipped.nodes, flipped.links);
    expect(computeGodClass(flipped.nodes, degree, 2)).toBe(null);
    const s = buildScene(flipped);
    const byId = new Map(s.nodes.map((n) => [n.id, n]));
    expect(["box", "roundedbox"]).not.toContain(byId.get("lab").shape);
    expect(byId.get("lab").shape).toBe("dot");
    expect(byId.get("p1").shape).toBe("star");
  });
  it("returns null with no edges or no typed nodes (no override applied)", async () => {
    const { buildScene, computeGodClass } = await import("./profile");
    expect(computeGodClass([{ id: "a", type: "Character" }], new Map([["a", 0]]), 0)).toBe(null);
    const s = buildScene({ nodes: [{ id: "a", type: "Character" }], links: [] });
    expect(s.nodes[0].shape).toBe("diamond");
  });
});

describe("applyWeakFilter (ÉTAPE 1b — scene.json parity)", () => {
  const GRAPH = {
    nodes: [
      { id: "hub", type: "Character", community_name: "C1" },
      { id: "strong", type: "Work", community_name: "C1" },
      { id: "weakonly", type: "Location", community_name: "C2" },
      { id: "lonely", type: "Object" },
    ],
    links: [
      { source: "hub", target: "strong", relation: "appears_in", confidence: "EXTRACTED" },
      { source: "hub", target: "weakonly", relation: "located_in", confidence: "INFERRED" },
    ],
  };
  it("applyWeakFilter(fullScene, false) === buildScene(graph, {showWeakLinks:false})", async () => {
    const { buildScene, applyWeakFilter } = await import("./profile");
    const full = buildScene(GRAPH, { showWeakLinks: true });
    const filtered = applyWeakFilter(full, false);
    const reference = buildScene(GRAPH, { showWeakLinks: false });
    expect(filtered).toEqual(reference);
  });
  it("returns the scene unchanged when showWeak is true", async () => {
    const { buildScene, applyWeakFilter } = await import("./profile");
    const full = buildScene(GRAPH, { showWeakLinks: true });
    expect(applyWeakFilter(full, true)).toEqual(full);
  });
  it("drops weak edges and zeroes weakEdgeCount", async () => {
    const { buildScene, applyWeakFilter } = await import("./profile");
    const full = buildScene(GRAPH, { showWeakLinks: true });
    expect(full.stats.weakEdgeCount).toBe(1);
    const filtered = applyWeakFilter(full, false);
    expect(filtered.edges.some((e) => e.weak)).toBe(false);
    expect(filtered.stats.weakEdgeCount).toBe(0);
    expect(filtered.stats.edgeCount).toBe(1);
    expect(filtered.stats.nodeCount).toBe(full.stats.nodeCount);
    expect(filtered.stats.communityCount).toBe(full.stats.communityCount);
  });
  it("is pure: does not mutate the input scene", async () => {
    const { buildScene, applyWeakFilter } = await import("./profile");
    const full = buildScene(GRAPH, { showWeakLinks: true });
    const snapshot = JSON.parse(JSON.stringify(full));
    applyWeakFilter(full, false);
    expect(full).toEqual(snapshot);
  });
});

describe("withReconcileEdge (SVELTE-7)", () => {
  it("adds a bold reconcile edge between the two twins", async () => {
    const { withReconcileEdge } = await import("./profile");
    const scene = { nodes: [{ id: "A" }, { id: "B" }], edges: [] };
    const out = withReconcileEdge(scene, "A", "B");
    expect(out.edges.length).toBe(1);
    expect(out.edges[0]).toMatchObject({ source: "A", target: "B", relation: "≈ reconcile", reconcile: true });
  });
  it("does not duplicate when a direct edge already exists, and no-ops on missing nodes", async () => {
    const { withReconcileEdge } = await import("./profile");
    const withEdge = { nodes: [{ id: "A" }, { id: "B" }], edges: [{ source: "B", target: "A", relation: "x" }] };
    expect(withReconcileEdge(withEdge, "A", "B").edges.length).toBe(1);
    const missing = { nodes: [{ id: "A" }], edges: [] };
    expect(withReconcileEdge(missing, "A", "ZZ").edges.length).toBe(0);
  });
});
