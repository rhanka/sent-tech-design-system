<script lang="ts">
  import { DiagramCard } from "@sentropic/design-system-svelte";
  import { authorDiagram } from "@sentropic/design-system-skills/author-diagram";
  import { projectArchimateM1Scene } from "@sentropic/diagram-canvas/diagramSceneModel";
  import { loadArchimateM1Fixture } from "@sentropic/diagram-core";
  import manifestBytes from "@sentropic/diagram-core/fixtures/archimate-m1/manifest.json?raw";
  import validBytes from "@sentropic/diagram-core/fixtures/archimate-m1/valid.json?raw";
  import refusedBytes from "@sentropic/diagram-core/fixtures/archimate-m1/refused.json?raw";

  // First paint (M1.4b): the Docs host imports the packed UTF-8 fixture
  // bytes through the diagram-core subpaths, checks raw hashes before
  // parsing (M1.1 loader), asks the skill for the scheduling graph, and
  // supplies the result to the public Svelte cards. Route-local: no barrel
  // or catalogue change, so the component-index gate stays fresh.
  const loaded = loadArchimateM1Fixture({ manifestBytes, validBytes, refusedBytes });
  const answer = authorDiagram(
    { question: "Draw the scheduling application in ArchiMate", family: "archimate" },
    { manifestBytes, validBytes, refusedBytes },
  );
  if (answer.status !== "accepted") {
    throw new Error(`scheduling demo refused: ${answer.diagnostics.map((item) => item.code).join(", ")}`);
  }
  const entities = Object.values(loaded.validDocument.entities).map((entity) => {
    const attributes = entity.attributes as Record<string, { value?: unknown }>;
    const name = attributes["name"]?.value;
    return { id: entity.id, type: entity.type, name: typeof name === "string" ? name : entity.id };
  });
  const scene = projectArchimateM1Scene({
    entities,
    grouping: { ...answer.draw.grouping },
    association: { ...answer.draw.association },
  });
  const grouped = scene.cards.filter((card) => card.group !== undefined);
  const ungrouped = scene.cards.filter((card) => card.group === undefined);
</script>

<svelte:head>
  <title>Scheduling diagram — ArchiMate M1</title>
</svelte:head>

<main class="m1sched">
  <p class="m1sched-kicker">Diagramme · ArchiMate M1 — Diagram · ArchiMate M1</p>
  <h1>Scheduling application</h1>
  <p>
    Première peinture du graphe Engram : un composant de planification dans un
    groupement, associé au calendrier extérieur. Formes et icônes standard
    ArchiMate en haut à gauche, teintes de couche adaptées aux deux thèmes.
  </p>

  {#if scene.diagnostics.length > 0}
    <ul class="m1sched-diagnostics">
      {#each scene.diagnostics as diagnostic (diagnostic.ref)}
        <li>Symbole inconnu : {diagnostic.ref} ({diagnostic.code})</li>
      {/each}
    </ul>
  {/if}

  <section class="m1sched-group" aria-label={`Groupement ${scene.groupLabel}`}>
    <h2>{scene.groupLabel}</h2>
    <div class="m1sched-cards">
      {#each grouped as card (card.entityId)}
        <DiagramCard
          entityId={card.entityId}
          kicker="APPLICATION · ARCHIMATE"
          title={card.title}
          body={["Scheduling component"]}
          icon={card.icon}
          iconGlyph={{ face: card.iconFace }}
        />
      {/each}
    </div>
  </section>

  <div class="m1sched-cards">
    {#each ungrouped as card (card.entityId)}
      <DiagramCard
        entityId={card.entityId}
        kicker="APPLICATION · ARCHIMATE"
        title={card.title}
        body={["Scheduling component"]}
        icon={card.icon}
        iconGlyph={{ face: card.iconFace }}
      />
    {/each}
  </div>

  <p class="m1sched-association">{scene.associationLabel}</p>
  <p class="m1sched-meta">
    document {loaded.validDocument.documentId} · révision {loaded.validDocument.revision} ·
    pin {loaded.familyPin.id}/{loaded.familyPin.version}
  </p>
</main>

<style>
  .m1sched {
    --st-archimate-application: #4d7dd1;
    display: grid;
    gap: 1rem;
    max-width: 60rem;
    padding: 1rem;
  }
  :global(html[data-color-mode="dark"]) .m1sched {
    --st-archimate-application: #7ba3e0;
  }
  .m1sched-kicker {
    font-size: 0.8rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    opacity: 0.75;
  }
  .m1sched-group {
    border: 1px dashed var(--st-archimate-application);
    border-radius: 0.5rem;
    padding: 1rem;
  }
  .m1sched-cards {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
  }
  .m1sched-association {
    font-weight: 600;
  }
  .m1sched-meta {
    font-size: 0.8rem;
    opacity: 0.75;
  }
  .m1sched-diagnostics {
    border: 1px solid currentColor;
    border-radius: 0.5rem;
    padding: 1rem 1rem 1rem 2rem;
  }
</style>
