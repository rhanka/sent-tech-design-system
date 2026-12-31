import { describe, expect, it } from "vitest";
import {
  BPMN3_PROFILE_ID,
  applyInverse,
  applyTransaction,
  bpmn3Profile,
  createView,
  entityRef,
  m3ProfileRegistry,
  occurrenceRef,
  relationRef,
  SCOPED_CONSTRAINTS_ADAPTER,
  serialiseState,
  shippedExecutorBindings,
  text,
  validateDocument,
  validateProfile,
  validateState,
  viewRef,
  type DiagramState,
  type EntityOccurrence,
  type Profile,
} from "../src/index.js";
import { distinctErrorCodes } from "./fixtures.js";
import { bpmn2Profile, bpmnDescriptorVirtualProperties } from "../src/profiles/generated/bpmn.js";
import { baseDocument, ent, rel, scopedOptions } from "./m3-helpers.js";

const profile = BPMN3_PROFILE_ID;
const options = { registry: m3ProfileRegistry, bindings: shippedExecutorBindings };
const entities = Object.fromEntries(
  Object.entries({
    start: "StartEvent", task: "UserTask", end: "EndEvent", pool: "Participant",
    note: "TextAnnotation", process: "Process", lane: "Lane", border: "BoundaryEvent",
    data: "DataObjectReference", input: "DataInput", output: "DataOutput",
    condition: "FormalExpression", gateway: "ExclusiveGateway",
  }).map(([key, type]) => [entityRef(key), ent(key, profile, type)]),
);

const ends = (source: string, target: string) => [
  { role: "source", target: source }, { role: "target", target },
];
const flow = rel("flow", profile, "SequenceFlow", ends("entity:gateway", "entity:task"));
const doc = { ...baseDocument([profile]), entities, relations: { [flow.id]: flow } };

const input = [
  { role: "owner", target: "entity:task" }, ...ends("entity:data", "entity:input"),
];
const output = [
  { role: "owner", target: "entity:task" }, ...ends("entity:output", "entity:data"),
];
const pair = (firstRole: string, first: string, secondRole: string, second: string) => [
  { role: firstRole, target: first }, { role: secondRole, target: second },
];

