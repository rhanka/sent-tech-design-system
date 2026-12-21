/**
 * PR #518 owner rule: the WIDE archimate@2 view must stay byte-identical to
 * origin/main. `wide-routes-parity.test.ts` pins only generic@2 fixtures
 * (r7/mujoco), which cannot see ArchiMate zone widths — this test pins the
 * wide GEOMETRY (zone rects, card rects, edge polylines, viewBox) of the two
 * archimate@2 fixtures of `diagram-canvas/tests/layout/archimateV2Routing.test.ts`
 * against a baseline captured verbatim from a clean origin/main (46814387c)
 * diagram-canvas build with `defaultCardMeasure`.
 *
 * The phone restack (targetWidth <= 480) is intentionally NOT pinned here:
 * it is the view this PR changes.
 */
import { describe, expect, it } from "vitest";
import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entityRef,
  lowerLayoutHintsV2,
  occurrenceRef,
  type DsLayoutHintsV2,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { renderSceneSvg } from "@sentropic/diagram-canvas/diagram-render";
import {
  shippedSceneBindings,
  shippedSceneRegistry,
  type SceneLayoutInput,
} from "@sentropic/diagram-canvas/diagramSceneModel";
import { cardLineMeasurer, defaultCardMeasure } from "@sentropic/diagram-canvas/diagramCardModel";
import { ARCHIMATE_SCENE_METRICS } from "@sentropic/diagram-canvas/diagram-render";

const measureLines = cardLineMeasurer(defaultCardMeasure);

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
// Captured verbatim from a clean origin/main (46814387c) diagram-canvas build,
// invoked exactly like this test: lowerLayoutHintsV2(hints) +
// cardLineMeasurer(defaultCardMeasure) (the measurer wide-routes-parity uses).
// Pins zone rects, card rects, edge polylines and the viewBox of the archimate@2
// fixtures of diagram-canvas/tests/layout/archimateV2Routing.test.ts at wide
// target widths: the owner rule for PR #518 is that the wide view stays
// byte-identical to origin/main.
const ORIGIN_MAIN_WIDE_GEOMETRY = {
  "archi-long-titles@auto": {
    viewBox: "-2 -2 1491 252.25",
    zones: {
      "entity:donnees": { x: 1179, y: 0, width: 308, height: 248.25 },
      "entity:identite": { x: 799, y: 0, width: 308, height: 248.25 },
      "entity:plateforme": { x: 398, y: 0, width: 329, height: 248.25 },
      "entity:poste": { x: 0, y: 0, width: 326, height: 248.25 },
    },
    cards: {
      "entity:api": { x: 432.5, y: 72, width: 260, height: 146.25 },
      "entity:auth": { x: 823, y: 72, width: 260, height: 146.25 },
      "entity:nav": { x: 33, y: 72, width: 260, height: 146.25 },
      "entity:store": { x: 1203, y: 72, width: 260, height: 146.25 },
    },
    edges: {
      "occurrence:r.a1": [{ x: 562.5, y: 218.25 }, { x: 562.5, y: 233.25 }, { x: 1333, y: 233.25 }, { x: 1333, y: 218.25 }],
      "occurrence:r.s1": [{ x: 432.5, y: 145.125 }, { x: 293, y: 145.125 }],
      "occurrence:r.s3": [{ x: 823, y: 145.125 }, { x: 692.5, y: 145.125 }],
    },
  },
  "archi-long-titles@1280": {
    viewBox: "-2 -2 1491 252.25",
    zones: {
      "entity:donnees": { x: 1179, y: 0, width: 308, height: 248.25 },
      "entity:identite": { x: 799, y: 0, width: 308, height: 248.25 },
      "entity:plateforme": { x: 398, y: 0, width: 329, height: 248.25 },
      "entity:poste": { x: 0, y: 0, width: 326, height: 248.25 },
    },
    cards: {
      "entity:api": { x: 432.5, y: 72, width: 260, height: 146.25 },
      "entity:auth": { x: 823, y: 72, width: 260, height: 146.25 },
      "entity:nav": { x: 33, y: 72, width: 260, height: 146.25 },
      "entity:store": { x: 1203, y: 72, width: 260, height: 146.25 },
    },
    edges: {
      "occurrence:r.a1": [{ x: 562.5, y: 218.25 }, { x: 562.5, y: 233.25 }, { x: 1333, y: 233.25 }, { x: 1333, y: 218.25 }],
      "occurrence:r.s1": [{ x: 432.5, y: 145.125 }, { x: 293, y: 145.125 }],
      "occurrence:r.s3": [{ x: 823, y: 145.125 }, { x: 692.5, y: 145.125 }],
    },
  },
  "archi-long-titles@1440": {
    viewBox: "-2 -2 1491 252.25",
    zones: {
      "entity:donnees": { x: 1179, y: 0, width: 308, height: 248.25 },
      "entity:identite": { x: 799, y: 0, width: 308, height: 248.25 },
      "entity:plateforme": { x: 398, y: 0, width: 329, height: 248.25 },
      "entity:poste": { x: 0, y: 0, width: 326, height: 248.25 },
    },
    cards: {
      "entity:api": { x: 432.5, y: 72, width: 260, height: 146.25 },
      "entity:auth": { x: 823, y: 72, width: 260, height: 146.25 },
      "entity:nav": { x: 33, y: 72, width: 260, height: 146.25 },
      "entity:store": { x: 1203, y: 72, width: 260, height: 146.25 },
    },
    edges: {
      "occurrence:r.a1": [{ x: 562.5, y: 218.25 }, { x: 562.5, y: 233.25 }, { x: 1333, y: 233.25 }, { x: 1333, y: 218.25 }],
      "occurrence:r.s1": [{ x: 432.5, y: 145.125 }, { x: 293, y: 145.125 }],
      "occurrence:r.s3": [{ x: 823, y: 145.125 }, { x: 692.5, y: 145.125 }],
    },
  },
  "archi-multi-card@auto": {
    viewBox: "-2 -2 1093 464.5",
    zones: {
      "entity:z1": { x: 0, y: 0, width: 329, height: 460.5 },
      "entity:z2": { x: 401, y: 0, width: 308, height: 460.5 },
      "entity:z3": { x: 781, y: 0, width: 308, height: 460.5 },
    },
    cards: {
      "entity:c1": { x: 34.5, y: 72, width: 260, height: 146.25 },
      "entity:c2": { x: 34.5, y: 290.25, width: 260, height: 146.25 },
      "entity:c3": { x: 425, y: 72, width: 260, height: 146.25 },
      "entity:c4": { x: 805, y: 72, width: 260, height: 146.25 },
    },
    edges: {
      "occurrence:r.a1": [{ x: 164.5, y: 218.25 }, { x: 164.5, y: 233.25 }, { x: 935, y: 233.25 }, { x: 935, y: 218.25 }],
      "occurrence:r.s1": [{ x: 294.5, y: 145.125 }, { x: 425, y: 145.125 }],
    },
  },
  "archi-multi-card@1280": {
    viewBox: "-2 -2 1093 464.5",
    zones: {
      "entity:z1": { x: 0, y: 0, width: 329, height: 460.5 },
      "entity:z2": { x: 401, y: 0, width: 308, height: 460.5 },
      "entity:z3": { x: 781, y: 0, width: 308, height: 460.5 },
    },
    cards: {
      "entity:c1": { x: 34.5, y: 72, width: 260, height: 146.25 },
      "entity:c2": { x: 34.5, y: 290.25, width: 260, height: 146.25 },
      "entity:c3": { x: 425, y: 72, width: 260, height: 146.25 },
      "entity:c4": { x: 805, y: 72, width: 260, height: 146.25 },
    },
    edges: {
      "occurrence:r.a1": [{ x: 164.5, y: 218.25 }, { x: 164.5, y: 233.25 }, { x: 935, y: 233.25 }, { x: 935, y: 218.25 }],
      "occurrence:r.s1": [{ x: 294.5, y: 145.125 }, { x: 425, y: 145.125 }],
    },
  },
  "archi-multi-card@1440": {
    viewBox: "-2 -2 1093 464.5",
    zones: {
      "entity:z1": { x: 0, y: 0, width: 329, height: 460.5 },
      "entity:z2": { x: 401, y: 0, width: 308, height: 460.5 },
      "entity:z3": { x: 781, y: 0, width: 308, height: 460.5 },
    },
    cards: {
      "entity:c1": { x: 34.5, y: 72, width: 260, height: 146.25 },
      "entity:c2": { x: 34.5, y: 290.25, width: 260, height: 146.25 },
      "entity:c3": { x: 425, y: 72, width: 260, height: 146.25 },
      "entity:c4": { x: 805, y: 72, width: 260, height: 146.25 },
    },
    edges: {
      "occurrence:r.a1": [{ x: 164.5, y: 218.25 }, { x: 164.5, y: 233.25 }, { x: 935, y: 233.25 }, { x: 935, y: 218.25 }],
      "occurrence:r.s1": [{ x: 294.5, y: 145.125 }, { x: 425, y: 145.125 }],
    },
  },
} as const;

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

