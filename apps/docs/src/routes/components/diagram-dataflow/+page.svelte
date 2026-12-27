<script lang="ts">
  import { DiagramSceneFigure } from "@sentropic/design-system-svelte";
  import type { DiagramSceneFigureProps } from "@sentropic/design-system-svelte";
  import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
  import SceneEventLog from "$lib/diagram-scenes/SceneEventLog.svelte";
  import { emptyScenePresentation } from "$lib/diagram-scenes/scenePresentation";
  import { sceneLabels } from "$lib/diagram-scenes/sceneLabels";
  import { sceneControls } from "$lib/diagram-scenes/sceneControls.svelte";
  import { dataflowDocument, dataflowNodes, dataflowNodeLabels, dataflowStageTitles } from "$lib/diagram-scenes/dataflowScene";
  import dataflowLegendLabels from "$lib/diagram-scenes/dataflow-legend-labels.json";

  const registry = m3ProfileRegistry as DiagramSceneFigureProps["registry"];
  const bindings = shippedExecutorBindings as DiagramSceneFigureProps["bindings"];
  // `dataflow@1` paints its own typed nodes: the empty presentation leaves the
  // profile's notation in charge.
  const presentation = emptyScenePresentation;

  // This scene keeps its published legend wording.
  const legendLabels = dataflowLegendLabels.fr;
  const scene = sceneControls();
</script>

<svelte:head>
  <title>Flux de données — scène d'étapes (dataflow@1)</title>
