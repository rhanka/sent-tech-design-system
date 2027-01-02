import { describe, expect, it } from "vitest";
import { rectsIntersect } from "../../src/geometry.js";
import { pinnedArchitectureLabelMeasure, placeArchitectureLabels } from "../../src/presentation/architectureLabels.js";

/**
 * Drawing 26 item 2: a name on a vertical run crossing the space between
 * two card rows takes the middle of that space; when it is taken, the
 * nearest free height; names in the same space share one height.
 */
const cards = [
  { x: 0, y: 0, width: 460, height: 200 },
  { x: 0, y: 360, width: 460, height: 200 },
  { x: 598, y: 0, width: 460, height: 200 },
  { x: 598, y: 360, width: 460, height: 200 },
];
// Gap between rows: y 200..360, middle 280. Runs below have midpoint 300.
const place = (links: readonly { occurrence: string; x: number }[], shapes: readonly { x: number; y: number; width: number; height: number }[] = []) =>
  placeArchitectureLabels(
    links.map(link => ({
      occurrence: link.occurrence, lines: ["Canvas", "UI"],
      box: { x: 0, y: 0, width: 84, height: 52 },
    }) as never),
    links.map(link => ({
      occurrence: link.occurrence, pairKey: link.occurrence, strokeWidth: 2, cornerRadius: 16,
      points: [{ x: link.x, y: 100 }, { x: link.x, y: 500 }],
    })),
    shapes, 1, false, false, pinnedArchitectureLabelMeasure, false, true, false,
    { x: 0, y: 0, width: 1058, height: 560 }, undefined, cards,
  );

describe("vertical-middle label placement (drawing 26 item 2)", () => {
  it("centres names on vertical runs in the middle of the inter-row space", () => {
    const [placed] = place([{ occurrence: "a", x: 200 }]);
    expect(placed!.box.y + placed!.box.height / 2).toBe(280);
  });

  it("shares one height for names side by side in the same space", () => {
    const placed = place([{ occurrence: "a", x: 200 }, { occurrence: "b", x: 500 }]);

    expect(placed.map(label => label.box.y + label.box.height / 2)).toEqual([280, 280]);
  });

  it("spread competing names over the bands their runs cross (pass 3 point 1)", () => {
    // Three card rows make two bands (middles 280 and 640). Two close
    // vertical runs cannot both centre in the first band (pills would
    // overlap), so the second name takes the middle of the second band
    // on its own run instead of the edge of the first band.
    const rows = [
      { x: 0, y: 0, width: 460, height: 200 },
      { x: 0, y: 360, width: 460, height: 200 },
      { x: 0, y: 720, width: 460, height: 200 },
    ];
    const placed = placeArchitectureLabels(
      [
        { occurrence: "a", lines: ["Canvas", "UI"], box: { x: 0, y: 0, width: 84, height: 52 } },
        { occurrence: "b", lines: ["Outils", "h2a"], box: { x: 0, y: 0, width: 84, height: 52 } },
      ] as never,
      [
        { occurrence: "a", pairKey: "a", strokeWidth: 2, cornerRadius: 16, points: [{ x: 200, y: 100 }, { x: 200, y: 820 }] },
        { occurrence: "b", pairKey: "b", strokeWidth: 2, cornerRadius: 16, points: [{ x: 260, y: 100 }, { x: 260, y: 820 }] },
      ] as never,
      [], 1, false, false, pinnedArchitectureLabelMeasure, false, true, false,
      { x: 0, y: 0, width: 1058, height: 920 }, undefined, rows,
    );
    expect(placed.map(label => label.box.y + label.box.height / 2)).toEqual([280, 640]);
  });

  it("takes the nearest free height when the middle is blocked", () => {
    const blocker = { x: 150, y: 255, width: 100, height: 50 };
    const [placed] = place([{ occurrence: "a", x: 200 }], [blocker]);
    const centre = placed!.box.y + placed!.box.height / 2;
    expect(Math.abs(centre - 280)).toBeGreaterThanOrEqual(40);
    expect(rectsIntersect(placed!.box, blocker)).toBe(false);
  });
});
