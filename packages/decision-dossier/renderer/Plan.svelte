<script>
  import { DiagramView } from '@sentropic/design-system-svelte/diagram-view'
  import Button from '@sentropic/design-system-svelte/Button.svelte'

  let { drawing, locale } = $props()
  let selected = $state(null)
  const fr = $derived(locale === 'fr')
  const cards = $derived(new Map(drawing.scene.cards.map(card => [card.id, card])))
  const neighbours = $derived.by(() => {
    if (!selected) return []
    const zone = id => cards.get(id).parent ?? id
    const current = zone(selected)
    // Follow links from either end. For links between zones, show the neighbouring zone.
    const ids = new Set()
    for (const { from, to } of drawing.scene.links) {
      if (zone(from) !== zone(to)) {
        if (zone(from) === current) ids.add(zone(to))
        if (zone(to) === current) ids.add(zone(from))
      } else {
        if (from === selected) ids.add(to)
        if (to === selected) ids.add(from)
      }
    }
    return [...ids]
  })
</script>

<DiagramView
  scene={drawing.scene}
  notation={drawing.notation}
  layout={drawing.layout}
  title={drawing.title}
  prefix={'dossier-drawing-' + drawing.id}
  {locale}
  {selected}
  onSelect={id => { selected = id }}
/>

{#if drawing.notation === 'atlas'}
  <div class="neighbours" aria-label={fr ? 'Navigation entre les lieux' : 'Navigate between places'}>
    <p aria-live="polite">
      {selected
        ? (fr ? 'Lieu choisi : ' : 'Selected place: ') + cards.get(selected)?.title
        : (fr ? 'Choisissez un lieu dans le dessin pour voir son voisin.' : 'Choose a place in the drawing to see its neighbours.')}
    </p>
    {#each neighbours as id (id)}
      {@const title = cards.get(id).title}
      <Button size="sm" variant="secondary" aria-label={title}
        onclick={() => { selected = id }}>{title.length > 15 ? title.slice(0, 14) + '…' : title}</Button>
    {/each}
  </div>
{/if}
<details>
  <summary>{fr ? 'Lire le schéma en texte' : 'Read the diagram as text'}</summary>
  <p>{drawing.textAlternative}</p>
</details>

<style>
  .neighbours, details { margin-block-start: 0.65rem; overflow-wrap: anywhere; }
  .neighbours p { margin-block: 0 0.35rem; }
</style>
