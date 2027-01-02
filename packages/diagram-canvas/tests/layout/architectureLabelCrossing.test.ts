import { describe, expect, it } from "vitest";
import { pinnedArchitectureLabelMeasure, placeArchitectureLabels } from "../../src/presentation/architectureLabels.js";

/**
 * Drawing 26 pass 2 point 3: a name keeps at least one arc radius (4x the
 * hopping shaft's stroke width) plus the border clearance (15) from a
 * crossing on its own line, whenever the line has a free stretch long
 * enough. Here strokeWidth 3.5 gives radius 14, so the clearance is 29.
 */
const CLEAR = 29;

function place(own: readonly { x: number; y: number }[], foreign: readonly { x: number; y: number }[]) {
  const links = [
    { occurrence: "own", pairKey: "own|other", strokeWidth: 3.5, cornerRadius: 16, points: own },
    { occurrence: "other", pairKey: "own|other", strokeWidth: 3.5, cornerRadius: 16, points: foreign },
  ];
  const [placed] = placeArchitectureLabels(
    [{ occurrence: "own", lines: ["Canvas", "UI"], box: { x: 0, y: 0, width: 84, height: 52 } } as never],
    links, [], 1, false, false, pinnedArchitectureLabelMeasure, false, true, false,
    { x: -100, y: -100, width: 800, height: 800 });
  return placed!;
}

describe("names keep clear of crossings on their own line (drawing 26 pass 2 point 3)", () => {
  it("moves a horizontal name off the crossing with a vertical line", () => {
    const placed = place([{ x: 0, y: 60 }, { x: 400, y: 60 }], [{ x: 200, y: 0 }, { x: 200, y: 120 }]);
    expect(placed.onRoute).toBe(true);
    expect(placed.box.y + placed.box.height / 2).toBe(60);
    const edgeDistance = Math.max(200 - (placed.box.x + placed.box.width), placed.box.x - 200);
    expect(edgeDistance).toBeGreaterThanOrEqual(CLEAR);
  });

  it("moves a vertical name off the crossing with a horizontal line", () => {
    const placed = place([{ x: 200, y: 0 }, { x: 200, y: 400 }], [{ x: 0, y: 200 }, { x: 400, y: 200 }]);
    expect(placed.onRoute).toBe(true);
    expect(placed.box.x + placed.box.width / 2).toBe(200);
    const edgeDistance = Math.max(200 - (placed.box.y + placed.box.height), placed.box.y - 200);
    expect(edgeDistance).toBeGreaterThanOrEqual(CLEAR);
  });

  it("still seats the name when no free stretch is long enough", () => {
    const placed = place([{ x: 0, y: 60 }, { x: 140, y: 60 }], [{ x: 70, y: 0 }, { x: 70, y: 120 }]);
    expect(placed.onRoute).toBe(true);
    expect(placed.box.y + placed.box.height / 2).toBe(60);
  });
});
