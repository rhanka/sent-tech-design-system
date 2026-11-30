// Private pack DS facade: @sentropic/design-system-preact (L1b preview).
// Stable pack-local module for the admitted Button and Badge exports. The
// class names, tones, variants and sizes mirror the DS components; the module
// imports the single shared preact instance through the logical specifier so
// authored islands and DS components share one runtime. No React in this
// graph: this module must never import react, react-dom or preact/compat.

import { h } from "preact";
import type { ComponentChildren } from "preact";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  type?: "button" | "submit" | "reset";
  className?: string;
  onClick?: (event: MouseEvent) => void;
  children?: ComponentChildren;
}

export type BadgeTone = "neutral" | "success" | "warning" | "error" | "info";

export interface BadgeProps {
  tone?: BadgeTone;
  className?: string;
  children?: ComponentChildren;
}

function classes(...parts: Array<string | undefined>): string {
  return parts.filter((part) => part !== undefined && part.length > 0).join(" ");
}

// Class names follow packages/components-react/src/styles.css, vendored into
// the closure as ds-styles.css.

export function Button(props: ButtonProps): unknown {
  const { variant = "primary", size = "md", type = "button", className, onClick, children } = props;
  return h(
    "button",
    {
      type,
      class: classes("st-button", `st-button--${variant}`, `st-button--${size}`, className),
      onClick,
    },
    children,
  );
}

export function Badge(props: BadgeProps): unknown {
  const { tone = "neutral", className, children } = props;
  return h("span", { class: classes("st-badge", `st-badge--${tone}`, className) }, children);
}
