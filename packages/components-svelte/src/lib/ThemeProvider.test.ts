import { render } from "@testing-library/svelte";
import { entropicTheme, forgeTheme, sentTechTheme } from "@sentropic/design-system-themes";
import { createRawSnippet } from "svelte";
import { describe, expect, it } from "vitest";
import ThemeProvider from "./ThemeProvider.svelte";

const child = createRawSnippet(() => ({ render: () => `<span>inside</span>` }));

describe("ThemeProvider", () => {
  it("applies the theme sans-serif font to the wrapper", () => {
    const { container } = render(ThemeProvider, { props: { theme: sentTechTheme, children: child } });
    const wrapper = container.querySelector('[data-st-theme="sent-tech"]')!;
    const typography = getComputedStyle(wrapper);
    // jsdom can leave var() unresolved in computed font-family.
    expect(typography.fontFamily.replace("var(--st-font-sans)", typography.getPropertyValue("--st-font-sans")))
      .toMatch(/^"?Inter"?,.*sans-serif$/);
  });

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

  it("rejects an unsafe namespace before rendering, without throwing", () => {
    let view: ReturnType<typeof render> | undefined;
    expect(() => {
      view = render(ThemeProvider, {
        props: { theme: sentTechTheme, namespace: "bad namespace", children: child },
      });
    }).not.toThrow();
    expect(view?.container.querySelector("span")?.textContent).toBe("inside");
    expect(document.head.querySelector(`style[data-st-theme-provider="${sentTechTheme.id}"]`)).toBeNull();
  });

  it("drops the injected style when the namespace becomes invalid", async () => {
    const { container, rerender } = render(ThemeProvider, { props: { theme: sentTechTheme, children: child } });
    expect(document.head.querySelector(`style[data-st-theme-provider="${sentTechTheme.id}"]`)).not.toBeNull();
    await rerender({ theme: sentTechTheme, namespace: "bad namespace", children: child });
    expect(document.head.querySelector(`style[data-st-theme-provider="${sentTechTheme.id}"]`)).toBeNull();
    expect(container.querySelector("span")?.textContent).toBe("inside");
  });
});
