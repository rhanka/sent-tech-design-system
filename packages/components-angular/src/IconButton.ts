import { Component, Input as NgInput } from "@angular/core";

import { classNames } from "./classNames.js";

export type IconButtonSize = "sm" | "md" | "lg";

export type IconButtonVariant = "secondary" | "danger" | "ghost";

/**
 * Icon-only button primitive requiring an accessible `aria-label` and providing
 * a >= 44 x 44 px hit area at every visual size (`sm`, `md`, `lg`). Keep at
 * least a `0.75rem` (12 px) gap between adjacent `sm` buttons in compact groups
 * so hit targets do not overlap. For secondary and repeated UI actions
 * (icon-first rule), pair the icon with a tooltip and accessible name rather
 * than rendering an unnamed icon.
 */
export type IconButtonProps = {
  size?: IconButtonSize;
  variant?: IconButtonVariant;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  "aria-label"?: string;
  "aria-pressed"?: boolean;
  "aria-expanded"?: boolean;
  class?: string;
};

@Component({
  selector: "st-icon-button",
  standalone: true,
  template: `
    <button
      [attr.data-st-component]="componentName"
      [class]="hostClass"
      [type]="typeInput ?? 'button'"
      [disabled]="disabled ?? false"
      [attr.aria-label]="ariaLabel ?? null"
      [attr.aria-pressed]="ariaPressed ?? null"
      [attr.aria-expanded]="ariaExpanded ?? null"
    >
      <ng-content></ng-content>
    </button>
  `,
})
export class IconButton {
  static readonly stComponentName = "IconButton";
  readonly componentName = "IconButton";
  @NgInput() size: IconButtonSize = "md";
  @NgInput() variant: IconButtonVariant = "ghost";
  @NgInput("type") typeInput?: "button" | "submit" | "reset";
  @NgInput() disabled?: boolean;
  @NgInput("aria-label") ariaLabel?: string;
  @NgInput("aria-pressed") ariaPressed?: boolean;
  @NgInput("aria-expanded") ariaExpanded?: boolean;
  @NgInput("class") classInput?: string;

  get hostClass(): string {
    return classNames(
      "st-iconButton",
      `st-iconButton--${this.size}`,
      `st-iconButton--${this.variant}`,
      this.classInput,
    );
  }
}
