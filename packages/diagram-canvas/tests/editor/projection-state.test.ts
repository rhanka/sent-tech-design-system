import { describe, expect, it } from "vitest";
import {
  GENERIC2_PROFILE_ID,
  canonicalise,
  createDocument,
  createPlacement,
  createView,
  documentRef,
  entityRef,
  occurrenceRef,
  relationRef,
  text,
  viewRef,
  type RelationOccurrence,
} from "@sentropic/diagram-core";
import {
  applyRouteIntent,
  createProjectionState,
  extractRouteIntent,
  layoutAuthoredView,
  mergeAuthorGeometryUpdate,
  setCollapsedOccurrences,
  stripGeneratedLayout,
} from "../../src/editor/scene/index.js";

import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";

const measureLines = cardLineMeasurer();

function fixture() {
  const docId = documentRef("g02-doc");
  const vId = viewRef("main");
  const zoneE = entityRef("zone-a");
  const childE = entityRef("card-b");
  const otherE = entityRef("card-c");
  const rAbsent = relationRef("rel-absent");
  const rEmpty = relationRef("rel-empty");
  const rAuthored = relationRef("rel-authored");

  const zoneOcc = occurrenceRef("occ-zone");
  const childOcc = occurrenceRef("occ-child");
  const otherOcc = occurrenceRef("occ-other");
  const occAbsent = occurrenceRef("occ-rel-absent");
  const occEmpty = occurrenceRef("occ-rel-empty");
  const occAuthored = occurrenceRef("occ-rel-authored");

  const document = {
    ...createDocument({ documentId: docId, profileRefs: [GENERIC2_PROFILE_ID] }),
    entities: {
      [zoneE]: { id: zoneE, profile: GENERIC2_PROFILE_ID, type: "container", attributes: { name: text("Zone A") } },
      [childE]: { id: childE, profile: GENERIC2_PROFILE_ID, type: "node", attributes: { name: text("Child B") } },
      [otherE]: { id: otherE, profile: GENERIC2_PROFILE_ID, type: "node", attributes: { name: text("Other C") } },
    },
    relations: {
      [relationRef("contains-ab")]: {
        id: relationRef("contains-ab"),
        profile: GENERIC2_PROFILE_ID,
        type: "contains",
        endpoints: [
          { role: "parent", target: zoneE },
          { role: "child", target: childE },
        ],
        attributes: {},
      },
      [rAbsent]: {
        id: rAbsent,
        profile: GENERIC2_PROFILE_ID,
        type: "link",
        endpoints: [
          { role: "source", target: childE },
          { role: "target", target: otherE },
        ],
        attributes: {},
      },
      [rEmpty]: {
        id: rEmpty,
        profile: GENERIC2_PROFILE_ID,
        type: "link",
        endpoints: [
          { role: "source", target: zoneE },
          { role: "target", target: otherE },
        ],
        attributes: {},
      },
      [rAuthored]: {
        id: rAuthored,
        profile: GENERIC2_PROFILE_ID,
        type: "link",
        endpoints: [
          { role: "source", target: otherE },
          { role: "target", target: zoneE },
        ],
        attributes: {},
      },
    },
  };

  const relationOccurrences: Record<string, RelationOccurrence> = {
    [occAbsent]: {
      id: occAbsent,
      relation: rAbsent,
      endpoints: [
        { role: "source", occurrence: childOcc },
        { role: "target", occurrence: otherOcc },
      ],
    },
    [occEmpty]: {
      id: occEmpty,
      relation: rEmpty,
      endpoints: [
        { role: "source", occurrence: zoneOcc },
        { role: "target", occurrence: otherOcc },
      ],
      waypoints: [],
    },
    [occAuthored]: {
      id: occAuthored,
      relation: rAuthored,
      endpoints: [
        { role: "source", occurrence: otherOcc },
        { role: "target", occurrence: zoneOcc },
      ],
      waypoints: [{ x: 420, y: 120 }],
    },
  };

  const view = {
    ...createView({ viewId: vId, semanticDocumentId: docId }),
    entityOccurrences: {
      [zoneOcc]: { id: zoneOcc, entity: zoneE, geometry: { x: 40, y: 40, width: 320, height: 220 } },
      [childOcc]: { id: childOcc, entity: childE, geometry: { x: 70, y: 100, width: 160, height: 72 }, group: "g-a" },
      [otherOcc]: { id: otherOcc, entity: otherE, geometry: { x: 520, y: 90, width: 160, height: 72 } },
    },
    relationOccurrences,
    groups: { "g-a": { id: "g-a", occurrence: zoneOcc } },
  };
  const placement = createPlacement({ documentId: docId, viewId: vId, layoutMode: "manual" });
  return { document, view, placement, zoneOcc, childOcc, otherOcc, occAbsent, occEmpty, occAuthored };
}

