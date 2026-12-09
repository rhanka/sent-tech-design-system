import { describe, expect, it } from "vitest";

import {
  CONNECTOR_HEAD_SPECS,
  r7ArrivalRun,
  resolveConnectorHead,
} from "../../src/layout/connectorHead.js";

/** A straight 100 u approach: no bend, so `rEnd` is 0 and nothing clamps. */
const STRAIGHT = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
/** One 90° elbow 30 u before the tip: `rEnd` 15, straight room 14. */
const ELBOWED = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 30 }];
const ZOOMS = [0.3, 0.45, 0.62, 1.24];

describe("resolveConnectorHead — world-unit spec (R26-01, R26-02)", () => {
  it("keeps the spec numbers as world units at every clearance zoom when unit is 'world' (R26-02)", () => {
    for (const clearanceZoom of ZOOMS) {
      const head = resolveConnectorHead({
        points: STRAIGHT,
        cssSpec: CONNECTOR_HEAD_SPECS.default,
        cornerRadius: 16,
        clearanceZoom,
        unit: "world",
      });
      expect(head, String(clearanceZoom)).toBeDefined();
      expect(head!.lengthWorld, String(clearanceZoom)).toBe(14.8);
      expect(head!.widthWorld, String(clearanceZoom)).toBe(12.4);
      expect(head!.pullbackWorld, String(clearanceZoom)).toBe(13.5);
    }
    for (const clearanceZoom of ZOOMS) {
      const head = resolveConnectorHead({
        points: STRAIGHT,
        cssSpec: CONNECTOR_HEAD_SPECS.strong,
        cornerRadius: 16,
        clearanceZoom,
        unit: "world",
      });
      expect(head!.lengthWorld, String(clearanceZoom)).toBe(17);
      expect(head!.widthWorld, String(clearanceZoom)).toBe(14.3);
      expect(head!.pullbackWorld, String(clearanceZoom)).toBe(15.5);
    }
  });

  it("draws the 14.8 x 12.4 x 13.5 head as a closed triangle behind the tip (R26-02)", () => {
    const head = resolveConnectorHead({
      points: STRAIGHT,
      cssSpec: CONNECTOR_HEAD_SPECS.default,
      cornerRadius: 16,
      clearanceZoom: 0.62,
      unit: "world",
    });
    // Tip at 100, base 14.8 back at 85.2, half width 6.2 either side of y = 0.
    expect(head!.path).toBe("M100 0 L85.2 6.2 L85.2 -6.2 Z");
    expect(head!.tip).toEqual({ x: 100, y: 0 });
  });

  it("divides the spec by the clearance zoom when unit is absent or 'css' (R26-02)", () => {
    // 14.8 / 0.45, 12.4 / 0.45 and the pullback clamped to length - 1.5 / zoom.
    const expected = { length: 32.889, width: 27.556, pullback: 29.556 };
    const absent = resolveConnectorHead({
      points: STRAIGHT,
      cssSpec: CONNECTOR_HEAD_SPECS.default,
      cornerRadius: 16,
      clearanceZoom: 0.45,
    });
    expect(absent!.lengthWorld).toBeCloseTo(expected.length, 3);
    expect(absent!.widthWorld).toBeCloseTo(expected.width, 3);
    expect(absent!.pullbackWorld).toBeCloseTo(expected.pullback, 3);
    const css = resolveConnectorHead({
      points: STRAIGHT,
      cssSpec: CONNECTOR_HEAD_SPECS.default,
      cornerRadius: 16,
      clearanceZoom: 0.45,
      unit: "css",
    });
    expect(css!.lengthWorld).toBeCloseTo(expected.length, 3);
    expect(css!.widthWorld).toBeCloseTo(expected.width, 3);
    expect(css!.pullbackWorld).toBeCloseTo(expected.pullback, 3);
    expect(css).toEqual(absent);
  });

  it("clamps the world-unit head to the straight run after the final bend (R26-02)", () => {
    // last run 30, rEnd 15, so straight room 14: length clamps to 14.
    const bent = resolveConnectorHead({
      points: ELBOWED,
      cssSpec: CONNECTOR_HEAD_SPECS.default,
      cornerRadius: 16,
      clearanceZoom: 0.62,
      unit: "world",
    });
    expect(bent!.lengthWorld).toBeCloseTo(14, 3);
    expect(bent!.widthWorld).toBeCloseTo(11.73, 3);
    expect(bent!.pullbackWorld).toBeCloseTo(12.77, 3);
  });

  it("clamps the world-unit head to neighborSpacing - 2 (R26-02)", () => {
    // 10 - 2 = 8 is narrower than 12.4, so the whole head scales by 8 / 12.4.
    const narrow = resolveConnectorHead({
      points: STRAIGHT,
      cssSpec: CONNECTOR_HEAD_SPECS.default,
      cornerRadius: 16,
      clearanceZoom: 0.62,
      neighborSpacing: 10,
      unit: "world",
    });
    expect(narrow!.widthWorld).toBeCloseTo(8, 3);
    expect(narrow!.lengthWorld).toBeCloseTo(9.548, 3);
  });
});

describe("r7ArrivalRun — H-5 straight arrival (R26-03)", () => {
  it("returns three head lengths plus the bend radius and the unit straightRoom removes (R26-03)", () => {
    expect(r7ArrivalRun(14.8)).toBeCloseTo(61.4, 3);
    expect(r7ArrivalRun(17)).toBe(68);
    expect(r7ArrivalRun(14.8, 12)).toBeCloseTo(57.4, 3);
  });
});
