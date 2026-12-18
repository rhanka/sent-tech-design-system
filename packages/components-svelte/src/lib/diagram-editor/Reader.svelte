<script lang="ts">
  import { drawing, nameOf, type Project, type OccurrenceRef } from "@sentropic/diagram-canvas/edit-bridge";
  let { project }: { project: Project } = $props();
  const scene = $derived(drawing(project));
  const bounds = $derived(scene.bounds);
  function relationType(id: string) {
    const occurrence = project.view.relationOccurrences[id as OccurrenceRef]!;
    return project.document.relations[occurrence.relation]!.type;
  }
</script>

<figure>
  <figcaption>Loan exchange / Business Actor Co-operation</figcaption>
  <svg viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`} role="img" aria-label="Business Actor Co-operation">
    <rect {...project.constraints.frame} rx="18" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-dasharray="8 6"/>
    <text x="54" y="66" fill="currentColor">Dispatch desk</text>
    {@html scene.links}
    {#each scene.nodes as node}
      <g transform={`translate(${node.x} ${node.y})`}>{@html node.svg}</g>
    {/each}
  </svg>
  <ul>{#each scene.nodes as node}<li>{node.type} · {nameOf(project,node.id)}</li>{/each}</ul>
  <table>
    <thead><tr><th>Source</th><th>Relationship</th><th>Target</th></tr></thead>
    <tbody>
      {#each Object.entries(project.constraints.glue) as [id, ends]}
        <tr><td>{nameOf(project,ends.source.occurrence)}</td><td>{relationType(id)}</td><td>{nameOf(project,ends.target.occurrence)}</td></tr>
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
