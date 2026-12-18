// @vitest-environment jsdom
import "@angular/compiler";
import { createComponent, provideZonelessChangeDetection } from "@angular/core";
import { createApplication } from "@angular/platform-browser";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider } from "../dist/ThemeProvider.js";

it("applies the theme sans-serif font to the wrapper", async () => {
  const app = await createApplication({ providers: [provideZonelessChangeDetection()] });
  const host = document.createElement("st-theme-provider");
  document.body.append(host);
  try {
    const provider = createComponent(ThemeProvider, { environmentInjector: app.injector, hostElement: host });
    app.attachView(provider.hostView);
    app.tick();

    const typography = getComputedStyle(host.querySelector('[data-st-theme="sent-tech"]')!);
    // jsdom can leave var() unresolved in computed font-family.
    expect(typography.fontFamily.replace("var(--st-font-sans)", typography.getPropertyValue("--st-font-sans")))
      .toMatch(/^"?Inter"?,.*sans-serif$/);
  } finally {
    app.destroy();
    host.remove();
  }
});

/**
 * The rejection branches of `ThemeProvider.applyTheme`. Themes arrive as JSON
 * from apps, so an invalid theme — or an invalid compile option — must render
 * without a style element instead of throwing, and must remove the style it
 * installed earlier. A minimal fake document records what applyTheme injects
 * and removes.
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
