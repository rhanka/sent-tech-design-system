<script lang="ts">
  import { DiagramSceneFigure } from "@sentropic/design-system-svelte";
  import type { DiagramSceneFigureProps } from "@sentropic/design-system-svelte";
  import { authorDiagram } from "@sentropic/design-system-skills/author-diagram";
  import {
    CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_CONTRACT_PIN, loadArchimateM1Fixture, m3ProfileRegistry, occurrenceRef,
    shippedExecutorBindings
  } from "@sentropic/diagram-core";
  import manifestBytes from "@sentropic/diagram-core/fixtures/archimate-m1/manifest.json?raw";
  import validBytes from "@sentropic/diagram-core/fixtures/archimate-m1/valid.json?raw";
  import refusedBytes from "@sentropic/diagram-core/fixtures/archimate-m1/refused.json?raw";
  import { sceneLabels } from "$lib/diagram-scenes/sceneLabels";

  // First paint (M1.4b): the Docs host imports the packed UTF-8 fixture
  // bytes through the diagram-core subpaths, checks raw hashes before
  // parsing (M1.1 loader), asks the skill for the scheduling graph, and
  // supplies the document to the live scene figure. Route-local: no barrel
  // or catalogue change, so the component-index gate stays fresh.
  const loaded = loadArchimateM1Fixture({ manifestBytes, validBytes, refusedBytes });
  const answer = authorDiagram(
    { question: "Draw the scheduling application in ArchiMate", family: "archimate" },
    { manifestBytes, validBytes, refusedBytes },
  );
  if (answer.status !== "accepted") {
    throw new Error(`scheduling demo refused: ${answer.diagnostics.map((item) => item.code).join(", ")}`);
  }
  // The pinned fixture declares schema 2.0. The engine reads the same fields
  // under the current schema, so only the displayed copy names that version.
  const scene = { ...loaded.validDocument, schemaVersion: CURRENT_SCHEMA_VERSION } as unknown as DiagramSceneFigureProps["document"];
  // The grouping holds cards, so it is a container that folds. A leaf card
  // never has a fold toggle.
  const { group } = answer.draw.grouping;
  const occurrence = (entity: string) => occurrenceRef(entity.replace(/^entity:/, "e."));
  const presentation = {
    contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
    entities: Object.fromEntries(Object.values(loaded.validDocument.entities).map((entity) => {
      const name = (entity.attributes as Record<string, { value?: unknown }>)["name"]?.value;
      const title = typeof name === "string" ? name : entity.id;
      return [occurrence(entity.id), { form: entity.id === group ? "container" : "card", text: { title } }];
    })),
    legends: {},
    categoryTokens: []
  } as unknown as DiagramSceneFigureProps["presentation"];
</script>

<svelte:head>
  <title>Scheduling diagram — ArchiMate M1</title>
</svelte:head>

<main class="m1sched">
  <p class="m1sched-kicker">Diagramme · ArchiMate M1 — Diagram · ArchiMate M1</p>
  <h1>Scheduling application</h1>
  <p>
    Première peinture du graphe Engram : un acteur dans un groupement qui se
    replie, relié à un processus métier et à un composant applicatif. Formes et
    icônes standard ArchiMate, teintes de couche adaptées aux deux thèmes.
  </p>

  <div class="sceneFrame">
    <DiagramSceneFigure
      document={scene}
      registry={m3ProfileRegistry as DiagramSceneFigureProps["registry"]}
      bindings={shippedExecutorBindings as DiagramSceneFigureProps["bindings"]}
      {presentation}
      labels={sceneLabels}
      label="Scène ArchiMate M1 : un groupement pliable et ses éléments"
      foldPresets={[[occurrence(group)], []]}
    />
  </div>

  <p class="m1sched-meta">
    document {loaded.validDocument.documentId} · révision {loaded.validDocument.revision} ·
    pin {loaded.familyPin.id}/{loaded.familyPin.version}
  </p>
</main>

<style>
  .m1sched {
    display: grid;
    gap: 1rem;
    max-width: 60rem;
    padding: 1rem;
  }
  .m1sched-kicker {
    font-size: 0.8rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    opacity: 0.75;
  }
  .m1sched-meta {
    font-size: 0.8rem;
    opacity: 0.75;
  }
</style>
