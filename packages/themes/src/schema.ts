import type { TokenTree } from "@sentropic/design-system-tokens";

export type ThemeMode = "light" | "dark";

/**
 * Longest accepted theme id, matching ID_RE in the value grammar. Shared with
 * `values.ts` so the shape assertion and the value grammar cannot drift.
 */
export const MAX_THEME_ID_LENGTH = 64;
/**
 * Longest accepted theme label, matching LABEL_RE in the value grammar. Shared
 * with `values.ts` for the same reason.
 */
export const MAX_THEME_LABEL_LENGTH = 120;

export interface TenantTheme {
  id: string;
  label: string;
  mode: ThemeMode;
  tokens: TokenTree;
  /** Optional dark-mode token overrides (semantic + component layers).
   *  When present, `compileThemeWithModes` emits 3 CSS blocks:
   *  - `:root` (light)
   *  - `@media (prefers-color-scheme: dark) :root:not([data-color-mode="light"])` (auto)
   *  - `:root[data-color-mode="dark"]` (explicit toggle)
   *  When absent, `compileThemeWithModes` falls back to a single `:root` block. */
  tokensDark?: TokenTree;
}

/**
 * Assert the theme SHAPE. Every metadata check reads a length before it calls
 * `trim()`: trim copies the whole string, so a caller-controlled id or label
 * must be refused on the length read, exactly as `validateTenantTheme` does.
 * Compilers call this before normalisation, so the same bounds must hold here.
 */
export function assertTenantTheme(input: unknown): asserts input is TenantTheme {
  if (!input || typeof input !== "object") {
    throw new Error("Theme must be an object");
  }
  const theme = input as Record<string, unknown>;
  if (typeof theme.id !== "string") {
    throw new Error("Theme id is required");
  }
  if (theme.id.length > MAX_THEME_ID_LENGTH) {
    throw new Error("Theme id must match /^[a-z0-9-]{1,64}$/");
  }
  if (theme.id.trim().length === 0) {
    throw new Error("Theme id is required");
  }
  if (typeof theme.label !== "string") {
    throw new Error("Theme label is required");
  }
  if (theme.label.length > MAX_THEME_LABEL_LENGTH) {
    throw new Error(
      "Theme label must be printable text (1-120 chars, no angle brackets or control characters)"
    );
  }
  if (theme.label.trim().length === 0) {
    throw new Error("Theme label is required");
  }
  if (theme.mode !== "light" && theme.mode !== "dark") {
    throw new Error("Theme mode must be light or dark");
  }
  if (!theme.tokens || typeof theme.tokens !== "object") {
    throw new Error("Theme tokens are required");
  }
}
