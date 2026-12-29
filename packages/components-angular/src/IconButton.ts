import { NgTemplateOutlet } from "@angular/common";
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
  [key: `data-${string}`]: unknown;
  size?: IconButtonSize;
  variant?: IconButtonVariant;
  type?: "button" | "submit" | "reset";
  href?: string;
  target?: string;
  rel?: string;
  download?: string | boolean;
  id?: string;
  disabled?: boolean;
  "aria-current"?: string;
  "aria-describedby"?: string;
  title?: string;
  "aria-label"?: string;
  "aria-pressed"?: boolean;
  "aria-expanded"?: boolean;
  class?: string;
};

@Component({
  selector: "st-icon-button",
  standalone: true,
  imports: [NgTemplateOutlet],
  // Static id attributes also land on the host. Keep a single fragment target.
  host: { "[attr.id]": "href !== undefined && !disabled ? null : id" },
  styles: [":host { display: contents; }"],
  template: `
    <ng-template #icon><ng-content></ng-content></ng-template>
    @if (href !== undefined && !disabled) {
      <a [attr.data-st-component]="componentName" [class]="hostClass" [href]="href"
        [attr.id]="id" [attr.target]="target" [attr.rel]="rel"
        [attr.download]="download === true ? '' : download === false ? null : download"
        [attr.title]="title" [attr.aria-label]="ariaLabel"
        [attr.aria-current]="ariaCurrent" [attr.aria-describedby]="ariaDescribedby">
        <ng-container [ngTemplateOutlet]="icon"></ng-container>
      </a>
    } @else {
      <button [attr.data-st-component]="componentName" [class]="hostClass"
        [type]="typeInput ?? 'button'" [disabled]="disabled ?? false"
        [attr.aria-pressed]="ariaPressed ?? null" [attr.aria-expanded]="ariaExpanded ?? null"
        [attr.title]="title" [attr.aria-label]="ariaLabel"
        [attr.aria-current]="ariaCurrent" [attr.aria-describedby]="ariaDescribedby">
        <ng-container [ngTemplateOutlet]="icon"></ng-container>
      </button>
    }
  `,
})
export class IconButton {
  static readonly stComponentName = "IconButton";
  readonly componentName = "IconButton";
  @NgInput() size: IconButtonSize = "md";
  @NgInput() variant: IconButtonVariant = "ghost";
  @NgInput("type") typeInput?: "button" | "submit" | "reset";
  @NgInput() href?: string;
  @NgInput() target?: string;
  @NgInput() rel?: string;
  @NgInput() download?: string | boolean;
  @NgInput() id?: string;
  @NgInput() title?: string;
  @NgInput("aria-current") ariaCurrent?: string | null;
  @NgInput("aria-describedby") ariaDescribedby?: string | null;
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
