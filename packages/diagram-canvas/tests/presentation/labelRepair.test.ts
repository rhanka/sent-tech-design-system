import { DIAGRAM_PRESENTATION_CONTRACT_PIN } from "@sentropic/diagram-core";
import { afterEach, expect, it, vi } from "vitest";

import { r7ConnectorsFixture } from "../../test-support/r7ConnectorsFixture.js";
import { polylineIntersectsRect, rectsIntersect } from "../../src/geometry.js";
import { parseConnectorPath } from "../../src/presentation/connectorPath.js";
import {
  layoutScene, resolveSceneAtZoom, shippedSceneBindings, shippedSceneRegistry,
  type SceneLabelModel, type SceneLayoutInput,
} from "../../src/presentation/diagramSceneModel.js";
import * as clearance from "../../src/presentation/sceneLabelClearance.js";

afterEach(() => vi.restoreAllMocks());

function legacyScene() {
  const { document, presentation: { relations: _styles, ...presentation } } = r7ConnectorsFixture();
  const measureLines = Object.assign(({ text }: { text: string }) => ({
    lines: [text], width: text.length * 8, height: 12, overflow: false,
  }), { version: "computed-font:test" });
  const input: SceneLayoutInput = {
    document, collapsed: [],
    presentation: {
      ...presentation, contractPin: DIAGRAM_PRESENTATION_CONTRACT_PIN,
      entities: Object.fromEntries(Object.entries(presentation.entities)
        .map(([id, { anatomy: _, ...entity }]) => [id, entity])),
    },
    registry: shippedSceneRegistry, bindings: shippedSceneBindings, measureLines, legacyConnectors: true,
    metrics: { edgeCornerRadius: 16, labelMargin: 5 },
  };
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error("Expected a legacy layout");
  return { input, result };
}

it("clears plain connector elbows with zero radius", () => {
  const { input, result } = legacyScene();
  const clear = vi.spyOn(clearance, "clearSceneLabels");
  expect(resolveSceneAtZoom(result, input, 1).r7Connectors).toBe(false);
  expect(clear.mock.calls[0]?.[4]).toBe(0);
});

function resolveRepairs(withPendingLabel: boolean, reserveLeader = false, crossingMarker = false) {
  const { input, result } = legacyScene();
  const relationOccurrences = { ...result.view.relationOccurrences };
  const a = Object.values(relationOccurrences).find(relation => relation.relation === "relation:r-solid")!;
  const b = Object.values(relationOccurrences).find(relation => relation.relation === "relation:r-emph")!;
  relationOccurrences[a.id] = { ...a, waypoints: [{ x: 0, y: -1000 }, { x: 200, y: -1000 }] };
  relationOccurrences[b.id] = { ...b, waypoints: crossingMarker
    ? [{ x: 100, y: -1050 }, { x: 100, y: -1000 }]
    : [{ x: 99, y: -1060 }, { x: 101, y: -1058 }] };
  const oldB = { x: 80, y: reserveLeader ? -965 : -1010, width: 40, height: 20 };
  vi.spyOn(clearance, "clearSceneLabels").mockImplementation(labels => [a.id, b.id].flatMap(id => {
    const raw = labels.find(label => (label as SceneLabelModel).occurrence === id);
    if (raw === undefined) return [];
    const label = raw as typeof raw & SceneLabelModel;
    if (label.occurrence === a.id) return [{
      ...label, lines: ["sy", "nc"], box: { x: 80, y: -980, width: 40, height: 20 },
      leader: [{ x: 100, y: -1000 }, { x: 100, y: -980 }],
    }];
    if (withPendingLabel && label.occurrence === b.id) return [{
      ...label, lines: ["critical"], box: oldB,
      leader: [{ x: 100, y: -1059 }, { x: 100, y: oldB.y }],
    }];
    return [];
  }));
  const { labels } = resolveSceneAtZoom({ ...result, view: { ...result.view, relationOccurrences } }, input, 1);
  return { labels, oldB };
}

it("drops the old leader when a live-font repair seats the pill on its shaft", () => {
  const { labels: [repaired] } = resolveRepairs(false);
  expect(repaired).toMatchObject({ lines: ["sync"], onRoute: true });
  expect(repaired?.leader).toBeUndefined();
});

it("keeps a legacy SVG marker clear when moving a pill onto its shaft", () => {
  const { labels: [repaired] } = resolveRepairs(false, false, true);
  expect(repaired?.lines).toEqual(["sync"]);
  expect(rectsIntersect(repaired!.box, { x: 94.75, y: -1009.45, width: 10.5, height: 10.5 })).toBe(false);
});

it("keeps a pending label's old box clear when its repair fails", () => {
  const { labels: [repaired, unchanged], oldB } = resolveRepairs(true);
  expect(repaired?.lines).toEqual(["sync"]);
  expect(unchanged?.box).toEqual(oldB);
  expect(rectsIntersect(repaired!.box, oldB)).toBe(false);
});

it("keeps both footprints clear when a pending label keeps its old leader", () => {
  const { labels: [repaired, unchanged], oldB } = resolveRepairs(true, true);
  expect(repaired?.lines).toEqual(["sync"]);
  expect(unchanged?.box).toEqual(oldB);
  expect(polylineIntersectsRect(unchanged!.leader!, repaired!.box)).toBe(false);
  expect(polylineIntersectsRect(repaired!.leader ?? [], oldB)).toBe(false);
});

const points = [{ x: 0, y: 0 }, { x: 200, y: 0 }];
const route = { occurrence: "link", points, paintPoints: points, extraMargin: 1, leaderClearance: 5 };
const choice = { occurrence: route.occurrence, box: { x: 0, y: 0, width: 60, height: 20 } };
const blockers = [{ x: 0, y: -10, width: 69, height: 20 }, { x: 131, y: -10, width: 15, height: 20 }];

it("allows a repair near cards at its full measured width", () => {
  const placed = clearance.placeFixedRouteLabel([choice], route, [route], blockers, 1, 0, 5, []);
  expect(placed).toMatchObject({ onRoute: true, box: { width: 60 } });
});

it.each([["pill", blockers[0]!], ["arrowhead", blockers[1]!]] as const)(
  "keeps five pixels from a nearby %s",
  (_, blocker) => {
    const placed = clearance.placeFixedRouteLabel([choice], route, [route], blockers, 1, 0, 5, [blocker]);
    expect(placed).toBeDefined();
    const { x, y, width, height } = placed!.box;
    const padded = { x: x - 5, y: y - 5, width: width + 10, height: height + 10 };
    expect(rectsIntersect(padded, blocker)).toBe(false);
  },
);

it.each(["C20 20 30 30 40 40", "H20 V40", "Z L20 30"])(
  "stops parsing at an unsupported path command (%s)",
  command => {
    expect(parseConnectorPath(`M0 0 L10 0 ${command}`)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }]);
  },
);
