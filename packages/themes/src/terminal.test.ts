import { expect, it } from "vitest";
import { compileThemeWithModes, entropicTheme, forgeTheme, sentTechTheme, xtermTheme } from "./index.js";

it.each([sentTechTheme, forgeTheme, entropicTheme])("keeps $id terminals dark across modes", theme => {
  const css = compileThemeWithModes(theme, { namespace: "demo" });
  expect(css).toContain(':root:not([data-color-mode="light"]) {\n    color-scheme: dark;');
  expect(css).toContain("--demo-terminal-background: var(--demo-semantic-surface-inverse)");
  expect(css).toContain("--demo-terminal-foreground: var(--demo-semantic-text-inverse)");
  expect(css.match(/--demo-terminal-background: var\(--demo-semantic-surface-default\)/g)).toHaveLength(2);
  expect(css.match(/--demo-terminal-foreground: var\(--demo-semantic-text-primary\)/g)).toHaveLength(2);
  expect(css.match(/--demo-terminal-muted:/g)).toHaveLength(3);
  const colors = xtermTheme({ getPropertyValue: key => " " + key + " " }, "demo");
  expect(colors.selectionBackground).toBe("--demo-terminal-selection");
  expect(colors.cursorAccent).toBe(colors.background);
  expect(colors.brightCyan).toBe("--demo-terminal-brightCyan");
  expect(Object.keys(colors)).toHaveLength(21);
  for (const key of Object.values(colors)) expect(css.split(key + ":")).toHaveLength(4);
});
