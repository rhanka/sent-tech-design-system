<script lang="ts">
  import { DiagramSceneFigure } from "@sentropic/design-system-svelte";
  import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
  import type { OccurrenceRef } from "@sentropic/diagram-core";
  import type { DiagramSceneCamera, DiagramSceneFigureProps } from "@sentropic/design-system-svelte";
  import type { LayoutResult } from "@sentropic/diagram-canvas";
  import SceneEventLog from "$lib/diagram-scenes/SceneEventLog.svelte";
  import { locale } from "$lib/locale.svelte";
  import { buildDiagramFamilyNav } from "$lib/docs-navigation";
  import { emptySceneEventLog, logFold, logLayout, logNote, logScenario, logSelect, logStep } from "$lib/diagram-scenes/eventLog";
  import type { StepChange } from "@sentropic/diagram-canvas/flowModel";
  import {
    overviewContainers,
    overviewFlowDocument,
    overviewHints,
    overviewPresentation,
    overviewScenarioId,
    overviewScenarioLabel,
    overviewScenarioSteps
  } from "$lib/diagram-scenes/overviewScene";

  const registry = m3ProfileRegistry as DiagramSceneFigureProps["registry"];
  const bindings = shippedExecutorBindings as DiagramSceneFigureProps["bindings"];

  // Controlled fold state: the page owns it, the figure reports every change.
  let collapsed = $state<readonly OccurrenceRef[]>([]);
  let log = $state(emptySceneEventLog);
  let selected = $state<string | null>(null);
  let camera = $state<DiagramSceneCamera | null>(null);
  let lastLayout = $state<{ status: string; nodes: number; edges: number } | null>(null);
  // The legend anchor is a prop: toggling it re-renders the same scene.
  let legend = $state<"right" | "none">("right");
  let phone = $state(false);
  // Controlled flow: the page owns the scenario filter and the active step.
  let scenario = $state<string | null>(overviewScenarioId);
  let activeStep = $state<string | null>(null);

  /** Every diagram family page, in the visitor's language. */
  const families = $derived(buildDiagramFamilyNav(locale.value));

  /** The step the figure is on, as the page shows it under the scene. */
  const activeStepReading = $derived.by(() => {
    const ordinal = activeStep === null ? -1 : overviewScenarioSteps.indexOf(activeStep);
    return ordinal < 0 ? null : { ordinal };
  });

  function onStepChange(change: StepChange | null) {
    activeStep = change === null ? null : change.relation;
    log = logStep(log, change === null ? null : {
      step: String(change.ordinal + 1),
      ordinal: change.ordinal,
      scenario: change.scenario,
      scenarioLabel: overviewScenarioLabel
    });
  }

  function onScenarioChange(next: string | null) {
    scenario = next;
    if (next === null) activeStep = null;
    log = logScenario(log, next, next === null ? "" : overviewScenarioLabel);
  }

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
    lastLayout = { status: result.status, nodes, edges };
    log = logLayout(log, result.status, nodes, edges);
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
  <title>DiagramSceneFigure — scène de diagramme</title>
