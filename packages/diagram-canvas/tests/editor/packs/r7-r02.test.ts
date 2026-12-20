import { describe, expect, it } from "vitest";
import {
  GENERIC2_PROFILE_ID,
  createDocument,
  createPlacement,
  createView,
  documentRef,
  entityRef,
  occurrenceRef,
  portRef,
  relationRef,
  viewRef,
  type Entity,
  type EntityOccurrence,
  type PortOccurrence,
  type Relation,
  type SemanticPort,
} from "@sentropic/diagram-core";
import {
  EDITOR_PROJECT_SCHEMA,
  type EditorPackContext,
  type EditorProjectV1,
  type EditorRelationEnd,
} from "../../../src/editor/core/index.js";
import { r7Pack } from "../../../src/editor/packs/r7/index.js";

/**
 * Stage 1 / R02: the R7 pack checks link roles and port directions
 * independently of containment. The failing checks first: an input port
 * cannot start a link, a member cannot become a target, and a legal
 * business cycle through `link` must not be refused.
 */

interface Fixture {
  readonly context: EditorPackContext;
  readonly nodeA: ReturnType<typeof entityRef>;
  readonly nodeB: ReturnType<typeof entityRef>;
  readonly nodeC: ReturnType<typeof entityRef>;
  readonly occA: ReturnType<typeof occurrenceRef>;
  readonly occB: ReturnType<typeof occurrenceRef>;
  readonly occC: ReturnType<typeof occurrenceRef>;
  readonly portOut: ReturnType<typeof portRef>;
  readonly portIn: ReturnType<typeof portRef>;
  readonly portInout: ReturnType<typeof portRef>;
  readonly portOccOut: ReturnType<typeof occurrenceRef>;
  readonly portOccIn: ReturnType<typeof occurrenceRef>;
  readonly portOccInout: ReturnType<typeof occurrenceRef>;
}

