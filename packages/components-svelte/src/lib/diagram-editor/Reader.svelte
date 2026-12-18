<script lang="ts">
  import { desk, drawing, legacy, nameOf, type Project, type OccurrenceRef } from "@sentropic/diagram-canvas/editor";
  let { project }: { project: Project } = $props();
  const scene = $derived(drawing(project));
  const title = $derived(legacy(project) ? "Business Actor Co-operation" : project.view.viewId);
  const bounds = $derived(scene.bounds);
</script>

<figure>
  <figcaption>{legacy(project) ? "Loan exchange" : project.document.documentId} / {title}</figcaption>
  <svg viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`} role="img" aria-label={title}>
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
      {#each Object.entries(project.constraints.glue) as [id, ends]}
        {@const relation = project.view.relationOccurrences[id as OccurrenceRef]!}
        <tr><td>{nameOf(ends.source.occurrence, project)}</td><td>{project.document.relations[relation.relation]!.type}</td><td>{nameOf(ends.target.occurrence, project)}</td></tr>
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
</style>
