import { describe, expect, it } from "vitest";
import {
  ARCHIMATE_LAYER_HUES,
  ARCHIMATE_M1_SPECIMEN,
  archimateMarkFor,
  getArchimateGlyph,
  getDiagramGlyph,
  isArchimateGlyphName,
} from "../../src/presentation/registry.js";
import { archimateMarkGroupFor, iconGroupFor } from "../../src/presentation/renderCardSvg.js";

const DIAMOND = "M8 53L32 44L56 53L32 62Z";

describe("archimate notation (M1.4a)", () => {
  it("binds the component silhouette, grouping frame and association to marks", () => {
    expect(archimateMarkFor("application-component")).toMatchObject({
      kind: "application-component",
      shape: "component-box",
      layer: "application",
    });
    expect(archimateMarkFor("application-component")?.iconPath).toBe(ARCHIMATE_M1_SPECIMEN.componentIconPath);
    expect(ARCHIMATE_M1_SPECIMEN.componentIconSlot).toBe("upper-left");
    expect(archimateMarkFor("grouping")).toMatchObject({ kind: "grouping", shape: "grouping-frame" });
    expect(archimateMarkFor("association")).toMatchObject({ kind: "association", shape: "connector" });
  });

  it("reports unknown kinds instead of substituting", () => {
    expect(archimateMarkFor("uml-class")).toBeUndefined();
    expect(getArchimateGlyph("archimate-unknown")).toBeUndefined();
    expect(isArchimateGlyphName("archimate-unknown")).toBe(false);
    expect(isArchimateGlyphName("base")).toBe(false);
  });

  it("keeps the frozen duotone set untouched", () => {
    expect(getDiagramGlyph("archimate-application-component")).toBeUndefined();
    expect(getDiagramGlyph("base")?.face).toBeTruthy();
  });

  it("paints only the standard mark, without the diamond, in both themes", () => {
    const light = iconGroupFor("archimate-application-component", undefined, 16, 10, 70);
    expect(light).toContain(getArchimateGlyph("archimate-application-component")?.face);
    expect(light).toContain('data-archimate-mark="true"');
    expect(light).not.toContain(DIAMOND);
    expect(light).toContain("var(--st-component-diagramIcon-faceStroke, var(--st-semantic-feedback-info))");
    // Theme-invariant output: the same bytes resolve through theme tokens.
    expect(iconGroupFor("archimate-application-component", undefined, 16, 10, 70)).toBe(light);
    const mark = archimateMarkGroupFor("archimate-grouping", 16, 10, 70);
    expect(mark).toContain("stroke-dasharray");
    expect(mark).not.toContain(DIAMOND);
  });

  it("keeps the ordinary duotone rendering for other cards", () => {
    const glyph = getDiagramGlyph("base")!;
    const html = iconGroupFor("base", glyph, 16, 10, 70);
    expect(html).toContain(DIAMOND);
    expect(html).not.toContain("data-archimate-mark");
  });

  it("pins the base application hues adapted to both themes", () => {
    expect(ARCHIMATE_LAYER_HUES.application).toEqual({ light: "#4D7DD1", dark: "#7BA3E0" });
    expect(ARCHIMATE_M1_SPECIMEN.applicationHues).toEqual({ light: "#4D7DD1", dark: "#7BA3E0" });
  });
});
