import { describe, expect, it } from "vitest";
import { canonicalise, occurrenceRef, viewRef } from "@sentropic/diagram-core";
import {
  EDITOR_SCENE_SCHEMA,
  buildSceneProjection,
} from "../../src/editor/scene/index.js";
import type { SceneModel } from "../../src/presentation/diagramSceneModel.js";

function richSceneModel(): SceneModel {
  const zoneOcc = occurrenceRef("zone-a");
  const card1 = occurrenceRef("card-1");
  const card2 = occurrenceRef("card-2");
  const edge1 = occurrenceRef("edge-1");
  const edge2 = occurrenceRef("edge-2");

  const sharedTip = { x: 400, y: 120 };
  const sharedHeadBox = { x: 386, y: 112, width: 14, height: 16 };

  return {
    badges: [],
    flows: { scenarios: [], byRelation: {} } as unknown as SceneModel["flows"],
    flowTargets: {},
    nodeTargets: [],
    flowRepresentatives: {},
    flowEnds: {},
    flowAncestors: {},
    flowSummaryLabels: {},
    contentSize: { width: 800, height: 600 },
    nodes: [
      {
        occurrence: zoneOcc,
        entity: "entity:zone-a",
        kind: "zone",
        collapsed: false,
        rect: { x: 20, y: 20, width: 300, height: 260 },
        text: "Zone A",
      },
      {
        occurrence: card1,
        entity: "entity:card-1",
        kind: "card",
        collapsed: false,
        rect: { x: 40, y: 80, width: 120, height: 60 },
        text: "Card 1",
      },
      {
        occurrence: card2,
        entity: "entity:card-2",
        kind: "card",
        collapsed: false,
        rect: { x: 400, y: 90, width: 120, height: 60 },
        text: "Card 2",
      },
    ],
    edges: [
      {
        directed: true,
        arrows: [],
        occurrence: edge1,
        combCarrier: "trunk-1",
        points: [{ x: 160, y: 110 }, { x: 300, y: 110 }, { x: 300, y: 120 }, sharedTip],
        head: {
          path: "M 400 120 L 386 112 L 386 128 Z",
          tip: sharedTip,
          lengthWorld: 14,
          widthWorld: 16,
          pullbackWorld: 13,
          box: sharedHeadBox,
        },
      },
      {
        directed: true,
        arrows: [],
        occurrence: edge2,
        combCarrier: "trunk-1",
        points: [{ x: 160, y: 200 }, { x: 300, y: 200 }, { x: 300, y: 120 }, sharedTip],
        head: {
          path: "M 400 120 L 386 112 L 386 128 Z",
          tip: sharedTip,
          lengthWorld: 14,
          widthWorld: 16,
          pullbackWorld: 13,
          box: sharedHeadBox,
        },
      },
    ],
    labels: [
      {
        occurrence: edge1,
        lines: ["Primary"],
        box: { x: 200, y: 90, width: 64, height: 24 },
      },
      {
        occurrence: edge1,
        lines: ["Qualifier"],
        box: { x: 200, y: 120, width: 72, height: 24 },
      },
    ],
    r7Connectors: true,
    connectorCutouts: [
      { x: 40, y: 250, width: 100, height: 20 },
      { x: 160, y: 250, width: 100, height: 20 },
    ],
    orientations: {},
  };
}

describe("G03: stable scene records over measured SceneModel", () => {
  it("distinguishes two labels on the same occurrence, two cutouts, and a shared head", () => {
    const model = richSceneModel();
    const beforeBytes = canonicalise(model);
    const vId = viewRef("scene-v");

    const proj1 = buildSceneProjection({ viewId: vId, scene: model });
    const proj2 = buildSceneProjection({ viewId: vId, scene: model });

    expect(proj1.schema).toBe(EDITOR_SCENE_SCHEMA);
    expect(proj1.viewId).toBe(vId);
    // Pure and deterministic: repeated calls yield identical bytes and never mutate input.
    expect(canonicalise(proj1)).toBe(canonicalise(proj2));
    expect(canonicalise(model)).toBe(beforeBytes);

    // Every subpart ID and record ID is strictly unique.
    const subpartIds = proj1.subparts.map((s) => s.id);
    expect(new Set(subpartIds).size).toBe(subpartIds.length);
    const recordIds = proj1.records.map((r) => r.id);
    expect(new Set(recordIds).size).toBe(recordIds.length);

    // Two labels sharing edge-1 have distinct stable IDs.
    const labels = proj1.records.filter((r) => r.kind === "label");
    expect(labels).toHaveLength(2);
    expect(labels[0]!.id).not.toBe(labels[1]!.id);
    expect(labels[0]!.bounds).toEqual({ x: 200, y: 90, width: 64, height: 24 });
    expect(labels[1]!.bounds).toEqual({ x: 200, y: 120, width: 72, height: 24 });

    // Two cutouts have distinct stable IDs and exact bounds.
    const cutouts = proj1.records.filter((r) => r.kind === "cutout");
    expect(cutouts).toHaveLength(2);
    expect(cutouts[0]!.id).not.toBe(cutouts[1]!.id);
    expect(cutouts[0]!.bounds).toEqual({ x: 40, y: 250, width: 100, height: 20 });
    expect(cutouts[1]!.bounds).toEqual({ x: 160, y: 250, width: 100, height: 20 });

    // Two edges sharing a head terminal and trunk carrier keep distinct head IDs
    // while recording the shared head key and shared carrier.
    const heads = proj1.records.filter((r) => r.kind === "head");
    expect(heads).toHaveLength(2);
    expect(heads[0]!.id).not.toBe(heads[1]!.id);
    expect(heads[0]!.sharedHeadKey).toBeDefined();
    expect(heads[0]!.sharedHeadKey).toBe(heads[1]!.sharedHeadKey);

    const shafts = proj1.records.filter((r) => r.kind === "shaft");
    expect(shafts).toHaveLength(2);
    expect(shafts[0]!.id).not.toBe(shafts[1]!.id);
    expect(shafts[0]!.sharedCarrier).toBe("trunk-1");
    expect(shafts[1]!.sharedCarrier).toBe("trunk-1");

    // Paint order strictly increases across records.
    for (let i = 1; i < proj1.records.length; i += 1) {
      expect(proj1.records[i]!.paintOrder).toBeGreaterThan(proj1.records[i - 1]!.paintOrder);
    }

    // Zone node emits a toggle subpart.
    expect(proj1.subparts.some((s) => s.kind === "toggle" && s.occurrence === occurrenceRef("zone-a"))).toBe(true);
  });
});
