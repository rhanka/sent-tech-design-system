import { signal } from "@preact/signals";
import { compileTheme, forgeTheme, sentTechTheme } from "@sentropic/design-system-themes";
import { cleanup, render, screen, waitFor } from "@testing-library/preact";
import { useEffect, useLayoutEffect } from "preact/hooks";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "./Button.js";
import { ThemeProvider } from "./ThemeProvider.js";

afterEach(cleanup);

const styleSelector = `style[data-st-theme-provider="${sentTechTheme.id}"]`;

describe("ThemeProvider (Preact)", () => {
  it("scopes its children and injects the compiled theme CSS", () => {
    render(
      <ThemeProvider theme={sentTechTheme}>
        <Button>Inside</Button>
      </ThemeProvider>,
    );
    const wrapper = screen.getByRole("button", { name: "Inside" }).parentElement;
    expect(wrapper?.getAttribute("data-st-theme")).toBe(sentTechTheme.id);
    const style = document.head.querySelector(styleSelector);
    expect(style?.textContent).toContain(`[data-st-theme="${sentTechTheme.id}"]`);
    expect(style?.textContent).toContain("--st-semantic-text-primary");
  });

  it("runs in the layout phase: a child layout effect does not see the stylesheet yet", () => {
    let seenByLayoutEffect: boolean | undefined;
    function Probe() {
      useLayoutEffect(() => {
        seenByLayoutEffect = document.head.querySelector(styleSelector) !== null;
      }, []);
      return null;
    }
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    // Documents the runtime difference. React runs insertion effects before
    // every layout effect, so a child would see the stylesheet. Preact has no
    // insertion phase: the adapter maps it to the layout phase, which runs
    // children first.
    expect(seenByLayoutEffect).toBe(false);
    expect(document.head.querySelector(styleSelector)).not.toBeNull();
  });

  it("removes the stylesheet it created on unmount", () => {
    const { unmount } = render(<ThemeProvider>Body</ThemeProvider>);
    expect(document.head.querySelector(styleSelector)).not.toBeNull();
    unmount();
    expect(document.head.querySelector(styleSelector)).toBeNull();
  });

  it("reuses a pre-existing theme stylesheet in place and preserves it on unmount", () => {
    const preExisting = document.createElement("style");
    preExisting.dataset.stThemeProvider = sentTechTheme.id;
    document.head.appendChild(preExisting);
    try {
      const { unmount } = render(<ThemeProvider theme={sentTechTheme}>Body</ThemeProvider>);
      expect(document.head.querySelectorAll(styleSelector)).toHaveLength(1);
      expect(preExisting.textContent).toContain(`[data-st-theme="${sentTechTheme.id}"]`);
      unmount();
      expect(document.head.contains(preExisting)).toBe(true);
    } finally {
      preExisting.remove();
    }
  });

  it("accepts a signal for `theme` and swaps the scoped theme and stylesheet post-mount", async () => {
    const theme = signal(sentTechTheme);
    const { container, unmount } = render(
      <ThemeProvider theme={theme}>
        <span data-testid="themed-child">Body</span>
      </ThemeProvider>,
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper?.getAttribute("data-st-theme")).toBe(sentTechTheme.id);
    expect(document.head.querySelector(styleSelector)?.textContent).toContain(`[data-st-theme="${sentTechTheme.id}"]`);
    const customId = "p5-signal-theme";
    theme.value = { ...sentTechTheme, id: customId };
    const customSelector = `style[data-st-theme-provider="${customId}"]`;
    await waitFor(() => expect(wrapper?.getAttribute("data-st-theme")).toBe(customId));
    expect(document.head.querySelector(styleSelector)).toBeNull();
    expect(document.head.querySelector(customSelector)?.textContent).toContain(`[data-st-theme="${customId}"]`);
    unmount();
    expect(document.head.querySelector(customSelector)).toBeNull();
  });

  it("accepts a signal for `namespace` and recompiles the stylesheet post-mount", async () => {
    const namespace = signal("st");
    const { unmount } = render(<ThemeProvider namespace={namespace}>Body</ThemeProvider>);
    const before = document.head.querySelector(styleSelector)?.textContent ?? "";
    expect(before).toContain("--st-semantic-text-primary");
    namespace.value = "p5ns";
    await waitFor(() => {
      const after = document.head.querySelector(styleSelector)?.textContent ?? "";
      expect(after).toContain("--p5ns-semantic-text-primary");
      expect(after).not.toContain("--st-semantic-text-primary");
    });
    unmount();
    expect(document.head.querySelector(styleSelector)).toBeNull();
  });

  // Tenant-theme parity with `components-react/src/ThemeProvider.tsx` and the
  // Svelte provider: the accepted input is a `TenantTheme` of
  // `@sentropic/design-system-themes` (id, label, mode, tokens, optional
  // tokensDark), the stylesheet is `compileTheme(theme, { selector:
  // [data-st-theme="<id>"], namespace })` and the wrapper carries
  // `data-st-theme="<id>"`. Pinned on a second tenant theme (forge), not the
  // default, so narrowing the input to `sentTechTheme` fails here.
  it("accepts any tenant theme of the themes package and compiles it with the React options", () => {
    const forgeSelector = `style[data-st-theme-provider="${forgeTheme.id}"]`;
    const { unmount } = render(
      <ThemeProvider theme={forgeTheme}>
        <span data-testid="forge-child">Body</span>
      </ThemeProvider>,
    );
    const wrapper = screen.getByTestId("forge-child").parentElement;
    expect(wrapper?.getAttribute("data-st-theme")).toBe(forgeTheme.id);
    expect(document.head.querySelector(forgeSelector)?.textContent).toBe(
      compileTheme(forgeTheme, { selector: `[data-st-theme="${forgeTheme.id}"]`, namespace: "st" }),
    );
    unmount();
    expect(document.head.querySelector(forgeSelector)).toBeNull();
  });

  it("defaults the namespace like React and Svelte, and honours a custom one", () => {
    const forgeSelector = `style[data-st-theme-provider="${forgeTheme.id}"]`;
    const { unmount } = render(<ThemeProvider theme={forgeTheme}>Body</ThemeProvider>);
    expect(document.head.querySelector(forgeSelector)?.textContent).toContain("--st-semantic-text-primary");
    unmount();
    render(<ThemeProvider theme={forgeTheme} namespace="acme">Body</ThemeProvider>);
    const custom = document.head.querySelector(forgeSelector)?.textContent ?? "";
    expect(custom).toContain("--acme-semantic-text-primary");
    expect(custom).not.toContain("--st-semantic-text-primary");
  });

  it("swaps one tenant theme for another without leaving the first stylesheet behind", async () => {
    const theme = signal(sentTechTheme);
    const { unmount } = render(<ThemeProvider theme={theme}>Body</ThemeProvider>);
    const forgeSelector = `style[data-st-theme-provider="${forgeTheme.id}"]`;
    expect(document.head.querySelector(styleSelector)).not.toBeNull();
    theme.value = forgeTheme;
    await waitFor(() => expect(document.head.querySelector(forgeSelector)).not.toBeNull());
    expect(document.head.querySelector(styleSelector)).toBeNull();
    unmount();
    expect(document.head.querySelector(forgeSelector)).toBeNull();
  });

  // Review r1, P2: two providers sharing a theme id used to lose their
  // stylesheet when the first one unmounted, because ownership followed the
  // component that happened to create the element. Ownership is now reference
  // counted, so the sheet outlives every owner.
  it("keeps a shared stylesheet until the last provider of that theme unmounts", () => {
    const first = render(<ThemeProvider theme={sentTechTheme}>First</ThemeProvider>);
    const second = render(<ThemeProvider theme={sentTechTheme}>Second</ThemeProvider>);
    const third = render(<ThemeProvider theme={sentTechTheme}>Third</ThemeProvider>);
    expect(document.head.querySelectorAll(styleSelector)).toHaveLength(1);

    first.unmount();
    expect(document.head.querySelector(styleSelector)).not.toBeNull();
    second.unmount();
    expect(document.head.querySelector(styleSelector)).not.toBeNull();
    third.unmount();
    expect(document.head.querySelector(styleSelector)).toBeNull();
  });

  it("removes a shared stylesheet exactly once, and never a sheet it did not create", () => {
    const xrefTheme = { ...sentTechTheme, id: "p2-shared-owner" };
    const first = render(<ThemeProvider theme={xrefTheme}>First</ThemeProvider>);
    expect(document.head.querySelectorAll(`style[data-st-theme-provider="${xrefTheme.id}"]`)).toHaveLength(1);
    first.unmount();
    expect(document.head.querySelector(`style[data-st-theme-provider="${xrefTheme.id}"]`)).toBeNull();

    const preExisting = document.createElement("style");
    preExisting.dataset.stThemeProvider = xrefTheme.id;
    document.head.appendChild(preExisting);
    try {
      const a = render(<ThemeProvider theme={xrefTheme}>A</ThemeProvider>);
      const b = render(<ThemeProvider theme={xrefTheme}>B</ThemeProvider>);
      a.unmount();
      expect(document.head.contains(preExisting)).toBe(true);
      b.unmount();
      expect(document.head.contains(preExisting)).toBe(true);
    } finally {
      preExisting.remove();
    }
  });

  // The supported pattern of a theme-dependent measurement: a passive effect,
  // which Preact flushes after the provider's (layout-phase) insertion effect.
  // The case above pins the limitation this works around.
  it("exposes the stylesheet to a child passive effect, the documented measurement phase", () => {
    let seenByLayoutEffect: boolean | undefined;
    let seenByPassiveEffect: boolean | undefined;
    function Probe() {
      useLayoutEffect(() => {
        seenByLayoutEffect = document.head.querySelector(styleSelector) !== null;
      }, []);
      useEffect(() => {
        seenByPassiveEffect = document.head.querySelector(styleSelector) !== null;
      }, []);
      return null;
    }
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(seenByLayoutEffect).toBe(false);
    expect(seenByPassiveEffect).toBe(true);
  });
});
