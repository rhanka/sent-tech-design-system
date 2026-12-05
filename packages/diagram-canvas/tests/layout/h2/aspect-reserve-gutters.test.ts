import { entityRef, occurrenceRef, type DsLayoutHintsV2, type LayoutCellAlign } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { layoutMeasured, type LayoutResult } from "../../../src/index.js";
import { buildGenericScene, type H2ReferenceScene } from "./fixtures/referenceSet.js";

/**
 * Aspect reserve must never land inside a zone frame.
 *
 * Synthetic scene: root `stage-columns` grid, columns c1 c2 c3; north band holds
 * one zone per column (za: 3 stacked cards, zb: 4, zc: 2); south band holds one
 * zone zd (2 cards in a row) spanning c1..c3. No links.
 *
 * The expected widths are derived from the scene's own measured card geometry
 * (content + 2 x inset) rather than hardcoded, so the invariant survives an
 * anatomy change while still pinning the defect the test guards.
 */
const INSET = 16;

type Variant = {
  readonly id: string;
  readonly aspect: "free" | "16:9";
  readonly justify?: LayoutCellAlign;
};

const VARIANTS: readonly Variant[] = [
  { id: "free auto", aspect: "free" },
  { id: "free center", aspect: "free", justify: "center" },
  { id: "16:9 auto", aspect: "16:9" },
  { id: "16:9 center", aspect: "16:9", justify: "center" },
];

function hintsOf(variant: Variant): DsLayoutHintsV2 {
  const cell = variant.justify === undefined ? {} : { justify: variant.justify };
  return {
    vocabulary: "ds-layout-hints@2",
    mode: "stage-columns",
    grids: {
      root: {
        stage_columns: ["c1", "c2", "c3"],
        transverse_bands: [
          { id: "north", items: [entityRef("za"), entityRef("zb"), entityRef("zc")] },
          { id: "south", items: [entityRef("zd")] },
        ],
        cells: {
          [entityRef("za")]: { column: "c1", ...cell },
          [entityRef("zb")]: { column: "c2", ...cell },
          [entityRef("zc")]: { column: "c3", ...cell },
          [entityRef("zd")]: { column: "c1", to_column: "c3", ...cell },
        },
      },
    },
    stacks: {
      [entityRef("za")]: { axis: "column" },
      [entityRef("zb")]: { axis: "column" },
      [entityRef("zc")]: { axis: "column" },
      [entityRef("zd")]: { axis: "row" },
    },
    aspect: variant.aspect,
  };
}

const ZC_LONG_HEADER =
  "Zone C with a header far too long to ever fit on a single line inside one narrow column";

function buildScene(variant: Variant, zcTitle = "Zone C"): H2ReferenceScene {
  return buildGenericScene({
    id: `aspect-reserve-${variant.id.replaceAll(/[^a-z0-9]+/gi, "-")}`,
    carries: ["REQ-R7-22"],
    hintsV2: hintsOf(variant),
    entities: [
      { id: "za", container: true, title: "Zone A" },
      { id: "za1", parent: "za", title: "A1" },
      { id: "za2", parent: "za", title: "A2" },
      { id: "za3", parent: "za", title: "A3" },
      { id: "zb", container: true, title: "Zone B" },
      { id: "zb1", parent: "zb", title: "B1" },
      { id: "zb2", parent: "zb", title: "B2" },
      { id: "zb3", parent: "zb", title: "B3" },
      { id: "zb4", parent: "zb", title: "B4" },
      { id: "zc", container: true, title: zcTitle },
      { id: "zc1", parent: "zc", title: "C1" },
      { id: "zc2", parent: "zc", title: "C2" },
      { id: "zd", container: true, title: "Zone D" },
      { id: "zd1", parent: "zd", title: "D1" },
      { id: "zd2", parent: "zd", title: "D2" },
    ],
    relations: [],
  });
}

type LaidOut = Extract<LayoutResult, { status: "laid-out" }>;

function laidOut(variant: Variant, zcTitle?: string): LaidOut {
  const scene = buildScene(variant, zcTitle);
  const res = layoutMeasured(scene.document, {
    registry: scene.registry,
    bindings: scene.bindings,
    presentation: scene.presentation,
    measureLines: scene.measureLines,
    measureText: () => ({ width: 80, height: 20 }),
    targetWidth: 1440,
    hints: scene.hints,
  });
  expect(res.status, variant.id).toBe("laid-out");
  if (res.status !== "laid-out") throw new Error(`refused ${variant.id}: ${JSON.stringify(res.refusals)}`);
  return res;
}

