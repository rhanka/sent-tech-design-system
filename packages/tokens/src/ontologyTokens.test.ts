import { describe, expect, it } from "vitest";
import { component } from "./component.js";
import { componentDark } from "./component.dark.js";
import { semantic } from "./semantic.js";
import { semanticDark } from "./semantic.dark.js";
import { createOntologyComponent } from "./ontology.js";
import { ONTOLOGY_CARD_GEOMETRY } from "./ontologySpacing.js";
import { contrastRatio, parseRgb } from "./color-math.js";
import { toCssVariables } from "./css.js";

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
  for (const [mode, roles, base] of [
    ["light", semantic, component],
    ["dark", semanticDark, componentDark]
  ] as const) {
    const explorer = createOntologyComponent(roles);

    it(`keeps ${mode} explorer properties out of the shared theme`, () => {
      const shared = toCssVariables({ semantic: roles, component: base });
      expect(shared).not.toMatch(/--st-(?:component-(?:lineage|hoverCard)-|semantic-text-inverseSecondary:)/);

      const css = toCssVariables({ component: explorer }, ".st-oe");
      for (const group of ["lineage", "hoverCard"] as const) {
        const tokens: Record<string, string> = explorer[group];
        expect(Object.keys(tokens).sort()).toEqual([...EXPECTED_LEAVES[group]].sort());
        for (const leaf of EXPECTED_LEAVES[group]) {
          expect(tokens[leaf]).toMatch(/\S/);
          expect(css).toContain(`--st-component-${group}-${leaf}: ${tokens[leaf]};`);
        }
      }
    });

    it(`uses ${mode} semantic surfaces for lineage`, () => {
      expect(explorer.lineage).toMatchObject({
        laneHeaderBackground: roles.surface.subtle,
        laneHeaderText: roles.text.secondary,
        bandBackground: roles.surface.default,
        bandBorder: roles.border.subtle
      });
    });

    it(`keeps ${mode} hover labels readable with or without a secondary inverse colour`, () => {
      const inverseSecondary = mode === "light" ? "#e2e8f0" : "oklch(42% 0.016 250)";
      const custom = createOntologyComponent({ ...roles, text: { ...roles.text, inverseSecondary } });
      for (const leaf of ["secondaryText", "provenanceText"] as const) {
        expect(explorer.hoverCard[leaf]).toBe(roles.text.inverse);
        expect(custom.hoverCard[leaf]).toBe(inverseSecondary);
        for (const { hoverCard } of [explorer, custom]) {
          expect(contrastRatio(parseRgb(hoverCard[leaf]), parseRgb(base.tooltip.background)))
            .toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }

  it("should keep the geometry leaves equal to their canvas mirror", () => {
    const { lineage, hoverCard } = createOntologyComponent(semantic);
    const { diagramErd } = component;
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
  });
});
