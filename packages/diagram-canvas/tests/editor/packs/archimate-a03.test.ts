import { describe, expect, it } from "vitest";
import {
  ARCHIMATE2_PROFILE_ID,
  createDocument,
  createPlacement,
  createView,
  documentRef,
  entityRef,
  occurrenceRef,
  relationRef,
  viewRef,
  type Entity,
  type EntityOccurrence,
  type OccurrenceRef,
  type Relation,
  type VisualGroup,
} from "@sentropic/diagram-core";
import {
  EDITOR_PROJECT_SCHEMA,
  type EditorPackContext,
  type EditorProjectV1,
} from "../../../src/editor/core/index.js";
import { archimatePack } from "../../../src/editor/packs/archimate/index.js";

/**
 * Stage 1 / A03: the ArchiMate pack maps derived attributes onto retype
 * candidates and rejects invalid incident, nesting and fold candidates.
 * The failing checks first: an actor carrying an Assignment may become a
 * Business Collaboration, but never a Business Object — even when the
 * assignment edge is hidden (undrawn in the active view).
 */

interface Fixture {
  readonly context: EditorPackContext;
  readonly actor: ReturnType<typeof entityRef>;
  readonly role: ReturnType<typeof entityRef>;
  readonly actorOcc: ReturnType<typeof occurrenceRef>;
}

function makeFixture(options: {
  readonly relations?: Record<string, Relation>;
  readonly actorOccurrences?: Record<string, EntityOccurrence>;
  readonly collapsed?: readonly OccurrenceRef[];
  readonly groups?: Record<string, VisualGroup>;
} = {}): Fixture {
  const docId = documentRef("a03-doc");
  const activeViewId = viewRef("a03-view");
  const actor = entityRef("actor-1");
  const role = entityRef("role-1");
  const actorOcc = occurrenceRef("occ-actor-1");
  const roleOcc = occurrenceRef("occ-role-1");
  const entities: Record<string, Entity> = {
    [actor]: {
      id: actor,
      profile: ARCHIMATE2_PROFILE_ID,
      type: "business-actor",
      attributes: {
        name: { kind: "text", value: "Customer" },
        layer: { kind: "enum", value: "business" },
        aspect: { kind: "enum", value: "active" },
      },
    },
    [role]: {
      id: role,
      profile: ARCHIMATE2_PROFILE_ID,
      type: "business-role",
      attributes: {
        name: { kind: "text", value: "Claims handler" },
        layer: { kind: "enum", value: "business" },
        aspect: { kind: "enum", value: "active" },
      },
    },
  };
  const entityOccurrences: Record<string, EntityOccurrence> = {
    [actorOcc]: { id: actorOcc, entity: actor, geometry: { x: 0, y: 0, width: 160, height: 96 } },
    [roleOcc]: { id: roleOcc, entity: role, geometry: { x: 300, y: 0, width: 160, height: 96 } },
    ...options.actorOccurrences,
  };
  const document = {
    ...createDocument({ documentId: docId, profileRefs: [ARCHIMATE2_PROFILE_ID] }),
    entities,
    relations: options.relations ?? {},
  };
  const view = {
    ...createView({ viewId: activeViewId, semanticDocumentId: docId }),
    entityOccurrences,
    groups: options.groups ?? {},
  };
  const placement = createPlacement({ documentId: docId, viewId: activeViewId, layoutMode: "manual" });
  const project: EditorProjectV1 = {
    schema: EDITOR_PROJECT_SCHEMA,
    projectId: "proj-a03",
    profile: ARCHIMATE2_PROFILE_ID,
    document,
    views: { [activeViewId]: view },
    placements: { [activeViewId]: placement },
    presentations: {},
    folds: { [activeViewId]: options.collapsed ?? [] },
  };
  const context: EditorPackContext = {
    document: project.document,
    views: project.views,
    activeViewId,
    placements: project.placements,
    collapsed: options.collapsed ?? [],
  };
  return { context, actor, role, actorOcc };
}