describe("BPMN editable relation declarations", () => {
  it("ships a valid profile whose connectors are relation types", () => {
    expect(m3ProfileRegistry.get(profile)).toBe(bpmn3Profile);
    expect(validateProfile(bpmn3Profile, SCOPED_CONSTRAINTS_ADAPTER, m3ProfileRegistry)).toEqual([]);
    for (const name of ["SequenceFlow", "MessageFlow", "ConversationLink", "Association",
      "DataAssociation", "DataInputAssociation", "DataOutputAssociation"]) {
      expect(bpmn3Profile.entityTypes.some(type => type.id === name)).toBe(false);
    }
  });

  it.each([
    ["SequenceFlow", ends("entity:start", "entity:task"), ends("entity:start", "entity:note")],
    ["MessageFlow", ends("entity:task", "entity:pool"), ends("entity:lane", "entity:pool")],
    ["Association", ends("entity:note", "relation:flow"), ends("port:missing", "relation:flow")],
    ["DataInputAssociation", input, input.map(end => end.role === "owner" ? { ...end, target: "entity:pool" } : end)],
    ["DataOutputAssociation", output, output.filter(end => end.role !== "target")],
    ["Content", pair("parent", "entity:process", "child", "entity:task"),
      pair("parent", "entity:lane", "child", "entity:task")],
    ["LaneMember", pair("lane", "entity:lane", "member", "entity:task"),
      pair("lane", "entity:lane", "member", "entity:note")],
    ["BorderAttachment", pair("event", "entity:border", "activity", "entity:task"),
      pair("event", "entity:start", "activity", "entity:task")],
    ["DefaultFlow", pair("owner", "entity:gateway", "flow", "relation:flow"),
      pair("owner", "entity:gateway", "flow", "relation:message")],
  ] as const)("validates %s endpoints in whole documents", (type, accepted, refused) => {
    const message = rel("message", profile, "MessageFlow", ends("entity:task", "entity:pool"));
    const documentWith = (endpoints: typeof accepted | typeof refused) => ({
      ...doc,
      relations: { ...doc.relations, [message.id]: message, [relationRef("link")]: rel("link", profile, type, endpoints) },
    });
    expect(validateDocument(documentWith(accepted), options)).toEqual([]);
    expect(distinctErrorCodes(validateDocument(documentWith(refused), options))).toEqual([
      type === "DataOutputAssociation" ? "endpoint-cardinality-violation" : "endpoint-target-not-allowed",
    ]);
  });

  it("accepts an input mapping with no source and adds no artificial endpoint", () => {
    const mapping = rel("mapping", profile, "DataInputAssociation", input.filter(end => end.role !== "source"));
    expect(validateDocument({ ...doc, relations: { [mapping.id]: mapping } }, options)).toEqual([]);
  });

  it("keeps conditions on sequence flows and validates their expression references", () => {
    const condition = { kind: "reference", value: entityRef("condition") } as const;
    const conditioned = { ...flow, attributes: { conditionExpression: condition } };
    expect(validateDocument({ ...doc, relations: { [flow.id]: conditioned } }, options)).toEqual([]);

    const invalid = { ...conditioned, attributes: { conditionExpression: { ...condition, value: entityRef("task") } } };
    expect(validateDocument({ ...doc, relations: { [flow.id]: invalid } }, options)).not.toEqual([]);

    const message = rel("message", profile, "MessageFlow", ends("entity:task", "entity:pool"), conditioned.attributes);
    expect(distinctErrorCodes(validateDocument({ ...doc, relations: { [message.id]: message } }, options)))
      .toEqual(["attribute-not-in-schema"]);
  });

  it("reconnects a saved flow by its relation identity and can undo the change", () => {
    const saved = serialiseState({ document: doc, views: {} });
    const state: DiagramState = JSON.parse(saved);
    const changed = applyTransaction(state, {
      commandId: "reconnect-flow",
      baseRevision: state.document.revision,
      author: "test",
      commands: [{
        kind: "update-relation", relation: flow.id,
        endpoints: flow.endpoints.map(end => end.role === "target" ? { ...end, target: entityRef("end") } : end),
      }],
    }, options);
    if (changed.status !== "applied") throw new Error(JSON.stringify(changed.diagnostics));
    const reopened: DiagramState = JSON.parse(serialiseState(changed.state));
    expect(reopened.document.relations[flow.id]?.endpoints).toEqual(ends("entity:gateway", "entity:end"));
    expect(validateState(reopened, options)).toEqual([]);
    if (changed.inverse.kind !== "invertible") throw new Error("Expected invertible reconnect");
    const undone = applyInverse(reopened, changed.inverse, { commandId: "undo-reconnect-flow" }, options);
    if (undone.status !== "applied") throw new Error(JSON.stringify(undone.diagnostics));
    expect(undone.state.document.relations).toEqual(state.document.relations);
  });

  it("refuses a sequence flow across different containers and a default flow owned by another source", () => {
    const sub = ent("sub", profile, "SubProcess");
    const inProcess = rel("in-process", profile, "Content", pair("parent", "entity:process", "child", "entity:gateway"));
    const inSub = rel("in-sub", profile, "Content", pair("parent", sub.id, "child", "entity:task"));
    const sameProcess = rel("same-process", profile, "Content", pair("parent", "entity:process", "child", "entity:task"));
    expect(distinctErrorCodes(validateDocument({
      ...doc,
      entities: { ...doc.entities, [sub.id]: sub },
      relations: { ...doc.relations, [inProcess.id]: inProcess, [inSub.id]: inSub },
    }, options))).toEqual(["endpoint-target-not-allowed"]);
    expect(validateDocument({
      ...doc,
      relations: { ...doc.relations, [inProcess.id]: inProcess, [sameProcess.id]: sameProcess },
    }, options)).toEqual([]);

    const wrongOwner = rel("default", profile, "DefaultFlow", pair("owner", "entity:task", "flow", flow.id));
    expect(distinctErrorCodes(validateDocument({
      ...doc,
      relations: { ...doc.relations, [wrongOwner.id]: wrongOwner },
    }, options))).toEqual(["endpoint-target-not-allowed"]);

    const validDefault = rel("default", profile, "DefaultFlow", pair("owner", "entity:gateway", "flow", flow.id));
    const withDefault: DiagramState = {
      document: { ...doc, relations: { ...doc.relations, [validDefault.id]: validDefault } },
      views: {},
    };
    expect(validateState(withDefault, options)).toEqual([]);
    const movedSource = applyTransaction(withDefault, {
      commandId: "break-default-source",
      baseRevision: withDefault.document.revision,
      author: "test",
      commands: [{
        kind: "update-relation",
        relation: flow.id,
        endpoints: rel("flow", profile, "SequenceFlow", ends("entity:start", "entity:task")).endpoints,
      }],
    }, options);
    expect(movedSource.status).toBe("rejected");
  });
});

