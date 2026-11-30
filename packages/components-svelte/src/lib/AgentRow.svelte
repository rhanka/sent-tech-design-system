<script lang="ts" module>
  import type { StatusDotTone } from "./StatusDot.svelte";

  /** Decision severity carried by an agent row. `blocking` suspends the work,
   * `awaiting` expects an answer while the work can continue. */
  export type AgentRowDecision = "blocking" | "awaiting";

  /** Liveness tone of the agent, rendered via StatusDot. */
  export type AgentRowStatus = StatusDotTone;

  export type AgentRowProps = {
    /** Session title (ellipsed when long, never drops the role). */
    name: string;
    /** Declared role (`conductor`, `builder`, `archi`, `reviewer`…). Defaults to `agent`. */
    role?: string;
    /** Agent liveness tone (StatusDot). */
    status?: AgentRowStatus;
    /** Compact folded-children counter, shown only when greater than zero. */
    childCount?: number;
    /** Most severe decision to surface on this line (bubbled from children when folded). */
    decision?: AgentRowDecision | null;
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
   * Red (`blocking`) wins over yellow (`awaiting`); no decision yields null.
   */
  export function mostSevereDecision(
    values: ReadonlyArray<AgentRowDecision | null | undefined>
  ): AgentRowDecision | null {
    if (values.includes("blocking")) return "blocking";
    if (values.includes("awaiting")) return "awaiting";
    return null;
  }
</script>

<script lang="ts">
  import Badge from "./Badge.svelte";
  import StatusDot from "./StatusDot.svelte";

  let {
    name,
    role = "agent",
    status = "neutral",
    childCount = 0,
    decision = null,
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
  const decisionTone = $derived(
    decision === "blocking" ? "error" : "warning"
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
    <StatusDot tone={status} />
    <span class="st-agentRow__role">{roleLabel}</span>
    <span class="st-agentRow__name" title={name}>{name}</span>
    {#if showCount}
      <Badge shape="circle" size="sm" class="st-agentRow__count" aria-label={countLabel}>
        {childCount}
      </Badge>
    {/if}
    {#if decision === "blocking"}
      <Badge tone={decisionTone} class="st-agentRow__decision">Bloquante</Badge>
    {:else if decision === "awaiting"}
      <Badge tone={decisionTone} class="st-agentRow__decision">Attendue</Badge>
    {/if}
    {#if pinned}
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

  .st-agentRow__main[aria-current="true"] .st-agentRow__name {
    font-weight: 650;
  }
</style>
