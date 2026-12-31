<script lang="ts">
  import type { DossierDiagramVisual } from "@sentropic/diagram-canvas/decision-dossier";
  import { dossierSceneInput } from "@sentropic/diagram-canvas/decision-dossier/scene";
  import { untrack } from "svelte";
  import Button from "./Button.svelte";
  import DiagramSceneFigure from "./DiagramSceneFigure.svelte";
  import { dossierDiagramPreset } from "./diagramDossierPreset.js";
  import type { DossierVisualProps } from "./decision-dossier.js";

  let { visual, labels }: DossierVisualProps<DossierDiagramVisual> = $props();

  const scene = $derived.by(() => {
    const { containers, collapsed, ...props } = dossierSceneInput(visual);
    return { containers, collapsed, props };
  });
  let collapsed = $derived(scene.collapsed);
  /** Why the engine refused the scene. Without this message the figure would stay empty. */
  let refusal = $state<string>();
  // The default framing keeps a reading floor and cuts large drawings: a dossier
  // opens on the whole drawing, and the reader zooms in.
  let figure = $state<{ setViewAll(enabled: boolean): void }>();
  $effect(() => {
    const current = figure;
    untrack(() => current?.setViewAll(true));
  });
  const allFolded = $derived(scene.containers.length > 0 && scene.containers.every((id) => collapsed.includes(id)));
</script>

<!-- The wide layout is kept and always shown whole: a phone only zooms out. -->
<div class="st-decisionDossierDiagram">
  {#if refusal !== undefined}
    <p class="st-dossierDiagram__refusal" role="alert">{labels.visualFailed(visual.title)} ({refusal})</p>
  {/if}
  {#if scene.containers.length > 0}
    <Button size="sm" variant="secondary" onclick={() => (collapsed = allFolded ? [] : scene.containers)}>
      {allFolded ? labels.unfoldAll : labels.foldAll}
    </Button>
  {/if}
  <DiagramSceneFigure
    bind:this={figure}
    fitToWindow={dossierDiagramPreset.fitToWindow}
    {...scene.props}
    {collapsed}
    label={visual.title}
    labels={labels.scene}
    portrait={false}
    onFoldChange={(next) => (collapsed = next)}
    onLayout={(result) => (refusal = result.status === "refused" ? (result.refusals[0]?.message ?? result.status) : undefined)}
  />
</div>

<style>
  .st-decisionDossierDiagram {
    display: grid;
    gap: 0.5rem;
    justify-items: start;
    min-width: 0;
  }

  .st-decisionDossierDiagram > :global(figure) {
    justify-self: stretch;
    min-width: 0;
  }
  .st-dossierDiagram__refusal { justify-self: stretch; text-align: center; }
</style>
