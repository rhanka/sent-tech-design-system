import { expect, it } from "vitest";
import { attachToShaft, stageDock } from "../../src/layout/archimateAttachment.js";

const box = { x: 0, y: 0, width: 260, height: 146.25 };

it("intersects both chevron slopes at the authored dock height", () => {
  const y = box.height / 4;
  expect(stageDock(box, { x: 0, y })).toEqual({ x: 12, y });
  expect(stageDock(box, { x: 260, y })).toEqual({ x: 248, y });
  expect(stageDock(box, { x: 130, y: 0 })).toEqual({ x: 130, y: 0 });
});

it("uses the current shaft after rerouting from a horizontal to a vertical transfer", () => {
  const down = attachToShaft(box, [{ x: 94, y: 210 }, { x: 166, y: 210 }], []);
  expect(down).toEqual([{ x: 130, y: 146.25 }, { x: 130, y: 210 }]);
  const right = attachToShaft(box, [{ x: 332, y: 120 }, { x: 332, y: 20 }], []);
  expect(right).toEqual([{ x: 260, y: 70 }, { x: 332, y: 70 }]);
});

it("keeps bends, heads and occupied headers clear", () => {
  const a = { x: 90, y: 300 }, b = { x: 170, y: 300 };
  expect(attachToShaft(box, [a, { ...b, x: 120 }], [])).toBeUndefined();
  expect(attachToShaft(box, [a, b], [{ ...box, y: 152 }])).toBeUndefined();
  const detour = attachToShaft(box, [a, b], [{ x: 124, y: 195, width: 12, height: 25 }]);
  expect(detour?.at(-1)).toEqual({ x: 114, y: 300 });
});
