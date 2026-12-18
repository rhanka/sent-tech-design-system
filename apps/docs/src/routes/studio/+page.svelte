<script lang="ts">
  import { onMount } from "svelte";
  import { Button } from "@sentropic/design-system-svelte";
  import type { StudioDataset, StudioState } from "@sentropic/graph/studio";
  import { locale } from "$lib/locale.svelte";
  import { frameworks, show, type Framework } from "$lib/studio/adapters";
  import { loadPack } from "$lib/studio/load";
  import { renderSource } from "$lib/studio/source";

  let dataset = $state.raw<StudioDataset>();
  let framework = $state<Framework>("Svelte");
  let failure = $state(false);
  let host: HTMLDivElement;
  let reader: Partial<StudioState> = { activeView: "reconciliation" };
  const fr = $derived(locale.value === "fr");

  onMount(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(location.search);
    const view = params.get("view");
    const id = params.get("node");
    if (view === "workspace" || view === "graph" || id) reader.activeView = "workspace";
    if (view === "search" || view === "answer") reader.activeView = "answer";
    reader.active = params.get("candidate");
    loadPack(controller.signal).then(pack => {
      if (controller.signal.aborted) return;
      if (id && pack.graph?.nodes.some(n => n.id === id)) {
        reader.focusId = id;
        reader.selection = { entities: [id], types: [], communities: [] };
      }
      dataset = pack;
    }).catch(() => { if (!controller.signal.aborted) failure = true; });
    return () => controller.abort();
  });

  $effect(() => {
    if (!dataset) return;
    const controller = new AbortController();
    let destroy: (() => void) | undefined;
    show(host, framework, {
      dataset, state: reader, embedded: true, locale: fr ? "fr" : "en", renderSource,
      onIntent: (_, next) => { reader = next; },
    }, controller.signal).then(cleanup => {
      if (controller.signal.aborted) cleanup?.();
      else destroy = cleanup;
    }).catch(() => { if (!controller.signal.aborted) failure = true; });
    return () => { controller.abort(); destroy?.(); };
  });
</script>

<svelte:head><title>Ontology Studio · Sentropic</title></svelte:head>
<section class="studio-demo" aria-label="Ontology Studio">
  <div class="studio-tools">
    <strong>Ontology Studio</strong>
    <span>{fr ? "Lecture seule" : "Read only"}</span>
    <div class="studio-frameworks">
    {#each frameworks as item}
      <Button size="sm" variant={framework === item ? "primary" : "ghost"}
        aria-pressed={framework === item} onclick={() => { framework = item; }}>{item}</Button>
    {/each}
    </div>
  </div>
  {#if failure}
    <p role="alert">{fr ? "Données indisponibles ou invalides." : "Studio data unavailable or invalid."}</p>
  {:else if !dataset}
    <p role="status">{fr ? "Chargement du graphe…" : "Loading the graph…"}</p>
  {/if}
  <div class="studio-host" bind:this={host}></div>
</section>

<style>
  .studio-demo { background: var(--st-semantic-surface-default); color: var(--st-semantic-text-primary); font-family: var(--st-font-family-sans, system-ui, sans-serif); height: max(36rem, calc(100dvh - 6rem)); display: flex; flex-direction: column; min-width: 0; }
  .studio-tools { display: flex; flex-wrap: wrap; align-items: center; gap: var(--st-spacing-2); padding: var(--st-spacing-2); }
  .studio-frameworks { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--st-spacing-1); }
  @media (max-width: 34rem) { .studio-frameworks { width: 100%; } }
  .studio-tools span { margin-right: auto; color: var(--st-semantic-text-secondary); font-size: .875rem; }
  .studio-host { flex: 1; min-height: 0; }
</style>
