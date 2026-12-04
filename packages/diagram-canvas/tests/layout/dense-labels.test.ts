import { expect, it } from "vitest";
import {
  CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_CONTRACT_PIN, m3ProfileRegistry, shippedExecutorBindings,
  documentRef, entityRef, occurrenceRef, relationRef, type Entity, type Relation, type SemanticDocument,
} from "@sentropic/diagram-core";
import { rectsIntersect } from "../../src/index.js";
import { distanceToPolyline, distanceToSegment, rectContainsPoint } from "../../src/geometry.js";
import { routesConflict } from "../../src/layout/route.js";
import { DEFAULT_EDGE_CORNER_RADIUS, layoutScene, resolveScene, resolveSceneAtZoom } from "../../src/presentation/diagramSceneModel.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { connectorPath, parseConnectorPath } from "../../src/presentation/connectorPath.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";

function denseChannel(anatomy: "v1" | "v2", linkCount: number) {
  const entities: Record<string, Entity> = Object.fromEntries(["a", "b"].map(id => [entityRef(id), {
    id: entityRef(id), profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: id } },
  }]));
  const relations: Record<string, Relation> = Object.fromEntries(Array.from({ length: linkCount }, (_, index) => {
    const id = relationRef(`r${index}`);
    return [id, { id, profile: "generic@2", type: "link", endpoints: [
      { role: "source", target: entityRef("a") }, { role: "target", target: entityRef("b") },
    ], attributes: { label: { kind: "text", value: `a long channel label ${index} with additional explanation` } } }];
  }));
  const document: SemanticDocument = { documentId: documentRef("dense"), revision: 1,
    schemaVersion: CURRENT_SCHEMA_VERSION, profileRefs: ["generic@2"], typeDefinitions: {},
    entities, relations, ports: {}, resources: {}, extensions: [] };
  return { document, registry: m3ProfileRegistry, bindings: shippedExecutorBindings, collapsed: [],
    presentation: { contractPin: DIAGRAM_PRESENTATION_CONTRACT_PIN, categoryTokens: [], legends: {}, entities: {
      [occurrenceRef("e.a")]: { anatomy, form: "card" as const, text: { title: "a" } },
      [occurrenceRef("e.b")]: { anatomy, form: "card" as const, text: { title: "b" } },
    } }, measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)) };
}

it.each(["v1", "v2"] as const)("should comb a saturated labelled channel without losing labels or covering cards (%s)", anatomy => {
  const linkCount = anatomy === "v2" ? 6 : 14;
  const input = denseChannel(anatomy, linkCount);
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error(JSON.stringify(result));
  const scene = resolveScene(result, input);
  expect(result.warnings.filter(warning => warning.code === "label-unplaced" || warning.code === "route-obstructed")).toEqual([]);
  expect(scene.labels).toHaveLength(linkCount);
  for (const [index, edge] of scene.edges.entries()) {
    for (const other of scene.edges.slice(index + 1)) expect(routesConflict(edge.points, other.points)).toBe(false);
  }
  for (const [index, label] of scene.labels.entries()) {
    for (const node of scene.nodes) expect(rectsIntersect(label.box, node.rect)).toBe(false);
    for (const other of scene.labels.slice(index + 1)) expect(rectsIntersect(label.box, other.box)).toBe(false);
  }
  if (anatomy === "v1") return;
  const { scene: staticScene, svg } = renderSceneSvg({ ...input, targetWidth: 1280 });
  expect(svg.match(/<g data-scene-label="[^"]+"[^>]*><rect[^>]* rx="/g)).toHaveLength(linkCount);
  for (const rendered of [scene, staticScene]) {
    expect(rendered.r7Connectors).toBe(true);
    expect(rendered.labels).toHaveLength(linkCount);
    const bounds = rendered.bounds!;
    for (const { occurrence, box } of rendered.labels) {
      const { points } = rendered.edges.find(edge => edge.occurrence === occurrence)!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const epsilon = 1e-6;
      expect(points.slice(1).some((b, index) => {
        const a = points[index]!;
        return (a.x === b.x && Math.abs(x - a.x) < epsilon && y >= Math.min(a.y, b.y) && y <= Math.max(a.y, b.y))
          || (a.y === b.y && Math.abs(y - a.y) < epsilon && x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x));
      }), `${occurrence} is centred on its own route`).toBe(true);
      expect(box.x).toBeGreaterThanOrEqual(bounds.x);
      expect(box.y).toBeGreaterThanOrEqual(bounds.y);
      expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width + epsilon);
      expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height + epsilon);
      for (const other of rendered.edges.filter(edge => edge.occurrence !== occurrence)) {
        const overlaps = other.points.slice(1).some((b, index) => {
          const a = other.points[index]!;
          return rectsIntersect(box, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
            width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) });
        });
        expect(overlaps, `${occurrence} clears ${other.occurrence}`).toBe(false);
      }
    }
  }
});

const labelOccurrences = (count: number) =>
  Array.from({ length: count }, (_, index) => occurrenceRef(`r.r${index}`)).sort();
const denseOccurrences = labelOccurrences(14);

