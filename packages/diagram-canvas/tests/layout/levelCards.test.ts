import { entityRef, occurrenceRef, type DsLayoutHintsV2 } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { layoutMeasured, type LayoutOptions } from "../../src/index.js";
import { buildGenericScene } from "./h2/fixtures/referenceSet.js";

const bands = [{ id: "b1", items: [entityRef("zone"), entityRef("side")] }, { id: "b2", items: [entityRef("below")] }];
const at = (column: string) => ({ column });
const grids = {
  "named columns": { stage_columns: ["s1", "s2"], transverse_bands: bands,
    cells: { [entityRef("zone")]: at("s1"), [entityRef("side")]: at("s2"), [entityRef("below")]: at("s1") } },
  "rows only": { transverse_bands: bands },
};

function tops(grid: (typeof grids)[keyof typeof grids] | undefined, options: Partial<LayoutOptions>, folded = false) {
  const hintsV2 = { vocabulary: "ds-layout-hints@2", mode: "stage-columns", grids: { root: grid ?? grids["rows only"] } } as DsLayoutHintsV2;
  const scene = buildGenericScene({
    id: "level-cards", carries: [], hintsV2, relations: [],
    entities: [
      { id: "zone", container: true, title: "Zone" }, { id: "inside", parent: "zone", title: "Inside" },
      { id: "side", title: "Side" }, { id: "below", title: "Below" },
    ],
  });
  const result = layoutMeasured(scene.document, {
    registry: scene.registry, bindings: scene.bindings, presentation: scene.presentation, measureLines: scene.measureLines,
    measureText: () => ({ width: 80, height: 20 }), targetWidth: 1440, packOrientation: "rows",
    collapsed: folded ? [occurrenceRef("e.zone")] : [], hints: grid ? scene.hints : { rootOrder: [entityRef("zone"), entityRef("side"), entityRef("below")] }, ...options,
  });
  if (result.status !== "laid-out") throw new Error(JSON.stringify(result.refusals));
  const top = (id: string) => result.view.entityOccurrences[occurrenceRef(`e.${id}`)]!.geometry.y;
  return { zone: top("zone"), side: top("side"), ...(folded ? {} : { inside: top("inside") }) };
}

describe("levelCards", () => {
  for (const [name, grid] of [...Object.entries(grids), ["automatic packing", undefined] as const]) {
    it(`${name}: a card beside an open zone starts level with the card inside it`, () => {
      const level = tops(grid, { levelCards: true });
      expect(level.side).toBeCloseTo(level.inside!, 1);
      expect(level.side).toBeGreaterThan(level.zone);
    });
    it(`${name}: a card beside a folded zone keeps the top of the row`, () => {
      const level = tops(grid, { levelCards: true }, true);
      expect(level.side).toBeCloseTo(level.zone, 1);
    });
  }
  it("is off by default", () => {
    const top = tops(undefined, {});
    expect(top.side).toBeCloseTo(top.zone, 1);
  });
});
