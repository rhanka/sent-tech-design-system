import { compileTheme, sentTechTheme, type TenantTheme } from "@sentropic/design-system-themes";
import { useMemo } from "preact/hooks";
import { useInsertionEffect } from "./runtime.js";
import type { ComponentChildren } from "./runtime.js";
import { useValue } from "./signals.js";
import type { MaybeSignal } from "./signals.js";

export type ThemeProviderProps = {
  theme?: MaybeSignal<TenantTheme>;
  namespace?: MaybeSignal<string>;
  children?: ComponentChildren;
};

// One stylesheet per theme id, OWNED BY REFERENCE COUNT.
//
// `document.head` is shared by every provider on the page, so ownership cannot
// follow the component that happened to mount first: with two providers of the
// same theme, the first unmount used to remove the sheet the second one was
// still relying on. Each id therefore carries a count, and the element leaves
// the document only when the last owner releases it.
//
// A stylesheet that was already in the document when the first provider
// mounted was not created here (SSR-rendered markup, a hand-inserted sheet, a
// hoisted copy of this module); it is adopted for its content, never removed.
type StylesheetEntry = {
  element: HTMLStyleElement;
  owners: number;
  owned: boolean;
};

const stylesheets = new Map<string, StylesheetEntry>();

function acquireThemeStylesheet(id: string, css: string): void {
  if (typeof document === "undefined") return;
  const entry = stylesheets.get(id);
  if (entry !== undefined) {
    entry.owners += 1;
    if (entry.element.textContent !== css) entry.element.textContent = css;
    return;
  }
  const selector = `style[data-st-theme-provider="${id}"]`;
  const existing = document.head.querySelector<HTMLStyleElement>(selector);
  const element = existing ?? document.createElement("style");
  element.dataset.stThemeProvider = id;
  if (element.textContent !== css) element.textContent = css;
  if (existing === null) document.head.appendChild(element);
  stylesheets.set(id, { element, owners: 1, owned: existing === null });
}

function releaseThemeStylesheet(id: string): void {
  const entry = stylesheets.get(id);
  if (entry === undefined) return;
  entry.owners -= 1;
  if (entry.owners > 0) return;
  stylesheets.delete(id);
  if (entry.owned && entry.element.parentNode !== null) {
    entry.element.parentNode.removeChild(entry.element);
  }
}

/**
 * Injects the compiled CSS of a tenant theme into `document.head` and scopes
 * its children to it (`[data-st-theme="<id>"]`).
 *
 * Stylesheet ownership is reference counted: several providers of the same
 * theme share one `<style>` element, and it is removed when the last of them
 * unmounts. A `<style data-st-theme-provider="<id>">` that is already in the
 * document is adopted (its content is refreshed) and preserved.
 *
 * TIMING — read this before measuring anything theme-dependent. The sheet is
 * inserted in an insertion effect. React flushes insertion effects before any
 * layout effect, so a React child measuring in `useLayoutEffect` already sees
 * the theme. Preact has no insertion phase: `./runtime.js` maps
 * `useInsertionEffect` to `useLayoutEffect`, and Preact runs layout effects
 * CHILD-FIRST — a child's `useLayoutEffect` therefore runs before this
 * provider inserts the sheet, and a measurement taken there reads the
 * unthemed result.
 *
 * THE SUPPORTED PATTERN for a theme-dependent measurement is the passive
 * effect, which Preact flushes after every layout and insertion effect of the
 * same commit:
 *
 * ```tsx
 * function MeasuredBox() {
 *   const ref = useRef<HTMLDivElement>(null);
 *   useEffect(() => {
 *     // Theme variables are in the document here; do not use useLayoutEffect.
 *     const width = ref.current?.getBoundingClientRect().width ?? 0;
 *     onMeasure(width);
 *   }, []);
 *   return <div ref={ref} />;
 * }
 * ```
 *
 * A measurement that must happen during the layout phase (to avoid a visible
 * frame) has to defer by one task — `requestAnimationFrame` from inside the
 * layout effect — or run outside the provider after rendering the sheet with
 * `compileTheme` itself. Re-measuring on theme change is the same rule: the
 * passive effect re-runs after the new sheet is in place.
 */
export function ThemeProvider({ theme = sentTechTheme, namespace = "st", children }: ThemeProviderProps) {
  const themeValue = useValue(theme);
  const namespaceValue = useValue(namespace);
  const css = useMemo(
    () => compileTheme(themeValue, { selector: `[data-st-theme="${themeValue.id}"]`, namespace: namespaceValue }),
    [namespaceValue, themeValue],
  );

  useInsertionEffect(() => {
    acquireThemeStylesheet(themeValue.id, css);
    return () => releaseThemeStylesheet(themeValue.id);
  }, [css, themeValue.id]);

  return <div data-st-theme={themeValue.id}>{children}</div>;
}
