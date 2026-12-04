<script lang="ts">
  import { untrack } from "svelte";
  import DiagramSceneFigure from "../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
  import type { DiagramSceneFigureProps, SceneOccurrenceRef } from "@sentropic/diagram-canvas/diagramSceneModel";
  let { figure, initial, register }: {
    figure: DiagramSceneFigureProps;
    initial: readonly SceneOccurrenceRef[];
    register: (update: (next: readonly SceneOccurrenceRef[]) => void) => void;
  } = $props();
  let collapsed = $state.raw(untrack(() => initial));
  untrack(() => register(next => { collapsed = next; }));
</script>

<DiagramSceneFigure {...figure} {collapsed} />
