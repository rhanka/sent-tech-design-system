<script lang="ts" module>
  import type { HTMLButtonAttributes } from "svelte/elements";

  export type CommentPinVariant = "inline" | "margin" | "element" | "cluster";

  export type CommentPinProps = Omit<
    HTMLButtonAttributes,
    "class" | "type" | "aria-label" | "tabindex"
  > & {
    /**
     * 1-based document order index. Deprecated for display: the pin no longer
     * draws this number (it only ever confused readers with the message
     * count). Kept for compatibility — still emitted as `data-pin-index` and
     * still substituted into host `pinLabel` templates that use `{index}`.
     */
    index: number;
    /** Number of messages in the thread (or total across clustered threads). Drawn beside the glyph when > 1. */
    count?: number;
    /** Whether the thread has unread comments for the current user. */
    unread?: boolean;
    /** Resolved visual state (`resolved` <=> wire `state: 'closed'`). */
    resolved?: boolean;
    /** Whether this thread is currently selected/active. */
    active?: boolean;
    /** Full accessible label (e.g. "Comment thread 1, 3 comments, 1 unread, on '…'"). */
    label: string;
    /**
     * Set when the pin opens a floating surface: whether that surface is open.
     * The pin then exposes `aria-expanded` instead of `aria-pressed`.
     */
    expanded?: boolean;
    /** Placement variant (`margin` defaults `tabindex` to -1 per SPEC-r6 §3). */
    variant?: CommentPinVariant;
    /** Explicit tabindex override. */
    tabindex?: number;
    class?: string;
    onActivate?: () => void;
  };
</script>

<script lang="ts">
  import { Check, MessageSquare } from "./lucide/index.js";

  let {
    index,
    count = 1,
    unread = false,
    resolved = false,
    active = false,
    label,
    expanded,
    variant = "inline",
    tabindex,
    class: className,
    onActivate,
    onclick,
    ...rest
  }: CommentPinProps = $props();

  const effectiveTabIndex = $derived(tabindex ?? (variant === "margin" ? -1 : 0));

  const classes = $derived(
    [
      "st-review-pin",
      `st-review-pin--${variant}`,
      resolved ? "st-review-pin--resolved" : undefined,
      active ? "st-review-pin--active" : undefined,
      unread ? "st-review-pin--unread" : undefined,
      className,
    ]
      .filter(Boolean)
      .join(" "),
  );

  function handleClick(event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement }) {
    onclick?.(event);
    onActivate?.();
  }
</script>

<button
  {...rest}
  type="button"
  class={classes}
  tabindex={effectiveTabIndex}
  aria-label={label}
  aria-pressed={expanded === undefined ? (active ? "true" : "false") : undefined}
  aria-expanded={expanded}
  aria-haspopup={expanded === undefined ? undefined : "dialog"}
  data-pin-index={index}
  data-pin-variant={variant}
  data-resolved={resolved ? "true" : "false"}
  data-unread={unread ? "true" : "false"}
  data-active={active ? "true" : "false"}
  onclick={handleClick}
