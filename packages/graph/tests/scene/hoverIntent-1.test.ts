import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOVER_INTENT_DWELL_MS, createHoverIntent, shouldDelayConnectedDim } from "../../src/scene";

describe("hover-intent dwell gate", () => {
  it("defers the dim ONLY before the first selection/focus", () => {
    expect(shouldDelayConnectedDim({ selectedIds: [], focusId: null })).toBe(true);
    expect(shouldDelayConnectedDim({ selectedIds: [], focusId: undefined })).toBe(true);
    expect(shouldDelayConnectedDim({})).toBe(true);
    expect(shouldDelayConnectedDim({ selectedIds: ["a"], focusId: null })).toBe(false);
    expect(shouldDelayConnectedDim({ selectedIds: [], focusId: "f" })).toBe(false);
    expect(shouldDelayConnectedDim({ selectedIds: ["a", "b"], focusId: "f" })).toBe(false);
  });
  describe("createHoverIntent timer", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    it("no-selection hover: NO dim before 200ms, dim AFTER", () => {
      const apply = vi.fn();
      const hi = createHoverIntent(apply);
      hi.request({ immediate: false });
      vi.advanceTimersByTime(HOVER_INTENT_DWELL_MS - 1);
      expect(apply).not.toHaveBeenCalled();
      expect(hi.isPending()).toBe(true);
      vi.advanceTimersByTime(1);
      expect(apply).toHaveBeenCalledTimes(1);
      expect(hi.isPending()).toBe(false);
    });
    it("pointer leaves (cancel) before the dwell → NEVER dims", () => {
      const apply = vi.fn();
      const hi = createHoverIntent(apply);
      hi.request({ immediate: false });
      vi.advanceTimersByTime(100);
      hi.cancel();
      vi.advanceTimersByTime(1000);
      expect(apply).not.toHaveBeenCalled();
    });
    it("selection/focus present → IMMEDIATE dim (no dwell)", () => {
      const apply = vi.fn();
      const hi = createHoverIntent(apply);
      hi.request({ immediate: true });
      expect(apply).toHaveBeenCalledTimes(1);
      expect(hi.isPending()).toBe(false);
    });
    it("hover target change restarts the dwell (no early dim)", () => {
      const apply = vi.fn();
      const hi = createHoverIntent(apply);
      hi.request({ immediate: false });
      vi.advanceTimersByTime(150);
      hi.request({ immediate: false });
      vi.advanceTimersByTime(150);
      expect(apply).not.toHaveBeenCalled();
      vi.advanceTimersByTime(50);
      expect(apply).toHaveBeenCalledTimes(1);
    });
    it("keeps the current dim while empty space has not completed its dwell", () => {
      let target = "node-a";
      let appliedTarget = null;
      const hi = createHoverIntent(() => {
        appliedTarget = target;
      });
      hi.request({ immediate: false });
      vi.advanceTimersByTime(HOVER_INTENT_DWELL_MS);
      expect(appliedTarget).toBe("node-a");
      target = null;
      hi.request({ immediate: false });
      vi.advanceTimersByTime(HOVER_INTENT_DWELL_MS - 1);
      expect(appliedTarget).toBe("node-a");
      vi.advanceTimersByTime(1);
      expect(appliedTarget).toBeNull();
    });
    it("an immediate request cancels a pending dwell (selection appears mid-dwell)", () => {
      const apply = vi.fn();
      const hi = createHoverIntent(apply);
      hi.request({ immediate: false });
      vi.advanceTimersByTime(120);
      hi.request({ immediate: true });
      expect(apply).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      expect(apply).toHaveBeenCalledTimes(1);
    });
  });
});
