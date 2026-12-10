import "@angular/compiler";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider } from "../dist/ThemeProvider.js";

/**
 * The invalid-theme branch of `ThemeProvider.applyTheme`. Themes arrive as
 * JSON from apps, so an invalid theme must render without a style element
 * instead of throwing, matching the Svelte provider. The vitest environment
 * is node, so a minimal fake document records what applyTheme would inject.
 */
describe("ThemeProvider (angular) invalid tenant theme", () => {
  const created: Array<{ attrs: Map<string, string>; textContent: string }> = [];

  afterEach(() => {
    created.length = 0;
    vi.unstubAllGlobals();
  });

  function stubDocument() {
    vi.stubGlobal("document", {
      head: { appendChild: () => undefined },
      createElement: () => {
        const el = {
          attrs: new Map<string, string>(),
          textContent: "",
          parentNode: null,
          setAttribute(name: string, value: string) {
            el.attrs.set(name, value);
          },
        };
        created.push(el);
        return el;
      },
    });
  }

  it("does not throw and injects no style element for an invalid theme", () => {
    stubDocument();
    const provider = new ThemeProvider();
    provider.theme = {
      id: "probe",
      label: "Probe",
      mode: "light",
      tokens: { probe: { color: "red;}body{color:red" } },
    } as unknown as ThemeProvider["theme"];
    expect(() => provider.ngOnInit()).not.toThrow();
    expect(created).toHaveLength(0);
  });

  it("still injects the compiled CSS for the default valid theme", () => {
    stubDocument();
    const provider = new ThemeProvider();
    provider.ngOnInit();
    expect(created).toHaveLength(1);
    expect(created[0].textContent).toContain('[data-st-theme="sent-tech"]');
  });
});
