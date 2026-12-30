<script>
  import Button from "@sentropic/design-system-svelte/Button.svelte"
  import { profileTable } from "./drawing.js"

  let { visual, locale, variants } = $props()
  const fr = $derived(locale === "fr")
</script>

{#each variants as { variant, drawing, frame } (variant)}
  <figure class={drawing.kind === "diagram" ? "st-diagramSceneFigure" : "st-diagramView"}
    aria-label={drawing.title} data-dossier-drawing={visual.id}
    data-variant={variant}
    data-containers={JSON.stringify(frame.containers)} data-collapsed={JSON.stringify(frame.collapsed)}
    data-view-all={drawing.kind === "diagram" ? "true" : undefined}>
    <div class="st-diagramView-controls">
      {#each frame.controls as control (control.action)}
        <Button size="sm" variant="secondary" data-drawing-action={control.action} aria-label={control.label}>{control.text}</Button>
      {/each}
      <Button size="sm" variant="secondary" data-drawing-action="fullscreen"
        aria-pressed="false">{fr ? "Plein écran" : "Full screen"}</Button>
      {#if drawing.kind === "diagram" && drawing.scene.profileRefs.some(profile => /^(dataflow|process|state)@/.test(profile))}
        <Button size="sm" variant="secondary" data-drawing-action="explore">{fr ? "Explorer les étapes" : "Explore steps"}</Button>
      {/if}
    </div>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="st-diagramView-stage" role="region" tabindex="0" aria-label={drawing.title}>
      {@html frame.svg}
    </div>
    <p hidden role="status" data-drawing-error>{fr ? "Ce pliage rend le schéma illisible." : "This fold would make the diagram unreadable."}</p>
    {#if frame.legend}
      <details class="st-diagramView-legend" open>
        <summary>{frame.legend.title}</summary>
        {@html frame.legend.svg}
      </details>
    {/if}
    {#if drawing.notation === "atlas"}
      <div data-drawing-neighbours aria-label={fr ? "Navigation entre les lieux" : "Navigate between places"}>
        <p aria-live="polite">{fr ? "Choisissez un lieu dans le dessin pour voir son voisin." : "Choose a place in the drawing to see its neighbours."}</p>
        <div data-neighbour-buttons></div>
      </div>
    {/if}
    <details class="dossier-drawing-text">
      <summary>{fr ? "Lire le schéma en texte" : "Read the diagram as text"}</summary>
      <p>{drawing.textAlternative ?? drawing.alt}</p>
      {#if drawing.kind === "diagram"}
        <div class="dossier-profile-table">{@html profileTable(drawing.scene)}</div>
      {/if}
    </details>
  </figure>
{/each}
