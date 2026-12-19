/** The terminal stays dark when the surrounding theme changes mode. */
const ansi = {
  black: "#0f172a", red: "#f87171", green: "#4ade80", yellow: "#facc15",
  blue: "#60a5fa", magenta: "#c084fc", cyan: "#22d3ee", white: "#e2e8f0",
  brightBlack: "#94a3b8", brightRed: "#fca5a5", brightGreen: "#86efac", brightYellow: "#fde047",
  brightBlue: "#93c5fd", brightMagenta: "#d8b4fe", brightCyan: "#67e8f9", brightWhite: "#ffffff"
};

export function terminalDefaults(namespace: string, dark: boolean) {
  const semantic = (key: string) => `var(--${namespace}-semantic-${key})`;
  return {
    background: semantic(dark ? "surface-default" : "surface-inverse"),
    foreground: semantic(dark ? "text-primary" : "text-inverse"),
    muted: ansi.brightBlack,
    cursor: `var(--${namespace}-terminal-foreground)`,
    selection: "#334f73",
    ...ansi
  };
}

/** Pass getComputedStyle(terminalHost) after applying or switching a theme.
 * xterm needs resolved colors, not CSS var() expressions. */
export function xtermTheme(style: Pick<CSSStyleDeclaration, "getPropertyValue">, namespace = "st") {
  const read = (key: string) => style.getPropertyValue(`--${namespace}-terminal-${key}`).trim();
  const palette = Object.fromEntries(Object.keys(ansi).map(key => [key, read(key)])) as typeof ansi;
  return {
    background: read("background"),
    foreground: read("foreground"),
    cursor: read("cursor"),
    cursorAccent: read("background"),
    selectionBackground: read("selection"),
    ...palette
  };
}
