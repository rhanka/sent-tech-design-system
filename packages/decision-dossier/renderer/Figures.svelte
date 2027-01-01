<script>
  import Button from "@sentropic/design-system-svelte/Button.svelte"
  import Icon from "@sentropic/design-system-svelte/Icon.svelte"
  import IconButton from "@sentropic/design-system-svelte/IconButton.svelte"
  import Tooltip from "@sentropic/design-system-svelte/Tooltip.svelte"
  import { profileTable, thinLinks } from "./drawing.js"
  import { dossierSceneInput } from "@sentropic/diagram-canvas/decision-dossier/scene"
  import { foldsToExpand } from "./fold-states.js"

  let { visual, locale, variants } = $props()
  const fr = $derived(locale === "fr")
  const fullscreen = $derived(fr ? "Plein écran" : "Full screen")
  const icons = { out: "zoom-out", in: "zoom-in", fit: "scan" }
  const percentage = $derived(new Intl.NumberFormat(locale, { style: "percent" }))

  function describedCards(drawing) {
    const authored = drawing.kind === "diagram" && dossierSceneInput(drawing).presentation.entities
    return authored
      ? Object.entries(drawing.scene.entities).flatMap(([id, entity]) => {
        const occurrence = "occurrence:e." + id.slice("entity:".length)
        const presentation = authored[occurrence]
        if (!presentation || !["card", "container"].includes(presentation.form)) return []
        const description = entity.attributes?.description
        return [{ ...presentation.text, id, description: description?.kind === "text" ? description.value : undefined }]
      })
      : drawing.scene.cards
  }

  function cardDescriptions(drawing, wide) {
    const entries = new Map()
    for (const { id, title, subtitle, body, detail, footer, description } of
      wide ? [...describedCards(wide), ...describedCards(drawing)] : describedCards(drawing)) {
      const lines = [...new Set([...(entries.get(id)?.lines ?? []), subtitle, body, detail, footer, description].filter(Boolean))]
      if (lines.length) entries.set(id, { id, title, lines })
    }
    return [...entries.values()]
  }
</script>

{#each variants as { variant, drawing, frame } (variant)}
  {@const hasPhoneScene = (visual.kind === "diagram" ? visual : visual.data).phoneScene}
  {@const descriptions = cardDescriptions(drawing, variant === "phone" && hasPhoneScene ? variants[0].drawing : undefined)}
  <div class={drawing.kind === "diagram" ? "st-diagramSceneFigure" : "st-diagramView"}
    data-dossier-drawing={visual.id}
    data-variant={variant}
    data-containers={JSON.stringify(frame.containers)} data-collapsed={JSON.stringify(frame.collapsed)}
    data-spacing={frame.spacing && JSON.stringify(frame.spacing)}
    data-thin-links={thinLinks(drawing) ? "" : undefined}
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
      aria-label={visual.kind === "diagram" || visual.caption === drawing.title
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
    <details class="dossier-drawing-text">
      <summary>{fr ? "Lire le schéma en texte" : "Read the diagram as text"}</summary>
      <p>{drawing.textAlternative ?? drawing.alt}</p>
      {#if descriptions.length}
        <dl>
          {#each descriptions as { id, title, lines } (id)}
            <dt>{title}</dt>
            <dd>{lines.join(" · ")}</dd>
          {/each}
        </dl>
      {/if}
      {#if drawing.kind === "diagram"}
        <div class="dossier-profile-table">{@html profileTable(drawing.scene)}</div>
      {/if}
    </details>
  </div>
{/each}
