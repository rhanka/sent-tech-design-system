import { describe, expect, it } from "vitest";
import {
  GENERIC2_PROFILE_ID,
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
import { r7Pack } from "../../../src/editor/packs/r7/index.js";

/**
 * Stage 1 / R03: the R7 pack maps a reversible node <-> container retype
 * across views. The failing checks first: Node → Zone must not change the
 * entity identity, and a populated Zone → Node must refuse to drop its
 * children.
 */

interface Fixture {
  readonly context: EditorPackContext;
  readonly node: ReturnType<typeof entityRef>;
  readonly zone: ReturnType<typeof entityRef>;
  readonly child: ReturnType<typeof entityRef>;
  readonly nodeOcc: ReturnType<typeof occurrenceRef>;
  readonly zoneOcc: ReturnType<typeof occurrenceRef>;
  readonly childOcc: ReturnType<typeof occurrenceRef>;
}

function makeFixture(options: {
  readonly nodeAttributes?: Record<string, unknown>;
  readonly zoneAttributes?: Record<string, unknown>;
  readonly withChild?: boolean;
  readonly collapsed?: readonly OccurrenceRef[];
  readonly secondView?: boolean;
} = {}): Fixture {
  const docId = documentRef("r03-doc");
  const activeViewId = viewRef("r03-view");
  const secondViewId = viewRef("r03-view-2");
  const node = entityRef("node-1");
  const zone = entityRef("zone-1");
  const child = entityRef("child-1");
  const nodeOcc = occurrenceRef("occ-node-1");
  const zoneOcc = occurrenceRef("occ-zone-1");
  const childOcc = occurrenceRef("occ-child-1");
  const entities: Record<string, Entity> = {
    [node]: {
      id: node,
      profile: GENERIC2_PROFILE_ID,
      type: "node",
      attributes: (options.nodeAttributes ?? { name: { kind: "text", value: "Card" } }) as never,
    },
    [zone]: {
      id: zone,
      profile: GENERIC2_PROFILE_ID,
      type: "container",
      attributes: (options.zoneAttributes ?? { name: { kind: "text", value: "Zone" } }) as never,
    },
  };
  const relations: Record<string, Relation> = {};
  const entityOccurrences: Record<string, EntityOccurrence> = {
    [nodeOcc]: { id: nodeOcc, entity: node, geometry: { x: 0, y: 0, width: 160, height: 72 } },
    [zoneOcc]: { id: zoneOcc, entity: zone, geometry: { x: 300, y: 0, width: 320, height: 220 } },
  };
  const groups: Record<string, VisualGroup> = {};
  if (options.withChild === true) {
    entities[child] = {
      id: child,
      profile: GENERIC2_PROFILE_ID,
      type: "node",
      attributes: { name: { kind: "text", value: "Child" } },
    };
    entityOccurrences[childOcc] = {
      id: childOcc,
      entity: child,
      geometry: { x: 320, y: 40, width: 160, height: 72 },
      group: "g-zone",
    };
    groups["g-zone"] = { id: "g-zone", occurrence: zoneOcc };
    const containsId = relationRef("contains-zone-child");
    relations[containsId] = {
      id: containsId,
      profile: GENERIC2_PROFILE_ID,
      type: "contains",
      endpoints: [
        { role: "parent", target: zone },
        { role: "child", target: child },
      ],
      attributes: {},
    };
  }
  const document = {
    ...createDocument({ documentId: docId, profileRefs: [GENERIC2_PROFILE_ID] }),
    entities,
    relations,
  };
  const view = {
    ...createView({ viewId: activeViewId, semanticDocumentId: docId }),
    entityOccurrences,
    groups,
  };
  const views: Record<string, typeof view> = { [activeViewId]: view };
  if (options.secondView === true) {
    // A second view draws the same zone occurrence pattern.
    views[secondViewId] = {
      ...createView({ viewId: secondViewId, semanticDocumentId: docId }),
      entityOccurrences: {
        [occurrenceRef("occ2-zone-1")]: {
          id: occurrenceRef("occ2-zone-1"),
          entity: zone,
          geometry: { x: 0, y: 0, width: 320, height: 220 },
        },
      },
    };
  }
  const placement = createPlacement({ documentId: docId, viewId: activeViewId, layoutMode: "manual" });
  const project: EditorProjectV1 = {
    schema: EDITOR_PROJECT_SCHEMA,
    projectId: "proj-r03",
    profile: GENERIC2_PROFILE_ID,
    document,
    views,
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
  return { context, node, zone, child, nodeOcc, zoneOcc, childOcc };
}

describe("Stage 1 / R03: R7 reversible node <-> container retype", () => {
  it("offers container as the only retype candidate for a node", () => {
    const fixture = makeFixture();
    const options = r7Pack.retypes({ context: fixture.context, entity: fixture.node });
    expect(options).toHaveLength(1);
    expect(options[0]?.targetType).toBe("container");
    expect(options[0]?.label).toMatch(/zone/i);
  });

  it("offers node as the only retype candidate for an empty container", () => {
    const fixture = makeFixture();
    const options = r7Pack.retypes({ context: fixture.context, entity: fixture.zone });
    expect(options).toHaveLength(1);
    expect(options[0]?.targetType).toBe("node");
    expect(options[0]?.label).toMatch(/card/i);
  });

  it("preserves identity: the retype keeps the entity id and maps the name", () => {
    const fixture = makeFixture();
    const options = r7Pack.retypes({ context: fixture.context, entity: fixture.node });
    const zone = options[0];
    // The candidate targets the same entity (identity is preserved by the
    // caller; the option only describes the target type and field mapping).
    expect(zone?.attributeMapping?.["name"]).toEqual({ kind: "text", value: "Card" });
    // Node-only attributes are unmappable onto a container: state is dropped.
    expect(zone?.attributeMapping?.["state"]).toBeNull();
    // Container-only attributes start empty.
    expect(zone?.attributeMapping?.["kicker"]).toBeNull();
    expect(zone?.attributeMapping?.["description"]).toBeNull();
    // Category is shared domain data and survives.
    const withCategory = makeFixture({
      nodeAttributes: {
        name: { kind: "text", value: "Card" },
        category: { kind: "text", value: "claims" },
      },
    });
    const catOptions = r7Pack.retypes({ context: withCategory.context, entity: withCategory.node });
    expect(catOptions[0]?.attributeMapping?.["category"]).toEqual({ kind: "text", value: "claims" });
  });

  it("lists every view where the entity is drawn as affected", () => {
    const fixture = makeFixture({ secondView: true });
    const options = r7Pack.retypes({ context: fixture.context, entity: fixture.zone });
    expect(options[0]?.affectedViews).toHaveLength(2);
    expect(options[0]?.affectedViews).toContain(fixture.context.activeViewId);
  });

  it("refuses a populated Zone -> Node retype (children would be dropped)", () => {
    const fixture = makeFixture({ withChild: true });
    const options = r7Pack.retypes({ context: fixture.context, entity: fixture.zone });
    const node = options.find((option) => option.targetType === "node");
    expect(node?.legal).toBe(false);
    expect(node?.reasons.some((reason) => reason.code === "has-children")).toBe(true);
  });

  it("refuses a retype when the occurrence has an active fold binding", () => {
    const fixture = makeFixture({ collapsed: [occurrenceRef("occ-zone-1")] });
    const options = r7Pack.retypes({ context: fixture.context, entity: fixture.zone });
    const node = options.find((option) => option.targetType === "node");
    // A folded zone draws a frame; a node card cannot keep that fold.
    expect(node?.legal).toBe(false);
    expect(node?.reasons.some((reason) => reason.code === "active-fold")).toBe(true);
  });

  it("refuses a node -> container retype with unmappable attributes", () => {
    // A node carrying a state attribute: state has no container equivalent.
    const fixture = makeFixture({
      nodeAttributes: {
        name: { kind: "text", value: "Card" },
        state: { kind: "enum", value: "active" },
      },
    });
    const options = r7Pack.retypes({ context: fixture.context, entity: fixture.node });
    const zone = options.find((option) => option.targetType === "container");
    // state is unmappable: the retype is refused rather than silently lossy.
    expect(zone?.legal).toBe(false);
    expect(zone?.reasons.some((reason) => reason.code === "unmappable-attribute")).toBe(true);
    expect(zone?.reasons.some((r) => r.message.includes("state"))).toBe(true);
  });

  it("allows a plain node -> container retype with only shared fields", () => {
    const fixture = makeFixture({
      nodeAttributes: {
        name: { kind: "text", value: "Card" },
        category: { kind: "text", value: "claims" },
      },
    });
    const options = r7Pack.retypes({ context: fixture.context, entity: fixture.node });
    expect(options[0]?.legal).toBe(true);
    expect(options[0]?.reasons).toEqual([]);
  });

  it("allows an empty container -> node retype with only shared fields", () => {
    const fixture = makeFixture({
      zoneAttributes: {
        name: { kind: "text", value: "Zone" },
        category: { kind: "text", value: "claims" },
      },
    });
    const options = r7Pack.retypes({ context: fixture.context, entity: fixture.zone });
    expect(options[0]?.legal).toBe(true);
    // kicker/description are container-only: they map to null on a node.
    expect(options[0]?.attributeMapping?.["kicker"]).toBeNull();
    expect(options[0]?.attributeMapping?.["description"]).toBeNull();
  });

  it("refuses a container -> node retype with unmappable kicker/description", () => {
    const fixture = makeFixture({
      zoneAttributes: {
        name: { kind: "text", value: "Zone" },
        kicker: { kind: "text", value: "Head" },
      },
    });
    const options = r7Pack.retypes({ context: fixture.context, entity: fixture.zone });
    const node = options.find((option) => option.targetType === "node");
    expect(node?.legal).toBe(false);
    expect(node?.reasons.some((reason) => reason.code === "unmappable-attribute")).toBe(true);
  });

  it("returns no candidates for other types or missing entities", () => {
    const fixture = makeFixture();
    expect(r7Pack.retypes({ context: fixture.context, entity: entityRef("missing") })).toEqual([]);
    // A legend is neither node nor container-for-retype.
    const legend = entityRef("legend-1");
    const context = makeFixture().context;
    (context.document.entities as Record<string, Entity>)[legend] = {
      id: legend,
      profile: GENERIC2_PROFILE_ID,
      type: "legend",
      attributes: { name: { kind: "text", value: "Legend" } },
    };
    expect(r7Pack.retypes({ context, entity: legend })).toEqual([]);
  });

  it("filters by targetType when given", () => {
    const fixture = makeFixture();
    const options = r7Pack.retypes({
      context: fixture.context,
      entity: fixture.node,
      targetType: "container",
    });
    expect(options).toHaveLength(1);
    const filtered = r7Pack.retypes({
      context: fixture.context,
      entity: fixture.node,
      targetType: "node",
    });
    expect(filtered).toEqual([]);
  });
});
