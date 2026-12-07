/**
 * Narrow restack of an authored `stage-columns` composition (owner bug 05/12).
 *
 * The owner's phone view carries authored `ds-layout-hints@2` stage columns:
 * the portrait restack used to be skipped whenever `hints.composition` was
 * present, so the drawing kept its five authored columns and a 390 px phone
 * scaled it to a third of its designed size. The narrow variant now
 * linearises the authored composition into one column in reading order
 * (stage columns left to right become bands top to bottom, the authored order
 * within a stage is kept) and routes cross-zone channels inside that column.
 * The wide variant keeps the authored grid, byte for byte.
 */
import { entityRef, type EntityRef } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { layoutMeasured, type LayoutResult } from "../../src/index.js";
import { DEFAULT_LAYOUT_METRICS, PHONE_MAX_WIDTH } from "../../src/layout/types.js";
import { buildGenericScene, type H2ReferenceScene, type RawEntitySpec, type RawRelationSpec } from "./h2/fixtures/referenceSet.js";

const SCENE_MARGIN = 2 * DEFAULT_LAYOUT_METRICS.labelMargin + 1;

const ZONES = ["zdesk", "zhub", "zmesh", "zmemory", "zsites"] as const;
const ZONE_TITLES: Record<(typeof ZONES)[number], string> = {
  zdesk: "Owner desk",
  zhub: "h2a",
  zmesh: "cluster-mesh",
  zmemory: "engram",
  zsites: "External sites",
};
/** Long identifiers, the reason a card cannot pair with another in one column. */
const CARD_TITLES: Record<string, string> = {
  a: "h2a-mandate-verifier-worker",
  b: "connector-host-relay-bridge",
};
/** Eight numbered cross-zone flows, two per consecutive pair plus two long hops. */
const FLOWS: readonly [string, string, string, string, string][] = [
  ["f1", "zdesk-a", "zhub-a", "1"],
  ["f2", "zhub-b", "zmesh-a", "2"],
  ["f3", "zmesh-b", "zmemory-a", "3"],
  ["f4", "zmemory-b", "zsites-a", "4"],
  ["f5", "zdesk-b", "zmesh-b", "5"],
  ["f6", "zhub-a", "zmemory-b", "6"],
  ["f7", "zsites-b", "zdesk-a", "7"],
  ["f8", "zmemory-a", "zsites-b", "8"],
];

/** Owner-shaped scene: five zones, two cards each, numbered cross-zone flows, authored stage columns. */
function ownerShapedScene(): H2ReferenceScene {
  const entities: RawEntitySpec[] = ZONES.flatMap((zone) => [
    { id: zone, container: true, title: ZONE_TITLES[zone] },
    { id: `${zone}-a`, parent: zone, title: CARD_TITLES.a },
    { id: `${zone}-b`, parent: zone, title: CARD_TITLES.b },
  ]);
  const relations: RawRelationSpec[] = FLOWS.map(([id, source, target, label]) => ({ id, source, target, label }));
  const columns = ["desk", "hub", "mesh", "memory", "sites"];
  return buildGenericScene({
    id: "owner-shaped-stage-columns",
    carries: [],
    hintsV2: {
      vocabulary: "ds-layout-hints@2",
      mode: "stage-columns",
      grids: {
        root: {
          stage_columns: columns,
          transverse_bands: [{ id: "tier", items: ZONES.map((zone) => entityRef(zone)) }],
          cells: Object.fromEntries(ZONES.map((zone, index) => [entityRef(zone), { column: columns[index]! }])),
        },
      },
    } as never,
    entities,
    relations,
  });
}

