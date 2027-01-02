import { describe, expect, it } from "vitest";
import {
  createDocument, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, documentRef, entityRef,
  occurrenceRef, relationRef, text, type SemanticDocument,
} from "@sentropic/diagram-core";
import { manhattanDistance, polylineIntersectsRect, rectContainsRect, rectsIntersect } from "../../src/geometry.js";
import { placeArchitectureLabels, pinnedArchitectureLabelMeasure } from "../../src/presentation/architectureLabels.js";
import { cardLineMeasurer, defaultCardMeasure, layoutCard, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { cornerLegendRect } from "../../src/presentation/linkLegend.js";
import { shippedSceneBindings, shippedSceneRegistry, type SceneLayoutInput } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";

function diagram(zone: string, members: readonly string[], roots: readonly string[]): SceneLayoutInput {
  const profile = "generic@2";
  const title = (name: string) => name === zone ? `${name} for regional services` : name;
  const local = (name: string) => name.toLowerCase().replaceAll(" ", "-");
  const idOf = (name: string) => entityRef(local(name));
  const occurrenceOf = (name: string) => occurrenceRef(`e.${local(name)}`);
  const nodeNames = [zone, ...members, ...roots];
  const contained = members.map((name): SemanticDocument["relations"][string] => ({
    id: relationRef(`contains-${local(name)}`), profile, type: "contains", attributes: {},
    endpoints: [{ role: "parent", target: idOf(zone) }, { role: "child", target: idOf(name) }],
  }));
  const link = (id: string, from: string, to: string, label: string): SemanticDocument["relations"][string] => ({
    id: relationRef(id), profile, type: "link", attributes: { label: text(label) },
    endpoints: [{ role: "source", target: idOf(from) }, { role: "target", target: idOf(to) }],
  });
  const relations = [...contained,
    link("transfer", members[0]!, roots[0]!, "Independent publications"),
    link("review", roots[0]!, roots[1]!, "Review requests"),
  ];
  return {
    document: {
      ...createDocument({ documentId: documentRef(local(zone)), profileRefs: [profile] }),
      entities: Object.fromEntries(nodeNames.map(name => [idOf(name), {
        id: idOf(name), profile, type: name === zone ? "container" : "node",
        attributes: { name: text(title(name)) },
      }])),
      relations: Object.fromEntries(relations.map(relation => [relation.id, relation])),
    },
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, legends: {}, categoryTokens: [],
      entities: Object.fromEntries(nodeNames.map(name => [occurrenceOf(name), {
        form: name === zone ? "container" : "card", anatomy: "v2", icon: "window",
        text: { kicker: "Operations", title: title(name), body: "Retained card description" },
      }])),
      relations: {
        [relationRef("review")]: { strokeStyle: "dashed" },
      },
    },
    collapsed: [occurrenceOf(zone)],
    registry: shippedSceneRegistry, bindings: shippedSceneBindings,
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
  };
}

const examples = [
  diagram("Distribution", ["Intake", "Dispatch"], ["Archive", "Reception"]),
  diagram("Conservation", ["Survey", "Treatment", "Inspection", "Storage"], ["Gallery", "Catalogue", "Workshop"]),
];

