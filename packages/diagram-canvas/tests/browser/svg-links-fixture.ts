/**
 * Builds the single-file static HTML fixture for Lot 5 native SVG navigation
 * (the OneDrive HTML viewer and static Pages case: inline SVGs, zero scripts,
 * zero external network requests, zero routers).
 */
import {
  ARCHIMATE2_PROFILE_ID,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  SEQUENCE_PROFILE_ID,
  createDocument,
  documentRef,
  entityRef,
  enumeration,
  m3ProfileRegistry,
  quantity,
  relationRef,
  shippedExecutorBindings,
  text,
  type EntityRef,
  type OccurrenceRef,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { renderArchimateSparxCard } from "../../src/presentation/archimate-sparx.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { renderLinkedArchimateSparxCard, renderLinkedSceneSvg } from "../../src/presentation/linkedSceneSvg.js";
import { processStageFixture6 } from "../../test-support/processStageFixtures.js";

export const EXTERNAL_TEST_URI =
  "https://example.com/docs/portail?ent=CRM&vue=d%C3%A9tail&lang=fr#spec";
export const EXTERNAL_EDGE_URI =
  "https://example.com/relations/realisation?src=CRM&dst=Portail";
export const EXTERNAL_CARD_URI =
  "https://example.com/catalogue/facturation?mode=read&ref=A-1";

export function buildStaticSvgLinksHtml(): string {
  const lineMeasurer = cardLineMeasurer();
  const cardMeasure = sceneCardMeasure(defaultCardMeasure);

  // 1. ArchiMate@2 scene: grouping + 4 cards + shared composition fan + realization + serving.
  const archDoc: SemanticDocument = {
    ...createDocument({ documentId: documentRef("archimate-static-fixture"), profileRefs: [ARCHIMATE2_PROFILE_ID] }),
    entities: {
      [entityRef("domain")]: {
        id: entityRef("domain"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "grouping",
        attributes: { name: text("Domaine Applicatif"), aspect: enumeration("composite") },
      },
      [entityRef("crm")]: {
        id: entityRef("crm"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "application-component",
        attributes: { name: text("CRM Client"), layer: enumeration("application"), aspect: enumeration("active") },
      },
      [entityRef("billing")]: {
        id: entityRef("billing"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "application-component",
        attributes: { name: text("Facturation"), layer: enumeration("application"), aspect: enumeration("active") },
      },
      [entityRef("audit")]: {
        id: entityRef("audit"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "application-component",
        attributes: { name: text("Audit"), layer: enumeration("application"), aspect: enumeration("active") },
      },
      [entityRef("portal")]: {
        id: entityRef("portal"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "application-service",
        attributes: { name: text("Portail Web"), layer: enumeration("application"), aspect: enumeration("behaviour") },
      },
      [entityRef("policy")]: {
        id: entityRef("policy"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "business-process",
        attributes: { name: text("Souscription"), layer: enumeration("business"), aspect: enumeration("behaviour") },
      },
    },
    relations: {
      [relationRef("g-crm")]: {
        id: relationRef("g-crm"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "groupingContainment",
        endpoints: [{ role: "parent", target: entityRef("domain") }, { role: "child", target: entityRef("crm") }],
        attributes: {},
      },
      [relationRef("g-billing")]: {
        id: relationRef("g-billing"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "groupingContainment",
        endpoints: [{ role: "parent", target: entityRef("domain") }, { role: "child", target: entityRef("billing") }],
        attributes: {},
      },
      [relationRef("g-audit")]: {
        id: relationRef("g-audit"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "groupingContainment",
        endpoints: [{ role: "parent", target: entityRef("domain") }, { role: "child", target: entityRef("audit") }],
        attributes: {},
      },
      [relationRef("comp-1")]: {
        id: relationRef("comp-1"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "composition",
        endpoints: [{ role: "source", target: entityRef("crm") }, { role: "target", target: entityRef("audit") }],
        attributes: {},
      },
      [relationRef("comp-2")]: {
        id: relationRef("comp-2"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "composition",
        endpoints: [{ role: "source", target: entityRef("crm") }, { role: "target", target: entityRef("billing") }],
        attributes: {},
      },
      [relationRef("real-1")]: {
        id: relationRef("real-1"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "realization",
        endpoints: [{ role: "source", target: entityRef("crm") }, { role: "target", target: entityRef("portal") }],
        attributes: {},
      },
      [relationRef("serve-1")]: {
        id: relationRef("serve-1"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "serving",
        endpoints: [{ role: "source", target: entityRef("portal") }, { role: "target", target: entityRef("policy") }],
        attributes: {},
      },
    },
  };

  const archPresentation = {
    contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
    entities: Object.fromEntries(
      Object.entries(archDoc.entities).map(([id, entity]) => {
        const name = entity.attributes["name"];
        return [
          id.replace(/^entity:/, "occurrence:e."),
          {
            form: entity.type === "grouping" ? ("container" as const) : ("card" as const),
            text: { title: name?.kind === "text" ? name.value : id },
          },
        ];
      }),
    ),
    legends: {},
    categoryTokens: [],
  };

  const archBaseInput = {
    document: archDoc,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: archPresentation,
    measureLines: lineMeasurer,
    collapsed: [] as OccurrenceRef[],
    targetWidth: 1120,
  };

  const archLinks = {
    nodes: {
      "entity:domain": { href: "#target-domain", title: "Aller au Domaine Applicatif", external: false },
      "entity:crm": { href: "#target-crm", title: "Ouvrir la fiche « CRM & Client »", external: false },
      "entity:portal": { href: EXTERNAL_TEST_URI, title: "Spécification externe du Portail Web", external: true },
    },
    edges: {
      "relation:serve-1": { href: "#target-serve-1", title: "Relation de service Portail vers Souscription", external: false },
      "relation:real-1": { href: EXTERNAL_EDGE_URI, title: "Spécification externe Réalisation CRM vers Portail", external: true },
    },
    openExternalInNewTab: true,
  };

  const archLinked = renderLinkedSceneSvg(archBaseInput as never, {
    title: "Architecture Applicative (liens natifs SVG)",
    links: archLinks,
  });

  // Render the exact same linked document a second time inline without idPrefix
  // to verify per-instance SVG <defs> ID isolation in the DOM.
  const archLinkedRepeat = renderLinkedSceneSvg(archBaseInput as never, {
    title: "Architecture Applicative (instance répétée)",
    links: archLinks,
  });

  const archUnlinked = renderSceneSvg(archBaseInput as never, {
    title: "Architecture Applicative (sans liens)",
  });

  // 2. Standalone Sparx cards (renderLinkedArchimateSparxCard directly — no host-injected focus CSS).
  const sparxInternal = renderLinkedArchimateSparxCard({
    document: archDoc,
    entity: "entity:crm",
    text: { title: "CRM Client" },
    width: 260,
    height: 146.25,
    measure: cardMeasure,
    link: { href: "#target-sparx-crm", title: "Fiche locale CRM (carte Sparx)", external: false },
  });
  const sparxExternal = renderLinkedArchimateSparxCard({
    document: archDoc,
    entity: "entity:billing",
    text: { title: "Facturation" },
    width: 260,
    height: 146.25,
    measure: cardMeasure,
    link: { href: EXTERNAL_CARD_URI, title: "Fiche externe Facturation", external: true },
    linkPolicy: { openExternalInNewTab: true },
  });
  const sparxUnlinked = renderArchimateSparxCard({
    document: archDoc,
    entity: "entity:audit",
    text: { title: "Audit" },
    width: 260,
    height: 146.25,
    measure: cardMeasure,
  });
  const sparxSheetSvg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 170" width="860" height="170" role="group" aria-label="Cartes Sparx autonomes">` +
    `<title>Cartes Sparx autonomes</title>` +
    `<g transform="translate(12 12)">${sparxInternal}</g>` +
    `<g transform="translate(300 12)">${sparxExternal}</g>` +
    `<g transform="translate(588 12)">${sparxUnlinked}</g>` +
    `</svg>`;

  // 3. UML Sequence@1 diagram in the same single-file HTML document.
  const seqDoc: SemanticDocument = {
    ...createDocument({ documentId: documentRef("sequence-static-fixture"), profileRefs: [SEQUENCE_PROFILE_ID] }),
    entities: {
      [entityRef("client")]: {
        id: entityRef("client"),
        profile: SEQUENCE_PROFILE_ID,
        type: "participant",
        attributes: { name: text("Client"), order: quantity(0, "index") },
      },
      [entityRef("api")]: {
        id: entityRef("api"),
        profile: SEQUENCE_PROFILE_ID,
        type: "participant",
        attributes: { name: text("Passerelle API"), order: quantity(1, "index") },
      },
    },
    relations: {
      [relationRef("call-1")]: {
        id: relationRef("call-1"),
        profile: SEQUENCE_PROFILE_ID,
        type: "message",
        endpoints: [{ role: "from", target: entityRef("client") }, { role: "to", target: entityRef("api") }],
        attributes: { label: text("Soumettre"), kind: enumeration("sync"), step: quantity(1, "index") },
      },
      [relationRef("ret-1")]: {
        id: relationRef("ret-1"),
        profile: SEQUENCE_PROFILE_ID,
        type: "message",
        endpoints: [{ role: "from", target: entityRef("api") }, { role: "to", target: entityRef("client") }],
        attributes: { label: text("Accusé"), kind: enumeration("return"), step: quantity(2, "index") },
      },
    },
  };
  const seqLinked = renderLinkedSceneSvg(
    {
      document: seqDoc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      measureLines: lineMeasurer,
      collapsed: [] as OccurrenceRef[],
      targetWidth: 800,
    } as never,
    {
      title: "Séquence UML",
      links: {
        nodes: {
          "entity:client": { href: "#target-seq-client", title: "Participant Client", external: false },
          "entity:api": { href: "https://example.com/api-gateway", title: "Documentation Passerelle API", external: true },
        },
        edges: {
          "relation:call-1": { href: "#target-seq-call", title: "Appel Soumettre", external: false },
          "relation:ret-1": { href: "https://example.com/msg/accuse", title: "Retour Accusé (externe)", external: true },
        },
      },
    },
  );

  // 4. Process@1 flow diagram in the same single-file HTML document.
  const processDoc = processStageFixture6();
  const processSteps = Object.keys(processDoc.entities).filter((id) => processDoc.entities[id as EntityRef]?.type === "step");
  const processLinked = renderLinkedSceneSvg(
    {
      document: processDoc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      measureLines: lineMeasurer,
      collapsed: [] as OccurrenceRef[],
      targetWidth: 1120,
    } as never,
    {
      title: "Flux de processus",
      links: {
        [processSteps[0]!]: { href: "#target-process-step-1", title: "Première étape du processus", external: false },
        [processSteps[1]!]: { href: "https://example.com/process/step-2", title: "Procédure externe étape 2", external: true },
      },
    },
  );

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Lot 5 — Navigation SVG native (fichier statique autonome)</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, -apple-system, sans-serif; color: #0f172a; background: #f8fafc; }
    body { margin: 0; padding: 24px; max-width: 1200px; }
    h1 { font-size: 1.4rem; margin: 0 0 12px; }
    h2 { font-size: 1.1rem; margin: 28px 0 10px; }
    figure { margin: 0 0 24px; padding: 16px; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; overflow-x: auto; }
    svg { max-width: 100%; height: auto; display: block; }
    section.target { margin: 12px 0; padding: 12px 16px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 6px; }
    section.target:target { border-color: #2563eb; background: #eff6ff; }
  </style>
</head>
<body>
  <main>
    <h1>Navigation SVG native — Fichier statique autonome (OneDrive / Pages)</h1>

    <h2>1. Scène ArchiMate@2 avec liens (entités et relations)</h2>
    <figure id="fig-archimate-linked">${archLinked.svg}</figure>

    <h2>1b. Même document ArchiMate@2 répété en ligne (préfixes d'ID par instance)</h2>
    <figure id="fig-archimate-linked-repeat">${archLinkedRepeat.svg}</figure>

    <h2>2. Scène ArchiMate@2 sans liens (témoin de géométrie)</h2>
    <figure id="fig-archimate-unlinked">${archUnlinked.svg}</figure>

    <h2>3. Cartes Sparx autonomes (renderArchimateSparxCard)</h2>
    <figure id="fig-sparx-cards">${sparxSheetSvg}</figure>

    <h2>4. Diagramme de séquence UML (sequence@1)</h2>
    <figure id="fig-sequence-linked">${seqLinked.svg}</figure>

    <h2>5. Flux de processus (process@1)</h2>
    <figure id="fig-process-linked">${processLinked.svg}</figure>

    <h2>Cibles locales (#fragment)</h2>
    <section class="target" id="target-domain"><h3>Domaine Applicatif</h3><p>Section locale pour le regroupement applicatif.</p></section>
    <section class="target" id="target-crm"><h3>CRM Client</h3><p>Fiche locale du composant CRM Client.</p></section>
    <section class="target" id="target-serve-1"><h3>Relation Expose</h3><p>Détail de la relation de service entre Portail Web et Souscription.</p></section>
    <section class="target" id="target-sparx-crm"><h3>Carte Sparx CRM</h3><p>Destination locale de la carte Sparx autonome.</p></section>
    <section class="target" id="target-seq-client"><h3>Participant Client</h3><p>Destination locale du participant UML.</p></section>
    <section class="target" id="target-seq-call"><h3>Message Soumettre</h3><p>Destination locale du message UML.</p></section>
    <section class="target" id="target-process-step-1"><h3>Étape 1 du processus</h3><p>Destination locale du flux process@1.</p></section>
  </main>
</body>
</html>
`;
}
