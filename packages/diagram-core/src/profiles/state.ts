import { DIAGRAM_NOTATION_VOCABULARY, type NotationBlock } from "../notation.js";
import type { Profile } from "../profile.js";

export const STATE_PROFILE_ID = "state@1" as const;

/** Pseudostates and composite regions of a lifecycle machine. */
export const STATE_KINDS = ["initial", "normal", "final", "composite"] as const;
export type StateKind = (typeof STATE_KINDS)[number];

export const STATE_TRANSITION_KINDS = ["normal", "retry", "error"] as const;
export type StateTransitionKind = (typeof STATE_TRANSITION_KINDS)[number];

/**
 * `state@1` — lifecycle / finite-state machine profile backed by
 * `diagram-notation@1`.
 *
 * `composite` is the only container: a composite state owns nested states
 * through the `substate` tree, while transitions stay flat so the flow layout
 * keeps one global ranking (`Archify` type 5, L4c1).
 */
export const stateProfile: Profile = {
  id: STATE_PROFILE_ID,
  name: "state",
  version: 1,
  completeness: "complete",
  entityTypes: [
    {
      id: "state",
      label: "State",
      container: true,
      attributes: [
        { name: "name", kind: "text", required: true, maxLength: 200 },
        { name: "kind", kind: "enum", values: STATE_KINDS },
        { name: "description", kind: "text", maxLength: 200 },
      ],
    },
  ],
  portTypes: [],
  relationTypes: [
    {
      id: "transition",
      label: "Transition",
      direction: "directed",
      roles: [
        { role: "source", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["state"] },
        { role: "target", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["state"] },
      ],
      attributes: [
        { name: "event", kind: "text", maxLength: 120 },
        { name: "guard", kind: "text", maxLength: 120 },
        { name: "action", kind: "text", maxLength: 120 },
        { name: "kind", kind: "enum", values: STATE_TRANSITION_KINDS },
        { name: "emphasis", kind: "enum", values: ["default", "emphasis"] },
      ],
    },
    {
      id: "substate",
      label: "Substate",
      direction: "directed",
      roles: [
        { role: "parent", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["state"] },
        { role: "child", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["state"] },
      ],
      hierarchy: {
        id: "stateComposition",
        shape: "tree",
        parentRole: "parent",
        childRole: "child",
      },
    },
  ],
  constraints: [
    {
      kind: "hierarchy",
      relationType: "substate",
      hierarchyId: "stateComposition",
      parentRole: "parent",
      childRole: "child",
    },
    { kind: "acyclic-hierarchy", hierarchyId: "stateComposition" },
    { kind: "max-entities-of-type", entityType: "state", max: 120 },
  ],
  limits: {
    maxEntities: 1000,
    maxRelations: 5000,
    maxEndpointsPerRelation: 2,
  },
  notes: [
    "Lifecycle / finite-state machine profile (non-BPMN) executing diagram-notation@1.",
    "`initial` and `final` are authored as state entities carrying `kind`, not as separate pseudostate types.",
  ],
};

/** Embedded `diagram-notation@1` block binding `state@1` types to visual roles. */
export const stateNotation: NotationBlock = {
  vocabulary: DIAGRAM_NOTATION_VOCABULARY,
  mode: "strict",
  entityTypes: {
    state: {
      role: "flow-node",
      nature: "activity",
      variant: {
        attribute: "kind",
        values: {
          initial: "start",
          normal: "task",
          final: "end",
          composite: "subprocess",
        },
        default: "task",
      },
    },
  },
  relationTypes: {
    transition: {
      encoding: "arrow",
      ends: "arrow",
      provisional: { attribute: "kind", equals: "retry" },
    },
    substate: {
      encoding: "containment",
    },
  },
};

/** Canonical transition label `event [guard] / action`, omitting absent parts. */
export function formatStateTransitionLabel(parts: {
  readonly event?: string | undefined;
  readonly guard?: string | undefined;
  readonly action?: string | undefined;
}): string | undefined {
  const head = [parts.event, parts.guard === undefined ? undefined : `[${parts.guard}]`]
    .filter((part): part is string => part !== undefined && part !== "")
    .join(" ");
  const tail = parts.action === undefined || parts.action === "" ? undefined : `/ ${parts.action}`;
  const label = [head, tail].filter((part): part is string => part !== undefined).join(" ");
  return label === "" ? undefined : label;
}
