import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "preact";
import { classNames } from "./classNames.js";

type Size = "sm" | "md" | "lg";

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
  size?: Size;
  variant?: "secondary" | "danger" | "ghost";
} & (
  | (ButtonHTMLAttributes<HTMLButtonElement> & { href?: never })
  | (AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; disabled?: never })
);
export function IconButton({ size = "md", variant = "ghost", className, children, ...rest }: IconButtonProps) {
  const classes = classNames("st-iconButton", `st-iconButton--${size}`, `st-iconButton--${variant}`, className);
  // JavaScript callers can pass both props despite the exclusive union.
  if (rest.disabled || rest.href === undefined) {
    const { href: _href, ...button } = rest;
    return <button {...button} type={button.type ?? "button"} className={classes}>{children}</button>;
  }
  const { disabled: _disabled, ...link } = rest;
  return <a {...link} className={classes}>{children}</a>;
}
