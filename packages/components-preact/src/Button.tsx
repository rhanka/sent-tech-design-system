import type { ButtonHTMLAttributes } from "preact";
import { classNames } from "./classNames.js";
import { Icon, type IconName } from "./Icon.js";
import { forwardRef } from "./runtime.js";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  type?: "button" | "submit" | "reset";
  /** Optional leading decorative DS icon (spaced via `--st-component-button-anatomy-icon-gap`). */
  icon?: IconName;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", type = "button", icon, className, children, ...rest }, ref) => (
    <button
      {...rest}
      ref={ref}
      type={type}
      className={classNames("st-button", `st-button--${variant}`, `st-button--${size}`, className)}
    >
      {icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  ),
);

Button.displayName = "Button";
