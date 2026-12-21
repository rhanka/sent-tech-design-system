/**
 * Regression tests for two archimate@2 v2 layout refusals reported while
 * building Focus dossiers:
 * 1. Long zone titles cause route-obstructed and route-spacing-conflict
 *    ("clears title barrier ... by 0.0 (< 15)").
 * 2. A multi-card zone causes route-obstructed (x2) and route-spacing-conflict.
 */
import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entityRef,
  lowerLayoutHintsV2,
  occurrenceRef,
  type DsLayoutHintsV2,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { ARCHIMATE_CARD, ARCHIMATE_SCENE_METRICS, ARCHIMATE_ZONE_TAB } from "../../src/layout/archimateGeometry.js";
import { CARD_GEOMETRY, cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import {
  layoutScene,
  shippedSceneBindings,
  shippedSceneRegistry,
  type SceneLayoutInput,
} from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";

const measure = sceneCardMeasure(defaultCardMeasure);
const measureLines = cardLineMeasurer(measure);

function layoutInput(
  document: SemanticDocument,
  entities: SceneLayoutInput["presentation"]["entities"],
  hintsV2: DsLayoutHintsV2,
  targetWidth?: number,
): SceneLayoutInput {
  return {
    document,
    registry: shippedSceneRegistry,
    bindings: shippedSceneBindings,
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities,
      legends: {},
      categoryTokens: [],
    },
    measureLines,
    collapsed: [],
    hints: lowerLayoutHintsV2(hintsV2),
    phoneKeepsWideCards: true,
    legend: "none",
    metrics: { ...ARCHIMATE_SCENE_METRICS },
    ...(targetWidth === undefined ? {} : { targetWidth }),
  };
}

function routingWarnings(result: ReturnType<typeof layoutScene>) {
  if (result.status !== "laid-out") return [];
  return result.warnings.filter(
    (w) =>
      w.code === "route-obstructed"
      || w.code === "route-spacing-conflict"
      || w.code === "route-corridor-escape",
  );
}

type RenderedScene = ReturnType<typeof renderSceneSvg>;

function minViewBoxRouteMargin(rendered: RenderedScene): number {
  const match = rendered.svg.match(/viewBox="([^"]+)"/);
  if (!match) return -Infinity;
  const [vx, vy, vw, vh] = match[1]!.split(/\s+/).map(Number) as [number, number, number, number];
  let minMargin = Infinity;
  for (const edge of rendered.scene.edges) {
    if (edge.points.length < 2) continue;
    for (const p of edge.points) {
      minMargin = Math.min(minMargin, p.x - vx, vx + vw - p.x, p.y - vy, vy + vh - p.y);
    }
  }
  return minMargin;
}

function routeCrossings(rendered: RenderedScene): number {
  const routes = rendered.scene.edges.map((edge) => edge.points).filter((pts) => pts.length >= 2);
  let count = 0;
  for (let i = 0; i < routes.length; i += 1) {
    for (let j = i + 1; j < routes.length; j += 1) {
      const a = routes[i]!;
      const b = routes[j]!;
      for (let ai = 1; ai < a.length; ai += 1) {
        const a1 = a[ai - 1]!, a2 = a[ai]!;
        for (let bi = 1; bi < b.length; bi += 1) {
          const b1 = b[bi - 1]!, b2 = b[bi]!;
          const aHoriz = Math.abs(a1.y - a2.y) < 1e-6;
          const bHoriz = Math.abs(b1.y - b2.y) < 1e-6;
          if (aHoriz === bHoriz) continue;
          const [h1, h2, v1, v2] = aHoriz ? [a1, a2, b1, b2] : [b1, b2, a1, a2];
          const hxLo = Math.min(h1.x, h2.x), hxHi = Math.max(h1.x, h2.x);
          const vyLo = Math.min(v1.y, v2.y), vyHi = Math.max(v1.y, v2.y);
          if (v1.x > hxLo + 1e-6 && v1.x < hxHi - 1e-6 && h1.y > vyLo + 1e-6 && h1.y < vyHi - 1e-6) {
            count += 1;
          }
        }
      }
    }
  }
  return count;
}

