import React from "react";
import {
  compileTheme,
  sentTechTheme,
  validateTenantTheme,
  type TenantTheme,
} from "@sentropic/design-system-themes";

export type ThemeProviderProps = {
  theme?: TenantTheme;
  namespace?: string;
  children?: React.ReactNode;
};

export function ThemeProvider({ theme = sentTechTheme, namespace = "st", children }: ThemeProviderProps) {
  // Themes arrive as JSON from apps, so values are untrusted: validate
  // before compiling. An invalid theme renders without a style element
  // instead of throwing during render, matching the Svelte provider.
  const validation = React.useMemo(() => validateTenantTheme(theme), [theme]);
  const validId = validation.ok ? validation.theme.id : null;
  const css = React.useMemo(
    () =>
      validation.ok
        ? compileTheme(validation.theme, {
            selector: `[data-st-theme="${validation.theme.id}"]`,
            namespace,
          })
        : "",
    [namespace, validation],
  );

  React.useInsertionEffect(() => {
    if (!validId) return;
    const selector = `style[data-st-theme-provider="${validId}"]`;
    const existing = document.head.querySelector<HTMLStyleElement>(selector);
    const style = existing ?? document.createElement("style");
    style.dataset.stThemeProvider = validId;
    style.textContent = css;

    if (!existing) {
      document.head.appendChild(style);
    }

    return () => {
      if (!existing && style.parentNode) {
        style.parentNode.removeChild(style);
      }
    };
  }, [css, validId]);

  return <div data-st-theme={theme.id}>{children}</div>;
}
