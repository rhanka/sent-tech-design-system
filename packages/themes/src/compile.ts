import { toCssVariables } from "@sentropic/design-system-tokens";
import { assertTenantTheme, type TenantTheme } from "./schema.js";
import { assertTenantThemeValues } from "./values.js";

export interface CompileThemeOptions {
  selector?: string;
  namespace?: string;
}

function assertSafeOptions(options: CompileThemeOptions): void {
  if (options.namespace !== undefined && !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(options.namespace)) {
    throw new Error("Invalid compile namespace: must match /^[a-zA-Z][a-zA-Z0-9_-]*$/");
  }
  if (options.selector !== undefined && /[<{}]/.test(options.selector)) {
    throw new Error("Invalid compile selector: must not contain <, { or } (</style breakout risk)");
  }
}

/**
 * Defence in depth: the compiled CSS is injected through
 * `{@html <style>…</style>}` by ThemeProvider, so refuse any output that
 * could close the style element, even if a future grammar hole let a value
 * through the validator. No legitimate compiled CSS contains a raw `<`
 * (token values, selectors and namespaces all reject it), so the guard
 * rejects `<` outright rather than only the `</style` spelling. Callers
 * must pass the CSS body, never a string already wrapped in a style tag.
 */
function assertNoStyleBreakout(css: string): void {
  if (/<\/style/i.test(css) || css.includes("<")) {
    throw new Error("Refusing to emit CSS containing </style or a raw <");
  }
}

export function compileTheme(input: unknown, options: CompileThemeOptions = {}): string {
  assertTenantTheme(input);
  assertTenantThemeValues(input);
  assertSafeOptions(options);
  const theme = input as TenantTheme;
  const selector = options.selector ?? `[data-st-theme="${theme.id}"]`;
  const namespace = options.namespace ?? "st";
  const css = toCssVariables(theme.tokens, selector, namespace);
  assertNoStyleBreakout(css);
  return css;
}

export function compileThemeStyleTag(input: unknown, options: CompileThemeOptions = {}): string {
  assertTenantTheme(input);
  assertTenantThemeValues(input);
  assertSafeOptions(options);
  const theme = input as TenantTheme;
  // Check the CSS body before wrapping it: asserting on the wrapped tag
  // would fire on this function's own closing </style>.
  const body = compileTheme(theme, options);
  assertNoStyleBreakout(body);
  return `<style data-st-theme-style="${theme.id}">\n${body}</style>`;
}

/**
 * Compile a theme into 3 CSS blocks when `tokensDark` is present:
 *  1. `:root` (or custom selector) — light tokens + `color-scheme: light`
 *  2. `@media (prefers-color-scheme: dark) :root:not([data-color-mode="light"])` — auto dark
 *  3. `:root[data-color-mode="dark"]` — explicit dark toggle (highest authority)
 *
 * When `tokensDark` is absent, falls back to a single block (backward-compatible).
 * The selector option only applies to block 1; blocks 2–3 always target `:root`
 * because they respond to a global OS/user preference, not a scoped theme attribute.
 */
export function compileThemeWithModes(input: unknown, options: CompileThemeOptions = {}): string {
  assertTenantTheme(input);
  assertTenantThemeValues(input);
  assertSafeOptions(options);
  const theme = input as TenantTheme;
  const namespace = options.namespace ?? "st";

  // No dark tokens → backward-compatible single block.
  if (!theme.tokensDark) {
    return compileTheme(theme, options);
  }

  const selector = options.selector ?? `[data-st-theme="${theme.id}"]`;

  // Block 1: light mode (explicit selector, e.g. :root or [data-st-theme="…"])
  const lightBlock = toCssVariables(theme.tokens, selector, namespace)
    .replace(/\{/, `{\n  color-scheme: light;`);

  // Block 2: auto dark (prefers-color-scheme, overrideable by data-color-mode)
  const autoSelector = `@media (prefers-color-scheme: dark) {\n  :root:not([data-color-mode="light"])`;
  const darkVars = toCssVariables(theme.tokensDark, ":root", namespace)
    .replace(/^:root\s*\{/, `${autoSelector} {`)
    .replace(/\{/, `{\n    color-scheme: dark;`);
  // Re-close the @media wrapper
  const autoBlock = darkVars + "\n}";

  // Block 3: explicit dark (data-color-mode=dark, always wins)
  const explicitSelector = `:root[data-color-mode="dark"]`;
  const explicitBlock = toCssVariables(theme.tokensDark, explicitSelector, namespace)
    .replace(/\{/, `{\n  color-scheme: dark;`);

  const css = [lightBlock, autoBlock, explicitBlock].join("\n\n");
  assertNoStyleBreakout(css);
  return css;
}