function rootOf(res: LaidOut) {
  const root = res.composition?.grids["root"];
  if (root === undefined) throw new Error("no root grid in composition report");
  return root;
}

function columnWidths(res: LaidOut): Record<string, number> {
  return Object.fromEntries(rootOf(res).columns.map((col) => [col.id, col.size]));
}

function boxWidth(res: LaidOut, id: string): number {
  const cell = rootOf(res).cells.find((entry) => entry.entity === entityRef(id));
  if (cell === undefined) throw new Error(`no cell for ${id}`);
  return cell.boxRect.width;
}

/**
 * Width a zone must have: the horizontal extent of its own painted children,
 * plus one inset on each side. This is the invariant the defect violated — a
 * zone was as wide as its column or its span instead of its content.
 */
function contentWidth(res: LaidOut, children: readonly string[]): number {
  const boxes = children.map((id) => cardGeometry(res, id));
  const left = Math.min(...boxes.map((box) => box.x));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  return right - left + 2 * INSET;
}

const CHILDREN: Readonly<Record<string, readonly string[]>> = {
  za: ["za1", "za2", "za3"],
  zb: ["zb1", "zb2", "zb3", "zb4"],
  zc: ["zc1", "zc2"],
  zd: ["zd1", "zd2"],
};

function cardGeometry(res: LaidOut, id: string) {
  const entry = Object.entries(res.view.entityOccurrences)
    .find(([key]) => key.endsWith(`.${id}`));
  if (entry === undefined) throw new Error(`no occurrence for ${id}`);
  return entry[1].geometry;
}

describe("aspect reserve lives in gutters and the scene margin, never in column width", () => {
  for (const variant of VARIANTS) {
    it(`keeps every zone at its content width (${variant.id})`, () => {
      const res = laidOut(variant);

      for (const zone of ["za", "zb", "zc", "zd"] as const) {
        expect(boxWidth(res, zone), `${variant.id} ${zone}`).toBe(contentWidth(res, CHILDREN[zone]!));
      }
    });

    it(`keeps each column at its one-card content width (${variant.id})`, () => {
      const res = laidOut(variant);
      const widths = columnWidths(res);
      const oneCard = contentWidth(res, CHILDREN["za"]!);

      expect(widths["c1"], `${variant.id} c1`).toBe(oneCard);
      expect(widths["c2"], `${variant.id} c2`).toBe(oneCard);
      expect(widths["c3"], `${variant.id} c3`).toBe(oneCard);
    });
  }

  it("pays no reserve when the target aspect is unreachable", () => {
    const free = laidOut(VARIANTS[0]!);
    const sixteenNine = laidOut(VARIANTS[2]!);
    const freeRoot = rootOf(free);
    const sixteenNineRoot = rootOf(sixteenNine);

    // The slack would need more than the gutter cap, so the format is a miss.
    expect(sixteenNine.warnings.map((w) => w.code)).toContain("aspect-unreached");
    // No void is bought for a format we do not get: the scene stays natural.
    expect(sixteenNineRoot.width).toBe(freeRoot.width);
    expect(sixteenNine.fit.width).toBe(free.fit.width);
    expect(sixteenNineRoot.columns.some((col) => col.id === "__aspect_reserve__")).toBe(false);
  });

  it("defaults a multi-column zone to its content width, not its span", () => {
    const res = laidOut(VARIANTS[0]!);
    const span = rootOf(res).cells.find((entry) => entry.entity === entityRef("zd"))!.slotRect.width;
    // zd spans c1..c3 and is narrower than its slot: it is centred, not stretched.
    expect(span).toBeGreaterThan(contentWidth(res, CHILDREN["zd"]!));
    expect(boxWidth(res, "zd")).toBe(contentWidth(res, CHILDREN["zd"]!));
  });

  it("wraps an over-wide zone header instead of widening the column", () => {
    const plain = laidOut(VARIANTS[0]!);
    const longHeader = laidOut(VARIANTS[0]!, ZC_LONG_HEADER);

    expect(rootOf(longHeader).width).toBe(rootOf(plain).width);
    expect(columnWidths(longHeader)).toEqual(columnWidths(plain));
  });
});
