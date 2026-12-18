import { describe, expect, it } from "vitest";
import { applyOntologyCollapse, buildClassParentIndex, nearestVisibleAncestor } from "../../src/scene";
import { taxonomyHierarchies, injectedTaxonomyGraph } from "./classNodes-fixture2";

describe("buildClassParentIndex", () => {
  it("indexes class parents AND entity->leaf-class, plus class descendants", () => {
    const { parentById, classIdByMemberId, descendantClassIds } =
      buildClassParentIndex(taxonomyHierarchies());
    expect(parentById.get("class:Agent")).toBe(null);
    expect(parentById.get("class:Person")).toBe("class:Agent");
    expect(parentById.get("class:Character")).toBe("class:Person");
    expect(parentById.get("holmes")).toBe("class:Character");
    expect(parentById.get("moriarty")).toBe("class:Villain");
    expect(classIdByMemberId.get("holmes")).toBe("class:Character");
    expect(classIdByMemberId.get("baker")).toBe("class:Place");
    expect([...descendantClassIds.get("class:Agent")].sort()).toEqual([
      "class:Character",
      "class:Person",
      "class:Villain",
    ]);
    expect([...descendantClassIds.get("class:Character")]).toEqual([]);
  });
});

describe("nearestVisibleAncestor", () => {
  it("returns the id itself when visible", () => {
    const { parentById } = buildClassParentIndex(taxonomyHierarchies());
    const visible = new Set(["holmes", "class:Character"]);
    expect(nearestVisibleAncestor("holmes", visible, parentById)).toBe("holmes");
  });
  it("walks up to the nearest visible ancestor when the id is hidden", () => {
    const { parentById } = buildClassParentIndex(taxonomyHierarchies());
    const visible = new Set(["class:Person", "class:Agent"]);
    expect(nearestVisibleAncestor("holmes", visible, parentById)).toBe("class:Person");
  });
  it("returns null when nothing in the chain is visible", () => {
    const { parentById } = buildClassParentIndex(taxonomyHierarchies());
    expect(nearestVisibleAncestor("holmes", new Set(), parentById)).toBe(null);
  });
});

describe("applyOntologyCollapse — empty set", () => {
  it("returns the graph unchanged when nothing is collapsed", () => {
    const g = injectedTaxonomyGraph();
    expect(applyOntologyCollapse(g, taxonomyHierarchies(), { collapsedClassIds: [] })).toBe(g);
    expect(applyOntologyCollapse(g, taxonomyHierarchies())).toBe(g);
  });
});

describe("applyOntologyCollapse — leaf class", () => {
  it("folds member entities into the leaf class, rerouting external edges", () => {
    const g = injectedTaxonomyGraph();
    const out = applyOntologyCollapse(g, taxonomyHierarchies(), {
      collapsedClassIds: ["class:Character"],
    });
    const ids = out.nodes.map((n) => n.id);
    expect(ids).not.toContain("holmes");
    expect(ids).not.toContain("watson");
    expect(ids).toContain("class:Character");
    expect(ids).toContain("moriarty");
    expect(ids).toContain("baker");
    const cls = out.nodes.find((n) => n.id === "class:Character");
    expect(cls.collapsed).toBe(true);
    expect(cls.hidden_node_count).toBe(2);
    expect(cls.internal_edge_count).toBe(3);
    expect(cls.label).toBe("Character (+2)");
    const pursues = out.links.filter((e) => e.relation === "pursues");
    expect(pursues).toHaveLength(1);
    expect(pursues[0].source).toBe("class:Character");
    expect(pursues[0].target).toBe("moriarty");
    expect(pursues[0].aggregate_count).toBe(2);
    expect(pursues[0].evidence_refs).toEqual(["e2", "e3"]);
    expect(pursues[0].structural).toBeUndefined();
    const located = out.links.filter((e) => e.relation === "located_in");
    expect(located.some((e) => e.source === "class:Character" && e.target === "baker")).toBe(
      true,
    );
    expect(located.some((e) => e.source === "moriarty" && e.target === "baker")).toBe(true);
    expect(out.links.every((e) => e.source !== e.target)).toBe(true);
  });
});

describe("applyOntologyCollapse — intermediate super-class (2.d multi-level)", () => {
  it("folds the WHOLE subtree into the collapsed intermediate class", () => {
    const g = injectedTaxonomyGraph();
    const out = applyOntologyCollapse(g, taxonomyHierarchies(), {
      collapsedClassIds: ["class:Person"],
    });
    const ids = out.nodes.map((n) => n.id);
    for (const hidden of ["holmes", "watson", "moriarty", "class:Character", "class:Villain"]) {
      expect(ids).not.toContain(hidden);
    }
    expect(ids).toContain("class:Person");
    expect(ids).toContain("class:Agent");
    expect(ids).toContain("baker");
    const person = out.nodes.find((n) => n.id === "class:Person");
    expect(person.collapsed).toBe(true);
    expect(person.hidden_node_count).toBe(5);
    expect(person.internal_edge_count).toBeGreaterThanOrEqual(3);
    const located = out.links.filter((e) => e.relation === "located_in");
    expect(located).toHaveLength(1);
    expect(located[0]).toMatchObject({ source: "class:Person", target: "baker" });
    expect(located[0].aggregate_count).toBe(2);
    expect(located[0].evidence_refs).toEqual(["e4", "e5"]);
    expect(out.links.some((e) => e.relation === "pursues")).toBe(false);
    expect(out.links.some((e) => e.relation === "assists")).toBe(false);
  });
  it("renders an external edge at the nearest VISIBLE level when an inner class is NOT collapsed", () => {
    const g = injectedTaxonomyGraph();
    const out = applyOntologyCollapse(g, taxonomyHierarchies(), {
      collapsedClassIds: ["class:Villain"],
    });
    const ids = out.nodes.map((n) => n.id);
    expect(ids).not.toContain("moriarty");
    expect(ids).toContain("class:Villain");
    expect(ids).toContain("holmes");
    expect(ids).toContain("watson");
    const pursues = out.links.filter((e) => e.relation === "pursues");
    expect(pursues).toHaveLength(2);
    expect(pursues.map((e) => e.source).sort()).toEqual(["holmes", "watson"]);
    expect(pursues.every((e) => e.target === "class:Villain")).toBe(true);
  });
});
