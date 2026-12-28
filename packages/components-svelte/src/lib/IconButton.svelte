<script lang="ts" generics="Label extends string = string">
  import "./icon-link.css";
  import type { Snippet } from "svelte";
  import type { HTMLAnchorAttributes, HTMLButtonAttributes } from "svelte/elements";

  /**
   * Icon-only button primitive with a mandatory `aria-label` and a >= 44 x 44 px
   * hit area at every visual size (`sm`, `md`, `lg`, `touch`). Keep at least a
   * `0.75rem`
   * (12 px) gap between adjacent `sm` buttons in compact groups so hit targets do
   * not overlap. For secondary and repeated UI actions (icon-first rule),
   * prefer {@link LabelledIconButton} so the tooltip and accessible name stay
   * paired.
   */
  interface IconButtonBase {
    size?: "sm" | "md" | "lg" | "touch";
    variant?: "ghost" | "secondary" | "danger";
    class?: string;
    children: Snippet;
  }

  // Keep the accessible name generic so the emitted component signature
  // doesn't expand keyof across two native attribute maps including data-*.
  type OwnKey = keyof IconButtonBase | "aria-label" | "type" | "disabled" | "href";
  interface ButtonProps extends IconButtonBase, Omit<HTMLButtonAttributes, OwnKey> {
    href?: never;
    type?: "button" | "submit" | "reset";
    disabled?: boolean;
  }
  interface LinkProps extends IconButtonBase, Omit<HTMLAnchorAttributes, OwnKey> {
    href: string;
    type?: never;
    disabled?: never;
  }
  type IconButtonProps<Name extends string = string> = { "aria-label": Name } & (ButtonProps | LinkProps);

  let {
    "aria-label": ariaLabel,
    size = "md",
    variant = "ghost",
    type = "button",
    class: className,
    children,
    ...rest
  }: IconButtonProps<Label> = $props();

  const classes = () =>
    ["st-iconButton", `st-iconButton--${size}`, `st-iconButton--${variant}`, className]
      .filter(Boolean)
      .join(" ");
</script>

{#if !rest.disabled && rest.href !== undefined}
  {@const { disabled, ...link } = rest}
  <a {...link} class={classes()} aria-label={ariaLabel}>
    {@render children()}
  </a>
{:else}
  {@const { href, disabled = false, ...button } = rest}
  <button {...button} class={classes()} {type} {disabled} aria-label={ariaLabel}>
    {@render children()}
  </button>
{/if}

<style>
  .st-iconButton {
    align-items: center;
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--st-component-iconButton-radius, 0.375rem);
    color: var(--st-component-iconButton-text, var(--st-semantic-text-primary));
    cursor: pointer;
    display: inline-flex;
    flex: 0 0 auto;
    font: inherit;
    justify-content: center;
    padding: 0;
    position: relative;
    transition:
      background-color var(--st-motion-fast, 120ms) var(--st-motion-easing, ease),
      border-color var(--st-motion-fast, 120ms) var(--st-motion-easing, ease),
      color var(--st-motion-fast, 120ms) var(--st-motion-easing, ease);
  }

  .st-iconButton::before {
    content: "";
    height: 100%;
    left: 50%;
    min-height: 2.75rem;
    min-width: 2.75rem;
    position: absolute;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 100%;
  }

  .st-iconButton--sm {
    height: var(--st-component-iconButton-smSize, 2rem);
    width: var(--st-component-iconButton-smSize, 2rem);
  }

  .st-iconButton--md {
    height: var(--st-component-iconButton-mdSize, 2.25rem);
    width: var(--st-component-iconButton-mdSize, 2.25rem);
  }

  .st-iconButton--lg {
    height: var(--st-component-iconButton-lgSize, 2.5rem);
    width: var(--st-component-iconButton-lgSize, 2.5rem);
  }

  /* H01: real 2.75rem (44 px) touch box for header controls; the `::before`
     hit-area rule above stays the source of the >= 44 px guarantee. */
  .st-iconButton--touch {
    height: var(--st-component-iconButton-touchSize, 2.75rem);
    width: var(--st-component-iconButton-touchSize, 2.75rem);
  }

  .st-iconButton--secondary {
    background: var(--st-component-control-background, var(--st-semantic-surface-default));
    border-color: var(--st-component-control-border, var(--st-semantic-border-subtle));
  }

  .st-iconButton--danger {
    color: var(--st-semantic-feedback-danger, #b91c1c);
  }

  .st-iconButton:hover:not(:disabled) {
    background: var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle));
  }

  .st-iconButton--secondary:hover:not(:disabled) {
    border-color: var(--st-component-control-hoverBorder, var(--st-semantic-border-strong));
  }

  .st-iconButton:focus-visible {
    border-color: var(--st-component-iconButton-focusRing, var(--st-semantic-border-interactive));
    box-shadow: 0 0 0 2px var(--st-component-iconButton-focusRing, var(--st-semantic-border-interactive));
    outline: none;
  }

  .st-iconButton:disabled {
    color: var(--st-component-control-disabledText, var(--st-semantic-text-muted));
    cursor: not-allowed;
  }
</style>
