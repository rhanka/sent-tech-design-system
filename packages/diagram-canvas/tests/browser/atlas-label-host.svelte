<script>
  import { untrack } from "svelte";
  import { dossierSceneInput } from "@sentropic/diagram-canvas/decision-dossier/scene";
  import DiagramSceneFigure from "../../../components-svelte/src/lib/DiagramSceneFigure.svelte";

  const { diagram } = $props();
  const scene = $derived(dossierSceneInput(diagram));
  let figure = $state();
  let collapsed = $state([]);
  $effect(() => {
    const mounted = figure;
    untrack(() => mounted?.setViewAll(true));
  });
</script>

<button onclick={() => (collapsed = scene.containers)}>Tout replier</button>
<DiagramSceneFigure
  bind:this={figure}
  {...scene}
  {collapsed}
  fitToWindow={true}
  portrait={false}
  locale="fr"
  onFoldChange={next => (collapsed = next)}
/>
