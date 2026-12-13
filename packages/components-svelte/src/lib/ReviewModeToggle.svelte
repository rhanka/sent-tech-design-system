<script lang="ts" module>
  import type { HTMLButtonAttributes } from "svelte/elements";
  import type { ReviewMode } from "./CommentLayer.svelte";
  import type { ReviewLabels } from "./review-labels.js";

  export type ReviewModeToggleProps = Omit<
    HTMLButtonAttributes,
    "class" | "type" | "disabled" | "aria-pressed"
  > & {
    /** Current host-controlled mode (`"view"` or `"review"`). */
    mode?: ReviewMode;
    /** Number of open comment threads shown beside the label (e.g. "Review · 3"). */
    openCount?: number;
    /** Number of unread threads for the current user. */
    unreadCount?: number;
    /** Visible toggle label (default "Review"). */
    label?: string;
    /** Localized copy override for the accessible counters, merged over `defaultReviewLabels`. */
    labels?: Partial<ReviewLabels>;
    disabled?: boolean;
    class?: string;
    onModeChange?: (mode: ReviewMode) => void;
  };
</script>

<script lang="ts">
  import { MessageSquare } from "./lucide/index.js";
  import Badge from "./Badge.svelte";
  import Button from "./Button.svelte";
  import { fillLabel, resolveReviewLabels } from "./review-labels.js";

  let {
    mode = "view",
    openCount = 0,
    unreadCount = 0,
    label = "Review",
    labels: labelsProp,
    disabled = false,
    class: className,
    onModeChange,
    onclick,
    ...rest
  }: ReviewModeToggleProps = $props();

  const isReview = $derived(mode === "review");

  const copy = $derived(resolveReviewLabels(labelsProp));

  const ariaLabel = $derived.by(() => {
    const parts: string[] = [];
    if (label.trim().length > 0) parts.push(label);
    if (openCount > 0) parts.push(fillLabel(copy.reviewToggleOpenCount, { count: openCount }));
    if (unreadCount > 0)
      parts.push(fillLabel(copy.reviewToggleUnreadCount, { count: unreadCount }));
    return parts.join(", ");
  });

  const classes = $derived(
    [
      "st-review-toggle",
      isReview ? "st-review-toggle--active" : undefined,
      className,
    ]
      .filter(Boolean)
      .join(" "),
  );

  // Same separator treatment as CommentAuthorship: if the count chunk wraps
  // onto its own line, its « · » would open that line. CSS cannot detect a
  // line start, so measure the chunk's first line box against the label's
  // left edge (client-only; ResizeObserver is undefined during SSR / jsdom,
  // where the separator simply stays visible).
  let labelEl = $state<HTMLSpanElement | null>(null);
  let countEl = $state<HTMLSpanElement | null>(null);
  let countAtLineStart = $state(false);

  $effect(() => {
    const label = labelEl;
    const count = countEl;
    if (!label || !count) {
      countAtLineStart = false;
      return;
    }
    const measure = () => {
      const firstLine = count.getClientRects()[0];
      if (!firstLine) return;
      countAtLineStart = firstLine.left <= label.getBoundingClientRect().left + 1;
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(label);
    observer.observe(count);
    return () => observer.disconnect();
  });

  function handleClick(event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement }) {
    onclick?.(event);
    if (disabled) return;
    onModeChange?.(isReview ? "view" : "review");
  }
</script>

<Button
  {...rest}
  type="button"
  variant={isReview ? "primary" : "secondary"}
  size="sm"
  class={classes}
  {disabled}
  aria-pressed={isReview ? "true" : "false"}
  aria-label={ariaLabel}
  data-review-mode={mode}
  onclick={handleClick}
>
  <MessageSquare size={15} strokeWidth={2} aria-hidden="true" />
  <span class="st-review-toggle__label" bind:this={labelEl}>{label}{#if openCount > 0}{#if label.trim().length > 0}{" "}{/if}<span
        class="st-review-toggle__count"
        class:st-review-toggle__count--at-line-start={countAtLineStart}
        bind:this={countEl}
      >{#if label.trim().length > 0}<span
          class="st-review-toggle__separator"
          aria-hidden="true">·</span
        >{" "}{/if}{openCount}</span
      >{/if}</span>
  {#if unreadCount > 0}
    <Badge
      size="sm"
      shape="circle"
      tone="info"
      class="st-review-toggle__unread"
      aria-hidden="true"
    >
      {unreadCount}
    </Badge>
  {/if}
</Button>

<style>
  :global(.st-review-toggle) {
    gap: var(--st-component-review-toggle-gap, var(--st-spacing-2, 0.5rem));
  }

  .st-review-toggle__label {
    font-variant-numeric: tabular-nums;
    /* Plain inline flow inside this (blockified) flex item: a long label
       wraps at spaces instead of overflowing a narrow host. */
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .st-review-toggle__count {
    font-weight: 600;
    opacity: 0.9;
    /* The count chunk is tiny (« · 3 »): keeping dot + number unbreakable
       means a wrap moves the whole chunk, and the measured line-start
       class then hides the separator instead of leaving it opening the
       new line (or trailing the previous one). */
    white-space: nowrap;
  }

  .st-review-toggle__count--at-line-start .st-review-toggle__separator {
    display: none;
  }
</style>