</svelte:head>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">Diagramme · Flux de données</p>
    <div class="docs-hero-title">
      <h1>Flux de données (dataflow@1)</h1>
      <span class="docs-badge">Documenté</span>
    </div>
    <p>
      La famille flux de données : des bandes d'étape, des nœuds typés (source, stockage,
      transformation, document, restitution), des flux étiquetés avec leur nature —
      continu, batch, référence — et une légende d'auteur. La scène montrée est une chaîne
      de diffusion inventée en deux étapes ; aucun contenu client.
    </p>
  </section>

  <section class="docs-section">
    <h2>Exemple</h2>
    <p>
      Deux bandes ({dataflowStageTitles.join(", ")}), cinq nœuds, quatre flux dont un
      aller-retour de référence. La famille numérote elle-même les étapes, dans l'ordre de
      lecture ; la légende d'auteur, en bas de la scène, donne la variante de chaque nœud.
    </p>
    <div class="sceneControls">
      <button type="button" class="sceneButton" onclick={() => (scene.collapsed = dataflowNodes)}>
        Tout replier
      </button>
      <button type="button" class="sceneButton" onclick={() => (scene.collapsed = [])}>
        Tout déplier
      </button>
    </div>
    <div class="sceneFrame" class:sceneFrame--phone={scene.phone}>
      <DiagramSceneFigure
        document={dataflowDocument}
        {registry}
        {bindings}
        {presentation}
        labels={sceneLabels}
        collapsed={scene.collapsed}
        legend={scene.legend}
        {legendLabels}
        title="Chaîne de diffusion"
        label="Scène de flux de données : une chaîne de diffusion en deux étapes"
        foldPresets={[dataflowNodes, []]}
        onFoldChange={scene.onFoldChange}
        onSelect={scene.onSelect}
        onLayout={scene.onLayout}
        onCameraChange={scene.onCameraChange}
      />
    </div>
  </section>

  <section class="docs-section" id="interactions">
    <h2>Interactions</h2>
    <p>
      Tout ce que la scène sait faire aujourd'hui fonctionne ici, en direct. Le journal
      montre les événements émis par la figure.
    </p>

    <h3>Replier et déplier un nœud</h3>
    <p>
      Les bandes restent en place ; les nœuds se replient un par un. Cliquez le bouton
      « Replier » d'un nœud, ou atteignez-le au clavier puis <kbd>Entrée</kbd> /
      <kbd>Espace</kbd> : la scène se re-dispose et le sens des flux est conservé.
    </p>

    <h3>Lire les étapes numérotées</h3>
    <p>
      La famille numérote les nœuds dans l'ordre de lecture des bandes, et chaque flux
      porte son étiquette et sa nature. Rien à piloter ici — la numérotation fait partie du
      rendu, pas d'un scénario <code>flow-step</code> : le profil
      <code>dataflow@1</code> ne déclare pas ces types et le document ne peut pas les
      recevoir. La page Processus montre le même rendu sur une chaîne pas à pas.
    </p>
    <p>
      Nœuds de la scène :
      {#each Object.values(dataflowNodeLabels) as label, index (label)}
        {index === 0 ? "" : " → "}{label}
      {/each}
    </p>

    <h3>Sélectionner un nœud</h3>
    <p>Cliquez un nœud ou une bande : la scène émet <code>onSelect(&#123; entityId &#125;)</code>.</p>
    <p class="sceneStatus" data-scene-selection>
      {#if scene.selected}
        <strong>payload onSelect :</strong> <code>&#123; entityId: "{scene.selected}" &#125;</code>
      {:else}
        <span class="sceneStatus-hint">Aucune sélection — cliquez un nœud.</span>
      {/if}
    </p>

    <h3>Zoomer, panoramiquer, ajuster</h3>
    <p>
      « Zoom arrière », « Zoom avant », « Ajuster », « Tout voir » et « Plein écran » sont
      les contrôles de la scène ; <kbd>Ctrl</kbd> + molette et le pincement zooment, le
      cadre défile quand la scène déborde. Lecture courante :
      <code data-scene-camera>{scene.camera === null ? "—" : `${scene.camera.readout} %`}</code>.
    </p>

    <h3>Légende des liens</h3>
    <p>
      La scène porte sa propre légende d'auteur, peinte avec elle (variante des nœuds).
      Cette commande ajoute la légende automatique des liens, qui est une prop : les
      quatre flux n'ont pas la même nature.
    </p>
    <p>
      <button type="button" class="sceneButton" onclick={scene.toggleLegend} aria-label={scene.legend === "right" ? "Cacher la légende" : undefined}>
        {scene.legend === "right" ? "Cacher" : "Voir la légende"}
      </button>
    </p>

    <h3>Mode étroit (téléphone)</h3>
    <p>
      Sous 480 px de cadre, la scène passe en portrait : nœuds étroits, zoom au plancher
      de lisibilité, défilement dans le cadre.
      <button type="button" class="sceneButton" onclick={scene.togglePhone}>
        {scene.phone ? "Mode bureau" : "Mode téléphone"}
      </button>
    </p>

    <SceneEventLog entries={scene.log.entries} />

    <h3>Édition</h3>
    <p>
      <strong>Prévu</strong> — ajouter un nœud, retirer un flux, changer une bande ou
      renommer n'existe pas encore : rien ici ne le simule. Les commandes
      transactionnelles et leur inverse logique sont spécifiées dans
      <a href="https://github.com/rhanka/sent-tech-design-system/blob/main/packages/diagram-core/src/commands.ts">packages/diagram-core/src/commands.ts</a>.
    </p>
  </section>

  <section class="docs-section">
    <h2>Portée de la page</h2>
    <p>
      Le document est écrit avec le profil <code>dataflow@1</code> : une bande est une
      entité, un nœud une entité typée qui dit sa bande, et un flux une relation portant
      son étiquette et sa nature. Le document valide tel quel.
    </p>
    <p>
      <code>dataflow@1</code> pose ses étages en bandes transverses : boîtes à variante
      (source, store, transform, document, sink), flux étiquetés, numérotation peinte par
      le profil et légende d'auteur. Les notations ArchiMate et ERD ne s'appliquent pas
      ici, et cette page n'en simule aucune.
    </p>
  </section>

  <section class="docs-section">
    <h2>Accessibilité</h2>
    <ul class="sceneA11y">
      <li>Chaque nœud expose un bouton de repli nommé, avec <code>aria-expanded</code> à jour.</li>
      <li>Les nœuds et les bandes sont des <code>role="group"</code> nommés et s'activent au clic.</li>
      <li>La caméra est un groupe de contrôles nommé, la lecture du zoom est annoncée.</li>
      <li>La légende d'auteur est du texte rendu, donc lue dans l'ordre du document.</li>
      <li>Aucun texte ni couleur littérale dans la scène : tout vient des jetons du thème, clair comme sombre.</li>
      <li>Sous <code>prefers-reduced-motion: reduce</code>, le repli applique la nouvelle géométrie sans transition.</li>
    </ul>
  </section>
</div>
