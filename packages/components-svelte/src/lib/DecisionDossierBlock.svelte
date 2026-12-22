<script lang="ts">
  import type { DossierBlock, DossierLabels, DossierVisualRegistry } from "@sentropic/diagram-canvas/decision-dossier";
  import type { Component } from "svelte";
  import DecisionDossierText from "./DecisionDossierText.svelte";
  import type { DossierComponentMap, DossierVisualProps } from "./decision-dossier.js";

  type DecisionDossierBlockProps = {
    block: DossierBlock | undefined;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    registry: DossierVisualRegistry<Component<DossierVisualProps<any>>>;
    labels: DossierLabels;
    charts: DossierComponentMap;
    components: DossierComponentMap;
  };

  let { block, registry, labels, charts, components }: DecisionDossierBlockProps = $props();
</script>

<DecisionDossierText source={block?.body} />
{#each block?.visuals ?? [] as visual (visual.id)}
  {@const Visual = registry.get(visual.kind)}
  <figure class="st-decisionDossierVisual" data-dossier-visual={visual.id} data-dossier-kind={visual.kind}>
    <!-- One broken visual must not take the questions and the answer down with it. -->
    <svelte:boundary>
      {#if Visual}
        <Visual {visual} {labels} {charts} {components} />
      {:else}
        <p role="alert">{labels.visualMissing(visual.kind)}</p>
      {/if}
      {#snippet failed()}
        <p role="alert">{labels.visualFailed(visual.title ?? visual.id)}</p>
      {/snippet}
    </svelte:boundary>
    {#if visual.title || visual.caption}
      <figcaption>
        {#if visual.title}<strong>{visual.title}</strong>{/if}
        {#if visual.caption}<span>{visual.caption}</span>{/if}
      </figcaption>
    {/if}
  </figure>
{/each}

<style>
  .st-decisionDossierVisual {
    display: grid;
    gap: 0.5rem;
    grid-template-columns: minmax(0, 1fr);
    margin: 0;
    min-width: 0;
  }

  .st-decisionDossierVisual figcaption {
    color: var(--st-semantic-text-secondary);
    display: flex;
    flex-wrap: wrap;
    font-size: 0.875rem;
    gap: 0.125rem 0.5rem;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }

  .st-decisionDossierVisual figcaption strong {
    color: var(--st-semantic-text-primary);
    font-weight: 600;
  }
</style>