function toggleHits(rendered: RenderedScene): string[] {
  const hits: string[] = [];
  for (const node of rendered.scene.nodes) {
    if (node.kind !== "zone") continue;
    const t = {
      x: node.rect.x + node.rect.width - CARD_GEOMETRY.toggleBoxSize - CARD_GEOMETRY.toggleInset,
      y: node.rect.y + CARD_GEOMETRY.toggleInset,
      width: CARD_GEOMETRY.toggleBoxSize,
      height: CARD_GEOMETRY.toggleBoxSize,
    };
    for (const edge of rendered.scene.edges) {
      for (let i = 1; i < edge.points.length; i += 1) {
        const a = edge.points[i - 1]!, b = edge.points[i]!;
        const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
        const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
        if (x1 > t.x + 1e-6 && x0 < t.x + t.width - 1e-6 && y1 > t.y + 1e-6 && y0 < t.y + t.height - 1e-6) {
          hits.push(`${edge.occurrence}@${node.entity}`);
        }
      }
    }
  }
  return hits;
}

function assertSingleLineTabsWithoutOverflow(svg: string, expectedCount: number): void {
  const tabs = [...svg.matchAll(/data-archimate-tab="(\d+)x(\d+)"/g)];
  expect(tabs).toHaveLength(expectedCount);
  for (const m of tabs) expect(Number(m[2])).toBe(ARCHIMATE_ZONE_TAB.tab);
  expect(svg).not.toContain("data-archimate-truncated=");
}

function assertContentHeightMatchesViewBox(rendered: RenderedScene): void {
  const match = rendered.svg.match(/viewBox="([^"]+)"/);
  expect(match).toBeTruthy();
  const [, vy, , vh] = match![1]!.split(/\s+/).map(Number) as [number, number, number, number];
  const maxNodeBottom = Math.max(...rendered.scene.nodes.map((n) => n.rect.y + n.rect.height));
  expect(vy + vh - maxNodeBottom).toBeLessThanOrEqual(4);
}

/** Narrow (≤ 480 px) ArchiMate views must restack: the viewBox stays near the
 * target width and the display scale stays readable. */
function assertNarrowRestackFits(rendered: RenderedScene, width: number): void {
  const viewBox = rendered.svg.match(/viewBox="([^"]+)"/);
  expect(viewBox).toBeTruthy();
  const vw = Number(viewBox![1]!.split(/\s+/)[2]);
  expect(vw).toBeLessThanOrEqual(1.2 * width);
  const scale = rendered.svg.match(/data-display-scale="([^"]+)"/);
  expect(scale).toBeTruthy();
  expect(Number(scale![1])).toBeGreaterThanOrEqual(0.8);
}

/**
 * Repro 1: r7-components with entity:api set to anatomy "v2" and the four zone
 * titles lengthened to realistic French labels.
 */
