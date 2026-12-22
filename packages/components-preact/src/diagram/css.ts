import type { CSSProperties } from "preact";

/**
 * Inline style object of a CSS declaration list.
 *
 * The shared diagram model publishes its inline styles as declaration strings
 * (`linkLegendBoxStyle`, `sceneLabelPillStyle`, `foldToggleStyle`), and the
 * Svelte and Vue hosts write theirs the same way. JSX needs an object: React
 * refuses a string. Custom properties keep their name, the others are
 * camel-cased. Values never contain a semicolon.
 */
export function css(declarations: string | undefined): CSSProperties | undefined {
  if (declarations === undefined) return undefined;
  const style: Record<string, string> = {};
  for (const declaration of declarations.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon === -1) continue;
    const name = declaration.slice(0, colon).trim();
    style[name.startsWith("--") ? name : name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())] =
      declaration.slice(colon + 1).trim();
  }
  return style as unknown as CSSProperties;
}

/** Copy of a props object without its `undefined` entries: the card model tests for presence. */
export function defined<T extends object>(props: T): T {
  return Object.fromEntries(Object.entries(props).filter(([, value]) => value !== undefined)) as T;
}
