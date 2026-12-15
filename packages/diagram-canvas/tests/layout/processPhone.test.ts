/**
 * Lot L4 (owner 9:16) — the phone serpent of a linear `process@1` chain.
 *
 * The rows are arithmetic on measured boxes, so the test states them as
 * arithmetic: two steps per row, odd rows reversed, the transition between rows
 * a straight vertical in the column it just left, the transition inside a row a
 * dip under that row, and a label only where it finds a pocket clear of every
 * box and every other label.
 *
 * What the module refuses is as important as what it draws: a branch, a merge, a
 * cycle, a missing measurement or a label with no pocket returns `undefined`, so
 * the caller keeps its historical geometry rather than losing an edge.
 */
import { describe, expect, it } from "vitest";

import {
  layoutProcessPhone,
  PROCESS_PHONE_MIN_PAINTED_TEXT_PX,
  PROCESS_PHONE_TEXT_FLOOR_CSS_PX,
  processPhoneColumnWidth,
  processPhoneReadableScale,
  processPhoneRows,
  type ProcessPhoneEdge,
  type ProcessPhoneInput,
  type ProcessPhonePlacement,
  type ProcessPhoneStep,
} from "../../src/layout/processPhone.js";
import type { Rect, Vec2 } from "../../src/transform.js";

const STEP_HEIGHT = 56;
/** The uniform column the caller measures at the 390 px phone target. */
const COLUMN = processPhoneColumnWidth(390);

interface ChainOptions {
  readonly label?: number;
  readonly labelHeight?: number;
  readonly height?: number;
}

/** `count` steps `s1…sN` of one uniform height, and their chain transitions. */
function chain(count: number, options: ChainOptions = {}) {
  const height = options.height ?? STEP_HEIGHT;
  const steps: ProcessPhoneStep[] = Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    width: COLUMN,
    height,
  }));
  const edges: ProcessPhoneEdge[] = Array.from({ length: count - 1 }, (_, index) => ({
    id: `t${index + 1}`,
    from: `s${index + 1}`,
    to: `s${index + 2}`,
    ...(options.label === undefined ? {} : { label: { width: options.label, height: options.labelHeight ?? 12.7 } }),
  }));
  return { order: steps.map((step) => step.id), steps, edges };
}

function place(count: number, targetWidth = 390, options: ChainOptions = {}) {
  const { order, steps, edges } = chain(count, options);
  const placement = layoutProcessPhone({ order, steps, edges, targetWidth });
  if (placement === undefined) throw new Error(`no serpent for ${count} steps at ${targetWidth} px`);
  return placement;
}

const rect = (placement: ProcessPhonePlacement, id: string): Rect => {
  const found = placement.rects.get(id);
  if (found === undefined) throw new Error(`step ${id} not placed`);
  return found;
};
const route = (placement: ProcessPhonePlacement, id: string): readonly Vec2[] => {
  const found = placement.routes.get(id);
  if (found === undefined) throw new Error(`edge ${id} not routed`);
  return found;
};

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Rows of the serpent, as the placement stacks them: shared top, two ids wide. */
function rowsOf(placement: ProcessPhonePlacement, ids: readonly string[]) {
  const rows: { top: number; ids: string[] }[] = [];
  for (const id of ids) {
    const box = rect(placement, id);
    const row = rows.find((candidate) => candidate.top === box.y);
    if (row === undefined) rows.push({ top: box.y, ids: [id] });
    else row.ids.push(id);
  }
  return rows.sort((left, right) => left.top - right.top);
}

