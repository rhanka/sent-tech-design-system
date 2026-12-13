import { describe, expect, it } from "vitest";

import {
  centreOnPainted, compactPaintedPath, exposedInkSegments, inkSeatTier, inkSegmentDistance,
  inkTouchesBox, labelInkNeed, runSeatCentres, sharedTrackCovers, SEAT_CENTRES_PER_RUN,
  SEAT_ON_PATH_TOLERANCE, type InkSegment,
} from "../../src/presentation/labelInk.js";
import type { Rect, Vec2 } from "../../src/transform.js";
import {
  exposedSegments, segmentInterval,
  sharedTrackCovers as harnessSharedTrackCovers,
} from "../../../../tools/diagram-first-paint/geometry.mjs";

/**
 * RD-26 r7 (review pr440-r5): the painted-ink predicate the clearance gate and
 * the label placement now share. `tools/diagram-first-paint/geometry.mjs` is
 * the harness twin: a browser bundle cannot import the package, so the two
 * definitions are pinned to each other here instead of drifting apart.
 *
 * Every case below is a finding from that review: exposed ink is the stroke
 * clipped out of the surfaces painted above it (P1.1), the pill-to-ink distance
 * is exact rather than a bounding-box test (P1.1), a seat centre must stay on
 * the painted path past the arrowhead pullback (P1.2), seat generation is
 * bounded per run (P2.1), a collinear reversal survives compaction (P2.2), and
 * the repair never gives up a card gap or the zone guard the measured seat held
 * (P2.3).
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

describe("painted ink (RD-26 r7)", () => {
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
      const occluders: readonly Rect[] = [
        { x: 30, y: 20, width: 80, height: 40 },
        { x: 55, y: -10, width: 10, height: 60 },
        { x: 150, y: 35, width: 0.5, height: 10 },
      ];
      const strokes: readonly (readonly [Vec2, Vec2])[] = [
        [{ x: 0, y: 40 }, { x: 200, y: 40 }],
        [{ x: 60, y: -20 }, { x: 60, y: 90 }],
        [{ x: 0, y: 0 }, { x: 200, y: 80 }],
        [{ x: 40, y: 30 }, { x: 40, y: 31 }],
      ];
      for (const halfStroke of [0, 0.5, 1, 3]) {
        for (const stroke of strokes) {
          expectSamePieces(
            exposedInkSegments(stroke[0], stroke[1], occluders, halfStroke),
            exposedSegments(stroke[0], stroke[1], occluders.map(harnessBox), halfStroke),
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

  describe("centreOnPainted", () => {
    it("should accept a centre on the paint and reject one past the pullback", () => {
      // P1.2 negative control: 100-unit run, 16-unit corner radius, 18.5-unit
      // arrowhead pullback. The paint stops at 81.5, so 84 is off the ink.
      const painted: readonly Vec2[] = [{ x: 0, y: 0 }, { x: 81.5, y: 0 }];
      expect(centreOnPainted({ x: 84, y: 0 }, painted)).toBe(false);
      expect(centreOnPainted({ x: 81.5 + SEAT_ON_PATH_TOLERANCE, y: 0 }, painted)).toBe(true);
      expect(centreOnPainted({ x: 40, y: 0 }, painted)).toBe(true);
    });

    it("should measure against every piece of the painted path", () => {
      const painted: readonly Vec2[] = [{ x: 0, y: 0 }, { x: 0, y: 40 }, { x: 40, y: 40 }];
      expect(centreOnPainted({ x: 0, y: 20 }, painted)).toBe(true);
      expect(centreOnPainted({ x: 20, y: 20 }, painted)).toBe(false);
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
      expect(centreOnPainted({ x: 25, y: 0 }, compactPaintedPath(reversal))).toBe(true);
      expect(centreOnPainted({ x: 25, y: 0 }, [{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe(false);
    });
  });

  describe("runSeatCentres", () => {
    const run: readonly [Vec2, Vec2] = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    const request = {
      run, centre: 50, cornerRadius: 16,
      along: 40, across: 20, cardNeed: 6, cards: [] as readonly Rect[], limit: SEAT_CENTRES_PER_RUN,
    };

    it("should keep every seat centre on the painted path past the pullback", () => {
      // P1.2: a 100-unit run pulls its paint back 18.5 units at the arrowhead
      // but the corner radius only cuts 16, so the run's last ladder seat sits
      // at 84, past the end of the ink at 81.5. It is not offered at all.
      const centres = runSeatCentres({
        ...request,
        painted: [{ x: 0, y: 0 }, { x: 81.5, y: 0 }],
        ink: [{ need: 6, minX: 20, maxX: 40, minY: -40, maxY: 40 }],
      });
      expect(centres.length).toBeGreaterThan(0);
      for (const centre of centres) {
        expect(centre.y).toBe(0);
        expect(centre.x).toBeLessThanOrEqual(81.5 + SEAT_ON_PATH_TOLERANCE);
        expect(centreOnPainted(centre, [{ x: 0, y: 0 }, { x: 81.5, y: 0 }])).toBe(true);
      }
      // The pullback does not swallow the search: the escape just past the
      // foreign ink end (40 + 6 + 20 = 66) is still on the paint.
      expect(centres.some((centre) => centre.x >= 66 - 1e-9)).toBe(true);
      // The seat the previous rule assumed safe: with the paint running the
      // whole run, the ladder really does offer 84.
      expect(centres).not.toContainEqual({ x: 84, y: 0 });
      expect(runSeatCentres({ ...request, painted: [{ x: 0, y: 0 }, { x: 100, y: 0 }], ink: [] }))
        .toContainEqual({ x: 84, y: 0 });
    });

    it("should bound the centres it generates per run", () => {
      // P2.1: two escapes per blocker on one run — a dense scene offered
      // hundreds of boxes before the seat cap applied.
      const ink = Array.from({ length: 150 }, (_, index) => ({
        need: 3, minX: 20 + index * 0.5, maxX: 20.2 + index * 0.5, minY: -6, maxY: 6,
      }));
      const centres = runSeatCentres({ ...request, painted: [{ x: 0, y: 0 }, { x: 100, y: 0 }], ink });
      // What the run really offers before the bound: the cap is doing the work.
      expect(runSeatCentres({ ...request, painted: [{ x: 0, y: 0 }, { x: 100, y: 0 }], ink, limit: Number.MAX_SAFE_INTEGER }).length)
        .toBeGreaterThan(SEAT_CENTRES_PER_RUN);
      expect(centres).toHaveLength(SEAT_CENTRES_PER_RUN);
      expect(centres.length).toBeLessThanOrEqual(SEAT_CENTRES_PER_RUN);
      // Nearest the measured seat first, so a bounded search keeps the least
      // disruptive seats.
      const distances = centres.map((centre) => Math.abs(centre.x - 50));
      expect(distances).toEqual([...distances].sort((left, right) => left - right));
    });

    it("should stay inside the straight middle and off the corner pockets", () => {
      const centres = runSeatCentres({ ...request, painted: [{ x: 0, y: 0 }, { x: 100, y: 0 }], ink: [] });
      expect(centres.length).toBeGreaterThan(0);
      for (const centre of centres) {
        expect(centre.x).toBeGreaterThanOrEqual(16);
        expect(centre.x).toBeLessThanOrEqual(84);
      }
    });

    it("should order the measured seat first", () => {
      const centres = runSeatCentres({ ...request, centre: 30, painted: [{ x: 0, y: 0 }, { x: 100, y: 0 }], ink: [] });
      expect(centres[0]).toEqual({ x: 30, y: 0 });
    });

    it("should offer nothing on a diagonal run", () => {
      expect(runSeatCentres({ ...request, run: [{ x: 0, y: 0 }, { x: 10, y: 10 }], painted: [], ink: [] })).toEqual([]);
    });
  });

  describe("inkSeatTier", () => {
    it("should never seat a pill over a card", () => {
      // P2.3 negative control: the fallback tiering returned the first seat it
      // cleared ink with, card overlap included.
      expect(inkSeatTier({ cardsClear: false, cardOverlap: true, zoneClear: true, guard: { zone: false } }))
        .toBeUndefined();
      expect(inkSeatTier({ cardsClear: false, cardOverlap: true, zoneClear: false, guard: { zone: false } }))
        .toBeUndefined();
    });

    it("should keep the zone the measured seat sits in", () => {
      expect(inkSeatTier({ cardsClear: true, cardOverlap: false, zoneClear: false, guard: { zone: true } }))
        .toBeUndefined();
      expect(inkSeatTier({ cardsClear: true, cardOverlap: false, zoneClear: false, guard: { zone: false } }))
        .toBe("cards");
    });

    it("should rank a clear seat, then cards, then the zone, then ink alone", () => {
      expect(inkSeatTier({ cardsClear: true, cardOverlap: false, zoneClear: true, guard: { zone: true } })).toBe("clear");
      expect(inkSeatTier({ cardsClear: true, cardOverlap: false, zoneClear: false, guard: { zone: false } })).toBe("cards");
      expect(inkSeatTier({ cardsClear: false, cardOverlap: false, zoneClear: true, guard: { zone: true } })).toBe("zone");
      expect(inkSeatTier({ cardsClear: false, cardOverlap: false, zoneClear: false, guard: { zone: false } })).toBe("ink");
    });
  });
});
