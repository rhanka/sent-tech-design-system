<script lang="ts">
  import { DiagramSceneFigure } from "@sentropic/design-system-svelte";
  import type { DiagramSceneFigureProps } from "@sentropic/design-system-svelte";
  import type { StepChange } from "@sentropic/diagram-canvas/flowModel";
  import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
  import SceneEventLog from "$lib/diagram-scenes/SceneEventLog.svelte";
  import { emptySceneEventLog, logScenario, logStep } from "$lib/diagram-scenes/eventLog";
  import { sceneLabels } from "$lib/diagram-scenes/sceneLabels";
  import { sceneControls } from "$lib/diagram-scenes/sceneControls.svelte";
  import {
    archimateDocument,
    archimateGroupings,
    archimatePresentation,
    archimateScenarioId,
    archimateScenarioLabel,
    archimateScenarioSteps
  } from "$lib/diagram-scenes/archimateScene";

  const registry = m3ProfileRegistry as DiagramSceneFigureProps["registry"];
  const bindings = shippedExecutorBindings as DiagramSceneFigureProps["bindings"];

  const SCENARIO = archimateScenarioId;
  const SCENARIO_LABEL = archimateScenarioLabel;
  const GROUPINGS = archimateGroupings.join(", ");

  // The page owns everything the figure does not; the controller owns the rest.
  const scene = sceneControls({ collapsed: archimateGroupings });
  // Controlled flow: the page owns the scenario filter and the active step.
  let scenario = $state<string | null>(SCENARIO);
  let activeStep = $state<string | null>(null);
  let flowLog = $state(emptySceneEventLog);

  const stepOrdinal = $derived(activeStep === null ? -1 : archimateScenarioSteps.indexOf(activeStep));

  function onStepChange(change: StepChange | null) {
    activeStep = change === null ? null : change.relation;
    flowLog = logStep(flowLog, change === null ? null : {
      step: String(change.ordinal + 1),
      ordinal: change.ordinal,
      scenario: change.scenario,
      scenarioLabel: SCENARIO_LABEL
    });
  }

  function onScenarioChange(next: string | null) {
    scenario = next;
    if (next === null) activeStep = null;
    flowLog = logScenario(flowLog, next, next === null ? "" : SCENARIO_LABEL);
  }
</script>

<svelte:head>
  <title>ArchiMate — scène de couches (archimate@2)</title>
