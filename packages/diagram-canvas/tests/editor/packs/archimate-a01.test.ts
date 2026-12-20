import { describe, expect, it } from "vitest";
import {
  ARCHIMATE2_PROFILE_ID,
  ARCHIMATE_CATALOGUE,
  createDocument,
  createPlacement,
  createView,
  documentRef,
  entityRef,
  occurrenceRef,
  viewRef,
  type Entity,
  type EntityOccurrence,
} from "@sentropic/diagram-core";
import {
  EDITOR_PROJECT_SCHEMA,
  EDITOR_SCENE_SCHEMA,
  type EditorPackContext,
  type EditorProjectV1,
} from "../../../src/editor/core/index.js";
import { archimatePack } from "../../../src/editor/packs/archimate/index.js";

/**
 * Stage 1 / A01: the ArchiMate (`archimate@2`) pack exposes the pinned
 * 61-row catalogue, its fields and its measurements behind the frozen
 * Stage 0 pack interface. The failing checks first: a palette search must
 * find `Role` (Business Role / BusinessRole row) and a Junction without an
 * operator must be refused by `fields`/`validate`.
 */

function archimateContext(entities: Record<string, Entity>, occurrences: Record<string, EntityOccurrence>): EditorPackContext {
  const docId = documentRef("a01-doc");
  const activeViewId = viewRef("a01-view");
  const document = {
    ...createDocument({ documentId: docId, profileRefs: [ARCHIMATE2_PROFILE_ID] }),
    entities,
  };
  const view = {
    ...createView({ viewId: activeViewId, semanticDocumentId: docId }),
    entityOccurrences: occurrences,
  };
  const placement = createPlacement({ documentId: docId, viewId: activeViewId, layoutMode: "manual" });
  const project: EditorProjectV1 = {
    schema: EDITOR_PROJECT_SCHEMA,
    projectId: "proj-a01",
    profile: ARCHIMATE2_PROFILE_ID,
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

describe("Stage 1 / A01: ArchiMate pack palette, fields and measure", () => {
  it("declares the archimate@2 profile and a stable pack version", () => {
    expect(archimatePack.profile).toBe(ARCHIMATE2_PROFILE_ID);
    expect(typeof archimatePack.version).toBe("string");
    expect(archimatePack.version.length).toBeGreaterThan(0);
  });

  it("exposes all 61 concrete catalogue rows as palette items", () => {
    expect(ARCHIMATE_CATALOGUE).toHaveLength(61);
    expect(archimatePack.palette).toHaveLength(61);
    const ids = new Set(archimatePack.palette.map((item) => item.id));
    for (const row of ARCHIMATE_CATALOGUE) {
      expect(ids.has(row.id)).toBe(true);
    }
    // No duplicate ids, every item grouped and labelled.
    expect(ids.size).toBe(61);
    for (const item of archimatePack.palette) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.group.length).toBeGreaterThan(0);
    }
  });

  it("finds Role by search: keywords cover the spaced and camel-case names", () => {
    const role = archimatePack.palette.find((item) => item.id === "business-role");
    expect(role).toBeDefined();
    expect(role?.label).toMatch(/role/i);
    const keywords = (role?.keywords ?? []).join(" ").toLowerCase();
    expect(keywords).toContain("role");
    // A search for "Role" must match Business Role and not miss it.
    const matches = archimatePack.palette.filter((item) =>
      `${item.label} ${(item.keywords ?? []).join(" ")}`.toLowerCase().includes("role"),
    );
    expect(matches.some((item) => item.id === "business-role")).toBe(true);
    expect(matches.some((item) => item.id === "application-role" || item.id === "business-role")).toBe(true);
  });

  it("groups palette items by layer and marks grouping as a container", () => {
    const grouping = archimatePack.palette.find((item) => item.id === "grouping");
    expect(grouping?.isContainer).toBe(true);
    const actor = archimatePack.palette.find((item) => item.id === "business-actor");
    expect(actor?.group).toBe("business");
    const node = archimatePack.palette.find((item) => item.id === "node");
    expect(node?.group).toBe("technology");
    // Junction sits outside the layered groups (layer "none" in the catalogue).
    const junction = archimatePack.palette.find((item) => item.id === "junction");
    expect(junction).toBeDefined();
  });

  it("declares name/layer/aspect fields per entity type and requires an operator on Junction", () => {
    const actorFields = archimatePack.fields({ kind: "entity", type: "business-actor" });
    const names = actorFields.map((field) => field.name);
    expect(names).toContain("name");
    expect(names).toContain("layer");
    expect(names).toContain("aspect");
    const name = actorFields.find((field) => field.name === "name");
    expect(name?.kind).toBe("text");
    expect(name?.required).toBe(true);
    expect(name?.maxLength).toBe(200);
    const layer = actorFields.find((field) => field.name === "layer");
    expect(layer?.kind).toBe("enum");
    expect(layer?.options).toEqual(["business"]);

    // Grouping starts empty: no required name.
    const groupingFields = archimatePack.fields({ kind: "entity", type: "grouping" });
    const groupingName = groupingFields.find((field) => field.name === "name");
    expect(groupingName?.required).toBe(false);

    // Junction: the operator is required, and there is no invented name field.
    const junctionFields = archimatePack.fields({ kind: "entity", type: "junction" });
    const operator = junctionFields.find((field) => field.name === "operator");
    expect(operator).toBeDefined();
    expect(operator?.kind).toBe("enum");
    expect(operator?.required).toBe(true);
    expect(operator?.options).toEqual(["and", "or"]);
    expect(junctionFields.some((field) => field.name === "name")).toBe(false);
  });

  it("declares relation fields for access, influence and association", () => {
    const access = archimatePack.fields({ kind: "relation", type: "access" });
    expect(access.some((field) => field.name === "accessMode")).toBe(true);
    const influence = archimatePack.fields({ kind: "relation", type: "influence" });
    expect(influence.some((field) => field.name === "strength")).toBe(true);
    const association = archimatePack.fields({ kind: "relation", type: "association" });
    expect(association.some((field) => field.name === "directed")).toBe(true);
    const serving = archimatePack.fields({ kind: "relation", type: "serving" });
    expect(serving).toEqual([]);
  });

  it("refuses an operatorless Junction in validate with a typed reason", () => {
    const junction = entityRef("junction-1");
    const entities: Record<string, Entity> = {
      [junction]: {
        id: junction,
        profile: ARCHIMATE2_PROFILE_ID,
        type: "junction",
        // No operator attribute at all.
        attributes: {},
      },
    };
    const context = archimateContext(entities, {});
    const reasons = archimatePack.validate(context);
    expect(reasons.some((reason) => reason.code === "junction-operator-required")).toBe(true);
    const reason = reasons.find((r) => r.code === "junction-operator-required");
    expect(reason?.refs).toContain(junction);
  });

  it("accepts a Junction with an operator and a named Business Role", () => {
    const junction = entityRef("junction-1");
    const role = entityRef("role-1");
    const entities: Record<string, Entity> = {
      [junction]: {
        id: junction,
        profile: ARCHIMATE2_PROFILE_ID,
        type: "junction",
        attributes: { operator: { kind: "enum", value: "and" } },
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
    const context = archimateContext(entities, {});
    expect(archimatePack.validate(context)).toEqual([]);
  });

  it("refuses a wrong derived layer/aspect for the type", () => {
    const role = entityRef("role-1");
    const entities: Record<string, Entity> = {
      [role]: {
        id: role,
        profile: ARCHIMATE2_PROFILE_ID,
        type: "business-role",
        attributes: {
          name: { kind: "text", value: "Claims handler" },
          layer: { kind: "enum", value: "application" },
          aspect: { kind: "enum", value: "active" },
        },
      },
    };
    const context = archimateContext(entities, {});
    const reasons = archimatePack.validate(context);
    expect(reasons.some((reason) => reason.code === "derived-attribute-mismatch")).toBe(true);
  });

  it("measures a card from its name and a grouping zone larger than a leaf", () => {
    const actor = archimatePack.measure({
      context: archimateContext({}, {}),
      entityType: "business-actor",
      attributes: { name: { kind: "text", value: "Customer" } },
    });
    expect(actor.width).toBeGreaterThan(0);
    expect(actor.height).toBeGreaterThan(0);

    const longName = archimatePack.measure({
      context: archimateContext({}, {}),
      entityType: "business-actor",
      attributes: { name: { kind: "text", value: "International Claims Handling Department" } },
    });
    expect(longName.width).toBeGreaterThanOrEqual(actor.width);

    const zone = archimatePack.measure({
      context: archimateContext({}, {}),
      entityType: "grouping",
      attributes: {},
    });
    expect(zone.width).toBeGreaterThan(actor.width);
    expect(zone.height).toBeGreaterThan(actor.height);
    expect(zone.minWidth).toBeGreaterThan(0);
    expect(zone.minHeight).toBeGreaterThan(0);
  });

  it("projects a scene over the retained view with stable occurrence subparts", () => {
    const actor = entityRef("actor-1");
    const occ = occurrenceRef("occ-actor-1");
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
    };
    const occurrences: Record<string, EntityOccurrence> = {
      [occ]: { id: occ, entity: actor, geometry: { x: 40, y: 40, width: 160, height: 96 } },
    };
    const context = archimateContext(entities, occurrences);
    const projection = archimatePack.projectScene({ context, viewId: context.activeViewId });
    expect(projection.schema).toBe(EDITOR_SCENE_SCHEMA);
    expect(projection.viewId).toBe(context.activeViewId);
    expect(projection.scene.nodes.length).toBeGreaterThan(0);
    const subpart = projection.subparts.find((s) => s.occurrence === occ);
    expect(subpart).toBeDefined();
    expect(subpart?.kind).toBe("body");
    expect(subpart?.bounds.width).toBeGreaterThan(0);
    expect(typeof subpart?.accessibleName).toBe("string");
  });
});
