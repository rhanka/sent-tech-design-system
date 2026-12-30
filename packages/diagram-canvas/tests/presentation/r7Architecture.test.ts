import { describe, expect, it } from "vitest";
import { ownerInput } from "../layout/dc2a/owner-fixtures.js";
import { pinnedMeasurer } from "../layout/dc2a/scenes.js";
import { buildFoldClickScene } from "../layout/fold-click-scene.js";
import { rectsIntersect } from "../../src/geometry.js";
import { r7ConnectorsFixture } from "../../test-support/r7ConnectorsFixture.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { resolveSceneAtZoom, shippedSceneRegistry, shippedSceneBindings } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";

const fixture = r7ConnectorsFixture();
const input = {
  ...fixture, registry: shippedSceneRegistry, bindings: shippedSceneBindings,
  collapsed: fixture.defaultFolds, measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
};

describe("R7 architecture paint", () => {
  it("keeps the same triangle per stroke at every zoom, including short arrivals", () => {
    const { result } = renderSceneSvg(input);
    for (const zoom of [0.3, 0.45, 0.62, 1.24]) {
      const scene = resolveSceneAtZoom(result, input, zoom);
      expect(scene.edges.filter(edge => edge.head)).toHaveLength(3);
      for (const edge of scene.edges) {
        if (edge.arrowhead === "none") expect(edge.head).toBeUndefined();
        else expect(edge.head).toMatchObject({lengthWorld: 14.8, widthWorld: 12.4, pullbackWorld: 13.5});
      }
      expect((scene.overviewEdgeLabelSize ?? 18) * zoom).toBeGreaterThanOrEqual(8);
    }
  });

  it("moves the label mask exactly once with west-facing phone routes", () => {
    const { scene, svg } = renderSceneSvg({ ...input, targetWidth: 390 });
    expect(scene.bounds!.x).toBeLessThan(0);
    expect(scene.connectorCutouts.length).toBeGreaterThan(0);
    for (const { x, y } of scene.connectorCutouts) {
      expect(svg).toContain(`data-scene-cutout="" x="${x}" y="${y}"`);
    }
  });

  it("uses the actual link ink and weight on every normal and emphasized pill", () => {
    const { scene, svg } = renderSceneSvg(input);
    expect(scene.labels).toHaveLength(4);
    for (const edge of scene.edges) {
      const path = svg.split('data-scene-edge="' + edge.occurrence + '"')[1]!.split("/>")[0]!;
      const pill = svg.split('data-scene-label="' + edge.occurrence + '"')[1]!.split("/>")[0]!;
      expect(pill).toContain('stroke-width="' + (edge.emphasis === "emphasis" ? 5 : 3.5) + '"');
      expect(pill).toContain(path.match(/ stroke="[^"]+"/)![0]);
    }
  });
});

describe("R7 architecture routing", () => {
  it("keeps complete arrivals when opening the design system inside the governance overview", () => {
    const { document, presentation, hints } = ownerInput("readme-overview");
    const collapsed = Object.keys(presentation.entities)
      .filter(id => presentation.entities[id]!.form === "container" && id !== "occurrence:e.design-system");
    const { scene, result } = renderSceneSvg({
      document, presentation, hints, targetWidth: 1440,
      registry: shippedSceneRegistry, bindings: shippedSceneBindings,
      measureLines: pinnedMeasurer, collapsed: collapsed as typeof input.collapsed,
    });
    expect(scene.edges).toHaveLength(15);
    expect(result.routeSpacing).toMatchObject({ routeSpacing: 24, borderClearance: 15, conflicts: [] });
    for (const edge of scene.edges) {
      const tip = edge.points.at(-1)!;
      const bend = edge.points.at(-2)!;
      expect(Math.hypot(tip.x - bend.x, tip.y - bend.y)).toBeGreaterThanOrEqual(3 * edge.head!.lengthWorld + 16);
    }
  });

  it("keeps the original unstyled layout available without changing the R7 default", () => {
    const full = ownerInput("vue-globale", false);
    const current = renderSceneSvg(full);
    const original = renderSceneSvg({ ...full, legacyConnectors: true });
    expect(current.scene.r7Connectors).toBe(true);
    expect(current.result.routeSpacing?.routeSpacing).toBe(24);
    expect(original.scene.r7Connectors).toBe(false);
    expect(original.result.routeSpacing).toBeUndefined();
    expect(renderSceneSvg({ ...input, legacyConnectors: true }).scene.r7Connectors).toBe(true);
    expect(renderSceneSvg(full).svg).toBe(current.svg);
  });

  it("routes unstyled full cards and audits a folded phone like desktop", () => {
    const { relations: _styles, ...presentation } = input.presentation;
    const full = { ...presentation, entities: Object.fromEntries(Object.entries(presentation.entities)
      .map(([id, { anatomy: _anatomy, ...entry }]) => [id, entry])) };
    for (const targetWidth of [1440, 390]) {
      const { result, scene } = renderSceneSvg({ ...input, presentation: full, targetWidth,
        collapsed: r7ConnectorsFixture(true).defaultFolds });
      expect(scene.r7Connectors).toBe(true);
      expect(result.routeSpacing).toMatchObject({ routeSpacing: 24, borderClearance: 15, conflicts: [] });
      for (const edge of scene.edges) {
        expect(edge.points).toEqual(result.view.relationOccurrences[edge.occurrence]?.waypoints);
        const tip = edge.points.at(-1)!;
        const prev = edge.points.at(-2)!;
        expect(Math.hypot(tip.x - prev.x, tip.y - prev.y)).toBeGreaterThanOrEqual(3 * edge.head!.lengthWorld);
      }
    }
  });
});

describe("R7 labelled parallel links", () => {
  it.each([390, 1440])("keeps all stress labels and routes inside the scene at %i", targetWidth => {
    const { scene, result } = renderSceneSvg({
      ...input, ...buildFoldClickScene(), collapsed: [], targetWidth,
    });
    expect(result.warnings.filter(warning => warning.code === "route-obstructed")).toEqual([]);
    expect(result.routeSpacing?.conflicts).toEqual([]);
    expect(scene.labels).toHaveLength(29);
    for (const [index, label] of scene.labels.entries()) {
      if (label.leader && label.repaired) expect(label.leader).toHaveLength(2);
      else expect(label.onRoute, label.occurrence).toBe(true);
      expect(label.lines.join("").replace(/\s/g, "")).toMatch(/^flow\d+synchronisesstate$/);
      const obstacles = [
        ...scene.nodes.filter(node => node.kind === "card").map(node => node.rect),
        ...scene.labels.slice(0, index).map(previous => previous.box),
        ...scene.edges.flatMap(edge => edge.head ? [edge.head.box] : []),
      ];
      expect(obstacles.some(rect => rectsIntersect(rect, label.box)), label.occurrence).toBe(false);
    }
  });
});

describe("R7 phone camera", () => {
  it("keeps the desktop card geometry and the reading floor in the phone window", () => {
    const wide = renderSceneSvg({ ...input, targetWidth: 1440 });
    for (const fitToWindow of [false, true]) {
      const phone = renderSceneSvg({ ...input, targetWidth: 390 }, { fitToWindow, windowHeight: 844 });
      expect(Number(phone.svg.match(/data-display-scale="([^"]+)"/)?.[1])).toBeGreaterThanOrEqual(0.45);
      for (const node of phone.scene.nodes.filter(node => node.kind === "card" || node.collapsed)) {
        const size = wide.scene.nodes.find(other => other.occurrence === node.occurrence)!.rect;
        expect(node.rect).toMatchObject({ width: size.width, height: size.height });
      }
    }
  });
});
