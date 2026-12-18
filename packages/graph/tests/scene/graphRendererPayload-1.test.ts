import { describe, expect, it } from "vitest";
import { buildGraphRendererPayload, colorForGroup, GROUP_PALETTE, buildScene, communityStats, shapeForType } from "../scene/profile";
import { densityScale, nodeGroup } from "../../src/scene";

describe("renderer node shapes match the type legend", () => {
  it("uses shapeForType for entities while preserving boxes, synthetic groups, and fallbacks", () => {
    const entityTypes = ["Case", "Character", "Evidence", "Location"];
    const nodes = entityTypes.map((type, index) => ({
      id: `entity-${index}`,
      label: type,
      type,
      shape: "dot",
    }));
    nodes.push(
      {
        id: "case-from-type-name",
        label: "Case from type_name",
        type_name: "Case",
        shape: "dot",
      },
      {
        id: "work-box",
        label: "Work box",
        type: "Work",
        shape: "roundedbox",
      },
      {
        id: "community-group",
        label: "Community",
        type: "OntologyCommunity",
        community_node_kind: "community",
        shape: "triangle",
      },
      {
        id: "type-group",
        label: "Type group",
        type: "OntologyTypeGroup",
        type_node_kind: "type",
        shape: "diamond",
      },
      {
        id: "ontology-class-group",
        label: "Ontology class",
        type: "OntologyClass",
        ontology_node_kind: "class",
        shape: "square",
      },
      { id: "untyped", label: "Untyped", shape: "hexagon" },
    );
    const payload = buildGraphRendererPayload({ nodes, edges: [] });
    for (const [index, type] of entityTypes.entries()) {
      expect(payload.nodeById.get(`entity-${index}`).shape, type).toBe(
        shapeForType({ type }),
      );
    }
    expect(payload.nodeById.get("entity-0").shape).toBe("star");
    expect(payload.nodeById.get("case-from-type-name").shape).toBe(
      shapeForType({ type: "Case" }),
    );
    expect(payload.nodeById.get("work-box").shape).toBe("roundedbox");
    expect(payload.nodeById.get("community-group").shape).toBe("triangle");
    expect(payload.nodeById.get("type-group").shape).toBe("diamond");
    expect(payload.nodeById.get("ontology-class-group").shape).toBe("square");
    expect(payload.nodeById.get("untyped").shape).toBe("hexagon");
  });
});

describe("community colour single source (BUG B)", () => {
  const GRAPH = {
    nodes: [
      { id: "a1", community_name: "Alpha big" },
      { id: "a2", community_name: "Alpha big" },
      { id: "a3", community_name: "Alpha big" },
      { id: "b1", community_name: "Beta mid" },
      { id: "b2", community_name: "Beta mid" },
      { id: "g1", community_name: "Gamma small" },
    ],
    links: [
      { source: "a1", target: "a2" },
      { source: "a2", target: "a3" },
      { source: "b1", target: "b2" },
      { source: "a1", target: "g1" },
    ],
  };
  it("colorForGroup is a stable palette lookup", () => {
    expect(GROUP_PALETTE).toContain(colorForGroup("Alpha big"));
    expect(colorForGroup("Alpha big")).toBe(colorForGroup("Alpha big"));
  });
  it("every legend swatch colour equals the canvas node fill for that community", () => {
    const scene = buildScene(GRAPH);
    const payload = buildGraphRendererPayload(scene, { nodeRadius: 3 });
    const { live } = communityStats(GRAPH);
    for (const community of live) {
      const memberNode = GRAPH.nodes.find((n) => n.community_name === community.key);
      const canvasColor = payload.nodeById.get(memberNode.id).color;
      expect(community.color, `legend ${community.key}`).toBe(canvasColor);
      expect(community.color).toBe(colorForGroup(nodeGroup(memberNode)));
    }
  });
});

describe("densityScale", () => {
  it("is 1 at or below the reference node count (1000 confirmed good)", () => {
    expect(densityScale(1)).toBe(1);
    expect(densityScale(500)).toBe(1);
    expect(densityScale(1000)).toBe(1);
  });
  it("shrinks the base radius as node count grows beyond the reference", () => {
    expect(densityScale(2000)).toBeLessThan(1);
    expect(densityScale(4000)).toBeCloseTo(0.5, 5);
    expect(densityScale(5000)).toBeLessThan(densityScale(2000));
  });
  it("never drops below the MIN floor (0.45)", () => {
    expect(densityScale(100000)).toBe(0.45);
    expect(densityScale(1e9)).toBe(0.45);
  });
  it("scales the effective node sizes in the payload while preserving the degree spread", () => {
    const dense = Array.from({ length: 4000 }, (_, i) => ({
      id: `n${i}`,
      label: `N${i}`,
      x: i,
      y: 0,
      weight: 1,
    }));
    const sparse = dense.slice(0, 500);
    const densePayload = buildGraphRendererPayload({ nodes: dense, edges: [] }, { nodeRadius: 3 });
    const sparsePayload = buildGraphRendererPayload({ nodes: sparse, edges: [] }, { nodeRadius: 3 });
    expect(densePayload.style.nodeSizes[0]).toBeLessThan(sparsePayload.style.nodeSizes[0]);
    expect(densePayload.style.nodeSizes[0] / sparsePayload.style.nodeSizes[0]).toBeCloseTo(0.5, 5);
  });
});
