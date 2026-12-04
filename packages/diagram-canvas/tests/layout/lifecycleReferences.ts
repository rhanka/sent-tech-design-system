/**
 * Approved forks of the `state@1` scene, one per theme mode.
 *
 * A golden that compares two renders produced in the same run cannot catch a
 * deterministic regression: both sides move together. These references are
 * committed markup, so a geometry or paint change has to be approved on disk.
 *
 * The renderer paints state primitives with `var(--st-*, fallback)`. Each
 * reference resolves those tokens from the committed light and dark token
 * sources, so the file shows the colours the browser paints in that mode
 * while the markup under test keeps its single theme-agnostic shape.
 */
import { foundation } from "../../../tokens/src/foundation.js";
import { semantic } from "../../../tokens/src/semantic.js";
import { semanticDark } from "../../../tokens/src/semantic.dark.js";

const SLATE_ALIASES: Readonly<Record<string, string>> = {
  "foundation.color.slate[0]": foundation.color.slate[0],
  "foundation.color.slate[10]": foundation.color.slate[10],
  "foundation.color.slate[20]": foundation.color.slate[20],
  "foundation.color.slate[60]": foundation.color.slate[60],
  "foundation.color.slate[80]": foundation.color.slate[80],
  "foundation.color.slate[90]": foundation.color.slate[90],
};

/** Light and dark values of every token the state scene paints with. */
const TOKENS: Readonly<Record<"light" | "dark", Readonly<Record<string, string>>>> = {
  light: {
    "semantic-text-primary": SLATE_ALIASES["foundation.color.slate[90]"]!,
    "semantic-text-secondary": SLATE_ALIASES["foundation.color.slate[60]"]!,
    "semantic-surface-raised": SLATE_ALIASES["foundation.color.slate[0]"]!,
    "semantic-border-strong": semantic.border.strong,
    "semantic-border-subtle": SLATE_ALIASES["foundation.color.slate[20]"]!,
  },
  dark: {
    "semantic-text-primary": semanticDark.text.primary,
    "semantic-text-secondary": semanticDark.text.secondary,
    "semantic-surface-raised": semanticDark.surface.raised,
    "semantic-border-strong": semanticDark.border.strong,
    "semantic-border-subtle": semanticDark.border.subtle,
  },
};

/** Replace every `var(--st-<token>, fallback)` with the value of the mode. */
export function resolveThemeTokens(svg: string, mode: keyof typeof TOKENS): string {
  const tokens = TOKENS[mode];
  return svg.replace(/var\(--st-([a-z-]+), [^)]*\)/g, (whole, name: string) => tokens[name] ?? whole);
}