>
  <span class="st-review-pin__glyph" aria-hidden="true">
    <MessageSquare size={14} strokeWidth={2} aria-hidden="true" />
  </span>

  {#if count > 1}
    <span class="st-review-pin__count" aria-hidden="true">{count}</span>
  {/if}

  {#if resolved}
    <span class="st-review-pin__resolved-badge" aria-hidden="true">
      <Check size={9} strokeWidth={3.5} aria-hidden="true" />
    </span>
  {/if}

  {#if unread}
    <span class="st-review-pin__unread-dot" aria-hidden="true"></span>
  {/if}
</button>

<style>
  .st-review-pin {
    align-items: center;
    background: var(
      --st-component-review-pin-background,
      var(--st-semantic-surface-raised, #ffffff)
    );
    border: 1.5px solid
      var(--st-component-review-pin-border, var(--st-semantic-border-interactive, #2563eb));
    border-radius: 999px;
    box-shadow: var(--st-component-review-pin-shadow, 0 2px 6px rgb(15 23 42 / 0.14));
    color: var(--st-component-review-pin-text, var(--st-semantic-text-primary));
    cursor: pointer;
    display: inline-flex;
    font-family: inherit;
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    gap: 0.1875rem;
    justify-content: center;
    line-height: 1;
    min-height: 1.5rem;
    min-width: 1.5rem;
    padding: 0 0.375rem;
    position: relative;
    transition:
      background-color var(--st-motion-fast, 120ms) var(--st-motion-easing, ease),
      border-color var(--st-motion-fast, 120ms) var(--st-motion-easing, ease),
      color var(--st-motion-fast, 120ms) var(--st-motion-easing, ease),
      transform var(--st-motion-fast, 120ms) var(--st-motion-easing, ease),
      opacity var(--st-motion-fast, 120ms) var(--st-motion-easing, ease);
  }

  .st-review-pin:hover {
    background: var(
      --st-component-review-pin-hoverBackground,
      var(--st-semantic-surface-subtle, #f1f5f9)
    );
  }

  .st-review-pin--active {
    background: var(
      --st-component-review-pin-activeBackground,
      var(--st-semantic-action-primary, #2563eb)
    );
    border-color: var(
      --st-component-review-pin-activeBorder,
      var(--st-semantic-action-primary, #2563eb)
    );
    /* Double ring: the active state reads by shape, not by colour alone. */
    box-shadow:
      0 0 0 2px var(--st-semantic-surface-raised, #ffffff),
      0 0 0 4px
        var(
          --st-component-review-pin-activeBorder,
          var(--st-semantic-action-primary, #2563eb)
        ),
      var(--st-component-review-pin-shadow, 0 2px 6px rgb(15 23 42 / 0.14));
    color: var(
      --st-component-review-pin-activeText,
      var(--st-semantic-action-primaryText, #ffffff)
    );
  }

  .st-review-pin--active:hover {
    background: var(
      --st-component-review-pin-activeBackground,
      var(--st-semantic-action-primary, #2563eb)
    );
  }

  .st-review-pin--resolved {
    border-color: var(
      --st-component-review-pin-resolvedBorder,
      var(--st-semantic-feedback-success, #15803d)
    );
    color: var(
      --st-component-review-pin-resolvedText,
      var(--st-semantic-feedback-success, #15803d)
    );
  }

  .st-review-pin--resolved.st-review-pin--active {
    background: var(
      --st-component-review-pin-resolvedActiveBackground,
      var(--st-semantic-feedback-success, #15803d)
    );
    color: var(--st-semantic-text-inverse, #ffffff);
  }

  .st-review-pin--cluster {
    /* Stacked sheet behind the pin: a cluster never looks like one thread. */
    box-shadow:
      3px -3px 0 0 var(--st-semantic-surface-raised, #ffffff),
      3px -3px 0 1.5px
        var(--st-component-review-pin-border, var(--st-semantic-border-interactive, #2563eb)),
      var(--st-component-review-pin-shadow, 0 2px 6px rgb(15 23 42 / 0.14));
    padding-inline: 0.5rem;
  }

  .st-review-pin--cluster.st-review-pin--active {
    /* Both signs at once: the double ring, then the stacked sheet outside it. */
    box-shadow:
      0 0 0 2px var(--st-semantic-surface-raised, #ffffff),
      0 0 0 4px
        var(
          --st-component-review-pin-activeBorder,
          var(--st-semantic-action-primary, #2563eb)
        ),
      6px -6px 0 0 var(--st-semantic-surface-raised, #ffffff),
      6px -6px 0 1.5px
        var(--st-component-review-pin-border, var(--st-semantic-border-interactive, #2563eb)),
      var(--st-component-review-pin-shadow, 0 2px 6px rgb(15 23 42 / 0.14));
  }

  .st-review-pin:focus-visible {
    outline: 2px solid
      var(--st-component-review-focusRing, var(--st-semantic-border-interactive, #2563eb));
    outline-offset: 2px;
  }

  /* Outside the active double ring (2-4px band), so focus stays visible
     on an active pin in both themes. */
  .st-review-pin--active:focus-visible {
    outline-offset: 5px;
  }

  .st-review-pin__glyph {
    align-items: center;
    display: inline-flex;
    justify-content: center;
  }

  .st-review-pin__count {
    font-size: 0.6875rem;
    font-weight: 600;
  }

  /* The resolved green alone leaves the count under 4.5:1 in light themes.
     Keep the primary text colour unless the active fill already inverts it. */
  .st-review-pin--resolved:not(.st-review-pin--active) .st-review-pin__count {
    color: var(--st-semantic-text-primary);
  }

  .st-review-pin__resolved-badge {
    align-items: center;
    background: var(
      --st-component-review-pin-resolvedActiveBackground,
      var(--st-semantic-feedback-success, #15803d)
    );
    border: 1.5px solid var(--st-semantic-surface-raised, #ffffff);
    border-radius: 999px;
    bottom: -0.25rem;
    color: var(--st-semantic-text-inverse, #ffffff);
    display: inline-flex;
    height: 0.75rem;
    justify-content: center;
    position: absolute;
    right: -0.25rem;
    width: 0.75rem;
  }

  /* Narrow screens: tighter padding, but the 24px target floor above stands. */
  @media (max-width: 47.999rem) {
    .st-review-pin {
      gap: 0.125rem;
      padding: 0 0.25rem;
    }

    .st-review-pin--cluster {
      padding-inline: 0.375rem;
    }
  }

  .st-review-pin__unread-dot {
    background: var(
      --st-component-review-unreadDot,
      var(--st-semantic-feedback-info, #2563eb)
    );
    border: 1.5px solid var(--st-semantic-surface-raised, #ffffff);
    border-radius: 999px;
    height: 0.5rem;
    position: absolute;
    right: -0.125rem;
    top: -0.125rem;
    width: 0.5rem;
  }
</style>
