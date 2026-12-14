import { describe, expect, it } from "vitest";

import {
  centreOnExposedStraight, compactPaintedPath, exposedInkSegments, inkSeatTier, inkSegmentDistance,
  inkTouchesBox, labelInkNeed, pillInkFootprint, pillLineWidth, retainNearest, roundedSurfaceOccluders,
  runSeatCentres, sharedTrackCovers, SEAT_CENTRES_PER_RUN, SEAT_GENERATION_BUDGET, SEAT_ON_PATH_TOLERANCE,
  type InkOccluder, type InkSegment,
} from "../../src/presentation/labelInk.js";
import type { Rect, Vec2 } from "../../src/transform.js";
import {
  exposedSegments, segmentInterval,
  sharedTrackCovers as harnessSharedTrackCovers,
  surfaceOccluders,
} from "../../../../tools/diagram-first-paint/geometry.mjs";

/**
 * RD-26 r8 (review pr440-r6): the painted-ink predicate the clearance gate and
 * the label placement now share. `tools/diagram-first-paint/geometry.mjs` is
 * the harness twin: a browser bundle cannot import the package, so the two
 * definitions are pinned to each other here instead of drifting apart.
 *
 * Every case below is a finding from that review: exposed ink is the stroke
 * clipped out of the surfaces painted above it, read with the gate's own
 * rounded outline rather than a uniform inset (P1.1), a seat centre must stay on
 * a straight *exposed* piece of its own ink (P1.2), the seat search and the
 * publication audit measure one shared footprint including text that overflows
 * its pill (P1.3), generation is bounded before it allocates or sorts (P2.1),
 * a collinear reversal survives compaction (P2.2), and the repair keeps the zone
 * guard the measured seat held instead of trading it away (P2.3).
 */

const harnessBox = (box: Rect): { left: number; top: number; right: number; bottom: number } =>
  ({ left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height });

/** `segmentDistance` from `tools/diagram-first-paint/browser.mjs`, verbatim. */
function harnessSegmentDistance(box: Rect, a: Vec2, b: Vec2): number {
  const frame = harnessBox(box);
  if (segmentInterval(frame, a, b) !== undefined) return 0;
  const dx = b.x - a.x, dy = b.y - a.y;
  const pointToBox = (p: Vec2): number => Math.hypot(Math.max(frame.left - p.x, 0, p.x - frame.right),
    Math.max(frame.top - p.y, 0, p.y - frame.bottom));
  const pointToSegment = (x: number, y: number): number => {
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
  };
  return Math.min(pointToBox(a), pointToBox(b),
    ...[frame.left, frame.right].flatMap(x => [frame.top, frame.bottom].map(y => pointToSegment(x, y))));
}

function expectClose(actual: number, expected: number, digits = 9): void {
  expect(actual).toBeCloseTo(expected, digits);
}

function expectSamePieces(mine: readonly InkSegment[], harness: readonly (readonly [Vec2, Vec2])[]): void {
  expect(mine).toHaveLength(harness.length);
  mine.forEach((piece, index) => {
    expectClose(piece[0].x, harness[index]![0].x);
    expectClose(piece[0].y, harness[index]![0].y);
    expectClose(piece[1].x, harness[index]![1].x);
    expectClose(piece[1].y, harness[index]![1].y);
  });
}

/**
 * The rule the r6 pass shipped and this review rejected: one rectangle per
 * surface, inset by 8 world units. It hides a strict subset of what the browser
 * really hides beside a rounded surface, so it invented conflicts the gate
 * never reports and moved pills that were already clear.
 */
function insetOccluders(box: Rect, inset: number): readonly Rect[] {
  return [{ x: box.x + inset, y: box.y + inset, width: box.width - 2 * inset, height: box.height - 2 * inset }];
}

/** The membership rule the r6 pass shipped: any painted polyline within 1/2. */
function onPaintedPolyline(point: Vec2, painted: readonly Vec2[], tolerance = 0.5): boolean {
  const dot: Rect = { x: point.x, y: point.y, width: 0, height: 0 };
  return painted.slice(1).some((end, index) => inkSegmentDistance(dot, painted[index]!, end) <= tolerance);
}

