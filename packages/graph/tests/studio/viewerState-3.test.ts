import { describe, expect, it } from "vitest";
import { ENTITY_STATES, createDefaultViewerState, normalizeViewerState, setShowWeakLinks, groupKeyForOntology, ONTOLOGY_LEVELS, setEntityState, toggleSolo, resetVisibility, displayedEntityState, soloActive, hasAnyVisibilityOverride, groupOntologyLevel } from "../../src/studio";
import { K_ONTO, K_COMM, K_TYPE } from "./viewerState-fixture1";

describe("viewerState — 4-state visibility: defaults + normalization (D2)", () => {
  it("defaults to EMPTY hidden + solo sets (fast-path default)", () => {
    const state = createDefaultViewerState();
    expect(state.options.visibility).toEqual({ hidden: [], solo: [] });
    expect(ENTITY_STATES).toEqual(["normal", "grouped", "hidden", "solo"]);
  });
  it("an ABSENT visibility (every pre-feature state) migrates to empty sets", () => {
    expect(normalizeViewerState({}).options.visibility).toEqual({ hidden: [], solo: [] });
    expect(
      normalizeViewerState({ options: { groupBy: { grouped: [K_ONTO] } } }).options.visibility,
    ).toEqual({ hidden: [], solo: [] });
  });
  it("normalizes hidden/solo: dedup, string-only, known-namespace-only", () => {
    const v = normalizeViewerState({
      options: {
        visibility: {
          hidden: [K_COMM, K_COMM, "bogus:x", "noseparator", 42, ""],
          solo: [K_TYPE, K_TYPE, "unknown:y"],
        },
      },
    }).options.visibility;
    expect(v.hidden).toEqual([K_COMM]);
    expect(v.solo).toEqual([K_TYPE]);
  });
  it("grouped-WINS exclusivity: a key both grouped AND hidden drops from hidden", () => {
    const v = normalizeViewerState({
      options: {
        groupBy: { grouped: [K_ONTO] },
        visibility: { hidden: [K_ONTO, K_COMM], solo: [] },
      },
    }).options.visibility;
    expect(v.hidden).toEqual([K_COMM]);
  });
  it("solo is an OVERLAY: solo ∩ grouped and solo ∩ hidden are legal", () => {
    const v = normalizeViewerState({
      options: {
        groupBy: { grouped: [K_ONTO] },
        visibility: { hidden: [K_COMM], solo: [K_ONTO, K_COMM] },
      },
    }).options.visibility;
    expect(v.solo.sort()).toEqual([K_ONTO, K_COMM].sort());
    expect(v.hidden).toEqual([K_COMM]);
  });
});

describe("viewerState — 4-state reducer (setEntityState / toggleSolo / resetVisibility)", () => {
  it("Normal → Grouped → Hidden → Normal (exclusive stored states)", () => {
    let s = createDefaultViewerState();
    expect(displayedEntityState(s, K_COMM)).toBe("normal");
    s = setEntityState(s, K_COMM, "grouped");
    expect(displayedEntityState(s, K_COMM)).toBe("grouped");
    expect(s.options.groupBy.grouped).toEqual([K_COMM]);
    s = setEntityState(s, K_COMM, "hidden");
    expect(displayedEntityState(s, K_COMM)).toBe("hidden");
    expect(s.options.groupBy.grouped).toEqual([]);
    expect(s.options.visibility.hidden).toEqual([K_COMM]);
    s = setEntityState(s, K_COMM, "normal");
    expect(displayedEntityState(s, K_COMM)).toBe("normal");
    expect(s.options.visibility.hidden).toEqual([]);
  });
  it("Solo is a display OVERLAY that PRESERVES the stored Grouped state (§6.2)", () => {
    let s = setEntityState(createDefaultViewerState(), K_ONTO, "grouped");
    s = setEntityState(s, K_ONTO, "solo");
    expect(displayedEntityState(s, K_ONTO)).toBe("solo");
    expect(s.options.groupBy.grouped).toEqual([K_ONTO]);
    expect(s.options.visibility.solo).toEqual([K_ONTO]);
    s = setEntityState(s, K_ONTO, "grouped");
    expect(displayedEntityState(s, K_ONTO)).toBe("grouped");
    expect(s.options.visibility.solo).toEqual([]);
    expect(s.options.groupBy.grouped).toEqual([K_ONTO]);
  });
  it("Solo on a stored-Hidden entity preserves the hidden storage, restored on exit", () => {
    let s = setEntityState(createDefaultViewerState(), K_COMM, "hidden");
    s = setEntityState(s, K_COMM, "solo");
    expect(displayedEntityState(s, K_COMM)).toBe("solo");
    expect(s.options.visibility.hidden).toEqual([K_COMM]);
    s = setEntityState(s, K_COMM, "normal");
    expect(s.options.visibility.solo).toEqual([]);
    expect(s.options.visibility.hidden).toEqual([]);
  });
  it("MULTI-Solo accumulates; each keeps its stored state", () => {
    let s = createDefaultViewerState();
    s = setEntityState(s, K_ONTO, "grouped");
    s = setEntityState(s, K_ONTO, "solo");
    s = setEntityState(s, K_COMM, "solo");
    s = setEntityState(s, K_TYPE, "solo");
    expect(soloActive(s)).toBe(true);
    expect(s.options.visibility.solo.sort()).toEqual([K_ONTO, K_COMM, K_TYPE].sort());
    expect(s.options.groupBy.grouped).toEqual([K_ONTO]);
  });
  it("toggleSolo adds then removes a single entity from the Solo set (§3 Exit)", () => {
    let s = toggleSolo(createDefaultViewerState(), K_COMM);
    expect(s.options.visibility.solo).toEqual([K_COMM]);
    s = toggleSolo(s, K_COMM);
    expect(s.options.visibility.solo).toEqual([]);
    let g = setEntityState(createDefaultViewerState(), K_ONTO, "hidden");
    g = toggleSolo(g, K_ONTO);
    expect(g.options.visibility.hidden).toEqual([K_ONTO]);
    expect(g.options.visibility.solo).toEqual([K_ONTO]);
  });
  it("resetVisibility clears Grouped + Hidden + Solo → all Normal (keeps selection etc.)", () => {
    let s = createDefaultViewerState();
    s = setEntityState(s, K_ONTO, "grouped");
    s = setEntityState(s, K_COMM, "hidden");
    s = setEntityState(s, K_TYPE, "solo");
    expect(hasAnyVisibilityOverride(s)).toBe(true);
    s = setShowWeakLinks(s, false);
    s = resetVisibility(s);
    expect(s.options.groupBy.grouped).toEqual([]);
    expect(s.options.visibility).toEqual({ hidden: [], solo: [] });
    expect(hasAnyVisibilityOverride(s)).toBe(false);
    expect(s.options.showWeakLinks).toBe(false);
  });
  it("setEntityState is a no-op for an empty key / unknown state", () => {
    const s = createDefaultViewerState();
    expect(setEntityState(s, "", "hidden").options.visibility.hidden).toEqual([]);
    expect(setEntityState(s, K_COMM, "bogus").options.visibility.hidden).toEqual([]);
  });
  it("a bulk Group-all over a HIDDEN entity un-hides it (grouped-wins, zero bulk changes)", () => {
    let s = setEntityState(createDefaultViewerState(), groupKeyForOntology("class:People"), "hidden");
    s = groupOntologyLevel(s, ONTOLOGY_LEVELS.domain, ["class:People", "class:Place"]);
    expect(displayedEntityState(s, groupKeyForOntology("class:People"))).toBe("grouped");
    expect(s.options.visibility.hidden).toEqual([]);
  });
});
