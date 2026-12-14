<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { IconName } from "./icons.js";

  /**
   * Icon-first action button: secondary and repeated actions use
   * LabelledIconButton (icon + tooltip + accessible name, never icon-only
   * without a name); the single primary action of a surface pairs a leading
   * icon (`Button` with `icon`) with a visible text label; state labels stay
   * textual.
   */
  export type LabelledIconButtonProps = {
    /** Hover/focus label AND accessible name. The two are the same string by contract. */
    label: string;
    /** DS icon rendered inside the button. */
    icon: IconName;
    /** Forwarded to IconButton. */
    size?: "sm" | "md" | "lg" | "touch";
    /** Forwarded to IconButton. */
    variant?: "ghost" | "secondary" | "danger";
    /** Forwarded to IconButton. */
    disabled?: boolean;
    /** Forwarded to Tooltip. */
    tooltipPlacement?: "top" | "bottom";
    onclick?: (event: MouseEvent) => void;
    class?: string;
    // CA-L1 amendment (AS-1 fold-in, additive only): pressed -> aria-pressed,
    // ariaKeyshortcuts -> aria-keyshortcuts, tooltipContent overrides the
    // Tooltip content while the accessible name stays `label`.
    /** Toggle state, rendered as aria-pressed on the button. */
    pressed?: boolean;
    /** WAI-ARIA key-shortcut grammar, rendered as aria-keyshortcuts verbatim. */
    ariaKeyshortcuts?: string;
    /** Overrides the Tooltip content; the accessible name stays `label`. */
    tooltipContent?: string;
    // H01b (reader header, additive only): the header controls pair the icon
    // with an optional badge, an expansion state and a 2.75rem touch box.
    /** Expansion state, rendered as aria-expanded on the button. */
    expanded?: boolean;
    /** Id of the element this button controls, rendered as aria-controls. */
    controls?: string;
    /** Popup kind, rendered as aria-haspopup ("menu" or "dialog"). */
    haspopup?: "menu" | "dialog";
    /** Rendered inside the button after the icon (e.g. an unread count badge). */
    badge?: Snippet;
    /** Forwarded to Icon; the DS default (18) applies when omitted. */
    iconSize?: number;
    /** Forwarded to Icon; the theme token applies when omitted. */
    iconStrokeWidth?: number;
    /** Forwarded to Tooltip as `suppressed`: no tooltip content rendered. */
    tooltipSuppressed?: boolean;
  };
</script>

<script lang="ts">
  import Icon from "./Icon.svelte";
  import IconButton from "./IconButton.svelte";
  import Tooltip from "./Tooltip.svelte";

  let {
    label,
    icon,
    size = "md",
    variant = "ghost",
    disabled = false,
    tooltipPlacement = "top",
    onclick,
    class: className,
    pressed,
    ariaKeyshortcuts,
    tooltipContent,
    expanded,
    controls,
    haspopup,
    badge,
    iconSize,
    iconStrokeWidth,
    tooltipSuppressed
  }: LabelledIconButtonProps = $props();

  $effect(() => {
    if (typeof label !== "string" || label.trim().length === 0) {
      const nodeEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } })
        .process?.env?.NODE_ENV;
      if (nodeEnv !== "production") {
        console.warn("[LabelledIconButton] `label` must be a non-empty string (accessible name and tooltip require text).");
      }
    }
  });

  const resolvedTooltipContent = $derived(tooltipContent?.trim() ? tooltipContent : label);
</script>

<Tooltip content={resolvedTooltipContent} placement={tooltipPlacement} class={className} suppressed={tooltipSuppressed}>
  <IconButton
    aria-label={label}
    {size}
    {variant}
    {disabled}
    {onclick}
    aria-pressed={pressed}
    aria-keyshortcuts={ariaKeyshortcuts}
    aria-expanded={expanded}
    aria-controls={controls}
    aria-haspopup={haspopup}
  >
    <Icon name={icon} size={iconSize} strokeWidth={iconStrokeWidth} />
    {#if badge}{@render badge()}{/if}
  </IconButton>
</Tooltip>
