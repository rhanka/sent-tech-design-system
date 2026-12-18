import { describe, expect, it } from "vitest";
import { communityStats, buildScene } from "../scene/profile";
import { createDefaultViewerState, toggleGroupCommunity, toggleGroupOntology } from "../../src/studio";
import { sampleGraph, groupedGraphFor } from "./communityGroupingPath-fixture1";

describe("B2 — community grouping path (App groupedGraph derivation, sample-shaped data)", () => {
  it("checking a live community collapses its members into the community fold node", () => {
    const graph = sampleGraph();
    const live = communityStats(graph).live;
    const raffles = live.find((c) => c.key === "Raffles");
    expect(raffles, "Raffles must be a live community").toBeTruthy();
    expect(raffles.count).toBe(4);
    let state = createDefaultViewerState();
    state = toggleGroupCommunity(state, raffles.key);
    const out = groupedGraphFor(graph, null, state.options.groupBy.grouped);
    const ids = out.nodes.map((n) => n.id);
    for (const member of ["raffles", "bunny", "crawshay", "alias_amateur"]) {
      expect(ids, `member ${member} must fold into the community node`).not.toContain(member);
    }
    const communityNode = out.nodes.find((n) => n.community_node_kind === "community");
    expect(communityNode, "a community fold node must be present").toBeTruthy();
    expect(communityNode.community_key).toBe("Raffles");
    expect(communityNode.collapsed).toBe(true);
    expect(communityNode.hidden_node_count).toBe(4);
    for (const kept of ["holmes", "watson", "baskerville", "baker"]) {
      expect(ids).toContain(kept);
    }
    const survivingCommunityNodes = out.nodes.filter((n) => n.community_node_kind === "community");
    expect(survivingCommunityNodes.map((n) => n.community_key)).toEqual(["Raffles"]);
    expect(out.nodes.length).toBe(5);
    expect(out.nodes.length).toBeLessThan(graph.nodes.length);
    const scene = buildScene(out, { showWeakLinks: true });
    expect(scene.nodes.some((n) => n.community_node_kind === "community")).toBe(true);
  });
  it("unchecking the community restores the full graph (round-trip)", () => {
    const graph = sampleGraph();
    let state = createDefaultViewerState();
    state = toggleGroupCommunity(state, "Raffles");
    state = toggleGroupCommunity(state, "Raffles");
    const out = groupedGraphFor(graph, null, state.options.groupBy.grouped);
    expect(out).toBe(graph);
    expect(out.nodes.length).toBe(graph.nodes.length);
  });
  it("multi-select: 2 communities + 1 ontology class collapse together", () => {
    const graph = sampleGraph();
    const classHierarchies = {
      schema: "graphify_ontology_class_hierarchies_v1",
      hierarchies: {
        sample: {
          root_class_ids: ["class:Place"],
          classes_by_id: {
            "class:Place": {
              id: "class:Place",
              label: "Place",
              parent_id: null,
              child_ids: [],
              level: 0,
              member_node_types: ["Location"],
              member_ids: ["baker"],
            },
          },
        },
      },
    };
    let state = createDefaultViewerState();
    state = toggleGroupCommunity(state, "Raffles");
    state = toggleGroupCommunity(state, "Hound");
    state = toggleGroupOntology(state, "class:Place");
    const out = groupedGraphFor(graph, classHierarchies, state.options.groupBy.grouped);
    const ids = out.nodes.map((n) => n.id);
    for (const member of ["raffles", "bunny", "crawshay", "alias_amateur", "holmes", "watson", "baskerville"]) {
      expect(ids, `${member} must fold`).not.toContain(member);
    }
    expect(ids).not.toContain("baker");
    expect(ids).toContain("class:Place");
    const communityNodes = out.nodes.filter((n) => n.community_node_kind === "community");
    expect(communityNodes).toHaveLength(2);
    const keys = communityNodes.map((n) => n.community_key).sort();
    expect(keys).toEqual(["Hound", "Raffles"]);
    expect(out.nodes.length).toBe(3);
  });
});
