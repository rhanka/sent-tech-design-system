<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type {
    ExplorerDiagnostic,
    ExplorerSourceDocument,
    ExplorerViewKind,
    Selection
  } from "@sentropic/diagram-canvas";
  import { DEFAULT_EXPLORER_TREE_LABELS, type ExplorerTreeLabels } from "./ExplorerTree.svelte";
  import { DEFAULT_INSPECTOR_LABELS, type InspectorLabels } from "./EntityInspector.svelte";

  export type OntologyExplorerLabels = {
    /** Landmark name of the left pane (wraps the tree's own navigation landmark). */
    navigation: string;
    /** Landmark name of the right pane. */
    inspector: string;
    /** Accessible name of the centre `main`. */
    main: string;
    /** Heading of the centre pane, per view. */
    graph: Record<ExplorerViewKind, string>;
    /** Placeholder body of the centre pane in Lot 1 (no figure yet). */
    placeholder: string;
    viewSwitch: string;
    lineage: string;
    erd: string;
    expandLeft: string;
    collapseLeft: string;
    expandRight: string;
    collapseRight: string;
    /** Heading of the status strip. */
    status: string;
    diagnostics: string;
    noDiagnostics: string;
    /** "40 entities". */
    entities: (count: number) => string;
    /** Label of the bucket collecting entities the grouping forgot. */
    ungrouped: string;
    /** Keyboard help of the graph toolbar. */
    keyboardHelp: string;
    shortcuts: {
      toggleLeft: string;
      toggleRight: string;
      search: string;
      escape: string;
    };
    empty: string;
    tree: ExplorerTreeLabels;
    inspectorLabels: InspectorLabels;
  };

  export const DEFAULT_EXPLORER_LABELS: OntologyExplorerLabels = {
    navigation: "Ontology tree",
    inspector: "Entity inspector",
    main: "Ontology graph",
    graph: { lineage: "Lineage view", erd: "Entity-relationship view" },
    placeholder: "The figure lands in the next lot: this pane is a labelled placeholder.",
    viewSwitch: "View",
    lineage: "Lineage",
    erd: "ERD",
    expandLeft: "Expand the ontology tree",
    collapseLeft: "Collapse the ontology tree",
    expandRight: "Expand the entity inspector",
    collapseRight: "Collapse the entity inspector",
    status: "Explorer status",
    diagnostics: "Diagnostics",
    noDiagnostics: "No diagnostics.",
    entities: (count) => `${count} ${count === 1 ? "entity" : "entities"}`,
    ungrouped: "Ungrouped",
    keyboardHelp: "Keyboard shortcuts",
    shortcuts: {
      toggleLeft: "[ — show or hide the tree",
      toggleRight: "] — show or hide the inspector",
      search: "Ctrl/⌘ K — focus the search field",
      escape: "Esc — clear the selection, then the search"
    },
    empty: "This document has no entities.",
    tree: DEFAULT_EXPLORER_TREE_LABELS,
    inspectorLabels: DEFAULT_INSPECTOR_LABELS
  };
</script>

