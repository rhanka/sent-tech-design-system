import React from "react";
import { classNames } from "./classNames.js";
import { Icon, type IconName } from "./Icon.js";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  type?: "button" | "submit" | "reset";
  /** Optional leading decorative DS icon (spaced via `--st-component-button-anatomy-icon-gap`). */
  icon?: IconName;
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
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
