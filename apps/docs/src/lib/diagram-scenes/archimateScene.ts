/**
 * The anonymised `archimate@2` scene the ArchiMate page mounts: a made-up
 * claim-handling architecture in two groupings, eight elements and ten
 * relations.
 *
 * The scene is authored here, not imported from the package fixture: that one
 * names a client case, and a family page shows the family. Every tuple is one
 * the `archimate-3.2` matrix allows, so the profile validates the document as
 * it stands. The presentation below turns the two groupings into containers
 * and the eight elements into cards: an ArchiMate entity carries no box of its
 * own, so without it the figure would paint labels. The numbered scenario runs
 * between three elements of the business grouping.
 */
import type { OccurrenceRef, SemanticDocument } from "@sentropic/diagram-core";
import { CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_CONTRACT_PIN, occurrenceRef, withFlowTypes } from "@sentropic/diagram-core";
import type { SceneDocument, ScenePresentation } from "@sentropic/design-system-svelte";
import { e, ends, q, r, t } from "./sceneJson";

const PROFILE = "archimate@2";

/** One grouping: the layer container the page can fold away. */
interface Grouping {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
}

/** One element: its ArchiMate type, its layer and its aspect. */
interface Element {
  readonly id: string;
  readonly title: string;
  readonly type: string;
  readonly layer: "business" | "application" | "technology";
  readonly aspect: "active" | "behaviour" | "passive";
  readonly group: string;
}

/** One relation of the model, in the profile's declared types. */
interface Relation {
  readonly id: string;
  readonly type: string;
  readonly from: string;
  readonly to: string;
}

const GROUPINGS: readonly Grouping[] = [
  { id: "business", title: "Métier", subtitle: "Demande et traitement" },
  { id: "application", title: "Applicatif", subtitle: "Portail, file, données" }
];

const ELEMENTS: readonly Element[] = [
  { id: "requester", title: "Demandeur", type: "business-actor", layer: "business", aspect: "active", group: "business" },
  { id: "case", title: "Traitement d'une demande", type: "business-process", layer: "business", aspect: "behaviour", group: "business" },
  { id: "assessor", title: "Instructeur", type: "business-role", layer: "business", aspect: "active", group: "business" },
  { id: "service", title: "Service de traitement", type: "business-service", layer: "business", aspect: "behaviour", group: "business" },
  { id: "portal", title: "Portail", type: "application-component", layer: "application", aspect: "active", group: "application" },
  { id: "queue", title: "File de messages", type: "application-component", layer: "application", aspect: "active", group: "application" },
  { id: "store", title: "Base des dossiers", type: "data-object", layer: "application", aspect: "passive", group: "application" },
  { id: "node", title: "Nœud d'exécution", type: "node", layer: "technology", aspect: "active", group: "application" }
];

/** Only tuples the `archimate-3.2` matrix allows, which the profile validates. */
const RELATIONS: readonly Relation[] = [
  { id: "assigns", type: "assignment", from: "requester", to: "case" },
  { id: "assigns-assessor", type: "assignment", from: "assessor", to: "case" },
  { id: "realises", type: "realization", from: "case", to: "service" },
  { id: "serves-requester", type: "serving", from: "service", to: "requester" },
  { id: "serves-case", type: "serving", from: "portal", to: "case" },
  { id: "runs-on", type: "serving", from: "portal", to: "node" },
  { id: "flows-queue", type: "flow", from: "portal", to: "queue" },
  { id: "writes-store", type: "access", from: "queue", to: "store" },
  { id: "holds-business", type: "groupingContainment", from: "business", to: "case" },
  { id: "holds-portal", type: "groupingContainment", from: "application", to: "portal" }
];

/** The numbered scenario: three elements of the business grouping, in order. */
const SCENARIO_STEPS: readonly { readonly from: string; readonly to: string; readonly label: string }[] = [
  { from: "requester", to: "case", label: "Le demandeur ouvre un dossier" },
  { from: "case", to: "service", label: "Le traitement expose son service" },
  { from: "service", to: "requester", label: "Le service répond au demandeur" }
];

const SCENARIO_ID = "entity:archi-flow-claim";
const SCENARIO_LABEL = "Demande · de l'ouverture à l'avis";

const entityId = (id: string) => `entity:archi-${id}`;
const stepId = (number: number) => `relation:archi-step-${number}`;

