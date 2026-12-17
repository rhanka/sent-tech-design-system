<script lang="ts" module>
  import type { ExplorerSearchEntry, ExplorerTreeNode } from "@sentropic/diagram-canvas";

  export type ExplorerTreeLabels = {
    /** Accessible name of the navigation landmark around the tree. */
    tree: string;
    search: string;
    searchPlaceholder: string;
    noResults: string;
    /** Said when the flat index was capped: "Showing the first {shown} of {total}". */
    capped: (shown: number, total: number) => string;
    /** Category chip of a group row. */
    kinds: { lane: string; band: string; frame: string };
    /** Accessible description of a count badge: "14 entities". */
    entities: (count: number) => string;
    /** Accessible description of a search result's group path. */
    inGroups: (path: readonly string[]) => string;
  };

  export const DEFAULT_EXPLORER_TREE_LABELS: ExplorerTreeLabels = {
    tree: "Ontology explorer tree",
    search: "Search the ontology",
    searchPlaceholder: "Search labels and terms",
    noResults: "No entity matches this search.",
    capped: (shown, total) => `Showing the first ${shown} of ${total} matches — refine the search.`,
    kinds: { lane: "Lane", band: "Band", frame: "Domain" },
    entities: (count) => `${count} ${count === 1 ? "entity" : "entities"}`,
    inGroups: (path) => `in ${path.join(" › ")}`
  };
</script>

<script lang="ts">
  import { EXPLORER_SEARCH_RESULT_CAP, searchExplorerEntities } from "@sentropic/diagram-canvas";
  import Search from "./Search.svelte";
  import TreeView, { type TreeNode } from "./TreeView.svelte";

  type ExplorerTreeProps = {
    /** The current view's tree, as `buildExplorerTree()` returned it. */
    nodes: readonly ExplorerTreeNode[];
    /**
     * The flat search index built by the same walk. When omitted, the tree is
     * searchable on its row labels only — the contract's `searchTerms` need the
     * index, so a host that wants them passes `build.entries`.
     */
    entries?: readonly ExplorerSearchEntry[];
    /** Selected entity id (not a tree row id). */
    selectedId?: string;
    /** A leaf was activated: select this entity. */
    onSelect?: (entityId: string) => void;
    /** A search result was chosen: the host pans the graph and selects. */
    onReveal?: (entityId: string) => void;
    /** Controlled search text. */
    query?: string;
    onQueryChange?: (query: string) => void;
    labels?: Partial<ExplorerTreeLabels>;
    class?: string;
  };

  let {
    nodes,
    entries,
    selectedId,
    onSelect,
    onReveal,
    query = $bindable(""),
    onQueryChange,
    labels,
    class: className
  }: ExplorerTreeProps = $props();

  const t = $derived({ ...DEFAULT_EXPLORER_TREE_LABELS, ...labels });

  let searchWrap = $state<HTMLElement | null>(null);

  /** Focuses the search field — the target of the shell's `Ctrl/Cmd+K`. */
  export function focusSearch(): void {
    searchWrap?.querySelector("input")?.focus();
  }

  /** The flattened index: the host's when it has one, else the labels alone. */
  const index = $derived.by((): readonly ExplorerSearchEntry[] => {
    if (entries) return entries;
    const out: ExplorerSearchEntry[] = [];
    const walk = (items: readonly ExplorerTreeNode[], path: readonly string[]) => {
      for (const node of items) {
        const nextPath = [...path, node.label];
        if (node.entityId === undefined) walk(node.children ?? [], nextPath);
        else
          out.push({
            entityId: node.entityId,
            label: node.label,
            path,
            haystack: node.label.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
          });
      }
    };
    walk(nodes, []);
    return out;
  });

  const searching = $derived(query.trim() !== "");
  const result = $derived(searchExplorerEntities(index, query, EXPLORER_SEARCH_RESULT_CAP));

  const kindLabel = (node: ExplorerTreeNode): string | undefined => {
    if (node.kind === "lane") return t.kinds.lane;
    if (node.kind === "band") return t.kinds.band;
    if (node.kind === "frame") return t.kinds.frame;
    return undefined;
  };

  /** `ExplorerTreeNode` → `TreeView`'s node, the only adaptation this wrapper does. */
  const toTreeNodes = (items: readonly ExplorerTreeNode[]): TreeNode[] =>
    items.map((node) => ({
      id: node.id,
      label: node.label,
      disabled: node.disabled,
      kindLabel: kindLabel(node),
      count: node.count === undefined ? undefined : { label: String(node.count), ariaLabel: t.entities(node.count) },
      children: node.children === undefined ? undefined : toTreeNodes(node.children)
    }));

  const treeNodes = $derived(toTreeNodes(nodes));

  /** The `TreeView` row id of the selected entity, so the highlight survives. */
  const selectedRowId = $derived.by((): string | undefined => {
    if (selectedId === undefined) return undefined;
    const find = (items: readonly ExplorerTreeNode[]): string | undefined => {
      for (const node of items) {
        if (node.entityId === selectedId) return node.id;
        const nested = find(node.children ?? []);
        if (nested !== undefined) return nested;
      }
      return undefined;
    };
    return find(nodes);
  });

  function onTreeSelect(rowId: string) {
    const find = (items: readonly ExplorerTreeNode[]): ExplorerTreeNode | undefined => {
      for (const node of items) {
        if (node.id === rowId) return node;
        const nested = find(node.children ?? []);
        if (nested !== undefined) return nested;
      }
      return undefined;
    };
    const entityId = find(nodes)?.entityId;
    if (entityId !== undefined) onSelect?.(entityId);
  }

  function handleQueryInput(event: Event) {
    if (event.currentTarget instanceof HTMLInputElement) onQueryChange?.(event.currentTarget.value);
  }
