import { describe, it, expect } from "vitest";
import { compileTheme } from "@sentropic/design-system-themes";
import type { createComponent } from "@sentropic/design-system-themes";
import { benevaTheme } from "./index.js";

type ThemeComponent = ReturnType<typeof createComponent>;

// WCAG 2.x relative-luminance contrast for #rrggbb pairs (test-local helper).
function contrastRatio(fg: string, bg: string): number {
  const lum = (hex: string): number => {
    const rgb = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

function foundationLeaf(path: string[]): unknown {
  let node: unknown = benevaTheme.tokens.foundation;
  for (const key of path) node = (node as Record<string, unknown>)[key];
  return node;
}

describe("benevaTheme", () => {
  it("maps the Beneva identity into the Sentropic contract", () => {
    expect(benevaTheme).toMatchObject({ id: "beneva", label: "Beneva", mode: "light" });
    const css = compileTheme(benevaTheme);
    expect(css).toContain('[data-st-theme="beneva"]');
    expect(css).toContain("--st-field-style: outline;");
  });

  it("publishes the measured Beneva brand colours in the compiled variables", () => {
    const css = compileTheme(benevaTheme);
    expect(css).toContain("--st-semantic-action-primary: #4b009b;");
    expect(css).toContain("--st-semantic-text-primary: #4b009b;");
    expect(css).toContain("--st-semantic-surface-inverse: #4b009b;");
    expect(css).toContain("--st-semantic-action-danger: #c6252a;");
    const component = benevaTheme.tokens.component as ThemeComponent;
    expect(component.control).toMatchObject({ background: "#ffffff" });
    expect(component.control.anatomy?.field).toMatchObject({ style: "outline", fillBg: "#ffffff" });
    expect(component.tabs).toMatchObject({ activeText: "#4b009b" });
  });

  it("keeps the primary hover at the measured #4b009b (hover leaves the fill unchanged)", () => {
    const css = compileTheme(benevaTheme);
    expect(css).toContain("--st-semantic-action-primaryHover: #4b009b;");
    expect(css).not.toContain("--st-semantic-action-primaryHover: #361972;");
    const component = benevaTheme.tokens.component as ThemeComponent;
    expect(component.button.anatomy?.states?.hover).toMatchObject({ bg: "#4b009b" });
    expect(component.button.primaryBackground).toBe("#4b009b");
  });

  it("darkens muted text to AA on both white and the measured page grey", () => {
    const semantic = benevaTheme.tokens.semantic as unknown as {
      text: { muted: string };
      surface: { subtle: string };
    };
    expect(semantic.text.muted).toBe("#666666");
    expect(semantic.surface.subtle).toBe("#f0f0ef");
    expect(contrastRatio(semantic.text.muted, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(semantic.text.muted, semantic.surface.subtle)).toBeGreaterThanOrEqual(4.5);
  });

  it("emits the four measured Matter/Suisse families as distinct roles", () => {
    const css = compileTheme(benevaTheme);
    // sans body/prose role, display = matter-semibold (h1/h3), section =
    // suisse_worksmedium (h2 section titles) — separate roles, never one stack.
    expect(css).toContain("--st-font-sans: 'matter-regular', sans-serif;");
    expect(css).toContain("--st-font-display: 'matter-semibold', sans-serif;");
    expect(css).toContain("--st-font-section: 'suisse_worksmedium', sans-serif;");
    expect(css).not.toContain("'matter-semibold', 'suisse_worksmedium'");
    // matter-medium carries the control (button/label) typography, mono is the
    // kept Sentropic fallback stack.
    expect(css).toContain("'matter-medium', sans-serif");
    expect(css).toContain("--st-font-mono: 'SFMono-Regular', Consolas, 'Liberation Mono', 'Courier New', monospace;");
  });

  it("sets button type to the measured 18px/18px with −0.18px letter-spacing", () => {
    const component = benevaTheme.tokens.component as ThemeComponent;
    const typo = component.button.anatomy?.typography;
    expect(typo).toMatchObject({ family: "'matter-medium', sans-serif", size: "1.125rem", lineHeight: "1", letterSpacing: "-0.18px" });
  });

  it("keeps the measured 3px violet focus and carries a contrasting inverse override", () => {
    const css = compileTheme(benevaTheme);
    const component = benevaTheme.tokens.component as ThemeComponent;
    expect(component.button.anatomy?.focus).toMatchObject({ strategy: "outline", width: "3px", offset: "2px", color: "#4b009b", outline: "3px solid #4b009b" });
    // Derived inverse-surface override (no inverse specimen measured): white
    // on the violet inverse surface, where the violet outline would be 1:1.
    expect(foundationLeaf(["focus", "inverseColor"])).toBe("#ffffff");
    expect(css).toContain("--st-focus-inverseColor: #ffffff;");
    expect(contrastRatio("#ffffff", "#4b009b")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#4b009b", "#4b009b")).toBeCloseTo(1, 5);
  });

  it("encodes the measured field geometry: 51px high, 16px padding, 4px radius", () => {
    const component = benevaTheme.tokens.component as ThemeComponent;
    const input = component.control.anatomy;
    expect(input?.density?.md).toMatchObject({ controlHeight: "3.1875rem", paddingBlock: "1rem", paddingInline: "1rem" });
    expect(input?.field).toMatchObject({ style: "outline", fillBg: "#ffffff", radiusTop: "4px", radiusBottom: "4px" });
    // Buttons keep their own measured geometry via buttonDensity (44px header).
    expect(component.button.anatomy?.density?.md).toMatchObject({ controlHeight: "2.75rem", paddingBlock: "0.6875rem", paddingInline: "1.5rem" });
    expect(component.button.anatomy?.density?.lg).toMatchObject({ controlHeight: "3.75rem", paddingBlock: "1rem", paddingInline: "1.5rem" });
  });

  it("encodes the measured secondary specimen: white pill, violet text, 4px border", () => {
    const css = compileTheme(benevaTheme);
    const component = benevaTheme.tokens.component as ThemeComponent;
    expect(component.button).toMatchObject({ secondaryBackground: "#ffffff", secondaryBorder: "#4b009b", secondaryText: "#4b009b" });
    expect(foundationLeaf(["buttonSecondary", "borderWidth"])).toBe("4px");
    expect(css).toContain("--st-buttonSecondary-borderWidth: 4px;");
  });

  it("emits display/section fonts but documents they reach no heading anatomy", () => {
    // Pinned createComponent 0.16.1 TypographyRolesInput = control/field/label/
    // link only: no heading role exists, and .st-typography headings set no
    // font-family — so the measured display/section tokens stay brand record
    // until the builder ships a heading channel (MAPPING.md Typography).
    const component = benevaTheme.tokens.component as ThemeComponent;
    const flat = JSON.stringify(component);
    expect(flat).not.toContain("matter-semibold");
    expect(flat).not.toContain("suisse_worksmedium");
    expect(component.button.anatomy?.typography).toMatchObject({
      family: "'matter-medium', sans-serif",
    });
  });

  it("carries the inverse-focus override as a token only (resolver has no inverse channel)", () => {
    // focusOf reads strategy/width/offset/color/inset and ignores
    // inverseColor: the built focus anatomy keeps the violet outline and
    // exposes no inverse leaf — consumers apply --st-focus-inverseColor
    // themselves (MAPPING.md À confirmer).
    const css = compileTheme(benevaTheme);
    const component = benevaTheme.tokens.component as ThemeComponent;
    const focus = component.button.anatomy?.focus as Record<string, unknown>;
    expect(focus).toMatchObject({ color: "#4b009b", outline: "3px solid #4b009b" });
    expect(focus).not.toHaveProperty("inverseColor");
    expect(css).toContain("--st-focus-inverseColor: #ffffff;");
  });

  it("publishes the measured radii (pill buttons, 4px fields, 8px product cards)", () => {
    const css = compileTheme(benevaTheme);
    expect(css).toContain("--st-radius-pill: 999px;");
    expect(css).toContain("--st-radius-sm: 4px;");
    expect(css).toContain("--st-radius-md: 8px;");
    expect(css).toContain("--st-semantic-border-strong: #666666;");
  });
});
