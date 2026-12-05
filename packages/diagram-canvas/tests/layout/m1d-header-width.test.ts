/**
 * Header-wrapping container width (H2.6 (d)): an expanded container whose
 * header is wider than its row of children keeps the content width — the
 * header wraps and the zone grows by the extra lines instead of widening
 * its column. The floor sweep still reserves the full TOGGLE_ALLOCATION, so
 * the header-driven floor measurement sees exactly the unwrapped width; the
 * re-measure at the content width reserves it again. The width formulas in
 * `measured.ts` derive from `measure.ts` (CONTENT_INSET /
 * TOGGLE_ALLOCATION), never from local literals.
 */
import { describe, expect, it } from "vitest";

import { CONTENT_INSET, FIXED_CARD_WIDTH, TOGGLE_ALLOCATION } from "../../src/index.js";
import {
  asGeneric2Document,
  buildMeasuredDocument,
  geometryOf,
  layMeasured2,
  makePresentation,
  occurrenceOfEntity,
  wordWrapMeasurer,
} from "./m1d-fixtures.js";

describe("header-wrapping container width reserves TOGGLE_ALLOCATION", () => {
  it("wraps an expanded container header wider than its content and keeps the content width", () => {
    expect(TOGGLE_ALLOCATION).toBe(66);
    const document = asGeneric2Document(buildMeasuredDocument());
    // DC-2a re-pin (AC-2): the two children pack on one row. The title is
    // lengthened past the child-driven width: 119 characters at 8 px/char =
    // 952 px unwrapped, above the 460 + 96 + 460 + 2 × 16 content row.
    // H2.6 (d): it wraps at the content width instead of widening the zone
    // to the header-driven 952 + 2 × CONTENT_INSET + TOGGLE_ALLOCATION + 80.
    const title = Array.from({ length: 24 }, () => "word").join(" ");
    const presentation = makePresentation({
      forms: { C: "container", a: "card", b: "card", lone: "card" },
      texts: {
        C: { title },
        a: { title: "Alpha" },
        b: { title: "Beta" },
        lone: { title: "Lone" },
      },
    });
    const measurer = wordWrapMeasurer({ charWidth: 8 });
    const measured = layMeasured2(document, presentation, measurer);
    const unwrapped = title.length * 8;
    const width = geometryOf(measured.view, "C").width;
    const a = geometryOf(measured.view, "a");
    const b = geometryOf(measured.view, "b");
    expect(width).toBeGreaterThan(FIXED_CARD_WIDTH);
    expect(a.x).toBe(CONTENT_INSET);
    expect(width).toBe(b.x + b.width + CONTENT_INSET);
    // The wrapped header is re-measured at the content width: every word is
    // kept across the wrapped lines, no overflow, no zone-overflow warning.
    const header = measured.headers.find((entry) => entry.occurrence === occurrenceOfEntity("C"));
    expect(header).toBeDefined();
    expect(header?.title.lines.length).toBeGreaterThan(1);
    expect(header?.title.lines.join(" ")).toBe(title);
    expect(header?.overflow).toBe(false);
    expect(measured.warnings.filter((warning) => warning.code === "zone-overflow")).toEqual([]);
    const titleCalls = measurer.calls
      .filter((call) => call.role === "title" && call.text === title && call.availableWidth < 10000);
    // The floor sweep measures the header at its header-driven width (exactly
    // the unwrapped title, toggle reservation respected), then the wrap
    // re-measures it at the content width minus the toggle reservation.
    expect(titleCalls).toHaveLength(2);
    expect(titleCalls[0]!.availableWidth).toBeCloseTo(unwrapped, 1);
    expect(titleCalls[1]!.availableWidth).toBeCloseTo(width - 178, 1);
  });
});
