/**
 * Defect B (« rapport fixe + défilement », owner 30/11): r7 shafts, leaders
 * and legend swatches are world-unit geometry (no `vector-effect`), the
 * 3.5/2 resting and 5/2 emphasis ratios hold folded, expanded, narrow and
 * wide, arrowheads are sized at the paint zoom, and a scene the readability
 * floor cannot fit keeps its native width inside a scrolling frame
 * (`data-pans`, honoured by `dossier-page.css`) instead of shrinking further.
 */
import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { r7ConnectorsFixture } from "../../test-support/r7ConnectorsFixture.js";

const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));

function render(targetWidth: number, folded: boolean): { readonly svg: string; readonly zoom: number } {
  const { document, presentation, defaultFolds } = r7ConnectorsFixture(folded);
  const { svg } = renderSceneSvg({
    document,
    presentation,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    measureLines,
    collapsed: folded ? defaultFolds : [],
    targetWidth,
  });
  const zoom = Number(svg.match(/data-display-scale="([^"]+)"/)?.[1]);
  return { svg, zoom };
}

/** `stroke-width` of the shaft path of one scene edge. */
function shaftWidth(svg: string, occurrence: string): number | undefined {
  const tag = svg.match(new RegExp(`<path data-scene-edge="${occurrence}"[^>]+>`))?.[0];
  const raw = tag?.match(/stroke-width="([^"]+)"/)?.[1];
  return raw === undefined ? undefined : Number(raw);
}

/** Every tag carrying r7 paint must not pin a screen-constant stroke. */
function r7PaintTags(svg: string): string[] {
  const tags: string[] = [];
  for (const match of svg.matchAll(/<[^>]+(?:data-connector-mode="r7"|data-scene-leader="[^"]+"|data-legend-swatch="[^"]+")[^>]*>/g)) {
    tags.push(match[0]);
  }
  return tags;
}

describe("fixed stroke rapport and scroll frame (defect B)", () => {
  it("keeps 3.5 resting / 5 emphasis world-unit shafts folded and expanded, at 1440 and at phone width", () => {
    // Folding hides the zone-internal links (solid, emphasis); the links
    // re-pointed at the collapsed zone (dashed, dotted) keep their width.
    const expected: Readonly<Record<string, readonly (readonly [string, number])[]>> = {
      "false": [["occurrence:r.r-solid", 3.5], ["occurrence:r.r-emph", 5], ["occurrence:r.r-dashed", 3.5], ["occurrence:r.r-dotted", 3.5]],
      "true": [["occurrence:r.r-dashed", 3.5], ["occurrence:r.r-dotted", 3.5]],
    };
    for (const targetWidth of [1440, 390]) {
      for (const folded of [false, true]) {
        const { svg } = render(targetWidth, folded);
        for (const [occurrence, width] of expected[String(folded)]!) {
          expect.soft(shaftWidth(svg, occurrence), `${occurrence}@${targetWidth}/${folded}`).toBe(width);
        }
        // v2 card frames stay at borderWidth 2 in world units: the resting
        // rapport shaft/border is exactly 3.5/2, emphasis 5/2.
        expect(svg, `card border@${targetWidth}/${folded}`).toContain('stroke-width="2"');
        const paint = r7PaintTags(svg);
        expect(paint.length, `r7 paint@${targetWidth}/${folded}`).toBeGreaterThan(0);
        for (const tag of paint) {
          expect(tag, `no non-scaling-stroke @${targetWidth}/${folded}: ${tag.slice(0, 120)}`).not.toContain(
            "non-scaling-stroke",
          );
        }
      }
    }
  });

  it("sizes arrowheads at the paint zoom, not at the 0.45 reference", () => {
    const wide = render(1440, false);
    const narrow = render(390, false);
    expect(narrow.zoom).toBeLessThan(wide.zoom);
    const pullbackOf = (svg: string, occurrence: string): number =>
      Number(svg.match(new RegExp(`<path data-scene-edge="${occurrence}"[^>]*data-edge-pullback="([^"]+)"`))?.[1]);
    // Headed edges only (the emphasis edge suppresses its head). Clamped
    // heads (short arrival leg) only ever undershoot the spec, never exceed
    // it; the long solid run tracks the 13.5 CSS px spec at both zooms while
    // the reference sizing would pin the same world pullback twice.
    for (const occurrence of ["occurrence:r.r-solid", "occurrence:r.r-dashed", "occurrence:r.r-dotted"]) {
      const pWide = pullbackOf(wide.svg, occurrence);
      const pNarrow = pullbackOf(narrow.svg, occurrence);
      expect(pWide * wide.zoom, `${occurrence}@1440 never overshoots`).toBeLessThanOrEqual(14);
      expect(pNarrow * narrow.zoom, `${occurrence}@390 never overshoots`).toBeLessThanOrEqual(14);
    }
    const solidWide = pullbackOf(wide.svg, "occurrence:r.r-solid");
    const solidNarrow = pullbackOf(narrow.svg, "occurrence:r.r-solid");
    expect(solidNarrow, "solid pullback grows at phone width").toBeGreaterThan(solidWide * 1.1);
    expect(solidWide * wide.zoom, "solid@1440").toBeCloseTo(13.5, 0);
    expect(solidNarrow * narrow.zoom, "solid@390").toBeCloseTo(13.5, 0);
  });

  it("keeps edge labels readable at the final rendered size", () => {
    for (const targetWidth of [390, 320]) {
      const { svg, zoom } = render(targetWidth, false);
      for (const match of svg.matchAll(/<g data-scene-label="([^"]+)"[^>]*font-size="([^"]+)"/g)) {
        expect(Number(match[2]) * zoom, `label ${match[1]}@${targetWidth}`).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it("marks a scene the readability floor cannot fit so the page scrolls it instead of shrinking it", () => {
    const { svg, zoom } = render(320, false);
    expect(zoom).toBe(0.3);
    expect(svg).toContain('data-pans="true"');
    // The baked width is the floor-scale width (no second shrink downstream).
    const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1]!.split(" ").map(Number)!;
    const width = Number(svg.match(/ width="([^"]+)"/)?.[1]);
    expect(width).toBeCloseTo(viewBox[2]! * zoom, 6);
    const roomy = render(1440, false);
    expect(roomy.svg).not.toContain('data-pans="true"');
  });
});
