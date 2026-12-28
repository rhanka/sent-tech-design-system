import { NgTemplateOutlet } from "@angular/common";
import { Component, TemplateRef, Input as NgInput } from "@angular/core";

export type NavShellVariant = "rail" | "drawer";
export type NavShellSide = "left" | "right" | "bottom";

export type NavShellProps = {
  variant?: NavShellVariant;
  title?: string;
  subtitle?: string;
  label?: string;
  open?: boolean;
  side?: NavShellSide;
  flush?: boolean;
  footer?: TemplateRef<unknown>;
  class?: string;
};

@Component({
  selector: "st-nav-shell",
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `
    <aside [attr.data-st-component]="componentName" [attr.aria-label]="label || title" [class]="hostClass">
      <div class="st-navShell__body" [style.display]="flush ? null : 'contents'"><ng-content></ng-content></div>
      @if (footer) {
        <footer class="st-navShell__footer"><ng-container [ngTemplateOutlet]="footer"></ng-container></footer>
      }
    </aside>
  `,
})
export class NavShell {
  static readonly stComponentName = "NavShell";
  readonly componentName = "NavShell";
  @NgInput() variant: NavShellVariant = "rail";
  @NgInput() title?: string;
  @NgInput() subtitle?: string;
  @NgInput() label?: string;
  @NgInput() open?: boolean;
  @NgInput() side: NavShellSide = "left";
  @NgInput() flush = false;
  @NgInput() footer?: TemplateRef<unknown>;
  @NgInput("class") classInput?: string;

  get hostClass(): string {
    return ["st-navShell", `st-navShell--${this.variant}`, this.flush && "st-navShell--flush", this.classInput].filter(Boolean).join(" ");
  }
}