</svelte:head>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">Composant · Diagrammes</p>
    <div class="docs-hero-title">
      <h1>DiagramSceneFigure</h1>
      <span class="docs-badge">Documenté</span>
    </div>
    <p>
      La scène de diagramme du design system : un document sémantique, une présentation et
      un cadre. Le moteur de disposition place des rangées au format 16:9, le zoom est
      plafonné à la taille d'affichage maximale, le cadre s'ajuste à la scène et les
      conteneurs se replient en re-disposant tout le schéma. Le composant ne possède pas
      ses données : documents et état de repli sont des props.
    </p>
  </section>

  <section class="docs-section">
    <h2>Exemple</h2>
    <p>
      Une plateforme anonyme : trois conteneurs (Surfaces, Services, Stockage), une carte
      libre (Observabilité) et cinq liens étiquetés. Aucun contenu client. Les trois
      conteneurs sont repliables ; le repli et le dépli re-disposent la scène entière.
    </p>
    <div class="sceneFrame" class:sceneFrame--phone={phone}>
      <DiagramSceneFigure
        document={overviewFlowDocument}
        presentation={overviewPresentation}
        hints={overviewHints as unknown as DiagramSceneFigureProps["hints"]}
        {registry}
        {bindings}
        {collapsed}
        defaultFolds={overviewContainers.slice(0, 1)}
        {legend}
        {scenario}
        {activeStep}
        title="Plateforme anonymisée"
        label="Scène de démonstration : plateforme anonymisée en trois conteneurs"
        foldPresets={[overviewContainers, []]}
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
      Chaque interaction ci-dessous fonctionne sur la scène de la page. Le journal, sous la
      scène, montre les événements qu'elle émet.
    </p>

    <h3>Replier et déplier un conteneur</h3>
    <p>
      Cliquez le bouton « Replier » d'un conteneur, ou atteignez-le au clavier puis
      <kbd>Entrée</kbd> / <kbd>Espace</kbd> : le bouton porte son libellé d'état
      (<code>aria-expanded</code>, « Replier » ou « Déplier »). L'état est contrôlé par la
      page, qui reçoit <code>onFoldChange</code> et le renvoie en prop <code>collapsed</code>.
    </p>

    <h3>Sélectionner une entité</h3>
    <p>
      Cliquez une carte ou une zone : la scène émet <code>onSelect(&#123; entityId &#125;)</code>.
      La dernière sélection reçue s'affiche ici.
    </p>
    <p class="sceneStatus" data-scene-selection>
      {#if selected}
        <strong>Sélection :</strong> <code>{selected}</code>
      {:else}
        <span class="sceneStatus-hint">Aucune sélection — cliquez une carte.</span>
      {/if}
    </p>

    <h3>Parcourir un scénario numéroté</h3>
    <p>
      Ouvrez le conteneur <strong>Services</strong> : ses trois cartes numérotent le
      scénario <strong>{overviewScenarioLabel}</strong>. « Étape suivante » / « Étape
      précédente » avancent pas à pas sur les cartes, le badge de l'étape prend le focus,
      le dernier pas renvoie au premier ; chaque pas émet <code>onStepChange</code> et
      chaque clic sur un badge émet aussi une étape. La page contrôle le filtre
      (<code>scenario</code>) et l'étape (<code>activeStep</code>) : le sélecteur de
      scénario n'apparaît dans la scène qu'à partir de deux scénarios dans le document.
    </p>
    <p class="sceneStatus" data-scene-step>
      {#if activeStep === null || activeStepReading === null}
        <span class="sceneStatus-hint">Aucune étape active — ouvrez « Services » puis cliquez « Étape suivante ».</span>
      {:else}
        <strong>onStepChange :</strong>
        <code>&#123; relation: "{activeStep}", ordinal: {activeStepReading.ordinal} &#125;</code>
      {/if}
    </p>

    <h3>Zoomer, panoramiquer, ajuster</h3>
    <p>
      Les contrôles de la scène fournissent « Zoom arrière », « Zoom avant », « Ajuster »,
      « Tout voir » et « Plein écran ». <kbd>Ctrl</kbd> + molette et le pincement zooment ;
      au-delà du cadre, la scène défile. La lecture courante :
      <code data-scene-camera>{camera === null ? "—" : `${camera.readout} %`}</code>.
    </p>

    <h3>Légende des liens</h3>
    <p>
      La légende est une prop (<code>legend</code>) : « right » l'ancre au bord droit,
      « none » la supprime. Elle ne change ni le document ni la disposition.
    </p>
    <p><button type="button" class="sceneButton" onclick={toggleLegend}>Légende : {legend === "right" ? "masquer" : "afficher"}</button></p>

    <h3>Mode étroit (téléphone)</h3>
    <p>
      Sous 480 px de cadre, la scène passe à une colonne et la disposition se recalcule.<br />
      <button type="button" class="sceneButton" onclick={togglePhone}>
        {phone ? "Revenir à la largeur bureau" : "Simuler un cadre de téléphone"}
      </button>
    </p>

    <SceneEventLog entries={log.entries} />

    <h3>Édition</h3>
    <p>
      Le déplacement, l'ajout, la connexion et le renommage d'entités ne sont pas encore
      livrés : cette page n'en simule aucun. La spécification des commandes et de leur
      inverse logique est dans
      <a href="https://github.com/rhanka/sent-tech-design-system/blob/main/packages/diagram-core/src/commands.ts">packages/diagram-core/src/commands.ts</a>.
    </p>
  </section>

  <section class="docs-section" id="familles">
    <h2>Familles</h2>
    <p>
      La figure est le composant ; les pages de famille montrent ce qu'elle rend une fois
      branchée sur un profil du registre. Chacune est une page, pas un composant : elle
      n'est donc pas au catalogue, et c'est cette liste qui la rend atteignable.
    </p>
    <ul class="sceneFamilies">
      {#each families as family (family.href)}
        <li>
          <a href={family.href} data-diagram-family={family.href}>{family.label}</a>
        </li>
      {/each}
    </ul>
  </section>

  <section class="docs-section">
    <h2>API du composant</h2>
    <table class="docs-table">
      <thead><tr><th>Prop</th><th>Type</th><th>Par défaut</th></tr></thead>
      <tbody>
        <tr><td><code>document</code></td><td><code>SceneDocument</code></td><td>requis</td></tr>
        <tr><td><code>presentation</code></td><td><code>ScenePresentation</code></td><td>requis</td></tr>
        <tr><td><code>registry</code></td><td><code>ProfileRegistry</code></td><td>requis</td></tr>
        <tr><td><code>bindings</code></td><td><code>ExecutorProfileBindings</code></td><td>—</td></tr>
        <tr><td><code>view</code> / <code>hints</code></td><td><code>SceneView</code> / <code>LayoutHints</code></td><td>synthétisée / —</td></tr>
        <tr><td><code>collapsed</code></td><td><code>SceneOccurrenceRef[]</code></td><td>non contrôlé</td></tr>
        <tr><td><code>defaultFolds</code> / <code>foldPresets</code></td><td><code>SceneOccurrenceRef[]</code></td><td><code>[]</code></td></tr>
        <tr><td><code>legend</code></td><td><code>"right" | "none"</code></td><td><code>"right"</code></td></tr>
        <tr><td><code>depthParityStart</code></td><td><code>0 | 1</code></td><td><code>0</code></td></tr>
        <tr><td><code>fitToWindow</code> / <code>compact</code></td><td><code>boolean</code></td><td><code>false</code></td></tr>
        <tr><td><code>title</code> / <code>label</code></td><td><code>string</code></td><td>— / <code>title</code></td></tr>
        <tr><td><code>onFoldChange</code></td><td><code>(collapsed, change) =&gt; void</code></td><td>—</td></tr>
        <tr><td><code>onSelect</code></td><td><code>(&#123; entityId &#125;) =&gt; void</code></td><td>—</td></tr>
        <tr><td><code>onLayout</code></td><td><code>(result: LayoutResult) =&gt; void</code></td><td>—</td></tr>
        <tr><td><code>onCameraChange</code></td><td><code>(camera) =&gt; void</code></td><td>—</td></tr>
      </tbody>
    </table>
    <p class="docs-demo-context">
      Les options de dossier (présélection « dossier », composition et légende) sont
      documentées dans <code>docs/diagram-dossier-preset.md</code> : le bundle
      <code>dossierDiagramPreset</code> pose <code>fitToWindow</code>,
      <code>legend: "right"</code> et <code>depthParityStart: 0</code> pour une page de
      décision, sans code de mise en page côté consommateur.
    </p>
  </section>

  <section class="docs-section">
    <h2>Accessibilité</h2>
    <ul class="sceneA11y">
      <li>La figure porte un nom accessible (<code>label</code>, à défaut <code>title</code>).</li>
      <li>Le bouton de repli de chaque conteneur est un vrai <code>&lt;button&gt;</code> avec <code>aria-expanded</code> et un libellé d'état.</li>
      <li>Les contrôles de caméra sont un groupe nommé ; chaque contrôle a son nom accessible.</li>
      <li>La lecture du zoom est annoncée (<code>output</code>), pas seulement peinte.</li>
      <li>Sous <code>prefers-reduced-motion: reduce</code>, la nouvelle géométrie s'applique d'un coup, sans transition.</li>
      <li>Au clavier, le repli, la sélection et le défilement du cadre fonctionnent sans souris.</li>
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
    padding: 0.375rem 0.75rem;
  }

  .sceneButton:hover {
    background: var(--st-semantic-surface-hover, #f1f5f9);
  }

  .sceneA11y {
    font-size: var(--docs-text-sm, 0.875rem);
    max-width: 68ch;
  }

  .sceneFamilies {
    font-size: var(--docs-text-sm, 0.875rem);
    margin: 0;
    padding-left: 1.25rem;
  }

  .sceneFamilies li + li {
    margin-top: 0.25rem;
  }

  kbd {
    border: 1px solid var(--docs-line);
    border-radius: 0.25rem;
    font-size: 0.8em;
    padding: 0 0.25rem;
  }
</style>