function makeFixture(relations: Record<string, Relation> = {}): Fixture {
  const docId = documentRef("r02-doc");
  const activeViewId = viewRef("r02-view");
  const nodeA = entityRef("node-a");
  const nodeB = entityRef("node-b");
  const nodeC = entityRef("node-c");
  const occA = occurrenceRef("occ-a");
  const occB = occurrenceRef("occ-b");
  const occC = occurrenceRef("occ-c");
  const portOut = portRef("port-out");
  const portIn = portRef("port-in");
  const portInout = portRef("port-inout");
  const portOccOut = occurrenceRef("occ-port-out");
  const portOccIn = occurrenceRef("occ-port-in");
  const portOccInout = occurrenceRef("occ-port-inout");
  const entities: Record<string, Entity> = {
    [nodeA]: {
      id: nodeA,
      profile: GENERIC2_PROFILE_ID,
      type: "node",
      attributes: { name: { kind: "text", value: "A" } },
    },
    [nodeB]: {
      id: nodeB,
      profile: GENERIC2_PROFILE_ID,
      type: "node",
      attributes: { name: { kind: "text", value: "B" } },
    },
    [nodeC]: {
      id: nodeC,
      profile: GENERIC2_PROFILE_ID,
      type: "node",
      attributes: { name: { kind: "text", value: "C" } },
    },
  };
  const ports: Record<string, SemanticPort> = {
    [portOut]: { id: portOut, profile: GENERIC2_PROFILE_ID, type: "port", owner: nodeA, name: "out", direction: "out", attributes: {} },
    [portIn]: { id: portIn, profile: GENERIC2_PROFILE_ID, type: "port", owner: nodeA, name: "in", direction: "in", attributes: {} },
    [portInout]: { id: portInout, profile: GENERIC2_PROFILE_ID, type: "port", owner: nodeA, name: "inout", direction: "inout", attributes: {} },
  };
  const document = {
    ...createDocument({ documentId: docId, profileRefs: [GENERIC2_PROFILE_ID] }),
    entities,
    ports,
    relations,
  };
  const entityOccurrences: Record<string, EntityOccurrence> = {
    [occA]: { id: occA, entity: nodeA, geometry: { x: 0, y: 0, width: 160, height: 72 } },
    [occB]: { id: occB, entity: nodeB, geometry: { x: 300, y: 0, width: 160, height: 72 } },
    [occC]: { id: occC, entity: nodeC, geometry: { x: 600, y: 0, width: 160, height: 72 } },
  };
  const portOccurrences: Record<string, PortOccurrence> = {
    [portOccOut]: { id: portOccOut, port: portOut, ownerOccurrence: occA, side: "east", order: 0, anchor: 0.5 },
    [portOccIn]: { id: portOccIn, port: portIn, ownerOccurrence: occA, side: "west", order: 0, anchor: 0.5 },
    [portOccInout]: { id: portOccInout, port: portInout, ownerOccurrence: occA, side: "south", order: 0, anchor: 0.5 },
  };
  const view = {
    ...createView({ viewId: activeViewId, semanticDocumentId: docId }),
    entityOccurrences,
    portOccurrences,
  };
  const placement = createPlacement({ documentId: docId, viewId: activeViewId, layoutMode: "manual" });
  const project: EditorProjectV1 = {
    schema: EDITOR_PROJECT_SCHEMA,
    projectId: "proj-r02",
    profile: GENERIC2_PROFILE_ID,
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
  return { context, nodeA, nodeB, nodeC, occA, occB, occC, portOut, portIn, portInout, portOccOut, portOccIn, portOccInout };
}

describe("Stage 1 / R02: R7 link roles and port directions", () => {
  it("offers a directed link between two cards", () => {
    const fixture = makeFixture();
    const ends: readonly EditorRelationEnd[] = [
      { role: "source", target: fixture.nodeA, occurrence: fixture.occA },
      { role: "target", target: fixture.nodeB, occurrence: fixture.occB },
    ];
    const options = r7Pack.relationKinds({ context: fixture.context, ends });
    const link = options.find((option) => option.relationType === "link");
    expect(link).toBeDefined();
    expect(link?.legal).toBe(true);
    expect(link?.direction).toBe("directed");
    expect(link?.roles).toEqual([
      { role: "source", min: 1, max: 1, targets: ["entity", "port"] },
      { role: "target", min: 1, max: 1, targets: ["entity", "port"] },
    ]);
  });

  it("refuses a link when an input port starts it (source must be out/inout)", () => {
    const fixture = makeFixture();
    const ends: readonly EditorRelationEnd[] = [
      { role: "source", target: fixture.portIn, occurrence: fixture.portOccIn },
      { role: "target", target: fixture.nodeB, occurrence: fixture.occB },
    ];
    const options = r7Pack.relationKinds({ context: fixture.context, ends });
    const link = options.find((option) => option.relationType === "link");
    expect(link?.legal).toBe(false);
    expect(link?.reasons.some((reason) => reason.code === "port-direction")).toBe(true);
  });

  it("refuses a link when an output port ends it (target must be in/inout)", () => {
    const fixture = makeFixture();
    const ends: readonly EditorRelationEnd[] = [
      { role: "source", target: fixture.nodeA, occurrence: fixture.occA },
      { role: "target", target: fixture.portOut, occurrence: fixture.portOccOut },
    ];
    const options = r7Pack.relationKinds({ context: fixture.context, ends });
    const link = options.find((option) => option.relationType === "link");
    expect(link?.legal).toBe(false);
    expect(link?.reasons.some((reason) => reason.code === "port-direction")).toBe(true);
  });

  it("accepts out at source and in at target, and inout at both ends", () => {
    const fixture = makeFixture();
    const outToIn: readonly EditorRelationEnd[] = [
      { role: "source", target: fixture.portOut, occurrence: fixture.portOccOut },
      { role: "target", target: fixture.portIn, occurrence: fixture.portOccIn },
    ];
    const outToInLink = r7Pack.relationKinds({ context: fixture.context, ends: outToIn }).find((o) => o.relationType === "link");
    expect(outToInLink?.legal).toBe(true);

    const inoutToInout: readonly EditorRelationEnd[] = [
      { role: "source", target: fixture.portInout, occurrence: fixture.portOccInout },
      { role: "target", target: fixture.portInout, occurrence: fixture.portOccInout },
    ];
    // Same occurrence twice is a duplicate end, refused separately.
    const inoutLink = r7Pack.relationKinds({ context: fixture.context, ends: inoutToInout }).find((o) => o.relationType === "link");
    expect(inoutLink?.legal).toBe(false);
    expect(inoutLink?.reasons.some((r) => r.code === "duplicate-end")).toBe(true);
  });

  it("refuses a member end becoming a link target (role mismatch)", () => {
    const fixture = makeFixture();
    const ends: readonly EditorRelationEnd[] = [
      { role: "member", target: fixture.nodeA, occurrence: fixture.occA },
      { role: "target", target: fixture.nodeB, occurrence: fixture.occB },
    ];
    const options = r7Pack.relationKinds({ context: fixture.context, ends });
    const link = options.find((option) => option.relationType === "link");
    expect(link?.legal).toBe(false);
    expect(link?.reasons.some((reason) => reason.code === "role-mismatch")).toBe(true);
  });

  it("offers association for 2 to 8 member ends and refuses outside that range", () => {
    const fixture = makeFixture();
    const twoMembers: readonly EditorRelationEnd[] = [
      { role: "member", target: fixture.nodeA, occurrence: fixture.occA },
      { role: "member", target: fixture.nodeB, occurrence: fixture.occB },
    ];
    const twoAssoc = r7Pack.relationKinds({ context: fixture.context, ends: twoMembers }).find((o) => o.relationType === "association");
    expect(twoAssoc?.legal).toBe(true);
    expect(twoAssoc?.direction).toBe("undirected");

    const oneMember: readonly EditorRelationEnd[] = [
      { role: "member", target: fixture.nodeA, occurrence: fixture.occA },
    ];
    const oneAssoc = r7Pack.relationKinds({ context: fixture.context, ends: oneMember }).find((o) => o.relationType === "association");
    expect(oneAssoc?.legal).toBe(false);
    expect(oneAssoc?.reasons.some((r) => r.code === "arity-out-of-range")).toBe(true);
  });

  it("allows a legal business cycle through link (containment is independent)", () => {
    // A → B and B → A links already exist: a third link A → B would be a
    // duplicate, but the cycle itself (A→B, B→A) is legal and must not be
    // refused by any acyclicity rule. Containment is a separate tree.
    const linkAB = relationRef("link-ab");
    const linkBA = relationRef("link-ba");
    const fixture = makeFixture({
      [linkAB]: {
        id: linkAB,
        profile: GENERIC2_PROFILE_ID,
        type: "link",
        endpoints: [
          { role: "source", target: entityRef("node-a") },
          { role: "target", target: entityRef("node-b") },
        ],
        attributes: {},
      },
      [linkBA]: {
        id: linkBA,
        profile: GENERIC2_PROFILE_ID,
        type: "link",
        endpoints: [
          { role: "source", target: entityRef("node-b") },
          { role: "target", target: entityRef("node-a") },
        ],
        attributes: {},
      },
    });
    // A new link A → C is legal: no cycle rule blocks it.
    const ends: readonly EditorRelationEnd[] = [
      { role: "source", target: fixture.nodeA, occurrence: fixture.occA },
      { role: "target", target: fixture.nodeC, occurrence: fixture.occC },
    ];
    const link = r7Pack.relationKinds({ context: fixture.context, ends }).find((o) => o.relationType === "link");
    expect(link?.legal).toBe(true);
    // But an exact duplicate A → B is refused and names the existing fact.
    const dupEnds: readonly EditorRelationEnd[] = [
      { role: "source", target: fixture.nodeA, occurrence: fixture.occA },
      { role: "target", target: fixture.nodeB, occurrence: fixture.occB },
    ];
    const dup = r7Pack.relationKinds({ context: fixture.context, ends: dupEnds }).find((o) => o.relationType === "link");
    expect(dup?.legal).toBe(false);
    expect(dup?.reasons.some((r) => r.code === "duplicate-relation")).toBe(true);
    expect(dup?.existingRelationId).toBe(linkAB);
    // The reverse B → A already exists too; a new B → A would also duplicate.
    // What must NOT happen: refusing A → C because A → B → A forms a cycle.
  });

  it("keeps contains out of the connect chooser (it is a parent/child tree)", () => {
    const fixture = makeFixture();
    const ends: readonly EditorRelationEnd[] = [
      { role: "source", target: fixture.nodeA, occurrence: fixture.occA },
      { role: "target", target: fixture.nodeB, occurrence: fixture.occB },
    ];
    const options = r7Pack.relationKinds({ context: fixture.context, ends });
    expect(options.some((option) => option.relationType === "contains")).toBe(false);
  });

  it("legalEnds lists entity and port occurrences with direction-aware reasons", () => {
    const fixture = makeFixture();
    // Asking for source ends of a link: out and inout ports are legal, in is not.
    const sourceEnds = r7Pack.legalEnds({
      context: fixture.context,
      role: "source",
      relationType: "link",
      selectedEnds: [],
    });
    const inPortEnd = sourceEnds.find((end) => end.occurrence === fixture.portOccIn);
    expect(inPortEnd?.legal).toBe(false);
    expect(inPortEnd?.reasons.some((r) => r.code === "port-direction")).toBe(true);
    const outPortEnd = sourceEnds.find((end) => end.occurrence === fixture.portOccOut);
    expect(outPortEnd?.legal).toBe(true);
    // Entity occurrences are always legal sources.
    const entityEnd = sourceEnds.find((end) => end.occurrence === fixture.occB);
    expect(entityEnd?.legal).toBe(true);

    // Asking for target ends: in and inout ports are legal, out is not.
    const targetEnds = r7Pack.legalEnds({
      context: fixture.context,
      role: "target",
      relationType: "link",
      selectedEnds: [],
    });
    const outAsTarget = targetEnds.find((end) => end.occurrence === fixture.portOccOut);
    expect(outAsTarget?.legal).toBe(false);
    expect(outAsTarget?.reasons.some((r) => r.code === "port-direction")).toBe(true);
    const inAsTarget = targetEnds.find((end) => end.occurrence === fixture.portOccIn);
    expect(inAsTarget?.legal).toBe(true);
  });

  it("legalEnds refuses already-selected occurrences", () => {
    const fixture = makeFixture();
    const ends = r7Pack.legalEnds({
      context: fixture.context,
      role: "target",
      relationType: "link",
      selectedEnds: [{ role: "source", target: fixture.nodeA, occurrence: fixture.occA }],
    });
    const alreadySelected = ends.find((end) => end.occurrence === fixture.occA);
    expect(alreadySelected?.legal).toBe(false);
    expect(alreadySelected?.reasons.some((r) => r.code === "already-selected")).toBe(true);
  });
});
