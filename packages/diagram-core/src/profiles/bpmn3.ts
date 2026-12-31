import type { AttributeSchema } from "../attributes.js";
import type { Profile, RelationRoleDeclaration, RelationTypeDeclaration } from "../profile.js";

export const BPMN3_PROFILE_ID = "bpmn@3" as const;

const DATA_SOURCE_LIMIT = 12_000;
const connectors = ["SequenceFlow", "MessageFlow", "Association", "DataInputAssociation", "DataOutputAssociation"];
const connectorEntities = new Set([...connectors, "DataAssociation"]);

const entity = (role: string, entityTypes: readonly string[]): RelationRoleDeclaration => ({
  role, targets: ["entity"], entityTypes, cardinality: { min: 1, max: 1 },
});
const link = (role: string, relationTypes: readonly string[]): RelationRoleDeclaration => ({
  role, targets: ["relation"], relationTypes, cardinality: { min: 1, max: 1 },
});
const either = (role: string, entityTypes: readonly string[], relationTypes: readonly string[]): RelationRoleDeclaration => ({
  ...entity(role, entityTypes), targets: ["entity", "relation"], relationTypes,
});

const mappingRoles = (eventType: string): readonly RelationRoleDeclaration[] => [
  entity("owner", ["Activity", eventType]),
  { ...entity("source", ["ItemAwareElement"]), cardinality: { min: 0, max: DATA_SOURCE_LIMIT } },
  entity("target", ["ItemAwareElement"]),
];

// Fields represented by roles in the editable model. 'artifacts' on a
// Collaboration is separate from the content of a process or subprocess.
const replacedFields: Readonly<Record<string, readonly string[]>> = {
  Activity: ["default", "boundaryEventRefs", "dataInputAssociations", "dataOutputAssociations"],
  BoundaryEvent: ["attachedToRef"],
  CatchEvent: ["dataOutputAssociations"],
  ComplexGateway: ["default"],
  ExclusiveGateway: ["default"],
  FlowElementsContainer: ["flowElements"],
  FlowNode: ["incoming", "outgoing"],
  InclusiveGateway: ["default"],
  Lane: ["flowNodeRef"],
  Process: ["flowElements", "artifacts"],
  SubChoreography: ["artifacts"],
  SubProcess: ["artifacts"],
  ThrowEvent: ["dataInputAssociations"],
};

function connectorReference(schema: AttributeSchema): AttributeSchema {
  // Catalogue references outside the editable roles, such as a conversation's
  // messageFlowRefs, still name the same connector under its relation identity.
  if (schema.kind === "reference" && schema.targetTypes?.every(type => connectorEntities.has(type))) {
    return { ...schema, refKind: "relation" };
  }
  if (schema.kind === "collection" && schema.item.kind === "reference" &&
      schema.item.targetTypes?.every(type => connectorEntities.has(type))) {
    return { ...schema, item: { ...schema.item, refKind: "relation" } };
  }
  return schema;
}

/** Derive the editable catalogue from the pinned descriptor used by bpmn@2. */
export function createEditableBpmnProfile(catalogue: Profile): Profile {
  const declared = new Map(catalogue.entityTypes.map(type => [type.id, type]));
  function attributes(type: string): AttributeSchema[] {
    const declaration = declared.get(type);
    if (!declaration) throw new Error(`Missing BPMN descriptor type ${type}`);
    const fields = new Map<string, AttributeSchema>();
    for (const parent of declaration.supertypes ?? []) {
      for (const field of attributes(parent)) fields.set(field.name, field);
    }
    for (const field of declaration.attributes) fields.set(field.name, field);
    return [...fields.values()].filter(field => field.name !== "sourceRef" && field.name !== "targetRef");
  }
  function connector(id: string, roles: readonly RelationRoleDeclaration[]): RelationTypeDeclaration {
    return { id, label: declared.get(id)!.label, direction: "directed", roles, attributes: attributes(id) };
  }

  return {
    ...catalogue,
    id: BPMN3_PROFILE_ID,
    version: 3,
    entityTypes: catalogue.entityTypes.filter(type => !connectorEntities.has(type.id)).map(type => ({
      ...type,
      attributes: type.attributes
        .filter(field => !replacedFields[type.id]?.includes(field.name))
        .map(connectorReference),
    })),
    relationTypes: [
      connector("SequenceFlow", [entity("source", ["FlowNode"]), entity("target", ["FlowNode"])]),
      connector("MessageFlow", [entity("source", ["InteractionNode"]), entity("target", ["InteractionNode"])]),
      connector("Association", [
        either("source", ["BaseElement"], connectors), either("target", ["BaseElement"], connectors),
      ]),
      connector("DataInputAssociation", mappingRoles("ThrowEvent")),
      connector("DataOutputAssociation", mappingRoles("CatchEvent")),
      {
        id: "Content", label: "Content", direction: "directed",
        roles: [entity("parent", ["FlowElementsContainer"]), either("child", ["FlowElement", "Artifact"], ["SequenceFlow", "Association"])],
      },
      {
        id: "LaneMember", label: "Lane member", direction: "directed",
        roles: [entity("lane", ["Lane"]), entity("member", ["FlowNode"])],
      },
      {
        id: "BorderAttachment", label: "Border attachment", direction: "directed",
        roles: [entity("event", ["BoundaryEvent"]), entity("activity", ["Activity"])],
      },
      {
        id: "DefaultFlow", label: "Default flow", direction: "directed",
        roles: [entity("owner", ["Activity", "ComplexGateway", "ExclusiveGateway", "InclusiveGateway"]), link("flow", ["SequenceFlow"])],
      },
    ],
    limits: { maxEndpointsPerRelation: DATA_SOURCE_LIMIT + 2 },
    notes: ["Editable BPMN semantic model. bpmn@2 remains available for saved descriptor documents."],
  };
}
