import { DIAGRAM_NOTATION_VOCABULARY, type NotationBlock } from "../notation.js";
import type { Profile } from "../profile.js";

export const DATAFLOW_PROFILE_ID = "dataflow@1" as const;
export const DATAFLOW_NODE_KINDS = ["source", "transform", "store", "sink", "document"] as const;
export type DataflowNodeKind = (typeof DATAFLOW_NODE_KINDS)[number];

export const DATAFLOW_FLOW_KINDS = ["stream", "batch", "reference"] as const;
export type DataflowFlowKind = (typeof DATAFLOW_FLOW_KINDS)[number];

/**
 * `dataflow@1` — qualitative pipeline / lineage profile backed by `diagram-notation@1`.
 *
 * `stage` omits `container: true` deliberately so steps rank globally on a
 * single level and stages project as cross-axis bands, mirroring `process@1`.
 */
export const dataflowProfile: Profile = {
  id: DATAFLOW_PROFILE_ID,
  name: "dataflow",
  version: 1,
  completeness: "complete",
  entityTypes: [
    {
      id: "node",
      label: "Node",
      attributes: [
        { name: "name", kind: "text", required: true, maxLength: 200 },
        { name: "kind", kind: "enum", values: DATAFLOW_NODE_KINDS },
        { name: "format", kind: "text", maxLength: 120 },
      ],
    },
    {
      id: "stage",
      label: "Stage",
      attributes: [
        { name: "name", kind: "text", required: true, maxLength: 200 },
        { name: "order", kind: "quantity", units: ["index"], integer: true, min: 0 },
      ],
    },
  ],
  portTypes: [],
  relationTypes: [
    {
      id: "flow",
      label: "Flow",
      direction: "directed",
      roles: [
        { role: "source", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["node"] },
        { role: "target", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["node"] },
      ],
      attributes: [
        { name: "label", kind: "text", maxLength: 120 },
        { name: "payload", kind: "text", maxLength: 200 },
        { name: "frequency", kind: "text", maxLength: 80 },
        { name: "kind", kind: "enum", values: DATAFLOW_FLOW_KINDS },
      ],
    },
    {
      id: "inStage",
      label: "In stage",
      direction: "directed",
      roles: [
        { role: "stage", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["stage"] },
        { role: "node", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["node"] },
      ],
      hierarchy: {
        id: "stageMembership",
        shape: "tree",
        parentRole: "stage",
        childRole: "node",
      },
    },
  ],
  constraints: [
    {
      kind: "hierarchy",
      relationType: "inStage",
      hierarchyId: "stageMembership",
      parentRole: "stage",
      childRole: "node",
    },
    { kind: "acyclic-hierarchy", hierarchyId: "stageMembership" },
  ],
  limits: {
    maxEntities: 1000,
    maxRelations: 5000,
    maxEndpointsPerRelation: 2,
  },
  notes: [
    "Qualitative pipeline/lineage profile (ETL/ELT, data flow) executing diagram-notation@1.",
  ],
};

/** Embedded `diagram-notation@1` block binding `dataflow@1` types to visual roles. */
export const dataflowNotation: NotationBlock = {
  vocabulary: DIAGRAM_NOTATION_VOCABULARY,
  mode: "strict",
  entityTypes: {
    node: {
      role: "flow-node",
      nature: "data",
      variant: {
        attribute: "kind",
        values: {
          source: "data",
          transform: "data",
          store: "data",
          sink: "data",
          document: "document",
        },
        default: "data",
      },
    },
    stage: {
      role: "lane",
      nature: "responsibility",
      holds: ["flow-node"],
    },
  },
  relationTypes: {
    flow: {
      encoding: "arrow",
      ends: "arrow",
      provisional: { attribute: "kind", equals: "reference" },
    },
    inStage: {
      encoding: "containment",
    },
  },
};
