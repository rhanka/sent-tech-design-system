import { afterNextRender, Component, DestroyRef, ElementRef, inject, Input as NgInput } from "@angular/core";

import { watchButtonLabel } from "./button-label.js";
import { classNames } from "./classNames.js";
import { Icon, type IconName } from "./Icon.js";

declare const ngDevMode: boolean | object | undefined;

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = {
  [key: `data-${string}`]: unknown;
  variant?: ButtonVariant;
  size?: ButtonSize;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  /** Optional leading decorative DS icon (spaced via `--st-component-button-anatomy-icon-gap`). */
  icon?: IconName;
  "aria-label"?: string;
  "aria-disabled"?: boolean | string;
  "aria-pressed"?: boolean | string;
  class?: string;
};

@Component({
  selector: "st-button",
  standalone: true,
  imports: [Icon],
  template: `
    <button
      [attr.data-st-component]="componentName"
      [class]="hostClass"
      [type]="typeInput ?? 'button'"
      [disabled]="disabled ?? false"
      [attr.aria-label]="ariaLabel ?? null"
      [attr.aria-disabled]="ariaDisabled ?? null"
      [attr.aria-pressed]="ariaPressed ?? null"
    >
      @if (icon) {
        <st-icon [name]="icon"></st-icon>
      }
      <ng-content></ng-content>
    </button>
  `,
})
export class Button {
  static readonly stComponentName = "Button";
  readonly componentName = "Button";
  @NgInput() variant?: ButtonVariant;
  @NgInput() size?: ButtonSize;
  @NgInput("type") typeInput?: "button" | "submit" | "reset";
  @NgInput() disabled?: boolean;
  @NgInput() icon?: IconName;
  @NgInput("aria-label") ariaLabel?: string;
  @NgInput("aria-disabled") ariaDisabled?: boolean | string;
  @NgInput("aria-pressed") ariaPressed?: boolean | string;
  @NgInput("class") classInput?: string;

  constructor(host?: ElementRef<HTMLElement>) {
    if ((typeof ngDevMode === "undefined" || ngDevMode) && host) {
      const destroy = inject(DestroyRef);
      afterNextRender(() => {
        const button = host.nativeElement.querySelector("button");
        if (button) destroy.onDestroy(watchButtonLabel(button));
      });
    }
  }

  get hostClass(): string {
    return classNames(
      "st-button",
      `st-button--${this.variant ?? "primary"}`,
      `st-button--${this.size ?? "md"}`,
      this.classInput,
    );
  }
}
