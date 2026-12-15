import { describe, expect, it } from "vitest";
import { measureArchimateSheetFrames, routeArchimateSheet, type ArchimateSheetGroup } from "../../src/presentation/archimate-sheet.js";

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

const W = 260, H = 146.25, GX = 72;
const cell = (col: number, row: number, gy: number): Box => ({ x: GX + col * (W + GX), y: gy + row * (H + gy), width: W, height: H });
/** Two layers of three cards, one above the other: « Métier » over « Applicatif ». */
const layers = (gy: number) => {
  const boxes = new Map<string, Box>();
  for (let col = 0; col < 3; col += 1) {
    boxes.set(`b${String(col)}`, cell(col, 0, gy));
    boxes.set(`a${String(col)}`, cell(col, 1, gy));
  }
  return boxes;
};
const GROUPS: readonly ArchimateSheetGroup[] = [
  { id: "business", members: ["b0", "b1", "b2"], tab: { width: 150, height: 44 } },
  { id: "application", members: ["a0", "a1", "a2"], tab: { width: 190, height: 44 } },
];
const bottomOf = (box: Box) => box.y + box.height;

describe("measureArchimateSheetFrames", () => {
  it("measures a frame from its cards: padding round them, head room and the title band on top", () => {
    const { frames, tight, growth } = measureArchimateSheetFrames({ boxes: layers(240), groups: GROUPS });
    const business = frames.get("business")!;
    expect(business.rect).toEqual({ x: GX - 14, y: 240 - 24 - 44, width: 3 * W + 2 * GX + 28, height: H + 24 + 44 + 14 });
    expect(business.title).toEqual({ x: GX - 14, y: 240 - 24 - 44, width: 150, height: 44 });
    expect(business.titleBand).toBe(44);
    expect(tight).toEqual([]);
    expect(growth).toEqual({ columnGap: 0, rowGap: 0 });
  });

  it("wraps a nested frame whole, its title band included", () => {
    const boxes = layers(240);
    const { frames, tight } = measureArchimateSheetFrames({
      boxes,
      groups: [
        { id: "outer", members: ["inner", "b2"], tab: { width: 120, height: 44 } },
        { id: "inner", members: ["b0", "b1"], tab: { width: 90, height: 30 } },
      ],
    });
    const inner = frames.get("inner")!.rect, outer = frames.get("outer")!.rect;
    expect(inner.y).toBe(240 - 24 - 30);
    expect(outer.y).toBe(inner.y - 24 - 44);
    expect(outer.x).toBe(inner.x - 14);
    expect(bottomOf(outer)).toBe(bottomOf(inner) + 14);
    expect(outer.x + outer.width).toBe(boxes.get("b2")!.x + W + 14);
    // A frame and the frame it holds are no pair to keep apart.
    expect(tight).toEqual([]);
  });

  it("widens a frame to its tab, and leaves out a group with no placed card", () => {
    const { frames } = measureArchimateSheetFrames({
      boxes: layers(240),
      groups: [{ id: "narrow", members: ["b0"], tab: { width: 400, height: 44 } }, { id: "empty", members: ["missing"], tab: { width: 80, height: 44 } }],
    });
    expect(frames.get("narrow")!.rect.width).toBe(400);
    expect(frames.has("empty")).toBe(false);
  });

  it("reports two layer bands that overlap and what the row gap lacks — the « Applicatif » band over « Métier »", () => {
    // The host geometry that produced the defect: 44 under the cards, a tab of 44 over a gap of 14, rows 96 apart.
    const host = { groups: GROUPS, padding: 14, bottom: 44, headRoom: 14 } as const;
    const before = measureArchimateSheetFrames({ boxes: layers(96), ...host });
    const upper = before.frames.get("business")!.rect, lower = before.frames.get("application")!.rect;
    expect(lower.y - bottomOf(upper)).toBe(-6);
    expect(before.tight).toEqual([["application", "business"]]);
    expect(before.growth).toEqual({ columnGap: 0, rowGap: 46 });
    expect(routeArchimateSheet({ boxes: layers(96), relations: [], frames: [...before.frames.values()] }).bandOverlaps).toEqual([[0, 1]]);

    const after = measureArchimateSheetFrames({ boxes: layers(96 + before.growth.rowGap), ...host });
    expect(after.tight).toEqual([]);
    expect(after.growth).toEqual({ columnGap: 0, rowGap: 0 });
    expect(after.frames.get("application")!.rect.y - bottomOf(after.frames.get("business")!.rect)).toBe(40);
  });

  it("asks the column gap, not the row gap, for two frames side by side", () => {
    const boxes = layers(240);
    const { tight, growth } = measureArchimateSheetFrames({
      boxes,
      groups: [{ id: "left", members: ["b0", "a0"] }, { id: "right", members: ["b1", "a1"] }],
      padding: 26,
    });
    // 72 between the cards, 26 of padding on each side: 20 between the frames, 20 short of a corridor.
    expect(tight).toEqual([["left", "right"]]);
    expect(growth).toEqual({ columnGap: 20, rowGap: 0 });
  });

  it("does not depend on the order of the groups or of their members", () => {
    const boxes = layers(96);
    const forward = measureArchimateSheetFrames({ boxes, groups: GROUPS, bottom: 44, headRoom: 14 });
    const backward = measureArchimateSheetFrames({
      boxes, groups: [...GROUPS].reverse().map((group) => ({ ...group, members: [...group.members].reverse() })), bottom: 44, headRoom: 14,
    });
    expect([...backward.frames]).toEqual([...forward.frames]);
    expect(backward.tight).toEqual(forward.tight);
    expect(backward.growth).toEqual(forward.growth);
  });
});

