import {
  canonicalise,
  entityRef,
  occurrenceRef,
  type DsLayoutHintsV2,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import {
  cornerLegendNeedsReanchor,
  createLayoutCache,
  legendCornerCandidates,
  legendIconGeometry,
  legendIconRect,
  legendIconSize,
  LINK_LEGEND_GAP,
  linkLegendBoxStyle,
  layoutMeasured,
  measureSceneLinkLegend,
  placeSceneLinkLegend,
  placeLegendInCorner,
  rectsIntersect,
  resolveLegendCorner,
  type LayoutOptions,
  type LayoutResult,
  type Rect,
} from "../../src/index.js";
import { resolveScene } from "../../src/presentation/diagramSceneModel.js";
import { buildExampleA, buildGenericScene, type H2ReferenceScene } from "../layout/h2/fixtures/referenceSet.js";

const TOL = 1 / 64;

function baseOptionsOf(scene: H2ReferenceScene, extra?: Partial<LayoutOptions>): LayoutOptions {
  return {
    registry: scene.registry,
    bindings: scene.bindings,
    presentation: scene.presentation,
    measureLines: scene.measureLines,
    measureText: () => ({ width: 80, height: 20 }),
    targetWidth: 1440,
    hints: scene.hints,
    ...extra,
  };
}

function mustLayOut(res: LayoutResult, label: string): Extract<LayoutResult, { status: "laid-out" }> {
  expect(res.status, label).toBe("laid-out");
  if (res.status !== "laid-out") throw new Error(`refused ${label}: ${JSON.stringify(res.refusals)}`);
  return res;
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width - 1e-4 && b.x < a.x + a.width - 1e-4 && a.y < b.y + b.height - 1e-4 && b.y < a.y + a.height - 1e-4;
}

/** Content bounds of a laid-out result, before any legend is added. */
function contentBoundsOf(res: Extract<LayoutResult, { status: "laid-out" }>): Rect {
  const rects = Object.values(res.view.entityOccurrences).map((occ) => occ.geometry);
  for (const box of Object.values(res.labelBoxes ?? {})) rects.push(box);
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * Owner rule (18/11 + 02/12): ONE legend per diagram, in a CORNER of the figure
 * (top-right, bottom-right, bottom-left, optionally top-left), never between two
 * significant components (never inside the drawing nor in a gutter), and
 * OPTIONAL — off unless the view asks for it.
 */
describe("single corner legend slot (owner rule: one legend, in a corner, optional)", () => {
  it("draws no legend at all by default, and none for legend: 'none'", () => {
    const example = buildExampleA();
    const hints = { ...example.hints, composition: { ...example.hints.composition!, legend: "host" as const } };
    const exA = { ...example, hints };
    const off = mustLayOut(layoutMeasured(exA.document, baseOptionsOf(exA)), "default-off");
    expect(off.linkLegend).toBeUndefined();
    expect(off.legend).toBeUndefined();
    expect(off.legendResolved).toBe(true);

    const explicitNone = mustLayOut(
      layoutMeasured(exA.document, baseOptionsOf(exA, { legend: "none" })),
      "legend-none",
    );
    expect(explicitNone.linkLegend).toBeUndefined();

    // resolveScene keeps the single slot off as well: no automatic legend when
    // the view does not ask for one.
    const resolved = resolveScene(off, {
      document: exA.document,
      presentation: exA.presentation,
      measureLines: exA.measureLines,
      hints,
    });
    expect(resolved.legend).toBeUndefined();
    expect(resolved.linkLegend).toBeUndefined();
    expect(resolved.processLegend).toBeUndefined();
  });

  it("places the one legend outside the figure in the requested corner, never between two components", () => {
    const exA = buildExampleA();
    const hints = { ...exA.hints, composition: { ...exA.hints.composition!, legend: "host" as const } };

    for (const corner of ["top-right", "bottom-right", "bottom-left", "top-left"] as const) {
      const res = mustLayOut(layoutMeasured(exA.document, baseOptionsOf(exA, { hints, legend: corner })), corner);
      const content = contentBoundsOf(res);
      const legend = resolveScene(res, { document: exA.document, presentation: exA.presentation,
        measureLines: exA.measureLines, legend: corner }).legend!;
      expect(legend, corner).toBeDefined();
      expect(legend.anchor, corner).toBe(corner);

      // Align horizontally with the drawing and stay beyond its top or bottom.
      if (corner.endsWith("right")) {
        expect(legend.rect.x + legend.rect.width, corner).toBeGreaterThanOrEqual(content.x + content.width - TOL);
      } else {
        expect(legend.rect.x, corner).toBeLessThanOrEqual(content.x + TOL);
      }
      if (corner.startsWith("top")) {
        expect(legend.rect.y + legend.rect.height, corner).toBeLessThanOrEqual(content.y - LINK_LEGEND_GAP + TOL);
      } else {
        expect(legend.rect.y, corner).toBeGreaterThanOrEqual(content.y + content.height + LINK_LEGEND_GAP - TOL);
      }

      // Never over a card or a zone, and never over a placed edge label.
      for (const occ of Object.values(res.view.entityOccurrences)) {
        expect(rectsOverlap(legend.rect, occ.geometry), `${corner}:${String(occ.id)}`).toBe(false);
      }
      for (const [id, box] of Object.entries(res.labelBoxes ?? {})) {
        expect(rectsOverlap(legend.rect, box), `${corner}:${id}`).toBe(false);
      }
    }

    // The default corner is top-right and the absolute coordinates respect it.
    const content = { x: 100, y: 50, width: 800, height: 400 };
    const defaultCorner = placeLegendInCorner({ width: 160, height: 120 }, content);
    expect(defaultCorner).toEqual({
      x: content.x + content.width - 160,
      y: content.y - LINK_LEGEND_GAP - 120,
    });
  });

  it("resolves the option to a corner (absent and 'none' are off, old edge anchors map to the top-right corner)", () => {
    expect(resolveLegendCorner(undefined)).toBeUndefined();
    expect(resolveLegendCorner("none")).toBeUndefined();
    expect(resolveLegendCorner("top-right")).toBe("top-right");
    expect(resolveLegendCorner("bottom-left")).toBe("bottom-left");
    // Deprecated edge-strip anchors never come back as interior placements.
    expect(resolveLegendCorner("right")).toBe("top-right");
    expect(resolveLegendCorner("auto")).toBe("top-right");
    expect(resolveLegendCorner("free-cell")).toBe("top-right");
    expect(resolveLegendCorner("bottom")).toBe("top-right");
  });

  it("keeps every corner candidate outside the drawing and re-anchors a box that lands in an interior gutter", () => {
    const content = { x: 100, y: 50, width: 800, height: 400 };
    const candidates = legendCornerCandidates({ width: 160, height: 120 }, content);
    expect(candidates.map((c) => c.corner)).toEqual(["top-right", "bottom-right", "bottom-left", "top-left"]);
    for (const candidate of candidates) {
      expect(rectsIntersect(candidate, content), candidate.corner).toBe(false);
      expect(cornerLegendNeedsReanchor(candidate, candidate.corner, content), candidate.corner).toBe(false);
    }
    // A box sitting between two components (inside `content`) is flagged for
    // re-anchoring on its corner edge.
    const gutter = { x: 400, y: 200, width: 160, height: 120 };
    expect(cornerLegendNeedsReanchor(gutter, "top-right", content)).toBe(true);
    const panel = measureSceneLinkLegend({ edges: [{}, { strokeStyle: "dashed" }], measureLines: buildExampleA().measureLines })!;
    for (const anchor of ["free-cell", "pocket"] as const) {
      const placed = placeSceneLinkLegend(panel, anchor, content, gutter);
      expect(placed.anchor).toBe("top-right");
      expect(rectsIntersect(placed.rect, content)).toBe(false);
    }
  });

  it("measures the folded icon in the same corner and only grows outward when it opens", () => {
    const exA = buildExampleA();
    const res = mustLayOut(layoutMeasured(exA.document, baseOptionsOf(exA, { legend: "bottom-right" })), "icon");
    const legend = res.linkLegend!;
    const content = contentBoundsOf(mustLayOut(layoutMeasured(exA.document, baseOptionsOf(exA)), "baseline"));

    expect(legend.mode).toBe("icon");
    expect(legend.iconSize).toBe(legendIconSize(legend.fontSize));
    const icon = legendIconRect(legend, "bottom-right");
    expect(icon.width).toBe(legend.iconSize);
    expect(icon.height).toBe(legend.iconSize);
    // Icon and panel share the corner: the icon's right edge is the panel's.
    expect(icon.x + icon.width).toBeCloseTo(legend.rect.x + legend.rect.width, 6);
    expect(icon.y).toBeGreaterThan(legend.rect.y + legend.rect.height);
    expect(rectsIntersect(icon, content)).toBe(false);

    const geometry = legendIconGeometry(legend.fontSize);
    expect(geometry.lines).toHaveLength(3);
    expect(geometry.lines[0]!.dashArray).toBeUndefined();
    expect(geometry.lines[1]!.dashArray).toBeDefined();
    expect(geometry.lines[2]!.dashArray).toBeDefined();

    // The host style helpers agree with the two rects.
    expect(linkLegendBoxStyle(legend)).toContain(`left:${legend.rect.x}px;top:${legend.rect.y}px`);
  });

  it("removes the legend when folding drops visible styles below two and restores identical bytes on unfold", () => {
    const hintsV2: DsLayoutHintsV2 = {
      vocabulary: "ds-layout-hints@2",
      mode: "stage-columns",
      grids: {
        root: {
          stage_columns: ["s1", "s2"],
          transverse_bands: [
            { id: "r1", items: [entityRef("z")] },
            { id: "r2", items: [entityRef("a"), entityRef("b")] },
          ],
          cells: {
            [entityRef("z")]: { column: "s1" },
            [entityRef("a")]: { column: "s1" },
            [entityRef("b")]: { column: "s2" },
          },
        },
      },
    };
    const scene = buildGenericScene({
      id: "corner-fold-hide",
      carries: ["H2.8"],
      hintsV2,
      entities: [
        { id: "z", container: true, title: "Container Holding Second Style" },
        { id: "z1", parent: "z", title: "Inner 1" },
        { id: "z2", parent: "z", title: "Inner 2" },
        { id: "a", title: "Card A" },
        { id: "b", title: "Card B" },
      ],
      relations: [
        { id: "e1", source: "a", target: "b", strokeStyle: "solid" },
        // Second style sits completely inside container `z`, so folding `z` hides it!
        { id: "e2", source: "z1", target: "z2", strokeStyle: "dashed" },
      ],
    });
    const cache = createLayoutCache();
    const options = { legend: "top-right" as const };
    const u1 = mustLayOut(cache.layout(scene.document, baseOptionsOf(scene, { ...options, collapsed: [] })), "u1");
    expect(u1.linkLegend).toBeDefined();
    expect(u1.linkLegend!.anchor).toBe("top-right");

    const folded = mustLayOut(
      cache.layout(scene.document, baseOptionsOf(scene, { ...options, collapsed: [occurrenceRef("e.z")] })),
      "folded",
    );
    expect(folded.linkLegend).toBeUndefined();

    const u2 = mustLayOut(cache.layout(scene.document, baseOptionsOf(scene, { ...options, collapsed: [] })), "u2");
    expect(u2.linkLegend).toEqual(u1.linkLegend);
    expect(canonicalise(u2.view, "view")).toBe(canonicalise(u1.view, "view"));
  });

  it("never reserves a root cell or inflates a track for the legend", () => {
    const hintsV2: DsLayoutHintsV2 = {
      vocabulary: "ds-layout-hints@2",
      mode: "stage-columns",
      grids: {
        root: {
          stage_columns: ["s1", "s2"],
          transverse_bands: [
            { id: "r1", items: [entityRef("a")] },
            { id: "r2", items: [entityRef("b")] },
            { id: "r3", items: [entityRef("c"), entityRef("d")] },
          ],
          cells: {
            [entityRef("a")]: { column: "s1" },
            [entityRef("b")]: { column: "s1" },
            [entityRef("c")]: { column: "s1" },
            [entityRef("d")]: { column: "s2" },
          },
        },
      },
    };
    const scene = buildGenericScene({
      id: "corner-never-inflates",
      carries: ["H2.8"],
      hintsV2,
      entities: [
        { id: "a", title: "Alpha" },
        { id: "b", title: "Beta" },
        { id: "c", title: "Gamma" },
        { id: "d", title: "Delta" },
      ],
      relations: [
        { id: "e1", source: "a", target: "b", strokeStyle: "solid", arrowhead: "arrow", emphasis: "default" },
        { id: "e2", source: "b", target: "c", strokeStyle: "solid", arrowhead: "arrow", emphasis: "emphasis" },
        { id: "e3", source: "c", target: "d", strokeStyle: "dashed", arrowhead: "arrow", emphasis: "default" },
        { id: "e4", source: "a", target: "d", strokeStyle: "dotted", arrowhead: "arrow", emphasis: "default" },
        { id: "e5", source: "b", target: "d", strokeStyle: "solid", arrowhead: "none", emphasis: "default" },
      ],
    });
    const baseNone = mustLayOut(layoutMeasured(scene.document, baseOptionsOf(scene, { legend: "none" })), "baseline-none");
    const withLegend = mustLayOut(
      layoutMeasured(
        scene.document,
        baseOptionsOf(scene, {
          legend: "top-right",
          legendTitle: "Connector Legend Heading With Extra Wrapped Lines For Height",
        }),
      ),
      "corner-tall",
    );
    expect(withLegend.linkLegend).toBeDefined();
    expect(withLegend.linkLegend!.rect.height).toBeGreaterThan(154);
    // The corner legend adds nothing to the composed tracks: same bands, same columns.
    expect(withLegend.composition!.grids["root"]!.bands).toEqual(baseNone.composition!.grids["root"]!.bands);
    expect(withLegend.composition!.grids["root"]!.columns).toEqual(baseNone.composition!.grids["root"]!.columns);
    // No wrapped route crosses it either.
    expect(withLegend.routeSpacing?.conflictCount ?? 0).toBe(0);
  });
});