/**
 * The scene as the figure takes it. `withFlowTypes` declares `flow-step` and
 * `flow-scenario` for the document's own profile — the same pass the engine
 * runs — so this file carries no hand-written copy of those definitions, and
 * the diagnostics it may return are the reason the module refuses to mount a
 * document the profile would reject.
 */
const typed = withFlowTypes({
  documentId: "document:diagram-archimate",
  schemaVersion: CURRENT_SCHEMA_VERSION,
  revision: 1,
  profileRefs: [PROFILE],
  typeDefinitions: {},
  entities: Object.fromEntries([
    ...GROUPINGS.map((grouping) => [
      entityId(grouping.id),
      {
        id: entityId(grouping.id),
        profile: PROFILE,
        type: "grouping",
        attributes: { aspect: e("composite") }
      }
    ]),
    ...ELEMENTS.map((element) => [
      entityId(element.id),
      {
        id: entityId(element.id),
        profile: PROFILE,
        type: element.type,
        attributes: { name: t(element.title), layer: e(element.layer), aspect: e(element.aspect) }
      }
    ]),
    [
      SCENARIO_ID,
      {
        id: SCENARIO_ID,
        profile: PROFILE,
        type: "flow-scenario",
        attributes: { name: t(SCENARIO_LABEL), order: q(1) }
      }
    ]
  ]),
  relations: Object.fromEntries([
    ...RELATIONS.map((relation) => [
      `relation:archi-${relation.id}`,
      {
        id: `relation:archi-${relation.id}`,
        profile: PROFILE,
        type: relation.type,
        endpoints:
          relation.type === "groupingContainment"
            ? ends(["parent", entityId(relation.from)], ["child", entityId(relation.to)])
            : ends(["source", entityId(relation.from)], ["target", entityId(relation.to)]),
        attributes:
          relation.type === "access"
            ? { accessMode: e("write") }
            : {}
      }
    ]),
    ...SCENARIO_STEPS.map((step, index) => [
      stepId(index + 1),
      {
        id: stepId(index + 1),
        profile: PROFILE,
        type: "flow-step",
        endpoints: ends(["source", entityId(step.from)], ["target", entityId(step.to)]),
        attributes: { step: q(index + 1), scenario: r(SCENARIO_ID), label: t(step.label), kind: e("sync") }
      }
    ])
  ]),
  ports: {},
  resources: {},
  extensions: []
} as unknown as SemanticDocument).document as unknown as SceneDocument;

export const archimateDocument = typed;

/** The two groupings, as the occurrence ids a fold puts away. */
export const archimateGroupings: readonly OccurrenceRef[] = GROUPINGS.map((grouping) =>
  occurrenceRef(`e.archi-${grouping.id}`)
);

/** The scenario the page mounts as the figure's controlled filter. */
export const archimateScenarioId = SCENARIO_ID;

/** What the page calls the scenario, in its captions and its log lines. */
export const archimateScenarioLabel = SCENARIO_LABEL;

/** The steps of that scenario, in order, as the relation ids the figure reports. */
export const archimateScenarioSteps: readonly string[] = SCENARIO_STEPS.map((_, index) => stepId(index + 1));

/** How the page names each element, in its captions and its log lines. */
export const archimateElementTitles: Readonly<Record<string, string>> = Object.fromEntries(
  ELEMENTS.map((element) => [entityId(element.id), element.title])
);

/** The grouping titles, keyed by the local id a fold reports. */
export const archimateGroupingTitles: Readonly<Record<string, string>> = Object.fromEntries(
  GROUPINGS.map((grouping) => [grouping.id, grouping.title])
);

/**
 * The presentation of the scene, keyed by occurrence.
 *
 * An ArchiMate entity carries no box of its own: the figure paints a node only
 * where the view says how. The two groupings are therefore authored as
 * containers — the foldable layer frames the page demonstrates — and every
 * element as a card titled by its name.
 */
export const archimatePresentation = {
  contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
  entities: Object.fromEntries([
    ...GROUPINGS.map((grouping) => [
      occurrenceRef(`e.archi-${grouping.id}`),
      { form: "container", text: { title: grouping.title, subtitle: grouping.subtitle } }
    ]),
    ...ELEMENTS.map((element) => [
      occurrenceRef(`e.archi-${element.id}`),
      { form: "card", icon: "base", text: { title: element.title, kicker: element.layer } }
    ])
  ]),
  legends: {},
  categoryTokens: []
} as unknown as ScenePresentation;
