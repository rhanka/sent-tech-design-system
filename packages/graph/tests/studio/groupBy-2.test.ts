import { describe, expect, it } from "vitest";
import { classIdsAtLevel, typeNamesInTaxonomy, ontologyLevelState, levelButtonView, ontologyAbsorption } from "../../src/scene";
import { createDefaultViewerState, toggleGroupOntology, groupOntologyLevel, clearOntologyGrouping, splitGroupedKeys, ONTOLOGY_LEVELS } from "../../src/studio";
import { sampleHierarchies } from "./groupBy-fixture1";

describe("B2 §4 — tri-state bulk-button state mapping (none / partial / all)", () => {
  const ch = sampleHierarchies();
  it("DOMAIN level: none → partial → all as classes get checked", () => {
    let none = ontologyLevelState({ classHierarchies: ch, level: 0, checkedOntologyIds: new Set() });
    expect(none).toMatchObject({ state: "none", done: 0, total: 2 });
    let partial = ontologyLevelState({
      classHierarchies: ch,
      level: 0,
      checkedOntologyIds: new Set(["class:People"]),
    });
    expect(partial).toMatchObject({ state: "partial", done: 1, total: 2 });
    let all = ontologyLevelState({
      classHierarchies: ch,
      level: 0,
      checkedOntologyIds: new Set(["class:People", "class:Place"]),
    });
    expect(all).toMatchObject({ state: "all", done: 2, total: 2 });
  });
  it("TYPE level: total = distinct member_node_types, checked = grouped type names", () => {
    const types = typeNamesInTaxonomy(ch);
    expect(types.sort()).toEqual(["Character", "Location", "Organization"]);
    const partial = ontologyLevelState({
      classHierarchies: ch,
      level: 2,
      checkedTypeNames: new Set(["Character"]),
    });
    expect(partial).toMatchObject({ state: "partial", done: 1, total: 3 });
  });
  it("levelButtonView maps tri-state to DS variant + aria-pressed + badge (NEVER mixed)", () => {
    expect(levelButtonView({ state: "none", done: 0, total: 2 })).toEqual({
      variant: "secondary",
      ariaPressed: "false",
      showBadge: false,
      badge: null,
    });
    expect(levelButtonView({ state: "all", done: 2, total: 2 })).toEqual({
      variant: "primary",
      ariaPressed: "true",
      showBadge: false,
      badge: null,
    });
    expect(levelButtonView({ state: "partial", done: 1, total: 2 })).toEqual({
      variant: "secondary",
      ariaPressed: "false",
      showBadge: true,
      badge: "1/2",
    });
    for (const s of ["none", "partial", "all"]) {
      const v = levelButtonView({ state: s, done: 1, total: 2 });
      expect(["true", "false"]).toContain(v.ariaPressed);
    }
  });
  it("bulk CLICK cycles none→all→none and partial→all (via state actions)", () => {
    let state = createDefaultViewerState();
    state = groupOntologyLevel(state, ONTOLOGY_LEVELS.domain, classIdsAtLevel(ch, 0));
    let ls = ontologyLevelState({
      classHierarchies: ch,
      level: 0,
      checkedOntologyIds: new Set(splitGroupedKeys(state.options.groupBy.grouped).ontologyClassIds),
    });
    expect(ls.state).toBe("all");
    state = clearOntologyGrouping(state);
    ls = ontologyLevelState({
      classHierarchies: ch,
      level: 0,
      checkedOntologyIds: new Set(splitGroupedKeys(state.options.groupBy.grouped).ontologyClassIds),
    });
    expect(ls.state).toBe("none");
    state = toggleGroupOntology(createDefaultViewerState(), "class:People");
    state = groupOntologyLevel(state, ONTOLOGY_LEVELS.domain, classIdsAtLevel(ch, 0));
    ls = ontologyLevelState({
      classHierarchies: ch,
      level: 0,
      checkedOntologyIds: new Set(splitGroupedKeys(state.options.groupBy.grouped).ontologyClassIds),
    });
    expect(ls.state).toBe("all");
  });
});

describe("B2 §3 — nesting absorption", () => {
  const ch = sampleHierarchies();
  it("a sub-domain absorbed by a grouped Domain is excluded + reports its parent", () => {
    const checked = new Set(["class:People"]);
    const abs = ontologyAbsorption(ch, checked);
    expect(abs.get("class:Person")).toMatchObject({ absorbed: true, byLabel: "People" });
    expect(abs.get("class:Organization")).toMatchObject({ absorbed: true, byLabel: "People" });
    expect(abs.get("class:Place").absorbed).toBe(false);
  });
  it("level counts EXCLUDE absorbed classes (denominator shrinks)", () => {
    const ls = ontologyLevelState({
      classHierarchies: ch,
      level: 1,
      checkedOntologyIds: new Set(["class:People"]),
    });
    expect(ls.total).toBe(1);
    expect(ls.members).toEqual(["class:Location"]);
  });
});