const ref = (value: string) => ({ kind: "reference", value }) as const;
const refs = (...values: string[]) => ({ kind: "collection", items: values.map(ref) }) as const;

describe("BPMN relation reference and ownership repairs", () => {
  it("checks relation references against the declared type and profile", () => {
    const foreign: Profile = {
      ...bpmn3Profile, id: "foreign@3",
      entityTypes: [], relationTypes: [{ id: "MessageFlow", label: "Foreign flow", direction: "directed", roles: [] }],
    };
    const message = rel("message", profile, "MessageFlow", ends("entity:task", "entity:pool"));
    const foreignMessage = rel("foreign", foreign.id, "MessageFlow", []);
    const documentWith = (target: string) => ({
      ...doc,
      profileRefs: [profile, foreign.id],
      entities: { ...doc.entities, "entity:collab": ent("collab", profile, "Collaboration", {
        messageFlows: refs(target),
      }) },
      relations: { ...doc.relations, [message.id]: message, [foreignMessage.id]: foreignMessage },
    });
    const registryOptions = scopedOptions([bpmn3Profile, foreign]);
    expect(validateDocument(documentWith(message.id), registryOptions)).toEqual([]);
    for (const target of [flow.id, foreignMessage.id]) {
      expect(validateDocument(documentWith(target), registryOptions)).toEqual([
        expect.objectContaining({ code: "reference-target-type", path: "entities.entity:collab.attributes.messageFlows[0]" }),
      ]);
    }
    const association = ent("association", profile, "MessageFlowAssociation", { innerMessageFlowRef: ref(flow.id) });
    expect(validateDocument({ ...doc, entities: { ...doc.entities, [association.id]: association } }, options)).toEqual([
      expect.objectContaining({ code: "reference-target-type", path: "entities.entity:association.attributes.innerMessageFlowRef" }),
    ]);
  });

  it("refuses profile declarations that reference an undeclared relation type", () => {
    const undeclared = { kind: "reference", refKind: "relation", targetTypes: ["Undeclared"] } as const;
    const invalid: Profile = {
      ...bpmn3Profile,
      entityTypes: [{ id: "Probe", label: "Probe", attributes: [
        { name: "scalar", ...undeclared },
        { name: "list", kind: "collection", maxItems: 4, item: undeclared },
      ] }],
      relationTypes: [],
    };
    expect(validateProfile(invalid, SCOPED_CONSTRAINTS_ADAPTER)).toEqual([
      expect.objectContaining({ code: "unknown-relation-type", path: "profiles.bpmn@3.entityTypes[0].attributes[0].targetTypes" }),
      expect.objectContaining({ code: "unknown-relation-type", path: "profiles.bpmn@3.entityTypes[0].attributes[1].item.targetTypes" }),
    ]);
  });

  it("stores conversation links as named relations listed by the collaboration and targetable by associations", () => {
    const link = rel("conversation-link", profile, "ConversationLink", ends("entity:pool", "entity:conversation"), { name: text("Request") });
    const annotation = rel("annotation", profile, "Association", ends("entity:note", link.id));
    const documentWith = (candidate: typeof link, listed: string = link.id) => ({
      ...doc,
      entities: {
        ...doc.entities,
        "entity:conversation": ent("conversation", profile, "Conversation"),
        "entity:collab": ent("collab", profile, "Collaboration", { conversationLinks: refs(listed) }),
      },
      relations: { ...doc.relations, [link.id]: candidate, [annotation.id]: annotation },
    });
    expect(validateDocument(documentWith(link), options)).toEqual([]);
    for (const role of ["source", "target"]) {
      const invalid = { ...link, endpoints: link.endpoints.map(endpoint => endpoint.role === role
        ? { ...endpoint, target: entityRef("note") } : endpoint) };
      expect(distinctErrorCodes(validateDocument(documentWith(invalid), options))).toEqual(["endpoint-target-not-allowed"]);
    }
    expect(distinctErrorCodes(validateDocument(documentWith(link, flow.id), options))).toEqual(["reference-target-type"]);
  });

  it.each(["Collaboration", "GlobalConversation", "Process", "Choreography", "SubProcess", "SubChoreography"])(
    "%s owns all artifact kinds through a content relation",
    type => {
      const association = rel("association", profile, "Association", ends("entity:note", "entity:pool"));
      const ownership = ["entity:note", "entity:group", association.id].map((target, index) =>
        rel(`owns-${index}`, profile, ["Collaboration", "GlobalConversation"].includes(type) ? "ArtifactContent" : "Content",
          pair("parent", "entity:owner", "child", target)),
      );
      const documentWith = (attributes = {}) => ({
        ...doc,
        entities: {
          ...doc.entities,
          "entity:owner": ent("owner", profile, type, attributes),
          "entity:group": ent("group", profile, "Group"),
        },
        relations: {
          ...doc.relations, [association.id]: association,
          ...Object.fromEntries(ownership.map(relation => [relation.id, relation])),
        },
      });
      expect(validateDocument(documentWith(), options)).toEqual([]);
      expect(distinctErrorCodes(validateDocument(documentWith({ artifacts: refs("entity:note") }), options)))
        .toEqual(["attribute-not-in-schema"]);
    },
  );

  it("accepts BaseElement entities and connector relations in references", () => {
    const documentWith = (target: string) => ({
      ...doc,
      entities: { ...doc.entities,
        "entity:relationship": ent("relationship", profile, "Relationship", {
          source: refs("entity:note", target), target: refs(target, "entity:pool"),
        }),
        "entity:lane": ent("lane", profile, "Lane", {
          partitionElement: ref(target), partitionElementRef: ref(target),
        }),
      },
      relations: {
        ...doc.relations,
        "relation:content": rel("content", profile, "Content", pair("parent", "entity:process", "child", "entity:task")),
      },
    });
    expect(validateDocument(documentWith(flow.id), options)).toEqual([]);
    expect(validateDocument(documentWith("relation:content"), options)).toEqual(
      Array.from({ length: 4 }, () => expect.objectContaining({ code: "reference-target-type" })),
    );
  });

  it.each(["Collaboration", "GlobalConversation", "Choreography"])(
    "%s allows flow content only for choreography",
    type => {
      for (const child of ["entity:task", "entity:gateway", flow.id]) {
        const content = rel("owns", profile, "Content", pair("parent", "entity:owner", "child", child));
        const errors = validateDocument({
          ...doc,
          entities: { ...doc.entities, "entity:owner": ent("owner", profile, type) },
          relations: { ...doc.relations, [content.id]: content },
        }, options);
        expect(errors.length > 0).toBe(type !== "Choreography");
        if (type !== "Choreography") {
          const artifact = { ...content, type: "ArtifactContent" };
          expect(validateDocument({
            ...doc,
            entities: { ...doc.entities, "entity:owner": ent("owner", profile, type) },
            relations: { ...doc.relations, [artifact.id]: artifact },
          }, options)).toEqual([expect.objectContaining({ code: "endpoint-target-not-allowed" })]);
        }
      }
    },
  );

  it("allows Relationship ends to reference Import and Extension", () => {
    const relationship = ent("relationship", profile, "Relationship", {
      source: refs("entity:import", flow.id), target: refs("entity:extension"),
    });
    expect(validateDocument({
      ...doc,
      entities: {
        ...doc.entities,
        "entity:import": ent("import", profile, "Import"),
        "entity:extension": ent("extension", profile, "Extension"),
        [relationship.id]: relationship,
      },
    }, options)).toEqual([]);
  });

  it("refuses relation reference fields in structured types during profile qualification", () => {
    const relationSlot = { kind: "reference", refKind: "relation", targetTypes: ["SequenceFlow"] } as const;
    const invalid: Profile = {
      ...bpmn3Profile,
      entityTypes: [...bpmn3Profile.entityTypes,
        { id: "Carrier", label: "Carrier", attributes: [{ name: "value", kind: "struct", targetTypes: ["Payload"] }] },
        { id: "Payload", label: "Payload", abstract: true, attributes: [
          { name: "flow", ...relationSlot },
          { name: "flows", kind: "collection", maxItems: 2, item: relationSlot },
        ] },
      ],
    };
    expect(validateProfile(invalid, SCOPED_CONSTRAINTS_ADAPTER)).toEqual([
      expect.objectContaining({
        code: "type-definition-conflict",
        message: expect.stringContaining("relation references in structured values are not supported"),
      }),
    ]);
  });

  it("accounts for every descriptor field typed as a connector or connector ancestor", () => {
    const connectors = ["Association", "ConversationLink", "DataInputAssociation", "DataOutputAssociation", "MessageFlow", "SequenceFlow"];
    const catalogue = new Map(bpmn2Profile.entityTypes.map(type => [type.id, type]));
    function isSubtype(type: string, family: string): boolean {
      return type === family || (catalogue.get(type)?.supertypes ?? []).some(parent => isSubtype(parent, family));
    }
    const fields = new Map<string, readonly string[]>();
    for (const type of bpmn2Profile.entityTypes) {
      for (const attribute of type.attributes) {
        const slot = attribute.kind === "collection" ? attribute.item : attribute;
        if (slot.kind !== "reference") continue;
        const targets = type.id === "Relationship" && (attribute.name === "source" || attribute.name === "target")
          ? ["BaseElement"] : slot.targetTypes ?? [];
        const allowed = connectors.filter(connector => targets.some(target => isSubtype(connector, target)));
        if (allowed.length > 0) fields.set(`${type.id}.${attribute.name}`, allowed);
      }
    }
    for (const { owner, name, type } of bpmnDescriptorVirtualProperties) {
      const allowed = connectors.filter(connector => isSubtype(connector, type));
      if (allowed.length > 0) fields.set(`${owner}.${name}`, allowed);
    }
    const representedBy = {
      "Activity.dataInputAssociations": "DataInputAssociation.owner",
      "Activity.dataOutputAssociations": "DataOutputAssociation.owner",
      "Activity.default": "DefaultFlow.owner",
      "Association.sourceRef": "Association.source",
      "Association.targetRef": "Association.target",
      "CatchEvent.dataOutputAssociations": "DataOutputAssociation.owner",
      "CategoryValue.categorizedFlowElements": "SequenceFlow.categoryValueRef",
      "ChoreographyTask.messageFlowRef": "relation",
      "Collaboration.artifacts": "ArtifactContent.parent",
      "Collaboration.conversationLinks": "relation",
      "Collaboration.messageFlows": "relation",
      "ComplexGateway.default": "DefaultFlow.owner",
      "ConversationNode.messageFlowRefs": "relation",
      "ExclusiveGateway.default": "DefaultFlow.owner",
      "FlowElementsContainer.flowElements": "Content.parent",
      "FlowNode.incoming": "SequenceFlow.target",
      "FlowNode.outgoing": "SequenceFlow.source",
      "InclusiveGateway.default": "DefaultFlow.owner",
      "InteractionNode.incomingConversationLinks": "ConversationLink.target",
      "InteractionNode.outgoingConversationLinks": "ConversationLink.source",
      "Lane.partitionElement": "entity-or-relation",
      "Lane.partitionElementRef": "entity-or-relation",
      "MessageFlowAssociation.innerMessageFlowRef": "relation",
      "MessageFlowAssociation.outerMessageFlowRef": "relation",
      "Process.artifacts": "Content.parent",
      "Process.flowElements": "Content.parent",
      "Relationship.source": "entity-or-relation",
      "Relationship.target": "entity-or-relation",
      "SubChoreography.artifacts": "Content.parent",
      "SubProcess.artifacts": "Content.parent",
      "ThrowEvent.dataInputAssociations": "DataInputAssociation.owner",
    };
    expect([...fields.keys()].sort()).toEqual(Object.keys(representedBy).sort());
    for (const [field, representation] of Object.entries(representedBy)) {
      const [owner, name] = field.split(".");
      const attributes = bpmn3Profile.entityTypes.find(type => type.id === owner)?.attributes ??
        bpmn3Profile.relationTypes.find(type => type.id === owner)?.attributes;
      const attribute = attributes?.find(attribute => attribute.name === name);
      if (representation.includes(".")) {
        const [relation, member] = representation.split(".");
        const carrier = bpmn3Profile.relationTypes.find(type => type.id === relation);
        expect.soft(attribute, field).toBeUndefined();
        expect.soft([
          ...(carrier?.roles.map(role => role.role) ?? []),
          ...(carrier?.attributes?.map(attribute => attribute.name) ?? []),
        ], field).toContain(member);
      } else {
        const slot = attribute?.kind === "collection" ? attribute.item : attribute;
        const targets = slot?.kind === "reference"
          ? slot.refKind === "entity-or-relation" ? slot.relationTargetTypes : slot.targetTypes
          : undefined;
        expect.soft(slot, field).toMatchObject({ kind: "reference", refKind: representation });
        expect.soft(targets?.slice().sort(), field).toEqual(fields.get(field));
      }
    }
  });
});

