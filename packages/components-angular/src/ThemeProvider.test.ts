import "@angular/compiler";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider } from "../dist/ThemeProvider.js";

/**
 * The rejection branches of `ThemeProvider.applyTheme`. Themes arrive as JSON
 * from apps, so an invalid theme — or an invalid compile option — must render
 * without a style element instead of throwing, and must remove the style it
 * installed earlier. The vitest environment is node, so a minimal fake
 * document records what applyTheme injects and removes.
 */
describe("ThemeProvider (angular) rejection branches", () => {
  const created: Array<{ attrs: Map<string, string>; textContent: string; parentNode: unknown }> = [];

  afterEach(() => {
    created.length = 0;
    vi.unstubAllGlobals();
  });

  function stubDocument() {
    const head = {
      appendChild: (el: { parentNode: unknown }) => {
        el.parentNode = head;
      },
      removeChild: (el: { parentNode: unknown }) => {
        el.parentNode = null;
      },
    };
    vi.stubGlobal("document", {
      head,
      createElement: () => {
        const el = {
          attrs: new Map<string, string>(),
          textContent: "",
          parentNode: null as unknown,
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

  it("rejects an unsafe namespace before rendering, without throwing", () => {
    stubDocument();
    const provider = new ThemeProvider();
    provider.namespace = "bad namespace";
    expect(() => provider.ngOnInit()).not.toThrow();
    expect(created).toHaveLength(0);
  });

  it("removes the style it installed when the namespace becomes invalid", () => {
    stubDocument();
    const provider = new ThemeProvider();
    provider.ngOnInit();
    expect(created).toHaveLength(1);
    expect(created[0].parentNode).not.toBeNull();
    provider.namespace = "bad namespace";
    expect(() => provider.ngOnChanges()).not.toThrow();
    expect(created[0].parentNode).toBeNull();
  });
});
