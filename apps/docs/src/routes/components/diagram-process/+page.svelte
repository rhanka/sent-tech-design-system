<script lang="ts">
  import { DiagramSceneFigure } from "@sentropic/design-system-svelte";
  import type { DiagramSceneFigureProps } from "@sentropic/design-system-svelte";
  import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
  import SceneEventLog from "$lib/diagram-scenes/SceneEventLog.svelte";
  import { emptyScenePresentation } from "$lib/diagram-scenes/scenePresentation";
  import { sceneLabels } from "$lib/diagram-scenes/sceneLabels";
  import { sceneControls } from "$lib/diagram-scenes/sceneControls.svelte";
  import { processDocument, processLaneTitles, processStepLabels, processSteps } from "$lib/diagram-scenes/processScene";

  const registry = m3ProfileRegistry as DiagramSceneFigureProps["registry"];
  const bindings = shippedExecutorBindings as DiagramSceneFigureProps["bindings"];
  // `process@1` paints its own boxes: an empty presentation leaves the
  // profile's notation in charge, and the page authors no card.
  const presentation = emptyScenePresentation;

  const scene = sceneControls();
</script>

<svelte:head>
  <title>Processus — scène de flux de travail (process@1)</title>
</svelte:head>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">Diagramme · Processus</p>
    <div class="docs-hero-title">
      <h1>Processus (process@1)</h1>
      <span class="docs-badge">Documenté</span>
    </div>
    <p>
      La famille processus : des couloirs qui portent leurs étapes, des boîtes à variante
      (début, tâche, décision, fin), une catégorie qui colore la boîte, un rôle par étape
      et une légende d'auteur. La scène montrée est un traitement de demande inventé en
      trois couloirs et six étapes ; aucun contenu client.
    </p>
  </section>

  <section class="docs-section">
    <h2>Exemple</h2>
    <p>
      Trois couloirs ({processLaneTitles.join(", ")}), six étapes, six transitions dont un
      aller-retour sur la décision. Les numéros d'étape sont peints par la famille
      elle-même, dans l'ordre de parcours ; la légende d'auteur, en bas de la scène, donne
      la variante et la catégorie de chaque boîte.
    </p>
    <div class="sceneControls">
      <button type="button" class="sceneButton" onclick={() => (scene.collapsed = processSteps)}>
        Tout replier
      </button>
      <button type="button" class="sceneButton" onclick={() => (scene.collapsed = [])}>
        Tout déplier
      </button>
    </div>
    <div class="sceneFrame" class:sceneFrame--phone={scene.phone}>
      <DiagramSceneFigure
        document={processDocument}
        {registry}
        {bindings}
        {presentation}
        labels={sceneLabels}
        collapsed={scene.collapsed}
        legend={scene.legend}
        title="Traitement d'une demande"
        label="Scène de processus : un traitement de demande en trois couloirs"
        foldPresets={[processSteps, []]}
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

    <h3>Replier et déplier une étape</h3>
    <p>
      Les couloirs restent en place ; les étapes se replient une par une. Cliquez le bouton
      « Replier » d'une boîte, ou atteignez-le au clavier puis <kbd>Entrée</kbd> /
      <kbd>Espace</kbd> : la scène se re-dispose et le parcours garde son ordre.
    </p>

    <h3>Lire les étapes numérotées</h3>
    <p>
      La famille numérote elle-même les étapes du parcours : chaque boîte peinte porte son
      badge, et une décision qui se dédouble reçoit <code>2a</code>, <code>2b</code>. Rien
      à piloter ici — le numéro fait partie du rendu, pas d'un scénario
      <code>flow-step</code> : le profil <code>process@1</code> ne déclare pas ces types et
      le document ne peut pas les recevoir.
    </p>
    <p>
      Ordre de parcours de la scène :
      {#each Object.values(processStepLabels) as label, index (label)}
        {index === 0 ? "" : " → "}{label}
      {/each}
    </p>

    <h3>Sélectionner une étape</h3>
    <p>Cliquez une boîte ou un couloir : la scène émet <code>onSelect(&#123; entityId &#125;)</code>.</p>
    <p class="sceneStatus" data-scene-selection>
      {#if scene.selected}
        <strong>payload onSelect :</strong> <code>&#123; entityId: "{scene.selected}" &#125;</code>
      {:else}
        <span class="sceneStatus-hint">Aucune sélection — cliquez une boîte.</span>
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
      La scène porte sa propre légende d'auteur, peinte avec elle (variante et catégorie
      des boîtes). Cette commande ajoute la légende automatique des liens, qui est une
      prop : les six transitions n'ont pas toutes le même style.
    </p>
    <p>
      <button type="button" class="sceneButton" onclick={scene.toggleLegend}>
        Légende : {scene.legend === "right" ? "masquer" : "afficher"}
      </button>
    </p>

    <h3>Mode étroit (téléphone)</h3>
    <p>
      Sous 480 px de cadre, la scène passe en portrait : boîtes étroites, zoom au plancher
      de lisibilité, défilement dans le cadre.
      <button type="button" class="sceneButton" onclick={scene.togglePhone}>
        {scene.phone ? "Revenir à la largeur bureau" : "Simuler un cadre de téléphone"}
      </button>
    </p>

    <SceneEventLog entries={scene.log.entries} />

    <h3>Édition</h3>
    <p>
      <strong>Prévu</strong> — ajouter une étape, déplacer une transition, changer un
      couloir ou renommer n'existe pas encore : rien ici ne le simule. Les commandes
      transactionnelles et leur inverse logique sont spécifiées dans
      <a href="https://github.com/rhanka/sent-tech-design-system/blob/main/packages/diagram-core/src/commands.ts">packages/diagram-core/src/commands.ts</a>.
    </p>
  </section>

  <section class="docs-section">
    <h2>Portée de la page</h2>
    <p>
      Le document est écrit avec le profil <code>process@1</code> : un couloir est une
      entité <code>lane</code>, une étape une entité <code>step</code> portant sa variante
      et sa catégorie, et l'appartenance d'une étape à son couloir une relation
      <code>inLane</code>. Les transitions sont des relations <code>transition</code>. Le
      document valide tel quel.
    </p>
    <p>
      La numérotation est celle de la disposition, pas d'un scénario : elle suit le
      parcours des transitions. Les notations ArchiMate et ERD ne s'appliquent pas ici, et
      cette page n'en simule aucune.
    </p>
  </section>

  <section class="docs-section">
    <h2>Accessibilité</h2>
    <ul class="sceneA11y">
      <li>Chaque boîte expose un bouton de repli nommé, avec <code>aria-expanded</code> à jour.</li>
      <li>Les boîtes et les couloirs sont des <code>role="group"</code> nommés et s'activent au clic.</li>
      <li>La caméra est un groupe de contrôles nommé, la lecture du zoom est annoncée.</li>
      <li>La légende d'auteur est du texte rendu, donc lue dans l'ordre du document.</li>
      <li>Aucun texte ni couleur littérale dans la scène : tout vient des jetons du thème, clair comme sombre.</li>
      <li>Sous <code>prefers-reduced-motion: reduce</code>, le repli applique la nouvelle géométrie sans transition.</li>
    </ul>
  </section>
</div>
