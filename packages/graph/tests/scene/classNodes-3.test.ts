import { describe, expect, it } from "vitest";
import { applyOntologyCollapse, applyGroupCollapse, injectCommunityNodes, communityNodeId, mintCommunityNodeIds } from "../../src/scene";
import { taxonomyHierarchies, injectedTaxonomyGraph, communityGraph, communityOf } from "./classNodes-fixture2";

describe("applyOntologyCollapse — expand restores + determinism", () => {
  it("collapsing then removing the class from the set restores the original topology", () => {
    const g = injectedTaxonomyGraph();
    const collapsed = applyOntologyCollapse(g, taxonomyHierarchies(), {
      collapsedClassIds: ["class:Character"],
    });
    expect(collapsed.nodes.length).toBeLessThan(g.nodes.length);
    const restored = applyOntologyCollapse(g, taxonomyHierarchies(), { collapsedClassIds: [] });
    expect(restored).toBe(g);
  });
  it("is deterministic — same input yields identical output", () => {
    const a = applyOntologyCollapse(injectedTaxonomyGraph(), taxonomyHierarchies(), {
      collapsedClassIds: ["class:Person"],
    });
    const b = applyOntologyCollapse(injectedTaxonomyGraph(), taxonomyHierarchies(), {
      collapsedClassIds: ["class:Person"],
    });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it("never mutates the input graph", () => {
    const g = injectedTaxonomyGraph();
    const beforeNodes = g.nodes.length;
    const beforeLinks = g.links.length;
    applyOntologyCollapse(g, taxonomyHierarchies(), { collapsedClassIds: ["class:Person"] });
    expect(g.nodes.length).toBe(beforeNodes);
    expect(g.links.length).toBe(beforeLinks);
    expect(g.nodes.find((n) => n.id === "class:Person").collapsed).toBeUndefined();
  });
});

describe("B2 — T2 fine sub-domain fold (mixed-depth, sibling stays expanded)", () => {
  it("folds ONE sub-class subtree while its sibling sub-class stays expanded", () => {
    const g = injectedTaxonomyGraph();
    const out = applyOntologyCollapse(g, taxonomyHierarchies(), {
      collapsedClassIds: ["class:Character"],
    });
    const ids = out.nodes.map((n) => n.id);
    expect(ids).not.toContain("holmes");
    expect(ids).not.toContain("watson");
    expect(ids).toContain("class:Character");
    expect(ids).toContain("moriarty");
    expect(ids).toContain("class:Villain");
  });
});

describe("B2 — applyGroupCollapse empty set (T8 engine fast-path)", () => {
  it("returns the input graph unchanged when there is nothing to collapse", () => {
    const g = injectedTaxonomyGraph();
    expect(applyGroupCollapse(g, { collapseTargets: [] })).toBe(g);
    expect(applyGroupCollapse(g, {})).toBe(g);
  });
});

describe("communityNodeId + mintCommunityNodeIds (A2 helper)", () => {
  it("mints namespaced ids and disambiguates a collision deterministically", () => {
    expect(communityNodeId("People")).toBe("community-node:People");
    const existing = new Set(["community-node:People", "watson"]);
    const ids = mintCommunityNodeIds(["People", "Villains"], existing);
    expect(ids.get("People")).not.toBe("community-node:People");
    expect(ids.get("People")).toBe("community-node:People#1");
    expect(ids.get("Villains")).toBe("community-node:Villains");
    for (const id of ids.values()) expect(existing.has(id)).toBe(false);
  });
});

describe("B2 — injectCommunityNodes (synthetic nodes + has_member edges)", () => {
  it("injects one node per LIVE key carrying kind + community_key + tone", () => {
    const g = communityGraph();
    const out = injectCommunityNodes(g, {
      communityOf,
      liveKeys: ["People", "Villains"],
      toneKeyOf: (k) => k,
    });
    const peopleId = out.idByKey.get("People");
    const node = out.nodes.find((n) => n.id === peopleId);
    expect(node).toMatchObject({
      community_node_kind: "community",
      community_key: "People",
      type: "OntologyCommunity",
    });
    const memberEdges = out.links.filter((e) => e.relation === "has_member");
    expect(memberEdges).toHaveLength(3);
    expect(memberEdges.every((e) => e.structural === true)).toBe(true);
    expect(memberEdges.some((e) => e.target === "baker")).toBe(false);
  });
});