describe.each(examples)("automatic architecture for $document.documentId", input => {
  it.each([390, 1440])("keeps the card footprint and two-line titles at width %i", targetWidth => {
    for (const collapsed of [input.collapsed, []]) {
      const { scene } = renderSceneSvg({ ...input, targetWidth, collapsed }, {
        onComponentLayout(node, layout) {
          const card = "collapsed" in layout ? layout.card : layout;
          if (card === undefined) return;
          expect(card.box).toEqual({ width: 460, height: 200 });
          expect(node.rect).toMatchObject(card.box);
          expect(card.title.map(line => line.text).join(" ")).toBe(node.presentation?.text.title);
          expect(card.title.length).toBeLessThanOrEqual(2);
          expect(card.body.map(line => line.text).join(" ")).toBe("Retained card description");
        },
      });
      expect(scene.nodes.length).toBeGreaterThan(2);
    }
  });

  it("uses the same rows, routes and portrait frame for both phone entry points", () => {
    for (const collapsed of [input.collapsed, []]) {
      const phone = { ...input, targetWidth: 390, collapsed };
      const drawing = renderSceneSvg(phone);
      const dossier = renderSceneSvg({ ...phone, compactPortrait: true, onRouteLabels: true, phoneKeepsWideCards: true });
      expect(dossier.svg).toBe(drawing.svg);
      const { bounds, nodes, edges, labels, linkLegend, overviewEdgeLabelSize } = drawing.scene;
      const inkBottom = Math.max(
        ...nodes.map(node => node.rect.y + node.rect.height),
        ...edges.flatMap(edge => edge.points.map(point => point.y)),
        ...labels.map(label => label.box.y + label.box.height),
        ...(linkLegend ? [linkLegend.rect.y + linkLegend.rect.height] : []),
      );
      expect(bounds!.y + bounds!.height - inkBottom).toBeLessThanOrEqual(16);
      expect((overviewEdgeLabelSize ?? 18) * 390 / bounds!.width).toBeGreaterThanOrEqual(7.8);
      const frame = nodes.find(node => node.kind === "zone" && !node.collapsed);
      const cards = nodes.filter(node => node.kind === "card" || node.collapsed);
      for (const edge of edges) {
        for (const { rect } of cards) {
          const interior = { x: rect.x + 1, y: rect.y + 1, width: rect.width - 2, height: rect.height - 2 };
          expect(polylineIntersectsRect(edge.points, interior)).toBe(false);
          const leader = labels.find(label => label.occurrence === edge.occurrence)?.leader;
          if (leader) expect(polylineIntersectsRect(leader, interior)).toBe(false);
        }
      }
      const inside = frame ? cards.filter(node => rectContainsRect(frame.rect, node.rect)) : [];
      for (const group of [inside, cards.filter(node => !inside.includes(node))]) {
        if (group.length < 2) continue;
        const columns = [...new Set(group.map(node => node.rect.x))].sort((a, b) => a - b);
        expect(columns).toHaveLength(2);
        expect(columns[1]! - columns[0]! - 460).toBeLessThanOrEqual(138);
        const rows = [...new Set(group.map(node => node.rect.y))].sort((a, b) => a - b);
        for (const y of rows.slice(0, -1)) expect(group.filter(node => node.rect.y === y)).toHaveLength(2);
        for (const [index, y] of rows.slice(1).entries()) expect(y - rows[index]! - 200).toBeLessThanOrEqual(160);
      }
    }
  });

  it("keeps route and label geometry legible in the desktop frame", () => {
    const { scene } = renderSceneSvg({ ...input, targetWidth: 1440 });
    const { nodes, edges, labels, bounds } = scene;
    expect(edges).toHaveLength(2);
    expect(labels).toHaveLength(2);
    const heads = edges.map(edge => edge.head!.box);
    expect(Math.max(heads[0]!.width, heads[0]!.height))
      .toBeCloseTo(Math.max(heads[1]!.width, heads[1]!.height), 5);
    const legend = scene.linkLegend!;
    expect(legend.entries).toHaveLength(2);
    expect(legend.rect.height).toBeLessThan(190);
    expect(nodes.some(node => rectsIntersect(node.rect, legend.rect))).toBe(false);
    expect(edges.some(edge => polylineIntersectsRect(edge.points, legend.rect))).toBe(false);
    const scale = Math.min(1280 / bounds!.width, 720 / bounds!.height);
    expect(scale * 24).toBeGreaterThan(12);
    for (const edge of edges) {
      const direct = manhattanDistance(edge.points[0]!, edge.points.at(-1)!);
      const length = edge.points.slice(1).reduce((sum, point, index) => sum + manhattanDistance(point, edge.points[index]!), 0);
      expect(length).toBeLessThanOrEqual(1.7 * Math.max(120, direct));
      expect(edge.points.slice(2, -1).every((point, index) => manhattanDistance(point, edge.points[index + 1]!) >= 40)).toBe(true);
    }
    expect(labels.map(label => label.lines.join(" ")).sort()).toEqual(["Independent publications", "Review requests"]);
    for (const label of labels) {
      expect(nodes.some(node => rectsIntersect(node.rect, label.box))).toBe(false);
      expect(edges.some(edge => edge.occurrence !== label.occurrence && polylineIntersectsRect(edge.points, label.box))).toBe(false);
      expect(label.box.height).toBeGreaterThan(22 * label.lines.length);
    }
  });
});

it("uses an empty corner before expanding the frame for a legend", () => {
  const bounds = { x: 0, y: 0, width: 1020, height: 500 };
  const card = { x: 0, y: 0, width: 460, height: 200 };
  const nodes = [card, { ...card, x: 560 }, { ...card, y: 300 }];
  const size = { width: 240, height: 100 };
  const legend = cornerLegendRect(size, bounds, nodes, [], [], 16 / 9);
  expect(legend).toEqual({ ...size, x: 780, y: 400 });
  expect(cornerLegendRect(size, bounds, nodes, [], [], 9 / 16)).toEqual(legend);
  const routes = [[{ x: 780, y: 440 }, { x: 1020, y: 440 }]];
  const outside = cornerLegendRect(size, bounds, nodes, [], routes, 16 / 9);
  expect(polylineIntersectsRect(routes[0]!, outside)).toBe(false);
  expect(nodes.some(node => rectsIntersect(outside, node))).toBe(false);
});

it("keeps the standard title size when the body needs denser typesetting", () => {
  const body = "Registration and processing for domestic and overseas requests";
  const card = layoutCard({
    entityId: "registry", icon: "window", anatomy: "v2", componentFootprint: true,
    kicker: "Service", title: "Registry", body: [body], footer: "Service operations",
  }, defaultCardMeasure);
  expect(card.box).toEqual({ width: 460, height: 200 });
  expect(card.title).toMatchObject([{ text: "Registry", size: 32 }]);
  expect(card.body.map(line => line.text).join(" ")).toBe(body);
});

it("uses room beside the shaft while keeping the pill on the link between two cards", () => {
  const cards = [{ x: 0, y: 0, width: 460, height: 200 }, { x: 0, y: 360, width: 460, height: 200 }];
  const occurrence = "occurrence:r.transfer" as const;
  const links = [
    { occurrence, pairKey: "transfer", points: [{ x: 120, y: 200 }, { x: 120, y: 360 }], strokeWidth: 3.5, cornerRadius: 16 },
    { occurrence: "occurrence:r.review", pairKey: "review", points: [{ x: 150, y: 200 }, { x: 150, y: 360 }], strokeWidth: 3.5, cornerRadius: 16 },
  ];
  const [pill] = placeArchitectureLabels([
    { occurrence, lines: ["Dispatch"], box: { x: 75, y: 260, width: 90, height: 30 } },
  ], links, cards, 1, true, false, pinnedArchitectureLabelMeasure, false, true, false,
  { x: 0, y: 0, width: 460, height: 560 });
  expect(pill!.leader).toBeUndefined();
  expect(pill!.onRoute).toBe(true);
  expect(pill!.box.x).toBeLessThan(120);
  expect(pill!.box.x + pill!.box.width).toBeGreaterThan(120);
  expect(polylineIntersectsRect(links[1]!.points, pill!.box)).toBe(false);
  expect(cards.some(card => rectsIntersect(card, pill!.box))).toBe(false);
});