function expectSvgPills(svg: string, expectedIds: readonly string[], allowLeaders = false) {
  const paths = new Map([...svg.matchAll(/<path data-scene-edge="([^"]+)"[^>]* d="([^"]+)"/g)]
    .map(([, id, path]) => [id, parseConnectorPath(path!)]));
  const leaders = new Map([...svg.matchAll(/<path data-scene-leader="([^"]+)"[^>]* d="([^"]+)"/g)]
    .map(([, id, path]) => [id, parseConnectorPath(path!)]));
  const pills = [...svg.matchAll(/<g data-scene-label="([^"]+)" transform="translate\((\S+) (\S+)\)"[^>]*><rect width="([^"]+)" height="([^"]+)" rx="/g)];
  expect(pills.map(match => match[1]).sort()).toEqual(expectedIds);
  if (!allowLeaders) expect(leaders.size).toBe(0);
  for (const [, id, x, y, width, height] of pills) {
    const points = paths.get(id!)!;
    const box = { x: Number(x), y: Number(y), width: Number(width), height: Number(height) };
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const leader = leaders.get(id!);
    expect(distanceToPolyline(leader?.[0] ?? centre, points), id).toBeLessThan(1e-6);
    if (leader !== undefined) {
      expect(leader.length).toBeGreaterThanOrEqual(2);
      expect(rectContainsPoint(box, leader.at(-1)!), id).toBe(true);
    }
    for (const [otherId, other] of paths) {
      if (otherId === id && leader === undefined) continue;
      for (const [index, b] of other.slice(1).entries()) {
        const a = other[index]!;
        expect(rectsIntersect(box, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
          width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }), `${id} clears ${otherId}`).toBe(false);
      }
    }
  }
}

it("should lay out all fourteen labels in a saturated v2 channel", () => {
  const input = { ...denseChannel("v2", 14), targetWidth: 1280 };
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error(JSON.stringify(result));
  expect(Object.keys(result.labelBoxes ?? {}).sort()).toEqual(denseOccurrences);
  expect(result.warnings.filter(warning => warning.code === "label-unplaced" || warning.code === "route-obstructed")).toEqual([]);
});

it("should centre the SVG pills on the painted paths of their own links", () => {
  const { scene, svg } = renderSceneSvg({ ...denseChannel("v2", 14), targetWidth: 1280 });
  expectSvgPills(svg, denseOccurrences);
  for (const [index, label] of scene.labels.entries()) {
    for (const node of scene.nodes) expect(rectsIntersect(label.box, node.rect)).toBe(false);
    for (const other of scene.labels.slice(index + 1)) expect(rectsIntersect(label.box, other.box)).toBe(false);
  }
});

it("should keep all fourteen label identifiers in the shared scene and SVG at 390 px", () => {
  const input = { ...denseChannel("v2", 14), targetWidth: 390 };
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error(JSON.stringify(result));
  const { scene, svg } = renderSceneSvg(input);
  expectSvgPills(svg, denseOccurrences);
  for (const rendered of [resolveScene(result, input), scene]) {
    expect(rendered.labels.map(label => label.occurrence).sort()).toEqual(denseOccurrences);
    for (const [index, label] of rendered.labels.entries()) {
      const { points } = rendered.edges.find(edge => edge.occurrence === label.occurrence)!;
      const { x, y, width, height } = label.box;
      const centre = { x: x + width / 2, y: y + height / 2 };
      expect(points.slice(1).some((point, i) =>
        distanceToSegment(centre, points[i]!, point) < 1e-6), label.occurrence).toBe(true);
      for (const node of rendered.nodes) expect(rectsIntersect(label.box, node.rect)).toBe(false);
      for (const other of rendered.labels.slice(index + 1)) expect(rectsIntersect(label.box, other.box)).toBe(false);
    }
  }
});

it.each([
  [8, 390], [10, 390], [14, 1280], [14, 390], [18, 390],
])("should keep all %i link labels attached to their own paths at %i px", (linkCount, targetWidth) => {
  const input = { ...denseChannel("v2", linkCount), targetWidth };
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error(JSON.stringify(result));
  const { scene, svg } = renderSceneSvg(input);
  const expectedIds = labelOccurrences(linkCount);
  expectSvgPills(svg, expectedIds, true);
  for (const rendered of [resolveScene(result, input), scene]) {
    expect(rendered.labels.map(label => label.occurrence).sort()).toEqual(expectedIds);
    for (const [index, { box, leader, occurrence }] of rendered.labels.entries()) {
      const { points, head } = rendered.edges.find(edge => edge.occurrence === occurrence)!;
      const painted = parseConnectorPath(connectorPath(points, DEFAULT_EDGE_CORNER_RADIUS, head?.pullbackWorld));
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      expect(distanceToPolyline(leader?.[0] ?? centre, painted), occurrence).toBeLessThan(1e-6);
      if (leader !== undefined) expect(rectContainsPoint(box, leader.at(-1)!), occurrence).toBe(true);
      for (const node of rendered.nodes) expect(rectsIntersect(box, node.rect)).toBe(false);
      for (const other of rendered.labels.slice(index + 1)) expect(rectsIntersect(box, other.box)).toBe(false);
    }
  }
});

it("should resize pills when a cached layout is painted at a different zoom", () => {
  const input = { ...denseChannel("v2", 8), targetWidth: 390 };
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error(JSON.stringify(result));
  const close = resolveSceneAtZoom(result, input, 1);
  const overview = resolveSceneAtZoom(result, input, 0.25);
  expect(overview.labels.map(label => label.occurrence).sort()).toEqual(labelOccurrences(8));
  for (const label of overview.labels) {
    const closeLabel = close.labels.find(other => other.occurrence === label.occurrence)!;
    expect(label.box.width).toBeGreaterThan(closeLabel.box.width);
  }
  expect(resolveSceneAtZoom(result, input, 1).labels).toEqual(close.labels);
});
