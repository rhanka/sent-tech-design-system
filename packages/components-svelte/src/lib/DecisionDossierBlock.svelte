<script lang="ts">
  import {
    DOSSIER_VISUAL_KINDS,
    sanitizeVisualProps,
    type DossierBlock,
    type DossierLabels,
    type DossierVisual,
    type DossierVisualRegistry,
  } from "@sentropic/diagram-canvas/decision-dossier";
  import type { Component } from "svelte";
  import type { DecisionDossierProps } from "./DecisionDossier.svelte";
  import DecisionDossierText from "./DecisionDossierText.svelte";
  import type { DossierComponentMap, DossierVisualProps } from "./decision-dossier.js";

  type DecisionDossierBlockProps = {
    block: DossierBlock | undefined;
    /** Show the visuals before the text. */
    visualsFirst?: boolean | undefined;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    registry: DossierVisualRegistry<Component<DossierVisualProps<any>>>;
    labels: DossierLabels;
    visualAnchor?: ((id: string) => string | undefined) | undefined;
    blockAttributes?: DecisionDossierProps["blockAttributes"];
    blockAction?: DecisionDossierProps["blockAction"];
    charts: DossierComponentMap;
    components: DossierComponentMap;
  };

  let { block, visualsFirst = false, registry, labels, charts, components, visualAnchor, blockAttributes, blockAction }: DecisionDossierBlockProps = $props();

  /** The built-in renderers guard their own fields. A kind the host adds gets clean ones. */
  const guarded = (visual: DossierVisual): DossierVisual =>
    (DOSSIER_VISUAL_KINDS as readonly string[]).includes(visual.kind)
      ? visual
      : (sanitizeVisualProps(visual as DossierVisual & Record<string, unknown>) as DossierVisual);
</script>

{#if !visualsFirst}<DecisionDossierText source={block?.body} />{/if}
{#each block?.visuals ?? [] as visual (visual.id)}
  {@const Visual = registry.get(visual.kind)}
  {@const anchor = visualAnchor?.(visual.id)}
  <figure class="st-decisionDossierVisual" id={anchor} {...blockAttributes?.(anchor)} data-dossier-visual={visual.id} data-dossier-kind={visual.kind}>
    <!-- One broken visual must not take the questions and the answer down with it. -->
    <svelte:boundary>
      {#if Visual}
        <Visual visual={guarded(visual)} {labels} {charts} {components} />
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
    {@render blockAction?.(anchor)}
  </figure>
{/each}
{#if visualsFirst}<DecisionDossierText source={block?.body} />{/if}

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
