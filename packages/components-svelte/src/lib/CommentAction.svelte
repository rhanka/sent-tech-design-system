<script lang="ts">
  /**
   * Icon button of the comment surfaces: one text is its accessible name and
   * its tooltip. It takes the glyph itself, never an icon name, so a bundle of
   * the comment kit holds the few glyphs it draws and not the whole icon set.
   * Internal to the kit: hosts use LabelledIconButton.
   */
  import type { Component, Snippet } from "svelte";
  import Icon from "./Icon.svelte";
  import IconButton from "./IconButton.svelte";
  import Tooltip from "./Tooltip.svelte";
  import type { IconGlyph } from "./icons.js";
  import type { GlyphComponentProps } from "./lucide/Glyph.svelte";

  type CommentActionProps = {
    label: string;
    glyph: Component<GlyphComponentProps>;
    /** Shorter text for the tooltip; the accessible name stays `label`. */
    tooltip?: string;
    placement?: "top" | "bottom";
    size?: "sm" | "md" | "touch";
    variant?: "ghost" | "secondary";
    disabled?: boolean;
    expanded?: boolean;
    class?: string;
    onclick: (event: MouseEvent) => void;
    /** Drawn after the glyph, such as a count. */
    children?: Snippet;
  };

  let {
    label,
    glyph,
    tooltip = label,
    placement = "top",
    size = "md",
    variant = "ghost",
    disabled = false,
    expanded,
    class: className,
    onclick,
    children,
  }: CommentActionProps = $props();

  // Icon declares `color` as nullable and the glyphs do not; it never sends one.
  const iconGlyph = $derived(glyph as IconGlyph);
</script>

<Tooltip content={tooltip} {placement} class={className}>
  <IconButton aria-label={label} {size} {variant} {disabled} {onclick} aria-expanded={expanded}>
    <Icon glyph={iconGlyph} />
    {@render children?.()}
  </IconButton>
</Tooltip>
