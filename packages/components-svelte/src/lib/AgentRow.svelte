<script lang="ts" module>
  import type { PaneSignLabels } from "./PaneSign.svelte";
  import type { StatusDotTone } from "./StatusDot.svelte";

  /** Decision severity, from halted (red) to blocking (orange) to awaiting (yellow). */
  export type AgentRowDecision = "halted" | "blocking" | "awaiting";

  /** Liveness tone of the agent. */
  export type AgentRowStatus = StatusDotTone;

  export type AgentRowProps = {
    /** Session title (ellipsed when long, never drops the role). */
    name: string;
    /** Compact tree presentation keeps tool and status at the trailing edge. */
    compact?: boolean;
    tool?: import("svelte").Snippet;
    activity?: "done" | "background" | "loop" | "paused" | AgentRowStatus;
    /** Declared role (`conductor`, `builder`, `archi`, `reviewer`…). Defaults to `agent`. */
    role?: string;
    /** Agent liveness tone, shown when there is no decision. */
    status?: AgentRowStatus;
    /** Compact folded-children counter, shown only when greater than zero. */
    childCount?: number;
    /** Most severe decision to surface on this line (bubbled from children when folded). */
    decision?: AgentRowDecision | null;
    /** Accessible names and tooltips, keyed by decision severity or status tone. */
    signLabels?: PaneSignLabels;
    /** Pin marker for automatic resume. */
    pinned?: boolean;
    /** Fold state. The chevron toggles it locally (bindable). */
    expanded?: boolean;
    /** Selected state of the name button (owned by the parent tree). */
    selected?: boolean;
    /** Non-interactive when true. */
    disabled?: boolean;
    /** Notified on every chevron toggle with the new fold state. */
    onToggle?: (expanded: boolean) => void;
    /** Notified when the name button is activated. */
    onActivate?: () => void;
    /**
     * Notified when the distinct « Ouvrir la conversation » action is
     * activated. The third button renders only when this handler is provided.
     */
    onOpenConversation?: () => void;
    /**
     * Accessible name of the conversation action. Defaults to
     * `Ouvrir la conversation ${name}`; include the agent name when overriding
     * so sibling rows stay distinguishable.
     */
    openConversationLabel?: string;
    class?: string;
  };

  /**
   * Bubble the most severe child decision up to a folded parent.
   * Red wins over orange, then yellow. No decision yields null.
   */
  export function mostSevereDecision(
    values: ReadonlyArray<AgentRowDecision | null | undefined>
  ): AgentRowDecision | null {
    if (values.includes("halted")) return "halted";
    if (values.includes("blocking")) return "blocking";
    if (values.includes("awaiting")) return "awaiting";
    return null;
  }
</script>

<script lang="ts">
  import Badge from "./Badge.svelte";
  import Pin from "./lucide/pin.svelte";
  import PaneSign from "./PaneSign.svelte";

  let {
    name,
    compact = false,
    tool,
    activity,
    role = "agent",
    status = "neutral",
    childCount = 0,
    decision = null,
    signLabels,
    pinned = false,
    expanded = $bindable(false),
    selected = false,
    disabled = false,
    onToggle,
    onActivate,
    onOpenConversation,
    openConversationLabel,
    class: className
  }: AgentRowProps = $props();

  const roleLabel = $derived(role?.trim() ? role.trim() : "agent");
  const showCount = $derived(Number(childCount) > 0);
  const countLabel = $derived(`${childCount} sub-agents`);
  const toggleLabel = $derived(
    expanded ? `Collapse ${name}` : `Expand ${name}`
  );
  const conversationLabel = $derived(
    openConversationLabel?.trim()
      ? openConversationLabel
      : `Ouvrir la conversation ${name}`
  );

  function toggle(): void {
    if (disabled) return;
    expanded = !expanded;
    onToggle?.(expanded);
  }

  function activate(): void {
    if (disabled) return;
    onActivate?.();
  }

  function openConversation(): void {
    if (disabled) return;
    onOpenConversation?.();
  }
</script>

<div
  class={["st-agentRow", className].filter(Boolean).join(" ")}
  class:st-agentRow--compact={compact}
  class:st-agentRow--leaf={compact && !showCount}
  data-decision={decision ?? undefined}
