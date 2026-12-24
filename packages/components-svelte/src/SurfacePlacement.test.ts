import { describe, expect, it } from "vitest";
import {
  isSurfaceAreaUsable,
  layoutPinBox,
  pinEdge,
  PIN_TOUCH_SLOT_PX,
  placeSurface,
  spreadPins,
  stackPins,
  SURFACE_INSET_PX,
  type PinRect,
  type SurfaceArea,
} from "./lib/pin-placement.js";

const DESK = { width: 1100, height: 620 };
const PHONE = { width: 412, height: 760 };

const areaOf = (frame: { width: number; height: number }, keyboard = 0): SurfaceArea => ({
  left: SURFACE_INSET_PX,
  top: SURFACE_INSET_PX,
  right: frame.width - SURFACE_INSET_PX,
  bottom: frame.height - keyboard - SURFACE_INSET_PX,
});

describe("placeSurface", () => {
  it("puts the composer under the block, at its left edge", () => {
    const p = placeSurface({ left: 96, top: 180, width: 560, height: 92 }, areaOf(DESK), DESK, "composer");
    expect(p).toEqual({
      side: "below",
      insets: { left: 96, top: 280, right: 8, bottom: 8 },
      align: "start",
      band: false,
    });
  });

  it("puts the composer above a low block, ending 8px over it", () => {
    const p = placeSurface({ left: 96, top: 500, width: 560, height: 92 }, areaOf(DESK), DESK, "composer");
    expect(p.side).toBe("above");
    expect(p.align).toBe("end");
    expect(DESK.height - p.insets.bottom).toBe(492);
  });

  it("puts the composer to the right of a block as high as the frame, or over it when there is no width", () => {
    const tall = { left: 20, top: 0, width: 600, height: 620 };
    expect(placeSurface(tall, areaOf(DESK), DESK, "composer")).toMatchObject({
      side: "right",
      insets: { left: 628, top: 8 },
    });
    expect(placeSurface({ ...tall, width: 900 }, areaOf(DESK), DESK, "composer")).toMatchObject({
      side: "over",
      align: "end",
    });
  });

  it("opens a thread beside its pin, and raises it near the bottom of the frame", () => {
    const p = placeSurface({ left: 660, top: 173, width: 45, height: 28 }, areaOf(DESK), DESK, "thread");
    expect(p).toMatchObject({ side: "right", insets: { left: 713, top: 173 } });
    const low = placeSurface({ left: 660, top: 580, width: 45, height: 28 }, areaOf(DESK), DESK, "thread");
    expect(low).toMatchObject({ side: "right", insets: { top: 612 - 240 } });
  });

  it("narrows a thread to keep it beside its pin, down to 280px", () => {
    // A 736px column centred in a 1440px window: 307px are left after the pin.
    const frame = { width: 1440, height: 850 };
    const pin = { left: 1072, top: 205, width: 45, height: 28 };
    const p = placeSurface(pin, areaOf(frame), frame, "thread");
    expect(p).toMatchObject({ side: "right", insets: { left: 1125, top: 205, right: 8 } });
    expect(placeSurface({ ...pin, left: 1099 }, areaOf(frame), frame, "thread").side).toBe("right");
    expect(placeSurface({ ...pin, left: 1100 }, areaOf(frame), frame, "thread").side).toBe("below");
  });

  it("keeps a surface inside the frame when its pin is near the right edge", () => {
    const p = placeSurface({ left: 1040, top: 100, width: 45, height: 28 }, areaOf(DESK), DESK, "thread");
    expect(p).toMatchObject({ side: "below", insets: { left: 1092 - 360, right: 8 } });
  });

  it("takes the whole width on a phone, and passes above the block when the keyboard opens", () => {
    const block = { left: 16, top: 260, width: 380, height: 96 };
    const open = placeSurface(block, areaOf(PHONE), PHONE, "composer");
    expect(open).toMatchObject({ side: "below", band: true, insets: { left: 8, right: 8 } });
    const keyboard = placeSurface(block, areaOf(PHONE, 300), PHONE, "composer", 220, open.side);
    expect(keyboard).toMatchObject({ side: "above", band: true, insets: { top: 8, bottom: 760 - 252 } });
  });

  it("keeps its side while that side fits, and leaves the bottom of the area as soon as a side does", () => {
    const area = areaOf(DESK);
    const block = { left: 96, top: 280, width: 560, height: 40 };
    expect(placeSurface(block, area, DESK, "composer", 200, "above").side).toBe("above");
    expect(placeSurface(block, area, DESK, "composer", 200, "over").side).toBe("below");
    expect(placeSurface({ ...block, top: 100 }, area, DESK, "composer", 200, "above").side).toBe("below");
  });

  it("refuses an area too small to float in", () => {
    expect(isSurfaceAreaUsable(null)).toBe(false);
    expect(isSurfaceAreaUsable({ left: 0, top: 0, right: 239, bottom: 400 })).toBe(false);
    expect(isSurfaceAreaUsable({ left: 0, top: 0, right: 400, bottom: 159 })).toBe(false);
    expect(isSurfaceAreaUsable({ left: 0, top: 0, right: 240, bottom: 160 })).toBe(true);
  });
});

