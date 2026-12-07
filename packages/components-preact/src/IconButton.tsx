import type { ButtonHTMLAttributes } from "preact";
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
export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  size?: Size;
  variant?: "secondary" | "danger" | "ghost";
};
export function IconButton({ size = "md", variant = "ghost", type = "button", className, children, ...rest }: IconButtonProps) {
  return (
    <button {...rest} type={type} className={classNames("st-iconButton", `st-iconButton--${size}`, `st-iconButton--${variant}`, className)}>
      {children}
    </button>
  );
}