</svelte:head>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">Diagramme · ArchiMate</p>
    <div class="docs-hero-title">
      <h1>ArchiMate (archimate@2)</h1>
      <span class="docs-badge">Documenté</span>
    </div>
    <p>
      La famille ArchiMate d'ordre 2 : des groupements pliables qui tiennent les éléments
      d'une couche, et des cartes d'élément. Le profil valide le document contre la matrice
      ArchiMate 3.2 — chaque type d'élément n'accepte que les relations qu'elle déclare. La
      scène montrée est un traitement de demande inventé, en deux groupements (Métier,
      Applicatif) ; aucun contenu client.
    </p>
  </section>

  <section class="docs-section">
    <h2>Exemple</h2>
    <p>
      Deux groupements, huit éléments, dix relations nommées. Les groupements sont des
      conteneurs : repliés, leurs éléments disparaissent et le schéma se re-dispose. Les
      éléments portent leur nom et leur couche en sur-titre. Une demande traverse trois
      éléments du groupement Métier : voir « Parcourir un scénario numéroté ».
    </p>
    <div class="sceneControls">
      <label class="sceneControl">
        <span>Scénario montré</span>
        <select
          value={scenario ?? "all"}
          onchange={(event) => onScenarioChange(event.currentTarget.value === "all" ? null : event.currentTarget.value)}
        >
          <option value="all">Tous les scénarios</option>
          <option value={SCENARIO}>{SCENARIO_LABEL}</option>
        </select>
      </label>
      <button type="button" class="sceneButton" onclick={() => (scene.collapsed = archimateGroupings)}>
        Tout replier
      </button>
      <button type="button" class="sceneButton" onclick={() => (scene.collapsed = [])}>
        Tout déplier
      </button>
    </div>
    <div class="sceneFrame" class:sceneFrame--phone={scene.phone}>
      <DiagramSceneFigure
        document={archimateDocument}
        presentation={archimatePresentation}
        {registry}
        {bindings}
        labels={sceneLabels}
        collapsed={scene.collapsed}
        legend={scene.legend}
        {scenario}
        {activeStep}
        title="Traitement d'une demande"
        label="Scène ArchiMate : un traitement de demande en deux groupements"
        foldPresets={[archimateGroupings, []]}
        onFoldChange={scene.onFoldChange}
        onSelect={scene.onSelect}
        onLayout={scene.onLayout}
        onCameraChange={scene.onCameraChange}
        {onStepChange}
        {onScenarioChange}
      />
    </div>
  </section>

  <section class="docs-section" id="interactions">
    <h2>Interactions</h2>
    <p>
      Tout ce que la scène sait faire aujourd'hui fonctionne ici, en direct. Le journal
      montre les événements émis par la figure.
    </p>

    <h3>Replier et déplier un groupement</h3>
    <p>
      Les deux groupements s'ouvrent à l'ouverture de la page. Cliquez le bouton « Replier »
      d'un groupement, ou atteignez-le au clavier puis <kbd>Entrée</kbd> / <kbd>Espace</kbd> :
      il se replie en un bandeau de titre et la scène se re-dispose entièrement. Les deux
      commandes ci-dessus rappellent chaque état.
    </p>

    <h3>Parcourir un scénario numéroté</h3>
    <p>
      Dépliez le groupement <strong>Métier</strong> : trois de ses cartes numérotent le
      scénario <strong>{SCENARIO_LABEL}</strong>. Chaque étape est une relation
      <code>flow-step</code> entre deux de ces cartes. « Étape suivante » / « Étape
      précédente » avancent pas à pas, le badge de l'étape prend le focus, le dernier pas
      renvoie au premier. Chaque pas émet <code>onStepChange</code>, chaque filtre émet
      <code>onScenarioChange</code>, et quitter le scénario émet <code>null</code>.
    </p>
    <p class="sceneStatus" data-scene-step>
      {#if activeStep === null || stepOrdinal < 0}
        <span class="sceneStatus-hint">Aucune étape active — cliquez « Étape suivante ».</span>
      {:else}
        <strong>onStepChange :</strong>
        <code>&#123; relation: "{activeStep}", ordinal: {stepOrdinal} &#125;</code>
      {/if}
    </p>

    <h3>Sélectionner un élément</h3>
    <p>Cliquez une carte ou un groupement : la scène émet <code>onSelect(&#123; entityId &#125;)</code>.</p>
    <p class="sceneStatus" data-scene-selection>
      {#if scene.selected}
        <strong>payload onSelect :</strong> <code>&#123; entityId: "{scene.selected}" &#125;</code>
      {:else}
        <span class="sceneStatus-hint">Aucune sélection — cliquez une carte.</span>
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
      prop. Les dix relations ont des styles voisins, d'où son intérêt.
    </p>
    <p>
      <button type="button" class="sceneButton" onclick={scene.toggleLegend} aria-label={scene.legend === "right" ? "Cacher la légende" : undefined}>
        {scene.legend === "right" ? "Cacher" : "Voir la légende"}
      </button>
    </p>

    <h3>Mode étroit (téléphone)</h3>
    <p>
      Sous 480 px de cadre, la scène passe en portrait : cartes étroites, zoom au plancher
      de lisibilité, défilement dans le cadre.
      <button type="button" class="sceneButton" onclick={scene.togglePhone}>
        {scene.phone ? "Mode bureau" : "Mode téléphone"}
      </button>
    </p>

    <SceneEventLog entries={[...flowLog.entries, ...scene.log.entries].slice(-8)} />

    <h3>Édition</h3>
    <p>
      <strong>Prévu</strong> — déplacer, ajouter, connecter ou renommer un élément n'existe
      pas encore : rien ici ne le simule. Les commandes transactionnelles et leur inverse
      logique sont spécifiées dans
      <a href="https://github.com/rhanka/sent-tech-design-system/blob/main/packages/diagram-core/src/commands.ts">packages/diagram-core/src/commands.ts</a>.
    </p>
  </section>

  <section class="docs-section">
    <h2>Portée de la page</h2>
    <p>
      Une entité ArchiMate ne porte aucune boîte en propre : la figure ne peint un nœud que
      là où la vue dit comment. La présentation de cette page
      (<code>apps/docs/src/lib/diagram-scenes/archimateScene.ts</code>) déclare donc les
      groupements comme conteneurs ({GROUPINGS}) et les huit éléments comme cartes, titrées
      par leur nom et sur-titrées par leur couche.
    </p>
    <p>
      La notation ArchiMate elle-même — pictogrammes de type, marques de relation
      normalisées, cadre de groupement à onglet — n'est pas encore peinte par la figure :
      les éléments apparaissent comme des cartes, les liens comme des connecteurs simples.
      La table des marques existe dans
      <code>packages/diagram-canvas/src/presentation/archimate.ts</code> et n'est pas
      branchée sur le modèle de scène. Cette page ne la simule pas.
    </p>
    <p>
      Les tuplets sont restreints à ce que la matrice <code>archimate-3.2</code> autorise,
      et le profil valide le document tel quel. Les types de scénario numéroté
      (<code>flow-step</code>, <code>flow-scenario</code>) sont déclarés par
      <code>withFlowTypes</code>, la même passe que le moteur exécute.
    </p>
  </section>

  <section class="docs-section">
    <h2>Accessibilité</h2>
    <ul class="sceneA11y">
      <li>Chaque groupement expose un bouton de repli nommé, avec <code>aria-expanded</code> à jour.</li>
      <li>Les cartes et les groupements sont des <code>role="group"</code> nommés et s'activent au clic.</li>
      <li>La caméra est un groupe de contrôles nommé, la lecture du zoom est annoncée.</li>
      <li>La navigation de scénario est un groupe nommé : « Étape précédente », « Étape suivante », une description annoncée à chaque pas, et un sélecteur de scénario étiqueté qui appartient à la page.</li>
      <li>Aucun texte ni couleur littérale dans la scène : tout vient des jetons du thème, clair comme sombre.</li>
      <li>Sous <code>prefers-reduced-motion: reduce</code>, le repli applique la nouvelle géométrie sans transition.</li>
    </ul>
  </section>
</div>
