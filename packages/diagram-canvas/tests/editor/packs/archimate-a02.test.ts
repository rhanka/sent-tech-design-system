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
  type Relation,
} from "@sentropic/diagram-core";
import {
  EDITOR_PROJECT_SCHEMA,
  type EditorPackContext,
  type EditorProjectV1,
  type EditorRelationEnd,
} from "../../../src/editor/core/index.js";
import { archimatePack } from "../../../src/editor/packs/archimate/index.js";

/**
 * Stage 1 / A02: the ArchiMate pack filters the eleven line kinds by the
 * ordered matrix, junction incident-type uniformity and permissions.
 * The failing checks first: Actor → Role must differ from Assignment,
 * Association, Flow, Serving, Triggering or their reverse, and a reverse
 * tuple must never be silently accepted.
 */

interface Fixture {
  readonly context: EditorPackContext;
  readonly actor: ReturnType<typeof entityRef>;
  readonly role: ReturnType<typeof entityRef>;
  readonly actorOcc: ReturnType<typeof occurrenceRef>;
  readonly roleOcc: ReturnType<typeof occurrenceRef>;
}

function makeFixture(extraRelations: Record<string, Relation> = {}): Fixture {
  const docId = documentRef("a02-doc");
  const activeViewId = viewRef("a02-view");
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
  const occurrences: Record<string, EntityOccurrence> = {
    [actorOcc]: { id: actorOcc, entity: actor, geometry: { x: 0, y: 0, width: 160, height: 96 } },
    [roleOcc]: { id: roleOcc, entity: role, geometry: { x: 300, y: 0, width: 160, height: 96 } },
  };
  const document = {
    ...createDocument({ documentId: docId, profileRefs: [ARCHIMATE2_PROFILE_ID] }),
    entities,
    relations: extraRelations,
  };
  const view = {
    ...createView({ viewId: activeViewId, semanticDocumentId: docId }),
    entityOccurrences: occurrences,
  };
  const placement = createPlacement({ documentId: docId, viewId: activeViewId, layoutMode: "manual" });
  const project: EditorProjectV1 = {
    schema: EDITOR_PROJECT_SCHEMA,
    projectId: "proj-a02",
    profile: ARCHIMATE2_PROFILE_ID,
    document,
    views: { [activeViewId]: view },
    placements: { [activeViewId]: placement },
    presentations: {},
    folds: { [activeViewId]: [] },
  };
  const context: EditorPackContext = {
    document: project.document,
    views: project.views,
    activeViewId,
    placements: project.placements,
    collapsed: [],
  };
  return { context, actor, role, actorOcc, roleOcc };
}

function ends(fixture: Fixture, sourceFirst = true): readonly EditorRelationEnd[] {
  const source = { role: "source", target: fixture.actor, occurrence: fixture.actorOcc };
  const target = { role: "target", target: fixture.role, occurrence: fixture.roleOcc };
  return sourceFirst ? [source, target] : [target, source];
}

