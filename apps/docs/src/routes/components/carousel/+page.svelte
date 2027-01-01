<script lang="ts">
  import { Carousel } from "@sentropic/design-system-svelte";
  import { carouselLabels, slotPose } from "@sentropic/design-system-carousel-core";
  import "@sentropic/design-system-carousel-core/styles.css";
  import { locale } from "$lib/locale.svelte";
  import azure from "./azure.webp";
  import sage from "./sage.webp";
  import clay from "./clay.webp";

  const fr = (french: string, english: string) => locale.value === "fr" ? french : english;
  const labels = $derived(locale.value === "fr" ? {
    carousel: "carrousel",
    item: "diapositive",
    previous: "Précédent",
    next: "Suivant",
    position: (number: number, total: number) => `${number} sur ${total}`,
  } : carouselLabels);
  const items = $derived([
    { id: "azure", label: fr("Bloc bleu", "Blue block"), image: { src: azure, alt: fr("Bloc bleu", "Blue block") }, color: "#164b7a" },
    { id: "sage", label: fr("Cylindre vert", "Green cylinder"), image: { src: sage, alt: fr("Cylindre vert", "Green cylinder") }, color: "#275d45" },
    { id: "clay", label: fr("Pyramide terre cuite", "Terracotta pyramid"), image: { src: clay, alt: fr("Pyramide terre cuite", "Terracotta pyramid") }, color: "#97422a" },
  ]);
  let stageAvailable = $state(true);
  let position = $state(0);
  const poses = $derived([-1, 0, 1, 2].map(offset => {
    const slot = Math.floor(position) + offset;
    return {
      slot,
      item: items[((slot % items.length) + items.length) % items.length],
      pose: slotPose(slot - position, 112, 0.25, 0.55, 0.28),
    };
  }));
</script>

<div class="docs-page">
  <section class="docs-hero">
    <h1>Carousel</h1>
    <p>{fr(
      "Parcourez des images ou des aperçus 3D avec les flèches, les points ou un geste de balayage.",
      "Browse images or 3D previews with arrow buttons, dots, or a swipe."
    )}</p>
  </section>

  <section class="docs-section">
    <h2>{fr("Aperçu interactif", "Interactive preview")}</h2>
    <label class="stage-toggle">
      <input type="checkbox" bind:checked={stageAvailable} />
      {fr("Afficher la scène 3D", "Show 3D stage")}
    </label>
    {#snippet background()}
      <div class="preview-stage">
        {#each poses as { slot, item, pose } (slot)}
          <div
            class="preview-object"
            data-shape={item.id}
            style:background={item.color}
            style:transform={`translate3d(${pose.place}px, 0, 0) rotateY(${pose.angle}rad) scale(${pose.size})`}
          ></div>
        {/each}
      </div>
    {/snippet}
    <Carousel {items} {labels} label={fr("Formes", "Shapes")} loop {background} {stageAvailable}
      onPreview={preview => { position = preview.position; }} />
    <p>{fr(
      "Placez le focus sur la piste pour utiliser ←, →, Home et End. Chaque point offre une cible de 44 × 44 px.",
      "Focus the track to use ←, →, Home, and End. Each dot offers a 44 × 44 px target."
    )}</p>
  </section>

  <section class="docs-section">
    <h2>{fr("Intégration", "Integration")}</h2>
    <p>{fr(
      "Importez la feuille de style avec le composant. Donnez à chaque élément un identifiant stable, un libellé et, pour le mode image, une source et un texte alternatif.",
      "Import the stylesheet alongside the component. Give each item a stable ID, a label, and, for image mode, a source and alternative text."
    )}</p>
    <pre><code>{'import { Carousel } from "@sentropic/design-system-react/carousel";\nimport "@sentropic/design-system-carousel-core/styles.css";'}</code></pre>
    <ul class="docs-list">
      <li>React / Preact compat · <code>background</code>, <code>details</code>, <code>item.content</code>, <code>onPreview</code></li>
      <li>Svelte · <code>Carousel</code> · <code>background</code>, <code>details</code>, <code>item.content</code>, <code>onPreview</code></li>
      <li>Vue · <code>Carousel</code> · <code>#background</code>, <code>#details</code>, <code>#item</code>, <code>@preview</code></li>
      <li>Angular · <code>st-carousel</code> · <code>background</code>, <code>details</code>, <code>item.content</code>, <code>onPreview</code></li>
    </ul>
    <p>{fr(
      "Gardez la caméra fixe. Animez les objets et mélangez les couleurs de la scène à partir de preview.position. En boucle, cette position peut dépasser les bornes de la liste. Gardez les identifiants des objets stables pour préserver la pose de l’objet sortant quand la liste change. Déclenchez les effets de sélection sur l’index stabilisé quand preview.moving devient false. Laissez les effets en cours se terminer sur leur objet.",
      "Keep the camera fixed. Position objects and blend scene colours from preview.position. In a loop, that position can extend beyond the list bounds. Keep item IDs stable so the outgoing object keeps its pose when the list changes. Trigger selection effects on the settled index when preview.moving becomes false. Let effects in progress finish on their object."
    )}</p>
    <p>{fr(
      "Pour une scène limitée à un objet visible, utilisez glide pour conserver la pose et la vitesse au départ. Faites sortir l’objet et entrer le suivant en moins de 260 ms.",
      "For a stage limited to one visible object, use glide to carry its pose and velocity into the exit. Complete the exit and entrance in under 260 ms."
    )}</p>
    <p>{fr(
      "Si WebGL est indisponible ou si le contexte est perdu, passez stageAvailable à false pour afficher les images et changer de choix immédiatement. La préférence de mouvement réduit rend également le changement immédiat.",
      "If WebGL is unavailable or its context is lost, set stageAvailable to false to show images and switch immediately. Reduced motion also makes selection immediate."
    )}</p>
    <p>{fr(
      "Personnalisez la taille de la scène, les contrôles et le point actif avec les propriétés CSS du composant.",
      "Customize the stage size, controls, and active dot through the component’s CSS properties."
    )}</p>
    <pre><code>{'--st-component-carousel-stage-size\n--st-component-carousel-control-background\n--st-component-carousel-control-text\n--st-component-carousel-control-border\n--st-component-carousel-dot-active'}</code></pre>
  </section>
</div>

<style>
  .stage-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 44px;
  }

  .preview-stage {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    overflow: hidden;
    background: var(--st-semantic-background-secondary, #edf1f4);
    perspective: 460px;
  }

  .preview-object {
    grid-area: 1 / 1;
    inline-size: 6rem;
    block-size: 6rem;
    box-shadow: inset -1.25rem 0 rgb(0 0 0 / 18%);
  }

  .preview-object[data-shape="sage"] {
    border-radius: 50% / 20%;
  }

  .preview-object[data-shape="clay"] {
    clip-path: polygon(50% 0, 100% 95%, 50% 100%, 0 95%);
  }
</style>
