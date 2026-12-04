import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pageCss = readFileSync(new URL("../src/element/dom/dossier-page.css", import.meta.url), "utf8");
const engineCss = readFileSync(new URL("../src/element/dom/engines/dossier.css", import.meta.url), "utf8");

describe("dossier page full width with prose-only reading measure (defect C)", () => {
  it("takes the full available width instead of a 72ch column", () => {
    const page = pageCss.match(/\[data-st-dossier-page\]\s*\{[^}]*\}/);
    expect(page).not.toBeNull();
    expect(page![0]).not.toContain("72ch");
    expect(page![0]).toMatch(/width:\s*100%/);
    expect(page![0]).toMatch(/max-width:\s*none/);
  });

  it("limits the reading measure to prose blocks, never diagrams, tables, option grids or the answer", () => {
    const prose = pageCss.match(/\.st-dossier__prose,\s*\.st-dossier__questionContext,\s*\.st-dossier__optionBody\s*\{[^}]*\}/);
    expect(prose).not.toBeNull();
    expect(prose![0]).toContain("72ch");
    for (const selector of [
      ".st-dossier__diagram",
      ".st-dossier__options",
      ".st-dossier__questionAnswer",
      ".st-dossier__diagramProcessTable",
    ]) {
      const rule = pageCss.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^{]*\\{[^}]*\\}`));
      if (rule !== null) expect(rule[0]).not.toContain("72ch");
    }
    expect(engineCss).not.toContain("72ch");
  });
  it("keeps the provenance SVG at natural size and supports forced colors", () => {
    const viewport = pageCss.match(/\.st-dossier__diagramViewport\s*>\s*svg\s*\{[^}]*\}/);
    expect(viewport?.[0]).toContain("width: auto");
    expect(viewport?.[0]).toContain("height: auto");
    expect(pageCss).toContain("touch-action: pinch-zoom");
    expect(pageCss).toContain("@media (forced-colors: active)");
  });
});
