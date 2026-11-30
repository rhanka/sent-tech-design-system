<script lang="ts" module>
  /** Scope level filtered by the bottom panel. */
  export type ScopeKind = "portfolio" | "workspace" | "agent";

  /** Selected scope (CONTROLLED: owned by the parent tree). */
  export type ScopeRef = {
    kind: ScopeKind;
    id: string;
    label: string;
  };

  /** Bottom-panel tab (CONTROLLED: owned by the parent drawer). */
  export type ScopeTab = "decisions" | "tracking";

  export type ScopeDecisionSeverity = "blocking" | "awaiting";

  export type ScopeDecision = {
    id: string;
    title: string;
    severity: ScopeDecisionSeverity;
  };

  export type ScopeTrackingItem = {
    id: string;
    title: string;
    state: string;
  };

  /** `ready` renders lists (or an empty state); `unavailable` renders « Indisponible ». */
  export type ScopeSourceState = "ready" | "unavailable";

  export type ScopePanelProps = {
    /** Active scope. The parent passes the already-filtered lists for it. */
    scope: ScopeRef;
    /** Active tab. The panel never switches it internally — it notifies via `onTabChange`. */
    activeTab: ScopeTab;
    /** Decisions already filtered for `scope`. */
    decisions?: ScopeDecision[];
    /** Tracking items already filtered for `scope`. */
    tracking?: ScopeTrackingItem[];
    /** Source availability; an empty `ready` list is distinct from `unavailable`. */
    sourceState?: ScopeSourceState;
    /** Notified when the user picks the other tab. */
    onTabChange?: (tab: ScopeTab) => void;
    /** Notified when a decision is answered directly in the panel. */
    onAnswer?: (decisionId: string) => void;
    /** Notified when a decision opens its full dossier. */
    onOpenDossier?: (decisionId: string) => void;
    class?: string;
  };

  const KIND_LABELS: Record<ScopeKind, string> = {
    portfolio: "Portefeuille",
    workspace: "Workspace",
    agent: "Agent"
  };
</script>

<script lang="ts">
  import Badge from "./Badge.svelte";
  import EmptyState from "./EmptyState.svelte";
  import Tabs from "./Tabs.svelte";

  let {
    scope,
    activeTab,
    decisions = [],
    tracking = [],
    sourceState = "ready",
    onTabChange,
    onAnswer,
    onOpenDossier,
    class: className
  }: ScopePanelProps = $props();

  const kindLabel = $derived(KIND_LABELS[scope.kind] ?? scope.kind);
  const unavailable = $derived(sourceState === "unavailable");
  const visibleDecisions = $derived(decisions);
  const visibleTracking = $derived(tracking);
</script>

{#snippet decisionsPanel()}
  {#if unavailable}
    <p class="st-scopePanel__unavailable">Indisponible</p>
  {:else if visibleDecisions.length === 0}
    <EmptyState
      title="Aucune décision"
      message="Aucune décision dans ce périmètre."
      class="st-scopePanel__empty"
    />
  {:else}
    <ul class="st-scopePanel__list">
      {#each visibleDecisions as decision (decision.id)}
        <li class="st-scopePanel__decision" data-severity={decision.severity}>
          {#if decision.severity === "blocking"}
            <Badge tone="error" class="st-scopePanel__severity">Bloquante</Badge>
          {:else}
            <Badge tone="warning" class="st-scopePanel__severity">Attendue</Badge>
          {/if}
          <span class="st-scopePanel__decisionTitle">{decision.title}</span>
          <button
            type="button"
            class="st-scopePanel__answer"
            onclick={() => onAnswer?.(decision.id)}
          >
            Répondre
          </button>
          <button
            type="button"
            class="st-scopePanel__dossier"
            onclick={() => onOpenDossier?.(decision.id)}
          >
            Dossier
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet trackingPanel()}
  {#if unavailable}
    <p class="st-scopePanel__unavailable">Indisponible</p>
  {:else if visibleTracking.length === 0}
    <EmptyState
      title="Aucun suivi"
      message="Aucun élément suivi dans ce périmètre."
      class="st-scopePanel__empty"
    />
  {:else}
    <ul class="st-scopePanel__list">
      {#each visibleTracking as item (item.id)}
        <li class="st-scopePanel__track">
          <span class="st-scopePanel__trackTitle">{item.title}</span>
          <span class="st-scopePanel__trackState">{item.state}</span>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

<section
  class={["st-scopePanel", className].filter(Boolean).join(" ")}
  aria-label={`${kindLabel} ${scope.label}`}
>
  <p class="st-scopePanel__scope">
    <span class="st-scopePanel__kind">{kindLabel}</span>
    <span class="st-scopePanel__label">{scope.label}</span>
  </p>
  <Tabs
    label="Décisions ou suivi du périmètre"
    activeValue={activeTab}
    onchange={(value) => onTabChange?.(value as ScopeTab)}
    items={[
      { value: "decisions", label: "Décisions", content: decisionsPanel },
      { value: "tracking", label: "Tracking", content: trackingPanel }
    ]}
  />
</section>

<style>
  .st-scopePanel {
    display: grid;
    gap: var(--st-spacing-3, 0.75rem);
    inline-size: 100%;
    min-inline-size: 0;
  }

  .st-scopePanel__scope {
    align-items: baseline;
    color: var(--st-semantic-text-primary);
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    margin: 0;
    min-inline-size: 0;
  }

  .st-scopePanel__kind {
    color: var(--st-semantic-text-secondary);
    flex: none;
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .st-scopePanel__label {
    flex: 1 1 auto;
    font-weight: 650;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-scopePanel__list {
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .st-scopePanel__decision,
  .st-scopePanel__track {
    align-items: center;
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    min-inline-size: 0;
  }

  .st-scopePanel__decisionTitle,
  .st-scopePanel__trackTitle {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-scopePanel__trackState {
    color: var(--st-semantic-text-secondary);
    flex: none;
    font-size: 0.8125rem;
  }

  .st-scopePanel__answer,
  .st-scopePanel__dossier {
    background: transparent;
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-sm, 0.25rem);
    color: var(--st-semantic-text-primary);
    cursor: var(--st-cursor-interactive, pointer);
    flex: none;
    font: inherit;
    font-size: 0.8125rem;
    padding: 0.25rem 0.5rem;
  }

  .st-scopePanel__answer:focus-visible,
  .st-scopePanel__dossier:focus-visible {
    outline: 2px solid var(--st-semantic-border-focus, currentColor);
    outline-offset: 1px;
  }

  .st-scopePanel__unavailable {
    color: var(--st-semantic-text-secondary);
    font-style: italic;
    margin: 0;
  }
</style>
