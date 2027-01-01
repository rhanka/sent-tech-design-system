<script lang="ts">
  import LoadingDemo from "./LoadingDemo.svelte";
  import { carouselLabels } from "@sentropic/design-system-carousel-core";
  import "@sentropic/design-system-carousel-core/styles.css";
  import { locale } from "$lib/locale.svelte";
  import azure from "./azure.png";
  import sage from "./sage.png";
  import clay from "./clay.png";

  const fr = (french: string, english: string) => locale.value === "fr" ? french : english;
  const labels = $derived(locale.value === "fr" ? {
    carousel: "carrousel",
    item: "diapositive",
    previous: "Précédent",
    next: "Suivant",
    position: (number: number, total: number) => `${number} sur ${total}`,
  } : carouselLabels);
  const items = $derived([
    { id: "azure", label: fr("Bloc bleu", "Blue block"), image: { src: azure, alt: fr("Bloc bleu", "Blue block") } },
    { id: "sage", label: fr("Cylindre vert", "Green cylinder"), image: { src: sage, alt: fr("Cylindre vert", "Green cylinder") } },
    { id: "clay", label: fr("Pyramide terre cuite", "Terracotta pyramid"), image: { src: clay, alt: fr("Pyramide terre cuite", "Terracotta pyramid") } },
  ]);
  let stageAvailable = $state(true);
  let attempt = $state(0);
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
    <button type="button" onclick={() => { attempt += 1; }}>
      {fr("Relancer le chargement", "Replay loading")}
    </button>
    {#key attempt}
      <h3>{fr("Image pendant le chargement", "Image while loading")}</h3>
      <LoadingDemo {items} {labels} {stageAvailable} waiting="image" label={fr("Aperçu avec image", "Image preview")} />
      <h3>{fr("Maintien de l’objet précédent", "Hold the outgoing model")}</h3>
      <LoadingDemo {items} {labels} {stageAvailable} waiting="hold" label={fr("Aperçu avec maintien", "Hold preview")} />
    {/key}
    <p>{fr(
      "Chaque chargement simulé prend 2,6 secondes. En mode maintien, le point actif et l’annonce avancent après une seconde même si l’objet précédent reste affiché.",
      "Each simulated load takes 2.6 seconds. In hold mode, the active dot and announcement advance after one second while the outgoing model stays visible."
    )}</p>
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
      <li>Vue · <code>Carousel</code> · <code>#background</code>, <code>#details</code>, <code>#item</code>, <code>@preview</code>, <code>@load-order</code>, <code>@stage</code></li>
      <li>Angular · <code>st-carousel</code> · <code>background</code>, <code>details</code>, <code>item.content</code>, <code>onPreview</code></li>
    </ul>
    <p>{fr(
      "Gardez la caméra fixe. Animez les objets et mélangez les couleurs de la scène à partir de preview.position. En boucle, cette position peut dépasser les bornes de la liste. Gardez les identifiants des objets stables pour préserver la pose de l’objet sortant quand la liste change. Déclenchez les effets de sélection sur l’index stabilisé quand preview.moving devient false. Laissez les effets en cours se terminer sur leur objet.",
      "Keep the camera fixed. Position objects and blend scene colours from preview.position. In a loop, that position can extend beyond the list bounds. Keep item IDs stable so the outgoing object keeps its pose when the list changes. Trigger selection effects on the settled index when preview.moving becomes false. Let effects in progress finish on their object."
    )}</p>
    <p>{fr(
      "Indiquez readiness (pending, ready ou failed) pour chaque objet chargé à la demande. Utilisez onLoadOrder pour prioriser la destination, le voisin dans le sens du déplacement, puis l’autre voisin. Dans la scène, utilisez onStage pour afficher le modèle autorisé.",
      "Set readiness (pending, ready, or failed) for each model loaded on demand. Use onLoadOrder to prioritize the destination, the neighbour in the direction of travel, then the other neighbour. In the stage, use onStage to draw the authorized model."
    )}</p>
    <p>{fr(
      "Capturez chaque image à la compilation avec le modèle complet, la pose de repos, le même cadrage et le même éclairage. waiting=\"image\" fond l’image sur le modèle à l’arrêt en 200 ms, sans fondu en mouvement réduit. En cas d’échec, l’image reste visible. Avec waiting=\"hold\" ou sans image, l’objet sortant reste visible et holdDelay fixe le délai d’annonce (1 000 ms par défaut).",
      "Capture each still at build time using the full model, its rest pose, and the same framing and light. waiting=\"image\" fades from the still to the model at rest over 200 ms, with an instant reveal under reduced motion. On failure the still remains. With waiting=\"hold\" or a missing still, the outgoing model stays visible and holdDelay sets the announcement delay (1,000 ms by default)."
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

</style>
