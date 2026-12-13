import { signal } from "@preact/signals";
import { compileTheme, forgeTheme, sentTechTheme } from "@sentropic/design-system-themes";
import { cleanup, render, screen, waitFor } from "@testing-library/preact";
import { useEffect, useLayoutEffect } from "preact/hooks";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "./Button.js";
import { ThemeProvider } from "./ThemeProvider.js";

afterEach(cleanup);

// This port's ownership attribute (review r5, P2). It is not
// `data-st-theme-provider`: that is the attribute `-react`, `-vue` and
// `-angular` write AND adopt by, so a Preact sheet carrying it can be taken
// over by a port that mounts later and then deleted by this provider's unmount.
const OWNERSHIP_ATTRIBUTE = "data-st-theme-preact";
/** The attribute every other port writes and adopts by. */
const OTHER_PORT_ATTRIBUTE = "data-st-theme-provider";
/** The colour another port's page keeps for as long as its sheet survives. */
const FOREIGN_PORT_COLOR = "rgb(41, 52, 63)";

const styleSelector = `style[${OWNERSHIP_ATTRIBUTE}="${sentTechTheme.id}"]`;

/** The sheet of one theme CONFIGURATION: the id alone no longer identifies it. */
const styleSelectorFor = (id: string, namespace = "st") =>
  `style[${OWNERSHIP_ATTRIBUTE}="${id}"][data-st-theme-namespace="${namespace}"]`;

/**
 * The stylesheet lifecycle of another port, reproduced from
 * `packages/components-react/src/ThemeProvider.tsx:16-32` (`-vue` and `-angular` are the
 * same three lines): adopt whatever `style[data-st-theme-provider="<id>"]`
 * returns, rewrite its content, and remove the element on unmount only when it
 * created it. Driving it from this suite is what makes the two directions of
 * the isolation symmetric under test: with a distinct ownership attribute the
 * lookup finds nothing, so the other port creates its own sheet and this
 * provider can neither reach nor remove it.
 */
