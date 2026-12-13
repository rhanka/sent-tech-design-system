// React leg only. Review r5, P2: the theme stylesheets of the two ports have to
// stay disjoint in BOTH mounting orders and BOTH unmounting orders.
//
// `-react` (and `-vue`, `-angular`) adopts the element returned by
// `style[data-st-theme-provider="<id>"]`, rewrites its content and removes it on
// unmount when it created it — `packages/components-react/src/ThemeProvider.tsx:16-32`.
// This package's React build is the React twin of the Preact source, so the two
// providers below are the two ports of the same page: the hand-written React one
// from `components-react/src`, and the emitted one from `.react-emit/src`. For
// as long as the Preact-sourced provider tagged its sheet `data-st-theme-provider`
// the isolation was asymmetric: Preact-first, React adopted and overwrote that
// sheet, and the Preact provider's unmount then deleted a sheet the React page
// was still relying on. Each port now writes its own ownership attribute
// (`data-st-theme-preact` here, `data-st-theme-provider` there), so neither can
// adopt, overwrite or remove the other's sheet.
import { sentTechTheme } from "@sentropic/design-system-themes";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider as ReactPortThemeProvider } from "../../components-react/src/ThemeProvider.js";
import { ThemeProvider as PreactPortThemeProvider } from "../.react-emit/src/ThemeProvider.js";

const REACT_PORT_ATTRIBUTE = "data-st-theme-provider";
const PREACT_PORT_ATTRIBUTE = "data-st-theme-preact";

afterEach(() => {
  cleanup();
  for (const style of Array.from(
    document.head.querySelectorAll(`style[${REACT_PORT_ATTRIBUTE}], style[${PREACT_PORT_ATTRIBUTE}]`),
  )) {
    style.remove();
  }
});

const sheetsOf = (attribute: string, themeId: string) =>
  Array.from(document.head.querySelectorAll<HTMLStyleElement>(`style[${attribute}="${themeId}"]`));

/**
 * Both ports mounted, one sheet each, each under its own ownership attribute and
 * carrying its own scope: the id alone for React, the compound selector for this
 * package. Nothing was adopted and nothing was overwritten.
 */
function mountBothPorts(id: string, preactFirst: boolean) {
  const theme = { ...sentTechTheme, id };
  const react = () =>
    render(
      <ReactPortThemeProvider theme={theme}>
        <span className="r5-react-child">React port</span>
      </ReactPortThemeProvider>,
    );
  const preact = () =>
    render(
      <PreactPortThemeProvider theme={theme}>
        <span className="r5-preact-child">Preact port</span>
      </PreactPortThemeProvider>,
    );
  const first = preactFirst ? preact : react;
  const second = preactFirst ? react : preact;
  const firstMounted = first();
  const secondMounted = second();

  const reactSheets = sheetsOf(REACT_PORT_ATTRIBUTE, id);
  const preactSheets = sheetsOf(PREACT_PORT_ATTRIBUTE, id);
  expect(reactSheets).toHaveLength(1);
  expect(preactSheets).toHaveLength(1);
  expect(reactSheets[0]).not.toBe(preactSheets[0]);
  expect(reactSheets[0].hasAttribute(PREACT_PORT_ATTRIBUTE)).toBe(false);
  expect(preactSheets[0].hasAttribute(REACT_PORT_ATTRIBUTE)).toBe(false);
  expect(reactSheets[0].textContent).toContain(`[data-st-theme="${id}"]`);
  expect(reactSheets[0].textContent).not.toContain("data-st-theme-namespace");
  expect(preactSheets[0].textContent).toContain(`[data-st-theme="${id}"][data-st-theme-namespace="st"]`);

  return {
    reactSheet: reactSheets[0],
    preactSheet: preactSheets[0],
    unmountPreact: preactFirst ? firstMounted.unmount : secondMounted.unmount,
    unmountReact: preactFirst ? secondMounted.unmount : firstMounted.unmount,
  };
}

describe("cross-port stylesheet ownership (React leg)", () => {
  it("keeps one sheet per port, and each port's bytes, in both mounting orders", () => {
    for (const preactFirst of [false, true]) {
      const id = `r5-both-mounted-${preactFirst ? "preact-first" : "react-first"}`;
      const { reactSheet, preactSheet, unmountPreact, unmountReact } = mountBothPorts(id, preactFirst);
      const reactCss = reactSheet.textContent;
      const preactCss = preactSheet.textContent;
      // The second mount changed nothing of the first port's sheet.
      expect(reactSheet.textContent).toBe(reactCss);
      expect(preactSheet.textContent).toBe(preactCss);

      unmountPreact();
      unmountReact();
      expect(sheetsOf(REACT_PORT_ATTRIBUTE, id)).toHaveLength(0);
      expect(sheetsOf(PREACT_PORT_ATTRIBUTE, id)).toHaveLength(0);
    }
  });

  it("leaves the React sheet and its page in place when the Preact port unmounts first", () => {
    for (const preactFirst of [false, true]) {
      const id = `r5-preact-unmounts-first-${preactFirst ? "preact-first" : "react-first"}`;
      const { reactSheet, unmountPreact, unmountReact } = mountBothPorts(id, preactFirst);
      const reactCss = reactSheet.textContent;

      unmountPreact();
      expect(sheetsOf(PREACT_PORT_ATTRIBUTE, id)).toHaveLength(0);
      expect(sheetsOf(REACT_PORT_ATTRIBUTE, id)).toEqual([reactSheet]);
      expect(document.head.contains(reactSheet)).toBe(true);
      expect(reactSheet.textContent).toBe(reactCss);

      unmountReact();
      expect(sheetsOf(REACT_PORT_ATTRIBUTE, id)).toHaveLength(0);
    }
  });

  it("keeps its own sheet when the React port unmounts first", () => {
    for (const preactFirst of [false, true]) {
      const id = `r5-react-unmounts-first-${preactFirst ? "preact-first" : "react-first"}`;
      const { preactSheet, unmountPreact, unmountReact } = mountBothPorts(id, preactFirst);
      const preactCss = preactSheet.textContent;

      unmountReact();
      expect(sheetsOf(REACT_PORT_ATTRIBUTE, id)).toHaveLength(0);
      expect(sheetsOf(PREACT_PORT_ATTRIBUTE, id)).toEqual([preactSheet]);
      expect(document.head.contains(preactSheet)).toBe(true);
      expect(preactSheet.textContent).toBe(preactCss);

      unmountPreact();
      expect(sheetsOf(PREACT_PORT_ATTRIBUTE, id)).toHaveLength(0);
    }
  });
});
