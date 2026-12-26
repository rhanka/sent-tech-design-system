<script lang="ts" module>
  import type { AgentRowDecision } from "./AgentRow.svelte";
  import type { DecisionSignLabels } from "./PaneSign.svelte";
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

  export type ScopeDecisionSeverity = AgentRowDecision;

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
    /** Accessible names and tooltips, keyed by decision severity. */
    decisionLabels?: DecisionSignLabels;
    /** Tracking items already filtered for `scope`. */
    tracking?: ScopeTrackingItem[];
    /** Source availability; an empty `ready` list is distinct from `unavailable`. */
    sourceState?: ScopeSourceState;
    /** Notified when the user picks the other tab. */
    onTabChange?: (tab: ScopeTab) => void;
    /**
     * Answer intent for a decision. The panel never renders the answer form:
     * the host opens its inline form, keeps the same scope and tab, and
     * refreshes the rows; focus then moves to the next pending decision or
     * to the list heading.
     */
    onAnswer?: (decisionId: string) => void;
    /** Dossier intent: notified when a decision opens its full dossier. */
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
  import PaneSign from "./PaneSign.svelte";
  import EmptyState from "./EmptyState.svelte";
  import Tabs from "./Tabs.svelte";

  let {
    scope,
    activeTab,
    decisions = [],
    decisionLabels,
    tracking = [],
    sourceState = "ready",
    onTabChange,
    onAnswer,
    onOpenDossier,
    class: className
  }: ScopePanelProps = $props();

  const asScopeTab = (value: unknown) => value as ScopeTab;

  const kindLabel = $derived(KIND_LABELS[scope.kind] ?? scope.kind);
  const unavailable = $derived(sourceState === "unavailable");
  const visibleDecisions = $derived(decisions);
  const visibleTracking = $derived(tracking);

  let panelEl: HTMLElement | undefined = $state();
  let listTitleEl: HTMLElement | undefined = $state();
  let answeredId: string | null = $state(null);

  function answer(id: string): void {
    answeredId = id;
    onAnswer?.(id);
  }

  /**
   * Post-answer focus contract: the host keeps the same scope and tab, so the
   * panel moves focus to the next pending decision of the same list. When the
   * last decision settles, focus lands on the list heading (« Décisions »).
   */
  $effect(() => {
    if (answeredId === null) return;
    const remaining = new Set(visibleDecisions.map((item) => item.id));
    if (remaining.has(answeredId)) return;
    answeredId = null;
    const next = panelEl?.querySelector<HTMLButtonElement>(
      ".st-scopePanel__answer"
    );
    (next ?? listTitleEl)?.focus();
  });
</script>

{#snippet decisionsPanel()}
  <h3 class="st-scopePanel__listTitle" tabindex="-1" bind:this={listTitleEl}>
    Décisions
  </h3>
  {#if unavailable}
    <p class="st-scopePanel__unavailable">Indisponible</p>
  {:else if visibleDecisions.length === 0}
    <EmptyState
      title="Aucune décision"
      message="Aucune décision dans ce périmètre."
      class="st-scopePanel__empty"
    />
  {:else}
    <ul class="st-scopePanel__list" aria-label="Décisions du périmètre">
      {#each visibleDecisions as decision (decision.id)}
        <li class="st-scopePanel__decision" data-severity={decision.severity}>
          <PaneSign state={decision.severity} labels={decisionLabels} />
          <span class="st-scopePanel__decisionTitle">{decision.title}</span>
          <button
            type="button"
            class="st-scopePanel__answer"
            aria-label={`Répondre à « ${decision.title} »`}
            onclick={() => answer(decision.id)}
          >
            Répondre
          </button>
          <button
            type="button"
            class="st-scopePanel__dossier"
            aria-label={`Ouvrir le dossier « ${decision.title} »`}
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
  bind:this={panelEl}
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
    controlled
    onchange={(value) => onTabChange?.(asScopeTab(value))}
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

  /* List heading: screen-reader landmark and post-answer focus target when
     the last decision settles. Visually hidden so the tab keeps the visible
     label. */
  .st-scopePanel__listTitle {
    border: 0;
    clip: rect(0 0 0 0);
    height: 1px;
    margin: -1px;
    overflow: hidden;
    padding: 0;
    position: absolute;
    white-space: nowrap;
    width: 1px;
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
