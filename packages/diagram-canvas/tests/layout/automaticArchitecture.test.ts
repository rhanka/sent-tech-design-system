import { describe, expect, it } from "vitest";
import {
  createDocument, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, documentRef, entityRef,
  occurrenceRef, relationRef, text, type SemanticDocument,
} from "@sentropic/diagram-core";
import { manhattanDistance, polylineIntersectsRect, rectContainsRect, rectsIntersect } from "../../src/geometry.js";
import { placeArchitectureLabels, pinnedArchitectureLabelMeasure } from "../../src/presentation/architectureLabels.js";
import { cardLineMeasurer, defaultCardMeasure, layoutCard, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { architectureGrid } from "../../src/layout/architectureGrid.js";
import { DEFAULT_EDGE_CORNER_RADIUS, paintedConnectorPoints } from "../../src/presentation/connectorPath.js";
import { straightRuns } from "../../src/presentation/sceneLabelClearance.js";
import { cornerLegendRect } from "../../src/presentation/linkLegend.js";
import { layoutScene, resolveSceneAtPaintZoom, sceneFit, shippedSceneBindings, shippedSceneRegistry, type SceneLayoutInput } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";

function diagram(
  zone: string, members: readonly string[], roots: readonly string[],
  onward: readonly string[] = [],
): SceneLayoutInput {
  const profile = "generic@2";
  const container = (name: string) => members.length > 0 && name === zone;
  const title = (name: string) => container(name) ? `${name} for regional services` : name;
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
    link("transfer", members[0] ?? zone, roots[0]!, "Independent publications"),
    link("review", roots[0]!, roots[1]!, "Review requests"),
    ...onward.map((label, i) => link(`delivery-${i}`, roots[i + 1]!, roots[i + 2]!, label)),
  ];
  return {
    document: {
      ...createDocument({ documentId: documentRef(local(zone)), profileRefs: [profile] }),
      entities: Object.fromEntries(nodeNames.map(name => [idOf(name), {
        id: idOf(name), profile, type: container(name) ? "container" : "node",
        attributes: { name: text(title(name)) },
      }])),
      relations: Object.fromEntries(relations.map(relation => [relation.id, relation])),
    },
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, legends: {}, categoryTokens: [],
      entities: Object.fromEntries(nodeNames.map(name => [occurrenceOf(name), {
        form: container(name) ? "container" : "card", anatomy: "v2", icon: "window",
        text: { kicker: "Operations", title: title(name), body: "Retained card description" },
      }])),
      relations: {
        [relationRef("review")]: { strokeStyle: "dashed" },
      },
    },
    collapsed: members.length ? [occurrenceOf(zone)] : [],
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

const deliveryLabels = [
  "Joint approval for publication", "Notification history", "Inventory and schedules",
  "Release authorization", "Support desk requests",
];

describe.each([
  { zone: "Dispatch", roots: ["Books", "Receipt"], columns: 2 },
  { zone: "Library", roots: ["Books", "Receipt", "Billing", "Workshop"], columns: 3, flat: true },
  { zone: "Fulfilment", roots: ["Stock", "Orders", "Billing", "Workshop"], columns: 3 },
  { zone: "Reservations", roots: ["Books", "Receipt", "Billing", "Workshop", "Compliance", "Archive", "Support"], columns: 3 },
])("component grid for $zone", ({ zone, roots, columns, flat }) => {
  const onward = deliveryLabels.slice(0, roots.length - 2);
  const input = diagram(zone, flat ? [] : ["Intake", "Inspection"], roots, onward);
  it.each([1440, 390])("reserves lanes and places each intact label on a painted straight at width %i", targetWidth => {
    const { scene } = renderSceneSvg({ ...input, targetWidth });
    const { nodes, edges, labels, bounds, linkLegend } = scene;
    const cards = nodes.map(node => node.rect);
    const xs = [...new Set(cards.map(c => c.x))].sort((a, b) => a - b);
    const ys = [...new Set(cards.map(c => c.y))].sort((a, b) => a - b);
    expect(cards).toHaveLength(roots.length + 1);
    expect(xs).toHaveLength(targetWidth === 390 ? 2 : columns);
    expect(ys).toHaveLength(Math.ceil(cards.length / xs.length));
    for (const card of cards) expect(card).toMatchObject({ width: 460, height: 200 });
    for (const y of ys.slice(0, -1)) expect(cards.filter(card => card.y === y)).toHaveLength(xs.length);
    for (const [i, x] of xs.slice(1).entries()) {
      expect(x - xs[i]! - 460).toBeGreaterThanOrEqual(96);
      expect(x - xs[i]! - 460).toBeLessThanOrEqual(138);
    }
    for (const [i, y] of ys.slice(1).entries()) {
      expect(y - ys[i]! - 200).toBeGreaterThanOrEqual(96);
      expect(y - ys[i]! - 200).toBeLessThanOrEqual(160);
    }
    const legend = linkLegend!.rect;
    expect([bounds!.x, bounds!.x + bounds!.width - legend.width]).toContain(legend.x);
    expect([bounds!.y, bounds!.y + bounds!.height - legend.height]).toContain(legend.y);
    expect(cards.some(rect => rectsIntersect(legend, rect))).toBe(false);
    expect(edges.some(edge => polylineIntersectsRect(edge.points, legend))).toBe(false);
    expect(labels.map(l => l.lines.join(" ")).sort()).toEqual(["Independent publications", "Review requests", ...onward].sort());
    expect(edges).toHaveLength(labels.length);
    for (const edge of edges) {
      const label = labels.find(l => l.occurrence === edge.occurrence)!;
      const { box } = label;
      expect(label.leader).toBeUndefined();
      expect(label.onRoute).toBe(true);
      const painted = paintedConnectorPoints(edge.points, DEFAULT_EDGE_CORNER_RADIUS, edge.head!.pullbackWorld);
      expect(straightRuns(painted).some(({ axes, axis, lo, hi }) =>
        box[axes.cross] < axis && axis < box[axes.cross] + box[axes.depth]
        && lo + 4 < box[axes.along] && box[axes.along] + box[axes.span] < hi - 4,
      )).toBe(true);
      expect(edge.points.slice(1).every((p, i) => p.x === edge.points[i]!.x || p.y === edge.points[i]!.y)).toBe(true);
      expect(edge.points.slice(2, -1).every((p, i) => manhattanDistance(p, edge.points[i + 1]!) >= 40)).toBe(true);
      expect(cards.some(({ x, y }) => polylineIntersectsRect(edge.points, { x: x + 1, y: y + 1, width: 458, height: 198 }))).toBe(false);
      expect([...cards, legend].some(rect => rectsIntersect(rect, box))).toBe(false);
      expect(edges.some(other => other !== edge && polylineIntersectsRect(other.points, box))).toBe(false);
      expect(labels.some(other => other !== label && rectsIntersect(other.box, box))).toBe(false);
    }
  });
});

it("widens a column only to a label that fits within the cap", () => {
  const layout = (width: number) => architectureGrid(Array(2).fill({ width: 460, height: 200 }), [
    { from: 0, to: 1, labels: [{ width, height: 30, lines: ["Label"], overflow: false }] },
  ], undefined, 16 / 9, [], 0, 0, false)!;
  expect(layout(50).x).toEqual([96]);
  expect(layout(100).x).toEqual([127]);
  expect(layout(111).x).toEqual([138]);
  expect(layout(200).x).toEqual([96]);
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
  const occurrence = occurrenceRef("r.transfer");
  const links = [
    { occurrence, pairKey: "transfer", points: [{ x: 120, y: 200 }, { x: 120, y: 360 }], strokeWidth: 3.5, cornerRadius: 16 },
    { occurrence: occurrenceRef("r.review"), pairKey: "review", points: [{ x: 150, y: 200 }, { x: 150, y: 360 }], strokeWidth: 3.5, cornerRadius: 16 },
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

// Generic scenes for the drawing-25 robustness findings. Assertions are on
// presence and overlap, never on exact geometry.
function sceneOf(
  cards: readonly string[],
  links: readonly { id: string; from: string; to: string; label: string }[],
  containers: readonly { name: string; members: readonly string[] }[] = [],
  options: { collapsed?: readonly string[]; foldableCards?: boolean; targetWidth?: number } = {},
): SceneLayoutInput {
  const profile = "generic@2";
  const names = [...new Set([...cards, ...containers.map(c => c.name)])];
  const contained: SemanticDocument["relations"][string][] = containers.flatMap(c =>
    c.members.map((m): SemanticDocument["relations"][string] => ({
      id: relationRef(`contains-${m}`), profile, type: "contains", attributes: {},
      endpoints: [{ role: "parent", target: entityRef(c.name) }, { role: "child", target: entityRef(m) }],
    })));
  const rels = [...contained, ...links.map((l): SemanticDocument["relations"][string] => ({
    id: relationRef(l.id), profile, type: "link", attributes: { label: text(l.label) },
    endpoints: [{ role: "source", target: entityRef(l.from) }, { role: "target", target: entityRef(l.to) }],
  }))];
  return {
    document: {
      ...createDocument({ documentId: documentRef("robustness25"), profileRefs: [profile] }),
      entities: Object.fromEntries(names.map(name => [entityRef(name), {
        id: entityRef(name), profile, type: containers.some(c => c.name === name) ? "container" : "node",
        attributes: { name: text(name) },
      }])),
      relations: Object.fromEntries(rels.map(r => [r.id, r])),
    },
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, legends: {}, categoryTokens: [],
      entities: Object.fromEntries(names.map(name => [occurrenceRef(`e.${name}`), {
        form: containers.some(c => c.name === name) ? "container" : "card", anatomy: "v2", icon: "window",
        text: { kicker: "Ops", title: name, body: "Retained card description" },
      }])),
    },
    collapsed: (options.collapsed ?? containers.map(c => c.name)).map(name => occurrenceRef(`e.${name}`)),
    registry: shippedSceneRegistry, bindings: shippedSceneBindings,
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    ...(options.foldableCards ? { foldableCards: true } : {}),
    ...(options.targetWidth ? { targetWidth: options.targetWidth } : {}),
  };
}

// Open zone frames are backgrounds a label may sit inside; cards and
// folded zones are the solid boxes a label must never cover.
const labelHitsCard = (scene: ReturnType<typeof renderSceneSvg>["scene"]) =>
  scene.labels.filter(label => scene.nodes.some(node =>
    (node.kind === "card" || node.collapsed) && rectsIntersect(node.rect, label.box)));

// A callout leader must never be drawn across a solid card.
const leaderHitsCard = (scene: ReturnType<typeof renderSceneSvg>["scene"]) =>
  scene.labels.filter(label => label.leader && scene.nodes.some(node =>
    (node.kind === "card" || node.collapsed) && polylineIntersectsRect(label.leader!,
      { x: node.rect.x + 1, y: node.rect.y + 1, width: node.rect.width - 2, height: node.rect.height - 2 })));

it("finding 1: corner legend still gets a place when routes lie on every bounds edge", () => {
  const bounds = { x: 0, y: 0, width: 1000, height: 600 };
  const card = { width: 400, height: 200 };
  const nodes = [
    { ...card, x: 50, y: 50 }, { ...card, x: 550, y: 50 },
    { ...card, x: 50, y: 350 }, { ...card, x: 550, y: 350 },
  ];
  const routes = [
    [{ x: 0, y: 0 }, { x: 1000, y: 0 }], [{ x: 0, y: 600 }, { x: 1000, y: 600 }],
    [{ x: 0, y: 0 }, { x: 0, y: 600 }], [{ x: 1000, y: 0 }, { x: 1000, y: 600 }],
  ];
  const legend = cornerLegendRect({ width: 200, height: 100 }, bounds, nodes, [], routes, 16 / 9);
  expect(legend).toBeDefined();
  expect(nodes.some(node => rectsIntersect(node, legend))).toBe(false);
  expect(routes.some(route => polylineIntersectsRect(route, legend))).toBe(false);
});

it("finding 1: the last-resort corner sits outside routes lying beyond every bounds edge", () => {
  const bounds = { x: 0, y: 0, width: 1000, height: 600 };
  const card = { width: 400, height: 200 };
  const nodes = [
    { ...card, x: 50, y: 50 }, { ...card, x: 550, y: 50 },
    { ...card, x: 50, y: 350 }, { ...card, x: 550, y: 350 },
  ];
  // Routes outside the bounds block every in-bounds candidate by more
  // than the clearance, so only the guaranteed outside last resort fits.
  const routes = [
    [{ x: -10, y: -10 }, { x: 1010, y: -10 }], [{ x: -10, y: 610 }, { x: 1010, y: 610 }],
    [{ x: -10, y: -10 }, { x: -10, y: 610 }], [{ x: 1010, y: -10 }, { x: 1010, y: 610 }],
  ];
  const legend = cornerLegendRect({ width: 200, height: 100 }, bounds, nodes, [], routes, 16 / 9);
  expect(legend).toBeDefined();
  expect(nodes.some(node => rectsIntersect(node, legend))).toBe(false);
  expect(routes.some(route => polylineIntersectsRect(route, legend))).toBe(false);
});

it("finding 4: a folded leaf card stays folded with foldableCards", () => {
  const input = sceneOf(["alpha", "beta"], [
    { id: "sync", from: "alpha", to: "beta", label: "Sync" },
  ], [], { foldableCards: true, collapsed: ["alpha"] });
  const { scene } = renderSceneSvg({ ...input, targetWidth: 1440 });
  const alpha = scene.nodes.find(node => String(node.occurrence) === "occurrence:e.alpha")!;
  expect(alpha.collapsed).toBe(true);
  expect(alpha.rect.width).toBe(460);
  expect(alpha.rect.height).toBeLessThanOrEqual(200);
});

function titledPairScene(
  title: string, options: { collapsed?: readonly string[]; foldableCards?: boolean; footer?: string; body?: string } = {},
): SceneLayoutInput {
  const profile = "generic@2";
  const names = ["alpha", "beta"];
  const titles: Record<string, string> = { alpha: title, beta: "Beta" };
  return {
    document: {
      ...createDocument({ documentId: documentRef("whole-titles25"), profileRefs: [profile] }),
      entities: Object.fromEntries(names.map(name => [entityRef(name), {
        id: entityRef(name), profile, type: "node", attributes: { name: text(titles[name]!) },
      }])),
      relations: {
        [relationRef("sync")]: {
          id: relationRef("sync"), profile, type: "link", attributes: { label: text("Sync") },
          endpoints: [{ role: "source", target: entityRef("alpha") }, { role: "target", target: entityRef("beta") }],
        },
      },
    },
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, legends: {}, categoryTokens: [],
      entities: Object.fromEntries(names.map(name => [occurrenceRef(`e.${name}`), {
        form: "card", anatomy: "v2", icon: "window",
        text: { kicker: "Ops", title: titles[name]!, body: options.body ?? "Retained card description",
          ...(options.footer ? { footer: options.footer } : {}) },
      }])),
    },
    collapsed: (options.collapsed ?? []).map(name => occurrenceRef(`e.${name}`)),
    registry: shippedSceneRegistry, bindings: shippedSceneBindings,
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    ...(options.foldableCards ? { foldableCards: true } : {}),
  };
}

it("whole titles: folded and open cards keep long titles whole at 460 within 200", () => {
  const titles = [
    "Very Long Folded Component Title For Architecture Service",
    "Regional Payment Reconciliation Verification Service",
    "One Two Three Four Five Six Seven Eight",
  ];
  for (const title of titles) {
    for (const targetWidth of [1440, 390]) {
      for (const folded of [true, false]) {
        const input = titledPairScene(title, folded
          ? { foldableCards: true, collapsed: ["alpha"] }
          : { foldableCards: false });
        let card: ReturnType<typeof layoutCard> | undefined;
        const { scene } = renderSceneSvg({ ...input, targetWidth }, {
          onComponentLayout(node, layout) {
            if (String(node.occurrence) !== "occurrence:e.alpha") return;
            card = "collapsed" in layout ? layout.card : layout;
          },
        });
        const alpha = scene.nodes.find(node => String(node.occurrence) === "occurrence:e.alpha")!;
        expect(card, `${title} folded=${folded} width=${targetWidth}`).toBeDefined();
        expect(card!.title.map(line => line.text).join(" ")).toBe(title);
        expect(card!.diagnostics.map(d => `${d.slot}:${d.reason}`)).not.toContain("title:truncated");
        expect(card!.box.width).toBe(460);
        expect(card!.box.height).toBeLessThanOrEqual(200);
        expect(alpha.rect.width).toBe(460);
        expect(alpha.rect.height).toBeLessThanOrEqual(200);
        if (folded) {
          expect(alpha.collapsed).toBe(true);
          expect(card!.body).toEqual([]);
        }
      }
    }
  }
});

// The titles named by the fourth review (defects 2, 3 and 4): whole text,
// no cut word, 460 wide and at most 200 high, at both widths, folded and
// open, with and without footer, short and long body. The one combination
// that cannot fit whole — the ten-word title open with a painted footer
// needs five 24 px lines above the footer reserve (209.6 px > 200) — is
// the permitted last shortening: body and kicker yield first, then the
// title is cut to the painted budget with no word split.
describe.each([true, false])("review titles stay whole on %s cards", folded => {
  it("at 1440 and 390, with and without footer, short and long body", () => {
    const tenWords = "Enterprise Regional Payment Reconciliation Verification Governance Settlement Reporting Monitoring Platform";
    const titles = [
      tenWords,
      "Distributed Transaction Settlement Monitoring Governance Ledger Engine",
      "InteroperabilityHub",
      "InteroperabilityEngine",
      "SupercalifragilisticHubs",
      "SupercalifragilisticEngine",
    ];
    const shortBody = "Retained card description";
    const longBody = "Retained card description for payment reconciliation verification and settlement monitoring across every regional service platform in production today";
    for (const targetWidth of [1440, 390]) {
      for (const title of titles) {
        for (const footer of [undefined, "packages/payments"]) {
          for (const body of [shortBody, longBody]) {
            const input = titledPairScene(title, {
              ...(folded ? { foldableCards: true, collapsed: ["alpha"] } : {}),
              ...(footer ? { footer } : {}), body,
            });
            let card: ReturnType<typeof layoutCard> | undefined;
            const { scene } = renderSceneSvg({ ...input, targetWidth }, {
              onComponentLayout(node, layout) {
                if (String(node.occurrence) !== "occurrence:e.alpha") return;
                card = "collapsed" in layout ? layout.card : layout;
              },
            });
            const where = `${title} folded=${folded} footer=${footer !== undefined} longBody=${body === longBody} width=${targetWidth}`;
            const alpha = scene.nodes.find(node => String(node.occurrence) === "occurrence:e.alpha")!;
            expect(card, where).toBeDefined();
            expect(card!.box.width, where).toBe(460);
            expect(card!.box.height, where).toBeLessThanOrEqual(200);
            expect(alpha.rect.width, where).toBe(460);
            expect(alpha.rect.height, where).toBeLessThanOrEqual(200);
            if (folded) expect(alpha.collapsed, where).toBe(true);
            if (footer && !folded) expect(card!.footerLines.length, where).toBeGreaterThan(0);
            if (folded) expect(card!.footerLines, where).toEqual([]);
            // No painted word is cut: every word on a title line is a title word.
            const titleWords = new Set(title.split(" "));
            for (const line of card!.title) {
              for (const word of line.text.replaceAll("…", "").split(" ").filter(Boolean)) {
                expect(titleWords.has(word), `${where}: cut word ${word}`).toBe(true);
              }
            }
            const joined = card!.title.map(line => line.text).join(" ");
            const diagnostics = card!.diagnostics.map(d => `${d.slot}:${d.reason}`);
            if (!folded && footer !== undefined && title === tenWords) {
              expect(card!.kicker, where).toEqual([]);
              expect(card!.body, where).toEqual([]);
              expect(card!.title.length, where).toBe(4);
              expect(joined.endsWith("…"), where).toBe(true);
              expect(title.startsWith(joined.replaceAll("…", "")), where).toBe(true);
              expect(diagnostics, where).toContain("body:title-priority");
              expect(diagnostics, where).toContain("title:truncated");
            } else {
              expect(joined, where).toBe(title);
              expect(joined, where).not.toContain("…");
              expect(diagnostics, where).not.toContain("title:truncated");
            }
          }
        }
      }
    }
  });
});

it("finding 4: a folded leaf card keeps 460 width and its whole seven-word title within 200", () => {
  const title = "One Two Three Four Five Six Seven";
  const card = layoutCard({
    entityId: "e.alpha", icon: "window", anatomy: "v2", componentFootprint: true, collapsed: true,
    kicker: "Ops", title, body: ["Retained card description"], footer: "Service operations",
  }, defaultCardMeasure);
  expect(card.box.width).toBe(460);
  expect(card.box.height).toBeLessThanOrEqual(200);
  expect(card.title.map(line => line.text).join(" ")).toBe(title);
  expect(card.body).toEqual([]);
  expect(card.diagnostics.filter(d => d.code === "card-overflow")).toEqual([]);
});

it("finding 2: a long unbreakable label never covers a card", () => {
  const token = "https://services.example.org/architecture/v2/reconciliation/pipeline/events/dispatch/synchronization/endpoint/latest";
  const { scene } = renderSceneSvg({
    ...sceneOf(["alpha", "beta"], [{ id: "l1", from: "alpha", to: "beta", label: token }]),
    targetWidth: 1440,
  });
  expect(scene.labels).toHaveLength(1);
  expect(scene.labels[0]!.lines.join(" ")).toBe(token);
  expect(labelHitsCard(scene)).toEqual([]);
  expect(scene.labels[0]!.leader).toBeDefined();
  expect(leaderHitsCard(scene)).toEqual([]);
});

it("finding 2: a long multi-word phone label wraps at spaces clear of cards", () => {
  const label = "Comprehensive quarterly financial reconciliation and statutory compliance verification workflow for external audit";
  const { scene } = renderSceneSvg(sceneOf(["a", "b"], [
    { id: "l1", from: "a", to: "b", label },
  ], [], { targetWidth: 390 }));
  expect(scene.labels).toHaveLength(1);
  expect(scene.labels[0]!.lines.join(" ")).toBe(label);
  expect(labelHitsCard(scene)).toEqual([]);
  expect(leaderHitsCard(scene)).toEqual([]);
});

it("finding 2: a collapsed-container bundle chip never covers a card", () => {
  const { scene } = renderSceneSvg(sceneOf(["m1", "m2", "target"], [
    { id: "l1", from: "m1", to: "target", label: "First publication" },
    { id: "l2", from: "m2", to: "target", label: "Second publication" },
  ], [{ name: "zone", members: ["m1", "m2"] }]));
  expect(scene.labels).toHaveLength(1);
  expect(labelHitsCard(scene)).toEqual([]);
  expect(leaderHitsCard(scene)).toEqual([]);
  const text = scene.labels.map(label => label.lines.join(" ")).join(" ");
  expect(text).toContain("First publication");
  expect(text).toContain("Second publication");
});

it("finding 3: nested open blocks on phone keep every label clear of cards", () => {
  const { scene } = renderSceneSvg(sceneOf(["c1", "c2", "ext"], [
    { id: "inside", from: "c1", to: "c2", label: "Inside" },
    { id: "out", from: "c2", to: "ext", label: "Out" },
  ], [
    { name: "inner", members: ["c1", "c2"] },
    { name: "outer", members: ["inner"] },
  ], { collapsed: [], targetWidth: 390 }));
  expect(scene.labels.map(label => label.lines.join(" ")).sort()).toEqual(["Inside", "Out"]);
  expect(scene.labels).toHaveLength(2);
  expect(labelHitsCard(scene)).toEqual([]);
  expect(leaderHitsCard(scene)).toEqual([]);
});

it("finding 7: short-window viewports keep edge labels at the reading floor", () => {
  const input = { ...sceneOf(["a", "b"], [{ id: "l1", from: "a", to: "b", label: "Link" }], [], { targetWidth: 390 }),
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)) };
  const result = layoutScene(input);
  expect(result.status).toBe("laid-out");
  if (result.status !== "laid-out") return;
  const bounds = { x: 0, y: 0, width: result.fit.width, height: result.fit.height };
  const viewports = [
    { viewWidth: 390, windowHeight: 300, unconstrained: true, portrait: true, architecture: true },
    { viewWidth: 390, windowHeight: 300, fitFullWidth: true, portrait: false, architecture: true },
    { viewWidth: 390, windowHeight: 844, maxDisplayScale: 0.25, portrait: true, architecture: true },
  ];
  for (const viewport of viewports) {
    const scene = resolveSceneAtPaintZoom(result, input, viewport, false);
    const realZoom = sceneFit({ bounds, ...viewport }).zoom;
    const cssPx = (scene.overviewEdgeLabelSize ?? 18) * realZoom;
    expect(cssPx).toBeGreaterThanOrEqual(8);
  }
});

