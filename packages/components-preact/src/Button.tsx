import type { ButtonHTMLAttributes } from "preact";
import { useMemo } from "preact/hooks";
import { buttonLabelDiagnosticsEnabled, watchButtonLabel } from "./button-label.js";
import { classNames } from "./classNames.js";
import { Icon, type IconName } from "./Icon.js";
import { forwardRef, type ForwardedRef } from "./runtime.js";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
  [key: `data-${string}`]: unknown;
  variant?: ButtonVariant;
  size?: ButtonSize;
  type?: "button" | "submit" | "reset";
  /** Optional leading decorative DS icon (spaced via `--st-component-button-anatomy-icon-gap`). */
  icon?: IconName;
};

const useLabelRef = buttonLabelDiagnosticsEnabled()
  ? function useLabelRef(ref: ForwardedRef<HTMLButtonElement>) {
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
  : (ref: ForwardedRef<HTMLButtonElement>) => ref;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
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
