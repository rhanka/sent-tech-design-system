<script lang="ts">
  import { DiagramSceneFigure } from "@sentropic/design-system-svelte";
  import type { DiagramSceneFigureProps } from "@sentropic/design-system-svelte";
  import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
  import SceneEventLog from "$lib/diagram-scenes/SceneEventLog.svelte";
  import { emptyScenePresentation } from "$lib/diagram-scenes/scenePresentation";
  import { sceneLabels } from "$lib/diagram-scenes/sceneLabels";
  import { sceneControls } from "$lib/diagram-scenes/sceneControls.svelte";
  import { erdDocument, erdRelationshipLabels, erdTables } from "$lib/diagram-scenes/erdScene";

  const registry = m3ProfileRegistry as DiagramSceneFigureProps["registry"];
  const bindings = shippedExecutorBindings as DiagramSceneFigureProps["bindings"];
  // `erd@1` paints its own square tables and key chips: the empty presentation
  // leaves the ERD card renderer in charge.
  const presentation = emptyScenePresentation;

  const scene = sceneControls();
</script>

<svelte:head>
  <title>Entité-relation — scène de schéma (erd@1)</title>
</svelte:head>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">Diagramme · Entité-relation</p>
    <div class="docs-hero-title">
      <h1>Entité-relation (erd@1)</h1>
      <span class="docs-badge">Documenté</span>
    </div>
    <p>
      La famille entité-relation : des tables à angles droits, un filet d'accent plein à
      gauche, une bande d'en-tête et une règle, des colonnes zébrées, des pastilles de clé
      et des cardinalités en patte d'oie. La scène montrée est un schéma de commande
      inventé — client, commande, ligne de commande, produit — sans aucun contenu client.
    </p>
  </section>

  <section class="docs-section">
    <h2>Exemple</h2>
    <p>
      Quatre tables, dix-huit colonnes, trois relations nommées avec leur cardinalité et
      leur rôle de chaque côté. Les tables s'ouvrent à l'ouverture de la page ; repliées,
      elles se réduisent à leur bandeau d'en-tête et la scène se re-dispose.
    </p>
    <div class="sceneControls">
      <button type="button" class="sceneButton" onclick={() => (scene.collapsed = erdTables)}>
        Tout replier
      </button>
      <button type="button" class="sceneButton" onclick={() => (scene.collapsed = [])}>
        Tout déplier
      </button>
    </div>
    <div class="sceneFrame" class:sceneFrame--phone={scene.phone}>
      <DiagramSceneFigure
        document={erdDocument}
        {registry}
        {bindings}
        {presentation}
        labels={sceneLabels}
        collapsed={scene.collapsed}
        legend={scene.legend}
        title="Schéma de commande"
        label="Scène entité-relation : un schéma de commande en quatre tables"
        foldPresets={[erdTables, []]}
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

    <h3>Replier et déplier une table</h3>
    <p>
      Cliquez le bouton « Replier » du bandeau d'une table, ou atteignez-le au clavier puis
      <kbd>Entrée</kbd> / <kbd>Espace</kbd>. La table se réduit à son en-tête : les
      colonnes et le filet d'accent passent à la hauteur du bandeau, et le schéma se
      re-dispose autour.
    </p>

    <h3>Sélectionner une table</h3>
    <p>Cliquez une table : la scène émet <code>onSelect(&#123; entityId &#125;)</code>.</p>
    <p class="sceneStatus" data-scene-selection>
      {#if scene.selected}
        <strong>payload onSelect :</strong> <code>&#123; entityId: "{scene.selected}" &#125;</code>
      {:else}
        <span class="sceneStatus-hint">Aucune sélection — cliquez une table.</span>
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
      Cette scène n'a aucune légende d'auteur ; la légende automatique des liens est une
      prop. Les trois relations portent déjà leur cardinalité et leur rôle dans la scène,
      d'où son peu d'intérêt ici — la commande reste branchée.
    </p>
    <p>
      <button type="button" class="sceneButton" onclick={scene.toggleLegend} aria-label={scene.legend === "right" ? "Cacher la légende" : undefined}>
        {scene.legend === "right" ? "Cacher" : "Voir la légende"}
      </button>
    </p>

    <h3>Mode étroit (téléphone)</h3>
    <p>
      Sous 480 px de cadre, la scène passe en portrait : tables étroites, zoom au plancher
      de lisibilité, défilement dans le cadre.
      <button type="button" class="sceneButton" onclick={scene.togglePhone}>
        {scene.phone ? "Mode bureau" : "Mode téléphone"}
      </button>
    </p>

    <SceneEventLog entries={scene.log.entries} />

    <h3>Édition</h3>
    <p>
      <strong>Prévu</strong> — ajouter une colonne, changer une clé, connecter deux tables
      ou renommer n'existe pas encore : rien ici ne le simule. Les commandes
      transactionnelles et leur inverse logique sont spécifiées dans
      <a href="https://github.com/rhanka/sent-tech-design-system/blob/main/packages/diagram-core/src/commands.ts">packages/diagram-core/src/commands.ts</a>.
    </p>
  </section>

  <section class="docs-section">
    <h2>Portée de la page</h2>
    <p>
      Le schéma est écrit avec le profil <code>erd@1</code> : une table est une entité,
      une colonne est un port nommé, et une relation relie deux colonnes — pas deux
      tables. Les cardinalités et les rôles sont donc lus sur les extrémités que la
      relation déclare. Le document valide tel quel.
    </p>
    <p>
      Aucun scénario numéroté n'est montré ici : le profil <code>erd@1</code> ne déclare ni
      <code>flow-step</code> ni <code>flow-scenario</code>, et le document ne peut pas les
      recevoir. La numérotation des étapes se voit sur les pages ArchiMate et Architecture.
    </p>
    <p>
      Relations de la scène :
      {#each Object.entries(erdRelationshipLabels) as [id, label], index (id)}
        {index === 0 ? "" : " · "}<code>{id.slice("relation:".length)}</code> ({label})
      {/each}
    </p>
  </section>

  <section class="docs-section">
    <h2>Accessibilité</h2>
    <ul class="sceneA11y">
      <li>Chaque table expose un bouton de repli nommé, avec <code>aria-expanded</code> à jour.</li>
      <li>Les tables sont des <code>role="group"</code> nommés et s'activent au clic.</li>
      <li>La caméra est un groupe de contrôles nommé, la lecture du zoom est annoncée.</li>
      <li>Aucun texte ni couleur littérale dans la scène : tout vient des jetons du thème, clair comme sombre.</li>
      <li>Sous <code>prefers-reduced-motion: reduce</code>, le repli applique la nouvelle géométrie sans transition.</li>
    </ul>
  </section>
</div>
