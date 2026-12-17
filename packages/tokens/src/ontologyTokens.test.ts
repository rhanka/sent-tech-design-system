import { describe, expect, it } from "vitest";
import { component, createComponent } from "./component.js";
import { componentDark } from "./component.dark.js";
import { semantic } from "./semantic.js";
import { semanticDark } from "./semantic.dark.js";
import { foundation } from "./foundation.js";
import { foundationDark } from "./foundation.dark.js";
import { ONTOLOGY_CARD_GEOMETRY } from "./ontologySpacing.js";
import { contrastRatio, parseRgb } from "./color-math.js";
import { toCssVariables } from "./css.js";
import { flattenTokens } from "./css.js";

/**
 * Ontology Explorer token coverage (design §5, Lot 1).
 *
 * Two promises are pinned here:
 *
 * 1. every `component.lineage.*` / `component.hoverCard.*` leaf the explorer
 *    reads exists in the default light and dark layers, so a client theme
 *    overrides by mapping instead of patching component CSS;
 * 2. every geometry leaf equals its numeric mirror in `ontologySpacing.ts`
 *    (the module `diagram-canvas` receives through
 *    `scripts/sync-diagram-spacing.mjs`), so the painted geometry and the CSS
 *    cannot drift when a theme changes card width or row height.
 */
const px = (value: string): number => {
  const match = /^(-?\d+(?:\.\d+)?)px$/.exec(value);
  if (match === null) throw new Error(`not a px length: ${value}`);
  return Number(match[1]);
};
const rem = (value: string, root = 16): number => {
  const match = /^(-?\d+(?:\.\d+)?)rem$/.exec(value);
  if (match === null) throw new Error(`not a rem length: ${value}`);
  return Number(match[1]) * root;
};

const EXPECTED_LEAVES = {
  lineage: [
    "laneHeaderBackground",
    "laneHeaderText",
    "bandBackground",
    "bandBorder",
    "laneGap",
    "cardWidth",
    "cardMaxVisibleRows",
    "linkWidth",
    "linkWidthEmphasis",
    "dimOpacity",
    "fadeDuration",
    "importDuration"
  ],
  hoverCard: ["maxWidth", "secondaryText", "provenanceText"]
} as const;

