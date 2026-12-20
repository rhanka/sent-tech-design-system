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

import { ARCHIMATE_SCENE_METRICS } from "../../src/layout/archimateGeometry.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import {
  layoutScene,
  shippedSceneBindings,
  shippedSceneRegistry,
  type SceneLayoutInput,
} from "../../src/presentation/diagramSceneModel.js";

const measure = sceneCardMeasure(defaultCardMeasure);
const measureLines = cardLineMeasurer(measure);

function layoutArchimateV2(
  document: SemanticDocument,
  entities: SceneLayoutInput["presentation"]["entities"],
  hintsV2: DsLayoutHintsV2,
  targetWidth?: number,
) {
  const input: SceneLayoutInput = {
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
  return layoutScene(input);
}

function blockingWarnings(result: ReturnType<typeof layoutScene>) {
  if (result.status !== "laid-out") return [];
  return result.warnings.filter(
    (w) => w.code === "route-obstructed" || w.code === "route-spacing-conflict",
  );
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
  it("routes long zone titles without route-obstructed or route-spacing-conflict", () => {
    const { document, entities, hints } = longZoneTitlesFixture();
    const result = layoutArchimateV2(document, entities, hints);
    expect(result.status).toBe("laid-out");
    expect(blockingWarnings(result)).toEqual([]);
  });

  it("routes long zone titles at phone width (390) without route-obstructed or route-spacing-conflict", () => {
    const { document, entities, hints } = longZoneTitlesFixture();
    const result = layoutArchimateV2(document, entities, hints, 390);
    expect(result.status).toBe("laid-out");
    expect(blockingWarnings(result)).toEqual([]);
  });

  it("routes a multi-card zone without route-obstructed or route-spacing-conflict", () => {
    const { document, entities, hints } = multiCardZoneFixture();
    const result = layoutArchimateV2(document, entities, hints);
    expect(result.status).toBe("laid-out");
    expect(blockingWarnings(result)).toEqual([]);
  });

  it("routes a multi-card zone at phone width (390) without route-obstructed or route-spacing-conflict", () => {
    const { document, entities, hints } = multiCardZoneFixture();
    const result = layoutArchimateV2(document, entities, hints, 390);
    expect(result.status).toBe("laid-out");
    expect(blockingWarnings(result)).toEqual([]);
  });
});
