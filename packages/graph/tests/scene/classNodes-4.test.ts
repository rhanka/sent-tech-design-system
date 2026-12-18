import { describe, expect, it } from "vitest";
import { injectOntologyClassNodes, applyGroupCollapse, buildClassParentIndex, buildCommunityParentIndex, injectCommunityNodes } from "../../src/scene";
import { communityGraph, communityOf } from "./classNodes-fixture2";

describe("B2 — T4 community/ontology collapse PARITY (shared engine)", () => {
  it("a community fold matches the same partition expressed as a 1-level ontology fold", () => {
    const cg = communityGraph();
    const ctx = { communityOf, liveKeys: ["People", "Villains"], toneKeyOf: (k) => k };
    const injectedC = injectCommunityNodes(cg, ctx);
    const { parentById, descendantsByTarget, collapseTargetByKey, idByKey } =
      buildCommunityParentIndex(cg, { ...ctx, idByKey: injectedC.idByKey });
    const peopleId = idByKey.get("People");
    const communityOut = applyGroupCollapse(injectedC, {
      parentById,
      collapseTargets: [collapseTargetByKey("People")],
      descendantsByTarget,
    });
    const og = communityGraph();
    const flatHierarchies = {
      schema: "graphify_ontology_class_hierarchies_v1",
      hierarchies: {
        flat: {
          root_class_ids: [peopleId, idByKey.get("Villains")],
          classes_by_id: {
            [peopleId]: {
              id: peopleId, label: "People", parent_id: null, child_ids: [], level: 0,
              member_node_types: ["Character"], member_ids: ["holmes", "watson"],
            },
            [idByKey.get("Villains")]: {
              id: idByKey.get("Villains"), label: "Villains", parent_id: null, child_ids: [], level: 0,
              member_node_types: ["Villain"], member_ids: ["moriarty"],
            },
          },
        },
      },
    };
    const injectedO = injectOntologyClassNodes(og, flatHierarchies, { levels: "all" });
    const { parentById: pOnt, descendantClassIds } = buildClassParentIndex(flatHierarchies);
    const ontologyOut = applyGroupCollapse(injectedO, {
      parentById: pOnt,
      collapseTargets: [peopleId],
      descendantsByTarget: descendantClassIds,
    });
    const topo = (out) =>
      out.links
        .filter((e) => !e.structural)
        .map((e) => `${e.source}|${e.target}|${e.relation}|${e.aggregate_count ?? 1}`)
        .sort();
    expect(topo(communityOut)).toEqual(topo(ontologyOut));
    const cPeople = communityOut.nodes.find((n) => n.id === peopleId);
    const oPeople = ontologyOut.nodes.find((n) => n.id === peopleId);
    expect(cPeople.hidden_node_count).toBe(2);
    expect(oPeople.hidden_node_count).toBe(2);
    expect(cPeople.label).toBe(oPeople.label);
  });
});

describe("B2 — T5 link-bubbling invariant (community axis)", () => {
  it("aggregates parallels, drops self-loops, unions evidence, deterministic order", () => {
    const cg = communityGraph();
    const ctx = { communityOf, liveKeys: ["People", "Villains"], toneKeyOf: (k) => k };
    const injected = injectCommunityNodes(cg, ctx);
    const { parentById, descendantsByTarget, collapseTargetByKey, idByKey } =
      buildCommunityParentIndex(cg, { ...ctx, idByKey: injected.idByKey });
    const peopleId = idByKey.get("People");
    const out = applyGroupCollapse(injected, {
      parentById,
      collapseTargets: [collapseTargetByKey("People")],
      descendantsByTarget,
    });
    const pursues = out.links.filter((e) => e.relation === "pursues");
    expect(pursues).toHaveLength(1);
    expect(pursues[0]).toMatchObject({ source: peopleId, target: "moriarty", aggregate_count: 2 });
    expect(pursues[0].evidence_refs).toEqual(["e2", "e3"]);
    expect(out.links.some((e) => e.relation === "assists")).toBe(false);
    const people = out.nodes.find((n) => n.id === peopleId);
    expect(people.internal_edge_count).toBe(3);
    expect(out.links.every((e) => e.source !== e.target)).toBe(true);
    const keys = out.links.map((e) => `${e.source}|${e.target}|${e.relation}`);
    expect(keys).toEqual([...keys].sort());
  });
});

describe("B2 — T9 A1 live-key guard (no vanish into a missing ancestor)", () => {
  it("a fold key that is NOT live maps no entity, hides nothing", () => {
    const cg = communityGraph();
    const ctx = { communityOf, liveKeys: ["Villains"], toneKeyOf: (k) => k };
    const injected = injectCommunityNodes(cg, ctx);
    const { parentById, descendantsByTarget, idByKey } = buildCommunityParentIndex(cg, {
      ...ctx,
      idByKey: injected.idByKey,
    });
    expect(parentById.has("holmes")).toBe(false);
    expect(parentById.has("watson")).toBe(false);
    const out = applyGroupCollapse(injected, {
      parentById,
      collapseTargets: [],
      descendantsByTarget,
    });
    expect(out).toBe(injected);
    expect(injected.nodes.some((n) => n.id === "holmes")).toBe(true);
    expect(injected.nodes.some((n) => n.id === "watson")).toBe(true);
  });
});

describe("B2 — T10 id-collision safety (A2, NORMATIVE)", () => {
  it("never mints two nodes with the same id when a real node owns the naive id", () => {
    const collidingGraph = {
      nodes: [
        { id: "community-node:People", label: "Decoy", type: "Character" },
        { id: "holmes", label: "Holmes", type: "Character", community_name: "People" },
      ],
      links: [{ source: "holmes", target: "community-node:People", relation: "knows" }],
    };
    const ctx = { communityOf, liveKeys: ["People"], toneKeyOf: (k) => k };
    const out = injectCommunityNodes(collidingGraph, ctx);
    const peopleId = out.idByKey.get("People");
    expect(peopleId).not.toBe("community-node:People");
    const idCounts = new Map();
    for (const n of out.nodes) idCounts.set(n.id, (idCounts.get(n.id) ?? 0) + 1);
    for (const [, count] of idCounts) expect(count).toBe(1);
    expect(out.nodes.find((n) => n.id === "community-node:People").label).toBe("Decoy");
  });
});