describe("BPMN drawing facts", () => {
  const view = createView({ viewId: viewRef("main"), semanticDocumentId: doc.documentId });
  const item = { id: occurrenceRef("task"), entity: entityRef("task"), geometry: { x: 0, y: 0, width: 40, height: 30 } };
  const stateWith = (occurrence: EntityOccurrence): DiagramState => ({
    document: doc,
    views: { [view.viewId]: { ...view, entityOccurrences: { [item.id]: occurrence } } },
  });

  it.each([undefined, true, false])("preserves optional open state %s and drawing fields after saving", expanded => {
    const original = stateWith(expanded === undefined ? item : {
      ...item, labelBounds: { x: 0, y: 30, width: 40, height: 12 },
      orientation: expanded ? "horizontal" : "vertical", expanded,
    });
    const bytes = serialiseState(original);
    const reopened: DiagramState = JSON.parse(bytes);
    expect(validateState(reopened, options)).toEqual([]);
    expect(reopened).toEqual(original);
    expect(serialiseState(reopened)).toBe(bytes);
  });

  it("saves a link occurrence with a name box and an association attached to it", () => {
    const labelBounds = { x: 40, y: 30, width: 50, height: 12 };
    const gateway = { ...item, id: occurrenceRef("gateway"), entity: entityRef("gateway") };
    const note = { ...item, id: occurrenceRef("note"), entity: entityRef("note") };
    const route = {
      id: occurrenceRef("flow"),
      relation: flow.id,
      endpoints: [{ role: "source", occurrence: gateway.id }, { role: "target", occurrence: item.id }],
      labelBounds,
    };
    const association = rel("note-link", profile, "Association", ends(note.entity, flow.id));
    const drawing = {
      ...view,
      entityOccurrences: { [item.id]: item, [gateway.id]: gateway, [note.id]: note },
      relationOccurrences: {
        [route.id]: route,
        "occurrence:note-link": {
          id: occurrenceRef("note-link"), relation: association.id,
          endpoints: [{ role: "source", occurrence: note.id }, { role: "target", occurrence: route.id }],
        },
      },
    };
    const original = {
      document: { ...doc, relations: { ...doc.relations, [association.id]: association } },
      views: { [view.viewId]: drawing },
    };
    const reopened: DiagramState = JSON.parse(serialiseState(original));
    expect(validateState(reopened, options)).toEqual([]);
    expect(reopened).toEqual(original);
  });

  it("refuses invalid occurrence facts", () => {
    const state = stateWith({
      ...item, labelBounds: { x: 0, y: NaN, width: 40, height: 12 },
      orientation: "diagonal" as never, expanded: "false" as never,
    });
    const diagnostics = validateState(state, options);
    for (const field of ["labelBounds.y", "orientation", "expanded"])
      expect(diagnostics.some(d => d.path.endsWith(field))).toBe(true);
  });

  it("refuses negative label bounds while still allowing zero-sized label boxes", () => {
    expect(validateState(stateWith({ ...item, labelBounds: { x: 0, y: 0, width: 0, height: 0 } }), options)).toEqual([]);
    const negativeEntity = validateState(stateWith({ ...item, labelBounds: { x: 0, y: 0, width: -4, height: 12 } }), options);
    expect(negativeEntity).toEqual([
      expect.objectContaining({ code: "limit-exceeded", path: "views.view:main.entityOccurrences.occurrence:task.labelBounds.width" }),
    ]);
    const gateway = { ...item, id: occurrenceRef("gateway"), entity: entityRef("gateway") };
    const negativeEdge = validateState({
      document: doc,
      views: {
        [view.viewId]: {
          ...view,
          entityOccurrences: { [item.id]: item, [gateway.id]: gateway },
          relationOccurrences: {
            "occurrence:flow": {
              id: occurrenceRef("flow"),
              relation: flow.id,
              endpoints: [{ role: "source", occurrence: gateway.id }, { role: "target", occurrence: item.id }],
              labelBounds: { x: 10, y: 10, width: 20, height: -2 },
            },
          },
        },
      },
    }, options);
    expect(negativeEdge).toEqual([
      expect.objectContaining({ code: "limit-exceeded", path: "views.view:main.relationOccurrences.occurrence:flow.labelBounds.height" }),
    ]);
  });

  it("still opens saved descriptor entities including a sequence flow", () => {
    const legacy = "bpmn@2";
    const original = stateWith(item);
    const saved = serialiseState({
      ...original,
      document: {
        ...baseDocument([legacy]),
        entities: {
          [item.entity]: ent("task", legacy, "UserTask", { name: text("Review") }),
          "entity:finish": ent("finish", legacy, "EndEvent"),
          "entity:flow": ent("flow", legacy, "SequenceFlow", {
            sourceRef: { kind: "reference", value: item.entity },
            targetRef: { kind: "reference", value: entityRef("finish") },
          }),
        },
      },
    });
    expect(validateState(JSON.parse(saved), options)).toEqual([]);
    expect(serialiseState(JSON.parse(saved))).toBe(saved);
  });
});
