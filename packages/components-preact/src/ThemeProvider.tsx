import {
  compileTheme,
  sentTechTheme,
  validateCompileOptions,
  validateTenantTheme,
  type TenantTheme,
} from "@sentropic/design-system-themes";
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

/**
 * The accepted render: the validated theme id, the configuration it owns and
 * its compiled CSS. Everything that reaches `document.head` is built from
 * these fields only, so no unvalidated value can be read after the gate.
 */
type CompiledTheme = {
  id: string;
  namespace: string;
  key: string;
  css: string;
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
// The OWNERSHIP ATTRIBUTE is this port's alone, and that is what makes the
// isolation symmetric. `-react`, `-vue` and `-angular` all tag their sheet
// `data-st-theme-provider="<id>"` and adopt whatever
// `style[data-st-theme-provider="<id>"]` returns
// (`packages/components-react/src/ThemeProvider.tsx:16-32`,
// `packages/components-vue/src/ThemeProvider.vue:26-43`,
// `packages/components-angular/src/ThemeProvider.ts:37-58`). Tagging a Preact
// sheet with that attribute made the two directions unequal: a React provider
// mounting AFTER a Preact one adopted the Preact element, overwrote its content
// with the id-only compile, and then this provider's unmount removed a sheet the
// React page was still relying on — the page lost its theme with no provider
// left to put it back. This port therefore writes `data-st-theme-preact="<id>"`
// and looks its sheets up by that name only: no other port writes it, so no
// other port can adopt, overwrite or remove a sheet of this one, and this
// provider cannot adopt, overwrite or remove theirs. Ownership is proved by that
// attribute plus the namespace attribute; a sheet carrying either other
// combination was not written by this port's provider and is never touched —
// it is left exactly as it is, and this provider adds its own sheet beside it.
// Rewriting a foreign sheet would repoint its selector at
// `[data-st-theme-namespace]`, an attribute the React, Vue and Angular
// wrappers never render, so every page that already hosts one of them would
// lose its theme the moment a Preact island mounts.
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
 * The attribute that makes a sheet THIS port's. It is deliberately not
 * `data-st-theme-provider`: that is the attribute `-react`, `-vue` and
 * `-angular` write and query, so a sheet carrying it is theirs to adopt and to
 * remove. One writer per port, one selector per port.
 */
const OWNERSHIP_ATTRIBUTE = "data-st-theme-preact";

/**
 * The sheet of this port already in the document for this configuration, if
 * any. Both attributes have to match: the ownership attribute proves the sheet
 * was written by a provider of this port (a hoisted copy of this module, an
 * SSR-rendered one, a hand-inserted one), and the namespace attribute proves
 * it is this configuration's and not the other namespace of the same theme. A
 * sheet of another port carries no ownership attribute of this one, so it is
 * never even a candidate: it is not adopted, not rewritten and not removed.
 */
function findThemeStylesheet(themeId: string, namespace: string): HTMLStyleElement | null {
  const candidates = document.head.querySelectorAll<HTMLStyleElement>(
    `style[${OWNERSHIP_ATTRIBUTE}="${cssAttributeValue(themeId)}"]`,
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
  element.setAttribute(OWNERSHIP_ATTRIBUTE, themeId);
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
 * provider's CSS exactly as it was. The element carries `data-st-theme-preact`
 * (this port's ownership attribute) and `data-st-theme-namespace`; a sheet
 * already in the document is adopted only when it carries both for this
 * configuration. A sheet of `-react`, `-vue` or `-angular` carries neither — it
 * is tagged `data-st-theme-provider` — so it is left untouched and this
 * provider creates its own sheet beside it rather than rewriting a document
 * that does not belong to it. Symmetrically, no other port matches
 * `data-st-theme-preact`, so none of them can adopt, overwrite or remove a
 * sheet of this one: mounting and unmounting the ports in either order leaves
 * each port's stylesheet intact until that port's last provider unmounts.
 *
 * VALIDATION — `theme` and `namespace` are untrusted input (themes arrive as
 * JSON from apps), so this provider follows the same gate and the same
 * graceful rejection as `-react`, `-vue`, `-angular` and Svelte:
 * `validateTenantTheme` accepts or rejects the theme and returns the
 * normalised one, `validateCompileOptions` accepts or rejects the scope
 * selector and the namespace it is built from, and only an accepted pair
 * reaches `compileTheme`. A rejected configuration injects no sheet and throws
 * nothing — children still render, unstyled — and the sheet of the
 * configuration it replaced is released through the same reference count, so
 * a theme that turns invalid never leaves the CSS it used to install behind.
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
  // Themes arrive as JSON from apps, so values are untrusted: validate the
  // theme AND the compile options (namespace, selector) before compiling.
  // Rejection is graceful and documented: the provider injects no style and
  // throws nothing, rather than crashing the render on a compiler error.
  const compiled = useMemo<CompiledTheme | null>(() => {
    const validation = validateTenantTheme(themeValue);
    if (!validation.ok) return null;
    // The scope is the compound selector this port owns — theme id plus
    // namespace — and it is validated like every other port validates its
    // selector, so the string that heads the injected sheet is the accepted
    // one, not merely a derived one.
    const id = validation.theme.id;
    const selector = themeScope(id, namespaceValue);
    const options = validateCompileOptions({ selector, namespace: namespaceValue });
    if (!options.ok) return null;
    return {
      id,
      namespace: namespaceValue,
      key: configurationKey(id, namespaceValue, selector),
      css: compileTheme(validation.theme, options.options),
    };
  }, [namespaceValue, themeValue]);

  useInsertionEffect(() => {
    // A rejected configuration acquires nothing, and the cleanup of the
    // previous effect has already released the sheet of the configuration it
    // replaced, so no stale CSS survives a rejection.
    if (compiled === null) return;
    acquireThemeStylesheet(compiled.key, compiled.id, compiled.namespace, compiled.css);
    return () => releaseThemeStylesheet(compiled.key);
  }, [compiled]);

  return (
    <div data-st-theme={themeValue.id} data-st-theme-namespace={namespaceValue}>
      {children}
    </div>
  );
}
