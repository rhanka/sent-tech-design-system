import { describe, expect, it } from "vitest";
import { createDefaultViewerState, normalizeViewerState, groupKeyForOntology, groupKeyForCommunity, splitGroupedKeys, toggleGroupOntology, toggleGroupCommunity, foldOntologyToLevel, ONTOLOGY_LEVELS } from "../../src/studio";

describe("viewerState — T3 baseline fold-to-level (F8, ontology grouped keys only)", () => {
  it("foldOntologyToLevel SETS the ontology grouped keys to EXACTLY the level ids", () => {
    let s = createDefaultViewerState();
    s = foldOntologyToLevel(s, [
      "class:Narration",
      "class:People",
      "class:Case",
      "class:Place",
    ]);
    expect(splitGroupedKeys(s.options.groupBy.grouped).ontologyClassIds.sort()).toEqual([
      "class:Case",
      "class:Narration",
      "class:People",
      "class:Place",
    ]);
    s = foldOntologyToLevel(s, ["class:Dialogue", "class:Suspects"]);
    const ids = splitGroupedKeys(s.options.groupBy.grouped).ontologyClassIds.sort();
    expect(ids).toEqual(["class:Dialogue", "class:Suspects"]);
    expect(ids).not.toContain("class:Narration");
  });
  it("foldOntologyToLevel REPLACES only ontology keys; community keys are untouched", () => {
    let s = createDefaultViewerState();
    s = toggleGroupCommunity(s, "Baker Street");
    s = toggleGroupOntology(s, "class:OldClass");
    s = foldOntologyToLevel(s, ["class:People", "class:Place"]);
    const { ontologyClassIds, communityKeys } = splitGroupedKeys(s.options.groupBy.grouped);
    expect(ontologyClassIds.sort()).toEqual(["class:People", "class:Place"]);
    expect(ontologyClassIds).not.toContain("class:OldClass");
    expect(communityKeys).toEqual(["Baker Street"]);
  });
  it("foldOntologyToLevel with [] clears the ontology keys but keeps communities", () => {
    let s = createDefaultViewerState();
    s = toggleGroupCommunity(s, "Baker Street");
    s = toggleGroupOntology(s, "class:People");
    s = foldOntologyToLevel(s, []);
    const { ontologyClassIds, communityKeys } = splitGroupedKeys(s.options.groupBy.grouped);
    expect(ontologyClassIds).toEqual([]);
    expect(communityKeys).toEqual(["Baker Street"]);
  });
  it("exposes ONTOLOGY_LEVELS as the Domain/Sub-domain/Type baseline indices", () => {
    expect(ONTOLOGY_LEVELS).toEqual({ domain: 0, subDomain: 1, type: 2 });
  });
});

describe("viewerState — T7 pure migration of LEGACY shapes INTO the grouped set", () => {
  it("migrates legacy flat showOntologyClasses + collapsedClassIds → ontology keys", () => {
    const normalized = normalizeViewerState({
      options: {
        showOntologyClasses: true,
        collapsedClassIds: ["class:Person", "class:Person", "class:Place"],
      },
    });
    const { ontologyClassIds, communityKeys } = splitGroupedKeys(
      normalized.options.groupBy.grouped,
    );
    expect(ontologyClassIds.sort()).toEqual(["class:Person", "class:Place"]);
    expect(communityKeys).toEqual([]);
    expect(normalized.options.showOntologyClasses).toBeUndefined();
    expect(normalized.options.collapsedClassIds).toBeUndefined();
    expect(normalized.options.groupBy.axis).toBeUndefined();
  });
  it("an absent / showOntologyClasses:false groupBy migrates to an EMPTY grouped set", () => {
    expect(normalizeViewerState({}).options.groupBy.grouped).toEqual([]);
    expect(
      normalizeViewerState({ options: { showOntologyClasses: false } }).options.groupBy.grouped,
    ).toEqual([]);
  });
  it("migrates the older axis-scoped groupBy.axis:'ontology' collapse set → ontology keys", () => {
    const normalized = normalizeViewerState({
      options: {
        groupBy: {
          axis: "ontology",
          ontology: { collapsedClassIds: ["class:People", "class:Place"] },
        },
      },
    });
    const { ontologyClassIds, communityKeys } = splitGroupedKeys(
      normalized.options.groupBy.grouped,
    );
    expect(ontologyClassIds.sort()).toEqual(["class:People", "class:Place"]);
    expect(communityKeys).toEqual([]);
    expect(normalized.options.groupBy.axis).toBeUndefined();
  });
  it("migrates the older axis-scoped groupBy.axis:'community' collapse set → community keys", () => {
    const normalized = normalizeViewerState({
      options: {
        groupBy: {
          axis: "community",
          community: { collapsedKeys: ["Baker Street", "Scotland Yard"] },
        },
      },
    });
    const { ontologyClassIds, communityKeys } = splitGroupedKeys(
      normalized.options.groupBy.grouped,
    );
    expect(communityKeys.sort()).toEqual(["Baker Street", "Scotland Yard"]);
    expect(ontologyClassIds).toEqual([]);
  });
  it("BOTH legacy axis collapse sets fold in regardless of which axis was 'active'", () => {
    const normalized = normalizeViewerState({
      options: {
        groupBy: {
          axis: "community",
          ontology: { collapsedClassIds: ["class:People"] },
          community: { collapsedKeys: ["Baker Street"] },
        },
      },
    });
    const { ontologyClassIds, communityKeys } = splitGroupedKeys(
      normalized.options.groupBy.grouped,
    );
    expect(ontologyClassIds).toEqual(["class:People"]);
    expect(communityKeys).toEqual(["Baker Street"]);
  });
  it("a per-item grouped set is preserved as-is (normalized + deduped)", () => {
    const normalized = normalizeViewerState({
      options: {
        groupBy: {
          grouped: [
            groupKeyForOntology("class:People"),
            groupKeyForOntology("class:People"),
            groupKeyForCommunity("Baker Street"),
            "",
          ],
        },
      },
    });
    expect(normalized.options.groupBy.grouped.sort()).toEqual(
      [groupKeyForOntology("class:People"), groupKeyForCommunity("Baker Street")].sort(),
    );
  });
});