function longZoneTitlesFixture() {
  const document: SemanticDocument = {
    documentId: "document:component-test" as SemanticDocument["documentId"],
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["archimate@2"],
    typeDefinitions: {},
    entities: {
      "entity:poste": {
        id: "entity:poste" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "grouping",
        attributes: {
          name: { kind: "text", value: "Poste client mobile" },
          aspect: { kind: "enum", value: "composite" },
        },
      },
      "entity:nav": {
        id: "entity:nav" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "application-interface",
        attributes: {
          name: { kind: "text", value: "Navigateur" },
          layer: { kind: "enum", value: "application" },
          aspect: { kind: "enum", value: "active" },
        },
      },
      "entity:plateforme": {
        id: "entity:plateforme" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "grouping",
        attributes: {
          name: { kind: "text", value: "Passerelle centrale" },
          aspect: { kind: "enum", value: "composite" },
        },
      },
      "entity:api": {
        id: "entity:api" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "application-component",
        attributes: {
          name: { kind: "text", value: "Passerelle" },
          layer: { kind: "enum", value: "application" },
          aspect: { kind: "enum", value: "active" },
        },
      },
      "entity:auth": {
        id: "entity:auth" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "application-service",
        attributes: {
          name: { kind: "text", value: "Session" },
          layer: { kind: "enum", value: "application" },
          aspect: { kind: "enum", value: "behaviour" },
        },
      },
      "entity:identite": {
        id: "entity:identite" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "grouping",
        attributes: {
          name: { kind: "text", value: "Identité et droits" },
          aspect: { kind: "enum", value: "composite" },
        },
      },
      "entity:donnees": {
        id: "entity:donnees" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "grouping",
        attributes: {
          name: { kind: "text", value: "Stockage durable" },
          aspect: { kind: "enum", value: "composite" },
        },
      },
      "entity:store": {
        id: "entity:store" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "data-object",
        attributes: {
          name: { kind: "text", value: "Dossiers" },
          layer: { kind: "enum", value: "application" },
          aspect: { kind: "enum", value: "passive" },
        },
      },
    },
    relations: {
      "relation:g1": {
        id: "relation:g1" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: "entity:poste" as SemanticDocument["entities"][string]["id"] },
          { role: "child", target: "entity:nav" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:g2": {
        id: "relation:g2" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: "entity:plateforme" as SemanticDocument["entities"][string]["id"] },
          { role: "child", target: "entity:api" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:g3": {
        id: "relation:g3" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: "entity:identite" as SemanticDocument["entities"][string]["id"] },
          { role: "child", target: "entity:auth" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:g4": {
        id: "relation:g4" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: "entity:donnees" as SemanticDocument["entities"][string]["id"] },
          { role: "child", target: "entity:store" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:s1": {
        id: "relation:s1" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "serving",
        endpoints: [
          { role: "source", target: "entity:api" as SemanticDocument["entities"][string]["id"] },
          { role: "target", target: "entity:nav" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:a1": {
        id: "relation:a1" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "access",
        endpoints: [
          { role: "source", target: "entity:api" as SemanticDocument["entities"][string]["id"] },
          { role: "target", target: "entity:store" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:s3": {
        id: "relation:s3" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "serving",
        endpoints: [
          { role: "source", target: "entity:auth" as SemanticDocument["entities"][string]["id"] },
          { role: "target", target: "entity:api" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
    },
    ports: {},
    resources: {},
    extensions: [],
  };

  const entities: SceneLayoutInput["presentation"]["entities"] = {
    [occurrenceRef("e.poste")]: {
      form: "container",
      anatomy: "v2",
      text: { kicker: "Zone", title: "Poste client mobile", subtitle: "Accès utilisateur" },
    },
    [occurrenceRef("e.plateforme")]: {
      form: "container",
      anatomy: "v2",
      text: { kicker: "Zone", title: "Passerelle centrale", subtitle: "Routage des appels" },
    },
    [occurrenceRef("e.identite")]: {
      form: "container",
      anatomy: "v2",
      text: { kicker: "Zone", title: "Identité et droits", subtitle: "Contrôle des sessions" },
    },
    [occurrenceRef("e.donnees")]: {
      form: "container",
      anatomy: "v2",
      text: { kicker: "Zone", title: "Stockage durable", subtitle: "Stockage des dossiers" },
    },
    [occurrenceRef("e.nav")]: {
      form: "card",
      anatomy: "v2",
      icon: "web",
      text: { kicker: "Interface", title: "Navigateur", body: "Lecture" },
    },
    [occurrenceRef("e.api")]: {
      form: "card",
      anatomy: "v2",
      icon: "api",
      text: { kicker: "Composant", title: "Passerelle", body: "Route les appels", footer: "repo: h2a" },
    },
    [occurrenceRef("e.auth")]: {
      form: "card",
      anatomy: "v2",
      icon: "identity",
      text: { kicker: "Service", title: "Session", body: "Jeton" },
    },
    [occurrenceRef("e.store")]: {
      form: "card",
      anatomy: "v2",
      icon: "db",
      text: { kicker: "Données", title: "Dossiers", body: "Fichiers" },
    },
  };

  const hints: DsLayoutHintsV2 = {
    vocabulary: "ds-layout-hints@2",
    mode: "stage-columns",
    grids: {
      root: {
        stage_columns: ["poste", "plateforme", "identite", "donnees"],
        transverse_bands: [
          {
            id: "tier",
            items: [entityRef("poste"), entityRef("plateforme"), entityRef("identite"), entityRef("donnees")],
          },
        ],
        cells: {
          [entityRef("poste")]: { column: "poste" },
          [entityRef("plateforme")]: { column: "plateforme" },
          [entityRef("identite")]: { column: "identite" },
          [entityRef("donnees")]: { column: "donnees" },
        },
      },
    },
  };

  return { document, entities, hints };
}

/**
 * Repro 2: 3 grouping zones in a 3-column stage-columns band where z1 holds
 * two cards (c1, c2) with serving(c1 -> c3) and access(c1 -> c4).
 */
function multiCardZoneFixture() {
  const document: SemanticDocument = {
    documentId: "document:multi-card-zone" as SemanticDocument["documentId"],
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["archimate@2"],
    typeDefinitions: {},
    entities: {
      "entity:z1": {
        id: "entity:z1" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "grouping",
        attributes: {
          name: { kind: "text", value: "Passerelle centrale" },
          aspect: { kind: "enum", value: "composite" },
        },
      },
      "entity:z2": {
        id: "entity:z2" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "grouping",
        attributes: {
          name: { kind: "text", value: "Identité et droits" },
          aspect: { kind: "enum", value: "composite" },
        },
      },
      "entity:z3": {
        id: "entity:z3" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "grouping",
        attributes: {
          name: { kind: "text", value: "Stockage durable" },
          aspect: { kind: "enum", value: "composite" },
        },
      },
      "entity:c1": {
        id: "entity:c1" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "application-component",
        attributes: {
          name: { kind: "text", value: "Component 1" },
          layer: { kind: "enum", value: "application" },
          aspect: { kind: "enum", value: "active" },
        },
      },
      "entity:c2": {
        id: "entity:c2" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "application-service",
        attributes: {
          name: { kind: "text", value: "Service 2" },
          layer: { kind: "enum", value: "application" },
          aspect: { kind: "enum", value: "behaviour" },
        },
      },
      "entity:c3": {
        id: "entity:c3" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "application-interface",
        attributes: {
          name: { kind: "text", value: "Interface 3" },
          layer: { kind: "enum", value: "application" },
          aspect: { kind: "enum", value: "active" },
        },
      },
      "entity:c4": {
        id: "entity:c4" as SemanticDocument["entities"][string]["id"],
        profile: "archimate@2",
        type: "data-object",
        attributes: {
          name: { kind: "text", value: "Data 4" },
          layer: { kind: "enum", value: "application" },
          aspect: { kind: "enum", value: "passive" },
        },
      },
    },
    relations: {
      "relation:g1": {
        id: "relation:g1" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: "entity:z1" as SemanticDocument["entities"][string]["id"] },
          { role: "child", target: "entity:c1" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:g2": {
        id: "relation:g2" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: "entity:z1" as SemanticDocument["entities"][string]["id"] },
          { role: "child", target: "entity:c2" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:g3": {
        id: "relation:g3" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: "entity:z2" as SemanticDocument["entities"][string]["id"] },
          { role: "child", target: "entity:c3" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:g4": {
        id: "relation:g4" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: "entity:z3" as SemanticDocument["entities"][string]["id"] },
          { role: "child", target: "entity:c4" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:s1": {
        id: "relation:s1" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "serving",
        endpoints: [
          { role: "source", target: "entity:c1" as SemanticDocument["entities"][string]["id"] },
          { role: "target", target: "entity:c3" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
      "relation:a1": {
        id: "relation:a1" as SemanticDocument["relations"][string]["id"],
        profile: "archimate@2",
        type: "access",
        endpoints: [
          { role: "source", target: "entity:c1" as SemanticDocument["entities"][string]["id"] },
          { role: "target", target: "entity:c4" as SemanticDocument["entities"][string]["id"] },
        ],
        attributes: {},
      },
    },
    ports: {},
    resources: {},
    extensions: [],
  };

  const entities: SceneLayoutInput["presentation"]["entities"] = {
    [occurrenceRef("e.z1")]: {
      form: "container",
      anatomy: "v2",
      text: { kicker: "Zone", title: "Passerelle centrale", subtitle: "First zone" },
    },
    [occurrenceRef("e.z2")]: {
      form: "container",
      anatomy: "v2",
      text: { kicker: "Zone", title: "Identité et droits", subtitle: "Second zone" },
    },
    [occurrenceRef("e.z3")]: {
      form: "container",
      anatomy: "v2",
      text: { kicker: "Zone", title: "Stockage durable", subtitle: "Third zone" },
    },
    [occurrenceRef("e.c1")]: {
      form: "card",
      anatomy: "v2",
      text: { kicker: "Component", title: "Component 1", body: "Primary" },
    },
    [occurrenceRef("e.c2")]: {
      form: "card",
      anatomy: "v2",
      text: { kicker: "Service", title: "Service 2", body: "Secondary" },
    },
    [occurrenceRef("e.c3")]: {
      form: "card",
      anatomy: "v2",
      text: { kicker: "Interface", title: "Interface 3", body: "Edge" },
    },
    [occurrenceRef("e.c4")]: {
      form: "card",
      anatomy: "v2",
      text: { kicker: "Data", title: "Data 4", body: "Store" },
    },
  };

  const hints: DsLayoutHintsV2 = {
    vocabulary: "ds-layout-hints@2",
    mode: "stage-columns",
    grids: {
      root: {
        stage_columns: ["z1", "z2", "z3"],
        transverse_bands: [{ id: "tier", items: [entityRef("z1"), entityRef("z2"), entityRef("z3")] }],
        cells: {
          [entityRef("z1")]: { column: "z1" },
          [entityRef("z2")]: { column: "z2" },
          [entityRef("z3")]: { column: "z3" },
        },
      },
      [entityRef("z1")]: {
        stage_columns: ["s"],
        transverse_bands: [
          { id: "r1", items: [entityRef("c1")] },
          { id: "r2", items: [entityRef("c2")] },
        ],
        cells: {
          [entityRef("c1")]: { column: "s" },
          [entityRef("c2")]: { column: "s" },
        },
      },
    },
  };

  return { document, entities, hints };
}

describe("archimate@2 v2 routing regressions", () => {
  const widths = [undefined, 1280, 412, 390, 360] as const;

  it.each(widths)(
    "routes long zone titles at width %s without obstruction, spacing conflict, corridor escape, or crossing",
    (width) => {
      const { document, entities, hints } = longZoneTitlesFixture();
      const input = layoutInput(document, entities, hints, width);
      const rendered = renderSceneSvg(input);
      expect(rendered.result.status).toBe("laid-out");
      expect(routingWarnings(rendered.result)).toEqual([]);
      expect(routeCrossings(rendered)).toBe(0);
      expect(toggleHits(rendered)).toEqual([]);
      expect(minViewBoxRouteMargin(rendered)).toBeGreaterThanOrEqual(12);
      assertSingleLineTabsWithoutOverflow(rendered.svg, 4);
      assertContentHeightMatchesViewBox(rendered);
      if (width !== undefined && width <= 480) assertNarrowRestackFits(rendered, width);
      for (const node of rendered.scene.nodes) {
        if (node.kind !== "card") continue;
        expect(node.rect.width).toBe(ARCHIMATE_CARD.width);
        expect(node.rect.height).toBe(ARCHIMATE_CARD.height);
      }
    },
  );

  it.each(widths)(
    "routes a multi-card zone at width %s without obstruction, spacing conflict, corridor escape, or crossing",
    (width) => {
      const { document, entities, hints } = multiCardZoneFixture();
      const input = layoutInput(document, entities, hints, width);
      const rendered = renderSceneSvg(input);
      expect(rendered.result.status).toBe("laid-out");
      expect(routingWarnings(rendered.result)).toEqual([]);
      expect(routeCrossings(rendered)).toBe(0);
      expect(toggleHits(rendered)).toEqual([]);
      expect(minViewBoxRouteMargin(rendered)).toBeGreaterThanOrEqual(12);
      assertSingleLineTabsWithoutOverflow(rendered.svg, 3);
      assertContentHeightMatchesViewBox(rendered);
      if (width !== undefined && width <= 480) assertNarrowRestackFits(rendered, width);
      for (const node of rendered.scene.nodes) {
        if (node.kind !== "card") continue;
        expect(node.rect.width).toBe(ARCHIMATE_CARD.width);
        expect(node.rect.height).toBe(ARCHIMATE_CARD.height);
      }
    },
  );
});
