import { describe, expect, it } from "vitest";
import {
  layoutPinBox,
  PIN_SLOT_HEIGHT_PX,
  spreadPins,
  type PinPlacementSourceBox,
  type PinRect,
} from "./lib/pin-placement.js";

const PHONE = { width: 360, height: 400 };

function rectsOverlap(a: PinRect, b: PinRect): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + PIN_SLOT_HEIGHT_PX &&
    b.top < a.top + PIN_SLOT_HEIGHT_PX
  );
}

function insideFrame(r: PinRect, container: { width: number; height: number }): boolean {
  return (
    r.left >= 0 &&
    r.top >= 0 &&
    r.left + r.width <= container.width &&
    r.top + PIN_SLOT_HEIGHT_PX <= container.height
  );
}

/** Layout every box, then spread — the same two steps CommentLayer runs. */
function placed(
  boxes: PinPlacementSourceBox[],
  container: { width: number; height: number },
): PinRect[] {
  const rects = boxes.map((b) => {
    const p = layoutPinBox(b, 1, false, container);
    return { left: p.left, top: p.top, width: p.width };
  });
  spreadPins(rects, container);
  return rects;
}

describe("layoutPinBox", () => {
  it("sits outside the anchor, lifted beside its top, when the frame has room", () => {
    const p = layoutPinBox({ left: 10, top: 50, width: 100, height: 20 }, 1, false, PHONE);
    expect(p.placement).toBe("outside");
    expect(p.left).toBe(114);
    expect(p.top).toBe(43);
  });

  it("keeps the corner inset at the frame top", () => {
    const p = layoutPinBox({ left: 10, top: 0, width: 100, height: 20 }, 1, false, PHONE);
    expect(p.top).toBe(8);
  });

  it("drops to the corner inside the frame when there is no room outside", () => {
    const p = layoutPinBox({ left: 288, top: 60, width: 72, height: 120 }, 1, false, PHONE);
    expect(p.placement).toBe("corner");
    // Right edge kept 8px from the frame edge so ring/badge/sheet survive.
    expect(p.left + p.width).toBe(352);
    expect(p.top).toBe(182);
  });

  it("stays finite on a zero-size container", () => {
    const p = layoutPinBox({ left: 10, top: 50, width: 100, height: 20 }, 1, false, {
      width: 0,
      height: 0,
    });
    expect(Number.isFinite(p.left)).toBe(true);
    expect(Number.isFinite(p.top)).toBe(true);
    expect(p.top).toBeGreaterThanOrEqual(0);
  });
});

describe("spreadPins (two pins never share a point)", () => {
  it("separates two quotes ending on the same line at phone width", () => {
    const boxes: PinPlacementSourceBox[] = [
      { left: 200, top: 100, width: 130, height: 20 },
      { left: 250, top: 100, width: 105, height: 20 },
    ];
    // Both initially corner-place onto the very same slot.
    const raw = boxes.map((b) => layoutPinBox(b, 1, false, PHONE));
    expect(raw[0]).toEqual(raw[1]);

    const rects = placed(boxes, PHONE);
    expect(rectsOverlap(rects[0]!, rects[1]!)).toBe(false);
    expect(rects.every((r) => insideFrame(r, PHONE))).toBe(true);
  });

  it("separates a paragraph from a quote ending on its last line", () => {
    const rects = placed(
      [
        { left: 200, top: 80, width: 130, height: 20 },
        { left: 250, top: 60, width: 105, height: 40 },
      ],
      PHONE,
    );
    expect(rectsOverlap(rects[0]!, rects[1]!)).toBe(false);
    expect(rects.every((r) => insideFrame(r, PHONE))).toBe(true);
  });

  it("separates a section from its last child landing on the same corner", () => {
    const rects = placed(
      [
        { left: 200, top: 80, width: 130, height: 20 },
        { left: 210, top: 60, width: 120, height: 40 },
      ],
      PHONE,
    );
    expect(rectsOverlap(rects[0]!, rects[1]!)).toBe(false);
    expect(rects.every((r) => insideFrame(r, PHONE))).toBe(true);
  });

  it("keeps every pin reachable when many anchors share one corner", () => {
    const boxes = Array.from({ length: 10 }, () => ({
      left: 200,
      top: 100,
      width: 130,
      height: 20,
    }));
    const rects = placed(boxes, PHONE);
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        expect(rectsOverlap(rects[i]!, rects[j]!)).toBe(false);
      }
    }
    expect(rects.every((r) => insideFrame(r, PHONE))).toBe(true);
  });

  it("keeps ten pins on 24px lines within 4px per line of their anchors", () => {
    const container = { width: 360, height: 800 };
    const boxes: PinPlacementSourceBox[] = Array.from({ length: 10 }, (_, i) => ({
      left: 10,
      top: 100 + i * 24,
      width: 100,
      height: 24,
    }));
    const anchors = boxes.map((b) => {
      const p = layoutPinBox(b, 1, false, container);
      return { top: p.top, left: p.left };
    });
    const rects = placed(boxes, container);
    rects.forEach((r, i) => {
      // Each 24px line overlaps the previous pin by 4px, so pin i may drift
      // at most that overlap per preceding line — never a full slot per step.
      expect(r.top - anchors[i]!.top).toBeLessThanOrEqual(4 * i);
      expect(r.left).toBe(anchors[i]!.left);
    });
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        expect(rectsOverlap(rects[i]!, rects[j]!)).toBe(false);
      }
    }
    expect(rects.every((r) => insideFrame(r, container))).toBe(true);
  });

  it("moves sideways when no slot is left below (bottom edge)", () => {
    const container = { width: 360, height: 140 };
    const rects = placed(
      [
        { left: 200, top: 100, width: 130, height: 20 },
        { left: 250, top: 100, width: 105, height: 20 },
      ],
      container,
    );
    expect(rectsOverlap(rects[0]!, rects[1]!)).toBe(false);
    expect(rects.every((r) => insideFrame(r, container))).toBe(true);
  });
});
