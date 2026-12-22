<script lang="ts">
  import { desk, drawing, legacy, nameOf, type Project } from "@sentropic/diagram-canvas/editor";
  import DiagramSceneFigure from "../DiagramSceneFigure.svelte";
  import { readerScene } from "./readerScene.js";

  let { project, live = true }: {
    project: Project;
    /** False while an editor owns the screen: only the printed drawing remains. */
    live?: boolean;
  } = $props();
  // The server output and the printed page keep the static drawing. On screen
  // the reader is the live figure, so containers fold and the camera works.
  let hydrated = $state(false);
  $effect(() => { hydrated = true; });
  const scene = $derived(drawing(project));
  const title = $derived(legacy(project) ? "Business Actor Co-operation" : project.view.viewId);
  const bounds = $derived(scene.bounds);
  const interactive = $derived(hydrated && live && scene.nodes.length > 0);
</script>

<figure>
  <figcaption>{legacy(project) ? "Loan exchange" : project.document.documentId} / {title}</figcaption>
  {#if interactive}<div class="live"><DiagramSceneFigure {...readerScene(project)} label={title}/></div>{/if}
  <svg class:printed={interactive} viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`} role="img" aria-label={title}>
    {#if legacy(project)}
    <rect {...desk} rx="18" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-dasharray="8 6"/>
    <text x="54" y="66" fill="currentColor">Dispatch desk</text>
    {/if}
    {@html scene.links}
    {#each scene.nodes as node}
      <g transform={`translate(${node.x} ${node.y})`}>{@html node.svg}</g>
    {/each}
  </svg>
  <ul>{#each scene.nodes as node}<li>{node.type} · {nameOf(node.id, project)}</li>{/each}</ul>
  <table>
    <thead><tr><th>Source</th><th>Relationship</th><th>Target</th></tr></thead>
    <tbody>
      {#each Object.values(project.view.relationOccurrences) as relation}
        {@const ends = project.constraints.glue[relation.id]}
        <tr><td>{nameOf(ends.source.occurrence, project)}</td><td>{project.document.relations[relation.relation].type}</td><td>{nameOf(ends.target.occurrence, project)}</td></tr>
      {/each}
    </tbody>
  </table>
</figure>

<style>
  figure { margin: 1rem auto; max-width: 76rem; font: 14px/1.5 var(--st-font-sans,system-ui); }
  figcaption { font-weight: 600; font-size: 1.25rem; }
  svg, table { width: 100%; }
  th, td { text-align: left; padding: .25rem; border-bottom: 1px solid; }
  ul { columns: 2; }
  .printed { display: none; }
  @media print { .live { display: none; } .printed { display: block; } }
</style>
