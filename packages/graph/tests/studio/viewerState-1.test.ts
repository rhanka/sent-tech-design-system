import { describe, expect, it } from "vitest";
import { GROUP_KIND, createDefaultViewerState, setShowWeakLinks, groupKeyForOntology, groupKeyForCommunity, splitGroupedKeys, toggleGroupItem, toggleGroupOntology, toggleGroupCommunity, isOntologyGrouped, isCommunityGrouped, clearGrouping } from "../../src/studio";

describe("viewerState — group-by data model (B2 per-item grouped set)", () => {
  it("defaults to an EMPTY grouped set (fast-path default — nothing grouped)", () => {
    const state = createDefaultViewerState();
    expect(state.options.groupBy.grouped).toEqual([]);
    expect(state.options.showWeakLinks).toBe(true);
    expect(state.options.groupBy.axis).toBeUndefined();
    expect(state.options.showOntologyClasses).toBeUndefined();
    expect(state.options.collapsedClassIds).toBeUndefined();
  });
  it("namespaced key builders round-trip through splitGroupedKeys (colons preserved)", () => {
    expect(groupKeyForOntology("class:People")).toBe(`${GROUP_KIND.ontology}:class:People`);
    expect(groupKeyForCommunity("People of London")).toBe(
      `${GROUP_KIND.community}:People of London`,
    );
    const grouped = [
      groupKeyForOntology("class:People"),
      groupKeyForCommunity("scope:central:42"),
    ];
    const { ontologyClassIds, communityKeys } = splitGroupedKeys(grouped);
    expect(ontologyClassIds).toEqual(["class:People"]);
    expect(communityKeys).toEqual(["scope:central:42"]);
  });
  it("splitGroupedKeys ignores malformed / unknown-prefixed / empty keys", () => {
    const { ontologyClassIds, communityKeys } = splitGroupedKeys([
      "ontology:class:Person",
      "community:Baker Street",
      "bogus:whatever",
      "ontology:",
      "",
      "noseparator",
      42,
    ]);
    expect(ontologyClassIds).toEqual(["class:Person"]);
    expect(communityKeys).toEqual(["Baker Street"]);
  });
  it("does not interfere with setShowWeakLinks (and grouped set survives)", () => {
    const grouped = toggleGroupOntology(createDefaultViewerState(), "class:People");
    const next = setShowWeakLinks(grouped, false);
    expect(next.options.showWeakLinks).toBe(false);
    expect(next.options.groupBy.grouped).toEqual([groupKeyForOntology("class:People")]);
  });
});

describe("viewerState — per-item toggle (ontology + community, independent)", () => {
  it("toggleGroupOntology adds then removes an ontology key (idempotent toggle)", () => {
    let s = createDefaultViewerState();
    s = toggleGroupOntology(s, "class:People");
    expect(s.options.groupBy.grouped).toEqual([groupKeyForOntology("class:People")]);
    expect(isOntologyGrouped(s, "class:People")).toBe(true);
    s = toggleGroupOntology(s, "class:People");
    expect(s.options.groupBy.grouped).toEqual([]);
    expect(isOntologyGrouped(s, "class:People")).toBe(false);
  });
  it("toggleGroupCommunity adds a community key WITHOUT touching ontology keys", () => {
    let s = toggleGroupOntology(createDefaultViewerState(), "class:People");
    s = toggleGroupCommunity(s, "People of London");
    expect(isOntologyGrouped(s, "class:People")).toBe(true);
    expect(isCommunityGrouped(s, "People of London")).toBe(true);
    const { ontologyClassIds, communityKeys } = splitGroupedKeys(s.options.groupBy.grouped);
    expect(ontologyClassIds).toEqual(["class:People"]);
    expect(communityKeys).toEqual(["People of London"]);
  });
  it("toggleGroupItem is a no-op for a non-string / empty key", () => {
    const s = createDefaultViewerState();
    expect(toggleGroupItem(s, "").options.groupBy.grouped).toEqual([]);
    expect(toggleGroupItem(s, null).options.groupBy.grouped).toEqual([]);
    expect(toggleGroupOntology(s, "").options.groupBy.grouped).toEqual([]);
    expect(toggleGroupCommunity(s, null).options.groupBy.grouped).toEqual([]);
  });
  it("MULTI-SELECT: several ontology classes + communities group simultaneously", () => {
    let s = createDefaultViewerState();
    s = toggleGroupOntology(s, "class:People");
    s = toggleGroupOntology(s, "class:Place");
    s = toggleGroupCommunity(s, "Baker Street");
    s = toggleGroupCommunity(s, "Scotland Yard");
    const { ontologyClassIds, communityKeys } = splitGroupedKeys(s.options.groupBy.grouped);
    expect(ontologyClassIds.sort()).toEqual(["class:People", "class:Place"]);
    expect(communityKeys.sort()).toEqual(["Baker Street", "Scotland Yard"]);
    s = toggleGroupOntology(s, "class:People");
    const after = splitGroupedKeys(s.options.groupBy.grouped);
    expect(after.ontologyClassIds).toEqual(["class:Place"]);
    expect(after.communityKeys.sort()).toEqual(["Baker Street", "Scotland Yard"]);
  });
  it("the grouped set is deduped (re-checking the same item never duplicates)", () => {
    let s = createDefaultViewerState();
    s = toggleGroupOntology(s, "class:People");
    s = toggleGroupOntology(s, "class:People");
    s = toggleGroupOntology(s, "class:People");
    expect(s.options.groupBy.grouped).toEqual([groupKeyForOntology("class:People")]);
  });
  it("clearGrouping empties the whole grouped set (ungroup everything)", () => {
    let s = createDefaultViewerState();
    s = toggleGroupOntology(s, "class:People");
    s = toggleGroupCommunity(s, "Baker Street");
    s = clearGrouping(s);
    expect(s.options.groupBy.grouped).toEqual([]);
  });
});