function run(scene: H2ReferenceScene, targetWidth: number): LayoutResult {
  return layoutMeasured(scene.document, {
    registry: scene.registry,
    bindings: scene.bindings,
    presentation: scene.presentation,
    measureLines: scene.measureLines,
    measureText: () => ({ width: 80, height: 20 }),
    targetWidth,
    hints: scene.hints,
  });
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function boxesOf(result: Extract<LayoutResult, { status: "laid-out" }>): Map<EntityRef, Box> {
  const out = new Map<EntityRef, Box>();
  for (const occurrence of Object.values(result.view.entityOccurrences)) {
    const geometry = occurrence.geometry;
    if (geometry !== undefined) out.set(occurrence.entity, geometry);
  }
  return out;
}

/** Drawn route points of every edge, in the emitted view. */
function routePoints(result: Extract<LayoutResult, { status: "laid-out" }>): { x: number; y: number }[] {
  const routes = (result.view as unknown as { edgeRoutes?: readonly { points?: readonly { x: number; y: number }[] }[] }).edgeRoutes ?? [];
  return routes.flatMap((route) => (route.points ?? []).map((point) => ({ x: point.x, y: point.y })));
}

function laidOut(result: LayoutResult): Extract<LayoutResult, { status: "laid-out" }> {
  if (result.status !== "laid-out") throw new Error(`expected a laid-out drawing, got ${JSON.stringify(result)}`);
  return result;
}

describe("narrow composed restack (owner bug 05/12)", () => {
  it("fits an authored stage-columns scene in the narrow target width", () => {
    const scene = ownerShapedScene();
    const after = laidOut(run(scene, PHONE_MAX_WIDTH));
    // The owner's drawing measured 871 px wide; the narrow variant must fit the
    // phone budget: the target width plus the declared scene margins.
    expect(after.fit.width).toBeLessThanOrEqual(PHONE_MAX_WIDTH + 40);
    for (const point of routePoints(after)) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(after.fit.width);
    }
    expect(after.fit.narrowCards).toBe(true);
    expect(after.fit.pans).toBe(false);
  });

  it("keeps every card inside its zone and the zones inside the column", () => {
    const scene = ownerShapedScene();
    const after = laidOut(run(scene, PHONE_MAX_WIDTH));
    const boxes = boxesOf(after);
    const zones = ZONES.map((zone) => boxes.get(entityRef(zone))).filter((box): box is Box => box !== undefined);
    expect(zones).toHaveLength(ZONES.length);
    for (const zone of ZONES) {
      const frame = boxes.get(entityRef(zone))!;
      for (const suffix of ["a", "b"] as const) {
        const card = boxes.get(entityRef(`${zone}-${suffix}`))!;
        expect(card.x, `${zone}-${suffix} left`).toBeGreaterThanOrEqual(frame.x);
        expect(card.x + card.width, `${zone}-${suffix} right`).toBeLessThanOrEqual(frame.x + frame.width);
        expect(card.y, `${zone}-${suffix} top`).toBeGreaterThanOrEqual(frame.y);
        expect(card.y + card.height, `${zone}-${suffix} bottom`).toBeLessThanOrEqual(frame.y + frame.height);
      }
      expect(frame.x, `${zone} left`).toBeGreaterThanOrEqual(0);
      // The fit box counts the paint inset on both sides; the side gutter the
      // zones are seated past it keeps each frame a label margin off the
      // framed edge. Everything drawn inside a zone (cards, channels, numbered
      // labels) stays inside that frame, asserted box by box in
      // `narrowHintedWidth`.
      expect(frame.x + frame.width, `${zone} right`).toBeLessThanOrEqual(after.fit.width + SCENE_MARGIN);
    }
    // One column: the zones are stacked top to bottom, no two side by side.
    const sorted = [...zones].sort((left, right) => left.y - right.y);
    for (let index = 1; index < sorted.length; index += 1) {
      expect(sorted[index]!.y).toBeGreaterThanOrEqual(sorted[index - 1]!.y + sorted[index - 1]!.height);
    }
  });

  it("linearises the authored columns into one column, cards stacked inside a zone", () => {
    const scene = ownerShapedScene();
    const narrow = laidOut(run(scene, PHONE_MAX_WIDTH));
    const narrowBoxes = boxesOf(narrow);
    // Every zone sits in the single column, top to bottom.
    for (const zone of ZONES) expect(narrowBoxes.get(entityRef(zone))!.x).toBe(narrowBoxes.get(entityRef(ZONES[0]!))!.x);
    // Cards keep their authored order inside their zone.
    for (const zone of ZONES) {
      const first = narrowBoxes.get(entityRef(`${zone}-a`))!;
      const second = narrowBoxes.get(entityRef(`${zone}-b`))!;
      expect(second.y, zone).toBeGreaterThanOrEqual(first.y + first.height);
    }
  });

  it("leaves the wide variant on its authored grid", () => {
    const scene = ownerShapedScene();
    const wide = laidOut(run(scene, 1440));
    const boxes = boxesOf(wide);
    // Five authored columns: five distinct zone x positions, ordered as authored.
    const xs = ZONES.map((zone) => boxes.get(entityRef(zone))!.x);
    expect(new Set(xs).size).toBe(ZONES.length);
    expect([...xs]).toEqual([...xs].sort((left, right) => left - right));
    expect(wide.fit.narrowCards).toBeUndefined();
  });
});
