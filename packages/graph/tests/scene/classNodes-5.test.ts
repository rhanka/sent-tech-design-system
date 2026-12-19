import { describe, expect, it } from "vitest";
import { applyOntologyCollapse, applyGroupCollapse, readFoldAnchors } from "../../src/scene";
import { taxonomyGraph } from "./classNodes-fixture1";
import { taxonomyHierarchies, injectedTaxonomyGraph } from "./classNodes-fixture2";

describe("applyGroupCollapse — fold-anchor metadata (readFoldAnchors)", () => {
  it("maps every folded descendant to its nearest collapsed ancestor (multi-level)", () => {
    const g = injectedTaxonomyGraph();
    const out = applyOntologyCollapse(g, taxonomyHierarchies(), {
      collapsedClassIds: ["class:Person"],
    });
    const anchors = readFoldAnchors(out);
    expect(anchors).toBeInstanceOf(Map);
    expect(anchors.get("holmes")).toBe("class:Person");
    expect(anchors.get("watson")).toBe("class:Person");
    expect(anchors.get("moriarty")).toBe("class:Person");
    expect(anchors.get("class:Character")).toBe("class:Person");
    expect(anchors.get("class:Villain")).toBe("class:Person");
    expect(anchors.has("class:Person")).toBe(false);
    expect(anchors.has("baker")).toBe(false);
    const again = readFoldAnchors(
      applyOntologyCollapse(g, taxonomyHierarchies(), { collapsedClassIds: ["class:Person"] }),
    );
    expect([...again.entries()].sort()).toEqual([...anchors.entries()].sort());
  });
  it("attributes each folded node to the NEAREST collapsed ancestor when nested", () => {
    const g = injectedTaxonomyGraph();
    const out = applyOntologyCollapse(g, taxonomyHierarchies(), {
      collapsedClassIds: ["class:Person", "class:Character"],
    });
    const anchors = readFoldAnchors(out);
    expect(anchors.get("holmes")).toBe("class:Character");
    expect(anchors.get("watson")).toBe("class:Character");
    expect(anchors.get("moriarty")).toBe("class:Person");
  });
  it("is non-enumerable — invisible to spread / Object.keys / toEqual", () => {
    const g = injectedTaxonomyGraph();
    const out = applyOntologyCollapse(g, taxonomyHierarchies(), {
      collapsedClassIds: ["class:Character"],
    });
    expect(Object.keys(out)).toEqual(["nodes", "links"]);
    const spread = { ...out };
    expect(readFoldAnchors(spread).size).toBe(0);
    expect(readFoldAnchors(out).get("holmes")).toBe("class:Character");
  });
  it("returns an empty map for a graph with no fold metadata (fast path)", () => {
    expect(readFoldAnchors(taxonomyGraph()).size).toBe(0);
    expect(readFoldAnchors(null).size).toBe(0);
    expect(readFoldAnchors(undefined).size).toBe(0);
    const g = injectedTaxonomyGraph();
    expect(readFoldAnchors(applyGroupCollapse(g, { collapseTargets: [] })).size).toBe(0);
  });
});