describe("painted ink (RD-26 r8)", () => {
  describe("roundedSurfaceOccluders", () => {
    it("should decompose a rounded surface exactly as the gate does", () => {
      // P1.1: production used to inset every surface by 8 world units; the gate
      // reads the painted corner radius and keeps two central rectangles plus
      // four corner disks.
      const surface: Rect = { x: 30, y: 20, width: 80, height: 40 };
      type HarnessShape =
        | { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
        | { readonly x: number; readonly y: number; readonly radius: number };
      for (const radius of [0, 1, 8, 12, 20, 999]) {
        const mine = roundedSurfaceOccluders(surface, radius);
        const twin = surfaceOccluders(harnessBox(surface), radius) as readonly HarnessShape[];
        expect(mine).toHaveLength(twin.length);
        mine.forEach((shape, index) => {
          const other = twin[index]!;
          if ("radius" in shape) {
            expect(other).toHaveProperty("radius");
            const disk = other as { x: number; y: number; radius: number };
            expectClose(shape.x, disk.x);
            expectClose(shape.y, disk.y);
            expectClose(shape.radius, disk.radius);
          } else {
            expect(other).not.toHaveProperty("radius");
            const rect = other as { left: number; top: number; right: number; bottom: number };
            expectClose(shape.x, rect.left);
            expectClose(shape.y, rect.top);
            expectClose(shape.x + shape.width, rect.right);
            expectClose(shape.y + shape.height, rect.bottom);
          }
        });
      }
    });

    it("should read a square surface as one rectangle and a pill as one disk", () => {
      const card: Rect = { x: 0, y: 0, width: 40, height: 30 };
      expect(roundedSurfaceOccluders(card, 0)).toEqual([card]);
      // `flowBadgeRadius: 999px` clamps to half the shorter side, which turns a
      // square badge into the single inscribed disk the gate paints.
      const badge: Rect = { x: 100, y: 100, width: 24, height: 24 };
      const shapes = roundedSurfaceOccluders(badge, 999);
      // All four corners coincide, so the union is that one disk.
      expect(shapeDisks(shapes)).toEqual(Array.from({ length: 4 }, () => ({ x: 112, y: 112, radius: 12 })));
    });

    it("should keep the ink only a rounded corner leaves painted", () => {
      // P1.1 negative control: the old uniform inset hid [109, 115] of a stroke
      // crossing the badge at mid-height. The gate hides [101, 123] — the
      // inscribed disk inset by half a stroke — so the two models disagree
      // exactly where the repair used to move a pill for nothing.
      const badge: Rect = { x: 100, y: 100, width: 24, height: 24 };
      const stroke: readonly [Vec2, Vec2] = [{ x: 0, y: 112 }, { x: 200, y: 112 }];
      const mine = exposedInkSegments(stroke[0], stroke[1], roundedSurfaceOccluders(badge, 999), 1);
      expectClose(mine[0]![1].x, 101);
      expectClose(mine[1]![0].x, 123);
      const previous = exposedInkSegments(stroke[0], stroke[1], insetOccluders(badge, 8), 1);
      expectClose(previous[0]![1].x, 109);
      expectClose(previous[1]![0].x, 115);
      // The pill that used to be reported sits in that band.
      const pill: Rect = { x: 107, y: 108, width: 10, height: 8 };
      expect(inkTouchesBox(pill, mine, 6)).toBe(false);
      expect(inkTouchesBox(pill, previous, 6)).toBe(true);
    });
  });

  describe("exposedInkSegments", () => {
    it("should clip a stroke out of the surfaces painted above the connector layer", () => {
      // A pill sitting over the middle of a card never sees the stroke hidden
      // under it: the harness only counts what the browser paints.
      const pieces = exposedInkSegments({ x: 0, y: 40 }, { x: 200, y: 40 },
        [{ x: 30, y: 20, width: 80, height: 40 }], 1);
      expectSamePieces(pieces, exposedSegments({ x: 0, y: 40 }, { x: 200, y: 40 },
        [harnessBox({ x: 30, y: 20, width: 80, height: 40 })], 1));
      expect(pieces).toHaveLength(2);
      expectClose(pieces[0]![1].x, 31);
      expectClose(pieces[1]![0].x, 109);
    });

    it("should keep the ink a surface only grazes, up to half a stroke", () => {
      // Surfaces occlude their interior inset by half a stroke: a stroke along
      // the top edge of a card is still painted.
      const pieces = exposedInkSegments({ x: 0, y: 20 }, { x: 200, y: 20 },
        [{ x: 30, y: 20, width: 80, height: 40 }], 1);
      expectSamePieces(pieces, exposedSegments({ x: 0, y: 20 }, { x: 200, y: 20 },
        [harnessBox({ x: 30, y: 20, width: 80, height: 40 })], 1));
      expect(pieces).toHaveLength(1);
    });

    it("should match the harness on every sampled stroke and occluder", () => {
      const rectangles: readonly Rect[] = [
        { x: 30, y: 20, width: 80, height: 40 },
        { x: 55, y: -10, width: 10, height: 60 },
        { x: 150, y: 35, width: 0.5, height: 10 },
      ];
      const surfaces: readonly [Rect, number][] = [
        [{ x: 30, y: 20, width: 80, height: 40 }, 0],
        [{ x: 30, y: 20, width: 80, height: 40 }, 8],
        [{ x: 100, y: 100, width: 24, height: 24 }, 999],
        [{ x: 60, y: -10, width: 30, height: 60 }, 4],
      ];
      const strokes: readonly (readonly [Vec2, Vec2])[] = [
        [{ x: 0, y: 40 }, { x: 200, y: 40 }],
        [{ x: 60, y: -20 }, { x: 60, y: 90 }],
        [{ x: 0, y: 0 }, { x: 200, y: 80 }],
        [{ x: 40, y: 30 }, { x: 40, y: 31 }],
        [{ x: 0, y: 112 }, { x: 200, y: 112 }],
      ];
      const rectanglesMine: readonly InkOccluder[] = rectangles;
      const rounded = surfaces.flatMap(([surface, radius]) => roundedSurfaceOccluders(surface, radius));
      const roundedTwin = surfaces.flatMap(([surface, radius]) => surfaceOccluders(harnessBox(surface), radius));
      for (const halfStroke of [0, 0.5, 1, 3]) {
        for (const stroke of strokes) {
          expectSamePieces(
            exposedInkSegments(stroke[0], stroke[1], rectanglesMine, halfStroke),
            exposedSegments(stroke[0], stroke[1], rectangles.map(harnessBox), halfStroke),
          );
          expectSamePieces(
            exposedInkSegments(stroke[0], stroke[1], rounded, halfStroke),
            exposedSegments(stroke[0], stroke[1], roundedTwin, halfStroke),
          );
        }
      }
    });
  });

  describe("inkSegmentDistance", () => {
    it("should measure a diagonal stroke exactly, not by its bounding box", () => {
      const box: Rect = { x: 0, y: 0, width: 10, height: 10 };
      const a: Vec2 = { x: 22, y: 0 };
      const b: Vec2 = { x: 0, y: 22 };
      // The segment's bounding box covers the whole pill; the stroke itself
      // stays 2 / sqrt(2) clear of the far corner.
      expectClose(inkSegmentDistance(box, a, b), Math.SQRT2);
      expectClose(inkSegmentDistance(box, a, b), harnessSegmentDistance(box, a, b));
    });

    it("should be zero for any stroke that reaches the box", () => {
      const box: Rect = { x: 0, y: 0, width: 10, height: 10 };
      expect(inkSegmentDistance(box, { x: -5, y: 5 }, { x: 15, y: 5 })).toBe(0);
      expect(inkSegmentDistance(box, { x: 10, y: 10 }, { x: 30, y: 30 })).toBe(0);
    });

    it("should match the harness distance on the sampled grid", () => {
      const box: Rect = { x: 4, y: 6, width: 12, height: 8 };
      for (let offset = -20; offset <= 20; offset += 2) {
        const a: Vec2 = { x: offset, y: -20 };
        const b: Vec2 = { x: 40 - offset, y: 40 };
        expectClose(inkSegmentDistance(box, a, b), harnessSegmentDistance(box, a, b));
      }
    });
  });

  it("should need the label margin plus half the painted stroke", () => {
    expect(labelInkNeed(6, 2)).toBe(7);
    // The harness form of the same need: `segmentDistance - path.stroke` against
    // the label margin, where `path.stroke` is the half stroke.
    const clearance = 6;
    const halfStroke = 1;
    expect(labelInkNeed(clearance, 2 * halfStroke)).toBe(clearance + halfStroke);
  });

  describe("inkTouchesBox", () => {
    const box: Rect = { x: 0, y: 0, width: 10, height: 10 };
    const vertical: readonly InkSegment[] = [[{ x: 15, y: -50 }, { x: 15, y: 50 }]];

    it("should treat a stroke exactly at the need as clear and a nearer one as touching", () => {
      expect(inkTouchesBox(box, vertical, 5)).toBe(false);
      expect(inkTouchesBox(box, vertical, 6)).toBe(true);
    });

    it("should let a caller drop a segment the gate exempts", () => {
      expect(inkTouchesBox(box, vertical, 6, () => true)).toBe(false);
      expect(inkTouchesBox(box, vertical, 6, () => false)).toBe(true);
    });

    it("should not see ink hidden under a surface painted above it", () => {
      // P1.1 negative control: on the previous pass the whole connector path
      // counted, so this pill was reported against ink no browser paints.
      const hidden = exposedInkSegments({ x: 0, y: 40 }, { x: 200, y: 40 },
        [{ x: 30, y: 20, width: 80, height: 40 }], 1);
      const pill: Rect = { x: 44, y: 26, width: 12, height: 10 };
      expect(inkTouchesBox(pill, hidden, 6)).toBe(false);
      expect(inkTouchesBox(pill, [[{ x: 0, y: 40 }, { x: 200, y: 40 }]], 6)).toBe(true);
    });
  });

  describe("pillInkFootprint", () => {
    it("should widen a pill only when its text spills past its sides", () => {
      const box: Rect = { x: 20, y: 10, width: 40, height: 12 };
      expect(pillInkFootprint(box, 30)).toBe(box);
      expect(pillInkFootprint(box, 40)).toBe(box);
      expect(pillInkFootprint(box, 60))
        .toEqual({ x: 10, y: 10, width: 60, height: 12 });
    });

    it("should measure the widest painted line", () => {
      const widths = new Map([["api", 30], ["gateway", 64], ["db", 12]]);
      const measure = (line: string): number => widths.get(line) ?? 0;
      expect(pillLineWidth(["api", "gateway", "db"], measure)).toBe(64);
      expect(pillLineWidth([], measure)).toBe(0);
    });

    it("should catch the ink the overflowing text reaches and the box does not", () => {
      // P1.3 negative control: the audit measured `label.box`, so a pill whose
      // text overflowed its sides passed a gate it fails in the browser.
      const box: Rect = { x: 0, y: 0, width: 20, height: 10 };
      const footprint = pillInkFootprint(box, 40);
      const stroke: readonly InkSegment[] = [[{ x: 27, y: -20 }, { x: 27, y: 20 }]];
      expect(inkTouchesBox(box, stroke, 7)).toBe(false);
      expect(inkTouchesBox(footprint, stroke, 7)).toBe(true);
    });
  });

  describe("sharedTrackCovers", () => {
    const tolerance = 1 / 64;
    const own: readonly InkSegment[] = [[{ x: 0, y: 0 }, { x: 100, y: 0 }]];
    const grown: Rect = { x: 40, y: -10, width: 20, height: 20 };

    it("should cover a coincident piece of the pill's own track", () => {
      expect(sharedTrackCovers(grown, { x: 20, y: 0 }, { x: 80, y: 0 }, own, tolerance)).toBe(true);
      expect(harnessSharedTrackCovers(harnessBox(grown), { x: 20, y: 0 }, { x: 80, y: 0 }, own, tolerance)).toBe(true);
    });

    it("should not cover a distinct branch of the same comb", () => {
      for (const branch of [
        [{ x: 50, y: -20 }, { x: 50, y: 20 }],
        [{ x: 20, y: 1 }, { x: 80, y: 1 }],
        [{ x: 20, y: 0 }, { x: 80, y: 3 }],
      ] as readonly (readonly [Vec2, Vec2])[]) {
        expect(sharedTrackCovers(grown, branch[0], branch[1], own, tolerance)).toBe(false);
        expect(harnessSharedTrackCovers(harnessBox(grown), branch[0], branch[1], own, tolerance)).toBe(false);
      }
    });

    it("should match the harness on the sampled tracks", () => {
      for (const cross of [-2, -0.5, 0, 0.5, 2]) {
        for (const from of [-10, 0, 20, 45, 90]) {
          const a: Vec2 = { x: from, y: cross };
          const b: Vec2 = { x: from + 15, y: cross };
          expect(sharedTrackCovers(grown, a, b, own, tolerance))
            .toBe(harnessSharedTrackCovers(harnessBox(grown), a, b, own, tolerance));
        }
      }
    });
  });

  describe("centreOnExposedStraight", () => {
    it("should accept a centre on the paint and reject one past the pullback", () => {
      // P1.2 negative control: 100-unit run, 16-unit corner radius, 18.5-unit
      // arrowhead pullback. The paint stops at 81.5, so 84 is off the ink.
      const painted: readonly InkSegment[] = [[{ x: 0, y: 0 }, { x: 81.5, y: 0 }]];
      expect(centreOnExposedStraight({ x: 84, y: 0 }, painted)).toBe(false);
      expect(centreOnExposedStraight({ x: 81.5 + SEAT_ON_PATH_TOLERANCE, y: 0 }, painted)).toBe(true);
      expect(centreOnExposedStraight({ x: 40, y: 0 }, painted)).toBe(true);
    });

    it("should reject a centre over a gap in the exposed ink", () => {
      // P1.2: a surface painted above the connector layer hides the stroke
      // between 40 and 60, so a pill centred at 50 paints over a line that is
      // not there. The painted polyline the previous rule measured has no such
      // gap.
      const exposed: readonly InkSegment[] = [
        [{ x: 0, y: 0 }, { x: 40, y: 0 }],
        [{ x: 60, y: 0 }, { x: 100, y: 0 }],
      ];
      expect(centreOnExposedStraight({ x: 50, y: 0 }, exposed)).toBe(false);
      expect(centreOnExposedStraight({ x: 30, y: 0 }, exposed)).toBe(true);
      expect(onPaintedPolyline({ x: 50, y: 0 }, [{ x: 0, y: 0 }, { x: 100, y: 0 }])).toBe(true);
    });

    it("should require a straight piece of the exposed ink", () => {
      const diagonal: readonly InkSegment[] = [[{ x: 0, y: 0 }, { x: 40, y: 40 }]];
      expect(centreOnExposedStraight({ x: 20, y: 20 }, diagonal)).toBe(false);
      const bent: readonly InkSegment[] = [[{ x: 0, y: 0 }, { x: 0, y: 40 }], [{ x: 0, y: 40 }, { x: 40, y: 40 }]];
      expect(centreOnExposedStraight({ x: 0, y: 20 }, bent)).toBe(true);
      expect(centreOnExposedStraight({ x: 20, y: 20 }, bent)).toBe(false);
    });

    it("should keep the gate's 1/64 tolerance", () => {
      expect(SEAT_ON_PATH_TOLERANCE).toBe(1 / 64);
      const painted: readonly InkSegment[] = [[{ x: 0, y: 0 }, { x: 100, y: 0 }]];
      expect(centreOnExposedStraight({ x: 50, y: SEAT_ON_PATH_TOLERANCE }, painted)).toBe(true);
      expect(centreOnExposedStraight({ x: 50, y: 2 * SEAT_ON_PATH_TOLERANCE }, painted)).toBe(false);
    });
  });

  describe("compactPaintedPath", () => {
    it("should drop repeated and forward-collinear samples", () => {
      expect(compactPaintedPath([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }]))
        .toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }]);
      expect(compactPaintedPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]))
        .toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]);
    });

    it("should keep a collinear reversal, which is not redundant", () => {
      // P2.2 negative control: a route that doubles back is longer than its
      // endpoints, and the distance to the far leg depends on the middle point.
      const reversal = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 10, y: 0 }];
      expect(compactPaintedPath(reversal)).toEqual(reversal);
      // The far leg paints out to x = 40, so a centre at 25 sits on the ink.
      const pieces = (points: readonly Vec2[]): readonly InkSegment[] =>
        points.slice(1).map((point, index) => [points[index]!, point] as const);
      expect(centreOnExposedStraight({ x: 25, y: 0 }, pieces(compactPaintedPath(reversal)))).toBe(true);
      expect(centreOnExposedStraight({ x: 25, y: 0 }, pieces([{ x: 0, y: 0 }, { x: 10, y: 0 }]))).toBe(false);
    });
  });

  describe("retainNearest", () => {
    it("should never hold more than its limit while enumerating", () => {
      const buffer: { value: number; distance: number }[] = [];
      for (let index = 0; index < 5000; index += 1) {
        retainNearest(buffer, index, 5000 - index, 8);
        expect(buffer.length).toBeLessThanOrEqual(8);
      }
      expect(buffer.map((entry) => entry.value)).toEqual([4999, 4998, 4997, 4996, 4995, 4994, 4993, 4992]);
      expect(buffer.map((entry) => entry.distance)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });

    it("should keep enumeration order on equal distances", () => {
      const buffer: { value: string; distance: number }[] = [];
      for (const value of ["first", "second", "third"]) retainNearest(buffer, value, 0, 2);
      expect(buffer.map((entry) => entry.value)).toEqual(["first", "second"]);
    });

    it("should keep nothing when the limit is zero", () => {
      const buffer: { value: number; distance: number }[] = [];
      retainNearest(buffer, 1, 0, 0);
      expect(buffer).toEqual([]);
    });
  });

  describe("runSeatCentres", () => {
    const run: readonly [Vec2, Vec2] = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    const exposed: readonly InkSegment[] = [[{ x: 0, y: 0 }, { x: 100, y: 0 }]];
    const request = {
      run, exposed, centre: 50, cornerRadius: 16,
      along: 40, across: 20, cardNeed: 6, cards: [] as readonly Rect[], limit: SEAT_CENTRES_PER_RUN,
    };

    it("should keep every seat centre on the exposed paint past the pullback", () => {
      // P1.2: a 100-unit run pulls its paint back 18.5 units at the arrowhead
      // but the corner radius only cuts 16, so the run's last ladder seat sits
      // at 84, past the end of the ink at 81.5. It is not offered at all.
      const pulledBack: readonly InkSegment[] = [[{ x: 0, y: 0 }, { x: 81.5, y: 0 }]];
      const centres = runSeatCentres({
        ...request,
        exposed: pulledBack,
        ink: [{ need: 6, minX: 20, maxX: 40, minY: -40, maxY: 40 }],
      });
      expect(centres.length).toBeGreaterThan(0);
      for (const centre of centres) {
        expect(centre.y).toBe(0);
        expect(centre.x).toBeLessThanOrEqual(81.5 + SEAT_ON_PATH_TOLERANCE);
        expect(centreOnExposedStraight(centre, pulledBack)).toBe(true);
      }
      // The pullback does not swallow the search: the escape just past the
      // foreign ink end (40 + 6 + 20 = 66) is still on the paint.
      expect(centres.some((centre) => centre.x >= 66 - 1e-9)).toBe(true);
      // The seat the previous rule assumed safe: with the paint running the
      // whole run, the ladder really does offer 84.
      expect(centres).not.toContainEqual({ x: 84, y: 0 });
      expect(runSeatCentres({ ...request, ink: [] })).toContainEqual({ x: 84, y: 0 });
    });

    it("should not offer a seat over a gap in the exposed ink", () => {
      const masked: readonly InkSegment[] = [
        [{ x: 0, y: 0 }, { x: 40, y: 0 }],
        [{ x: 60, y: 0 }, { x: 100, y: 0 }],
      ];
      const centres = runSeatCentres({ ...request, exposed: masked, centre: 50, ink: [] });
      expect(centres).not.toContainEqual({ x: 50, y: 0 });
      for (const centre of centres) expect(centreOnExposedStraight(centre, masked)).toBe(true);
    });

    it("should bound the centres it retains per run", () => {
      // P2.1: two escapes per blocker on one run — a dense scene offered
      // hundreds of boxes before the seat cap applied.
      const ink = Array.from({ length: 150 }, (_, index) => ({
        need: 3, minX: 20 + index * 0.5, maxX: 20.2 + index * 0.5, minY: -6, maxY: 6,
      }));
      const centres = runSeatCentres({ ...request, ink });
      // What the run really offers before the bound: the cap is doing the work.
      expect(runSeatCentres({ ...request, ink, limit: Number.MAX_SAFE_INTEGER }).length)
        .toBeGreaterThan(SEAT_CENTRES_PER_RUN);
      expect(centres).toHaveLength(SEAT_CENTRES_PER_RUN);
      expect(centres.length).toBeLessThanOrEqual(SEAT_CENTRES_PER_RUN);
      // Nearest the measured seat first, so a bounded search keeps the least
      // disruptive seats.
      const distances = centres.map((centre) => Math.abs(centre.x - 50));
      expect(distances).toEqual([...distances].sort((left, right) => left - right));
    });

    it("should charge every generated candidate to one shared budget", () => {
      // P2.1: bounding the retained list is not enough — the enumeration itself
      // has to stop, and one pill shares that bound across its runs.
      expect(Number.isInteger(SEAT_GENERATION_BUDGET) && SEAT_GENERATION_BUDGET > 0).toBe(true);
      const budget = { remaining: 5 };
      const charged = runSeatCentres({ ...request, budget, ink: [] });
      expect(budget.remaining).toBe(0);
      expect(charged.length).toBeLessThan(5);
      const shared = { remaining: 8 };
      const first = runSeatCentres({ ...request, budget: shared, ink: [] });
      expect(first.length).toBeGreaterThan(0);
      expect(shared.remaining).toBe(0);
      expect(runSeatCentres({ ...request, budget: shared, ink: [] })).toEqual([]);
    });

    it("should stay bounded on a dense scene", () => {
      // 4000 blockers offering two escapes each: the run exhausts its budget
      // instead of allocating 8000 candidates first.
      const ink = Array.from({ length: 4000 }, (_, index) => ({
        need: 2, minX: 16 + index * 0.02, maxX: 16.1 + index * 0.02, minY: -6, maxY: 6,
      }));
      const budget = { remaining: SEAT_GENERATION_BUDGET, visited: 0 };
      const centres = runSeatCentres({ ...request, ink, limit: 96, budget });
      expect(budget.remaining).toBe(0);
      expect(centres.length).toBeLessThanOrEqual(96);
      // P2.2: bounded output is not bounded traversal. The enumeration itself
      // stops — the run never walks the whole blocker list, let alone it times
      // every footprint and run of the pill.
      expect(budget.visited).toBeGreaterThan(0);
      expect(budget.visited).toBeLessThan(ink.length);
    });

    it("should stop scanning blockers once the budget is spent", () => {
      // P2.2 negative control: offer() returned early, but the card and ink
      // loops kept walking every blocker and building escape arrays.
      const ink = Array.from({ length: 200 }, (_, index) => ({
        need: 2, minX: 16 + index * 0.02, maxX: 16.1 + index * 0.02, minY: -6, maxY: 6,
      }));
      const budget = { remaining: 4, visited: 0 };
      runSeatCentres({ ...request, ink, budget });
      expect(budget.remaining).toBe(0);
      expect(budget.visited).toBe(0);
    });

    it("should drop a candidate the caller calls inadmissible", () => {
      // P2.3: the zone guard and the card invariant reject a centre while it is
      // enumerated, so an illegal centre never occupies a retained slot.
      const centres = runSeatCentres({ ...request, ink: [], admissible: (centre) => centre.x >= 40 });
      expect(centres.length).toBeGreaterThan(0);
      for (const centre of centres) expect(centre.x).toBeGreaterThanOrEqual(40);
    });

    it("should offer nothing on a diagonal run", () => {
      expect(runSeatCentres({ ...request, run: [{ x: 0, y: 0 }, { x: 10, y: 10 }], ink: [] })).toEqual([]);
    });
  });

  describe("inkSeatTier", () => {
    it("should never seat a pill over a card", () => {
      // P2.3 negative control: the fallback tiering returned the first seat it
      // cleared ink with, card overlap included.
      expect(inkSeatTier({ cardsClear: false, cardOverlap: true, zoneClear: true })).toBeUndefined();
      expect(inkSeatTier({ cardsClear: true, cardOverlap: true, zoneClear: true })).toBeUndefined();
    });

    it("should keep the zone the measured seat sits in", () => {
      // P2.3: the repair may not trade containment for ink clearance, so an
      // out-of-zone centre has no tier at all — there is no relaxed search.
      expect(inkSeatTier({ cardsClear: true, cardOverlap: false, zoneClear: false })).toBeUndefined();
      expect(inkSeatTier({ cardsClear: false, cardOverlap: false, zoneClear: false })).toBeUndefined();
    });

    it("should rank a clear seat above one that only clears the ink", () => {
      expect(inkSeatTier({ cardsClear: true, cardOverlap: false, zoneClear: true })).toBe("clear");
      expect(inkSeatTier({ cardsClear: false, cardOverlap: false, zoneClear: true })).toBe("zone");
    });
  });
});

/** The corner disks of a decomposed surface. */
function shapeDisks(shapes: readonly InkOccluder[]): { x: number; y: number; radius: number }[] {
  return shapes.filter((shape): shape is { x: number; y: number; radius: number } => "radius" in shape);
}