<script lang="ts">
  import { buildExplorerTree, projectInspectorEntity } from "@sentropic/diagram-canvas";
  import { tick, untrack } from "svelte";
  import AppShell from "./AppShell.svelte";
  import ContentSwitcher from "./ContentSwitcher.svelte";
  import EntityInspector from "./EntityInspector.svelte";
  import ExplorerTree from "./ExplorerTree.svelte";
  import IconButton from "./IconButton.svelte";
  import { ChevronLeft, ChevronRight } from "./lucide/index.js";

  type OntologyExplorerShellProps = {
    /** The resolved display model; the shell never fetches and never re-validates. */
    document: ExplorerSourceDocument;
    /** Diagnostics the host already has; merged with the ones the shell derives. */
    diagnostics?: readonly ExplorerDiagnostic[];
    /** Controlled view. */
    view: ExplorerViewKind;
    onViewChange?: (view: ExplorerViewKind) => void;
    /** Controlled selection. */
    selection?: Selection;
    onSelectionChange?: (selection: Selection | undefined) => void;
    /** Collapse: controlled or uncontrolled. Persisting it is the host's job. */
    leftCollapsed?: boolean;
    defaultLeftCollapsed?: boolean;
    rightCollapsed?: boolean;
    defaultRightCollapsed?: boolean;
    onPaneCollapseChange?: (pane: "left" | "right", collapsed: boolean) => void;
    /** A provenance link or a neighbour was activated in the inspector. */
    onInspectorNavigate?: (target: { entityId: string } | { href: string; external?: boolean }) => void;
    /** A search result was chosen, before selection: the host pans its figure. */
    onReveal?: (entityId: string) => void;
    /**
     * Persistence hint only: the host is expected to round-trip collapse and
     * widths under this key. The component touches no storage (SSR-safe) — the
     * key is surfaced as `data-persistence-key` so a host can find its shell.
     */
    persistenceKey?: string;
    labels?: Partial<OntologyExplorerLabels>;
    /** Header content above the three panes. */
    topChrome?: Snippet;
    /** The figure. Lot 1 renders a labelled placeholder when this is absent. */
    graph?: Snippet;
    /** Replaces the default view switch and keyboard help. */
    graphToolbar?: Snippet;
    /** Appended under the tree (legend, filters…). */
    explorerExtra?: Snippet;
    /** Appended under the inspector body. */
    inspectorExtra?: Snippet;
    /** Rendered instead of the panes when the document has zero entities. */
    emptyState?: Snippet;
    class?: string;
  };

  let {
    document,
    diagnostics = [],
    view,
    onViewChange,
    selection,
    onSelectionChange,
    leftCollapsed,
    defaultLeftCollapsed = false,
    rightCollapsed,
    defaultRightCollapsed = false,
    onPaneCollapseChange,
    onInspectorNavigate,
    onReveal,
    persistenceKey,
    labels,
    topChrome,
    graph,
    graphToolbar,
    explorerExtra,
    inspectorExtra,
    emptyState,
    class: className
  }: OntologyExplorerShellProps = $props();

  const uid = $props.id();
  const leftRegionId = `${uid}-left-region`;
  const rightRegionId = `${uid}-right-region`;
  const t = $derived({ ...DEFAULT_EXPLORER_LABELS, ...labels });

  // ── Collapse state: controlled when the prop is given, else internal ────────
  let internalLeft = $state(untrack(() => defaultLeftCollapsed));
  let internalRight = $state(untrack(() => defaultRightCollapsed));
  const left = $derived(leftCollapsed ?? internalLeft);
  const right = $derived(rightCollapsed ?? internalRight);

  let searchQuery = $state("");
  let treeRef = $state<{ focusSearch: () => void } | undefined>(undefined);
  let leftPaneEl = $state<HTMLElement | null>(null);
  let rightPaneEl = $state<HTMLElement | null>(null);
  let leftRegionEl = $state<HTMLElement | null>(null);
  let rightRegionEl = $state<HTMLElement | null>(null);
  let leftRailEl = $state<HTMLButtonElement | null>(null);
  let rightRailEl = $state<HTMLButtonElement | null>(null);
  /** Focus target restored when a collapsed pane re-opens. */
  let leftReturnFocus: HTMLElement | null = null;
  let rightReturnFocus: HTMLElement | null = null;

  const build = $derived(buildExplorerTree(document, view, { ungroupedLabel: t.ungrouped }));
  const projection = $derived(
    selection === undefined ? undefined : projectInspectorEntity(document, selection.entityId)
  );
  const allDiagnostics = $derived([
    ...diagnostics,
    ...build.diagnostics,
    ...(projection?.diagnostics ?? [])
  ]);
  const entityCount = $derived(Object.keys(document.entities).length);
  const isEmpty = $derived(entityCount === 0);

  function setLeft(next: boolean) {
    // The whole PANE is captured, header included: a pointer or a Tab reaches
    // the collapse control before activating it, and that control unmounts.
    if (next) leftReturnFocus = documentActiveChild(leftPaneEl) ?? leftReturnFocus;
    if (leftCollapsed === undefined) internalLeft = next;
    onPaneCollapseChange?.("left", next);
    // Focus never stays inside a hidden region, and a re-opened pane hands it
    // back to the very node the user was on — the pane never remounted, so the
    // node is still there to receive it.
    void tick().then(() => {
      if (next) {
        leftRailEl?.focus();
        return;
      }
      restoreFocus(leftReturnFocus, leftPaneEl, "left");
    });
  }

  function setRight(next: boolean) {
    if (next) rightReturnFocus = documentActiveChild(rightPaneEl) ?? rightReturnFocus;
    if (rightCollapsed === undefined) internalRight = next;
    onPaneCollapseChange?.("right", next);
    void tick().then(() => {
      if (next) {
        rightRailEl?.focus();
        return;
      }
      restoreFocus(rightReturnFocus, rightPaneEl, "right");
    });
  }

  /**
   * A captured node can be gone by the time the pane re-opens (the collapse
   * control itself is replaced by the rail button). Focus then lands on the
   * pane's own expand/collapse control rather than on `<body>`.
   */
  function restoreFocus(
    captured: HTMLElement | null,
    pane: HTMLElement | null,
    side: "left" | "right"
  ): void {
    if (captured !== null && captured.isConnected) {
      captured.focus();
      return;
    }
    pane?.querySelector<HTMLElement>(`[data-explorer-collapse="${side}"]`)?.focus();
  }

  function documentActiveChild(pane: HTMLElement | null): HTMLElement | null {
    const active = pane?.ownerDocument.activeElement;
    return active instanceof HTMLElement && pane?.contains(active) ? active : null;
  }

  const setQuery = (next: string) => {
    searchQuery = next;
  };

  const selectEntity = (entityId: string) => {
    onSelectionChange?.({ entityId });
  };

  const isTextField = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    const field = target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']");
    return field !== null;
  };

  function onKeydown(event: KeyboardEvent) {
    // Ctrl/⌘ K works from anywhere inside the shell, including a text field.
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      // Focusing a field inside a hidden pane would be invisible: re-open the
      // tree first, then land on the search it brings back.
      const wasCollapsed = left;
      if (wasCollapsed) {
        setLeft(false);
        void tick().then(() => treeRef?.focusSearch());
      } else {
        treeRef?.focusSearch();
      }
      return;
    }
    if (event.key === "Escape") {
      // Esc peels one layer per press: the selection, then the search.
      if (selection !== undefined) {
        onSelectionChange?.(undefined);
        return;
      }
      if (searchQuery !== "") {
        setQuery("");
        return;
      }
      return;
    }
    // A bracket typed into a field is text, never a command.
    if (isTextField(event.target)) return;
    if (event.key === "[") {
      event.preventDefault();
      setLeft(!left);
    } else if (event.key === "]") {
      event.preventDefault();
      setRight(!right);
    }
  }

  const shellClasses = $derived(
    [
      "st-oe",
      className
    ]
      .filter(Boolean)
      .join(" ")
  );
  const appShellClasses = $derived(
    [
      "st-oe__appShell",
      left && "st-oe__appShell--leftCollapsed",
      right && "st-oe__appShell--rightCollapsed"
    ]
      .filter(Boolean)
      .join(" ")
  );

  const viewItems = $derived([
    { value: "lineage", label: t.lineage },
    { value: "erd", label: t.erd }
  ]);
