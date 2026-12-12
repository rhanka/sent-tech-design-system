import { render } from "@testing-library/svelte";
import { entropicTheme, forgeTheme, sentTechTheme } from "@sentropic/design-system-themes";
import { createRawSnippet } from "svelte";
import { describe, expect, it } from "vitest";
import ThemeProvider from "./ThemeProvider.svelte";

const child = createRawSnippet(() => ({ render: () => `<span>inside</span>` }));

describe("ThemeProvider", () => {
  for (const theme of [sentTechTheme, forgeTheme, entropicTheme]) {
    it(`renders the valid ${theme.id} theme with its style element`, () => {
      const { container } = render(ThemeProvider, { props: { theme, children: child } });
      const style = document.head.querySelector(`style[data-st-theme-provider="${theme.id}"]`);
      expect(style?.textContent).toContain(`[data-st-theme="${theme.id}"]`);
      expect(style?.textContent).toContain("--st-semantic-text-primary");
      expect(container.querySelector("span")?.textContent).toBe("inside");
    });
  }

  it("renders children without a style element for an invalid theme", () => {
    const invalidTheme = {
      id: "probe",
      label: "Probe",
      mode: "light",
      tokens: { probe: { color: "red;}body{color:red" } },
    } as unknown as typeof sentTechTheme;
    const { container } = render(ThemeProvider, { props: { theme: invalidTheme, children: child } });
    expect(container.querySelector("span")?.textContent).toBe("inside");
    expect(document.head.querySelector('style[data-st-theme-provider="probe"]')).toBeNull();
  });
});
