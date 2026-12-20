import { describe, expect, it } from "vitest";
import {
  ARCHIMATE2_PROFILE_ID,
  COMMAND_KINDS,
  GENERIC2_PROFILE_ID,
  allProfilesRegistry,
  applyCommand,
  applyTransaction,
  createDocument,
  createState,
  createView,
  documentRef,
  entityRef,
  enumeration,
  occurrenceRef,
  relationRef,
  serialiseContent,
  shippedExecutorBindings,
  text,
  validateState,
  viewRef,
  type Command,
  type DiagramState,
} from "../src/index.js";

const archimateOptions = { registry: allProfilesRegistry, bindings: shippedExecutorBindings };

function archimateState(options: { withAssignment?: boolean; drawAssignment?: boolean } = {}): DiagramState {
  const docId = documentRef("retype-archimate");
  const vId = viewRef("main");
  const actor = entityRef("actor-a");
  const role = entityRef("role-r");
  const assignment = relationRef("assign-1");
  const actorOcc = occurrenceRef("occ-actor");
  const roleOcc = occurrenceRef("occ-role");
  const assignOcc = occurrenceRef("occ-assign");

  const document = {
    ...createDocument({ documentId: docId, profileRefs: [ARCHIMATE2_PROFILE_ID] }),
    entities: {
      [actor]: {
        id: actor,
        profile: ARCHIMATE2_PROFILE_ID,
        type: "business-actor",
        attributes: {
          name: text("Dispatcher"),
          layer: enumeration("business"),
          aspect: enumeration("active"),
        },
      },
      [role]: {
        id: role,
        profile: ARCHIMATE2_PROFILE_ID,
        type: "business-role",
        attributes: {
          name: text("Coordinator"),
          layer: enumeration("business"),
        },
      },
    },
    relations: options.withAssignment
      ? {
          [assignment]: {
            id: assignment,
            profile: ARCHIMATE2_PROFILE_ID,
            type: "assignment",
            endpoints: [
              { role: "source", target: actor },
              { role: "target", target: role },
            ],
            attributes: {},
          },
        }
      : {},
  };

  const view = {
    ...createView({ viewId: vId, semanticDocumentId: docId }),
    entityOccurrences: {
      [actorOcc]: { id: actorOcc, entity: actor, geometry: { x: 40, y: 40, width: 160, height: 72 } },
      [roleOcc]: { id: roleOcc, entity: role, geometry: { x: 260, y: 40, width: 160, height: 72 } },
    },
    relationOccurrences:
      options.withAssignment && options.drawAssignment
        ? {
            [assignOcc]: {
              id: assignOcc,
              relation: assignment,
              endpoints: [
                { role: "source", occurrence: actorOcc },
                { role: "target", occurrence: roleOcc },
              ],
            },
          }
        : {},
  };

  return createState(document, [view]);
}

function generic2State(): DiagramState {
  const docId = documentRef("retype-generic2");
  const v1 = viewRef("view-1");
  const v2 = viewRef("view-2");
  const nodeA = entityRef("node-a");
  const nodeB = entityRef("node-b");
  const contains = relationRef("contains-ab");
  const occA1 = occurrenceRef("occ-a-1");
  const occB1 = occurrenceRef("occ-b-1");
  const occA2 = occurrenceRef("occ-a-2");

  const document = {
    ...createDocument({ documentId: docId, profileRefs: [GENERIC2_PROFILE_ID] }),
    entities: {
      [nodeA]: {
        id: nodeA,
        profile: GENERIC2_PROFILE_ID,
        type: "container",
        attributes: {
          name: text("Zone A"),
        },
      },
      [nodeB]: {
        id: nodeB,
        profile: GENERIC2_PROFILE_ID,
        type: "node",
        attributes: {
          name: text("Card B"),
        },
      },
    },
    relations: {
      [contains]: {
        id: contains,
        profile: GENERIC2_PROFILE_ID,
        type: "contains",
        endpoints: [
          { role: "parent", target: nodeA },
          { role: "child", target: nodeB },
        ],
        attributes: {},
      },
    },
  };

  const view1 = {
    ...createView({ viewId: v1, semanticDocumentId: docId }),
    entityOccurrences: {
      [occA1]: { id: occA1, entity: nodeA, geometry: { x: 20, y: 20, width: 320, height: 220 } },
      [occB1]: { id: occB1, entity: nodeB, geometry: { x: 40, y: 60, width: 160, height: 72 }, group: "g-a" },
    },
    groups: { "g-a": { id: "g-a", occurrence: occA1 } },
  };
  const view2 = {
    ...createView({ viewId: v2, semanticDocumentId: docId }),
    entityOccurrences: {
      [occA2]: { id: occA2, entity: nodeA, geometry: { x: 10, y: 10, width: 300, height: 200 } },
    },
  };

  return createState(document, [view1, view2]);
}

