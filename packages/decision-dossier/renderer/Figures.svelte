<script>
  import Button from "@sentropic/design-system-svelte/Button.svelte"
  import Icon from "@sentropic/design-system-svelte/Icon.svelte"
  import IconButton from "@sentropic/design-system-svelte/IconButton.svelte"
  import Tooltip from "@sentropic/design-system-svelte/Tooltip.svelte"
  import { foldsToExpand, profileTable } from "./drawing.js"
  import PhoneCards from "./PhoneCards.svelte"

  let { visual, drawing, frame, cards, locale } = $props()
  const fr = $derived(locale === "fr")
  const fullscreen = $derived(fr ? "Plein écran" : "Full screen")
  const icons = { out: "zoom-out", in: "zoom-in", fit: "scan" }
  const percentage = $derived(new Intl.NumberFormat(locale, { style: "percent" }))
  const phoneScene = $derived(visual.kind === "diagram" ? visual.phoneScene : visual.data.phoneScene)
  const titled = $derived(visual.kind === "diagram" || visual.caption === drawing.title)
</script>

{#snippet alternative(scene)}
  <details class="dossier-drawing-text">
    <summary>{fr ? "Lire le schéma en texte" : "Read the diagram as text"}</summary>
    <p>{drawing.textAlternative ?? drawing.alt}</p>
    {#if drawing.kind === "diagram"}
      <div class="dossier-profile-table">{@html profileTable(scene)}</div>
    {/if}
  </details>
{/snippet}

  <div class={drawing.kind === "diagram" ? "st-diagramSceneFigure" : "st-diagramView"}
    data-dossier-drawing={visual.id}
    data-variant="wide"
    data-containers={JSON.stringify(frame.containers)} data-collapsed={JSON.stringify(frame.collapsed)}
    data-view-all={drawing.kind === "diagram" ? "true" : undefined}>
    <div class="st-diagramView-controls dossier-drawing-controls" role="group" aria-label={'Zoom ' + percentage.format(1)}>
      {#each frame.controls.filter(control => control.action in icons || control.action === "fold") as { action, label } (action)}
        <Tooltip content={label}>
          <IconButton variant="secondary" data-drawing-action={action} aria-label={label}
            data-expand={action === "fold" && foldsToExpand(drawing, frame.containers, frame.collapsed) ? "" : undefined}>
            {#if action === "fold"}
              <Icon name="fold-vertical" class="dossier-fold-icon" />
              <Icon name="unfold-vertical" class="dossier-unfold-icon" />
            {:else}
              <Icon name={icons[action]} />
            {/if}
          </IconButton>
        </Tooltip>
      {/each}
      <Tooltip content={fullscreen}>
        <IconButton variant="secondary" data-drawing-action="fullscreen" aria-label={fullscreen} aria-pressed="false">
          <Icon name="maximize-2" />
        </IconButton>
      </Tooltip>
      <span data-drawing-zoom aria-hidden="true">{percentage.format(1)}</span>
    </div>
    {#if drawing.kind === "diagram" && drawing.scene.profileRefs.some(profile => /^(dataflow|process|state)@/.test(profile))}
      <Button size="sm" variant="secondary" data-drawing-action="explore">{fr ? "Explorer les étapes" : "Explore steps"}</Button>
    {/if}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="st-diagramView-stage" role="region" tabindex="0"
      aria-label={titled
        ? (fr ? "Schéma interactif" : "Interactive diagram") : drawing.title}>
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
    {@render alternative(drawing.scene)}
  </div>
<div data-dossier-drawing={visual.id} data-variant="phone">
  <PhoneCards nodes={cards} label={titled ? (fr ? "Schéma en cartes" : "Diagram as cards") : drawing.title} />
  {@render alternative(phoneScene ?? drawing.scene)}
</div>
