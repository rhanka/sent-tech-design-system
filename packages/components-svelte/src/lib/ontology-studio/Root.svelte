<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { createStudioView, type StudioProps } from "@sentropic/graph/studio";
  import "@sentropic/graph/studio.css";
  import AppShell from "../AppShell.svelte";
  import AppChrome from "../AppChrome.svelte";
  import Button from "../Button.svelte";
  import Drawer from "../Drawer.svelte";
  import Select from "../Select.svelte";
  import Widgets from "./Widgets.svelte";

  let { part, ...props }: StudioProps & { part: string } = $props();
  const id = $props.id();
  const view = untrack(() => createStudioView(props, part));
  let page = $state.raw(view.snapshot);
  const remove = view.subscribe((next: typeof page) => { page = next; });
  $effect(() => {
    const next = { ...props };
    untrack(() => view.controller.update(next));
  });
  onDestroy(() => { remove(); view.destroy(); });

  const t = (en: string, fr = en) =>
    props.labels?.[en] ?? (props.locale === "fr" ? fr : en);

  const isLoading = $derived(props.load === "loading");
  const hasLoadError = $derived(
    typeof props.load === "object" && props.load !== null && "error" in props.load,
  );
  const loadError = $derived(
    hasLoadError ? (props.load as { error: string }).error : "",
  );
  const isEmptyWorkspace = $derived(
    !isLoading &&
      !hasLoadError &&
      page.model.state.activeView === "workspace" &&
      (page.model.graphView?.scene?.nodes?.length ?? 0) === 0,
  );
  const hasActiveFilters = $derived.by(() => {
    const opts = page.model.state?.options;
    return Boolean(
      opts?.visibility?.hidden?.length ||
        opts?.visibility?.solo?.length ||
        opts?.groupBy?.grouped?.length ||
        opts?.timeCursor != null ||
        opts?.showWeakLinks === false,
    );
  });

  function formatModelOption(item: { id: string; label: string; nodeCount?: number }) {
    if (item.nodeCount == null) return item.label;
    const unit = item.nodeCount === 1 ? t("node", "nœud") : t("nodes", "nœuds");
    return `${item.label} — ${item.nodeCount} ${unit}`;
  }

  function resetFilters() {
    const opts = page.model.state.options;
    if (
      opts.visibility.hidden.length ||
      opts.visibility.solo.length ||
      opts.groupBy.grouped.length
    ) {
      page.model.dispatch({ type: "reset" });
    }
    if (opts.timeCursor != null) page.model.dispatch({ type: "time", value: null });
    if (!opts.showWeakLinks) page.model.dispatch({ type: "weak" });
  }
</script>

{#snippet render(widget: any)}
  <Widgets {widget} {view} {props} />
{/snippet}
{#snippet modelSelect()}
  {#if props.models && props.models.items.length > 1}
    <div class="st-studio__model">
      <Select
        size="sm"
        label={t("Model", "Modèle")}
        class="st-studio__model-select"
        aria-label={t("Model", "Modèle")}
        value={props.dataset.modelId ?? ""}
        disabled={props.models.pending}
        onchange={(event) => props.models?.select(event.currentTarget.value)}
      >
        {#each props.models.items as item (item.id)}
          <option value={item.id}>{formatModelOption(item)}</option>
        {/each}
      </Select>
    </div>
  {/if}
{/snippet}
{#snippet topChrome()}
  <AppChrome brandName={page.title} productName={props.dataset.label}>
    {#snippet extraSelectors()}
      {@render modelSelect()}
    {/snippet}
  </AppChrome>
  {@render render(page.header)}
{/snippet}
{#snippet loadState()}
  {#if isLoading}
    <section class="st-studio__state st-studio__state--loading" role="status" aria-live="polite">
      <p class="st-studio__state-kicker">{t("Loading", "Chargement")}</p>
      <h2 class="st-studio__state-title">{t("Fetching knowledge graph…", "Chargement du graphe de connaissances…")}</h2>
    </section>
  {:else if hasLoadError}
    <section class="st-studio__state st-studio__state--error" role="alert">
      <p class="st-studio__state-kicker">{t("Error", "Erreur")}</p>
      <h2 class="st-studio__state-title">{t("Could not load graph", "Impossible de charger le graphe")}</h2>
      {#if loadError}
        <p class="st-studio__state-detail">{loadError}</p>
      {/if}
    </section>
  {/if}
{/snippet}
{#snippet main()}
  <div class="st-studio__main">
    <div inert={!!page.model.state.source}>{@render render(page.main)}</div>
    {#if isEmptyWorkspace}
      <div class="st-studio__empty" role="status" aria-live="polite" inert={!!page.model.state.source}>
        <p class="st-studio__empty-title">{t("No nodes to display", "Aucun nœud à afficher")}</p>
        <p class="st-studio__muted">{t("Adjust the filters or load a graph.", "Ajustez les filtres ou chargez un graphe.")}</p>
        {#if hasActiveFilters}
          <Button size="sm" variant="secondary" onclick={resetFilters}>
            {t("Reset filters", "Réinitialiser les filtres")}
          </Button>
        {/if}
      </div>
    {/if}
    {#if page.model.state.source}
      {@render render({ kind: "source", id: page.model.state.source.id })}
    {/if}
  </div>
{/snippet}
<div class="st-studio" data-view={page.model.state.activeView}>
  {#if part !== "OntologyStudio"}
    {@render render(page.part)}
  {:else}
    {#if props.embedded}
      <div class="st-studio__embed">
        <div class="st-studio__top">
          <strong>{props.dataset.label}</strong>
          {@render modelSelect()}
          {@render render(page.header)}
        </div>
        {#if isLoading || hasLoadError}
          {@render loadState()}
        {:else}
          <div class="st-studio__panes">
            <aside aria-label={page.leftLabel} class="st-studio__pane">{@render render(page.left)}</aside>
            {@render main()}
            <aside aria-label={page.rightLabel} class="st-studio__pane">{@render render(page.right)}</aside>
          </div>
        {/if}
      </div>
    {:else if isLoading || hasLoadError}
      <div class="st-studio__full">
        <div class="st-studio__topChrome">{@render topChrome()}</div>
        {@render loadState()}
      </div>
    {:else}
      <AppShell variant="workspace" mainId={id} navigationLabel={page.leftLabel} contextLabel={page.rightLabel} {main} {topChrome}>
        {#snippet navigationPanel()}{@render render(page.left)}{/snippet}
        {#snippet contextPanel()}{@render render(page.right)}{/snippet}
      </AppShell>
    {/if}
    {#if !isLoading && !hasLoadError && page.drawer}
      <Drawer open side={page.drawer} title={page.drawer === "left" ? page.leftLabel : page.rightLabel} onclose={page.close}>
        {@render render(page[page.drawer])}
      </Drawer>
    {/if}
  {/if}
</div>
