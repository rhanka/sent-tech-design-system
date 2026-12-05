<script lang="ts">
  import { DiagramSceneFigure } from "@sentropic/design-system-svelte";
  import type { DiagramSceneCamera, DiagramSceneFigureProps } from "@sentropic/design-system-svelte";
  import type { LayoutResult } from "@sentropic/diagram-canvas";
  import type { StepChange } from "@sentropic/diagram-canvas/flowModel";
  import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
  import type { OccurrenceRef } from "@sentropic/diagram-core";
  import SceneEventLog from "$lib/diagram-scenes/SceneEventLog.svelte";
  import { emptySceneEventLog, logFold, logLayout, logNote, logScenario, logSelect, logStep } from "$lib/diagram-scenes/eventLog";
  import {
    governanceContainers,
    governanceDepthParityStart,
    governanceFlowDocument,
    governancePresentation
  } from "$lib/diagram-scenes/governance";
  import {
    governanceScenarioId,
    governanceScenarioLabels,
    governanceScenarioSteps,
    governanceScenarios,
    governanceSteps
  } from "$lib/diagram-scenes/governanceFlows";

  const registry = m3ProfileRegistry as DiagramSceneFigureProps["registry"];
  const bindings = shippedExecutorBindings as DiagramSceneFigureProps["bindings"];

  /** The scenario the page mounts; the figure reports every filter change. */
  const SCENARIO = governanceScenarioId;
  const SCENARIO_LABEL = governanceScenarioLabels[SCENARIO] ?? SCENARIO;
  const SCENARIO_STEPS: readonly string[] = governanceScenarioSteps[SCENARIO] ?? [];

  // The figure's flow labels are English by default; this page speaks French.
  const LABELS: Partial<DiagramSceneFigureProps["labels"]> = {
    navigator: "Navigation du scénario",
    step: "Étape",
    scenario: "Scénario",
    previous: "Étape précédente",
    next: "Étape suivante",
    allScenarios: "Tous les scénarios"
  };

  // Controlled fold: the page owns the collapsed set, the figure reports each change.
  let collapsed = $state<readonly OccurrenceRef[]>(governanceContainers);
  let log = $state(emptySceneEventLog);
  let selected = $state<string | null>(null);
  let camera = $state<DiagramSceneCamera | null>(null);
  let legend = $state<"right" | "none">("none");
  let phone = $state(false);
  // Controlled flow: the page owns the scenario filter and the active step.
  let scenario = $state<string | null>(SCENARIO);
  let activeStep = $state<string | null>(null);

  /** The step the figure is on, as the page shows it under the scene. */
  const activeStepReading = $derived.by(() => {
    const step = activeStep === null ? undefined : governanceSteps[activeStep];
    if (step === undefined) return null;
    return { label: step.label, ordinal: step.ordinal };
  });

  function onFoldChange(next: readonly OccurrenceRef[], change: { occurrence: OccurrenceRef; collapsed: boolean }) {
    collapsed = next;
    log = logFold(log, change.occurrence, change.collapsed, next.length);
  }

  function onSelect(event: { entityId: string }) {
    selected = event.entityId;
    log = logSelect(log, event.entityId);
  }

  function onLayout(result: LayoutResult) {
    const nodes = result.status === "laid-out" ? Object.keys(result.view.entityOccurrences).length : 0;
    const edges = result.status === "laid-out" ? Object.keys(result.view.relationOccurrences).length : 0;
    log = logLayout(log, result.status, nodes, edges);
  }

  function onStepChange(change: StepChange | null) {
    activeStep = change === null ? null : change.relation;
    const known = change === null ? undefined : governanceSteps[change.relation];
    log = logStep(log, change === null ? null : {
      step: String(change.ordinal + 1),
      ordinal: change.ordinal,
      scenario: change.scenario,
      scenarioLabel: governanceScenarioLabels[change.scenario] ?? SCENARIO_LABEL,
      ...(known === undefined ? {} : { label: known.label })
    });
  }

  function onScenarioChange(next: string | null) {
    scenario = next;
    // Filtering drops a step that belongs to another scenario.
    const steps = next === null ? [] : governanceScenarioSteps[next] ?? [];
    if (!steps.includes(activeStep ?? "")) activeStep = null;
    log = logScenario(log, next, next === null ? "" : governanceScenarioLabels[next] ?? next);
  }

  function togglePhone() {
    phone = !phone;
    log = logNote(log, `mode étroit ${phone ? "activé" : "désactivé"} (cadre ≤ 480 px)`);
  }

  function toggleLegend() {
    legend = legend === "right" ? "none" : "right";
    log = logNote(log, `légende des liens : ${legend === "none" ? "masquée" : "ancrée à droite"}`);
  }