describe("C03: Core retype-entity command", () => {
  it("lists retype-entity in COMMAND_KINDS", () => {
    expect(COMMAND_KINDS).toContain("retype-entity");
  });

  it("retypes an entity with attribute patch and restores exact previous type and attributes on inverse", () => {
    const state = archimateState({ withAssignment: true, drawAssignment: true });
    expect(validateState(state, archimateOptions).filter((d) => d.severity === "error")).toEqual([]);
    const beforeContent = serialiseContent(state);
    const actor = entityRef("actor-a");

    const command = {
      kind: "retype-entity",
      entity: actor,
      type: "business-collaboration",
      attributes: {
        name: text("Dispatch Team"),
        aspect: null,
      },
    } as Command;

    const forward = applyCommand(
      state,
      command,
      { commandId: "retype-1", baseRevision: state.document.revision },
      archimateOptions,
    );
    expect(forward.status, forward.status === "rejected" ? JSON.stringify(forward.diagnostics) : "").toBe("applied");
    if (forward.status !== "applied") return;

    const updated = forward.state.document.entities[actor]!;
    expect(updated.type).toBe("business-collaboration");
    expect(updated.attributes.name).toEqual(text("Dispatch Team"));
    expect(updated.attributes.aspect).toBeUndefined();
    expect(updated.attributes.layer).toEqual(enumeration("business"));
    expect(forward.state.document.revision).toBe(state.document.revision + 1);
    expect(forward.effects).toContainEqual({ kind: "entity-updated", entity: actor });

    // Original state must remain untouched.
    expect(state.document.entities[actor]!.type).toBe("business-actor");
    expect(state.document.entities[actor]!.attributes.aspect).toEqual(enumeration("active"));

    // Inverse restores previous type AND exact previous attributes (including removed documentation).
    expect(forward.inverse.kind).toBe("invertible");
    if (forward.inverse.kind !== "invertible") return;
    const undo = applyTransaction(
      forward.state,
      {
        commandId: "retype-1-undo",
        baseRevision: forward.state.document.revision,
        commands: forward.inverse.commands,
      },
      archimateOptions,
    );
    expect(undo.status, undo.status === "rejected" ? JSON.stringify(undo.diagnostics) : "").toBe("applied");
    if (undo.status !== "applied") return;

    expect(serialiseContent(undo.state)).toBe(beforeContent);
    expect(undo.state.document.revision).toBe(state.document.revision + 2);
  });

  it("rejects retyping when an incoming or undrawn relation becomes invalid", () => {
    // Assignment is NOT drawn in the view (undrawn semantic edge).
    const state = archimateState({ withAssignment: true, drawAssignment: false });
    const beforeContent = serialiseContent(state);
    const actor = entityRef("actor-a");

    const result = applyCommand(
      state,
      {
        kind: "retype-entity",
        entity: actor,
        type: "business-object",
      } as Command,
      { commandId: "retype-illegal-undrawn", baseRevision: state.document.revision },
      archimateOptions,
    );
    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.diagnostics.some((d) => d.code === "relationship-matrix-violation" || d.code === "endpoint-target-not-allowed")).toBe(true);
    expect(serialiseContent(state)).toBe(beforeContent);
  });

  it("rejects retyping an entity that violates an incoming relation in ArchiMate", () => {
    const state = archimateState({ withAssignment: true, drawAssignment: true });
    const role = entityRef("role-r");

    // Target of assignment (business-actor -> business-role) cannot become business-object
    // if ArchiMate forbids business-actor -> business-object assignment.
    const result = applyCommand(
      state,
      {
        kind: "retype-entity",
        entity: role,
        type: "business-object",
      } as Command,
      { commandId: "retype-illegal-incoming", baseRevision: state.document.revision },
      archimateOptions,
    );
    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.diagnostics.some((d) => d.code === "relationship-matrix-violation" || d.code === "endpoint-target-not-allowed")).toBe(true);
  });

  it("rejects retyping a populated generic@2 container to node", () => {
    const state = generic2State();
    const result = applyCommand(
      state,
      {
        kind: "retype-entity",
        entity: entityRef("node-a"),
        type: "node",
      } as Command,
      { commandId: "retype-container-with-child", baseRevision: state.document.revision },
      archimateOptions,
    );
    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.diagnostics.some((d) => d.code !== "unknown-command")).toBe(true);
  });

  it("rejects missing entity or empty type", () => {
    const state = archimateState();
    const missing = applyCommand(
      state,
      { kind: "retype-entity", entity: entityRef("does-not-exist"), type: "business-role" } as Command,
      { commandId: "retype-missing", baseRevision: state.document.revision },
      archimateOptions,
    );
    expect(missing.status).toBe("rejected");
    if (missing.status === "rejected") {
      expect(missing.diagnostics[0]?.code).toBe("target-missing");
    }

    const emptyType = applyCommand(
      state,
      { kind: "retype-entity", entity: entityRef("actor-a"), type: "" } as Command,
      { commandId: "retype-empty", baseRevision: state.document.revision },
      archimateOptions,
    );
    expect(emptyType.status).toBe("rejected");
    if (emptyType.status === "rejected") {
      expect(emptyType.diagnostics[0]?.code).toBe("unknown-entity-type");
    }
  });
});
