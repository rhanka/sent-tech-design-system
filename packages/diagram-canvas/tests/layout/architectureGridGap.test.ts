import { describe, expect, it } from "vitest";
import { architectureGrid, type GridLink } from "../../src/layout/architectureGrid.js";
import type { LineLayout } from "../../src/layout/measure.js";
import type { PackBox } from "../../src/layout/pack.js";

/**
 * Drawing 26 item 2b: an inter-row space opens only to what it must hold —
 * the smallest pill of each crossing name plus its border clearances,
 * counted once (names side by side take the maximum), never to the 160 cap.
 */
const boxes: readonly PackBox[] = Array.from({ length: 4 }, () => ({ width: 460, height: 200 }));
const wrap = (height: number, width = 100): LineLayout => ({ lines: ["x"], width, height, overflow: false });
const link = (from: number, to: number, heights: readonly number[]): GridLink =>
  ({ from, to, labels: heights.map(height => wrap(height)) });

describe("architecture grid row gaps (drawing 26 item 2b)", () => {
  it("holds one-line names at the base gutter, not the 160 ceiling", () => {
    const grid = architectureGrid(boxes, [link(0, 2, [30, 52])], undefined, 16 / 9, [], 0, 0, true);
    expect(grid!.y).toEqual([96]);
  });

  it("opens only to the tallest smallest pill, counted once", () => {
    const grid = architectureGrid(boxes,
      [link(0, 2, [74]), link(1, 3, [52]), link(0, 1, []), link(2, 3, [])], undefined, 16 / 9, [], 0, 0, true);
    // 74 + 2*15 border clearance + 27 arrowhead run-up, not 74+52 and not 160.
    expect(grid!.y).toEqual([131]);
  });

  it("opens nothing for an unlabelled crossing", () => {
    const grid = architectureGrid(boxes, [{ from: 0, to: 2, labels: [] }], undefined, 16 / 9, [], 0, 0, true);
    expect(grid!.y).toEqual([96]);
  });
});
