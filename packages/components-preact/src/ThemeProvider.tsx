import {
  compileTheme,
  sentTechTheme,
  validateTenantTheme,
  type TenantTheme,
} from "@sentropic/design-system-themes";
import { useMemo } from "preact/hooks";
import { useInsertionEffect } from "./runtime.js";
import type { ComponentChildren } from "./runtime.js";
import { useValue } from "./signals.js";
import type { MaybeSignal } from "./signals.js";

export type ThemeProviderProps = {
  theme?: MaybeSignal<TenantTheme>;
  namespace?: MaybeSignal<string>;
  children?: ComponentChildren;
};

export function ThemeProvider({ theme = sentTechTheme, namespace = "st", children }: ThemeProviderProps) {
  const themeValue = useValue(theme);
  const namespaceValue = useValue(namespace);
  // Themes arrive as JSON from apps, so values are untrusted: validate
  // before compiling. An invalid theme renders without a style element
  // instead of throwing during render, matching the Svelte provider.
  const validation = useMemo(() => validateTenantTheme(themeValue), [themeValue]);
  const validId = validation.ok ? validation.theme.id : null;
  const css = useMemo(
    () =>
      validation.ok
        ? compileTheme(validation.theme, {
            selector: `[data-st-theme="${validation.theme.id}"]`,
            namespace: namespaceValue,
          })
        : "",
    [namespaceValue, validation],
  );

  useInsertionEffect(() => {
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

  return <div data-st-theme={themeValue.id}>{children}</div>;
}
