import { describe, expect, it } from "vitest";
import { occurrenceRef } from "@sentropic/diagram-core";
import { rectsIntersect } from "../../src/geometry.js";
import { preservesEdgeLabelWords, type LineMeasurer } from "../../src/layout/measure.js";
import { pinnedArchitectureLabelMeasure, placeArchitectureLabels } from "../../src/presentation/architectureLabels.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { ownerFixture, ownerInput } from "./dc2a/owner-fixtures.js";

/**
 * Drawing 26 item 1: a label's box, lines and corner style come from the
 * same final wrap. Equivalent of the review detector (`noms.mjs`) over this
 * engine: every fold combination of the first five foldable containers
 * (32 states), desktop and phone, with the pinned measurer and with a live
 * (browser-font) measurer whose advances are wider than the pinned ones —
 * the published defect only appeared on the live path.
 */
const wideLiveMeasure = (base: LineMeasurer): LineMeasurer => {
  const measure = ((request: Parameters<LineMeasurer>[0]) => {
    const layout = base(request);
    if (request.role !== "edge-label") return layout;
    return { ...layout, width: layout.width * 1.35 };
  }) as LineMeasurer;
  return Object.assign(measure, { version: "computed-font:d26-probe" });
};

describe("automatic architecture label wraps (drawing 26 item 1)", () => {
  const fixture = ownerFixture("readme-overview");
  const foldable = fixture.cards.filter(card => card.container).map(card => occurrenceRef(`e.${card.id}`));
  const firstFive = foldable.slice(0, 5);

  it.each([false, true])("keeps box, lines and corners from one wrap in all 32 fold states, live measure=%s", live => {
    for (const targetWidth of [1440, 390]) {
      for (let mask = 0; mask < 32; mask++) {
        const open = firstFive.filter((_, i) => mask >> i & 1);
        const collapsed = foldable.filter(id => !open.includes(id));
        const base = ownerInput("readme-overview");
        const input = {
          ...base,
          collapsed,
          targetWidth,
          ...(targetWidth === 390 ? { compactPortrait: true, onRouteLabels: true, phoneKeepsWideCards: true } : {}),
          ...(live ? { measureLines: wideLiveMeasure(base.measureLines) } : {}),
        };
        const { scene } = renderSceneSvg(input as never);
        const scale = (scene.overviewEdgeLabelSize ?? 18) / 18;
        const cards = scene.nodes.filter(node => node.kind === "card" || node.collapsed).map(node => node.rect);
        for (const label of scene.labels) {
          if (label.bundle || label.erdPill) continue;
          const text = label.lines.join(" ");
          expect(preservesEdgeLabelWords(text, label.lines), `${label.occurrence} words`).toBe(true);
          // Text fits the box (detector: line width never past the rect).
          const probeMeasure = live ? input.measureLines : pinnedArchitectureLabelMeasure;
          const widest = label.lines.reduce((max, line) => {
            const probe = probeMeasure({
              text: line, role: "edge-label", folded: false, availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1,
            });
            return Math.max(max, probe.width);
          }, 0);
          expect(widest * scale, `${label.occurrence} "${text}" text ${Math.round(widest * scale)} in box ${Math.round(label.box.width)} (${label.lines.length} lines) at ${targetWidth} mask ${mask}`).toBeLessThanOrEqual(label.box.width - 2 + 1);
          // One painted line never floats in a multi-line oval (detector: 1.75x).
          if (label.lines.length === 1) {
            expect(label.box.height, `${label.occurrence} "${text}" oval height ${Math.round(label.box.height)} for one line at ${targetWidth} mask ${mask}`).toBeLessThanOrEqual(22 * scale * 1.75);
          }
          // A name never covers a card.
          for (const card of cards) {
            expect(rectsIntersect(label.box, card), `${label.occurrence} covers a card at ${targetWidth} mask ${mask}`).toBe(false);
          }
        }
      }
    }
  }, 300_000);

  it("derives option heights from the measurer, not from a box sized for another wrap", () => {
    // Incoming label as the old paint step built it: one painted line in a
    // two-line box (height 52). Option heights must not inherit 52/1.
    const label = {
      occurrence: "l1", lines: ["Canvas UI"],
      box: { x: 0, y: 0, width: 80, height: 52 },
    } as never;
    const link = {
      occurrence: "l1", pairKey: "a|b", strokeWidth: 2, cornerRadius: 16,
      points: [{ x: 0, y: 0 }, { x: 300, y: 0 }],
    };
    const [placed] = placeArchitectureLabels([label], [link], [], 1, false, false,
      pinnedArchitectureLabelMeasure, false, false, false, undefined);
    expect(placed!.lines).toEqual(["Canvas UI"]);
    expect(placed!.box.height).toBeLessThanOrEqual(22 * 1.75);
    const text = pinnedArchitectureLabelMeasure({
      text: "Canvas UI", role: "edge-label", folded: false,
      availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1,
    });
    expect(text.width).toBeLessThanOrEqual(placed!.box.width - 2);
  }, 300_000);
});
