/**
 * hf-narrow r7 L3 (design §3, §6): the narrow plan of the other profiles.
 *
 * The arithmetic is tested here, without a document: which level of a profile
 * pairs, which width the pair spends, and at which scale the frame gives it.
 * The scene tests (`narrowScenes.test.ts`) check what a document then draws.
 */
import { describe, expect, it } from "vitest";
import {
  narrowPairLevelOf,
  narrowProfileOf,
  narrowProfilePlan,
} from "../../src/layout/narrowProfiles.js";
import { narrowSmallestPaintedText, narrowTypography } from "../../src/layout/narrowTypography.js";
import { FIT_PAINT_INSET } from "../../src/camera.js";
import { ARCHIMATE_CARD } from "../../src/layout/archimateGeometry.js";
import { NARROW_COMPACT_CARD_WIDTH, NARROW_TEXT_FLOOR_CSS_PX } from "../../src/layout/narrowTwoUp.js";

describe("the narrow profile of a document", () => {
  it("reads ArchiMate first, a numbered scenario second, a plain card grid last", () => {
    expect(narrowProfileOf({ archimate: true, flow: true })).toBe("archimate");
    expect(narrowProfileOf({ archimate: false, flow: true })).toBe("flow");
    expect(narrowProfileOf({ archimate: false, flow: false })).toBe("generic");
  });

  it("pairs the layers of an ArchiMate view and follows the nesting of a mesh", () => {
    expect(narrowPairLevelOf("archimate")).toBe("root");
    expect(narrowPairLevelOf("archimate", 5)).toBe("root");
    // One level of zones full of cards: the zones are the pair (sentropic-tools,
    // seven zones in 2 + 2 + 2 + 1).
    expect(narrowPairLevelOf("generic", 2)).toBe("root");
    expect(narrowPairLevelOf("flow", 2)).toBe("root");
    // A zone that holds zones halves what it holds at every level: the cards
    // pair inside the zones instead (cluster-mesh, five deep).
    expect(narrowPairLevelOf("generic", 3)).toBe("interior");
    expect(narrowPairLevelOf("flow", 5)).toBe("interior");
  });
});

describe("the ArchiMate layer plan", () => {
  const inset = 24;
  const plan = (targetWidth: number, maxDisplayScale: number) => narrowProfilePlan({
    profile: "archimate",
    pairLevel: "root",
    targetWidth,
    cardWidth: ARCHIMATE_CARD.width,
    contentInset: inset,
    cardGap: 72,
    centerDemand: 1,
    maxDisplayScale,
  });

  it("spends two authored cards and their padding per layer, never a measured card", () => {
    const at390 = plan(390, 0.8);
    expect(at390.cardWidth).toBe(ARCHIMATE_CARD.width);
    expect(at390.column).toBe(ARCHIMATE_CARD.width + 2 * inset);
    expect(at390.rootRowWidth).toBe(2 * at390.column + at390.gutter);
    expect(at390.pairLevel).toBe("root");
  });

  it("takes the scale the frame gives the pair, not the readability floor", () => {
    const at390 = plan(390, 0.8);
    expect(at390.scale).toBeLessThan(0.8);
    expect(at390.scale).toBeCloseTo((390 - 2 * FIT_PAINT_INSET) / at390.rootRowWidth, 5);
    expect(at390.accepted).toBe(true);
  });

  it("raises the type label to the floor instead of shrinking the card", () => {
    for (const width of [360, 390]) {
      const scaled = plan(width, 0.8);
      expect(scaled.typography.archimateScale).toBeGreaterThan(1);
      expect(narrowSmallestPaintedText(scaled.typography)).toBeGreaterThanOrEqual(NARROW_TEXT_FLOOR_CSS_PX);
    }
  });

  it("refuses a frame that cannot hold the pair at its floor", () => {
    const tiny = plan(240, 0.8);
    expect(tiny.accepted).toBe(false);
  });
});

describe("the measured-card plan", () => {
  it("prices an interior pair with the paddings the zone spends around it", () => {
    const interior = narrowProfilePlan({
      profile: "flow",
      pairLevel: "interior",
      targetWidth: 390,
      contentInset: 16,
      cardGap: 16,
    });
    const raw = 2 * interior.cardWidth + 16;
    expect(interior.interiorRowWidth).toBe(raw + 2 * 16);
    expect(interior.column).toBe(interior.interiorRowWidth);
    expect(interior.accepted).toBe(true);
  });

  it("prices a root pair as two measured columns and the centre corridor", () => {
    const root = narrowProfilePlan({ profile: "generic", pairLevel: "root", targetWidth: 390, contentInset: 16, cardGap: 16 });
    expect(root.rootRowWidth).toBe(2 * root.column + root.gutter);
    expect(root.cardWidth).toBeLessThanOrEqual(NARROW_COMPACT_CARD_WIDTH);
    expect(root.accepted).toBe(true);
  });

  it("never widens a card past the compact anatomy", () => {
    const wide = narrowProfilePlan({ profile: "generic", targetWidth: 1400, contentInset: 16, cardGap: 16 });
    expect(wide.cardWidth).toBe(NARROW_COMPACT_CARD_WIDTH);
  });
});

describe("the phone typography", () => {
  it("keeps an authored size and raises a smaller one to the floor", () => {
    const typography = narrowTypography({ designScale: 0.5 });
    expect(typography.roles.cardTitle).toBe(32);
    expect(typography.roles.archimateKicker).toBeCloseTo(20, 5);
    expect(narrowSmallestPaintedText(typography)).toBeCloseTo(10, 5);
  });

  it("carries the floor it was priced on", () => {
    const typography = narrowTypography({ designScale: 0.4, floorPx: 10 / 0.9 });
    expect(typography.floorPx).toBeCloseTo(10 / 0.9, 5);
    expect(narrowSmallestPaintedText(typography)).toBeGreaterThanOrEqual(10 / 0.9);
  });
});
