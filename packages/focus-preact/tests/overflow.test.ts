/**
 * The horizontal-overflow oracle.
 *
 * Why this file exists: the F1 browser check used to accept
 * `documentElement.scrollWidth <= window.innerWidth`, which is vacuous whenever
 * a classic scrollbar is on screen, and it measured a layout the pictures were
 * not taken in. The owner still saw a clipped title and cards without a right
 * border at 412 — the document was clipped by the capture, not by the page.
 * These tests pin the decision the browser check now delegates here.
 */

import { describe, expect, it } from "vitest";
import { captureViolations, overflowViolations } from "../src/render/overflow.js";
import type { OverflowProbe } from "../src/render/overflow.js";

function probe(path: string, right: number, contained = false, left = 0): OverflowProbe {
  return { path, left, right, contained };
}

describe("overflowViolations", () => {
  it("accepts a box flush with the viewport edge", () => {
    const report = overflowViolations([probe("div.focus-dossier", 412)], 412);
    expect(report.violations).toEqual([]);
    expect(report.widest).toBe(412);
  });

  it("absorbs sub-pixel rounding up to the epsilon", () => {
    expect(overflowViolations([probe("div.focus-dossier", 412.4)], 412).violations).toEqual([]);
    expect(overflowViolations([probe("div.focus-dossier", 412.6)], 412).violations).toHaveLength(1);
  });

  it("flags a box that leaves the viewport, and names it", () => {
    const report = overflowViolations([probe("article#anchor-card-decision", 430)], 412);
    expect(report.violations).toEqual([
      "article#anchor-card-decision ends at 430px, past the 412px viewport",
    ]);
    expect(report.widest).toBe(430);
  });

  it("flags the 15px scrollbar strip the old root-scroll check could not see", () => {
    // The reader-visible width is clientWidth (397 at a 412 viewport with a
    // classic bar); the old oracle compared scrollWidth to innerWidth (412).
    const report = overflowViolations([probe("p.focus-datatable__count", 400)], 397);
    expect(report.violations).toHaveLength(1);
    expect(report.violations[0]).toContain("400px");
  });

  it("lets a contained box leave the viewport: a wide table scrolls inside its card", () => {
    const report = overflowViolations([probe("table.st-dataTable", 382.1, true)], 345);
    expect(report.violations).toEqual([]);
    // A contained box is not what decides the widest edge either.
    expect(report.widest).toBe(0);
  });

  it("still reports a non-contained sibling of a contained box", () => {
    const report = overflowViolations(
      [probe("table.st-dataTable", 382.1, true), probe("div.st-card", 360)],
      345,
    );
    expect(report.violations).toEqual(["div.st-card ends at 360px, past the 345px viewport"]);
  });

  it("flags a box that starts left of the viewport", () => {
    const report = overflowViolations([probe("span.st-tag", 300, false, -2)], 412);
    expect(report.violations).toEqual(["span.st-tag starts at -2px, left of the viewport"]);
  });

  it("reports nothing for an empty page", () => {
    expect(overflowViolations([], 412)).toEqual({ viewport: 412, violations: [], widest: 0 });
  });
});

describe("captureViolations", () => {
  it("accepts a picture that covers the layout it was taken from", () => {
    expect(captureViolations({ requested: 412, layout: 412, picture: 412 })).toEqual([]);
  });

  it("rejects the exact HEAD defect: a 412 layout cropped to 397", () => {
    expect(captureViolations({ requested: 412, layout: 412, picture: 397 })).toEqual([
      "the picture is 397px wide for a 412px layout: the right 15px are cropped",
    ]);
  });

  it("rejects a layout that is not the requested width", () => {
    expect(captureViolations({ requested: 412, layout: 397, picture: 397 })).toEqual([
      "the page was laid out at 397px for a 412px request",
    ]);
  });

  it("rejects both at once, and says both", () => {
    const violations = captureViolations({ requested: 360, layout: 345, picture: 340 });
    expect(violations).toHaveLength(2);
    expect(violations[1]).toContain("cropped");
  });

  it("accepts a picture wider than the layout: nothing is lost", () => {
    expect(captureViolations({ requested: 360, layout: 360, picture: 360.5 })).toEqual([]);
  });
});
