import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createComponent, foundation, semantic } from "@sentropic/design-system-tokens";
import { compileTheme, compileThemeWithModes } from "./compile.js";
import { sentTechTheme } from "./themes/sent-tech.js";

describe("compileTheme", () => {
  it("compiles a tenant theme into scoped CSS variables", () => {
    const css = compileTheme(sentTechTheme);
    expect(css).toContain('[data-st-theme="sent-tech"]');
    expect(css).toContain("--st-foundation-font-sans:");
    expect(css).toContain("--st-semantic-action-primary:");
    expect(css).toContain("--st-component-chat-composerSurface:");
  });

  it("emits the icon tokens with the default render, and a theme override", () => {
    const base = compileTheme(sentTechTheme);
    expect(base).toContain("--st-component-icon-strokeWidth: 2.25;");
    expect(base).toContain("--st-component-icon-color: currentColor;");

    const css = compileTheme({
      id: "icon-override",
      label: "Icon override",
      mode: "light",
      tokens: {
        foundation,
        semantic,
        component: createComponent(semantic, { ...foundation, icon: { strokeWidth: "1.5", color: "rgb(0 90 200)" } })
      }
    });
    expect(css).toContain('[data-st-theme="icon-override"]');
    expect(css).toContain("--st-component-icon-strokeWidth: 1.5;");
    expect(css).toContain("--st-component-icon-color: rgb(0 90 200);");
  });

  it("rejects malformed themes", () => {
    expect(() => compileTheme({ id: "", label: "Broken", mode: "light", tokens: {} })).toThrow(
      "Theme id is required"
    );
  });

  it("exports build-time CSS for Forge low-coupling integration", () => {
    const css = readFileSync(join(process.cwd(), "css", "forge.css"), "utf8");
    expect(css).toContain('[data-st-theme="forge"]');
    expect(css).toContain("--st-foundation-font-sans");
    expect(css).toContain("--st-semantic-action-primary");
    expect(css).toContain("--st-component-dataTable-headerBackground");
  });

  it("emits DE-2/DE-3 link tokens and preserves v1 edgeStroke & DC-2c flow stroke widths on compiled themes", () => {
    const css = compileTheme(sentTechTheme);
    expect(css).toContain("--st-component-diagramScene-edgeStroke: #64748b;");
    expect(css).toContain("--st-component-diagramScene-linkStroke: #0f172a;");
    expect(css).toContain("--st-component-diagramScene-linkStrokeWidth: 3.5px;");
    expect(css).toContain("--st-component-diagramScene-linkRelatedStrokeWidth: 3.5px;");
    expect(css).toContain("--st-component-diagramScene-linkEmphasisStroke: #001f33;");
    expect(css).toContain("--st-component-diagramScene-linkEmphasisStrokeWidth: 5px;");
    expect(css).toContain("--st-component-diagramScene-edgeCornerRadius: 16px;");
    expect(css).toContain("--st-component-diagramScene-edgeLabelSize: 22px;");
    expect(css).toContain("--st-component-diagramScene-edgeLabelFontSize: 18px;");
    expect(css).toContain("--st-component-diagramScene-edgeLabelLineHeight: 22px;");
    expect(css).toContain("--st-component-diagramScene-r7EdgeLabelLineHeight: 28px;");
    expect(css).toContain("--st-component-diagramScene-r7EdgeLabelFontWeight: 600;");
    expect(css).toContain("--st-component-diagramScene-r7EdgeLabelEmphasisFontWeight: 700;");
    expect(css).toContain("--st-component-diagramScene-labelPaddingInline: 20px;");
    expect(css).toContain("--st-component-diagramScene-labelPaddingBlock: 10px;");
    expect(css).toContain("--st-component-diagramScene-labelRadius: 9px;");
    expect(css).toContain("--st-component-diagramScene-labelBorderR7: #0f172a;");
    expect(css).toContain("--st-component-diagramScene-labelBorderWidthR7: 1.5px;");
    expect(css).toContain("--st-component-diagramScene-labelBorderEmphasisWidthR7: 3.5px;");
    expect(css).toContain("--st-component-diagramScene-zoneGutter: 96px;");
    expect(css).toContain("--st-component-diagramScene-flowStrokeWidth: 1.5px;");
    expect(css).toContain("--st-component-diagramScene-flowRelatedStrokeWidth: 2px;");
    expect(css).toContain("--st-component-diagramScene-flowPrimaryStrokeWidth: 2.5px;");

    for (const id of ["sent-tech", "entropic", "forge"] as const) {
      const diskCss = readFileSync(join(process.cwd(), "css", `${id}.css`), "utf8");
      expect(diskCss, `${id}.css edgeStroke`).toContain("--st-component-diagramScene-edgeStroke: #64748b;");
      expect(diskCss, `${id}.css linkStroke`).toContain("--st-component-diagramScene-linkStroke: #0f172a;");
      expect(diskCss, `${id}.css dark linkStroke`).toContain("--st-component-diagramScene-linkStroke: oklch(96% 0.005 250);");
      expect(diskCss, `${id}.css linkStrokeWidth`).toContain("--st-component-diagramScene-linkStrokeWidth: 3.5px;");
      expect(diskCss, `${id}.css linkRelatedStrokeWidth`).toContain("--st-component-diagramScene-linkRelatedStrokeWidth: 3.5px;");
      expect(diskCss, `${id}.css linkPrimaryStrokeWidth`).toContain("--st-component-diagramScene-linkPrimaryStrokeWidth: 3.5px;");
      expect(diskCss, `${id}.css edgeLabelSize`).toContain("--st-component-diagramScene-edgeLabelSize: 22px;");
      expect(diskCss, `${id}.css edgeLabelFontSize`).toContain("--st-component-diagramScene-edgeLabelFontSize: 18px;");
      expect(diskCss, `${id}.css edgeLabelLineHeight`).toContain("--st-component-diagramScene-edgeLabelLineHeight: 22px;");
      expect(diskCss, `${id}.css r7EdgeLabelLineHeight`).toContain("--st-component-diagramScene-r7EdgeLabelLineHeight: 28px;");
      expect(diskCss, `${id}.css r7EdgeLabelFontWeight`).toContain("--st-component-diagramScene-r7EdgeLabelFontWeight: 600;");
      expect(diskCss, `${id}.css r7EdgeLabelEmphasisFontWeight`).toContain("--st-component-diagramScene-r7EdgeLabelEmphasisFontWeight: 700;");
      expect(diskCss, `${id}.css labelPaddingInline`).toContain("--st-component-diagramScene-labelPaddingInline: 20px;");
      expect(diskCss, `${id}.css labelPaddingBlock`).toContain("--st-component-diagramScene-labelPaddingBlock: 10px;");
      expect(diskCss, `${id}.css labelRadius`).toContain("--st-component-diagramScene-labelRadius: 9px;");
      expect(diskCss, `${id}.css labelBorderR7`).toContain("--st-component-diagramScene-labelBorderR7: #0f172a;");
      expect(diskCss, `${id}.css dark labelBorderR7`).toContain("--st-component-diagramScene-labelBorderR7: oklch(96% 0.005 250);");
      expect(diskCss, `${id}.css labelBorderWidthR7`).toContain("--st-component-diagramScene-labelBorderWidthR7: 1.5px;");
      expect(diskCss, `${id}.css labelBorderEmphasisWidthR7`).toContain("--st-component-diagramScene-labelBorderEmphasisWidthR7: 3.5px;");
    }
  });
});

