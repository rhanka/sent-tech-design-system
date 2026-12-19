import { terminalDefaults } from "./terminal.js";
import { toCssVariables } from "@sentropic/design-system-tokens";
import { assertTenantTheme, type TenantTheme } from "./schema.js";
import { normalizeTenantTheme } from "./values.js";

export interface CompileThemeOptions {
  selector?: string;
  namespace?: string;
}

export type CompileOptionsValidation =
  | { ok: true; options: CompileThemeOptions }
  | { ok: false; errors: string[] };

// --- Selector grammar (fail-closed allowlist) -------------------------------
//
// A compile selector ends up at the head of an injected `<style>` element, so
// it is untrusted input like any token value. Rather than excluding a few
// characters, it must match this closed grammar in full:
//
//   selector := compound ("," compound)*
//   compound := ":root" simple* | simple+
//   simple   := "." ident | "[" ident "=" '"' value '"' | ":not(" inner+ ")"
//   inner    := "." ident | "[" ident "=" '"' value '"'
//   ident    := [A-Za-z_] [A-Za-z0-9_-]*
//   value    := [A-Za-z0-9_-]*
//
// Supported shapes are therefore `:root`, a single class `.name`, a single
// attribute selector `[data-x="safe"]`, a single-negation `:not(…)` built from
// those same two forms, and their simple combinations (plus a comma-separated
// list of those, which shipped integration uses).
//
// `:not(…)` is admitted as its own NON-recursive production because the docs
// mode CSS needs `:root:not([data-color-mode="light"])` — auto dark that an
// explicit light choice still beats. Its argument is one or more
// class/attribute simples only: never another `:not()`, a type, a universal
// selector, a pseudo-element, a combinator or a comma, so it cannot nest,
// branch or reach outside the same ident/value alphabet as the rest of the
// grammar.
//
// Every other byte — `;`, `{`, `}`, `@`, comment delimiters, backslash
// escapes, quotes outside an attribute value, newlines and control characters
// — cannot match, so the grammar fails closed instead of enumerating
// known-bad characters.
const SEL_IDENT = String.raw`[A-Za-z_][A-Za-z0-9_-]*`;
const SEL_CLASS = String.raw`\.${SEL_IDENT}`;
const SEL_ATTR = String.raw`\[${SEL_IDENT}="[A-Za-z0-9_-]*"\]`;
// `:not(…)` argument: the class/attribute forms again, never a nested `:not(`.
const SEL_INNER = String.raw`(?:${SEL_CLASS}|${SEL_ATTR})+`;
const SEL_NOT = String.raw`:not\(${SEL_INNER}\)`;
const SEL_SIMPLE = String.raw`(?:${SEL_CLASS}|${SEL_ATTR}|${SEL_NOT})`;
const SEL_COMPOUND = String.raw`(?::root${SEL_SIMPLE}*|${SEL_SIMPLE}+)`;
const SELECTOR_RE = new RegExp(String.raw`^${SEL_COMPOUND}(?: *, *${SEL_COMPOUND})*$`);

/** Namespace grammar: the `--<namespace>-…` property prefix. */
const NAMESPACE_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;
const MAX_SELECTOR_LENGTH = 256;
const MAX_NAMESPACE_LENGTH = 32;

/**
 * Validate the compile options before anything is rendered or emitted.
 * Never throws: providers use it to follow the documented graceful rejection
 * (no style element, no crash) instead of handling a compiler exception.
 */
