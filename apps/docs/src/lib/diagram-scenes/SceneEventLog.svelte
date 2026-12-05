/**
 * SceneEventLog — the events `DiagramSceneFigure` emits today, shown as they
 * arrive, so a visitor can see the interaction happen instead of taking the
 * caption's word for it.
 *
 * The log is fed by the page: `entries` is the page's own state, `onClear` and
 * `layout` are what the page recorded. Nothing here reads the figure.
 */
<script lang="ts">
  export interface SceneEventEntry {
    readonly id: number;
    /** The `DiagramSceneFigure` callback the event came from. */
    readonly kind: "fold" | "select" | "layout" | "step" | "scenario";
    /** One line, already formatted by the page. */
    readonly text: string;
  }

  let {
    entries
  }: {
    entries: readonly SceneEventEntry[];
  } = $props();

  const KIND_LABEL: Record<SceneEventEntry["kind"], string> = {
    fold: "onFoldChange",
    select: "onSelect",
    layout: "onLayout",
    step: "onStepChange",
    scenario: "onScenarioChange"
  };
</script>

<div class="sceneEventLog" data-scene-event-log>
  <h3 class="sceneEventLog-title">Journal des événements</h3>
  {#if entries.length === 0}
    <p class="sceneEventLog-empty" data-scene-event-empty>
      Aucun événement. Cliquez une zone, une carte ou un contrôle : la ligne apparaît ici.
    </p>
  {:else}
    <ol class="sceneEventLog-list" aria-live="polite">
      {#each entries as entry (entry.id)}
        <li class="sceneEventLog-entry" data-scene-event={entry.kind}>
          <span class="sceneEventLog-kind">{KIND_LABEL[entry.kind]}</span>
          <code class="sceneEventLog-text">{entry.text}</code>
        </li>
      {/each}
    </ol>
  {/if}
</div>

<style>
  .sceneEventLog {
    border: 1px solid var(--docs-line);
    border-radius: var(--st-radius-md, 0.5rem);
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    margin-top: 0.75rem;
    padding: 0.625rem 0.75rem;
    background: var(--st-semantic-surface-subtle, #f6f8fb);
  }

  .sceneEventLog-title {
    font-size: var(--docs-text-xs, 0.75rem);
    font-weight: 600;
    letter-spacing: 0.04em;
    margin: 0;
    text-transform: uppercase;
  }

  .sceneEventLog-empty {
    color: var(--docs-muted);
    font-size: var(--docs-text-sm, 0.875rem);
    margin: 0;
  }

  .sceneEventLog-list {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    list-style: none;
    margin: 0;
    max-height: 9rem;
    overflow-y: auto;
    padding: 0;
  }

  .sceneEventLog-entry {
    align-items: baseline;
    display: flex;
    font-size: var(--docs-text-xs, 0.75rem);
    gap: 0.5rem;
  }

  .sceneEventLog-kind {
    color: var(--docs-accent);
    flex: none;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }

  .sceneEventLog-text {
    overflow-wrap: anywhere;
  }
</style>