describe("measured frames and the routes of the sheet: the serving link out of « Applicatif »", () => {
  const SPACING = 24;
  const runsOf = (route: readonly { readonly x: number; readonly y: number }[]) => route.slice(1).map((point, index) => {
    const a = route[index]!, horizontal = Math.abs(a.y - point.y) < 1e-6;
    return { horizontal, at: horizontal ? a.y : a.x, lo: horizontal ? Math.min(a.x, point.x) : Math.min(a.y, point.y), hi: horizontal ? Math.max(a.x, point.x) : Math.max(a.y, point.y) };
  });

  it("keeps a serving link out of the « Applicatif » title band on the host geometry that overlapped the bands", () => {
    // Rows 96 apart: the bands overlap by 6, there is no corridor between them.
    const host = { groups: GROUPS, padding: 14, bottom: 44, headRoom: 14 } as const;
    const boxes = layers(96);
    const { frames } = measureArchimateSheetFrames({ boxes, ...host });
    const lower = frames.get("application")!;
    const relations = [{ id: "serves", source: "a0", target: "b2" }, { id: "uses", source: "a2", target: "b0" }];
    const inBand = (routes: ReadonlyMap<string, readonly { readonly x: number; readonly y: number }[]>): string[] => [...routes]
      .filter(([, route]) => runsOf(route).some((run) => run.horizontal && run.hi - run.lo > 1 && run.at > lower.rect.y + 1e-6 && run.at < lower.rect.y + lower.titleBand! - 1e-6))
      .map(([id]) => id);
    // L1: the tab is a barrier, the rest of the band is free — a link turns inside it and rides it.
    const before = routeArchimateSheet({ boxes, relations, barriers: [...frames.values()].map((frame) => frame.title!), trays: false, spacing: SPACING });
    expect(inBand(before.routes)).toEqual(["uses"]);
    // With the frames: the band is crossed, never followed, and the overlap is reported.
    const after = routeArchimateSheet({ boxes, relations: relations.map((relation) => ({ ...relation, type: "serving" })), frames: [...frames.values()], spacing: SPACING });
    expect(inBand(after.routes)).toEqual([]);
    expect(after.obstructed).toEqual([]);
    expect(after.bandOverlaps).toEqual([[0, 1]]);
  });

  it("leaves the lower layer across its title band, beside the tab, and travels in the corridor between the bands", () => {
    const host = { groups: GROUPS, padding: 14, bottom: 44, headRoom: 14 } as const;
    const gy = 96 + measureArchimateSheetFrames({ boxes: layers(96), ...host }).growth.rowGap + 2 * SPACING;
    const boxes = layers(gy);
    const { frames, tight } = measureArchimateSheetFrames({ boxes, ...host });
    expect(tight).toEqual([]);
    const sheet = routeArchimateSheet({
      boxes,
      // « Portail » (first application card, under the tab) serves a business card two columns away.
      relations: [{ id: "serves", source: "a0", target: "b2", type: "serving" }, { id: "uses", source: "a2", target: "b0", type: "serving" }],
      frames: [...frames.values()],
      spacing: SPACING,
    });
    expect(sheet.obstructed).toEqual([]);
    expect(sheet.bandOverlaps).toEqual([]);
    const upper = frames.get("business")!, lower = frames.get("application")!;
    const tab = lower.title!;
    for (const route of sheet.routes.values()) {
      for (const run of runsOf(route)) {
        if (run.horizontal) {
          // No travel inside the complete title band of either frame, nor along a frame wall.
          for (const frame of [upper, lower]) {
            const inBand = run.at > frame.rect.y - 1e-6 && run.at < frame.rect.y + frame.titleBand! + 1e-6;
            const overFrame = run.hi > frame.rect.x && run.lo < frame.rect.x + frame.rect.width;
            expect(inBand && overFrame, `horizontal run at y=${String(run.at)} inside a title band`).toBe(false);
          }
        } else {
          // No crossing of the painted tab.
          const crossesTab = run.at > tab.x && run.at < tab.x + tab.width && run.hi > tab.y && run.lo < tab.y + tab.height;
          expect(crossesTab, `vertical run at x=${String(run.at)} across the tab`).toBe(false);
        }
      }
    }
    // The travel between the two layers lies in the corridor between their bands.
    const between = (y: number) => y > bottomOf(upper.rect) && y < lower.rect.y;
    for (const id of ["serves", "uses"]) {
      const travel = runsOf(sheet.routes.get(id)!).filter((run) => run.horizontal && run.hi - run.lo > W);
      expect(travel.length).toBeGreaterThan(0);
      for (const run of travel) expect(between(run.at), `${id} travels at y=${String(run.at)}`).toBe(true);
    }
  });
});
