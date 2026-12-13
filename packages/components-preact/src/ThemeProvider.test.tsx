import { signal } from "@preact/signals";
import { compileTheme, forgeTheme, sentTechTheme } from "@sentropic/design-system-themes";
import { cleanup, render, screen, waitFor } from "@testing-library/preact";
import { useEffect, useLayoutEffect } from "preact/hooks";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "./Button.js";
import { ThemeProvider } from "./ThemeProvider.js";

afterEach(cleanup);

const styleSelector = `style[data-st-theme-provider="${sentTechTheme.id}"]`;

/** The sheet of one theme CONFIGURATION: the id alone no longer identifies it. */
const styleSelectorFor = (id: string, namespace = "st") =>
  `style[data-st-theme-provider="${id}"][data-st-theme-namespace="${namespace}"]`;

/** The scope selector the provider compiles a configuration to. */
const scopeFor = (id: string, namespace = "st") =>
  `[data-st-theme="${id}"][data-st-theme-namespace="${namespace}"]`;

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

  it("reuses a pre-existing sheet of its own configuration in place and preserves it on unmount", () => {
    const preExisting = document.createElement("style");
    preExisting.dataset.stThemeProvider = sentTechTheme.id;
    preExisting.dataset.stThemeNamespace = "st";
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
      compileTheme(forgeTheme, { selector: scopeFor(forgeTheme.id), namespace: "st" }),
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

  // Review r2, P2-2: ownership followed the theme id, so a second provider of
  // the same theme with another namespace overwrote the first one's CSS, and
  // the unmount of either one left the survivor with the wrong variables.
  // Ownership AND CSS scope are now keyed by the whole configuration.
  it("gives two providers of one theme with different namespaces one sheet each, scoped to its own subtree", () => {
    const stSelector = styleSelectorFor(forgeTheme.id, "st");
    const acmeSelector = styleSelectorFor(forgeTheme.id, "acme");
    const stCss = compileTheme(forgeTheme, { selector: scopeFor(forgeTheme.id, "st"), namespace: "st" });
    const acmeCss = compileTheme(forgeTheme, { selector: scopeFor(forgeTheme.id, "acme"), namespace: "acme" });

    const st = render(
      <ThemeProvider theme={forgeTheme}>
        <span data-testid="st-child">St</span>
      </ThemeProvider>,
    );
    const acme = render(
      <ThemeProvider theme={forgeTheme} namespace="acme">
        <span data-testid="acme-child">Acme</span>
      </ThemeProvider>,
    );

    expect(
      document.head.querySelectorAll(`style[data-st-theme-provider="${forgeTheme.id}"]`),
    ).toHaveLength(2);
    const stStyle = document.head.querySelector(stSelector);
    const acmeStyle = document.head.querySelector(acmeSelector);
    // Neither sheet carries the other's CSS: no overwrite, no shared element.
    expect(stStyle?.textContent).toBe(stCss);
    expect(acmeStyle?.textContent).toBe(acmeCss);
    expect(stStyle?.textContent).toContain("--st-semantic-text-primary");
    expect(stStyle?.textContent).not.toContain("--acme-semantic-text-primary");
    expect(acmeStyle?.textContent).toContain("--acme-semantic-text-primary");
    expect(acmeStyle?.textContent).not.toContain("--st-semantic-text-primary");
    // Each wrapper matches the scope of its own configuration only.
    for (const [testId, namespace] of [["st-child", "st"], ["acme-child", "acme"]]) {
      const wrapper = screen.getByTestId(testId).parentElement;
      expect(wrapper?.getAttribute("data-st-theme")).toBe(forgeTheme.id);
      expect(wrapper?.getAttribute("data-st-theme-namespace")).toBe(namespace);
    }

    // Unmount order 1: the default-namespace provider goes first.
    st.unmount();
    expect(document.head.querySelector(stSelector)).toBeNull();
    expect(document.head.querySelector(acmeSelector)?.textContent).toBe(acmeCss);
    acme.unmount();
    expect(document.head.querySelector(acmeSelector)).toBeNull();
  });

  it("keeps the surviving configuration intact when the other namespace unmounts first", () => {
    const stSelector = styleSelectorFor(forgeTheme.id, "st");
    const acmeSelector = styleSelectorFor(forgeTheme.id, "acme");
    const stCss = compileTheme(forgeTheme, { selector: scopeFor(forgeTheme.id, "st"), namespace: "st" });
    const st = render(<ThemeProvider theme={forgeTheme}>St</ThemeProvider>);
    const acme = render(<ThemeProvider theme={forgeTheme} namespace="acme">Acme</ThemeProvider>);

    // Unmount order 2: the custom namespace goes first.
    acme.unmount();
    expect(document.head.querySelector(acmeSelector)).toBeNull();
    expect(document.head.querySelector(stSelector)?.textContent).toBe(stCss);
    st.unmount();
    expect(document.head.querySelector(stSelector)).toBeNull();
  });

  it("adopts only the sheet of its own configuration and never removes a foreign one", () => {
    const forgeAcme = styleSelectorFor(forgeTheme.id, "acme");
    const foreign = document.createElement("style");
    foreign.dataset.stThemeProvider = forgeTheme.id;
    foreign.dataset.stThemeNamespace = "acme";
    foreign.textContent = "[data-st-theme] { --acme-handwritten: 1; }";
    document.head.appendChild(foreign);
    try {
      const { unmount } = render(<ThemeProvider theme={forgeTheme}>Body</ThemeProvider>);
      expect(
        document.head.querySelectorAll(`style[data-st-theme-provider="${forgeTheme.id}"]`),
      ).toHaveLength(2);
      expect(foreign.textContent).toBe("[data-st-theme] { --acme-handwritten: 1; }");
      unmount();
      expect(document.head.contains(foreign)).toBe(true);
      expect(document.head.querySelector(styleSelectorFor(forgeTheme.id, "st"))).toBeNull();
      expect(document.head.querySelector(forgeAcme)).toBe(foreign);
    } finally {
      foreign.remove();
    }
  });

  // Review r4, P2: adopting a sheet that carries no namespace attribute
  // rewrote it and stamped the attribute on it, so a React, Vue or Angular page
  // that already had its theme stylesheet lost it as soon as a Preact island
  // mounted: those wrappers carry `data-st-theme` alone and stop matching a
  // compound scope. A foreign sheet is now left exactly as it is, and the
  // provider adds a sheet of its own beside it. Computed style is read BEFORE
  // mounting, DURING coexistence and AFTER unmounting, because that is what the
  // foreign page actually loses.
  it("leaves another port's namespace-less sheet untouched and adds its own, before, during and after", () => {
    const themeId = "r4-mixed-port";
    const theme = { ...forgeTheme, id: themeId };
    const FOREIGN_COLOR = "rgb(11, 22, 33)";

    // What `-react`, `-vue` and `-angular` emit: the id, no namespace attribute,
    // and a scope on `[data-st-theme]` alone.
    const foreignSheet = document.createElement("style");
    foreignSheet.dataset.stThemeProvider = themeId;
    foreignSheet.textContent = `[data-st-theme="${themeId}"] .r4-foreign-probe { color: ${FOREIGN_COLOR}; }`;
    document.head.appendChild(foreignSheet);
    const foreignCss = foreignSheet.textContent;

    // The foreign port's own wrapper, outside the provider's subtree.
    const foreignHost = document.createElement("div");
    foreignHost.dataset.stTheme = themeId;
    const foreignProbe = document.createElement("span");
    foreignProbe.className = "r4-foreign-probe";
    foreignProbe.textContent = "Foreign port";
    foreignHost.appendChild(foreignProbe);
    document.body.appendChild(foreignHost);

    const foreignColor = () => getComputedStyle(foreignProbe).color;
    const ownSheet = () => document.head.querySelector(styleSelectorFor(themeId, "st"));

    try {
      // 1. Before mounting: the foreign sheet styles its own page.
      expect(foreignColor()).toBe(FOREIGN_COLOR);

      // 2. During coexistence: same sheet, same bytes, same computed style, and
      //    a second, Preact-owned sheet that carries the compound scope.
      const { unmount } = render(
        <ThemeProvider theme={theme}>
          <span className="r4-preact-probe">Preact</span>
        </ThemeProvider>,
      );
      expect(document.head.contains(foreignSheet)).toBe(true);
      expect(foreignColor()).toBe(FOREIGN_COLOR);
      expect(foreignSheet.textContent).toBe(foreignCss);
      expect(foreignSheet.hasAttribute("data-st-theme-namespace")).toBe(false);
      expect(ownSheet()).not.toBeNull();
      expect(ownSheet()).not.toBe(foreignSheet);
      expect(ownSheet()?.textContent).toContain(`[data-st-theme="${themeId}"][data-st-theme-namespace="st"]`);
      expect(document.head.querySelectorAll(`style[data-st-theme-provider="${themeId}"]`)).toHaveLength(2);
      expect(foreignColor()).toBe(FOREIGN_COLOR);

      // 3. After unmounting: the Preact sheet is gone, the foreign one and its
      //    computed style are not.
      unmount();
      expect(ownSheet()).toBeNull();
      expect(document.head.contains(foreignSheet)).toBe(true);
      expect(foreignSheet.textContent).toBe(foreignCss);
      expect(foreignColor()).toBe(FOREIGN_COLOR);
    } finally {
      foreignHost.remove();
      foreignSheet.remove();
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
