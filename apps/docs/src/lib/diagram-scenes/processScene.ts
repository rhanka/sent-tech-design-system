/**
 * The anonymised `process@1` scene the process page mounts: a case-handling
 * workflow in three swimlanes, six steps and five transitions.
 *
 * `process@1` numbers its steps itself — the engine derives `1`, `2`, `2a`…
 * from the transitions — so the page does not author a numbered flow here:
 * the numbers the figure paints are the profile's own, which is the point the
 * page makes. No client content: the lanes are roles, the steps are verbs.
 */
import { CURRENT_SCHEMA_VERSION, occurrenceRef } from "@sentropic/diagram-core";
import type { OccurrenceRef } from "@sentropic/diagram-core";
import type { SceneDocument } from "@sentropic/design-system-svelte";
import { e, ends, q, t } from "./sceneJson";

const PROFILE = "process@1";

/** One swimlane, in reading order. */
interface Lane {
  readonly id: string;
  readonly title: string;
}

/** One step: its lane, its shape, and what it does. */
interface Step {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly kind: "task" | "start" | "end" | "decision" | "subprocess";
  readonly lane: string;
  /** The role colour the step is painted with; the legend groups by it. */
  readonly category: string;
}

/** One transition between two steps. */
interface Transition {
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly kind?: "normal" | "retry" | "exception";
}

const LANES: readonly Lane[] = [
  { id: "intake", title: "Accueil" },
  { id: "review", title: "Instruction" },
  { id: "decision", title: "Décision" }
];

const STEPS: readonly Step[] = [
  { id: "receive", title: "Recevoir la demande", subtitle: "Guichet unique", kind: "start", lane: "intake", category: "deposit" },
  { id: "check", title: "Vérifier les pièces", subtitle: "Liste de contrôle", kind: "task", lane: "intake", category: "deposit" },
  { id: "assess", title: "Instruire", subtitle: "Deux regards", kind: "task", lane: "review", category: "review" },
  { id: "complete", title: "Pièces complètes ?", subtitle: "Aller-retour", kind: "decision", lane: "review", category: "review" },
  { id: "decide", title: "Décider", subtitle: "Commission", kind: "task", lane: "decision", category: "decide" },
  { id: "notify", title: "Notifier", subtitle: "Courrier type", kind: "end", lane: "decision", category: "decide" }
];

const TRANSITIONS: readonly Transition[] = [
  { from: "receive", to: "check", label: "dépose" },
  { from: "check", to: "assess", label: "transmet" },
  { from: "assess", to: "complete", label: "rend un avis" },
  { from: "complete", to: "assess", label: "demande une pièce", kind: "retry" },
  { from: "complete", to: "decide", label: "complète" },
  { from: "decide", to: "notify", label: "notifie" }
];

const entityId = (id: string) => `entity:proc-${id}`;

export const processDocument = {
  documentId: "document:diagram-process",
  schemaVersion: CURRENT_SCHEMA_VERSION,
  revision: 1,
  profileRefs: [PROFILE],
  typeDefinitions: {},
  entities: Object.fromEntries([
    ...LANES.map((lane, order) => [
      entityId(lane.id),
      {
        id: entityId(lane.id),
        profile: PROFILE,
        type: "lane",
        attributes: { name: t(lane.title), order: q(order, "index") }
      }
    ]),
    ...STEPS.map((step) => [
      entityId(step.id),
      {
        id: entityId(step.id),
        profile: PROFILE,
        type: "step",
        attributes: {
          name: t(step.title),
          subtitle: t(step.subtitle),
          kind: e(step.kind),
          category: t(step.category)
        }
      }
    ])
  ]),
  relations: Object.fromEntries([
    ...STEPS.map((step) => [
      `relation:proc-inlane-${step.id}`,
      {
        id: `relation:proc-inlane-${step.id}`,
        profile: PROFILE,
        type: "inLane",
        endpoints: ends(["lane", entityId(step.lane)], ["step", entityId(step.id)]),
        attributes: {}
      }
    ]),
    ...TRANSITIONS.map((transition) => [
      `relation:proc-${transition.from}-${transition.to}`,
      {
        id: `relation:proc-${transition.from}-${transition.to}`,
        profile: PROFILE,
        type: "transition",
        endpoints: ends(["source", entityId(transition.from)], ["target", entityId(transition.to)]),
        attributes: { label: t(transition.label), kind: e(transition.kind ?? "normal") }
      }
    ])
  ]),
  ports: {},
  resources: {},
  extensions: []
} as unknown as SceneDocument;

/**
 * What the page calls each step, for its captions and its log lines. The
 * step number itself belongs to the profile, not to this table: the page
 * reads it back from the layout instead of repeating it.
 */
export const processStepLabels: Readonly<Record<string, string>> = Object.fromEntries(
  STEPS.map((step) => [entityId(step.id), step.title])
);

/** The lane titles, in reading order, as the page captions them. */
export const processLaneTitles: readonly string[] = LANES.map((lane) => lane.title);
/** The steps of the scene, as the occurrence ids a fold puts away. */
export const processSteps: readonly OccurrenceRef[] = STEPS.map((step) => occurrenceRef(`e.proc-${step.id}`));