type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

function geometryOf(rendered: ReturnType<typeof renderSceneSvg>) {
  const zones: Record<string, Rect> = {};
  const cards: Record<string, Rect> = {};
  for (const node of rendered.scene.nodes) {
    const rect = { x: node.rect.x, y: node.rect.y, width: node.rect.width, height: node.rect.height };
    if (node.kind === "zone") zones[node.entity] = rect;
    else cards[node.entity] = rect;
  }
  const edges: Record<string, readonly { readonly x: number; readonly y: number }[]> = {};
  for (const edge of rendered.scene.edges) edges[edge.occurrence] = edge.points;
  const viewBox = rendered.svg.match(/viewBox="([^"]+)"/)?.[1];
  return { viewBox, zones, cards, edges };
}

describe("archimate@2 wide geometry parity vs origin/main (PR #518 owner rule)", () => {
  const fixtures = [
    ["archi-long-titles", longZoneTitlesFixture],
    ["archi-multi-card", multiCardZoneFixture],
  ] as const;
  const widths = [undefined, 1280, 1440] as const;

  for (const [name, fixture] of fixtures) {
    for (const width of widths) {
      it(`${name}@${width ?? "auto"} wide zone rects, card rects, routes and viewBox match origin/main`, () => {
        const { document, entities, hints } = fixture();
        const rendered = renderSceneSvg(layoutInput(document, entities, hints, width));
        expect(rendered.result.status).toBe("laid-out");
        // The wide view must not carry any phone-restack flag.
        expect(rendered.result.status === "laid-out" && rendered.result.fit.archimatePhone).toBeUndefined();
        expect(rendered.result.status === "laid-out" && rendered.result.fit.stackedArchimatePhone).toBeUndefined();
        const key = `${name}@${width ?? "auto"}` as keyof typeof ORIGIN_MAIN_WIDE_GEOMETRY;
        const expected = ORIGIN_MAIN_WIDE_GEOMETRY[key];
        const actual = geometryOf(rendered);
        expect(actual.viewBox).toBe(expected.viewBox);
        expect(actual.zones).toEqual(expected.zones);
        expect(actual.cards).toEqual(expected.cards);
        expect(actual.edges).toEqual(expected.edges);
      });
    }
  }
});
