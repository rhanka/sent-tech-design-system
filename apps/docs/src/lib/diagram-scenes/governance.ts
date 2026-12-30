// The governance scene the architecture page mounts: the `generic@2` document
// of `governance-scene.json` (the owner's own ecosystem — Sentropic, h2a, the
// design system, Engram — never client content) plus the presentation that
// gives every occurrence its kicker, title, function line, icon and tint.
//
// Ported from the reference page (scratchpad gov-target app/src/scene.ts) with
// its three owner-approved deviations, all stated again on the page:
//
// 1. No legend. The source carries an authored legend (entity:legend-gov and
//    its two keys); the owner does not want one on this scene.
// 2. The two tints keep their meaning without a key: the categories
//    `proposal` / `identity` route straight to the category tokens, which the
//    figure resolves without any legend entry.
// 3. Container boxes are complete, like the leaf cards: a container's
//    presentation has no rendered description slot, `subtitle` is it.
//
// On top of the source document, `./governanceFlows` composes the numbered
// flows the page demonstrates: the source stays the owner's file, and the
// scenarios are authored in the presenter, like the rest of the demo.
//
// The full r7 depth alternation comes from `depthParityStart`, which the page
// hands the figure.
import type { OccurrenceRef, SemanticDocument } from "@sentropic/diagram-core";
import { CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_CONTRACT_PIN, occurrenceRef } from "@sentropic/diagram-core";
import type { SceneDocument, ScenePresentation } from "@sentropic/design-system-svelte";
import { withGovernanceFlows } from "./governanceFlows";
import source from "./governance-scene.json" with { type: "json" };

/** Entities the source adds for its authored legend; this scene shows none. */
const LEGEND_ENTITIES = new Set(["entity:legend-gov", "entity:key-proposal", "entity:key-identity"]);

/** Tint categories the source routed through the legend, as direct DS tokens. */
const CATEGORY_TOKENS: Record<string, string> = {
  "entity:key-proposal": "st-semantic-data-category1",
  "entity:key-identity": "st-semantic-data-category2",
};

/**
 * Container boxes, complete like the leaf cards: the kicker comes from the
 * governance texts already in the scene, the title names the family and the
 * description states the container's role. Kept short on purpose — the figure
 * clips a container description to two lines and never widens the box for it.
 */
const CONTAINERS: Record<string, { readonly title: string; readonly description: string }> = {
  "entity:h2a": { title: "h2a · Organisation", description: "Humains et agents, Track, Focus" },
  "entity:surfaces": { title: "Surfaces d’accès", description: "Fournisseurs IA, Cowork, CLI, applications tierces" },
  "entity:cluster-mesh": { title: "Sentropic · Socle", description: "API, workflows, catalogues, stockage et sécurité" },
  "entity:engram": { title: "Engram · Savoirs", description: "Ontologies, mémoire et savoirs validés" },
  "entity:design-system": { title: "Design System", description: "Annotations, diagrammes et dossiers de décision" },
  "entity:cm-catalog": { title: "3. Catalogues", description: "MCP, IA, ressources, UI, canvas et apps" },
  "entity:cat-mcp": { title: "MCP · Connecteurs", description: "Ressources et connecteurs, registre synchrone" },
  "entity:cm-storage": { title: "4. Stockage", description: "Interface de base neutre : SQLite puis Postgres" },
  "entity:cm-security": { title: "5. Sécurité", description: "Sécurité et observabilité, distinctes des capacités IA" },
  "entity:cm-cluster": { title: "6. Intégration", description: "Instances Sentropic, cloud et registres externes" },
};

interface PresentationEntry {
  readonly form?: "card" | "container";
  readonly text: Record<string, string>;
  readonly categoryRef?: string;
  readonly [key: string]: unknown;
}

const presentationSource = JSON.parse(
  (source.extensions as { namespace: string; source: string }[]).find(
    (extension) => extension.namespace === "sentropic:diagram-presentation"
  )!.source
) as {
  anatomy: "v1" | "v2";
  align: "left" | "center";
  depthParityStart: 0 | 1;
  entities: Record<string, PresentationEntry>;
};

const isLegendEntity = (entityId: string): boolean => LEGEND_ENTITIES.has(entityId);

/** The semantic document, without the legend entities and their containment links. */
export const governanceDocument = {
  documentId: source.documentId,
  schemaVersion: source.schemaVersion as typeof CURRENT_SCHEMA_VERSION,
  revision: source.revision,
  profileRefs: source.profileRefs,
  typeDefinitions: source.typeDefinitions,
  entities: Object.fromEntries(Object.entries(source.entities).filter(([entityId]) => !isLegendEntity(entityId))),
  relations: Object.fromEntries(
    Object.entries(source.relations).filter(([, relation]) =>
      (relation as { endpoints: { target: string }[] }).endpoints.every((endpoint) => !isLegendEntity(endpoint.target))
    )
  ),
  ports: source.ports,
  resources: source.resources,
  extensions: [],
} as unknown as SceneDocument;

/** The presentation of the scene, keyed by occurrence. */
export const governancePresentation = {
  edgeLabelWrap: "legacy",
  contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
  entities: Object.fromEntries(
    Object.entries(presentationSource.entities)
      .filter(([entityId]) => !isLegendEntity(entityId))
      .map(([entityId, entry]) => {
        const token = entry.categoryRef === undefined ? undefined : CATEGORY_TOKENS[entry.categoryRef];
        const container = CONTAINERS[entityId];
        return [
          occurrenceRef(`e.${entityId.slice("entity:".length)}`),
          {
            ...entry,
            ...(token === undefined ? {} : { categoryRef: token }),
            // Preserve the owner-approved leaf typography in the R7 contract.
            ...(entry.form === "card" ? { completeTitle: false } : {}),
            anatomy: presentationSource.anatomy,
            align: presentationSource.align,
            text:
              container === undefined
                ? entry.text
                : { kicker: entry.text.kicker, title: container.title, subtitle: container.description },
          },
        ];
      })
  ),
  legends: {},
  categoryTokens: [],
} as unknown as ScenePresentation;

/** r7 depth alternation: the scene's own start parity. */
export const governanceDepthParityStart: 0 | 1 = presentationSource.depthParityStart;

/**
 * The scene and its numbered flows, as the figure takes them: the source
 * document, the three authored scenarios on top (see `./governanceFlows`), and
 * the presentation of the cards those flows run between.
 */
export const governanceFlowDocument = withGovernanceFlows(
  governanceDocument as unknown as SemanticDocument
) as unknown as SceneDocument;

/** Every container of the scene, as the occurrence ids a fold puts away. */
export const governanceContainers: readonly OccurrenceRef[] = Object.entries(
  (governanceDocument as unknown as SemanticDocument).entities
)
  .filter(([, entity]) => (entity as { type: string }).type === "container")
  .map(([entityId]) => occurrenceRef(`e.${entityId.slice("entity:".length)}`));

/** The scene's documents as the figure takes them. */
export const governanceScene = {
  document: governanceFlowDocument,
  presentation: governancePresentation,
  registry: "m3",
} as const;
