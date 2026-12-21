import { describe, expect, it } from "vitest";
import {
  GENERIC2_PROFILE_ID,
  createDocument,
  createPlacement,
  createView,
  documentRef,
  entityRef,
  occurrenceRef,
  viewRef,
  type Entity,
  type EntityOccurrence,
  type ProfileId,
} from "@sentropic/diagram-core";
import {
  EDITOR_PROJECT_SCHEMA,
  checkPackProfile,
  type EditorPackContext,
  type EditorProjectV1,
} from "../../../src/editor/core/index.js";
import { r7Pack } from "../../../src/editor/packs/r7/index.js";

/**
 * Stage 1 / R01: the R7 (`generic@2`) pack binds explicitly to its profile,
 * exposes Card and Zone palette factories, and validates category keys and
 * names. The failing checks first: an empty generic@2 document must be
 * addable, and a generic@1 document must never open.
 */

function makeContext(
  profile: ProfileId = GENERIC2_PROFILE_ID,
  entities: Record<string, Entity> = {},
  occurrences: Record<string, EntityOccurrence> = {},
): EditorPackContext {
  const docId = documentRef("r01-doc");
  const activeViewId = viewRef("r01-view");
  const document = {
    ...createDocument({ documentId: docId, profileRefs: [profile] }),
    entities,
  };
  const view = {
    ...createView({ viewId: activeViewId, semanticDocumentId: docId }),
    entityOccurrences: occurrences,
  };
  const placement = createPlacement({ documentId: docId, viewId: activeViewId, layoutMode: "manual" });
  const project: EditorProjectV1 = {
    schema: EDITOR_PROJECT_SCHEMA,
    projectId: "proj-r01",
    profile,
    document,
    views: { [activeViewId]: view },
    placements: { [activeViewId]: placement },
    presentations: {},
    folds: { [activeViewId]: [] },
  };
  return {
    document: project.document,
    views: project.views,
    activeViewId,
    placements: project.placements,
    collapsed: [],
  };
}

