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
} from "../src/index.js";
import { distinctErrorCodes } from "./fixtures.js";
import { baseDocument, ent, rel } from "./m3-helpers.js";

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
    for (const name of ["SequenceFlow", "MessageFlow", "Association", "DataAssociation",
      "DataInputAssociation", "DataOutputAssociation"]) {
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