</script>

<div class={["st-explorerTree", className].filter(Boolean).join(" ")} role="navigation" aria-label={t.tree}>
  <div class="st-explorerTree__search" bind:this={searchWrap}>
    <Search
      label={t.search}
      placeholder={t.searchPlaceholder}
      size="sm"
      fluid
      bind:value={query}
      oninput={handleQueryInput}
    />
  </div>

  {#if searching}
    <div class="st-explorerTree__results">
      {#if result.entries.length === 0}
        <p class="st-explorerTree__empty" role="status">{t.noResults}</p>
      {:else}
        <ul class="st-explorerTree__resultList" aria-label={t.search}>
          {#each result.entries as entry, index (`${entry.entityId}-${index}`)}
            <li>
              <button
                type="button"
                class="st-explorerTree__result"
                data-explorer-result={entry.entityId}
                onclick={() => onReveal?.(entry.entityId)}
              >
                <span class="st-explorerTree__resultLabel">{entry.label}</span>
                {#if entry.path.length > 0}
                  <span class="st-explorerTree__resultPath">{entry.path.join(" › ")}</span>
                  <span class="st-explorerTree__srOnly">{t.inGroups(entry.path)}</span>
                {/if}
              </button>
            </li>
          {/each}
        </ul>
        {#if result.capped}
          <p class="st-explorerTree__capped" role="status" data-explorer-capped="true">
            {t.capped(result.entries.length, result.total)}
          </p>
        {/if}
      {/if}
    </div>
  {:else}
    <TreeView nodes={treeNodes} selected={selectedRowId} label={t.tree} onselect={onTreeSelect} />
  {/if}
</div>

<style>
  .st-explorerTree {
    display: flex;
    flex-direction: column;
    gap: var(--st-spacing-2, 0.5rem);
    min-block-size: 0;
    padding: var(--st-spacing-2, 0.5rem);
  }

  .st-explorerTree__search {
    flex: 0 0 auto;
  }

  .st-explorerTree__results {
    min-block-size: 0;
    overflow: auto;
  }

  .st-explorerTree__resultList {
    display: flex;
    flex-direction: column;
    gap: 2px;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .st-explorerTree__result {
    align-items: baseline;
    background: none;
    border: 0;
    border-radius: var(--st-radius-md, 0.375rem);
    color: var(--st-semantic-text-primary);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
    inline-size: 100%;
    padding: var(--st-spacing-1, 0.25rem) var(--st-spacing-2, 0.5rem);
    text-align: start;
  }

  .st-explorerTree__result:hover {
    background: var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle));
  }

  .st-explorerTree__result:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive);
    outline-offset: -2px;
  }

  .st-explorerTree__resultLabel {
    font-size: 0.9rem;
  }

  .st-explorerTree__resultPath,
  .st-explorerTree__empty,
  .st-explorerTree__capped {
    color: var(--st-semantic-text-secondary);
    font-size: 0.75rem;
    margin: 0;
  }

  .st-explorerTree__capped {
    padding-block-start: var(--st-spacing-2, 0.5rem);
  }

  .st-explorerTree__srOnly {
    block-size: 1px;
    clip-path: inset(50%);
    inline-size: 1px;
    overflow: hidden;
    position: absolute;
    white-space: nowrap;
  }
</style>
