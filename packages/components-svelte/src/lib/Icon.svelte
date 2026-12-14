<script lang="ts">
  // The token rules ship as a stylesheet, not a `<style>` block: they are all
  // `:global(...)`, so nothing needs Svelte's scoping, and a stylesheet is read
  // from disk by the consumer's dev server while a component style block goes
  // through the virtual `?svelte&type=style` module (see `icon.css`).
  import "./icon.css";
  import type { SVGAttributes } from "svelte/elements";
  import { ICONS, type IconGlyph, type IconName } from "./icons.js";

  type IconProps = Omit<SVGAttributes<SVGElement>, "class"> & {
    /** Square size in px. Default 18 — the DS-standard inline glyph size. */
    size?: number;
    /**
     * Stroke width. When omitted, the theme token
     * `--st-component-icon-strokeWidth` applies (default 2.25 — the DS's
     * existing lucide usage). When set, it wins over the token.
     */
    strokeWidth?: number;
    /**
     * Accessible name. When set, the icon is exposed as an image with this
     * label; when omitted, the icon is decorative (`aria-hidden`).
     */
    title?: string;
    class?: string;
    /**
     * Canonical DS icon name (see {@link IconName}).
     *
     * Exactly one of `name` or `glyph` is expected: `glyph` wins when both
     * are set, and neither renders nothing.
     */
    name?: IconName;
    /**
     * Arbitrary lucide glyph; wins over `name` when both are set.
     *
     * Exactly one of `name` or `glyph` is expected: `glyph` wins when both
     * are set, and neither renders nothing.
     */
    glyph?: IconGlyph;
  };

  let {
    name,
    glyph,
    size = 18,
    strokeWidth,
    title,
    class: className,
    ...rest
  }: IconProps = $props();

  // `glyph` wins when both are set; neither renders nothing (no `{#if}` body).
  const Glyph = $derived(glyph ?? (name === undefined ? undefined : ICONS[name]));
  const classes = $derived(["st-icon", className].filter(Boolean).join(" "));
  // An explicit prop is marked so the token rule below leaves it alone; the
  // presentation attribute keeps 2.25 when no stylesheet or theme is loaded.
  const strokeMarker = $derived(strokeWidth == null ? undefined : "prop");
</script>

{#if Glyph}
  <Glyph
    {size}
    strokeWidth={strokeWidth ?? 2.25}
    data-st-icon-stroke={strokeMarker}
    class={classes}
    role={title ? "img" : undefined}
    aria-label={title}
    aria-hidden={title ? undefined : "true"}
    focusable="false"
    {...rest}
  />
{/if}
