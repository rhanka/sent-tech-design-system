/**
 * The component-style adoption of the elements browser build (3D framing lot
 * R0a, design.md §13.2): the linked build compiles every component with
 * `css: "injected"` and the build-time plugin (scripts/component-styles-plugin.mjs)
 * rewrites Svelte's `append_styles($$anchor, $$css)` call — whose helper
 * creates a `<style>` element in the shadow root or the document head — into
 * `adoptComponentStyle($$anchor, hash, css)` below. Under the linked policies
 * of §13.6 (`style-src` without `'unsafe-inline'`, `connect-src 'none'`) an
 * injected `<style>` element is a violation and a runtime fetch is refused; a
 * constructable style sheet adopted through `adoptedStyleSheets` is neither.
 *
 * TIMING (load-bearing): Svelte's own `append_styles` wraps its DOM access in
 * `effect(() => …)` — "to ensure `anchor` is in the DOM, otherwise
 * getRootNode() will yield wrong results" (svelte/src/internal/client/dom/css.js).
 * At component-initialization time the anchor is typically still inside a
 * detached fragment; `getRootNode()` on it returns that fragment, not the
 * shadow root the component is about to be mounted into. This function
 * therefore defers the root resolution with `queueMicrotask` (the same
 * deferral Svelte's effect performs) and retries while the anchor is still
 * detached, so the sheet lands in the root the component actually renders in.
 *
 * The sheet is constructed from the CSS text passed at the call site once per
 * scoping hash (two elements on a page share one sheet instance, like the
 * theme sheets of theme.ts) and adopted into the anchor's root. No `<style>`
 * element is ever created, no network request is ever made.
 *
 * The same CSS text is also collected by the build into the external
 * `elements.css` asset, which `dist/browser/sri.json` lists with its sha384
 * integrity value: the release tree (§13.3) serves it as an
 * integrity-pinned file and a linked page may carry it as a
 * `<link rel="stylesheet">` with that integrity value.
 *
 * The inlined offline packaging (the standalone Focus kit) is untouched: it
 * keeps its hashed inline styles (§13.2).
 */

/** One constructable sheet per component scoping hash, shared page-wide. */
const sheets = new Map<string, CSSStyleSheet>();

function sheetSupported(): boolean {
  return (
    typeof CSSStyleSheet !== "undefined" &&
    typeof CSSStyleSheet.prototype.replaceSync === "function"
  );
}

/** The root a node actually renders in: a ShadowRoot or the Document. */
function renderRootOf(node: Node): ShadowRoot | Document | null {
  const root = node.getRootNode();
  if (root instanceof ShadowRoot) return root;
  if (root instanceof Document) return root;
  // A detached fragment or the node itself: not yet mounted.
  return null;
}

function adoptInto(root: ShadowRoot | Document, sheet: CSSStyleSheet): void {
  const adopted = (root as ShadowRoot).adoptedStyleSheets;
  if (!Array.isArray(adopted)) return;
  if (!adopted.includes(sheet)) {
    (root as ShadowRoot).adoptedStyleSheets = [...adopted, sheet];
  }
}

/**
 * The build-time replacement for Svelte's `append_styles(anchor, css)`: the
 * compiled component calls this with its scoping hash and scoped CSS text at
 * the exact point where Svelte used to inject a `<style>` element. The sheet
 * is constructed once per hash and adopted into the anchor's render root (a
 * shadow root for the custom-element wrappers and their inner components, the
 * document for a light-DOM mount). Never throws and never inserts a `<style>`
 * element: where constructable sheets are unavailable the component renders
 * without its scoped CSS rather than violating the page's policy (fail
 * closed, §13.2).
 */
export function adoptComponentStyle(anchor: Node, hash: string, css: string): void {
  if (!sheetSupported() || css.trim().length === 0) return;
  let sheet = sheets.get(hash);
  if (sheet === undefined) {
    try {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
    } catch {
      // A partial implementation may expose the API but refuse construction:
      // leave the root without this sheet rather than inserting a <style>.
      return;
    }
    sheets.set(hash, sheet);
  }
  const target = sheet;
  // Defer the root resolution like Svelte's append_styles does (its effect()
  // wrapper): at initialization time the anchor is usually still detached.
  // Retry while it is, bounded so a genuinely orphaned component cannot spin.
  let attempts = 0;
  const tryAdopt = (): void => {
    const root = renderRootOf(anchor);
    if (root !== null) {
      adoptInto(root, target);
      return;
    }
    if (++attempts < 10) queueMicrotask(tryAdopt);
  };
  queueMicrotask(tryAdopt);
}
