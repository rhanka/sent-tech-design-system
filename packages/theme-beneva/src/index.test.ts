import { describe, it, expect } from "vitest";
import { compileTheme } from "@sentropic/design-system-themes";
import type { createComponent } from "@sentropic/design-system-themes";
import { benevaTheme } from "./index.js";

type ThemeComponent = ReturnType<typeof createComponent>;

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

  it("emits the measured Matter fonts", () => {
    const css = compileTheme(benevaTheme);
    expect(css).toContain("matter-regular");
    expect(css).toContain("matter-semibold");
  });
});