describe("Stage 1 / A02: ArchiMate relation kinds and legal ends", () => {
  it("offers exactly the matrix-permitted kinds from Business Actor to Business Role", () => {
    const fixture = makeFixture();
    const options = archimatePack.relationKinds({ context: fixture.context, ends: ends(fixture) });
    const legal = options.filter((option) => option.legal).map((option) => option.relationType);
    // The pinned ArchiMate 3.2 matrix permits these five kinds actor→role.
    expect([...legal].sort()).toEqual(["assignment", "association", "flow", "serving", "triggering"]);
    // Every offered option carries typed reasons when illegal.
    for (const option of options) {
      if (!option.legal) expect(option.reasons.length).toBeGreaterThan(0);
    }
  });

  it("never reverses silently: Role → Actor drops Assignment (the reverse differs)", () => {
    const fixture = makeFixture();
    // Reverse the roles: role becomes source, actor becomes target.
    const reversed: readonly EditorRelationEnd[] = [
      { role: "source", target: fixture.role, occurrence: fixture.roleOcc },
      { role: "target", target: fixture.actor, occurrence: fixture.actorOcc },
    ];
    const options = archimatePack.relationKinds({ context: fixture.context, ends: reversed });
    const legal = options.filter((option) => option.legal).map((option) => option.relationType);
    // The reverse direction does NOT include assignment.
    expect(legal).not.toContain("assignment");
    expect([...legal].sort()).toEqual(["association", "flow", "serving", "triggering"]);
    const assignment = options.find((option) => option.relationType === "assignment");
    expect(assignment?.legal).toBe(false);
    expect(assignment?.reasons.some((reason) => reason.code === "matrix-violation")).toBe(true);
  });

  it("refuses all eleven kinds when the ends are not one source and one target", () => {
    const fixture = makeFixture();
    const options = archimatePack.relationKinds({
      context: fixture.context,
      ends: [{ role: "source", target: fixture.actor, occurrence: fixture.actorOcc }],
    });
    expect(options).toHaveLength(11);
    for (const option of options) {
      expect(option.legal).toBe(false);
      expect(option.reasons.some((reason) => reason.code === "role-mismatch")).toBe(true);
    }
  });

  it("does not offer groupingContainment in the chooser (containment stays out)", () => {
    const fixture = makeFixture();
    const options = archimatePack.relationKinds({ context: fixture.context, ends: ends(fixture) });
    expect(options.some((option) => option.relationType === "groupingContainment")).toBe(false);
  });

  it("refuses an exact duplicate and names the existing relation", () => {
    const existing = relationRef("assignment-1");
    const fixture = makeFixture({
      [existing]: {
        id: existing,
        profile: ARCHIMATE2_PROFILE_ID,
        type: "assignment",
        endpoints: [
          { role: "source", target: entityRef("actor-1") },
          { role: "target", target: entityRef("role-1") },
        ],
        attributes: {},
      },
    });
    const options = archimatePack.relationKinds({ context: fixture.context, ends: ends(fixture) });
    const assignment = options.find((option) => option.relationType === "assignment");
    expect(assignment?.legal).toBe(false);
    expect(assignment?.reasons.some((reason) => reason.code === "duplicate-relation")).toBe(true);
    expect(assignment?.existingRelationId).toBe(existing);
  });

  it("enforces junction incident-type uniformity on legalEnds and relationKinds", () => {
    const junction = entityRef("junction-1");
    const junctionOcc = occurrenceRef("occ-junction-1");
    const existing = relationRef("serving-1");
    const docId = documentRef("a02-j-doc");
    const activeViewId = viewRef("a02-j-view");
    const actor = entityRef("actor-1");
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
      [junction]: {
        id: junction,
        profile: ARCHIMATE2_PROFILE_ID,
        type: "junction",
        attributes: { operator: { kind: "enum", value: "and" } },
      },
    };
    const document = {
      ...createDocument({ documentId: docId, profileRefs: [ARCHIMATE2_PROFILE_ID] }),
      entities,
      relations: {
        [existing]: {
          id: existing,
          profile: ARCHIMATE2_PROFILE_ID,
          type: "serving",
          endpoints: [
            { role: "source", target: junction },
            { role: "target", target: actor },
          ],
          attributes: {},
        },
      },
    };
    const view = {
      ...createView({ viewId: activeViewId, semanticDocumentId: docId }),
      entityOccurrences: {
        [junctionOcc]: { id: junctionOcc, entity: junction, geometry: { x: 0, y: 0, width: 60, height: 60 } },
        [occurrenceRef("occ-actor-1")]: {
          id: occurrenceRef("occ-actor-1"),
          entity: actor,
          geometry: { x: 300, y: 0, width: 160, height: 96 },
        },
      },
    };
    const placement = createPlacement({ documentId: docId, viewId: activeViewId, layoutMode: "manual" });
    const context: EditorPackContext = {
      document,
      views: { [activeViewId]: view },
      activeViewId,
      placements: { [activeViewId]: placement },
      collapsed: [],
    };
    // The junction already carries a Serving; a Triggering may not join it.
    const junctionEnds: readonly EditorRelationEnd[] = [
      { role: "source", target: junction, occurrence: junctionOcc },
      { role: "target", target: actor, occurrence: occurrenceRef("occ-actor-1") },
    ];
    const options = archimatePack.relationKinds({ context, ends: junctionEnds });
    const triggering = options.find((option) => option.relationType === "triggering");
    // Triggering junction→actor IS matrix-legal (the matrix permits it), so the
    // only refusal can come from junction incident-type uniformity: the
    // junction already carries a Serving.
    expect(triggering).toBeDefined();
    expect(triggering?.reasons.some((r) => r.code === "matrix-violation")).toBe(false);
    expect(triggering?.reasons.some((reason) => reason.code === "junction-incident-uniformity")).toBe(true);
    expect(triggering?.legal).toBe(false);
    // legalEnds marks the junction illegal for a different relation type.
    const legalEnds = archimatePack.legalEnds({
      context,
      role: "source",
      relationType: "triggering",
      selectedEnds: [{ role: "target", target: actor, occurrence: occurrenceRef("occ-actor-1") }],
    });
    const junctionEnd = legalEnds.find((end) => end.occurrence === junctionOcc);
    expect(junctionEnd?.legal).toBe(false);
    expect(junctionEnd?.reasons.some((reason) => reason.code === "junction-incident-uniformity")).toBe(true);
  });

  it("legalEnds lists drawn occurrences with typed reasons and skips already-selected ones", () => {
    const fixture = makeFixture();
    const legalEnds = archimatePack.legalEnds({
      context: fixture.context,
      role: "target",
      relationType: "assignment",
      selectedEnds: [{ role: "source", target: fixture.actor, occurrence: fixture.actorOcc }],
    });
    expect(legalEnds.length).toBeGreaterThan(0);
    const roleEnd = legalEnds.find((end) => end.occurrence === fixture.roleOcc);
    expect(roleEnd?.legal).toBe(true);
    expect(roleEnd?.target).toBe(fixture.role);
    // The already-selected source occurrence is refused for the target role.
    const actorEnd = legalEnds.find((end) => end.occurrence === fixture.actorOcc);
    expect(actorEnd?.legal).toBe(false);
    expect(actorEnd?.reasons.some((reason) => reason.code === "already-selected")).toBe(true);
  });

  it("legalEnds refuses a matrix-illegal target with a typed reason", () => {
    const fixture = makeFixture();
    // Assignment from Business Role (source) to Business Actor (target) is not
    // in the matrix (role→actor permits only flow, association, triggering,
    // serving); ask for target ends of an assignment whose source is the role.
    const legalEnds = archimatePack.legalEnds({
      context: fixture.context,
      role: "target",
      relationType: "assignment",
      selectedEnds: [{ role: "source", target: fixture.role, occurrence: fixture.roleOcc }],
    });
    const actorEnd = legalEnds.find((end) => end.occurrence === fixture.actorOcc);
    expect(actorEnd).toBeDefined();
    expect(actorEnd?.legal).toBe(false);
    expect(actorEnd?.reasons.some((reason) => reason.code === "matrix-violation")).toBe(true);
  });

  it("declares directed vs undirected per kind (association is undirected)", () => {
    const fixture = makeFixture();
    const options = archimatePack.relationKinds({ context: fixture.context, ends: ends(fixture) });
    const association = options.find((option) => option.relationType === "association");
    expect(association?.direction).toBe("undirected");
    const assignment = options.find((option) => option.relationType === "assignment");
    expect(assignment?.direction).toBe("directed");
    // Roles are the binary source/target pair with entity targets only.
    expect(assignment?.roles).toEqual([
      { role: "source", min: 1, max: 1, targets: ["entity"] },
      { role: "target", min: 1, max: 1, targets: ["entity"] },
    ]);
  });
});
