import { Component, Input as NgInput } from "@angular/core";
import type { OnChanges, OnDestroy, OnInit } from "@angular/core";
import {
  compileTheme,
  sentTechTheme,
  validateCompileOptions,
  validateTenantTheme,
  type TenantTheme,
} from "@sentropic/design-system-themes";

export type ThemeProviderProps = {
  theme?: TenantTheme;
  namespace?: string;
};

@Component({
  selector: "st-theme-provider",
  standalone: true,
  template: `
    <div [attr.data-st-component]="componentName" [attr.data-st-theme]="theme.id">
      <ng-content></ng-content>
    </div>
  `,
})
export class ThemeProvider implements OnInit, OnChanges, OnDestroy {
  static readonly stComponentName = "ThemeProvider";
  readonly componentName = "ThemeProvider";

  @NgInput() theme: TenantTheme = sentTechTheme;
  @NgInput() namespace = "st";

  /** Reference to the injected <style> element so it can be updated/removed. */
  private styleEl: HTMLStyleElement | null = null;

  ngOnInit(): void {
    this.applyTheme();
  }

  ngOnChanges(): void {
    this.applyTheme();
  }

  ngOnDestroy(): void {
    this.removeStyle();
  }

  /**
   * Compile the theme tokens to CSS and inject them into a <style> element.
   * Themes arrive as JSON from apps, so values are untrusted: the theme and
   * the compile options (namespace, selector) are validated before anything is
   * rendered. Rejection is graceful and documented — no style element, any
   * previously injected one removed, and no throw.
   */
  private applyTheme(): void {
    if (typeof document === "undefined") return;
    const validation = validateTenantTheme(this.theme ?? sentTechTheme);
    const namespace = this.namespace ?? "st";
    const options = validation.ok
      ? validateCompileOptions({ selector: `[data-st-theme="${validation.theme.id}"]`, namespace })
      : null;
    if (!validation.ok || !options || !options.ok) {
      this.removeStyle();
      return;
    }
    const theme = validation.theme;
    const css = compileTheme(theme, options.options);

    if (!this.styleEl) {
      this.styleEl = document.createElement("style");
      document.head.appendChild(this.styleEl);
    }
    this.styleEl.setAttribute("data-st-theme-provider", theme.id);
    this.styleEl.textContent = css;
  }

  private removeStyle(): void {
    if (this.styleEl && this.styleEl.parentNode) {
      this.styleEl.parentNode.removeChild(this.styleEl);
    }
    this.styleEl = null;
  }
}
