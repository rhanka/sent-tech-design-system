import { describe, expect, it } from "vitest";
import { computeDisplayHiddenIds, groupKeyForOntology, groupKeyForCommunity, groupKeyForType } from "../../src/scene";
import { sampleNodes, classHierarchies, hidden, asSet } from "./entityVisibility-fixture1";

describe("computeDisplayHiddenIds — Hidden tier (union suppression, Normal abstains)", () => {
  it("hiding a TYPE hides EVERY node of that type — even in Normal communities (NOT a no-op)", () => {
    const out = computeDisplayHiddenIds({
      nodes: sampleNodes(),
      hiddenKeys: [groupKeyForType("Character")],
      soloKeys: [],
      classHierarchies,
    });
    expect(asSet(out)).toEqual(hidden(["holmes", "watson", "moriarty"]));
  });
  it("hiding a COMMUNITY hides its members across types", () => {
    const out = computeDisplayHiddenIds({
      nodes: sampleNodes(),
      hiddenKeys: [groupKeyForCommunity("Hound")],
      soloKeys: [],
      classHierarchies,
    });
    expect(asSet(out)).toEqual(hidden(["holmes", "watson", "yard", "baker"]));
  });
  it("hiding a DOMAIN class hides its whole subtree (ancestor expansion)", () => {
    const out = computeDisplayHiddenIds({
      nodes: sampleNodes(),
      hiddenKeys: [groupKeyForOntology("class:People")],
      soloKeys: [],
      classHierarchies,
    });
    expect(asSet(out)).toEqual(hidden(["holmes", "watson", "moriarty"]));
  });
  it("multi-entity CROSS-AXIS hidden keys UNION (any Hidden owner hides)", () => {
    const out = computeDisplayHiddenIds({
      nodes: sampleNodes(),
      hiddenKeys: [groupKeyForCommunity("Hound"), groupKeyForType("Character")],
      soloKeys: [],
      classHierarchies,
    });
    expect(asSet(out)).toEqual(hidden(["holmes", "watson", "moriarty", "yard", "baker"]));
  });
  it("an EMPTY override yields an empty mask", () => {
    expect(
      computeDisplayHiddenIds({ nodes: sampleNodes(), hiddenKeys: [], soloKeys: [], classHierarchies }).size,
    ).toBe(0);
  });
});

describe("computeDisplayHiddenIds — Solo tier (union whitelist, complement hidden)", () => {
  it("solo a TYPE shows only that type, hiding the complement", () => {
    const out = computeDisplayHiddenIds({
      nodes: sampleNodes(),
      hiddenKeys: [],
      soloKeys: [groupKeyForType("Character")],
      classHierarchies,
    });
    expect(asSet(out)).toEqual(hidden(["yard", "baker"]));
  });
  it("MULTI-Solo shows the UNION of the solo entities", () => {
    const out = computeDisplayHiddenIds({
      nodes: sampleNodes(),
      hiddenKeys: [],
      soloKeys: [groupKeyForCommunity("Web"), groupKeyForType("Organization")],
      classHierarchies,
    });
    expect(asSet(out)).toEqual(hidden(["holmes", "watson", "baker"]));
  });
  it("Solo OVERRIDES the entity's OWN stored Hidden (storedHidden \\ solo)", () => {
    const out = computeDisplayHiddenIds({
      nodes: sampleNodes(),
      hiddenKeys: [groupKeyForCommunity("Hound")],
      soloKeys: [groupKeyForCommunity("Hound")],
      classHierarchies,
    });
    expect(asSet(out)).toEqual(hidden(["moriarty"]));
  });
  it("a NON-solo stored Hidden still suppresses INSIDE the Solo whitelist", () => {
    const out = computeDisplayHiddenIds({
      nodes: sampleNodes(),
      hiddenKeys: [groupKeyForCommunity("Hound")],
      soloKeys: [groupKeyForType("Character")],
      classHierarchies,
    });
    expect(asSet(out)).toEqual(hidden(["holmes", "watson", "yard", "baker"]));
  });
});

describe("computeDisplayHiddenIds — a group node's visibility FOLLOWS its entity", () => {
  it("masks community / type / class SYNTHETIC nodes via their own predicates (no id parsing)", () => {
    const nodes = [
      ...sampleNodes(),
      { id: "community-node:Hound", community_node_kind: "community", community_key: "Hound" },
      { id: "type-node:Character", type_node_kind: "type", type_name: "Character" },
      { id: "class:Detective", ontology_node_kind: "class" },
    ];
    let out = computeDisplayHiddenIds({
      nodes,
      hiddenKeys: [groupKeyForCommunity("Hound")],
      soloKeys: [],
      classHierarchies,
    });
    expect(out.has("community-node:Hound")).toBe(true);
    expect(out.has("type-node:Character")).toBe(false);
    out = computeDisplayHiddenIds({
      nodes,
      hiddenKeys: [groupKeyForOntology("class:People")],
      soloKeys: [],
      classHierarchies,
    });
    expect(out.has("class:Detective")).toBe(true);
    out = computeDisplayHiddenIds({
      nodes,
      hiddenKeys: [groupKeyForType("Character")],
      soloKeys: [],
      classHierarchies,
    });
    expect(out.has("type-node:Character")).toBe(true);
  });
});
