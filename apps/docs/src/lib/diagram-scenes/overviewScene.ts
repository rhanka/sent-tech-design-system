/**
 * The anonymised `generic@2` scene the overview page mounts: a platform
 * grouped in three containers, one free card and four labelled links. No
 * client, brand or product name — the cards are roles.
 */
import type { OccurrenceRef } from "@sentropic/diagram-core";
import { CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_CONTRACT_PIN, occurrenceRef } from "@sentropic/diagram-core";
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
