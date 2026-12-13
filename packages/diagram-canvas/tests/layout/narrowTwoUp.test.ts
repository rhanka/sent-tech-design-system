/**
 * hf-narrow r6 (owner 12/12, 9:16): two entities per row on a phone.
 *
 * The arithmetic is the contract the hosts and the engine share: what a pair
 * spends, at which paint scale a pair keeps the card body at the readability
 * floor, and which gutter the engine actually charges between the two cards.
 * The pair rings are asserted here as geometry; the engine keeps the pair only
 * when its own drawing fits the column it routes on, which this file pins with
 * the budget assertions below.
 */
import { CARD_GEOMETRY, CARD_GEOMETRY_V2 } from "../../src/presentation/diagramCardModel.js";
import { describe, expect, it } from "vitest";
import { DEFAULT_MIN_READABLE_SCALE, FIT_PAINT_INSET } from "../../src/camera.js";
import { entityRef, type LayoutGrid } from "@sentropic/diagram-core";
import {
  NARROW_CARD_BODY_PX,
  NARROW_COMPACT_CARD_WIDTH,
  NARROW_PAIR_GUTTER,
  NARROW_PAIR_MIN_CARD_WIDTH,
  NARROW_ROUTE_GUTTERS,
  NARROW_SMALLEST_TEXT_PX,
  NARROW_TEXT_FLOOR_CSS_PX,
  narrowCardGutter,
  narrowCardWidth,
  narrowDesignColumn,
  narrowPairBudget,
  narrowPairDisplayScale,
  narrowPairEnabled,
  narrowPairFits,
  narrowPairPlan,
  narrowPairRows,
  narrowPaintedTextScale,
  narrowReadableScale,
  withNarrowCompactCards,
} from "../../src/layout/narrowTwoUp.js";
import { narrowPairZoneGrid, narrowRestackGridForPhone } from "../../src/layout/compose.js";

const TOKEN_GUTTER = 96;

describe("phone pair arithmetic (owner 12/12, 9:16)", () => {
  it("keeps the card body at the 10 CSS px floor, never under the engine floor", () => {
    expect(NARROW_TEXT_FLOOR_CSS_PX).toBe(10);
    expect(NARROW_CARD_BODY_PX).toBe(CARD_GEOMETRY.body.size);
    expect(narrowReadableScale()).toBeCloseTo(10 / 24, 10);
    expect(narrowReadableScale(24)).toBeGreaterThan(DEFAULT_MIN_READABLE_SCALE);
    expect(narrowReadableScale(1000)).toBe(DEFAULT_MIN_READABLE_SCALE);
    expect(narrowReadableScale(0)).toBe(1);
  });

  it("prices one row of two compact cards, and refuses the authored card width", () => {
    const budget = narrowPairBudget(360);
    expect(budget).toBeCloseTo((360 - 2 * FIT_PAINT_INSET) / (10 / 24), 6);
    expect(narrowPairFits(NARROW_COMPACT_CARD_WIDTH, budget, NARROW_PAIR_GUTTER)).toBe(true);
    expect(narrowPairFits(CARD_GEOMETRY.width, budget, NARROW_PAIR_GUTTER)).toBe(false);
  });

  it("packs two per row in reading order, row-major, wrapping the odd one", () => {
    const widths = [352, 352, 352];
    expect(narrowPairRows(widths, 800, () => TOKEN_GUTTER)).toEqual([[0, 1], [2]]);
    const single = narrowPairRows([352], 800, () => TOKEN_GUTTER);
    expect(single).toEqual([[0]]);
    const concatenated = narrowPairRows([100, 500, 100, 100], 300, () => 16).flat();
    expect(concatenated).toEqual([0, 1, 2, 3]);
  });

  it("keeps the authored anatomy width capped at the compact one", () => {
    expect(narrowCardWidth(undefined)).toBe(NARROW_COMPACT_CARD_WIDTH);
    expect(narrowCardWidth("v1")).toBe(NARROW_COMPACT_CARD_WIDTH);
    expect(narrowCardWidth("v2")).toBe(CARD_GEOMETRY_V2.width);
  });

  it("reads the card gutter the engine charges, hints first", () => {
    expect(narrowCardGutter({ cardGapX: 48 }, { rowGapInline: 96 })).toBe(48);
    expect(narrowCardGutter(undefined, { cardGapX: 24, rowGapInline: 96 })).toBe(24);
    expect(narrowCardGutter(undefined, { rowGapInline: 96 })).toBe(96);
    expect(narrowCardGutter(undefined, { gapMin: 72 })).toBe(72);
    expect(narrowCardGutter(undefined, undefined)).toBe(NARROW_PAIR_GUTTER);
  });
});