describe("ontology explorer tokens", () => {
  it("uses inverse text when a tenant omits inverseSecondary", () => {
    const { inverseSecondary: _optional, ...text } = semantic.text;
    const { hoverCard } = createComponent({ ...semantic, text }, foundation);
    expect(hoverCard.secondaryText).toBe(text.inverse);
    expect(hoverCard.provenanceText).toBe(text.inverse);
  });

  it("should declare every lineage / hoverCard leaf in the light layer", () => {
    for (const [group, leaves] of Object.entries(EXPECTED_LEAVES)) {
      const tokens = (component as unknown as Record<string, Record<string, string>>)[group];
      expect(tokens, group).toBeDefined();
      expect(Object.keys(tokens).sort(), group).toEqual([...leaves].sort());
      for (const leaf of leaves) expect(tokens[leaf], `${group}.${leaf}`).toMatch(/\S/);
    }
  });

  it("should derive the same leaves from the dark layer (no re-declaration)", () => {
    // The dark layer is the same builder over the dark semantic/foundation
    // inputs, so an entry that only exists in the light object is a bug.
    expect(Object.keys(componentDark.lineage).sort()).toEqual(
      Object.keys(component.lineage).sort()
    );
    expect(Object.keys(componentDark.hoverCard).sort()).toEqual(
      Object.keys(component.hoverCard).sort()
    );
  });

  it("should emit one CSS custom property per leaf", () => {
    // `toCssVariables` returns the stylesheet text; the flattened tree is what
    // carries the leaf names, so both are checked: a leaf must exist AND be
    // emitted, or a component would read a variable the theme never declares.
    const flat = flattenTokens({ component });
    const css = toCssVariables({ component });
    for (const [group, leaves] of Object.entries(EXPECTED_LEAVES)) {
      for (const leaf of leaves) {
        const name = `component-${group}-${leaf}`;
        expect(flat[name], `${group}.${leaf}`).toBeDefined();
        expect(css, `${group}.${leaf}`).toContain(`--st-${name}: ${String(flat[name])};`);
      }
    }
  });

  it('should keep the hover card secondary text readable on its own surface', () => {
    // DS-3: property labels and the provenance line are SECONDARY text ON THE
    // INVERSE SURFACE, so they must clear the WCAG AA text floor against the
    // surface the card actually paints — the tooltip background, which is
    // `semantic.surface.inverse`. Secondary text aliased to the *light* theme
    // secondary (`#475569` on `#0f172a`, ~2.4:1) is the regression this pins.
    const ratio = (foreground: string, background: string) =>
      contrastRatio(parseRgb(foreground), parseRgb(background));
    for (const [mode, modeComponent] of [
      ["light", component],
      ["dark", componentDark]
    ] as const) {
      for (const leaf of ["provenanceText", "secondaryText"] as const) {
        expect(
          ratio(modeComponent.hoverCard[leaf], modeComponent.tooltip.background),
          `${mode} hoverCard.${leaf}`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("should alias the semantic layer instead of carrying raw colours", () => {
    // A theme-able surface must not be a frozen literal: the lineage surfaces
    // read the same semantic roles as the diagram card family.
    expect(component.lineage.laneHeaderBackground).toBe(semantic.surface.subtle);
    expect(component.lineage.bandBackground).toBe(semantic.surface.default);
    expect(component.lineage.bandBorder).toBe(semantic.border.subtle);
    expect(component.lineage.laneHeaderText).toBe(semantic.text.secondary);
    expect(component.hoverCard.provenanceText).toBe(semantic.text.inverseSecondary);
    expect(component.hoverCard.secondaryText).toBe(semantic.text.inverseSecondary);
    expect(componentDark.hoverCard.provenanceText).toBe(semanticDark.text.inverseSecondary);
    expect(componentDark.lineage.laneHeaderBackground).toBe(semanticDark.surface.subtle);
  });

  it("should keep the geometry leaves equal to their canvas mirror", () => {
    const { lineage, hoverCard, diagramErd } = component;
    expect(px(lineage.laneGap)).toBe(ONTOLOGY_CARD_GEOMETRY.laneGap);
    expect(px(lineage.cardWidth)).toBe(ONTOLOGY_CARD_GEOMETRY.lineageCardWidth);
    expect(Number(lineage.cardMaxVisibleRows)).toBe(ONTOLOGY_CARD_GEOMETRY.lineageMaxVisibleRows);
    expect(rem(hoverCard.maxWidth)).toBe(ONTOLOGY_CARD_GEOMETRY.hoverCardMaxWidth);
    expect(px(diagramErd.width)).toBe(ONTOLOGY_CARD_GEOMETRY.width);
    expect(px(diagramErd.headerHeight)).toBe(ONTOLOGY_CARD_GEOMETRY.headerHeight);
    expect(px(diagramErd.rowHeight)).toBe(ONTOLOGY_CARD_GEOMETRY.rowHeight);
    expect(px(diagramErd.padding)).toBe(ONTOLOGY_CARD_GEOMETRY.padding);
    expect(px(diagramErd.fontSize)).toBe(ONTOLOGY_CARD_GEOMETRY.fontSize);
    expect(px(diagramErd.titleFontSize)).toBe(ONTOLOGY_CARD_GEOMETRY.titleFontSize);
    expect(px(diagramErd.badgeGap)).toBe(ONTOLOGY_CARD_GEOMETRY.badgeGap);
    expect(px(diagramErd.accentWidth)).toBe(ONTOLOGY_CARD_GEOMETRY.accentWidth);
    expect(px(diagramErd.strokeWidth)).toBe(ONTOLOGY_CARD_GEOMETRY.strokeWidth);
    expect(px(diagramErd.radius)).toBe(ONTOLOGY_CARD_GEOMETRY.radius);
    // A second builder over the same inputs is byte-identical: the explorer
    // group is data, not a side effect of module load order.
    expect(createComponent(semantic, foundation).lineage).toEqual(component.lineage);
    expect(createComponent(semanticDark, foundationDark).hoverCard).toEqual(
      componentDark.hoverCard
    );
  });
});