describe("G02: separate source, projection, and route intent", () => {
  it("preserves exact source boxes and authored waypoint presence across fold then expand", () => {
    const f = fixture();
    const initialBytes = canonicalise(f.view);

    const open = createProjectionState(f.document, f.view, []);
    expect(canonicalise(open.source)).toBe(initialBytes);
    expect(open.collapsed).toEqual([]);

    const folded = setCollapsedOccurrences(f.document, open, [f.zoneOcc]);
    expect(folded.collapsed).toEqual([f.zoneOcc]);
    // Projected view marks the group collapsed and lifts the cross-boundary edge, while source stays byte-identical.
    expect(folded.projected.groups["g-a"]?.collapsed).toBe(true);
    expect(folded.source.groups["g-a"]?.collapsed).toBeUndefined();
    expect(canonicalise(folded.source)).toBe(initialBytes);

    const expanded = setCollapsedOccurrences(f.document, folded, []);
    expect(expanded.collapsed).toEqual([]);
    expect(expanded.projected.groups["g-a"]?.collapsed).toBeFalsy();
    expect(expanded.projected.entityOccurrences[f.childOcc]).toEqual(f.view.entityOccurrences[f.childOcc]);
    expect(canonicalise(expanded.source)).toBe(initialBytes);
  });

  it("distinguishes absent waypoints from empty waypoints [] and authored waypoints", () => {
    const f = fixture();
    const intent = extractRouteIntent(f.view);
    expect(intent[f.occAbsent]).toEqual({ present: false });
    expect(intent[f.occEmpty]).toEqual({ present: true, waypoints: [] });
    expect(intent[f.occAuthored]).toEqual({ present: true, waypoints: [{ x: 420, y: 120 }] });

    const roundTripped = applyRouteIntent(f.view, intent);
    expect(Object.hasOwn(roundTripped.relationOccurrences[f.occAbsent]!, "waypoints")).toBe(false);
    expect(Object.hasOwn(roundTripped.relationOccurrences[f.occEmpty]!, "waypoints")).toBe(true);
    expect(roundTripped.relationOccurrences[f.occEmpty]!.waypoints).toEqual([]);
    expect(roundTripped.relationOccurrences[f.occAuthored]!.waypoints).toEqual([{ x: 420, y: 120 }]);
    expect(canonicalise(roundTripped)).toBe(canonicalise(f.view));
  });

  it("never imports computed layout waypoints or projected displacements back into source", () => {
    const f = fixture();
    const laid = layoutAuthoredView({
      document: f.document,
      view: f.view,
      placement: f.placement,
      collapsed: [f.zoneOcc],
      targetWidth: 1280,
      measureLines,
    });
    expect(laid.ok, laid.ok ? "" : JSON.stringify(laid.reasons)).toBe(true);
    if (!laid.ok) return;
    expect(laid.layout.view.groups["g-a"]?.collapsed).toBe(true);

    // Simulate computed waypoints, dropped empty list, and folded displacement on the layout output.
    const pollutedLayout = {
      ...laid.layout.view,
      entityOccurrences: {
        ...laid.layout.view.entityOccurrences,
        [f.zoneOcc]: {
          ...laid.layout.view.entityOccurrences[f.zoneOcc]!,
          geometry: { x: 0, y: 0, width: 460, height: 200 },
        },
      },
      relationOccurrences: {
        ...laid.layout.view.relationOccurrences,
        [f.occAbsent]: {
          ...laid.layout.view.relationOccurrences[f.occAbsent]!,
          waypoints: [{ x: 100, y: 100 }, { x: 200, y: 100 }],
        },
        [f.occEmpty]: {
          id: f.occEmpty,
          relation: laid.layout.view.relationOccurrences[f.occEmpty]!.relation,
          endpoints: laid.layout.view.relationOccurrences[f.occEmpty]!.endpoints,
        },
      },
    };

    const cleaned = stripGeneratedLayout(f.view, pollutedLayout);
    expect(canonicalise(cleaned)).toBe(canonicalise(f.view));
    expect(Object.hasOwn(cleaned.relationOccurrences[f.occAbsent]!, "waypoints")).toBe(false);
    expect(Object.hasOwn(cleaned.relationOccurrences[f.occEmpty]!, "waypoints")).toBe(true);
    expect(cleaned.relationOccurrences[f.occEmpty]!.waypoints).toEqual([]);
    expect(cleaned.entityOccurrences[f.zoneOcc]!.geometry).toEqual(f.view.entityOccurrences[f.zoneOcc]!.geometry);
  });

  it("updates only the moved occurrence rectangle and preserves lock size overrides", () => {
    const f = fixture();
    const placementWithSize = {
      ...f.placement,
      locks: {
        [f.otherOcc]: { occurrence: f.otherOcc, x: 520, y: 90, w: 180, h: 84 },
      },
    };
    const updated = mergeAuthorGeometryUpdate(
      f.view,
      placementWithSize,
      f.otherOcc,
      { x: 600, y: 140, width: 180, height: 84 },
    );
    expect(updated.source.entityOccurrences[f.otherOcc]!.geometry).toEqual({ x: 600, y: 140, width: 180, height: 84 });
    expect(updated.placement.locks[f.otherOcc]).toEqual({
      occurrence: f.otherOcc,
      x: 600,
      y: 140,
      w: 180,
      h: 84,
    });
    // Original objects remain untouched.
    expect(f.view.entityOccurrences[f.otherOcc]!.geometry.x).toBe(520);
  });

  it("retains a size override when a plain move keeps the source geometry size (B2)", () => {
    const f = fixture();
    // #484 override: the lock carries w:180/h:84 while the source geometry is
    // 160×72. The user drags WITHOUT resizing, so the incoming rect keeps the
    // source geometry size (160×72). The override still applies on top of the
    // moved position: it must be retained, not replaced by the rect size.
    const placementWithOverride = {
      ...f.placement,
      locks: {
        [f.otherOcc]: { occurrence: f.otherOcc, x: 520, y: 90, w: 180, h: 84 },
      },
    };
    // Source geometry of otherOcc is 160×72; the drag rect keeps that size.
    expect(f.view.entityOccurrences[f.otherOcc]!.geometry).toEqual({ x: 520, y: 90, width: 160, height: 72 });
    const moved = mergeAuthorGeometryUpdate(
      f.view,
      placementWithOverride,
      f.otherOcc,
      { x: 600, y: 140, width: 160, height: 72 },
    );
    // Position follows the drag; the size override survives the move.
    expect(moved.source.entityOccurrences[f.otherOcc]!.geometry).toEqual({ x: 600, y: 140, width: 160, height: 72 });
    expect(moved.placement.locks[f.otherOcc]).toEqual({
      occurrence: f.otherOcc,
      x: 600,
      y: 140,
      w: 180,
      h: 84,
    });
  });

  it("drops the size override only when the author explicitly resizes (B2)", () => {
    const f = fixture();
    const placementWithOverride = {
      ...f.placement,
      locks: {
        [f.otherOcc]: { occurrence: f.otherOcc, x: 520, y: 90, w: 180, h: 84 },
      },
    };
    // The drag rect now carries a DIFFERENT size than the source geometry
    // (160×72): the author resized, so the new size replaces the override.
    const resized = mergeAuthorGeometryUpdate(
      f.view,
      placementWithOverride,
      f.otherOcc,
      { x: 600, y: 140, width: 200, height: 100 },
    );
    expect(resized.source.entityOccurrences[f.otherOcc]!.geometry).toEqual({ x: 600, y: 140, width: 200, height: 100 });
    expect(resized.placement.locks[f.otherOcc]).toEqual({
      occurrence: f.otherOcc,
      x: 600,
      y: 140,
      w: 200,
      h: 100,
    });
  });
});