export function validateCompileOptions(options: unknown = {}): CompileOptionsValidation {
  if (options === null || typeof options !== "object" || Array.isArray(options)) {
    return { ok: false, errors: ["Compile options must be an object"] };
  }
  const { selector, namespace } = options as CompileThemeOptions;
  const errors: string[] = [];

  if (selector !== undefined) {
    if (typeof selector !== "string") {
      errors.push("Compile selector must be a string");
    } else if (selector.length > MAX_SELECTOR_LENGTH) {
      errors.push(`Compile selector must be at most ${MAX_SELECTOR_LENGTH} characters`);
    } else if (!SELECTOR_RE.test(selector)) {
      errors.push(
        'Invalid compile selector: expected :root, a single class, a single [attr="value"], a :not(…) of those, or their simple combinations'
      );
    }
  }

  if (namespace !== undefined) {
    if (typeof namespace !== "string") {
      errors.push("Compile namespace must be a string");
    } else if (namespace.length > MAX_NAMESPACE_LENGTH) {
      errors.push(`Compile namespace must be at most ${MAX_NAMESPACE_LENGTH} characters`);
    } else if (!NAMESPACE_RE.test(namespace)) {
      errors.push("Invalid compile namespace: must match /^[a-zA-Z][a-zA-Z0-9_-]*$/");
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  const accepted: CompileThemeOptions = {};
  if (selector !== undefined) accepted.selector = selector;
  if (namespace !== undefined) accepted.namespace = namespace;
  return { ok: true, options: accepted };
}

function assertSafeOptions(options: unknown): CompileThemeOptions {
  const validation = validateCompileOptions(options);
  if (!validation.ok) throw new Error(validation.errors.join("; "));
  return validation.options;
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

/** Shape check + value grammar, returning the normalised theme. */
function readTheme(input: unknown): TenantTheme {
  assertTenantTheme(input);
  return normalizeTenantTheme(input);
}

function withTerminal(tokens: TenantTheme["tokens"], namespace: string, dark: boolean) {
  const overrides = typeof tokens.terminal === "object" ? tokens.terminal : {};
  return { ...tokens, terminal: { ...terminalDefaults(namespace, dark), ...overrides } };
}

function compileThemeScope(tokens: TenantTheme["tokens"], selector: string, namespace: string, dark: boolean): string {
  return toCssVariables(withTerminal(tokens, namespace, dark), selector, namespace).replace(
    "{\n",
    `{\n  font-family: var(--${namespace}-font-sans);\n  line-height: 1.5;\n  color: var(--${namespace}-semantic-text-primary);\n`
  );
}

export function compileTheme(input: unknown, options: CompileThemeOptions = {}): string {
  const theme = readTheme(input);
  const safeOptions = assertSafeOptions(options);
  const selector = safeOptions.selector ?? `[data-st-theme="${theme.id}"]`;
  const namespace = safeOptions.namespace ?? "st";
  const css = compileThemeScope(theme.tokens, selector, namespace, theme.mode === "dark");
  assertNoStyleBreakout(css);
  return css;
}

export function compileThemeStyleTag(input: unknown, options: CompileThemeOptions = {}): string {
  const theme = readTheme(input);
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
  const theme = readTheme(input);
  const safeOptions = assertSafeOptions(options);
  const namespace = safeOptions.namespace ?? "st";

  // No dark tokens → backward-compatible single block.
  if (!theme.tokensDark) {
    return compileTheme(theme, safeOptions);
  }

  const selector = safeOptions.selector ?? `[data-st-theme="${theme.id}"]`;

  // Block 1: light mode (explicit selector, e.g. :root or [data-st-theme="…"])
  const lightBlock = compileThemeScope(theme.tokens, selector, namespace, theme.mode === "dark")
    .replace(/\{/, `{\n  color-scheme: light;`);

  // Block 2: auto dark (prefers-color-scheme, overrideable by data-color-mode)
  const autoSelector = `@media (prefers-color-scheme: dark) {\n  :root:not([data-color-mode="light"])`;
  const darkTokens = withTerminal(theme.tokensDark, namespace, true);
  const darkVars = toCssVariables(darkTokens, ":root", namespace)
    .replace(/^:root\s*\{/, `${autoSelector} {`)
    .replace(/\{/, `{\n    color-scheme: dark;`);
  // Re-close the @media wrapper
  const autoBlock = darkVars + "\n}";

  // Block 3: explicit dark (data-color-mode=dark, always wins)
  const explicitSelector = `:root[data-color-mode="dark"]`;
  const explicitBlock = toCssVariables(darkTokens, explicitSelector, namespace)
    .replace(/\{/, `{\n  color-scheme: dark;`);

  const css = [lightBlock, autoBlock, explicitBlock].join("\n\n");
  assertNoStyleBreakout(css);
  return css;
}
