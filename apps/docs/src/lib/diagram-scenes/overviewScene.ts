/**
 * The anonymised `generic@2` scene the overview page mounts: a platform
 * grouped in three containers, one free card and four labelled links. No
 * client, brand or product name — the cards are roles.
 */
import type { OccurrenceRef, Relation, SemanticDocument } from "@sentropic/diagram-core";
import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  occurrenceRef,
  withFlowTypes
} from "@sentropic/diagram-core";
import type { SceneDocument, ScenePresentation } from "@sentropic/design-system-svelte";

interface CardSpec {
  readonly id: string;
  readonly kicker: string;
  readonly title: string;
  /** A leaf card's second line; containers carry `subtitle` instead. */
  readonly body?: string;
  readonly parent?: string;
  readonly container?: boolean;
  readonly subtitle?: string;
}

const CARDS: readonly CardSpec[] = [
  { id: "access", kicker: "CANAL", title: "Surfaces", container: true, subtitle: "Portails, mobiles, API" },
  { id: "access-web", kicker: "CANAL", title: "Portail web", body: "Parcours public", parent: "access" },
  { id: "access-api", kicker: "CANAL", title: "API publique", body: "Contrats versionnés", parent: "access" },
  { id: "core", kicker: "SOCLE", title: "Services", container: true, subtitle: "Métier, mémoire, journal" },
  { id: "core-domain", kicker: "SOCLE", title: "Domaine", body: "Règles et invariants", parent: "core" },
  { id: "core-memory", kicker: "SOCLE", title: "Mémoire", body: "Savoirs validés", parent: "core" },
  { id: "core-journal", kicker: "SOCLE", title: "Journal", body: "Append-only", parent: "core" },
  { id: "data", kicker: "DONNÉES", title: "Stockage", container: true, subtitle: "Base puis archive" },
  { id: "data-db", kicker: "DONNÉES", title: "Base", body: "Transactionnel", parent: "data" },
  { id: "data-archive", kicker: "DONNÉES", title: "Archive", body: "Froid, immuable", parent: "data" },
  { id: "ops", kicker: "EXPLOITATION", title: "Observabilité", body: "Traces, métriques, alertes" }
];

const LINKS: readonly { readonly from: string; readonly to: string; readonly label: string }[] = [
  { from: "access-web", to: "core-domain", label: "requêtes" },
  { from: "access-api", to: "core-domain", label: "requêtes" },
  { from: "core-domain", to: "core-memory", label: "lecture" },
  { from: "core-domain", to: "data-db", label: "écriture" },
  { from: "core-journal", to: "ops", label: "traces" }
];

const entityId = (id: string) => `entity:${id}`;

export const overviewContainers: readonly OccurrenceRef[] = CARDS.filter((card) => card.container === true).map(
  (card) => occurrenceRef(`e.${card.id}`)
);

export const overviewDocument = {
  documentId: "document:diagram-scene-overview",
  schemaVersion: CURRENT_SCHEMA_VERSION,
  revision: 1,
  profileRefs: ["generic@2"],
  typeDefinitions: {},
  entities: Object.fromEntries(
    CARDS.map((card) => [
      entityId(card.id),
      {
        id: entityId(card.id),
        profile: "generic@2",
        type: card.container === true ? "container" : "node",
        attributes: { name: { kind: "text", value: card.title } }
      }
    ])
  ),
  relations: Object.fromEntries([
    ...CARDS.filter((card) => card.parent !== undefined).map((card) => [
      `relation:contains.${card.id}`,
      {
        id: `relation:contains.${card.id}`,
        profile: "generic@2",
        type: "contains",
        endpoints: [
          { role: "parent", target: entityId(card.parent!) },
          { role: "child", target: entityId(card.id) }
        ],
        attributes: {}
      }
    ]),
    ...LINKS.map((link) => [
      `relation:link.${link.from}.${link.to}`,
      {
        id: `relation:link.${link.from}.${link.to}`,
        profile: "generic@2",
        type: "link",
        endpoints: [
          { role: "source", target: entityId(link.from) },
          { role: "target", target: entityId(link.to) }
        ],
        attributes: { label: { kind: "text", value: link.label } }
      }
    ])
  ]),
  ports: {},
  resources: {},
  extensions: []
} as unknown as SceneDocument;