describe("Stage 1 / R01: R7 pack binding, palette and validation", () => {
  it("declares the generic@2 profile and refuses to open a generic@1 document", () => {
    expect(r7Pack.profile).toBe(GENERIC2_PROFILE_ID);
    const generic1Doc = createDocument({ documentId: documentRef("d"), profileRefs: ["generic@1" as ProfileId] });
    const reason = checkPackProfile({
      authorizedProfile: GENERIC2_PROFILE_ID,
      document: generic1Doc,
      pack: r7Pack,
    });
    expect(reason?.code).toBe("foreign-profile");
    // An empty generic@2 document matches.
    const generic2Doc = createDocument({ documentId: documentRef("d"), profileRefs: [GENERIC2_PROFILE_ID] });
    expect(
      checkPackProfile({ authorizedProfile: GENERIC2_PROFILE_ID, document: generic2Doc, pack: r7Pack }),
    ).toBeUndefined();
  });

  it("exposes Card (node) and Zone (container) palette items", () => {
    const card = r7Pack.palette.find((item) => item.id === "node");
    const zone = r7Pack.palette.find((item) => item.id === "container");
    expect(card).toBeDefined();
    expect(card?.label).toMatch(/card/i);
    expect(card?.isContainer).toBeFalsy();
    expect(zone).toBeDefined();
    expect(zone?.label).toMatch(/zone/i);
    expect(zone?.isContainer).toBe(true);
    // Both carry default sizes for the placement ghost.
    expect(card?.defaultSize?.width).toBeGreaterThan(0);
    expect(zone?.defaultSize?.width).toBeGreaterThan(card?.defaultSize?.width ?? 0);
  });

  it("declares name and category fields for node and container", () => {
    const nodeFields = r7Pack.fields({ kind: "entity", type: "node" });
    const name = nodeFields.find((field) => field.name === "name");
    expect(name?.kind).toBe("text");
    expect(name?.required).toBe(true);
    expect(name?.maxLength).toBe(200);
    const category = nodeFields.find((field) => field.name === "category");
    expect(category).toBeDefined();
    expect(category?.kind).toBe("text");
    expect(category?.maxLength).toBe(40);
    expect(category?.pattern).toBe("^[a-z][a-z0-9-]*$");

    const containerFields = r7Pack.fields({ kind: "entity", type: "container" });
    expect(containerFields.some((field) => field.name === "name")).toBe(true);
    expect(containerFields.some((field) => field.name === "category")).toBe(true);
  });

  it("declares a label field for link relations, up to 200 characters", () => {
    const linkFields = r7Pack.fields({ kind: "relation", type: "link" });
    const label = linkFields.find((field) => field.name === "label");
    expect(label).toBeDefined();
    expect(label?.kind).toBe("text");
    expect(label?.maxLength).toBe(200);
  });

  it("validates an empty generic@2 document without reasons", () => {
    const context = makeContext();
    expect(r7Pack.validate(context)).toEqual([]);
  });

  it("refuses a node without a name", () => {
    const node = entityRef("node-1");
    const context = makeContext(GENERIC2_PROFILE_ID, {
      [node]: { id: node, profile: GENERIC2_PROFILE_ID, type: "node", attributes: {} },
    });
    const reasons = r7Pack.validate(context);
    expect(reasons.some((reason) => reason.code === "name-required")).toBe(true);
  });

  it("refuses a name longer than 200 characters", () => {
    const node = entityRef("node-1");
    const context = makeContext(GENERIC2_PROFILE_ID, {
      [node]: {
        id: node,
        profile: GENERIC2_PROFILE_ID,
        type: "node",
        attributes: { name: { kind: "text", value: "x".repeat(201) } },
      },
    });
    const reasons = r7Pack.validate(context);
    expect(reasons.some((reason) => reason.code === "name-too-long")).toBe(true);
  });

  it("accepts a 200-character name and refuses 201", () => {
    const node = entityRef("node-1");
    const ok = makeContext(GENERIC2_PROFILE_ID, {
      [node]: {
        id: node,
        profile: GENERIC2_PROFILE_ID,
        type: "node",
        attributes: { name: { kind: "text", value: "x".repeat(200) } },
      },
    });
    expect(r7Pack.validate(ok).filter((r) => r.code.startsWith("name"))).toEqual([]);
    const ko = makeContext(GENERIC2_PROFILE_ID, {
      [node]: {
        id: node,
        profile: GENERIC2_PROFILE_ID,
        type: "node",
        attributes: { name: { kind: "text", value: "x".repeat(201) } },
      },
    });
    expect(r7Pack.validate(ko).some((r) => r.code === "name-too-long")).toBe(true);
  });

  it("refuses an invalid category key and accepts a legal one", () => {
    const node = entityRef("node-1");
    const bad = makeContext(GENERIC2_PROFILE_ID, {
      [node]: {
        id: node,
        profile: GENERIC2_PROFILE_ID,
        type: "node",
        attributes: {
          name: { kind: "text", value: "Card" },
          category: { kind: "text", value: "Invalid Key" },
        },
      },
    });
    expect(r7Pack.validate(bad).some((reason) => reason.code === "invalid-category-key")).toBe(true);
    // Uppercase start, underscore, and over-40 are all refused.
    for (const key of ["1start", "has_underscore", "a".repeat(41), ""]) {
      const ctx = makeContext(GENERIC2_PROFILE_ID, {
        [node]: {
          id: node,
          profile: GENERIC2_PROFILE_ID,
          type: "node",
          attributes: {
            name: { kind: "text", value: "Card" },
            ...(key === "" ? {} : { category: { kind: "text", value: key } }),
          },
        },
      });
      if (key === "") continue; // absent category is legal (optional)
      expect(r7Pack.validate(ctx).some((reason) => reason.code === "invalid-category-key")).toBe(true);
    }
    const good = makeContext(GENERIC2_PROFILE_ID, {
      [node]: {
        id: node,
        profile: GENERIC2_PROFILE_ID,
        type: "node",
        attributes: {
          name: { kind: "text", value: "Card" },
          category: { kind: "text", value: "claims-domain" },
        },
      },
    });
    expect(r7Pack.validate(good)).toEqual([]);
  });

  it("measures a card and a zone with distinct default boxes", () => {
    const context = makeContext();
    const card = r7Pack.measure({
      context,
      entityType: "node",
      attributes: { name: { kind: "text", value: "Card" } },
    });
    const zone = r7Pack.measure({ context, entityType: "container", attributes: {} });
    expect(card.width).toBeGreaterThan(0);
    expect(card.height).toBeGreaterThan(0);
    expect(zone.width).toBeGreaterThan(card.width);
    expect(zone.height).toBeGreaterThan(card.height);
    expect(zone.minWidth).toBeGreaterThan(0);
    expect(zone.minHeight).toBeGreaterThan(0);
  });

  it("projects a scene over the retained view with stable subparts", () => {
    const node = entityRef("node-1");
    const occ = occurrenceRef("occ-node-1");
    const context = makeContext(
      GENERIC2_PROFILE_ID,
      {
        [node]: {
          id: node,
          profile: GENERIC2_PROFILE_ID,
          type: "node",
          attributes: { name: { kind: "text", value: "Card" } },
        },
      },
      { [occ]: { id: occ, entity: node, geometry: { x: 0, y: 0, width: 160, height: 72 } } },
    );
    const projection = r7Pack.projectScene({ context, viewId: context.activeViewId });
    expect(projection.viewId).toBe(context.activeViewId);
    const subpart = projection.subparts.find((s) => s.occurrence === occ);
    expect(subpart).toBeDefined();
    expect(subpart?.kind).toBe("body");
  });

  it("offers the R03 node <-> container retype for a real entity", () => {
    // R03 landed: retypes are no longer stubbed. A node converts to a container.
    const node = entityRef("node-1");
    const context = makeContext(GENERIC2_PROFILE_ID, {
      [node]: {
        id: node,
        profile: GENERIC2_PROFILE_ID,
        type: "node",
        attributes: { name: { kind: "text", value: "Card" } },
      },
    });
    const options = r7Pack.retypes({ context, entity: node });
    expect(options).toHaveLength(1);
    expect(options[0]?.targetType).toBe("container");
    expect(options[0]?.legal).toBe(true);
    // An unknown entity still returns no candidates.
    expect(r7Pack.retypes({ context, entity: entityRef("missing") })).toEqual([]);
  });
});
