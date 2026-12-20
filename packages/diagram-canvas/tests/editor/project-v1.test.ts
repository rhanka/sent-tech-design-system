import { describe, expect, it } from "vitest";
import {
  ARCHIMATE2_PROFILE_ID,
  GENERIC2_PROFILE_ID,
  createDocument,
  createPlacement,
  createView,
  documentRef,
  entityRef,
  occurrenceRef,
  pinOccurrence,
  text,
  viewRef,
  type Entity,
  type EntityOccurrence,
  type ProfileId,
} from "@sentropic/diagram-core";
import {
  EDITOR_PROJECT_SCHEMA,
  decodeEditorProject,
  encodeEditorProject,
  isLegacyCooperationRecord,
  validateEditorProject,
  type EditorProjectV1,
} from "../../src/editor/core/index.js";
import { cooperation } from "../../src/editor/project.js";
import { createMemoryEditorStorage } from "./doubles.js";

function makeTwoViewProject(profile: ProfileId = GENERIC2_PROFILE_ID): EditorProjectV1 {
  const docId = documentRef("multi-view-doc");
  const v1Id = viewRef("view-1");
  const v2Id = viewRef("view-2");
  const eA = entityRef("ent-a");
  const eB = entityRef("ent-b");
  const occA1 = occurrenceRef("occ-a-1");
  const occB1 = occurrenceRef("occ-b-1");
  const occA2 = occurrenceRef("occ-a-2");

  const entities: Record<string, Entity> = {
    [eA]: { id: eA, profile, type: profile === ARCHIMATE2_PROFILE_ID ? "business-actor" : "container", attributes: { name: text("Alpha") } },
    [eB]: { id: eB, profile, type: profile === ARCHIMATE2_PROFILE_ID ? "business-role" : "node", attributes: { name: text("Beta") } },
  };
  const v1Occs: Record<string, EntityOccurrence> = {
    [occA1]: { id: occA1, entity: eA, geometry: { x: 20, y: 30, width: 320, height: 200 } },
    [occB1]: { id: occB1, entity: eB, geometry: { x: 60, y: 80, width: 160, height: 72 }, group: "g-alpha" },
  };
  const v2Occs: Record<string, EntityOccurrence> = {
    [occA2]: { id: occA2, entity: eA, geometry: { x: 100, y: 120, width: 240, height: 140 } },
  };

  const view1 = {
    ...createView({ viewId: v1Id, semanticDocumentId: docId }),
    entityOccurrences: v1Occs,
    groups: profile === GENERIC2_PROFILE_ID ? { "g-alpha": { id: "g-alpha", occurrence: occA1 } } : {},
  };
  const view2 = {
    ...createView({ viewId: v2Id, semanticDocumentId: docId }),
    entityOccurrences: v2Occs,
  };

  const placement1 = pinOccurrence(
    createPlacement({ documentId: docId, viewId: v1Id, layoutMode: "manual" }),
    view1,
    occA1,
    20,
    30,
    { w: 320, h: 200 },
  );
  const placement2 = pinOccurrence(
    createPlacement({ documentId: docId, viewId: v2Id, layoutMode: "manual" }),
    view2,
    occA2,
    100,
    120,
  );

  return {
    schema: EDITOR_PROJECT_SCHEMA,
    projectId: "proj-multi",
    profile,
    document: { ...createDocument({ documentId: docId, profileRefs: [profile] }), entities, relations: {} },
    views: { [v1Id]: view1, [v2Id]: view2 },
    placements: { [v1Id]: placement1, [v2Id]: placement2 },
    presentations: {},
    folds: { [v1Id]: [], [v2Id]: [] },
  };
}

