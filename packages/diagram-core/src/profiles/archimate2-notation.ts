import {
  DIAGRAM_NOTATION_V2_VOCABULARY,
  type NotationBlockV2,
  type NotationNodeV2,
  type NotationV2LayerToken,
  type NotationV2Nature,
  type NotationV2Role,
  type NotationV2Shape,
} from "../notation-v2.js";
import { ARCHIMATE_CATALOGUE } from "./archimate-matrix.js";

const NODE_HOLDS: readonly NotationV2Role[] = ["notation-node", "notation-group", "notation-junction"];

const NODE_VISUALS: Readonly<Record<string, readonly [NotationV2Shape, string]>> = {
  "business-actor": ["rect-square", "actor"],
  "business-role": ["rect-square", "role"],
  "business-collaboration": ["rect-square", "collaboration"],
  "business-interface": ["rect-square", "interface"],
  "business-process": ["rect-rounded", "process"],
  "business-function": ["rect-rounded", "function"],
  "business-interaction": ["rect-rounded", "interaction"],
  "business-event": ["rect-rounded", "event"],
  "business-service": ["rect-rounded", "service"],
  "business-object": ["rect-top-band", "object"],
  contract: ["rect-double-band", "contract"],
  representation: ["rect-wave", "representation"],
  product: ["rect-split-band", "product"],

  "application-component": ["rect-square", "component"],
  "application-collaboration": ["rect-square", "collaboration"],
  "application-interface": ["rect-square", "interface"],
  "application-process": ["rect-rounded", "process"],
  "application-function": ["rect-rounded", "function"],
  "application-interaction": ["rect-rounded", "interaction"],
  "application-event": ["rect-rounded", "event"],
  "application-service": ["rect-rounded", "service"],
  "data-object": ["rect-top-band", "object"],

  node: ["box-3d", "node"],
  device: ["box-3d", "device"],
  "system-software": ["rect-square", "system-software"],
  "technology-collaboration": ["rect-square", "collaboration"],
  "technology-interface": ["rect-square", "interface"],
  "communication-network": ["rect-square", "communication-network"],
  path: ["rect-square", "path"],
  "technology-process": ["rect-rounded", "process"],
  "technology-function": ["rect-rounded", "function"],
  "technology-interaction": ["rect-rounded", "interaction"],
  "technology-event": ["rect-rounded", "event"],
  "technology-service": ["rect-rounded", "service"],
  artifact: ["rect-dogear", "artifact"],

  equipment: ["box-3d", "equipment"],
  facility: ["box-3d", "facility"],
  "distribution-network": ["rect-square", "distribution-network"],
  material: ["rect-square", "material"],

  stakeholder: ["rect-chamfered", "role"],
  driver: ["rect-chamfered", "driver"],
  assessment: ["rect-chamfered", "assessment"],
  goal: ["rect-chamfered", "goal"],
  outcome: ["rect-chamfered", "outcome"],
  principle: ["rect-chamfered", "principle"],
  requirement: ["rect-chamfered", "requirement"],
  constraint: ["rect-chamfered", "constraint"],
  meaning: ["rect-chamfered", "meaning"],
  value: ["rect-chamfered", "value"],

  resource: ["rect-square", "resource"],
  capability: ["rect-rounded", "capability"],
  "value-stream": ["rect-rounded", "value-stream"],
  "course-of-action": ["rect-rounded", "course-of-action"],

  "work-package": ["rect-rounded", "work-package"],
  deliverable: ["rect-wave", "representation"],
  "implementation-event": ["rect-rounded", "event"],
  plateau: ["rect-square", "plateau"],
  gap: ["rect-square", "gap"],

  location: ["rect-square", "location"],
};

function buildEntityTypes(): Readonly<Record<string, NotationNodeV2>> {
  const out: Record<string, NotationNodeV2> = {};
  for (const concept of ARCHIMATE_CATALOGUE) {
    if (concept.id === "grouping") {
      out[concept.id] = {
        role: "notation-group",
        nature: "composite",
        shape: "frame-dashed-tab",
        layerToken: "grouping",
        holds: [...NODE_HOLDS],
      };
      continue;
    }
    if (concept.id === "junction") {
      out[concept.id] = {
        role: "notation-junction",
        nature: "other",
        shape: "circle-junction",
        layerToken: "junction",
        variant: { attribute: "operator", values: { and: "and", or: "or" }, default: "and" },
        icon: {
          attribute: "operator",
          values: { and: "junction-and", or: "junction-or" },
          default: "junction-and",
        },
      };
      continue;
    }
    const visual = NODE_VISUALS[concept.id];
    if (visual === undefined) {
      throw new Error(`Missing ArchiMate notation visual mapping for ${concept.id}`);
    }
    const [shape, icon] = visual;
    const layer = concept.layer as NotationV2LayerToken | "none";
    const layerToken: NotationNodeV2["layerToken"] =
      layer === "none"
        ? "location"
        : { attribute: "layer", values: { [layer]: layer }, default: layer };
    out[concept.id] = {
      role: "notation-node",
      nature: concept.aspect as NotationV2Nature,
      shape,
      layerToken,
      icon,
      holds: [...NODE_HOLDS],
    };
  }
  return out;
}

/** Embedded `diagram-notation@2` block binding all 61 ArchiMate 3.2 concepts and 12 relationships. */
export const archimate2Notation: NotationBlockV2 = {
  vocabulary: DIAGRAM_NOTATION_V2_VOCABULARY,
  mode: "strict",
  entityTypes: buildEntityTypes(),
  relationTypes: {
    composition: {
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "diamond-filled",
      endEnd: "none",
      nestable: true,
    },
    aggregation: {
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "diamond-hollow",
      endEnd: "none",
      nestable: true,
    },
    assignment: {
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "dot-filled",
      endEnd: "arrow",
      nestable: true,
    },
    realization: {
      encoding: "arrow",
      strokeStyle: "dashed",
      startEnd: "none",
      endEnd: "triangle-hollow",
    },
    serving: {
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "none",
      endEnd: "arrow-open",
    },
    access: {
      encoding: "arrow",
      strokeStyle: "dotted",
      startEnd: {
        attribute: "accessMode",
        values: { read: "arrow-open-sm", "read-write": "arrow-open-sm", write: "none", unspecified: "none" },
        default: "none",
      },
      endEnd: {
        attribute: "accessMode",
        values: { write: "arrow-open-sm", "read-write": "arrow-open-sm", read: "none", unspecified: "none" },
        default: "none",
      },
    },
    influence: {
      encoding: "arrow",
      strokeStyle: "dashed",
      startEnd: "none",
      endEnd: "arrow-open",
      endLabelAttribute: "strength",
    },
    triggering: {
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "none",
      endEnd: "arrow",
    },
    flow: {
      encoding: "arrow",
      strokeStyle: "dashed",
      startEnd: "none",
      endEnd: "arrow",
    },
    specialization: {
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "none",
      endEnd: "triangle-hollow",
    },
    association: {
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "none",
      endEnd: {
        attribute: "directed",
        values: { true: "arrow-half-open", false: "none" },
        default: "none",
      },
    },
    groupingContainment: {
      encoding: "containment",
    },
  },
};
