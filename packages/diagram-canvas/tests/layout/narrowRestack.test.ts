import { entityRef, type EntityRef, type LayoutGrid } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import {
  narrowRestackGridForPhone,
  sortNarrowStackByAdjacency,
} from "../../src/layout/compose.js";

const fed = entityRef("federation");
const projet = entityRef("projet");
const voies = entityRef("voies");
const service = entityRef("service");

describe("narrow single-column restack (defect A F1)", () => {
  it("re-solves a multi-column root grid single-column, one band per entity", () => {
    const grid: LayoutGrid = {
      stage_columns: ["c0", "c1"],
      transverse_bands: [
        { id: "b0", items: [fed, projet] },
        { id: "b1", items: [voies, service] },
      ],
      cells: {
        [fed]: { column: "c0" },
        [projet]: { column: "c1" },
        [voies]: { column: "c0" },
        [service]: { column: "c1" },
      },
    };
    const restacked = narrowRestackGridForPhone(grid, [fed, projet, voies, service]);
    expect(restacked.stage_columns).toEqual(["c0"]);
    // Reading order of the authored grid: column c0 (fed, voies) before column
    // c1 (projet, service), the band order kept inside a column.
    expect(restacked.transverse_bands.map((band) => band.items)).toEqual([[fed], [voies], [projet], [service]]);
    for (const entity of [fed, projet, voies, service]) {
      expect(restacked.cells?.[entity]).toEqual({ column: "c0" });
    }
  });

  it("keeps peripheral items and drops stale from_band references", () => {
    const grid: LayoutGrid = {
      stage_columns: ["c0", "c1"],
      transverse_bands: [{ id: "b0", items: [fed] }],
      peripheral_columns: [{ id: "legend", side: "end", items: [service], from_band: "b0" }],
      cells: { [fed]: { column: "c0" } },
    };
    const restacked = narrowRestackGridForPhone(grid, [fed]);
    expect(restacked.peripheral_columns).toEqual([{ id: "legend", side: "end", items: [service] }]);
  });

  it("leaves single-column grids and empty orders untouched", () => {
    const single: LayoutGrid = {
      stage_columns: ["c0"],
      transverse_bands: [{ id: "b0", items: [fed] }],
    };
    expect(narrowRestackGridForPhone(single, [fed])).toBe(single);
    const multi: LayoutGrid = {
      stage_columns: ["c0", "c1"],
      transverse_bands: [{ id: "b0", items: [fed] }],
    };
    expect(narrowRestackGridForPhone(multi, [])).toBe(multi);
  });
});

describe("narrow stack adjacency order (defect A F1)", () => {
  // grants-dossier link weights: federation<->voies x3, projet<->voies x2,
  // voies<->service x2.
  const weights = new Map<string, number>([
    ["federation|voies", 3],
    ["projet|voies", 2],
    ["service|voies", 2],
  ]);
  const weightOf = (left: EntityRef, right: EntityRef): number => {
    const short = (ref: EntityRef): string => ref.replace(/^entity:/, "");
    const key = short(left) < short(right) ? `${short(left)}|${short(right)}` : `${short(right)}|${short(left)}`;
    return weights.get(key) ?? 0;
  };

  it("keeps linked zones adjacent so every route stays a gutter hop", () => {
    const order = sortNarrowStackByAdjacency([fed, projet, voies, service], weightOf);
    const position = new Map(order.map((entity, index) => [entity, index] as const));
    // Every linked pair is at most two bands apart (at most one crossed zone).
    expect(Math.abs(position.get(fed)! - position.get(voies)!)).toBeLessThanOrEqual(2);
    expect(Math.abs(position.get(projet)! - position.get(voies)!)).toBeLessThanOrEqual(2);
    expect(Math.abs(position.get(voies)! - position.get(service)!)).toBeLessThanOrEqual(2);
  });

  it("is deterministic and keeps authored order without links", () => {
    const first = sortNarrowStackByAdjacency([fed, projet, voies], () => 0);
    const second = sortNarrowStackByAdjacency([fed, projet, voies], () => 0);
    expect(first).toEqual([fed, projet, voies]);
    expect(second).toEqual(first);
  });
});