</script>

<svelte:head>
  <title>Architecture — scène de gouvernance (generic@2)</title>
</svelte:head>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">Diagramme · Architecture</p>
    <div class="docs-hero-title">
      <h1>Architecture (generic@2)</h1>
      <span class="docs-badge">Documenté</span>
    </div>
    <p>
      La famille d'architecture générique d'ordre 2 : des conteneurs pliables et des
      cartes de composant complètes (sur-titre, titre, ligne de fonction, filet, pied),
      reliées par des liens r7 — trait plus épais que le bord, coude arrondi, pointe
      pleine, rapport fixe à l'échelle. La scène montrée est la gouvernance de
      l'écosystème Sentropic : h2a, le design system, Engram et le socle. Aucun contenu
      client.
    </p>
  </section>

  <section class="docs-section">
    <h2>Exemple</h2>
    <p>
      Dix conteneurs, vingt-huit cartes feuilles, dix liens nommés, repliés à l'ouverture.
      Les surfaces de zone alternent un niveau sur deux (<code>depthParityStart: 0</code>),
      et chaque conteneur porte son sur-titre de famille, son titre entier et sa ligne de
      description, replié comme déplié. Les cartes d'un conteneur ouvert numérotent trois
      scénarios (socle, savoir, décision) : voir « Parcourir un scénario numéroté ».
    </p>
    <div class="sceneControls">
      <label class="sceneControl">
        <span>Scénario montré</span>
        <select value={scenario ?? "all"} onchange={(event) => onScenarioChange(event.currentTarget.value === "all" ? null : event.currentTarget.value)}>
          <option value="all">Tous les scénarios</option>
          {#each governanceScenarios as entry (entry.id)}
            <option value={entry.id}>{entry.label}</option>
          {/each}
        </select>
      </label>
      <button type="button" class="sceneButton" onclick={() => (collapsed = governanceContainers)}>
        Tout replier
      </button>
    </div>
    <div class="sceneFrame" class:sceneFrame--phone={phone}>
      <DiagramSceneFigure
        document={governanceFlowDocument}
        presentation={governancePresentation}
        {registry}
        {bindings}
        {collapsed}
        {legend}
        {scenario}
        {activeStep}
        labels={LABELS}
        depthParityStart={governanceDepthParityStart}
        title="Gouvernance de l'écosystème"
        label="Scène d'architecture : gouvernance de l'écosystème Sentropic"
        foldPresets={[governanceContainers, []]}
        onFoldChange={onFoldChange}
        {onSelect}
        {onLayout}
        {onStepChange}
        {onScenarioChange}
        onCameraChange={(next) => (camera = next)}
      />
    </div>
  </section>

  <section class="docs-section" id="interactions">
    <h2>Interactions</h2>
    <p>
      Tout ce que la scène sait faire aujourd'hui fonctionne ici, en direct. Le journal
      montre les événements émis par la figure.
    </p>

    <h3>Replier et déplier un conteneur</h3>
    <p>
      Cliquez le bouton « Replier » de n'importe quel conteneur, ou atteignez-le au clavier
      puis <kbd>Entrée</kbd> / <kbd>Espace</kbd>. Le schéma se re-dispose entièrement :
      le zoom est recalé dans la nouvelle plage et chaque boîte rejoint sa nouvelle
      position. Les deux commandes « Tout replier » — au-dessus de la scène et ici —
      rappellent l'état initial :
      <button type="button" class="sceneButton" onclick={() => (collapsed = governanceContainers)}>
        Tout replier
      </button>
    </p>

    <h3>Parcourir un scénario numéroté</h3>
    <p>
      Ouvrez d'abord un conteneur (<strong>Socle</strong>, <strong>Engram</strong> ou
      <strong>Design System</strong>) : un scénario numérote les cartes qu'il tient. Chaque
      étape est une relation <code>flow-step</code> entre deux de ces cartes, et la scène
      les parcourt dans l'ordre. « Étape suivante » / « Étape précédente » avancent pas à
      pas, le badge de l'étape prend le focus, le dernier pas renvoie au premier et la
      description annonce où l'on est. Le scénario que la page contrôle est
      <strong>{SCENARIO_LABEL}</strong> ({SCENARIO_STEPS.length} étapes) ; le sélecteur
      au-dessus de la scène le remplace. Chaque pas émet <code>onStepChange</code>, chaque
      filtre émet <code>onScenarioChange</code>, et quitter le scénario émet <code>null</code>.
    </p>
    <p class="sceneStatus" data-scene-step>
      {#if activeStepReading === null || activeStep === null}
        <span class="sceneStatus-hint">Aucune étape active — ouvrez un conteneur puis cliquez « Étape suivante ».</span>
      {:else}
        <strong>onStepChange :</strong>
        <code>&#123; relation: "{activeStep}", ordinal: {activeStepReading.ordinal} &#125;</code>
        — {activeStepReading.label}
      {/if}
    </p>
    <p>
      Scénarios composés :
      {#each governanceScenarios as entry, index (entry.id)}
        {index === 0 ? "" : " · "}<code>{entry.id.slice("entity:".length)}</code>
        ({entry.steps.length} étapes)
      {/each}
    </p>

    <h3>Sélectionner une entité</h3>
    <p>Cliquez une carte ou une zone : la scène émet <code>onSelect(&#123; entityId &#125;)</code>.</p>
    <p class="sceneStatus" data-scene-selection>
      {#if selected}
        <strong>payload onSelect :</strong> <code>&#123; entityId: "{selected}" &#125;</code>
      {:else}
        <span class="sceneStatus-hint">Aucune sélection — cliquez une carte.</span>
      {/if}
    </p>

    <h3>Zoomer, panoramiquer, ajuster</h3>
    <p>
      « Zoom arrière », « Zoom avant », « Ajuster », « Tout voir » et « Plein écran » sont
      les contrôles de la scène ; <kbd>Ctrl</kbd> + molette et le pincement zooment, le
      cadre défile quand la scène déborde. Lecture courante :
      <code data-scene-camera>{camera === null ? "—" : `${camera.readout} %`}</code>.
    </p>

    <h3>Légende des liens</h3>
    <p>
      Cette scène n'a aucune légende d'auteur ; la légende automatique des liens est une
      prop. Trois liens partagent le même style, d'où son intérêt.
    </p>
    <p><button type="button" class="sceneButton" onclick={toggleLegend}>Légende : {legend === "right" ? "masquer" : "afficher"}</button></p>

    <h3>Mode étroit (téléphone)</h3>
    <p>
      Sous 480 px de cadre, la scène passe en portrait : cartes étroites, zoom au plancher
      de lisibilité, défilement dans le cadre.
      <button type="button" class="sceneButton" onclick={togglePhone}>
        {phone ? "Revenir à la largeur bureau" : "Simuler un cadre de téléphone"}
      </button>
    </p>

    <SceneEventLog entries={log.entries} />

    <h3>Édition</h3>
    <p>
      Déplacer, ajouter, connecter ou renommer une entité n'existe pas encore : rien ici
      ne le simule. Les commandes transactionnelles et leur inverse logique sont
      spécifiées dans
      <a href="https://github.com/rhanka/sent-tech-design-system/blob/main/packages/diagram-core/src/commands.ts">packages/diagram-core/src/commands.ts</a>.
    </p>
  </section>

  <section class="docs-section">
    <h2>Autorisation et limites de la scène</h2>
    <p>
      Deux écarts au fichier source sont assumés, tous visibles : aucune légende d'auteur
      (les deux teintes de catégorie passent par des références directes aux jetons), et
      les conteneurs reçoivent leur description dans le champ <code>subtitle</code>, seul
      emplacement que la figure peint pour une zone. Le reste de la scène est tel quel.
    </p>
    <p>
      Les trois scénarios numérotés ne touchent pas le fichier source : le document de la
      page compose les entités <code>flow-scenario</code> et les relations
      <code>flow-step</code> sur les cartes déjà présentes
      (<code>apps/docs/src/lib/diagram-scenes/governanceFlows.ts</code>). Une étape ne
      traverse donc que des cartes que la scène dessine déjà, à l'intérieur d'un même
      conteneur : la scène ne relie pas deux cartes que le fichier laisse séparées, et
      aucune étape n'impose d'ouvrir un conteneur.
    </p>
    <p class="docs-demo-context">
      Options de dossier, composition <code>ds-layout-hints@2</code> et présélection
      « dossier » : <code>docs/diagram-dossier-preset.md</code>.
    </p>
  </section>

  <section class="docs-section">
    <h2>Accessibilité</h2>
    <ul class="sceneA11y">
      <li>Chaque conteneur expose un bouton de repli nommé, avec <code>aria-expanded</code> à jour.</li>
      <li>Les cartes et les zones sont des <code>role="group"</code> nommés et s'activent au clic.</li>
      <li>La caméra est un groupe de contrôles nommé, la lecture du zoom est annoncée.</li>
      <li>La navigation de scénario est un groupe nommé : « Étape précédente », « Étape suivante », une description annoncée à chaque pas, et un sélecteur de scénario étiqueté qui appartient à la page.</li>
      <li>Aucun texte ni couleur littérale dans la scène : tout vient des jetons du thème, clair comme sombre.</li>
      <li>Sous <code>prefers-reduced-motion: reduce</code>, le repli applique la nouvelle géométrie sans transition.</li>
    </ul>
  </section>
</div>

<style>
  .docs-badge {
    border: 1px solid var(--docs-line);
    border-radius: 999px;
    color: var(--docs-muted);
    font-size: var(--docs-text-xs, 0.75rem);
    padding: 0.125rem 0.5rem;
  }

  .sceneFrame {
    border: 1px solid var(--docs-line);
    border-radius: var(--st-radius-md, 0.5rem);
    overflow: hidden;
    width: 100%;
  }

  .sceneFrame--phone {
    max-width: 390px;
  }

  .sceneStatus {
    font-size: var(--docs-text-sm, 0.875rem);
  }

  .sceneStatus-hint {
    color: var(--docs-muted);
  }

  .sceneButton {
    background: var(--st-semantic-surface-default, #fff);
    border: 1px solid var(--st-semantic-border-strong, #cbd5e1);
    border-radius: var(--st-radius-sm, 0.25rem);
    color: var(--st-semantic-text-primary, #0f172a);
    cursor: pointer;
    font-size: var(--docs-text-sm, 0.875rem);
    margin-top: 0.375rem;
    padding: 0.375rem 0.75rem;
  }

  .sceneButton:hover {
    background: var(--st-semantic-surface-hover, #f1f5f9);
  }

  .sceneControls {
    align-items: flex-end;
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-3, 0.75rem);
    margin-bottom: 0.5rem;
  }

  .sceneControl {
    display: flex;
    flex-direction: column;
    font-size: var(--docs-text-sm, 0.875rem);
    gap: 0.25rem;
  }

  .sceneControls .sceneButton {
    margin-top: 0;
  }

  .sceneA11y {
    font-size: var(--docs-text-sm, 0.875rem);
    max-width: 68ch;
  }

  kbd {
    border: 1px solid var(--docs-line);
    border-radius: 0.25rem;
    font-size: 0.8em;
    padding: 0 0.25rem;
  }
</style>