describe("phone pair design column (two cards inside the frame)", () => {
  it("derives the column the restack budgets its routes on", () => {
    expect(narrowDesignColumn(360, 0.5)).toBeCloseTo((360 - 2 * FIT_PAINT_INSET) / 0.5 - NARROW_ROUTE_GUTTERS, 6);
    expect(narrowDesignColumn(360, 0)).toBe(narrowDesignColumn(360, 1));
    expect(narrowDesignColumn(360, Number.NaN)).toBe(narrowDesignColumn(360, 1));
  });

  it("designs the row exactly on the engine budget with the authored 96 px gutter", () => {
    const scale = narrowPairDisplayScale(390, TOKEN_GUTTER);
    expect(scale).toBeCloseTo((390 - 2 * FIT_PAINT_INSET) / (2 * NARROW_COMPACT_CARD_WIDTH + TOKEN_GUTTER + NARROW_ROUTE_GUTTERS), 10);
    expect(narrowDesignColumn(390, scale)).toBeCloseTo(2 * NARROW_COMPACT_CARD_WIDTH + TOKEN_GUTTER, 6);
    expect(narrowPairEnabled(390, scale, TOKEN_GUTTER)).toBe(true);
  });

  it("refuses a pair whose paint scale is under the readability floor", () => {
    const tiny = narrowPairDisplayScale(320, TOKEN_GUTTER);
    expect(narrowReadableScale() * NARROW_COMPACT_CARD_WIDTH).toBeGreaterThan(0);
    expect(narrowPairEnabled(320, tiny, TOKEN_GUTTER)).toBe(false);
  });

  it("refuses the pair at the pre-r6 display cap: the column is narrower than the row", () => {
    // The r5 regression: pairing at the 0.62 camera cap routes the graph past
    // the frame (connectors at world x = -1027 and 1568 on this branch).
    expect(narrowPairEnabled(390, 0.62, TOKEN_GUTTER)).toBe(false);
    expect(narrowPairEnabled(390, narrowPairDisplayScale(390, TOKEN_GUTTER), TOKEN_GUTTER)).toBe(true);
  });

  it("paints every card of a phone presentation compact, and nothing else", () => {
    const presentation = {
      entities: {
        "occurrence:e.card": { form: "card", anatomy: "v1" as const, text: { title: "c" } },
        "occurrence:e.compact": { form: "card", anatomy: "v2" as const, text: { title: "d" } },
        "occurrence:e.zone": { form: "container", anatomy: "v1" as const, text: { title: "z" } },
      },
    };
    const compact = withNarrowCompactCards(presentation);
    expect(compact.entities["occurrence:e.card"]!.anatomy).toBe("v2");
    expect(compact.entities["occurrence:e.compact"]).toBe(presentation.entities["occurrence:e.compact"]);
    expect(compact.entities["occurrence:e.zone"]).toBe(presentation.entities["occurrence:e.zone"]);
    // Nothing to change: the input is returned as is, so a wide frame keeps
    // referential equality (and its byte-identical layout).
    const already = { entities: { "occurrence:e.zone": presentation.entities["occurrence:e.zone"]! } };
    expect(withNarrowCompactCards(already)).toBe(already);
  });
});