describe("processPhoneColumnWidth: the widest column a phone row can hold", () => {
  it("fits two boxes and their gutters inside the frame at 390 and 360", () => {
    for (const [targetWidth, columnWidth] of [[390, 161], [360, 146]] as const) {
      expect({ targetWidth, columnWidth: processPhoneColumnWidth(targetWidth) }).toEqual({ targetWidth, columnWidth });
      // Two columns, two side gutters, the in-row gutter and two 6 px insets.
      expect(2 * columnWidth).toBeLessThanOrEqual(targetWidth - 2 * 12 - 32 - 2 * 6);
      expect(2 * columnWidth + 2 * 12 + 32 + 2 * 6).toBeGreaterThan(targetWidth - 2);
    }
  });

  it("never turns negative on a frame narrower than one column", () => {
    expect(processPhoneColumnWidth(40)).toBeGreaterThanOrEqual(1);
  });
});

describe("processPhoneRows: two steps per row, the odd rows reversed", () => {
  it("cuts an odd chain into rows of two with a trailing single step", () => {
    const rows = processPhoneRows(Array.from({ length: 13 }, (_, index) => `s${index + 1}`));
    expect(rows.map((row) => row.ids.length)).toEqual([2, 2, 2, 2, 2, 2, 1]);
    expect(rows.map((row) => row.reversed)).toEqual([false, true, false, true, false, true, false]);
    expect(rows[0]!.ids).toEqual(["s1", "s2"]);
    expect(rows[6]!.ids).toEqual(["s13"]);
  });

  it("cuts an even chain into rows of two", () => {
    const rows = processPhoneRows(["a", "b", "c", "d"]);
    expect(rows).toEqual([
      { ids: ["a", "b"], reversed: false },
      { ids: ["c", "d"], reversed: true },
    ]);
  });

  it("keeps a one-step flow in one row", () => {
    expect(processPhoneRows(["only"])).toEqual([{ ids: ["only"], reversed: false }]);
    expect(processPhoneRows([])).toEqual([]);
  });
});

describe("layoutProcessPhone: the odd chain snakes two steps per row", () => {
  const placement = place(13);
  const ids = Array.from({ length: 13 }, (_, index) => `s${index + 1}`);
  const rows = rowsOf(placement, ids);

  it("lays 13 steps out in 7 rows of two", () => {
    expect(rows.map((row) => row.ids.length)).toEqual([2, 2, 2, 2, 2, 2, 1]);
    // Every row really is above the next one, and the last step closes row 6.
    for (let index = 1; index < rows.length; index += 1) {
      expect(rows[index]!.top).toBeGreaterThan(rows[index - 1]!.top);
    }
    expect(rows[6]!.ids).toEqual(["s13"]);
  });

  it("reads even rows left to right and odd rows right to left", () => {
    // Row 0: s1 ◀ s2 read left to right.
    expect(rect(placement, "s1").x).toBeLessThan(rect(placement, "s2").x);
    // Row 1: s4 ◀ s3 read right to left, so s3 is the right-hand cell.
    expect(rect(placement, "s4").x).toBeLessThan(rect(placement, "s3").x);
    // Row 2 reads left to right again.
    expect(rect(placement, "s5").x).toBeLessThan(rect(placement, "s6").x);
  });

  it("drops each row-to-row transition straight down the column it just finished", () => {
    // s2 (right cell of row 0) sits above s3 (right cell of row 1).
    expect(rect(placement, "s2").x).toBe(rect(placement, "s3").x);
    expect(rect(placement, "s4").x).toBe(rect(placement, "s5").x);
    expect(rect(placement, "s6").x).toBe(rect(placement, "s7").x);
    for (const [index, id] of ["t2", "t4", "t6", "t8", "t10", "t12"].entries()) {
      const points = route(placement, id);
      const from = rect(placement, `s${2 * index + 2}`);
      const to = rect(placement, `s${2 * index + 3}`);
      // A straight vertical: leave the bottom of the source, arrive on the top
      // of the target, same x, nothing in between.
      expect(points).toEqual([
        { x: from.x + from.width / 2, y: from.y + from.height },
        { x: to.x + to.width / 2, y: to.y },
      ]);
    }
  });

  it("dips each in-row transition into the band under its row", () => {
    const points = route(placement, "t1");
    const from = rect(placement, "s1");
    const to = rect(placement, "s2");
    const below = rect(placement, "s3");
    expect(points).toHaveLength(4);
    expect(points[0]).toEqual({ x: from.x + from.width / 2, y: from.y + from.height });
    expect(points[3]).toEqual({ x: to.x + to.width / 2, y: to.y + to.height });
    // The horizontal run sits between its own row and the next one.
    expect(points[1]!.y).toBe(points[2]!.y);
    expect(points[1]!.y).toBeGreaterThan(from.y + from.height);
    expect(points[1]!.y).toBeLessThan(below.y);
    expect(points[1]!.x).toBe(points[0]!.x);
    expect(points[2]!.x).toBe(points[3]!.x);
  });

  it("keeps every box inside the frame it declares", () => {
    expect(placement.width).toBe(384);
    expect(placement.width).toBeLessThanOrEqual(390);
    for (const id of ids) {
      const box = rect(placement, id);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(placement.width);
      expect(box.y + box.height).toBeLessThanOrEqual(placement.height);
    }
  });

  it("is arithmetic, so it is deterministic", () => {
    const again = place(13);
    expect([...again.rects]).toEqual([...placement.rects]);
    expect([...again.routes]).toEqual([...placement.routes]);
  });
});