describe("pins on a coarse pointer", () => {
  it("keeps 44px targets apart, inside the frame", () => {
    const rects = [100, 121].map((top) => {
      const box = { left: 16, top, width: 380, height: 20 };
      const p = layoutPinBox(box, 1, false, PHONE, PIN_TOUCH_SLOT_PX);
      return { left: p.left, top: p.top, width: p.width };
    });
    expect(rects[0]!.width).toBe(44);
    spreadPins(rects, PHONE, PIN_TOUCH_SLOT_PX);
    expect(Math.abs(rects[0]!.top - rects[1]!.top)).toBeGreaterThanOrEqual(44);
    expect(rects.every((r) => r.left + r.width <= PHONE.width)).toBe(true);
  });
});

describe("pins of a phone, with the buttons of the layer at the bottom", () => {
  const BUTTONS: PinRect = { left: 300, top: 640, width: 96 };
  const LOWEST = 640 - 12 - PIN_TOUCH_SLOT_PX;
  /** As the frame agent measures it: the part inside the frame. */
  const paragraph = (top: number, height: number) => {
    const start = Math.max(0, top);
    return { left: 20, top: start, width: 372, height: Math.min(PHONE.height, top + height) - start };
  };
  const place = (blocks: ReturnType<typeof paragraph>[], controls: PinRect | null = BUTTONS) => {
    const pins = blocks.map((box) => {
      const pin = layoutPinBox(box, 1, false, PHONE, PIN_TOUCH_SLOT_PX);
      return { ...pin, edge: pinEdge(box, pin) };
    });
    stackPins(pins, PHONE, PIN_TOUCH_SLOT_PX, controls);
    return pins;
  };

  it("keep the order of their blocks and the right edge, wherever the page is scrolled", () => {
    for (let scroll = -200; scroll < 700; scroll += 7) {
      // Three paragraphs in a row: the pin under one meets the pin over the next.
      const blocks = [120, 260, 400].map((top) => paragraph(top + scroll, 124));
      const pins = place(blocks.filter((box) => box.height > 0));
      expect(pins.every((pin) => pin.left + pin.width === PHONE.width - 8 && pin.top <= LOWEST)).toBe(true);
      const tops = pins.map((pin) => pin.top);
      expect(tops.slice(1).every((top, index) => top - tops[index]! >= PIN_TOUCH_SLOT_PX)).toBe(true);
    }
  });

  it("rise above the buttons, and go down to the edge of the frame when there are none", () => {
    // The first block ends in view, the second goes on under the frame.
    const blocks = [paragraph(500, 96), paragraph(612, 300)];
    expect(place(blocks).map((pin) => pin.top)).toEqual([LOWEST - 44, LOWEST]);
    expect(place(blocks, null).map((pin) => pin.top)).toEqual([598, 642]);
  });

  it("move left only when their column is full", () => {
    const pins = place(Array.from({ length: 16 }, (_, index) => paragraph(20 + 45 * index, 20)));
    expect(new Set(pins.map((pin) => `${pin.left} ${pin.top}`)).size).toBe(16);
    expect(pins.filter((pin) => pin.left < PHONE.width - 52)).toHaveLength(2);
    expect(pins.every((pin) => pin.top <= LOWEST)).toBe(true);
  });
});
