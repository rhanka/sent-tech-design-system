import {
  compileTheme,
  sentTechTheme,
  validateCompileOptions,
  validateTenantTheme,
  type TenantTheme,
} from "@sentropic/design-system-themes";
import { useMemo, useRef } from "preact/hooks";
import { useInsertionEffect } from "./runtime.js";
import type { ComponentChildren } from "./runtime.js";
import { useValue } from "./signals.js";
import type { MaybeSignal } from "./signals.js";

export type ThemeProviderProps = {
  theme?: MaybeSignal<TenantTheme>;
  namespace?: MaybeSignal<string>;
  children?: ComponentChildren;
};

/** The accepted render: the validated theme id and its compiled CSS. */
type CompiledTheme = { id: string; css: string };

export function ThemeProvider({ theme = sentTechTheme, namespace = "st", children }: ThemeProviderProps) {
  const themeValue = useValue(theme);
  const namespaceValue = useValue(namespace);
  // Themes arrive as JSON from apps, so values are untrusted: validate the
  // theme AND the compile options (namespace, selector) before compiling.
  // Rejection is graceful and documented: the provider injects no style and
  // throws nothing, rather than crashing the render on a compiler error.
  const compiled = useMemo<CompiledTheme | null>(() => {
    const validation = validateTenantTheme(themeValue);
    if (!validation.ok) return null;
    const options = validateCompileOptions({
      selector: `[data-st-theme="${validation.theme.id}"]`,
      namespace: namespaceValue,
    });
    if (!options.ok) return null;
    return { id: validation.theme.id, css: compileTheme(validation.theme, options.options) };
  }, [namespaceValue, themeValue]);

  // The style element this provider created, so a rejection can remove the
  // CSS it installed earlier instead of leaving a stale, unvalidated sheet.
  const installedRef = useRef<HTMLStyleElement | null>(null);

  useInsertionEffect(() => {
    if (!compiled) {
      const installed = installedRef.current;
      if (installed?.parentNode) {
        installed.parentNode.removeChild(installed);
      }
      installedRef.current = null;
      return;
    }
    const selector = `style[data-st-theme-provider="${compiled.id}"]`;
    const existing = document.head.querySelector<HTMLStyleElement>(selector);
    const style = existing ?? document.createElement("style");
    style.dataset.stThemeProvider = compiled.id;
    style.textContent = compiled.css;

    if (existing) {
      // Someone else owns this sheet: reuse it in place and leave it alone.
      installedRef.current = null;
      return;
    }

    document.head.appendChild(style);
    installedRef.current = style;

    return () => {
      if (style.parentNode) {
        style.parentNode.removeChild(style);
      }
      if (installedRef.current === style) {
        installedRef.current = null;
      }
    };
  }, [compiled]);

  return <div data-st-theme={themeValue.id}>{children}</div>;
}
