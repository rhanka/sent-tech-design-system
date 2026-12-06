// The numbered flows the architecture page demonstrates.
//
// The governance scene is an architectural document: its relations are
// `contains` and `link`. A numbered flow is authored on top of it — a
// `flow-scenario` entity the figure puts on its scenario control, and
// `flow-step` relations carrying `step`, `scenario`, `kind` and a label.
//
// A step only becomes a numbered mark on the drawing when it runs between two
// cards the same container already holds, side by side: the step is then an
// *internal* target (the figure steps on the box). A step between two
// containers becomes a plain arrow, after the engine reroutes it along the
// layout spine, and the scene would then force those containers open to draw
// its cards — which the fold interaction next to it contradicts. A link the
// source document does not draw gets no route at all from the engine, so
// inventing links here would add arrows the authored scene never had.
//
// The scenarios therefore run inside one container each, on cards the source
// draws. The source keeps its containers small — two cards under the socle, two
// under Engram, four under the design system — so a scenario is a short loop
// between two cards, which is what the figure numbers:
//
//   socle    → l'API remet la requête au workflow, le workflow rend la réponse ;
//   savoir   → l'ontologie validée est versée à la mémoire, la mémoire la cite ;
//   décision → le diagramme, ses annotations, les composants, le dossier, puis
//              retour au diagramme.
//
// Nothing here touches `governance-scene.json`: the source document stays the
// owner's, and `governance.ts` composes these scenarios onto it.
import type { Entity, Relation, SemanticDocument } from "@sentropic/diagram-core";
import { withFlowTypes } from "@sentropic/diagram-core";

/** One authored step: the two cards it runs between, and what it does. */
interface StepSpec {
  /** The card the step leaves. */
  readonly from: string;
  /** The card the step reaches. */
  readonly to: string;
  /** The step's own label, shown by the figure's description and its badge. */
  readonly label: string;
  /** The figure's `sync` / `async` / `reply` reading of the step. */
  readonly kind: "sync" | "async" | "reply";
}

interface ScenarioSpec {
  /** The scenario entity id; it is also what `onScenarioChange` reports. */
  readonly id: string;
  /** The label the figure shows in its scenario control. */
  readonly label: string;
  /** 1-based order when several scenarios share a document. */
  readonly order: number;
  /** The steps, in their authored order; the index is the step number. */
  readonly steps: readonly StepSpec[];
}

const MESH: ScenarioSpec = {
  id: "entity:flow-socle",
  label: "Socle · une requête de bout en bout",
  order: 1,
  steps: [
    { from: "entity:cm-apis", to: "entity:cm-workflow", label: "L'API remet la requête au workflow", kind: "sync" },
    { from: "entity:cm-workflow", to: "entity:cm-apis", label: "Le workflow rend la réponse à l'API", kind: "reply" }
  ]
};

const KNOWLEDGE: ScenarioSpec = {
  id: "entity:flow-savoir",
  label: "Savoir · d'une ontologie validée à la mémoire",
  order: 2,
  steps: [
    { from: "entity:eng-ontologies", to: "entity:eng-memory", label: "L'ontologie validée est versée", kind: "sync" },
    { from: "entity:eng-memory", to: "entity:eng-ontologies", label: "La mémoire cite son ontologie", kind: "sync" }
  ]
};

const DECISION: ScenarioSpec = {
  id: "entity:flow-decision",
  label: "Décision · du diagramme au dossier",
  order: 3,
  steps: [
    { from: "entity:ds-diagram", to: "entity:ds-annotations", label: "Le diagramme reçoit ses annotations", kind: "sync" },
    { from: "entity:ds-annotations", to: "entity:ds-components", label: "Les annotations nomment les composants", kind: "sync" },
    { from: "entity:ds-components", to: "entity:ds-dossier", label: "Les composants composent le dossier", kind: "sync" },
    { from: "entity:ds-dossier", to: "entity:ds-diagram", label: "Le dossier renvoie au diagramme", kind: "reply" }
  ]
};

export const governanceScenarios: readonly ScenarioSpec[] = [MESH, KNOWLEDGE, DECISION];

/** The scenario the page mounts as the figure's controlled filter. */
export const governanceScenarioId: string = MESH.id;

/** What the page calls each scenario, for its log lines and its captions. */
export const governanceScenarioLabels: Readonly<Record<string, string>> = Object.fromEntries(
  governanceScenarios.map((scenario) => [scenario.id, scenario.label])
);

const suffixOf = (scenario: ScenarioSpec): string => scenario.id.slice("entity:".length);

/** The relation id a step gets: stable, and readable in the event log. */
const stepId = (scenario: ScenarioSpec, number: number): string => `relation:flow.${suffixOf(scenario)}.${number}`;

/** Every step the scenario filter applies, in order, as relation ids. */
export const governanceScenarioSteps: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  governanceScenarios.map((scenario) => [
    scenario.id,
    scenario.steps.map((_, index) => stepId(scenario, index + 1))
  ])
);

/**
 * Every authored step, keyed by the flow-step relation the figure reports.
 * `ordinal` is the step's 0-based position in its own scenario, the index the
 * figure's `StepChange` carries.
 */
export const governanceSteps: Readonly<
  Record<string, { readonly scenario: string; readonly label: string; readonly ordinal: number }>
> = Object.fromEntries(
  governanceScenarios.flatMap((scenario) =>
    scenario.steps.map((step, index) => [
      stepId(scenario, index + 1),
      { scenario: scenario.id, label: step.label, ordinal: index }
    ])
  )
);

const scenarioEntity = (scenario: ScenarioSpec): Entity =>
  ({
    id: scenario.id,
    profile: "generic@2",
    type: "flow-scenario",
    attributes: {
      name: { kind: "text", value: scenario.label },
      order: { kind: "quantity", value: scenario.order, unit: "unit" }
    }
  }) as unknown as Entity;

const stepRelation = (scenario: ScenarioSpec, step: StepSpec, number: number): Relation =>
  ({
    id: stepId(scenario, number),
    profile: "generic@2",
    type: "flow-step",
    endpoints: [
      { role: "source", target: step.from },
      { role: "target", target: step.to }
    ],
    attributes: {
      step: { kind: "quantity", value: number, unit: "unit" },
      scenario: { kind: "reference", value: scenario.id },
      kind: { kind: "enum", value: step.kind },
      label: { kind: "text", value: step.label }
    }
  }) as unknown as Relation;

/**
 * The scene's document with the numbered flows composed on top.
 *
 * `withFlowTypes` declares `flow-step` and `flow-scenario` for `generic@2` —
 * the same pass the engine runs — so the composed document validates as it is
 * and the page carries no hand-written copy of those definitions.
 */
export function withGovernanceFlows(document: SemanticDocument): SemanticDocument {
  const typed = withFlowTypes(document).document;
  return {
    ...typed,
    entities: {
      ...typed.entities,
      ...Object.fromEntries(governanceScenarios.map((scenario) => [scenario.id, scenarioEntity(scenario)]))
    },
    relations: {
      ...typed.relations,
      ...Object.fromEntries(
        governanceScenarios.flatMap((scenario) =>
          scenario.steps.map((step, index) => [stepId(scenario, index + 1), stepRelation(scenario, step, index + 1)])
        )
      )
    }
  };
}
