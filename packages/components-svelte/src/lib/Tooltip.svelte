<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type TooltipProps = Omit<HTMLAttributes<HTMLSpanElement>, "class"> & {
    content: string;
    placement?: "top" | "bottom";
    class?: string;
    children?: Snippet;
    /** H02: when true the tooltip content is not rendered at all. */
    suppressed?: boolean;
    /**
     * H02: when true, on show the content is shifted horizontally so its
     * rect stays at least 0.5rem inside the viewport on both sides.
     * For bottom header tooltips near narrow viewports.
     */
    clamp?: boolean;
  };

  let {
    content,
    placement = "top",
    class: className,
    children,
    suppressed = false,
    clamp = false,
    ...rest
  }: TooltipProps = $props();
  const classes = () => ["st-tooltip", `st-tooltip--${placement}`, className].filter(Boolean).join(" ");

  // 0.5rem expressed in px: getBoundingClientRect only speaks px.
  const CLAMP_MARGIN = 8;
  const CLAMP_SHIFT_PROPERTY = "--st-tooltip-clampShift";

  let contentEl: HTMLSpanElement | undefined = $state();

  function clampOnShow() {
    if (!clamp || !contentEl || typeof window === "undefined") return;
    // Measure the natural position first: a shift left over from a previous
    // show would otherwise be counted twice.
    contentEl.style.removeProperty(CLAMP_SHIFT_PROPERTY);
    const rect = contentEl.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    let shift = 0;
    if (rect.left < CLAMP_MARGIN) shift = CLAMP_MARGIN - rect.left;
    else if (rect.right > viewportWidth - CLAMP_MARGIN) shift = viewportWidth - CLAMP_MARGIN - rect.right;
    if (shift !== 0) contentEl.style.setProperty(CLAMP_SHIFT_PROPERTY, `${shift}px`);
  }

  function resetClamp() {
    contentEl?.style.removeProperty(CLAMP_SHIFT_PROPERTY);
  }
</script>

<span {...rest} class={classes()} onpointerenter={clampOnShow} onpointerleave={resetClamp} onfocusin={clampOnShow} onfocusout={resetClamp}>
  <span class="st-tooltip__trigger">
    {@render children?.()}
  </span>
  {#if !suppressed}
    <span class="st-tooltip__content" role="tooltip" bind:this={contentEl}>{content}</span>
  {/if}
</span>

<style>
  .st-tooltip {
    display: inline-flex;
    position: relative;
  }

  .st-tooltip__trigger {
    display: inline-flex;
  }

  .st-tooltip__content {
    background: var(--st-component-tooltip-background, var(--st-semantic-surface-inverse));
    border-radius: var(--st-component-tooltip-radius, 0.375rem);
    box-shadow: var(--st-component-tooltip-shadow, 0 8px 24px rgb(15 23 42 / 0.12));
    color: var(--st-component-tooltip-text, var(--st-semantic-text-inverse));
    font-size: 0.8125rem;
    line-height: 1.4;
    max-width: 16rem;
    opacity: 0;
    padding: 0.375rem 0.5rem;
    pointer-events: none;
    position: absolute;
    transition: opacity var(--st-motion-fast, 120ms) var(--st-motion-easing, ease);
    width: max-content;
    z-index: var(--st-component-tooltip-zIndex, 80);
  }

  .st-tooltip--top .st-tooltip__content {
    bottom: calc(100% + 0.5rem);
    left: 50%;
    transform: translateX(calc(-50% + var(--st-tooltip-clampShift, 0px)));
  }

  .st-tooltip--bottom .st-tooltip__content {
    left: 50%;
    top: calc(100% + 0.5rem);
    transform: translateX(calc(-50% + var(--st-tooltip-clampShift, 0px)));
  }

  .st-tooltip:hover .st-tooltip__content,
  .st-tooltip:focus-within .st-tooltip__content {
    opacity: 1;
  }
</style>