describe("compileThemeWithModes", () => {
  it("emits 3 blocks when tokensDark is present", () => {
    const css = compileThemeWithModes(sentTechTheme);
    // Block 1: light root
    expect(css).toContain('[data-st-theme="sent-tech"]');
    expect(css).toContain("color-scheme: light");
    // Block 2: auto dark (@media)
    expect(css).toContain('prefers-color-scheme: dark');
    expect(css).toContain(':root:not([data-color-mode="light"])');
    // Block 3: explicit dark toggle
    expect(css).toContain(':root[data-color-mode="dark"]');
    expect(css).toContain("color-scheme: dark");
  });

  it("falls back to single block when tokensDark is absent", () => {
    const themeNoModes = { ...sentTechTheme, tokensDark: undefined };
    const css = compileThemeWithModes(themeNoModes);
    expect(css).not.toContain("prefers-color-scheme");
    expect(css).not.toContain('data-color-mode="dark"');
  });

  it("dark block contains dark surface tokens", () => {
    const css = compileThemeWithModes(sentTechTheme);
    // The dark surface.default value from semanticDark
    expect(css).toContain("oklch(15%");
  });

  it("dynamically compiled brand themes emit compact diagram tokens, depth surfaces, and distinct toggle hover (W1-14)", () => {
    const brandSemantic = {
      ...semantic,
      surface: { ...semantic.surface, raised: "#ffffff", subtle: "#f6f6f6" },
      action: { ...semantic.action, secondaryHover: "#e5e7eb" },
    };
    const css = compileTheme({
      id: "brand-sample",
      label: "Brand sample",
      mode: "light",
      tokens: {
        foundation,
        semantic: brandSemantic,
        component: createComponent(brandSemantic, foundation),
      },
    });
    expect(css).toContain("--st-component-diagramCardCompact-width: 352px;");
    expect(css).toContain("--st-component-diagramCardCompact-bodyInsetFromBar: 10px;");
    expect(css).toContain("--st-component-diagramZone-surface1: #ffffff;");
    expect(css).toContain("--st-component-diagramZone-surface2: #f6f6f6;");
    expect(css).toContain("--st-component-button-secondaryHoverBackground: #e5e7eb;");
    expect(css).toContain("--st-component-diagramScene-controlIconSize: var(--st-component-button-anatomy-density-sm-fontSize);");
    expect(css).toContain("--st-component-diagramScene-controlGap: var(--st-spacing-1);");
    expect(css).toContain("--st-component-diagramScene-fullscreenPadding: var(--st-spacing-4);");
  });
});
