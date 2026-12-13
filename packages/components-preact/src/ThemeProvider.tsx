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

// One stylesheet per theme CONFIGURATION, OWNED BY REFERENCE COUNT.
//
// `document.head` is shared by every provider on the page, so ownership cannot
// follow the component that happened to mount first: with two providers of the
// same theme, the first unmount used to remove the sheet the second one was
// still relying on. Each configuration therefore carries a count, and the
// element leaves the document only when the last owner releases it.
//
// The CONFIGURATION is the identity, not the theme id. One tenant theme
// compiled with namespace `st` and with `acme` is two different sheets (every
// variable is `--st-*` in one and `--acme-*` in the other); keyed by id alone,
// the second provider overwrote the first one's CSS, and whichever unmounted
// first left the survivor with the wrong variables. The key is therefore
// `id + namespace + selector`, and the sheet's own scope carries the same three
// values: the wrapper declares `data-st-theme="<id>"` (the attribute every port
// shares) plus `data-st-theme-namespace="<namespace>"`, and the compiled
// variables hang on the compound selector. Two providers of one theme with
// different namespaces then own two sheets that style two disjoint subtrees.
//
// A stylesheet that was already in the document when the first provider
// mounted was not created here (SSR-rendered markup, a hand-inserted sheet, a
// hoisted copy of this module); it is adopted for its content, never removed —
// but only when it carries the namespace attribute, which is the proof that a
// provider of THIS port wrote it. A sheet with the theme id and no namespace
// attribute belongs to another port (see `findThemeStylesheet`): it is left
// exactly as it is and this provider adds its own sheet next to it. Rewriting
// it would repoint its selector at `[data-st-theme-namespace]`, an attribute
// the React, Vue and Angular wrappers never render, so every page that already
// hosts one of them would lose its theme the moment a Preact island mounts.
type StylesheetEntry = {
  element: HTMLStyleElement;
  owners: number;
  owned: boolean;
};

const stylesheets = new Map<string, StylesheetEntry>();

/**
 * A value quoted inside a CSS attribute selector. `\` and `"` are the two
 * characters a quoted string cannot carry verbatim, and both id and namespace
 * are consumer strings.
 */
function cssAttributeValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/**
 * The CSS scope of one configuration, and the readable form of its key: the
 * theme id plus the namespace, on one compound selector. It is a pure function
 * of the two, which is why the sheet element only has to carry those two.
 */
function themeScope(themeId: string, namespace: string): string {
  return (
    `[data-st-theme="${cssAttributeValue(themeId)}"]` +
    `[data-st-theme-namespace="${cssAttributeValue(namespace)}"]`
  );
}

function configurationKey(themeId: string, namespace: string, selector: string): string {
  return `${themeId}\u0000${namespace}\u0000${selector}`;
}

/**
 * The Preact-owned sheet already in the document for this configuration, if
 * any. Ownership is proved by the namespace attribute — this provider is the
 * only writer of it. A sheet that carries the theme id and NO namespace
 * attribute belongs to another port (`-react`, `-vue` and `-angular` all tag
 * `data-st-theme-provider="<id>"` and scope on `[data-st-theme="<id>"]`) or to
 * an earlier version of this one, and it is not this configuration's to touch:
 * adopting it would rewrite its content with the compound selector and stamp a
 * namespace attribute on it, so the wrappers of the page that owns it — which
 * carry the id alone — would stop matching their own stylesheet. It is
 * therefore never adopted, never rewritten and never removed; this provider
 * creates a sheet of its own beside it.
 */
function findThemeStylesheet(themeId: string, namespace: string): HTMLStyleElement | null {
  const candidates = document.head.querySelectorAll<HTMLStyleElement>(
    `style[data-st-theme-provider="${cssAttributeValue(themeId)}"]`,
  );
  for (const candidate of Array.from(candidates)) {
    if (candidate.dataset.stThemeNamespace === namespace) return candidate;
  }
  return null;
}

function acquireThemeStylesheet(key: string, themeId: string, namespace: string, css: string): void {
  if (typeof document === "undefined") return;
  const entry = stylesheets.get(key);
  if (entry !== undefined) {
    entry.owners += 1;
    if (entry.element.textContent !== css) entry.element.textContent = css;
    return;
  }
  const existing = findThemeStylesheet(themeId, namespace);
  const element = existing ?? document.createElement("style");
  element.dataset.stThemeProvider = themeId;
  element.dataset.stThemeNamespace = namespace;
  if (element.textContent !== css) element.textContent = css;
  if (existing === null) document.head.appendChild(element);
  stylesheets.set(key, { element, owners: 1, owned: existing === null });
}

function releaseThemeStylesheet(key: string): void {
  const entry = stylesheets.get(key);
  if (entry === undefined) return;
  entry.owners -= 1;
  if (entry.owners > 0) return;
  stylesheets.delete(key);
  if (entry.owned && entry.element.parentNode !== null) {
    entry.element.parentNode.removeChild(entry.element);
  }
}

/**
 * Injects the compiled CSS of a tenant theme into `document.head` and scopes
 * its children to it (`[data-st-theme="<id>"][data-st-theme-namespace="<ns>"]`).
 *
 * Stylesheet ownership is reference counted per theme configuration — theme id,
 * namespace and the scope selector it compiles to. Several providers of the same
 * configuration share one `<style>` element, and it is removed when the last of
 * them unmounts. Two providers of one theme with different namespaces own two
 * sheets that style two disjoint subtrees, so unmounting either leaves the other
 * provider's CSS exactly as it was. A sheet already in the document is adopted
 * only when it is of its own configuration, which the namespace attribute
 * proves: the sheet `-react`, `-vue`, `-angular` and the earlier versions of
 * this provider write carries the id alone, and it is left untouched — this
 * provider creates its own sheet beside it rather than rewriting a document
 * that does not belong to it.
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
  const selector = themeScope(themeValue.id, namespaceValue);
  const css = useMemo(
    () => compileTheme(themeValue, { selector, namespace: namespaceValue }),
    [namespaceValue, selector, themeValue],
  );
  const key = configurationKey(themeValue.id, namespaceValue, selector);

  useInsertionEffect(() => {
    acquireThemeStylesheet(key, themeValue.id, namespaceValue, css);
    return () => releaseThemeStylesheet(key);
  }, [css, key, namespaceValue, themeValue.id]);

  return (
    <div data-st-theme={themeValue.id} data-st-theme-namespace={namespaceValue}>
      {children}
    </div>
  );
}
