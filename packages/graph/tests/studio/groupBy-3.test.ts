import { describe, expect, it } from "vitest";
import { computeGroupTransition } from "../../src/scene";
import { communityStats } from "../scene/profile";
import { createDefaultViewerState, toggleGroupOntology, toggleGroupType, toggleGroupCommunity, groupAllCommunities, clearOntologyGrouping, clearCommunityGrouping, hasOntologyGrouping, hasCommunityGrouping, splitGroupedKeys } from "../../src/studio";
import { sampleGraph } from "./groupBy-fixture1";

describe("B2 §4/§5 — scope-local ungroup-all (disabled when nothing grouped)", () => {
  it("ontology ungroup-all clears ONLY ontology+type keys; community survives", () => {
    let state = createDefaultViewerState();
    state = toggleGroupOntology(state, "class:Person");
    state = toggleGroupType(state, "Location");
    state = toggleGroupCommunity(state, "Hound");
    expect(hasOntologyGrouping(state)).toBe(true);
    expect(hasCommunityGrouping(state)).toBe(true);
    state = clearOntologyGrouping(state);
    expect(hasOntologyGrouping(state)).toBe(false);
    expect(hasCommunityGrouping(state)).toBe(true);
    expect(splitGroupedKeys(state.options.groupBy.grouped).communityKeys).toEqual(["Hound"]);
  });
  it("community ungroup-all clears ONLY community keys; ontology survives", () => {
    let state = createDefaultViewerState();
    state = toggleGroupOntology(state, "class:Person");
    state = toggleGroupCommunity(state, "Hound");
    state = clearCommunityGrouping(state);
    expect(hasCommunityGrouping(state)).toBe(false);
    expect(hasOntologyGrouping(state)).toBe(true);
  });
  it("hasOntologyGrouping / hasCommunityGrouping are false by default (Ungroup all disabled)", () => {
    const state = createDefaultViewerState();
    expect(hasOntologyGrouping(state)).toBe(false);
    expect(hasCommunityGrouping(state)).toBe(false);
  });
  it("community FLAT bulk: groupAllCommunities then all-grouped predicate", () => {
    const graph = sampleGraph();
    const liveKeys = communityStats(graph).live.map((c) => c.key);
    let state = groupAllCommunities(createDefaultViewerState(), liveKeys);
    const grouped = new Set(splitGroupedKeys(state.options.groupBy.grouped).communityKeys);
    expect(liveKeys.every((k) => grouped.has(k))).toBe(true);
  });
});

describe("computeGroupTransition — collapse/expand direction detection", () => {
  it("children newly FOLDED (none revealed) → collapse, anchored via the NEXT map", () => {
    const t = computeGroupTransition({
      prevFoldAnchors: new Map(),
      nextFoldAnchors: new Map([
        ["holmes", "class:People"],
        ["watson", "class:People"],
      ]),
    });
    expect(t).not.toBeNull();
    expect(t.direction).toBe("collapse");
    expect(t.anchorByNodeId.get("holmes")).toBe("class:People");
    expect(t.anchorByNodeId.get("watson")).toBe("class:People");
    expect(t.anchorByNodeId.size).toBe(2);
  });
  it("an incremental collapse only animates the NEWLY-folded children (delta)", () => {
    const t = computeGroupTransition({
      prevFoldAnchors: new Map([
        ["holmes", "class:People"],
        ["watson", "class:People"],
      ]),
      nextFoldAnchors: new Map([
        ["holmes", "class:People"],
        ["watson", "class:People"],
        ["moriarty", "class:Villains"],
      ]),
    });
    expect(t.direction).toBe("collapse");
    expect([...t.anchorByNodeId.keys()]).toEqual(["moriarty"]);
    expect(t.anchorByNodeId.get("moriarty")).toBe("class:Villains");
  });
  it("children newly REVEALED (none folded) → expand, anchored via the PREV map", () => {
    const t = computeGroupTransition({
      prevFoldAnchors: new Map([
        ["holmes", "class:People"],
        ["watson", "class:People"],
      ]),
      nextFoldAnchors: new Map(),
    });
    expect(t.direction).toBe("expand");
    expect(t.anchorByNodeId.get("holmes")).toBe("class:People");
    expect(t.anchorByNodeId.get("watson")).toBe("class:People");
    expect(t.anchorByNodeId.size).toBe(2);
  });
  it("a MIXED change (some folded AND some revealed) → null (hard cut fallback)", () => {
    const t = computeGroupTransition({
      prevFoldAnchors: new Map([["holmes", "class:People"]]),
      nextFoldAnchors: new Map([["moriarty", "class:Villains"]]),
    });
    expect(t).toBeNull();
  });
  it("a no-op change (identical fold maps) → null", () => {
    expect(
      computeGroupTransition({
        prevFoldAnchors: new Map([["holmes", "class:People"]]),
        nextFoldAnchors: new Map([["holmes", "class:People"]]),
      }),
    ).toBeNull();
  });
  it("robust to ASYNC fold landing: a key change that folds NOTHING yet → null", () => {
    expect(
      computeGroupTransition({
        prevFoldAnchors: new Map(),
        nextFoldAnchors: new Map(),
      }),
    ).toBeNull();
  });
  it("defaults are safe — no args → null", () => {
    expect(computeGroupTransition()).toBeNull();
  });
});
