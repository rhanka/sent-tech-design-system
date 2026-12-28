import React from "react";
import { useMemo } from "react";
import { buttonLabelDiagnosticsEnabled, watchButtonLabel } from "./button-label.js";
import { classNames } from "./classNames.js";
import { Icon, type IconName } from "./Icon.js";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
  [key: `data-${string}`]: unknown;
  variant?: ButtonVariant;
  size?: ButtonSize;
  type?: "button" | "submit" | "reset";
  /** Optional leading decorative DS icon (spaced via `--st-component-button-anatomy-icon-gap`). */
  icon?: IconName;
};

const useLabelRef = buttonLabelDiagnosticsEnabled()
  ? function useLabelRef(ref: React.ForwardedRef<HTMLButtonElement>) {
      return useMemo(() => {
        let stopWatching: (() => void) | undefined;
        let releaseRef: unknown;
        return (button: HTMLButtonElement | null) => {
          stopWatching?.();
          if (typeof releaseRef === "function") {
            releaseRef();
            releaseRef = undefined;
          } else if (typeof ref === "function") {
            releaseRef = ref(button);
          } else if (ref) {
            ref.current = button;
          }
          stopWatching = button ? watchButtonLabel(button) : undefined;
        };
      }, [ref]);
    }
  : (ref: React.ForwardedRef<HTMLButtonElement>) => ref;

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", type = "button", icon, className, children, ...rest }, ref) => (
    <button
      {...rest}
      ref={useLabelRef(ref)}
      type={type}
      className={classNames("st-button", `st-button--${variant}`, `st-button--${size}`, className)}
    >
      {icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  ),
);

Button.displayName = "Button";
