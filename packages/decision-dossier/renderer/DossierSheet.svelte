<script>
  import { onMount, tick } from "svelte"
  import EntityInspector from "@sentropic/design-system-svelte/EntityInspector.svelte"

  let { sheets, initialId, locale, onClose } = $props()
  let entityId = $state("")
  let dialog
  const labels = $derived(locale === "fr" ? {
    properties: "Propriétés", provenance: "Provenance", slides: "Diapositives", workbooks: "Classeurs",
    views: "Vues", neighbours: "Voisins", close: "Fermer la fiche",
    directionIn: "entrant", directionOut: "sortant", externalHint: "s’ouvre dans un nouvel onglet",
  } : undefined)

  onMount(() => {
    entityId = initialId
    tick().then(() => dialog.showModal())
  })

  function close() {
    if (!dialog?.open) return
    dialog.close()
    onClose()
  }

  function cancel(event) {
    event.preventDefault()
    close()
  }

  async function navigate(target) {
    if ("href" in target) {
      if (target.href.startsWith("#")) setTimeout(close, 0)
      return
    }
    if (!Object.hasOwn(sheets, target.entityId)) return
    entityId = target.entityId
    await tick()
    if (!dialog?.open) return
    dialog.querySelector(".st-entityInspector__body").scrollTop = 0
    dialog.querySelector(".st-entityInspector__header > button").focus()
  }
</script>

<dialog bind:this={dialog} class="dossier-sheet" aria-label={sheets[entityId]?.title} oncancel={cancel}>
  <EntityInspector entity={Object.hasOwn(sheets, entityId) ? sheets[entityId] : undefined}
    {labels} onNavigate={navigate} onClose={close} />
</dialog>

<style>
  .dossier-sheet {
    box-sizing: border-box;
    inset: 0 0 0 auto;
    margin: 0;
    inline-size: min(26rem, 100%);
    max-inline-size: 100%;
    block-size: 100dvh;
    max-block-size: 100dvh;
    padding: 0;
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: 0;
    background: var(--st-semantic-surface-raised, Canvas);
    color: var(--st-semantic-text-primary, CanvasText);
  }

  .dossier-sheet[open] { display: flex; }

  .dossier-sheet::backdrop {
    background: color-mix(in srgb, var(--st-semantic-text-primary, black) 25%, transparent);
  }

  .dossier-sheet :global(.st-entityInspector) { inline-size: 100%; }
  .dossier-sheet :global(.st-entityInspector__neighbour) { border-radius: 0; }

  @media (max-width: 600px) {
    .dossier-sheet {
      inset: auto 0 0;
      inline-size: 100%;
      block-size: auto;
      max-block-size: 75dvh;
    }
  }
</style>