</script>

{#snippet leftPane()}
  <div class="st-oe__pane" data-explorer-pane="left" data-collapsed={left} bind:this={leftPaneEl}>
    <div class="st-oe__paneHeader">
      {#if left}
        <button
          type="button"
          class="st-oe__railButton"
          bind:this={leftRailEl}
          data-explorer-rail="left"
          aria-expanded="false"
          aria-controls={leftRegionId}
          aria-label={t.expandLeft}
          title={t.expandLeft}
          onclick={() => setLeft(false)}
        >
          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      {:else}
        <h2 class="st-oe__paneTitle">{t.navigation}</h2>
        <IconButton
          aria-label={t.collapseLeft}
          size="sm"
          variant="ghost"
          aria-expanded="true"
          aria-controls={leftRegionId}
          data-explorer-collapse="left"
          onclick={() => setLeft(true)}
        >
          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
      {/if}
    </div>
    <div
      class="st-oe__paneRegion"
      id={leftRegionId}
      bind:this={leftRegionEl}
      hidden={left}
      inert={left}
      data-explorer-region="left"
    >
      <ExplorerTree
        nodes={build.nodes}
        entries={build.entries}
        selectedId={selection?.entityId}
        onSelect={selectEntity}
        onReveal={(entityId) => {
          onReveal?.(entityId);
          selectEntity(entityId);
        }}
        query={searchQuery}
        onQueryChange={setQuery}
        labels={t.tree}
        bind:this={treeRef}
      />
      {@render explorerExtra?.()}
    </div>
  </div>
{/snippet}

{#snippet mainPane()}
  <div class="st-oe__graph" data-explorer-pane="center" role="region" aria-label={t.graph[view]}>
    <div class="st-oe__toolbar">
      {#if graphToolbar}
        {@render graphToolbar()}
      {:else}
        <ContentSwitcher
          items={viewItems}
          value={view}
          label={t.viewSwitch}
          size="sm"
          onchange={(next) => onViewChange?.(next === "erd" ? "erd" : "lineage")}
        />
        <h2 class="st-oe__graphTitle" data-explorer-graph-title="">{t.graph[view]}</h2>
      {/if}
    </div>
    <div class="st-oe__graphBody">
      {#if graph}
        {@render graph()}
      {:else}
        <div class="st-oe__placeholder" data-explorer-placeholder="">
          <p>{t.placeholder}</p>
        </div>
      {/if}
    </div>
    <details class="st-oe__help">
      <summary>{t.keyboardHelp}</summary>
      <ul>
        <li>{t.shortcuts.toggleLeft}</li>
        <li>{t.shortcuts.toggleRight}</li>
        <li>{t.shortcuts.search}</li>
        <li>{t.shortcuts.escape}</li>
      </ul>
    </details>
  </div>
{/snippet}

{#snippet rightPane()}
  <div class="st-oe__pane" data-explorer-pane="right" data-collapsed={right} bind:this={rightPaneEl}>
    <div class="st-oe__paneHeader">
      {#if right}
        <button
          type="button"
          class="st-oe__railButton"
          bind:this={rightRailEl}
          data-explorer-rail="right"
          aria-expanded="false"
          aria-controls={rightRegionId}
          aria-label={t.expandRight}
          title={t.expandRight}
          onclick={() => setRight(false)}
        >
          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      {:else}
        <h2 class="st-oe__paneTitle">{t.inspector}</h2>
        <IconButton
          aria-label={t.collapseRight}
          size="sm"
          variant="ghost"
          aria-expanded="true"
          aria-controls={rightRegionId}
          data-explorer-collapse="right"
          onclick={() => setRight(true)}
        >
          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
      {/if}
    </div>
    <div
      class="st-oe__paneRegion"
      id={rightRegionId}
      bind:this={rightRegionEl}
      hidden={right}
      inert={right}
      data-explorer-region="right"
    >
      <EntityInspector
        entity={projection?.entity}
        labels={t.inspectorLabels}
        onNavigate={(target) => {
          onInspectorNavigate?.(target);
          if ("entityId" in target) selectEntity(target.entityId);
        }}
        onClose={() => setRight(true)}
      >
        {@render inspectorExtra?.()}
      </EntityInspector>
    </div>
  </div>
{/snippet}

<div
  class={shellClasses}
  role="presentation"
  data-explorer-shell=""
  data-persistence-key={persistenceKey}
  data-view={view}
  onkeydown={onKeydown}
>
  <AppShell
    variant="workspace"
    class={appShellClasses}
    mainId={`${uid}-main`}
    navigationLabel={t.navigation}
    contextLabel={t.inspector}
    panelCollapse="accordion"
    {topChrome}
    navigationPanel={isEmpty ? undefined : leftPane}
    contextPanel={isEmpty ? undefined : rightPane}
  >
    {#snippet main()}
      <div class="st-oe__main">
        {#if isEmpty}
          {#if emptyState}
            {@render emptyState()}
          {:else}
            <p class="st-oe__empty" role="status">{t.empty}</p>
          {/if}
        {:else}
          {@render mainPane()}
        {/if}
      </div>
    {/snippet}
  </AppShell>

  <footer class="st-oe__status" data-explorer-status="">
    <span class="st-oe__statusSummary" role="status">{t.entities(entityCount)}</span>
    <span class="st-oe__statusSeparator" aria-hidden="true">·</span>
    <span class="st-oe__statusView">{t.graph[view]}</span>
    {#if allDiagnostics.length > 0}
      <ul class="st-oe__diagnostics" aria-label={t.diagnostics}>
        {#each allDiagnostics as diagnostic, index (diagnostic.code + index)}
          <li class="st-oe__diagnostic" data-explorer-diagnostic={diagnostic.code} data-severity={diagnostic.severity}>
            {diagnostic.message}{#if diagnostic.ref} <span class="st-oe__diagnosticRef">({diagnostic.ref})</span>{/if}
          </li>
        {/each}
      </ul>
    {:else}
      <span class="st-oe__statusQuiet">{t.noDiagnostics}</span>
    {/if}
  </footer>
</div>

<style>
  .st-oe {
    block-size: 100%;
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }

  /* The explorer's panes collapse to a 2.5rem rail. `AppShell` declares its
     width custom properties on its own root, so the collapse is expressed as a
     higher-specificity override of that root — no `AppShell` fork, and the
     panels keep their token defaults whenever they are open. */
  :global(.st-oe__appShell.st-oe__appShell--leftCollapsed) {
    --st-appShell-navigation-width: 2.5rem;
  }

  :global(.st-oe__appShell.st-oe__appShell--rightCollapsed) {
    --st-appShell-context-width: 2.5rem;
  }

  :global(.st-oe__appShell) {
    flex: 1 1 auto;
    min-block-size: 0;
  }

  .st-oe__pane {
    block-size: 100%;
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }

  .st-oe__paneHeader {
    align-items: center;
    border-block-end: 1px solid var(--st-semantic-border-subtle);
    display: flex;
    flex: 0 0 auto;
    gap: var(--st-spacing-2, 0.5rem);
    justify-content: space-between;
    min-block-size: 2.5rem;
    padding-inline: var(--st-spacing-2, 0.5rem);
  }

  .st-oe__pane[data-collapsed="true"] .st-oe__paneHeader {
    border-block-end: 0;
    justify-content: center;
    padding-inline: 0;
  }

  .st-oe__paneTitle {
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-oe__railButton {
    align-items: center;
    background: none;
    border: 1px solid transparent;
    border-radius: var(--st-radius-md, 0.375rem);
    color: var(--st-semantic-text-secondary);
    cursor: pointer;
    display: flex;
    block-size: 2.5rem;
    inline-size: 2.5rem;
    justify-content: center;
    padding: 0;
  }

  .st-oe__railButton:hover {
    background: var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle));
    color: var(--st-semantic-text-primary);
  }

  .st-oe__railButton:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive);
    outline-offset: -2px;
  }

  .st-oe__paneRegion {
    flex: 1 1 auto;
    min-block-size: 0;
    overflow: auto;
  }

  .st-oe__paneRegion[hidden] {
    display: none;
  }

  .st-oe__graph {
    block-size: 100%;
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }

  .st-oe__toolbar {
    align-items: center;
    border-block-end: 1px solid var(--st-semantic-border-subtle);
    display: flex;
    flex: 0 0 auto;
    gap: var(--st-spacing-3, 0.75rem);
    min-block-size: 2.5rem;
    padding-inline: var(--st-spacing-3, 0.75rem);
  }

  .st-oe__graphTitle {
    font-size: 0.875rem;
    font-weight: 600;
    margin: 0;
  }

  .st-oe__graphBody {
    flex: 1 1 auto;
    min-block-size: 0;
    overflow: auto;
  }

  .st-oe__placeholder {
    align-items: center;
    block-size: 100%;
    color: var(--st-semantic-text-secondary);
    display: flex;
    font-size: 0.875rem;
    justify-content: center;
    padding: var(--st-spacing-6, 1.5rem);
    text-align: center;
  }

  .st-oe__placeholder p {
    margin: 0;
    max-inline-size: 32rem;
  }

  .st-oe__help {
    border-block-start: 1px solid var(--st-semantic-border-subtle);
    flex: 0 0 auto;
    font-size: 0.75rem;
    padding: var(--st-spacing-2, 0.5rem) var(--st-spacing-3, 0.75rem);
  }

  .st-oe__help summary {
    color: var(--st-semantic-text-secondary);
    cursor: pointer;
  }

  .st-oe__help ul {
    margin: var(--st-spacing-1, 0.25rem) 0 0;
    padding-inline-start: var(--st-spacing-4, 1rem);
  }

  .st-oe__main {
    block-size: 100%;
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }

  .st-oe__empty {
    margin: 0;
    padding: var(--st-spacing-6, 1.5rem);
  }

  .st-oe__status {
    align-items: baseline;
    border-block-start: 1px solid var(--st-semantic-border-subtle);
    color: var(--st-semantic-text-secondary);
    display: flex;
    flex: 0 0 auto;
    flex-wrap: wrap;
    font-size: 0.75rem;
    gap: var(--st-spacing-2, 0.5rem);
    padding: var(--st-spacing-1, 0.25rem) var(--st-spacing-3, 0.75rem);
  }

  .st-oe__statusSummary {
    color: var(--st-semantic-text-primary);
    font-variant-numeric: tabular-nums;
  }

  .st-oe__diagnostics {
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-2, 0.5rem);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .st-oe__diagnostic[data-severity="error"] {
    color: var(--st-semantic-feedback-error, #b42318);
  }

  .st-oe__diagnostic[data-severity="warning"] {
    color: var(--st-semantic-feedback-warning, #b54708);
  }
</style>
