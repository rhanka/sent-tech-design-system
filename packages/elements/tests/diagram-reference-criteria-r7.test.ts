/**
 * RD-26 T-11: the two criteria of the lot read on hand-built `A-01`
 * measurements — `H-0` graded in world units (R26-17) and `ARCH-18`, the
 * spacing and border gate of the r7 route (R26-18). The measurements are
 * literal so every number in the assertions is readable.
 */
import { describe, expect, it } from "vitest";

// @ts-expect-error — a plain ES module with no types (criteria.mjs).
import { runCriteria } from "./browser/diagram-reference/criteria.mjs";

interface Measurement {
  readonly fixtureId: string;
  readonly family: string;
  readonly variant: string;
  readonly strokeClass: string;
  readonly nodes: readonly unknown[];
  readonly edges: readonly unknown[];
  readonly heads: readonly unknown[];
  readonly legends: readonly unknown[];
  readonly labels: readonly unknown[];
  readonly markers: readonly unknown[];
}

/** `A-01` measurements on the r7 class, overridable field by field. */
function measurement(overrides: Partial<Measurement> = {}): Measurement {
  return {
    fixtureId: "rd26-t11",
    family: "A-01",
    variant: "static",
    strokeClass: "r7",
    nodes: [],
    edges: [],
    heads: [],
    legends: [],
    labels: [],
    markers: [],
    ...overrides,
  };
}

/** One route: `strokeWorld` is the world stroke, `stroke` the painted one. */
function route(occurrence: string, strokeWorld: number, stroke: number, points: readonly { x: number; y: number }[]) {
  return { occurrence, strokeWorld, stroke, vectorEffect: "none", points };
}

const H0 = (m: Measurement) => runCriteria(m)["H-0"];
const ARCH18 = (m: Measurement) => runCriteria(m)["ARCH-18"];

describe("H-0 in world units on the r7 class (R26-17)", () => {
  it("passes a 9.176 x 7.688 head painted on a 2.17 stroke of a 3.5 world stroke", () => {
    const result = H0(measurement({
      edges: [route("e1", 3.5, 2.17, [{ x: 0, y: 0 }, { x: 100, y: 0 }])],
      heads: [{ for: "e1", length: 9.176, width: 7.688, stroke: 2.17 }],
    }));
    expect(result.verdict).toBe("pass");
    expect(result.evidence.unit).toBe("world");
    expect(result.evidence.heads[0].lengthWorld).toBeCloseTo(14.8, 3);
  });

  it("fails a 12.739 x 10.7 head on the same stroke", () => {
    const result = H0(measurement({
      edges: [route("e1", 3.5, 2.17, [{ x: 0, y: 0 }, { x: 100, y: 0 }])],
      heads: [{ for: "e1", length: 12.739, width: 10.7, stroke: 2.17 }],
    }));
    expect(result.verdict).toBe("fail");
    expect(result.evidence.heads[0].lengthWorld).toBeCloseTo(20.547, 3);
  });

  it("is not measured on a 1.5 stroke, which carries no world scale", () => {
    const result = H0(measurement({
      edges: [route("e1", 1.5, 1.5, [{ x: 0, y: 0 }, { x: 100, y: 0 }])],
      heads: [{ for: "e1", length: 4, width: 3, stroke: 1.5 }],
    }));
    expect(result.verdict).toBe("na");
    expect(result.evidence.notMeasured).toBe(true);
    expect(result.evidence.reason).toBe("not measured: no r7 head on a world-scaled stroke");
  });
});

describe("ARCH-18, the spacing and border gate of the r7 route (R26-18)", () => {
  /** Two horizontal runs, `gapPx` apart, both 600 px long, at scale 0.5. */
  const pair = (gapPx: number) => measurement({
    edges: [
      route("e1", 3.5, 1.75, [{ x: 0, y: 200 }, { x: 600, y: 200 }]),
      route("e2", 3.5, 1.75, [{ x: 0, y: 200 + gapPx }, { x: 600, y: 200 + gapPx }]),
    ],
  });

  it("passes two runs 12 px apart — 24 world units at scale 0.5", () => {
    const result = ARCH18(pair(12));
    expect(result.verdict).toBe("pass");
    expect(result.evidence.spacing).toEqual([]);
  });

  it("fails two runs 11 px apart — 22 world units — with one spacing entry", () => {
    const result = ARCH18(pair(11));
    expect(result.verdict).toBe("fail");
    expect(result.evidence.spacing).toHaveLength(1);
    expect(result.evidence.spacing[0]).toEqual({ a: "e1", b: "e2", orientation: "h", distance: 22 });
  });

  /** One horizontal run `distancePx` under the bottom side of a card. */
  const alongCard = (distancePx: number) => measurement({
    nodes: [{ occurrence: "n.a", kind: "card", rect: { x: 0, y: 0, w: 600, h: 100 } }],
    edges: [route("e1", 3.5, 1.75, [{ x: 0, y: 100 + distancePx }, { x: 600, y: 100 + distancePx }])],
  });

  it("fails a run 7 px under a card side — 14 world units — with one borders entry", () => {
    const result = ARCH18(alongCard(7));
    expect(result.verdict).toBe("fail");
    expect(result.evidence.borders).toHaveLength(1);
    expect(result.evidence.borders[0]).toMatchObject({ occurrence: "e1", node: "n.a", orientation: "h", side: "bottom", distance: 14 });
  });

  it("passes a run 7.5 px under a card side — 15 world units", () => {
    const result = ARCH18(alongCard(7.5));
    expect(result.verdict).toBe("pass");
    expect(result.evidence.borders).toEqual([]);
  });

  it("is graded at fit on a zoomed live variant", () => {
    const zoomed = { ...pair(11), variant: "412x915-light-live-double" };
    const result = ARCH18(zoomed);
    expect(result.verdict).toBe("na");
    expect(result.evidence.reason).toBe("graded at fit");
  });
});