describe("layoutProcessPhone: the even chain closes on a full row", () => {
  it("places 4 steps in 2 reversed rows, last cell on the left", () => {
    const placement = place(4);
    const rows = rowsOf(placement, ["s1", "s2", "s3", "s4"]);
    expect(rows.map((row) => row.ids.length)).toEqual([2, 2]);
    expect(rect(placement, "s1").x).toBeLessThan(rect(placement, "s2").x);
    expect(rect(placement, "s4").x).toBeLessThan(rect(placement, "s3").x);
    expect(rect(placement, "s2").x).toBe(rect(placement, "s3").x);
    // A 4-step chain has no trailing single step: both rows are full.
    expect(rows[1]!.ids.sort()).toEqual(["s3", "s4"]);
  });
});

describe("layoutProcessPhone: labels find their own pocket", () => {
  const labelled = place(6, 390, { label: 41 });

  it("paints one label per labelled transition, on its own band", () => {
    for (const id of ["t1", "t2", "t3", "t4", "t5"]) {
      expect(labelled.labels.has(id)).toBe(true);
    }
    expect(labelled.labels.size).toBe(5);
  });

  it("keeps every label clear of every box and of every other label", () => {
    const boxes = [...labelled.rects.values()];
    const labels = [...labelled.labels.values()];
    for (const label of labels) {
      for (const box of boxes) expect({ clear: !overlaps(label, box), label }).toMatchObject({ clear: true });
      for (const other of labels) if (other !== label) expect(overlaps(label, other)).toBe(false);
      // Inside the frame the placement declares.
      expect(label.x).toBeGreaterThanOrEqual(0);
      expect(label.y).toBeGreaterThanOrEqual(0);
      expect(label.x + label.width).toBeLessThanOrEqual(labelled.width);
      expect(label.y + label.height).toBeLessThanOrEqual(labelled.height);
    }
  });

  it("puts the in-row label over the dip's horizontal run and the row-to-row label on its vertical", () => {
    const dip = route(labelled, "t1");
    const dipLabel = labelled.labels.get("t1")!;
    expect(dipLabel.x + dipLabel.width / 2).toBeCloseTo((dip[1]!.x + dip[2]!.x) / 2, 6);
    expect(dipLabel.y + dipLabel.height / 2).toBeCloseTo(dip[1]!.y, 6);
    const vertical = route(labelled, "t2");
    const verticalLabel = labelled.labels.get("t2")!;
    const bandTop = vertical[0]!.y;
    const bandBottom = vertical[1]!.y;
    // Centred on the shaft it names, inside the band, never on a box.
    expect(verticalLabel.x + verticalLabel.width / 2).toBeCloseTo(vertical[0]!.x, 6);
    expect(verticalLabel.y).toBeGreaterThanOrEqual(bandTop);
    expect(verticalLabel.y + verticalLabel.height).toBeLessThanOrEqual(bandBottom);
    // The chip masks its own shaft (`labelSurface` fill), so the shaft runs on.
    expect(verticalLabel.x).toBeLessThanOrEqual(vertical[0]!.x);
    expect(verticalLabel.x + verticalLabel.width).toBeGreaterThanOrEqual(vertical[0]!.x);
  });

  it("grows the band it needs instead of squeezing the label", () => {
    // A two-step flow has one row and one band under it, so what the frame keeps
    // below the row is that band plus the bottom inset.
    const below = (placement: ProcessPhonePlacement): number => {
      const box = rect(placement, "s1");
      return placement.height - (box.y + box.height);
    };
    const plain = place(2);
    const tall = place(2, 390, { label: 41, labelHeight: 60 });
    // The least usable band: a transition, its arrowhead and its clearance.
    expect(below(plain)).toBeGreaterThanOrEqual(48);
    // The dip needs its lead, the whole label and its clearance under it: the
    // band keeps growing past the minimum by exactly that shortfall.
    expect(below(tall) - below(plain)).toBeGreaterThanOrEqual(60 + 8 + 4 - 48);
    const label = tall.labels.get("t1")!;
    expect(label.y).toBeGreaterThanOrEqual(rect(tall, "s1").y + rect(tall, "s1").height);
    expect(label.y + label.height).toBeLessThanOrEqual(tall.height);
  });

  it("refuses a label wider than the frame instead of clipping it", () => {
    const { order, steps, edges } = chain(2, { label: 500 });
    expect(layoutProcessPhone({ order, steps, edges, targetWidth: 390 })).toBeUndefined();
  });
});

