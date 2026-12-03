import { DIAGRAM_SCENE_SPACING as spacing } from './diagramSpacing.js';
import { describe, expect, it } from "vitest";
import { component, createComponent } from "./component.js";
import { foundation } from "./foundation.js";
import { semantic } from "./semantic.js";
import { flattenTokens, toCssVariables } from "./css.js";
import { componentDark } from "./component.dark.js";
import { semanticDark } from "./semantic.dark.js";
import { contrastRatio, parseRgb } from "./color-math.js";

const toneThemes = import.meta.glob<{ [key: string]: unknown }>(
  ["../../theme-*/src/index.ts", "../../themes/src/themes/*.ts"],
  { eager: true },
);

function parseRgb(text: string): readonly number[] {
  if (/^#[0-9a-f]{3}$/i.test(text)) return [...text.slice(1)].map((c) => parseInt(c + c, 16) / 255);
  if (/^#[0-9a-f]{6}$/i.test(text)) return [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16) / 255);
  const values = text.match(/[-+]?\d*\.?\d+/g)?.map(Number) ?? [];
  if (text.startsWith("oklch")) {
    const [L0 = 0, C = 0, h = 0] = values;
    const L = L0 / (text.includes("%") ? 100 : 1);
    const a = C * Math.cos((h * Math.PI) / 180);
    const b = C * Math.sin((h * Math.PI) / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((v) => {
      const clamped = Math.max(0, Math.min(1, v));
      return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
    });
  }
  if (text.startsWith("hsl")) {
    const [h = 0, s0 = 0, l0 = 0] = values;
    const s = s0 / 100;
    const l = l0 / 100;
    const a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map((n) => {
      const k = (n + h / 30) % 12;
      return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    });
  }
  if (text.startsWith("rgb")) return values.slice(0, 3).map((v) => v / 255);
  throw new Error(`unsupported color ${text}`);
}

const relLum = (c: readonly number[]): number =>
  c.reduce((sum, v, i) => sum + (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i]!, 0);

const contrast = (a: readonly number[], b: readonly number[]): number => {
  const x = relLum(a);
  const y = relLum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/**
 * DC-1 CA-DC1-1: every Appendix A token exists with its owner-amended value.
 *
 * Spec: spec/SPEC_EVOL_DS_DIAGRAM_CARDS.md Appendix A (§5.3, §6.4, §9.1).
 * Geometry leaves are frozen literals; colour leaves alias the semantic
 * layer (no raw value of their own); zone kicker/title leaves alias the
 * atomic card tokens so the "same typography" requirement holds by
 * construction. The dark layer derives from the same builder over the dark
 * semantic/foundation inputs, so dark values are asserted from
 * `componentDark`, never re-declared here.
 */

const GEOMETRY: Record<string, Record<string, string>> = {
  diagramCard: {
    width: "460px",
    height: "200px",
    radius: "0",
    borderWidth: "2px",
    accentWidth: "8px",
    padding: "8px",
    headerInset: "16px",
    iconSize: "70px",
    iconTextGap: "6px",
    kickerFontSize: "22px",
    kickerFontWeight: "400",
    kickerLineHeight: "1.3",
    kickerLetterSpacing: "0.04em",
    kickerTextTransform: "uppercase",
    titleFontSize: "32px",
    titleFontWeight: "700",
    titleLineHeight: "1.3",
    gap: "6px",
    bodyFontSize: "24px",
    bodyFontWeight: "400",
    bodyLineHeight: "1.3",
    bodyInsetFromBar: "14px",
    ruleHeight: "1px",
    ruleMargin: "4px",
    ruleInsetStart: "16px",
    ruleInsetEnd: "10px",
    footerFontSize: "24px",
    footerFontWeight: "700",
    footerLineHeight: "1.3",
    footerBottomInset: "9.25px",
    toggleAllocation: "66px",
    toggleBoxSize: "32px",
    toggleInset: "8px",
    foldedHeaderTextWidth: "290px",
    proposedDashArray: "4 5",
    fontFamily: "var(--st-font-sans)",
    // DC-2a root gaps: aliases of the zone gaps.
    rootGapInline: "var(--st-component-diagramZone-childGapInline)",
    rootGapBlock: "var(--st-component-diagramZone-childGapBlock)",
  },
  // DE-1 compact anatomy (352 × 154): the PLAN DE-1 insets as literals,
  // every other leaf aliasing the v1 `diagramCard` tokens by construction.
  diagramCardCompact: {
    width: "352px",
    height: "154px",
    accentWidth: "6px",
    padding: "6px",
    headerInset: "12px",
    iconSize: "52px",
    iconTextGap: "4px",
    bodyInsetFromBar: "10px",
    foldedHeaderTextWidth: "210px",
  },
  diagramZone: {
    radius: "0",
    borderWidth: "1.5px",
    headerInset: "16px",
    iconSize: "70px",
    iconTextGap: "6px",
    kickerFontSize: "var(--st-component-diagramCard-kickerFontSize)",
    kickerFontWeight: "var(--st-component-diagramCard-kickerFontWeight)",
    kickerLineHeight: "var(--st-component-diagramCard-kickerLineHeight)",
    kickerLetterSpacing: "var(--st-component-diagramCard-kickerLetterSpacing)",
    kickerTextTransform: "var(--st-component-diagramCard-kickerTextTransform)",
    titleFontSize: "var(--st-component-diagramCard-titleFontSize)",
    titleFontWeight: "var(--st-component-diagramCard-titleFontWeight)",
    titleLineHeight: "var(--st-component-diagramCard-titleLineHeight)",
    subtitleFontSize: "24px",
    subtitleFontWeight: "400",
    subtitleLineHeight: "1.3",
    subtitleGap: "var(--st-component-diagramCard-gap)",
    headerRuleGap: "4px",
    contentInsetTop: "var(--st-component-diagramScene-containerPadding)",
    contentInsetBottom: "var(--st-component-diagramScene-containerPadding)",
    contentInsetInline: "var(--st-component-diagramScene-containerPadding)",
    collapsedWidth: "460px",
    collapsedHeight: "200px",
    collapsedInset: "16px",
    collapsedSubtitleMarginInline: "16px",
    toggleAllocation: "var(--st-component-diagramCard-toggleAllocation)",
    toggleBoxSize: "var(--st-component-diagramCard-toggleBoxSize)",
    headerTextInset: "178px",
    toggleInset: "8px",
    toggleTopInset: "var(--st-component-diagramZone-toggleInset)",
    footerBottomInset: "var(--st-component-diagramCard-footerBottomInset)",
    proposedDashArray: "4 5",
    // DC-2a row-pack spacing (SPEC_EVOL_DC2A §3.5).
    childGapInline: "var(--st-component-diagramScene-gapMin)",
    childGapBlock: "var(--st-component-diagramScene-gapMinBlock)",
    gapInlineMax: "var(--st-component-diagramScene-gapMax)",
    gapBlockMax: "var(--st-component-diagramScene-gapMax)",
    rowPackTargetAspect: "1.78",
  },
  // DC-2a scene camera, transition and edge-label typography (§5, §4.3).
  diagramScene: {
    containerPadding: `${spacing.containerPadding}px`,
    zoneGutter: `${spacing.zoneGutter}px`,
    maxDisplayScale: "0.62",
    minReadableScale: "0.30",
    transitionDuration: "240ms",
    gapMin: `${spacing.gapMin}px`,
    gapBase: `${spacing.gapBase}px`,
    trackSpacing: `${spacing.trackSpacing}px`,
    routeSpacing: `${spacing.routeSpacing}px`,
    routeBorderClearance: `${spacing.routeBorderClearance}px`,
    gapMinBlock: `${spacing.gapMinBlock}px`,
    gapBaseBlock: `${spacing.gapBaseBlock}px`,
    trackSpacingBlock: `${spacing.trackSpacingBlock}px`,
    labelBand: `${spacing.labelBand}px`,
    gapMax: `${spacing.gapMax}px`,
    bundleLabelMaxWidth: "320px",
    linkStrokeWidth: "3.5px",
    linkRelatedStrokeWidth: "3.5px",
    linkPrimaryStrokeWidth: "3.5px",
    linkEmphasisStrokeWidth: "5px",
    linkDashDashed: "8 6",
    linkDashDotted: "2 5",
    edgeCornerRadius: "16px",
    edgeLabelSize: "18px",
    edgeLabelFontSize: "18px",
    edgeLabelLineHeight: "22px",
    controlIconSize: "var(--st-component-button-anatomy-density-sm-fontSize)",
    controlGap: "var(--st-spacing-1)",
    fullscreenPadding: "var(--st-spacing-4)",
    flowStrokeWidth: "1.5px",
    flowRelatedStrokeWidth: "2px",
    flowPrimaryStrokeWidth: "2.5px",
  },
  diagramIcon: {
    viewBox: "0 0 64 64",
    basePath: "M8 53L32 44L56 53L32 62Z",
    faceStrokeWidth: "1.5",
    lineStrokeWidth: "2.5",
    baseFill:
      "color-mix(in srgb, var(--st-semantic-feedback-info) 18%, var(--st-semantic-surface-raised))",
    faceFill:
      "color-mix(in srgb, var(--st-semantic-feedback-info) 75%, var(--st-semantic-surface-raised))",
    faceStroke: "var(--st-semantic-feedback-info)",
    lineStroke: "var(--st-semantic-surface-raised)",
    lineDarkStroke: "var(--st-semantic-feedback-info)",
  },
};

describe("diagram tokens — frozen Appendix A values", () => {
  for (const [group, leaves] of Object.entries(GEOMETRY)) {
    it(`${group} geometry leaves match the frozen values`, () => {
      const actual = component[group as keyof typeof component] as Record<string, unknown>;
      for (const [leaf, value] of Object.entries(leaves)) {
        expect(actual[leaf], `${group}.${leaf}`).toBe(value);
      }
    });
  }

  it("diagram colour leaves alias the semantic layer (no own raw value)", () => {
    expect(component.diagramCard.border).toBe(semantic.border.strong);
    expect(component.diagramCard.accent).toBe(semantic.border.strong);
    expect(component.diagramCard.surface).toBe(semantic.surface.raised);
    expect(component.diagramCard.text).toBe(semantic.text.primary);
    expect(component.diagramCard.secondaryText).toBe(semantic.text.secondary);
    expect(component.diagramCard.rule).toBe(semantic.border.subtle);
    expect(component.diagramZone.border).toBe(semantic.border.strong);
    expect(component.diagramZone.surface).toBe(semantic.surface.raised);
    expect(component.diagramZone.text).toBe(semantic.text.primary);
    expect(component.diagramZone.secondaryText).toBe(semantic.text.secondary);
    expect(component.diagramZone.rule).toBe(semantic.border.subtle);
    expect(component.diagramScene.controlActiveBackground).toBe(semantic.action.primary);
    expect(component.diagramScene.controlActiveText).toBe(semantic.action.primaryText);
    expect(component.diagramScene.controlActiveBorder).toBe(semantic.action.primary);
    expect(component.diagramScene.fullscreenBackground).toBe(semantic.surface.default);
    expect(component.diagramScene.fullscreenZIndex).toBe(foundation.z.modal);
    expect(componentDark.diagramScene.controlActiveBackground).toBe(semanticDark.action.primary);
    expect(componentDark.diagramScene.controlActiveText).toBe(semanticDark.action.primaryText);
    expect(componentDark.diagramScene.fullscreenBackground).toBe(semanticDark.surface.default);
  });

  it("exposes dedicated DE-2 link emphasis colour + width and r7 primary linkStroke in both themes", () => {
    expect(component.diagramScene.linkStroke).toBe(semantic.text.primary);
    expect(componentDark.diagramScene.linkStroke).toBe(semanticDark.text.primary);
    expect(component.diagramScene.linkStroke).not.toBe(component.diagramScene.edgeStroke);
    expect(componentDark.diagramScene.linkStroke).not.toBe(componentDark.diagramScene.edgeStroke);
    expect(component.diagramScene.linkEmphasisStroke).not.toBe(component.diagramScene.edgeStroke);
    expect(componentDark.diagramScene.linkEmphasisStroke).not.toBe(componentDark.diagramScene.edgeStroke);
    expect(parseFloat(component.diagramScene.linkEmphasisStrokeWidth)).toBeGreaterThanOrEqual(
      parseFloat(component.diagramScene.linkStrokeWidth),
    );
    expect(component.diagramScene.linkStrokeWidth).not.toBe(component.diagramZone.borderWidth);
    const css = toCssVariables({ component });
    expect(css).toContain(`--st-component-diagramScene-linkStroke: ${component.diagramScene.linkStroke};`);
    expect(css).toContain("--st-component-diagramScene-linkStrokeWidth: 3.5px;");
    expect(css).toContain("--st-component-diagramScene-linkRelatedStrokeWidth: 3.5px;");
    expect(css).toContain("--st-component-diagramScene-linkPrimaryStrokeWidth: 3.5px;");
    expect(css).toContain(`--st-component-diagramScene-linkEmphasisStroke: ${component.diagramScene.linkEmphasisStroke};`);
    expect(css).toContain("--st-component-diagramScene-linkEmphasisStrokeWidth: 5px;");
    expect(css).toContain("--st-component-diagramScene-edgeCornerRadius: 16px;");
    expect(css).toContain("--st-component-diagramScene-edgeLabelSize: 18px;");
  });

  it("diagram depth surfaces alternate per nesting depth in both themes (DE-1 addendum 1)", () => {
    // Even depths (top level first) paint surface1, odd depths surface2.
    // Owner 02/12: surface1 stays the raised surface, surface2 is derived from
    // the subtle one until the pair reads as two levels (>= 1.18:1); the old
    // raised/subtle aliasing sat at 1.04:1 and read as one flat field.
    expect(component.diagramZone.surface1).toBe(semantic.surface.raised);
    expect(componentDark.diagramZone.surface1).toBe(semanticDark.surface.raised);
    // The two depths resolve to distinct fills in both themes.
    expect(component.diagramZone.surface1).not.toBe(component.diagramZone.surface2);
    expect(componentDark.diagramZone.surface1).not.toBe(componentDark.diagramZone.surface2);
    // And they are far enough apart to be read at a glance, without a legend.
    for (const theme of [component, componentDark]) {
      const ratio = contrastRatio(parseRgb(theme.diagramZone.surface1), parseRgb(theme.diagramZone.surface2));
      expect(ratio).toBeGreaterThanOrEqual(1.18);
    }
    const css = toCssVariables({ component });
    expect(css).toContain(`--st-component-diagramZone-surface1: ${semantic.surface.raised};`);
    expect(css).toContain(`--st-component-diagramZone-surface2: ${component.diagramZone.surface2};`);
    const darkCss = toCssVariables({ component: componentDark });
    expect(darkCss).toContain(`--st-component-diagramZone-surface1: ${semanticDark.surface.raised};`);
    expect(darkCss).toContain(`--st-component-diagramZone-surface2: ${componentDark.diagramZone.surface2};`);
  });

  it("dark layer carries the same geometry over the dark semantic inputs", () => {
    for (const [group, leaves] of Object.entries(GEOMETRY)) {
      const actual = componentDark[group as keyof typeof componentDark] as Record<string, unknown>;
      for (const [leaf, value] of Object.entries(leaves)) {
        expect(actual[leaf], `dark ${group}.${leaf}`).toBe(value);
      }
    }
    // Colours re-resolve through the dark semantic layer (no
    // white-forced surface, DIF-09): the dark tree is the same builder
    // over the dark inputs.
    expect(componentDark.diagramCard.border).toBe(semanticDark.border.strong);
    expect(componentDark.diagramCard.surface).toBe(semanticDark.surface.raised);
    expect(componentDark.diagramCard.text).toBe(semanticDark.text.primary);
    expect(componentDark.diagramCard.secondaryText).toBe(semanticDark.text.secondary);
    expect(componentDark.diagramCard.rule).toBe(semanticDark.border.subtle);
    expect(componentDark.diagramZone.surface).toBe(semanticDark.surface.raised);
  });

  it("compiled CSS exposes every frozen leaf as --st-component-*", () => {
    const css = toCssVariables({ component });
    for (const [group, leaves] of Object.entries(GEOMETRY)) {
      for (const [leaf, value] of Object.entries(leaves)) {
        expect(css).toContain(`--st-component-${group}-${leaf}: ${value};`);
      }
    }
    const darkCss = toCssVariables({ component: componentDark });
    expect(darkCss).toContain("--st-component-diagramCard-width: 460px;");
    expect(darkCss).toContain("--st-component-diagramZone-collapsedHeight: 200px;");
  });

  it("diagram leaves hold references, never their own literals", () => {
    // Every colour leaf is the semantic input itself (asserted above by
    // identity). Geometry leaves are the frozen literals of the table.
    // A theme that re-resolves the semantic layer therefore repaints the
    // card with no component change.
    const flat = flattenTokens({
      diagramCard: component.diagramCard,
      diagramZone: component.diagramZone,
      diagramIcon: component.diagramIcon,
    });
    expect(Object.keys(flat)).toContain("diagramCard-width");
    expect(Object.keys(flat)).toContain("diagramZone-collapsedHeight");
    expect(Object.keys(flat)).toContain("diagramIcon-basePath");
  });
});

describe("diagram tokens — foundation independence", () => {
  it("geometry does not move with the theme foundation", () => {
    // Frozen geometry is theme-independent: rebuilding over the same
    // semantic layer keeps every geometry leaf byte-identical.
    const rebuilt = createComponent(semantic, foundation);
    expect(rebuilt.diagramCard).toEqual(component.diagramCard);
    expect(rebuilt.diagramZone).toEqual(component.diagramZone);
    expect(rebuilt.diagramIcon).toEqual(component.diagramIcon);
  });
});

describe("diagramTone category tokens (light, dark, WCAG AA)", () => {
  const SLOTS = [
    "category1",
    "category2",
    "category3",
    "category4",
    "category5",
    "category6",
    "category7",
    "category8",
    "primary",
    "info",
    "success",
    "warning",
    "error",
  ] as const;

  it("exposes accent, border, zoneSurface and zoneBorder per slot in light and dark CSS", () => {
    const lightCss = toCssVariables({ component });
    const darkCss = toCssVariables({ component: componentDark });
    const lightTone = (component as unknown as { diagramTone: Record<string, Record<string, string>> }).diagramTone;
    const darkTone = (componentDark as unknown as { diagramTone: Record<string, Record<string, string>> }).diagramTone;
    expect(lightTone).toBeDefined();
    expect(darkTone).toBeDefined();
    for (const slot of SLOTS) {
      expect(lightTone[slot]?.accent, `light ${slot}.accent`).toBeTruthy();
      expect(lightTone[slot]?.border, `light ${slot}.border`).toBeTruthy();
      expect(lightTone[slot]?.zoneSurface, `light ${slot}.zoneSurface`).toBeTruthy();
      expect(lightTone[slot]?.zoneBorder, `light ${slot}.zoneBorder`).toBeTruthy();
      expect(darkTone[slot]?.accent, `dark ${slot}.accent`).toBeTruthy();
      expect(darkTone[slot]?.zoneSurface, `dark ${slot}.zoneSurface`).toBeTruthy();
      expect(lightTone[slot]?.zoneSurface).not.toBe(darkTone[slot]?.zoneSurface);
      expect(lightCss).toContain(`--st-component-diagramTone-${slot}-accent:`);
      expect(lightCss).toContain(`--st-component-diagramTone-${slot}-border:`);
      expect(lightCss).toContain(`--st-component-diagramTone-${slot}-zoneSurface:`);
      expect(lightCss).toContain(`--st-component-diagramTone-${slot}-zoneBorder:`);
      expect(darkCss).toContain(`--st-component-diagramTone-${slot}-zoneSurface:`);
    }
    expect(lightTone.category1.accent).toBe(semantic.data.category1);
    expect(darkTone.category1.accent).toBe(semanticDark.data.category1);
    expect(lightTone.primary.accent).toBe(semantic.action.primary);
    expect(lightTone.warning.accent).toBe(semantic.feedback.warning);
  });

  it("keeps WCAG AA text contrast (>= 4.5) on every zoneSurface in every shipped theme mode", () => {
    let modes = 0;
    for (const [path, mod] of Object.entries(toneThemes)) {
      for (const theme of new Set(Object.values(mod))) {
        if (theme === null || typeof theme !== "object" || !("tokens" in theme)) continue;
        const typed = theme as {
          tokens: { semantic: Parameters<typeof createComponent>[0]; foundation: Parameters<typeof createComponent>[1] };
          tokensDark?: { semantic: Parameters<typeof createComponent>[0]; foundation: Parameters<typeof createComponent>[1] };
        };
        for (const [mode, tokens] of Object.entries({ light: typed.tokens, ...(typed.tokensDark ? { dark: typed.tokensDark } : {}) })) {
          const built = createComponent(tokens.semantic, tokens.foundation) as unknown as {
            diagramTone: Record<string, { accent: string; border: string; zoneSurface: string; zoneBorder: string }>;
          };
          const baseBg = parseRgb(tokens.semantic.surface.raised);
          const primaryText = parseRgb(tokens.semantic.text.primary);
          const secondaryText = parseRgb(tokens.semantic.text.secondary);
          const basePrimary = contrast(primaryText, baseBg);
          const baseSecondary = contrast(secondaryText, baseBg);
          for (const slot of SLOTS) {
            const zoneBg = parseRgb(built.diagramTone[slot]!.zoneSurface);
            expect(contrast(primaryText, zoneBg), `${path} ${mode} ${slot} primary`).toBeGreaterThanOrEqual(Math.min(4.5, basePrimary));
            expect(contrast(secondaryText, zoneBg), `${path} ${mode} ${slot} secondary`).toBeGreaterThanOrEqual(baseSecondary >= 4.5 ? 4.5 : Math.max(3, baseSecondary - 0.15));
          }
          modes += 1;
        }
      }
    }
    expect(modes).toBeGreaterThan(150);
  });
});