describe("phone pair grids (row-major, authored order preserved)", () => {
  const first = entityRef("first");
  const second = entityRef("second");
  const third = entityRef("third");

  it("puts a two-entity row on both derived columns and a lone entity on the left", () => {
    const grid = narrowPairZoneGrid([[first, second], [third]]);
    expect(grid.stage_columns).toEqual(["c0", "c1"]);
    expect(grid.transverse_bands?.map((band) => band.items)).toEqual([[first, second], [third]]);
    expect(grid.cells?.[first]).toEqual({ column: "c0" });
    expect(grid.cells?.[second]).toEqual({ column: "c1" });
    expect(grid.cells?.[third]).toEqual({ column: "c0" });
  });

  it("restacks a root grid on the pair columns when rows are given", () => {
    const grid: LayoutGrid = {
      stage_columns: ["a", "b"],
      transverse_bands: [{ id: "b0", items: [first, second] }],
      cells: { [first]: { column: "a" }, [second]: { column: "b" } },
    };
    const paired = narrowRestackGridForPhone(grid, [first, second, third], [[first, second], [third]]);
    expect(paired.stage_columns).toEqual(["c0", "c1"]);
    expect(paired.transverse_bands?.map((band) => band.items)).toEqual([[first, second], [third]]);
    expect(paired.cells?.[third]).toEqual({ column: "c0" });
    // Without rows the historical one-per-band restack is untouched.
    const single = narrowRestackGridForPhone(grid, [first, second, third]);
    expect(single.stage_columns).toEqual(["a"]);
    expect(single.transverse_bands?.map((band) => band.items)).toEqual([[first], [second], [third]]);
  });
});

describe("phone pair plan (design §1–§2: corridors priced before the cards)", () => {
  it("prices the smallest painted card text, not the body", () => {
    expect(NARROW_SMALLEST_TEXT_PX).toBe(Math.min(CARD_GEOMETRY.kicker.size, CARD_GEOMETRY.body.size));
    expect(narrowPaintedTextScale()).toBeCloseTo(10 / 22, 10);
    // The design refuses a zoom of 0.30 as a readability answer.
    expect(narrowPaintedTextScale(10, 100)).toBe(DEFAULT_MIN_READABLE_SCALE);
  });

  it("fits two measured columns plus their corridor at 390 px", () => {
    const plan = narrowPairPlan({ targetWidth: 390, contentInset: 16, centerDemand: 5 });
    expect(plan.scale).toBeCloseTo(10 / 22, 10);
    expect(plan.budget).toBeCloseTo((390 - 2 * FIT_PAINT_INSET) / (10 / 22), 6);
    // 5 concurrent centre links + 1 spare track = 150 world px.
    expect(plan.tracks).toBe(6);
    expect(plan.gutter).toBe(150);
    expect(plan.leftReserve).toBe(0);
    expect(plan.rightReserve).toBe(0);
    expect(plan.cardWidth).toBe(304);
    expect(plan.column).toBe(304 + 32);
    expect(plan.rowWidth).toBe(2 * 336 + 150);
    expect(plan.rowWidth).toBeLessThanOrEqual(plan.budget);
    expect(plan.accepted).toBe(true);
  });

  it("snaps the card down to a wrapping-stable step and narrows with the frame", () => {
    const wide = narrowPairPlan({ targetWidth: 390, contentInset: 16, centerDemand: 5 });
    const narrow = narrowPairPlan({ targetWidth: 360, contentInset: 16, centerDemand: 5 });
    expect(narrow.cardWidth).toBeLessThan(wide.cardWidth);
    expect(narrow.cardWidth % 16).toBe(0);
    expect(narrow.rowWidth).toBeLessThanOrEqual(narrow.budget);
    expect(narrow.accepted).toBe(true);
  });

  it("refuses a pair whose measured card would stop being a card", () => {
    const plan = narrowPairPlan({ targetWidth: 310, contentInset: 16, centerDemand: 5 });
    expect(plan.cardWidth).toBeLessThan(NARROW_PAIR_MIN_CARD_WIDTH);
    expect(plan.accepted).toBe(false);
  });

  it("carries the side demand in the centre gutter, never outside the row", () => {
    // Two lanes cost 30 + 30 world px as two corridors, 54 as one: the row keeps
    // one centre corridor and reserves nothing beside the columns.
    const plan = narrowPairPlan({ targetWidth: 390, contentInset: 16, centerDemand: 0, leftDemand: 1 });
    expect(plan.tracks).toBe(2);
    expect(plan.gutter).toBe(54);
    expect(plan.leftReserve).toBe(0);
    expect(plan.rightReserve).toBe(0);
    expect(plan.rowWidth).toBe(2 * plan.column + plan.gutter);
  });
});
