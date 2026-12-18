import { describe, expect, it } from "vitest";
import { createDefaultViewerState, toggleEntitySet } from "../../src/studio";

describe("toggleEntitySet (Lot 2 — Hierarchies subtree select)", () => {
  it("adds every id of a not-fully-selected set and focuses the first added", () => {
    let s = createDefaultViewerState();
    s = toggleEntitySet(s, ["a", "b", "c"]);
    expect(s.selection.entities.sort()).toEqual(["a", "b", "c"]);
    expect(s.focusId).toBe("a");
  });
  it("removes the whole set when every id is already selected", () => {
    let s = toggleEntitySet(createDefaultViewerState(), ["a", "b"]);
    s = toggleEntitySet(s, ["a", "b"]);
    expect(s.selection.entities).toEqual([]);
    expect(s.focusId).toBeNull();
  });
  it("adds only the MISSING ids of a partially-selected set (union, not toggle-each)", () => {
    let s = toggleEntitySet(createDefaultViewerState(), ["a"]);
    s = toggleEntitySet(s, ["a", "b", "c"]);
    expect(s.selection.entities.sort()).toEqual(["a", "b", "c"]);
    expect(s.focusId).toBe("b");
  });
  it("is a normalize-only no-op for an empty / all-blank set", () => {
    const s0 = createDefaultViewerState();
    expect(toggleEntitySet(s0, []).selection.entities).toEqual([]);
    expect(toggleEntitySet(s0, ["", null, undefined]).selection.entities).toEqual([]);
  });
});