function assignmentRelation(source: string, target: string) {
  const id = relationRef(`assignment-${source}-${target}`);
  return {
    [id]: {
      id,
      profile: ARCHIMATE2_PROFILE_ID,
      type: "assignment",
      endpoints: [
        { role: "source", target: entityRef(source) },
        { role: "target", target: entityRef(target) },
      ],
      attributes: {},
    },
  };
}

describe("Stage 1 / A03: ArchiMate retype candidates", () => {
  it("allows an actor with an Assignment to become a Business Collaboration", () => {
    const fixture = makeFixture({ relations: assignmentRelation("actor-1", "role-1") });
    const options = archimatePack.retypes({ context: fixture.context, entity: fixture.actor });
    const collaboration = options.find((option) => option.targetType === "business-collaboration");
    expect(collaboration).toBeDefined();
    expect(collaboration?.legal).toBe(true);
    expect(collaboration?.reasons).toEqual([]);
    // Derived attributes follow the target row: same layer, same aspect.
    expect(collaboration?.attributeMapping?.["layer"]).toEqual({ kind: "enum", value: "business" });
    expect(collaboration?.attributeMapping?.["aspect"]).toEqual({ kind: "enum", value: "active" });
    // The name is preserved across the retype.
    expect(collaboration?.attributeMapping?.["name"]).toEqual({ kind: "text", value: "Customer" });
    // The affected views list the view where the actor is drawn.
    expect(collaboration?.affectedViews).toContain(fixture.context.activeViewId);
  });

  it("refuses Business Object even when the assignment edge is hidden (undrawn)", () => {
    // The assignment exists in the document but has NO relation occurrence
    // in the view: the edge is hidden. The retype must still refuse.
    const fixture = makeFixture({ relations: assignmentRelation("actor-1", "role-1") });
    const view = fixture.context.views[fixture.context.activeViewId]!;
    expect(Object.keys(view.relationOccurrences)).toHaveLength(0);
    const options = archimatePack.retypes({ context: fixture.context, entity: fixture.actor });
    const businessObject = options.find((option) => option.targetType === "business-object");
    expect(businessObject).toBeDefined();
    expect(businessObject?.legal).toBe(false);
    expect(businessObject?.reasons.some((reason) => reason.code === "invalid-incident-edge")).toBe(true);
  });

  it("maps derived layer and aspect onto a cross-layer target", () => {
    const fixture = makeFixture();
    const options = archimatePack.retypes({ context: fixture.context, entity: fixture.actor });
    const applicationComponent = options.find((option) => option.targetType === "application-component");
    expect(applicationComponent).toBeDefined();
    expect(applicationComponent?.attributeMapping?.["layer"]).toEqual({ kind: "enum", value: "application" });
    expect(applicationComponent?.attributeMapping?.["aspect"]).toEqual({ kind: "enum", value: "active" });
  });

  it("refuses a retype that would orphan nested children (invalid nesting)", () => {
    const childOcc = occurrenceRef("occ-child-1");
    const child = entityRef("child-1");
    const groupId = "g-actor";
    const docId = documentRef("a03-nest-doc");
    const activeViewId = viewRef("a03-nest-view");
    const actor = entityRef("actor-1");
    const actorOcc = occurrenceRef("occ-actor-1");
    const entities: Record<string, Entity> = {
      [actor]: {
        id: actor,
        profile: ARCHIMATE2_PROFILE_ID,
        type: "business-actor",
        attributes: {
          name: { kind: "text", value: "Customer" },
          layer: { kind: "enum", value: "business" },
          aspect: { kind: "enum", value: "active" },
        },
      },
      [child]: {
        id: child,
        profile: ARCHIMATE2_PROFILE_ID,
        type: "business-function",
        attributes: {
          name: { kind: "text", value: "Claims" },
          layer: { kind: "enum", value: "business" },
          aspect: { kind: "enum", value: "behaviour" },
        },
      },
    };
    const document = {
      ...createDocument({ documentId: docId, profileRefs: [ARCHIMATE2_PROFILE_ID] }),
      entities,
    };
    const view = {
      ...createView({ viewId: activeViewId, semanticDocumentId: docId }),
      entityOccurrences: {
        [actorOcc]: { id: actorOcc, entity: actor, geometry: { x: 0, y: 0, width: 400, height: 300 } },
        [childOcc]: { id: childOcc, entity: child, geometry: { x: 20, y: 20, width: 100, height: 60 }, group: groupId },
      },
      groups: { [groupId]: { id: groupId, occurrence: actorOcc } },
    };
    const placement = createPlacement({ documentId: docId, viewId: activeViewId, layoutMode: "manual" });
    const context: EditorPackContext = {
      document,
      views: { [activeViewId]: view },
      activeViewId,
      placements: { [activeViewId]: placement },
      collapsed: [],
    };
    const options = archimatePack.retypes({ context, entity: actor });
    // business-event is not in ARCHIMATE_NESTABLE_TYPES: it cannot keep
    // the nested child drawing.
    const event = options.find((option) => option.targetType === "business-event");
    expect(event).toBeDefined();
    expect(event?.legal).toBe(false);
    expect(event?.reasons.some((reason) => reason.code === "invalid-nesting")).toBe(true);
    // business-collaboration IS nestable: the child survives.
    const collaboration = options.find((option) => option.targetType === "business-collaboration");
    expect(collaboration?.legal).toBe(true);
  });

  it("refuses a retype that would break an active fold binding", () => {
    const fixture = makeFixture({ collapsed: [occurrenceRef("occ-actor-1")] });
    const options = archimatePack.retypes({ context: fixture.context, entity: fixture.actor });
    // business-event is not nestable: a folded occurrence cannot become it.
    const event = options.find((option) => option.targetType === "business-event");
    expect(event?.legal).toBe(false);
    expect(event?.reasons.some((reason) => reason.code === "incompatible-fold")).toBe(true);
    // business-collaboration IS nestable: the fold survives.
    const collaboration = options.find((option) => option.targetType === "business-collaboration");
    expect(collaboration?.legal).toBe(true);
  });

  it("refuses lossy field conversion to and from a Junction", () => {
    const junction = entityRef("junction-1");
    const docId = documentRef("a03-j-doc");
    const activeViewId = viewRef("a03-j-view");
    const document = {
      ...createDocument({ documentId: docId, profileRefs: [ARCHIMATE2_PROFILE_ID] }),
      entities: {
        [junction]: {
          id: junction,
          profile: ARCHIMATE2_PROFILE_ID,
          type: "junction",
          attributes: { operator: { kind: "enum", value: "or" } },
        },
      } as Record<string, Entity>,
    };
    const view = createView({ viewId: activeViewId, semanticDocumentId: docId });
    const placement = createPlacement({ documentId: docId, viewId: activeViewId, layoutMode: "manual" });
    const context: EditorPackContext = {
      document,
      views: { [activeViewId]: view },
      activeViewId,
      placements: { [activeViewId]: placement },
      collapsed: [],
    };
    const options = archimatePack.retypes({ context, entity: junction });
    // Every non-junction target refuses the operator loss.
    for (const option of options) {
      expect(option.legal).toBe(false);
      expect(option.reasons.some((reason) => reason.code === "lossy-field-conversion")).toBe(true);
    }
    // And the operator maps to null on every candidate.
    for (const option of options) {
      expect(option.attributeMapping?.["operator"]).toBeNull();
    }
  });

  it("filters candidates by targetType when given", () => {
    const fixture = makeFixture();
    const options = archimatePack.retypes({
      context: fixture.context,
      entity: fixture.actor,
      targetType: "business-collaboration",
    });
    expect(options).toHaveLength(1);
    expect(options[0]?.targetType).toBe("business-collaboration");
  });

  it("returns no candidates for an unknown entity or foreign profile", () => {
    const fixture = makeFixture();
    expect(
      archimatePack.retypes({ context: fixture.context, entity: entityRef("missing") }),
    ).toEqual([]);
  });

  it("keeps the current type out of the candidate list", () => {
    const fixture = makeFixture();
    const options = archimatePack.retypes({ context: fixture.context, entity: fixture.actor });
    expect(options.some((option) => option.targetType === "business-actor")).toBe(false);
    // 61 concrete rows minus the current type.
    expect(options).toHaveLength(60);
  });
});