>
  <button
    type="button"
    class="st-agentRow__toggle"
    aria-expanded={expanded}
    aria-label={toggleLabel}
    {disabled}
    onclick={toggle}
  >
    <span class="st-agentRow__chevron" aria-hidden="true"></span>
  </button>
  <button
    type="button"
    class="st-agentRow__main"
    aria-current={selected ? "true" : undefined}
    {disabled}
    onclick={activate}
  >
    {#if !compact}<PaneSign state={decision ?? status} labels={signLabels} />{/if}
    <span class="st-agentRow__role">{roleLabel}</span>
    {#if compact}<span class="st-agentRow__separator" aria-hidden="true">·</span>{/if}
    <span class="st-agentRow__name" title={name}>{name}</span>
    {#if compact && pinned}
      <span class="st-agentRow__pin" aria-hidden="true"><Pin size={12}/></span>
    {/if}
    {#if showCount && compact}
      <span class="st-agentRow__total">({childCount})</span>
    {:else if showCount}
      <Badge shape="circle" size="sm" class="st-agentRow__count" aria-label={countLabel}>
        {childCount}
      </Badge>
    {/if}
    {#if compact}
      <span class="st-agentRow__tool">{@render tool?.()}</span>
      <PaneSign compact state={decision ?? activity ?? status} labels={signLabels} />
    {/if}
    {#if pinned && !compact}
      <span class="st-agentRow__pin" role="img" aria-label={`Pinned ${name}`}>
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="3" />
        </svg>
      </span>
    {/if}
  </button>
  {#if onOpenConversation}
    <button
      type="button"
      class="st-agentRow__conversation"
      aria-label={conversationLabel}
      {disabled}
      onclick={openConversation}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
      </svg>
    </button>
  {/if}
</div>

<style>
  .st-agentRow {
    align-items: center;
    display: flex;
    gap: var(--st-spacing-1, 0.25rem);
    inline-size: 100%;
    min-block-size: 2rem;
    min-inline-size: 0;
  }

  .st-agentRow__toggle {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: var(--st-radius-sm, 0.25rem);
    color: var(--st-semantic-text-secondary);
    cursor: var(--st-cursor-interactive, pointer);
    display: inline-flex;
    flex: none;
    justify-content: center;
    min-block-size: 1.5rem;
    min-inline-size: 1.5rem;
    padding: 0;
  }

  .st-agentRow__chevron {
    border-inline-start: 2px solid currentColor;
    border-block-start: 2px solid currentColor;
    display: inline-block;
    block-size: 0.45rem;
    inline-size: 0.45rem;
    transform: rotate(135deg);
  }

  .st-agentRow__toggle[aria-expanded="true"] .st-agentRow__chevron {
    transform: rotate(225deg);
  }

  .st-agentRow__main {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: var(--st-radius-sm, 0.25rem);
    color: var(--st-semantic-text-primary);
    cursor: var(--st-cursor-interactive, pointer);
    display: flex;
    flex: 1 1 auto;
    font: inherit;
    gap: var(--st-spacing-2, 0.5rem);
    min-inline-size: 0;
    min-block-size: 1.5rem;
    padding: 0;
    text-align: start;
  }

  .st-agentRow__role {
    color: var(--st-semantic-text-secondary);
    flex: none;
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .st-agentRow__name {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-agentRow__pin {
    align-items: center;
    color: var(--st-semantic-text-secondary);
    display: inline-flex;
    flex: none;
  }

  .st-agentRow__conversation {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: var(--st-radius-sm, 0.25rem);
    color: var(--st-semantic-text-secondary);
    cursor: var(--st-cursor-interactive, pointer);
    display: inline-flex;
    flex: none;
    justify-content: center;
    min-block-size: 1.5rem;
    min-inline-size: 1.5rem;
    padding: 0;
  }

  .st-agentRow__toggle:focus-visible,
  .st-agentRow__main:focus-visible,
  .st-agentRow__conversation:focus-visible {
    outline: 2px solid var(--st-semantic-border-focus, currentColor);
    outline-offset: 1px;
  }

  .st-agentRow:not(.st-agentRow--compact) .st-agentRow__main[aria-current="true"] .st-agentRow__name {
    font-weight: 650;
  }
  .st-agentRow--compact {
    padding-inline: 20px 6px;
    gap: 0;
    min-block-size: 1.875rem;
    border-radius: 0;
  }
  .st-agentRow--compact:hover { background: var(--st-component-selectableRow-hoverBackground); }
  .st-agentRow--compact:has([aria-current=true]) { background: var(--st-component-selectableRow-selectedBackground); }
  .st-agentRow--compact .st-agentRow__main {
    border-radius: 0;
    font-size: .84375rem;
    font-weight: 400;
    min-block-size: 1.875rem;
    gap: 4px;
    padding-inline-start: 15px;
  }
  .st-agentRow--compact .st-agentRow__role { color: inherit; font-size: .8125rem; font-weight: 620; }
  .st-agentRow--compact .st-agentRow__name { flex: 0 1 auto; }
  .st-agentRow--compact .st-agentRow__toggle { min-block-size: 1.875rem; border-radius: 0; }
  .st-agentRow--compact .st-agentRow__chevron { width: 6px; height: 6px; border-width: 1.5px; opacity: .65; }
  .st-agentRow--leaf { padding-inline-start: 42px; }
  .st-agentRow--leaf .st-agentRow__toggle { display: none; }
  .st-agentRow--compact button:focus-visible { outline: 2px solid var(--st-semantic-border-interactive); outline-offset: -2px; }
  .st-agentRow__tool { display: flex; margin-inline-start: auto; align-items: center; flex: none; }
  .st-agentRow__total { font-size: .78125rem; font-weight: 560; }
  .st-agentRow__separator, .st-agentRow__total { color: var(--st-semantic-text-secondary); }
</style>