describe("C04: versioned editor project codec and per-view validation", () => {
  it("detects and refuses legacy cooperation records without rewriting bytes", async () => {
    const legacyRaw = JSON.stringify({
      schema: "ds:cooperation-journal/1",
      project: cooperation(),
      audit: [],
      undo: [],
      redo: [],
    });
    const storage = createMemoryEditorStorage(legacyRaw);
    expect(isLegacyCooperationRecord(JSON.parse(legacyRaw))).toBe(true);
    expect(isLegacyCooperationRecord(cooperation())).toBe(true);
    expect(isLegacyCooperationRecord(makeTwoViewProject())).toBe(false);

    const decoded = decodeEditorProject(await storage.load() ?? "");
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) {
      expect(decoded.reasons.some((r) => r.code === "legacy-project-schema")).toBe(true);
    }
    // Storage bytes must remain completely untouched.
    expect(storage.peek()).toBe(legacyRaw);
    expect(storage.writes).toBe(0);
  });

  it("round-trips a valid multi-view project byte-for-byte with independent locks and size overrides", () => {
    const project = makeTwoViewProject(GENERIC2_PROFILE_ID);
    const reasons = validateEditorProject(project, { authorizedProfile: GENERIC2_PROFILE_ID });
    expect(reasons).toEqual([]);

    const encoded = encodeEditorProject(project);
    const decoded = decodeEditorProject(encoded, { authorizedProfile: GENERIC2_PROFILE_ID });
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(encodeEditorProject(decoded.project)).toBe(encoded);
  });

  it("rejects a second view that shares or references locks from another view", () => {
    const project = makeTwoViewProject(GENERIC2_PROFILE_ID);
    const occFromView1 = occurrenceRef("occ-a-1");
    const v2Id = viewRef("view-2");
    const p2 = project.placements[v2Id]!;
    const bad: EditorProjectV1 = {
      ...project,
      placements: {
        ...project.placements,
        [v2Id]: {
          ...p2,
          locks: {
            ...p2.locks,
            [occFromView1]: { occurrence: occFromView1, x: 20, y: 30 },
          },
        },
      },
    };
    const reasons = validateEditorProject(bad);
    expect(reasons.some((r) => r.code === "foreign-lock")).toBe(true);
  });

  it("rejects orphan placements, orphan folds, duplicate fold entries, and foreign profiles", () => {
    const project = makeTwoViewProject(GENERIC2_PROFILE_ID);
    const ghostView = viewRef("ghost-view");

    // Orphan placement for non-existent view.
    const orphanPlacement: EditorProjectV1 = {
      ...project,
      placements: {
        ...project.placements,
        [ghostView]: createPlacement({ documentId: project.document.documentId, viewId: ghostView, layoutMode: "manual" }),
      },
    };
    expect(validateEditorProject(orphanPlacement).some((r) => r.code === "foreign-placement")).toBe(true);

    // Orphan fold for non-existent view.
    const orphanFold: EditorProjectV1 = {
      ...project,
      folds: { ...project.folds, [ghostView]: [] },
    };
    expect(validateEditorProject(orphanFold).some((r) => r.code === "foreign-fold")).toBe(true);

    // Duplicate fold entry and unknown occurrence in fold.
    const v1Id = viewRef("view-1");
    const dupFold: EditorProjectV1 = {
      ...project,
      folds: { ...project.folds, [v1Id]: [occurrenceRef("occ-a-1"), occurrenceRef("occ-a-1")] },
    };
    expect(validateEditorProject(dupFold).some((r) => r.code === "invalid-fold")).toBe(true);

    const foreignFoldOcc: EditorProjectV1 = {
      ...project,
      folds: { ...project.folds, [v1Id]: [occurrenceRef("occ-a-2")] },
    };
    expect(validateEditorProject(foreignFoldOcc).some((r) => r.code === "foreign-fold")).toBe(true);

    // Foreign authorized profile and mismatched document profileRefs.
    expect(validateEditorProject(project, { authorizedProfile: ARCHIMATE2_PROFILE_ID }).some((r) => r.code === "foreign-profile")).toBe(true);

    const badDocProfile: EditorProjectV1 = {
      ...project,
      document: { ...project.document, profileRefs: [GENERIC2_PROFILE_ID, ARCHIMATE2_PROFILE_ID] },
    };
    expect(validateEditorProject(badDocProfile).some((r) => r.code === "foreign-profile")).toBe(true);
  });

  it("rejects mismatched lock coordinates and non-positive or non-finite geometry", () => {
    const project = makeTwoViewProject(GENERIC2_PROFILE_ID);
    const v1Id = viewRef("view-1");
    const occA1 = occurrenceRef("occ-a-1");

    const shiftedLock: EditorProjectV1 = {
      ...project,
      placements: {
        ...project.placements,
        [v1Id]: {
          ...project.placements[v1Id]!,
          locks: { [occA1]: { occurrence: occA1, x: 999, y: 30 } },
        },
      },
    };
    expect(validateEditorProject(shiftedLock).some((r) => r.code === "inconsistent-lock")).toBe(true);

    const badSize: EditorProjectV1 = {
      ...project,
      views: {
        ...project.views,
        [v1Id]: {
          ...project.views[v1Id]!,
          entityOccurrences: {
            ...project.views[v1Id]!.entityOccurrences,
            [occA1]: {
              ...project.views[v1Id]!.entityOccurrences[occA1]!,
              geometry: { x: 20, y: 30, width: 0, height: 200 },
            },
          },
        },
      },
    };
    expect(validateEditorProject(badSize).some((r) => r.code === "invalid-geometry")).toBe(true);
  });
});
