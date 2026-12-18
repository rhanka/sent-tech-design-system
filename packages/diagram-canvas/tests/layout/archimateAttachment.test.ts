import { expect, it } from "vitest";
import { entityRef, ARCHIMATE2_PROFILE_ID, type Entity } from "@sentropic/diagram-core";
import { attachToShaft, archimateDock } from "../../src/layout/archimateAttachment.js";

const box = { x: 0, y: 0, width: 260, height: 146.25 };

const entity = (type: string): Entity => ({ id: entityRef("dock"), profile: ARCHIMATE2_PROFILE_ID, attributes: {}, type });

it("clips a document to its cubic at the centre and off centre", () => {
  const t = 0.25, x = box.width * ((1-t)**3 + 2.25*t*(1-t)**2 + 0.75*t*t*(1-t));
  for (const type of ["representation", "deliverable"]) {
    const dock = (u: number) => archimateDock(entity(type), box, { x: u, y: box.height }, { x: u, y: 200 }, false);
    expect(dock(130).y).toBeCloseTo(box.height - 12, 6);
    expect(dock(x).y).toBeCloseTo(box.height - 12 + 3*34*t*(1-t)*(1-2*t), 6);
  }
});

it.each([["stakeholder", 8], ["business-event", 32-Math.sqrt(448)], ["application-service", 32-Math.sqrt(448)], ["business-process", 4]] as const)("intersects the %s corner from both axes", (type, inset) => {
  expect(archimateDock(entity(type), box, { x: 0, y: 8 }, { x: -20, y: 8 }, false).x).toBeCloseTo(inset);
  expect(archimateDock(entity(type), box, { x: 8, y: 0 }, { x: 8, y: -20 }, false).y).toBeCloseTo(inset);
});

it("intersects both chevron slopes at the authored dock height", () => {
  const y = box.height / 4;
  expect(archimateDock(entity("value-stream"), box, { x: 260, y }, { x: -20, y }, true)).toEqual({ x: 12, y });
  expect(archimateDock(entity("value-stream"), box, { x: 0, y }, { x: -20, y }, true)).toEqual({ x: 12, y });
  expect(archimateDock(entity("value-stream"), box, { x: 260, y }, { x: 300, y }, true)).toEqual({ x: 248, y });
  expect(archimateDock(entity("value-stream"), box, { x: 130, y: 0 }, { x: 130, y: -20 }, true)).toEqual({ x: 130, y: 0 });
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

it("separates two joins on the same segment and reports a full shaft", () => {
  const route = [{ x: 94, y: 210 }, { x: 166, y: 210 }];
  const first = attachToShaft(box, route, [])!.at(-1)!;
  expect(attachToShaft(box, route, [], [first])).toBeUndefined();
  const longer = [{ x: 60, y: 210 }, { x: 200, y: 210 }];
  expect(attachToShaft(box, longer, [], [first])!.at(-1)).toEqual({ x: 106, y: 210 });
});

it("prefers the middle of the flow even when the nearest free join is shorter", () => {
  const shaft = [{ x: 300, y: 300 }, { x: 500, y: 300 }];
  const path = attachToShaft(box, shaft, [])!;
  expect(path.at(-1)).toEqual({ x: 400, y: 300 });
  expect(path[1]!.y).toBe((box.height + 300) / 2);
});