/**
 * The numbered flow the overview page demonstrates: the platform's request
 * path, three cards of the `Services` container, in the order the source
 * links already draw (`Domaine → Mémoire`, `Domaine → Base`). A step runs
 * between two cards of one container, so the figure steps on the box as soon
 * as that container is unfolded; nothing here adds a link the source lacks.
 */
const FLOW: readonly {
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly kind: "sync" | "async" | "reply";
}[] = [
  { from: "core-domain", to: "core-memory", label: "Le domaine relit la mémoire", kind: "sync" },
  { from: "core-memory", to: "core-domain", label: "La mémoire rend le savoir validé", kind: "reply" },
  { from: "core-domain", to: "core-journal", label: "Le domaine écrit son journal", kind: "async" }
];

const SCENARIO_ID = "entity:flow-overview";

const scenarioEntity = (): Relation => ({
  id: SCENARIO_ID,
  profile: "generic@2",
  type: "flow-scenario",
  attributes: {
    name: { kind: "text", value: "Requête · du domaine à la donnée" },
    order: { kind: "quantity", value: 1, unit: "unit" }
  }
}) as unknown as Relation;

const stepRelation = (step: (typeof FLOW)[number], number: number): Relation => ({
  id: `relation:flow.overview.${number}`,
  profile: "generic@2",
  type: "flow-step",
  endpoints: [
    { role: "source", target: entityId(step.from) },
    { role: "target", target: entityId(step.to) }
  ],
  attributes: {
    step: { kind: "quantity", value: number, unit: "unit" },
    scenario: { kind: "reference", value: SCENARIO_ID },
    kind: { kind: "enum", value: step.kind },
    label: { kind: "text", value: step.label }
  }
}) as unknown as Relation;

/**
 * The overview document with its numbered flow composed on top: the flow
 * types are declared by the same pass the engine runs, so the page owns no
 * copy of them.
 */
const typedOverview = withFlowTypes(overviewDocument as unknown as SemanticDocument).document;

export const overviewFlowDocument = {
  ...typedOverview,
  entities: { ...typedOverview.entities, [SCENARIO_ID]: scenarioEntity() },
  relations: {
    ...typedOverview.relations,
    ...Object.fromEntries(FLOW.map((step, index) => [`relation:flow.overview.${index + 1}`, stepRelation(step, index + 1)]))
  }
} as unknown as SceneDocument;

/** The scenario the page mounts as the figure's controlled filter. */
export const overviewScenarioId: string = SCENARIO_ID;

/** What the page calls the scenario, in its captions and its log lines. */
export const overviewScenarioLabel = "Requête · du domaine à la donnée";

/** The steps of that scenario, in order, as the relation ids the figure reports. */
export const overviewScenarioSteps: readonly string[] = FLOW.map((_, index) => `relation:flow.overview.${index + 1}`);

export const overviewPresentation = {
  contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
  entities: Object.fromEntries(
    CARDS.map((card) => [
      occurrenceRef(`e.${card.id}`),
      card.container === true
        ? { form: "container", text: { kicker: card.kicker, title: card.title, subtitle: card.subtitle } }
        : { form: "card", text: { kicker: card.kicker, title: card.title, body: card.body } }
    ])
  ),
  legends: {},
  categoryTokens: []
} as unknown as ScenePresentation;

export const overviewHints = {
  rootOrder: ["access", "core", "data", "ops"].map(entityId),
  ordering: Object.fromEntries(
    ["access", "core", "data"].map((parent) => [
      entityId(parent),
      CARDS.filter((card) => card.parent === parent).map((card) => entityId(card.id))
    ])
  )
};
