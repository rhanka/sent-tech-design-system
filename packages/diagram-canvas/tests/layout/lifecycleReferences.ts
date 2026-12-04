/**
 * Approved forks of the `state@1` scene, one per theme mode.
 *
 * A golden that compares two renders produced in the same run cannot catch a
 * deterministic regression: both sides move together. These references are
 * committed markup, so a geometry or paint change has to be approved on disk.
 *
 * The renderer paints state primitives with `var(--st-*, fallback)`. Each
 * reference resolves those tokens so the file shows the colours the browser
 * paints in that mode, while the markup under test keeps its single
 * theme-agnostic shape.
 *
 * The values are copied from `packages/tokens/src` rather than imported:
 * that package is outside this one's `rootDir`, and its `dist` needs a build
 * before it can be imported at all. `lifecycle.test.ts` asserts the copies
 * below still equal the token sources, so a token change fails there instead
 * of silently drifting.
 */

/** `foundation.color.slate[*]`, `semantic.ts` and `semantic.dark.ts`, verbatim. */
export const TOKEN_SOURCES = {
  "foundation.color.slate[0]": "#ffffff",
  "foundation.color.slate[10]": "#f8fafc",
  "foundation.color.slate[20]": "#e2e8f0",
  "foundation.color.slate[60]": "#475569",
  "foundation.color.slate[90]": "#0f172a",
  "semantic.border.strong": "#94a3b8",
  "semanticDark.text.primary": "oklch(96% 0.005 250)",
  "semanticDark.text.secondary": "oklch(78% 0.012 250)",
  "semanticDark.surface.raised": "oklch(21% 0.015 250)",
  "semanticDark.border.strong": "oklch(42% 0.016 250)",
  "semanticDark.border.subtle": "oklch(28% 0.014 250)",
} as const;

/** Light and dark values of every token the state scene paints with. */
const TOKENS: Readonly<Record<"light" | "dark", Readonly<Record<string, string>>>> = {
  light: {
    "semantic-text-primary": TOKEN_SOURCES["foundation.color.slate[90]"],
    "semantic-text-secondary": TOKEN_SOURCES["foundation.color.slate[60]"],
    "semantic-surface-raised": TOKEN_SOURCES["foundation.color.slate[0]"],
    "semantic-border-strong": TOKEN_SOURCES["semantic.border.strong"],
    "semantic-border-subtle": TOKEN_SOURCES["foundation.color.slate[20]"],
  },
  dark: {
    "semantic-text-primary": TOKEN_SOURCES["semanticDark.text.primary"],
    "semantic-text-secondary": TOKEN_SOURCES["semanticDark.text.secondary"],
    "semantic-surface-raised": TOKEN_SOURCES["semanticDark.surface.raised"],
    "semantic-border-strong": TOKEN_SOURCES["semanticDark.border.strong"],
    "semantic-border-subtle": TOKEN_SOURCES["semanticDark.border.subtle"],
  },
};

/** Replace every `var(--st-<token>, fallback)` with the value of the mode. */
export function resolveThemeTokens(svg: string, mode: keyof typeof TOKENS): string {
  const tokens = TOKENS[mode];
  return svg.replace(/var\(--st-([a-z-]+), [^)]*\)/g, (whole, name: string) => tokens[name] ?? whole);
}