function denseScene(cards: number, span: number): SceneLayoutInput {
  const names = Array.from({ length: cards }, (_, i) => `c${String(i).padStart(2, "0")}`);
  const links = [] as { id: string; from: string; to: string; label: string }[];
  for (let d = 1; d <= span; d++) for (let i = 0; i < cards; i++) {
    links.push({ id: `l${d}-${i}`, from: names[i]!, to: names[(i + d) % cards]!, label: "Publication" });
  }
  return { ...sceneOf(names, links), targetWidth: 1440 };
}

it("finding 5: crowded faces keep every dense-scene label present and clear of cards", () => {
  const { scene } = renderSceneSvg(denseScene(20, 4));
  expect(scene.labels).toHaveLength(80);
  expect(labelHitsCard(scene)).toEqual([]);
}, 120_000);

it("finding 6: the 24-card 96-link scene renders every label clear of cards", () => {
  const { scene } = renderSceneSvg(denseScene(24, 4));
  expect(scene.labels).toHaveLength(96);
  expect(labelHitsCard(scene)).toEqual([]);
}, 120_000);

it("swap budget: the 16-card 40-link circulant scene lays out with no warnings", () => {
  const names = Array.from({ length: 16 }, (_, i) => `c${String(i).padStart(2, "0")}`);
  const links = [] as { id: string; from: string; to: string; label: string }[];
  for (const d of [1, 2]) for (let i = 0; i < 16; i++) {
    links.push({ id: `d${d}-${i}`, from: names[i]!, to: names[(i + d) % 16]!, label: "Publication" });
  }
  for (let i = 0; i < 8; i++) links.push({ id: `x${i}`, from: names[i]!, to: names[i + 3]!, label: "Publication" });
  const input = sceneOf(names, links);
  const laidOut = layoutScene({ ...input, measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)) });
  expect(laidOut.status).toBe("laid-out");
  if (laidOut.status !== "laid-out") return;
  expect(laidOut.warnings).toEqual([]);
  const { scene } = renderSceneSvg(input);
  expect(scene.labels).toHaveLength(40);
  expect(labelHitsCard(scene)).toEqual([]);
  expect(leaderHitsCard(scene)).toEqual([]);
}, 120_000);