describe("layoutProcessPhone: what it refuses", () => {
  it("refuses a flow whose steps are not all measured", () => {
    const { order, steps, edges } = chain(3);
    const input: ProcessPhoneInput = { order, steps: steps.slice(0, 2), edges, targetWidth: 390 };
    expect(layoutProcessPhone(input)).toBeUndefined();
  });

  it("refuses a chain with a missing transition", () => {
    const { order, steps, edges } = chain(3);
    expect(layoutProcessPhone({ order, steps, edges: [edges[0]!], targetWidth: 390 })).toBeUndefined();
  });

  it("refuses a branch or a merge: every transition of the flow must be the chain's", () => {
    const { order, steps, edges } = chain(3);
    const branch: ProcessPhoneEdge = { id: "b1", from: "s2", to: "s3" };
    expect(layoutProcessPhone({ order, steps, edges: [...edges, branch], targetWidth: 390 })).toBeUndefined();
  });

  it("refuses a cycle, which has no source to start from", () => {
    const { steps } = chain(3);
    const cycle: ProcessPhoneEdge[] = [
      { id: "c1", from: "s1", to: "s2" },
      { id: "c2", from: "s2", to: "s3" },
      { id: "c3", from: "s3", to: "s1" },
    ];
    expect(layoutProcessPhone({ order: ["s1", "s2", "s3"], steps, edges: cycle, targetWidth: 390 }))
      .toBeUndefined();
  });

  it("refuses an empty flow", () => {
    expect(layoutProcessPhone({ order: [], steps: [], edges: [], targetWidth: 390 })).toBeUndefined();
  });
});

describe("processPhoneReadableScale: the camera the drawing needs", () => {
  it("asks for just enough scale to lift the smallest painted text to the floor", () => {
    expect(PROCESS_PHONE_TEXT_FLOOR_CSS_PX).toBe(10);
    expect(PROCESS_PHONE_MIN_PAINTED_TEXT_PX).toBe(11);
    // 11 world px (the step-number badge) needs 10 CSS px, i.e. 10/11.
    expect(processPhoneReadableScale()).toBeCloseTo(10 / 11, 9);
    expect(processPhoneReadableScale(20)).toBe(0.5);
    expect(processPhoneReadableScale(0)).toBe(1);
  });
});