function acquireOtherPortSheet(themeId: string, css: string) {
  const existing = document.head.querySelector<HTMLStyleElement>(`style[${OTHER_PORT_ATTRIBUTE}="${themeId}"]`);
  const element = existing ?? document.createElement("style");
  element.setAttribute(OTHER_PORT_ATTRIBUTE, themeId);
  element.textContent = css;
  if (existing === null) document.head.appendChild(element);
  return {
    element,
    dispose: () => {
      if (existing === null && element.parentNode !== null) element.parentNode.removeChild(element);
    },
  };
}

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

  it("renders children without a style element for an invalid tenant theme", () => {
    const invalidTheme = {
      id: "probe",
      label: "Probe",
      mode: "light",
      tokens: { probe: { color: "red;}body{color:red" } },
    } as unknown as typeof sentTechTheme;
    render(
      <ThemeProvider theme={invalidTheme}>
        <Button>Still here</Button>
      </ThemeProvider>,
    );
    expect(screen.getByRole("button", { name: "Still here" })).toBeTruthy();
    expect(document.head.querySelector('style[data-st-theme-provider="probe"]')).toBeNull();
  });

  it("rejects an unsafe namespace before rendering, without throwing", () => {
    expect(() =>
      render(
        <ThemeProvider theme={sentTechTheme} namespace="bad namespace">
          <Button>Barely here</Button>
        </ThemeProvider>,
      ),
    ).not.toThrow();
    expect(screen.getByRole("button", { name: "Barely here" })).toBeTruthy();
    expect(document.head.querySelector(styleSelector)).toBeNull();
  });

  it("removes the style it installed when the namespace becomes invalid", async () => {
    const namespace = signal("st");
    const { unmount } = render(
      <ThemeProvider theme={sentTechTheme} namespace={namespace}>
        <Button>Inside</Button>
      </ThemeProvider>,
    );
    expect(document.head.querySelector(styleSelector)).not.toBeNull();
    namespace.value = "bad namespace";
    await waitFor(() => expect(document.head.querySelector(styleSelector)).toBeNull());
    unmount();
    expect(document.head.querySelector(styleSelector)).toBeNull();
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
    preExisting.setAttribute(OWNERSHIP_ATTRIBUTE, sentTechTheme.id);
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
    const customSelector = `style[${OWNERSHIP_ATTRIBUTE}="${customId}"]`;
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
    const forgeSelector = `style[${OWNERSHIP_ATTRIBUTE}="${forgeTheme.id}"]`;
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
    const forgeSelector = `style[${OWNERSHIP_ATTRIBUTE}="${forgeTheme.id}"]`;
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
    const forgeSelector = `style[${OWNERSHIP_ATTRIBUTE}="${forgeTheme.id}"]`;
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
    expect(document.head.querySelectorAll(`style[${OWNERSHIP_ATTRIBUTE}="${xrefTheme.id}"]`)).toHaveLength(1);
    first.unmount();
    expect(document.head.querySelector(`style[${OWNERSHIP_ATTRIBUTE}="${xrefTheme.id}"]`)).toBeNull();

    const preExisting = document.createElement("style");
    preExisting.setAttribute(OWNERSHIP_ATTRIBUTE, xrefTheme.id);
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
      document.head.querySelectorAll(`style[${OWNERSHIP_ATTRIBUTE}="${forgeTheme.id}"]`),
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
    foreign.setAttribute(OWNERSHIP_ATTRIBUTE, forgeTheme.id);
    foreign.dataset.stThemeNamespace = "acme";
    foreign.textContent = "[data-st-theme] { --acme-handwritten: 1; }";
    document.head.appendChild(foreign);
    try {
      const { unmount } = render(<ThemeProvider theme={forgeTheme}>Body</ThemeProvider>);
      expect(
        document.head.querySelectorAll(`style[${OWNERSHIP_ATTRIBUTE}="${forgeTheme.id}"]`),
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
    foreignSheet.setAttribute(OTHER_PORT_ATTRIBUTE, themeId);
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
      // One sheet per port, each under its own ownership attribute: the foreign
      // element is not counted as this port's, and this port's is invisible to
      // the selector the foreign port adopts by.
      expect(document.head.querySelectorAll(`style[${OTHER_PORT_ATTRIBUTE}="${themeId}"]`)).toHaveLength(1);
      expect(document.head.querySelectorAll(`style[${OWNERSHIP_ATTRIBUTE}="${themeId}"]`)).toHaveLength(1);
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

  // Review r5, P2: the isolation was asymmetric. `-react`, `-vue` and
  // `-angular` adopt by `style[data-st-theme-provider="<id>"]`; for as long as
  // this port wrote that attribute, a port mounting AFTER a Preact provider
  // adopted the Preact element, overwrote it with the id-only scope, and this
  // provider's unmount then removed a sheet the other page still relied on.
  // The ownership attribute is now disjoint, so each port reaches its own
  // sheet and only its own — in every mounting and unmounting order.
  it("writes an ownership attribute no other port matches, and never writes theirs", () => {
    const themeId = "r5-ownership";
    const { unmount } = render(<ThemeProvider theme={{ ...forgeTheme, id: themeId }}>Body</ThemeProvider>);
    const sheet = document.head.querySelector(styleSelectorFor(themeId));
    expect(sheet?.getAttribute(OWNERSHIP_ATTRIBUTE)).toBe(themeId);
    expect(sheet?.hasAttribute(OTHER_PORT_ATTRIBUTE)).toBe(false);
    // The selector the other three ports adopt by finds nothing, which is what
    // stops them from overwriting this sheet.
    expect(document.head.querySelector(`style[${OTHER_PORT_ATTRIBUTE}="${themeId}"]`)).toBeNull();
    unmount();
    expect(document.head.querySelector(`style[${OWNERSHIP_ATTRIBUTE}="${themeId}"]`)).toBeNull();
  });

  // The matrix below runs the two ports against each other: `otherFirst` picks
  // the mounting order, the test picks the unmounting order, and both are read
  // on the surviving sheet's bytes, its element identity and the computed style
  // of the other port's own wrapper.
  function crossPortFixture(themeId: string) {
    const theme = { ...forgeTheme, id: themeId };
    const css = `[data-st-theme="${themeId}"] .r5-foreign-probe { color: ${FOREIGN_PORT_COLOR}; }`;
    const host = document.createElement("div");
    host.dataset.stTheme = themeId;
    const probe = document.createElement("span");
    probe.className = "r5-foreign-probe";
    probe.textContent = "Other port";
    host.appendChild(probe);
    document.body.appendChild(host);
    return { theme, css, color: () => getComputedStyle(probe).color, cleanup: () => host.remove() };
  }

  function mountBothPorts(themeId: string, otherFirst: boolean) {
    const fixture = crossPortFixture(themeId);
    const mounted = otherFirst ? acquireOtherPortSheet(themeId, fixture.css) : null;
    const preact = render(<ThemeProvider theme={fixture.theme}>Preact port</ThemeProvider>);
    const other = mounted ?? acquireOtherPortSheet(themeId, fixture.css);
    // Both mounted: one element per port, one ownership attribute each, and the
    // other port's sheet adopted nothing of this one (and vice versa).
    expect(document.head.querySelectorAll(`style[${OWNERSHIP_ATTRIBUTE}="${themeId}"]`)).toHaveLength(1);
    expect(document.head.querySelectorAll(`style[${OTHER_PORT_ATTRIBUTE}="${themeId}"]`)).toHaveLength(1);
    expect(document.head.querySelector(`style[${OWNERSHIP_ATTRIBUTE}="${themeId}"]`)).not.toBe(other.element);
    expect(other.element.textContent).toBe(fixture.css);
    expect(fixture.color()).toBe(FOREIGN_PORT_COLOR);
    return { fixture, preact, other };
  }

  it("unmounts without taking the other port's sheet with it, in both mounting orders", () => {
    for (const otherFirst of [false, true]) {
      const themeId = `r5-unmount-preact-first-${otherFirst ? "other-first" : "preact-first"}`;
      const { fixture, preact, other } = mountBothPorts(themeId, otherFirst);
      try {
        preact.unmount();
        expect(document.head.querySelector(`style[${OWNERSHIP_ATTRIBUTE}="${themeId}"]`)).toBeNull();
        expect(document.head.contains(other.element)).toBe(true);
        expect(other.element.textContent).toBe(fixture.css);
        expect(fixture.color()).toBe(FOREIGN_PORT_COLOR);
        other.dispose();
        expect(document.head.querySelector(`style[${OTHER_PORT_ATTRIBUTE}="${themeId}"]`)).toBeNull();
      } finally {
        fixture.cleanup();
      }
    }
  });

  it("keeps its own sheet when the other port unmounts first, in both mounting orders", () => {
    for (const otherFirst of [false, true]) {
      const themeId = `r5-unmount-other-first-${otherFirst ? "other-first" : "preact-first"}`;
      const { fixture, preact, other } = mountBothPorts(themeId, otherFirst);
      try {
        const own = document.head.querySelector<HTMLStyleElement>(`style[${OWNERSHIP_ATTRIBUTE}="${themeId}"]`);
        other.dispose();
        expect(document.head.querySelector(`style[${OTHER_PORT_ATTRIBUTE}="${themeId}"]`)).toBeNull();
        expect(document.head.contains(own)).toBe(true);
        expect(own?.textContent).toContain(`[data-st-theme="${themeId}"][data-st-theme-namespace="st"]`);
        preact.unmount();
        expect(document.head.querySelector(`style[${OWNERSHIP_ATTRIBUTE}="${themeId}"]`)).toBeNull();
      } finally {
        fixture.cleanup();
      }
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
