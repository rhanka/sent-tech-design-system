// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  ARCHIMATE_CATALOGUE,
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  type Entity,
  type Relation,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { ARCHIMATE_SCENE_METRICS } from "@sentropic/diagram-canvas";
import { renderSceneSvg } from "@sentropic/diagram-canvas/diagram-render";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "@sentropic/diagram-canvas/diagramCardModel";
import { DEFAULT_SCENE_TARGET_WIDTH, shippedSceneBindings, shippedSceneRegistry, type SceneOccurrenceRef, type ScenePresentation } from "@sentropic/diagram-canvas/diagramSceneModel";
import { dossierDiagramLayout, drawDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { renderPanel } from "../examples/archimate/panel.mjs";
import { renderDossierDiagramSvg } from "../src/focus-diagrams/diagram-svg.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";
import {
  ARCHIMATE_LIVE_HOSTS,
  extractSerializedArchimateNotation,
  mountArchimateHost,
  type MountedHost,
} from "./support/archimate-host-mount.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "diagram-canvas", "tests", "fixtures", "archimate-sparx");
const FIXTURE_IDS = ["information-structure", "cross-layer-relationships", "organization", "principles"] as const;

const loadFixture = (id: string) =>
  JSON.parse(readFileSync(join(fixtureDir, `${id}.scene.json`), "utf8")) as {
    title: string;
    scene: Record<string, unknown>;
  };

const mounted: MountedHost[] = [];
afterEach(() => {
  for (const instance of mounted.splice(0)) instance.unmount();
  document.body.replaceChildren();
});

function parseStaticSvg(svg: string): DocumentFragment {
  const host = document.createElement("div");
  host.innerHTML = svg;
  const fragment = document.createDocumentFragment();
  while (host.firstChild) fragment.appendChild(host.firstChild);
  return fragment;
}

describe.each(FIXTURE_IDS)("archimate@2 %s: cross-host serialized SVG parity", (id) => {
  it.each(ARCHIMATE_LIVE_HOSTS)("matches the static SVG oracle verbatim in %s", async (host) => {
    const { title, scene } = loadFixture(id);
    const layout = { ...dossierDiagramLayout(readDossierScene(id, scene)), targetWidth: DEFAULT_SCENE_TARGET_WIDTH };
    const staticDom = parseStaticSvg(drawDossierDiagram(id, title, layout, []).svg);
    const expected = extractSerializedArchimateNotation(staticDom, "static");

    const { containers: _containers, legendTitle: _legendTitle, flows, ...props } = layout;
    const live = await mountArchimateHost(host, {
      ...props,
      ...(flows === undefined ? {} : { flows }),
      label: title,
    });
    mounted.push(live);

    const actual = extractSerializedArchimateNotation(live.target, "live");

    // Non-empty expected collections wherever the fixture contains those elements.
    expect(Object.keys(expected.nodes).length).toBeGreaterThan(0);
    if (id !== "organization") {
      expect(Object.keys(expected.shafts).length).toBeGreaterThan(0);
      expect(expected.heads.length).toBeGreaterThan(0);
    }

    // Exact canonicalized notation parity: cards/zones, shafts, and ordered head layer.
    expect(actual.nodes).toEqual(expected.nodes);
    expect(actual.shafts).toEqual(expected.shafts);
    expect(actual.heads).toEqual(expected.heads);
    expect(actual.tabs).toEqual(expected.tabs);

    // Every ArchiMate node placement matches static coordinates.
    for (const [occurrence, expectedRect] of Object.entries(expected.placements)) {
      const actualRect = actual.placements[occurrence];
      expect(actualRect, `${host} placement for ${occurrence}`).toBeDefined();
      expect(actualRect!.x).toBe(expectedRect.x);
      expect(actualRect!.y).toBe(expectedRect.y);
    }

    // No generic card, generic diagram icon, or generic edge/head overlays for ArchiMate elements.
    expect(live.target.querySelectorAll(".st-diagramCard, .st-diagramZone, [data-diagram-icon]").length).toBe(0);
    expect(live.target.querySelectorAll("[data-scene-edge]:not([data-archimate-relation])").length).toBe(0);
    expect(live.target.querySelectorAll('[data-connector-part="head"]').length).toBe(0);

    // Every painted ArchiMate element lives in the real SVG namespace.
    const SVG_NS = "http://www.w3.org/2000/svg";
    for (const el of live.target.querySelectorAll("[data-archimate-type], [data-archimate-relation], [data-archimate-head]")) {
      expect(el.namespaceURI).toBe(SVG_NS);
    }
  });
});

const ARCHIMATE_ROW = new Map(ARCHIMATE_CATALOGUE.map((row) => [row.id, row]));

function archiEntity(
  id: string,
  type: string,
  name: string,
  extra: Record<string, { kind: "text"; value: string } | { kind: "enum"; value: string }> = {},
): Entity {
  const row = ARCHIMATE_ROW.get(type);
  return {
    id: `entity:${id}` as Entity["id"],
    profile: "archimate@2",
    type,
    attributes: {
      ...(type === "junction" ? {} : { name: { kind: "text", value: name } }),
      ...(row !== undefined && row.layer !== "none" ? { layer: { kind: "enum", value: row.layer } } : {}),
      ...(row !== undefined ? { aspect: { kind: "enum", value: row.aspect } } : {}),
      ...extra,
    },
  } as Entity;
}

function archiRel(
  id: string,
  type: string,
  source: string,
  target: string,
  extra: Record<string, { kind: "text"; value: string } | { kind: "enum"; value: string } | { kind: "boolean"; value: boolean }> = {},
): Relation {
  const isContainment = type === "groupingContainment";
  return {
    id: `relation:${id}` as Relation["id"],
    profile: "archimate@2",
    type,
    endpoints: [
      { role: isContainment ? "parent" : "source", target: `entity:${source}` as Entity["id"] },
      { role: isContainment ? "child" : "target", target: `entity:${target}` as Entity["id"] },
    ],
    attributes: extra,
  } as Relation;
}

function focusedDocument(
  id: string,
  entities: readonly Entity[],
  relations: readonly Relation[],
  profileRefs: readonly string[] = ["archimate@2"],
): SemanticDocument {
  return {
    documentId: `document:${id}` as SemanticDocument["documentId"],
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 0,
    profileRefs: [...profileRefs] as SemanticDocument["profileRefs"],
    typeDefinitions: {},
    entities: Object.fromEntries(entities.map((e) => [e.id, e])),
    relations: Object.fromEntries(relations.map((r) => [r.id, r])),
    ports: {},
    resources: {},
    extensions: [],
  };
}

const SHARED_MEASURE_LINES = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));

describe("archimate@2 focused notation parity (silhouettes, junctions, relations, fans, text, tabs, collapsed, mixed)", () => {
  it.each(ARCHIMATE_LIVE_HOSTS)("renders every supported silhouette and both junction operators identically in %s", async (host) => {
    const doc = focusedDocument("silhouettes", [
      archiEntity("sq", "application-component", "Square"),
      archiEntity("rd", "application-service", "Rounded"),
      archiEntity("ch", "principle", "Chamfered"),
      archiEntity("tb", "data-object", "Top Band"),
      archiEntity("db", "contract", "Double Band"),
      archiEntity("sb", "product", "Split Band"),
      archiEntity("wv1", "representation", "Wave Band"),
      archiEntity("wv2", "deliverable", "Wave Plain"),
      archiEntity("dg", "artifact", "Dogear"),
      archiEntity("b3", "device", "Box 3D"),
      archiEntity("jand", "junction", "AND", { operator: { kind: "enum", value: "and" } }),
      archiEntity("jor", "junction", "OR", { operator: { kind: "enum", value: "or" } }),
    ], [
      archiRel("r1", "serving", "sq", "jand"),
      archiRel("r2", "serving", "jand", "rd"),
      archiRel("r3", "influence", "rd", "jor"),
      archiRel("r4", "influence", "jor", "ch"),
    ]);
    const presentation: ScenePresentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      entities: Object.fromEntries(
        Object.values(doc.entities).map((entity) => [
          entity.id.replace(/^entity:/, "occurrence:e."),
          {
            form: "card" as const,
            anatomy: "v2" as const,
            text: { title: entity.attributes["name"]?.kind === "text" ? entity.attributes["name"].value : entity.type },
          },
        ]),
      ),
      legends: {},
      categoryTokens: [],
    };
    const staticDom = parseStaticSvg(renderSceneSvg({
      document: doc,
      presentation,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      metrics: ARCHIMATE_SCENE_METRICS,
      measureLines: SHARED_MEASURE_LINES,
      collapsed: [],
      targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
    }).svg);
    const expected = extractSerializedArchimateNotation(staticDom, "static");

    const live = await mountArchimateHost(host, {
      document: doc,
      presentation,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      metrics: ARCHIMATE_SCENE_METRICS,
      measureLines: SHARED_MEASURE_LINES,
      targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
    });
    mounted.push(live);

    const actual = extractSerializedArchimateNotation(live.target, "live");
    expect(Object.keys(expected.nodes)).toHaveLength(12);
    expect(actual.nodes).toEqual(expected.nodes);
    expect(actual.shafts).toEqual(expected.shafts);
    expect(actual.heads).toEqual(expected.heads);
    const shapes = new Set([...live.target.querySelectorAll("[data-archimate-shape]")].map((e) => e.getAttribute("data-archimate-shape")));
    for (const shape of ["rect-square", "rect-rounded", "rect-chamfered", "rect-top-band", "rect-double-band", "rect-split-band", "rect-wave", "rect-dogear", "box-3d", "circle-junction"]) {
      expect(shapes.has(shape), shape).toBe(true);
    }
    const operators = [...live.target.querySelectorAll("[data-archimate-operator]")].map((e) => e.getAttribute("data-archimate-operator")).sort();
    expect(operators).toEqual(["and", "or"]);
  });

  it.each(ARCHIMATE_LIVE_HOSTS)("renders every relation style, shared-source/target fans, and two-headed relations identically in %s", async (host) => {
    const doc = focusedDocument("relations-and-fans", [
      archiEntity("hub1", "application-component", "Hub Comp"),
      archiEntity("leaf1", "application-component", "Leaf 1"),
      archiEntity("leaf2", "application-component", "Leaf 2"),
      archiEntity("agg1", "business-actor", "Agg Parent"),
      archiEntity("agg2", "business-actor", "Agg Child A"),
      archiEntity("agg3", "business-actor", "Agg Child B"),
      archiEntity("specBase", "business-object", "Base Object"),
      archiEntity("specA", "business-object", "Sub A"),
      archiEntity("specB", "business-object", "Sub B"),
      archiEntity("proc", "business-process", "Process"),
      archiEntity("svc", "business-service", "Service"),
      archiEntity("data", "data-object", "Data"),
      archiEntity("goal", "goal", "Goal"),
    ], [
      // Shared-source composition fan (2 members -> 1 deduplicated head)
      archiRel("comp1", "composition", "hub1", "leaf1"),
      archiRel("comp2", "composition", "hub1", "leaf2"),
      // Shared-source aggregation fan (2 members -> 1 deduplicated head)
      archiRel("agg1", "aggregation", "agg1", "agg2"),
      archiRel("agg2", "aggregation", "agg1", "agg3"),
      // Shared-target specialization fan (2 members -> 1 deduplicated head)
      archiRel("spec1", "specialization", "specA", "specBase"),
      archiRel("spec2", "specialization", "specB", "specBase"),
      // Two-headed relations: assignment + read-write access
      archiRel("asgn", "assignment", "agg1", "proc"),
      archiRel("accrw", "access", "proc", "data", { accessMode: { kind: "enum", value: "read-write" } }),
      archiRel("accr", "access", "hub1", "data", { accessMode: { kind: "enum", value: "read" } }),
      archiRel("accw", "access", "leaf1", "data", { accessMode: { kind: "enum", value: "write" } }),
      archiRel("accu", "access", "leaf2", "data", { accessMode: { kind: "enum", value: "unspecified" } }),
      // Remaining relation styles
      archiRel("real", "realization", "proc", "svc"),
      archiRel("serv", "serving", "svc", "agg2"),
      archiRel("infl", "influence", "svc", "goal"),
      archiRel("trig", "triggering", "proc", "leaf1"),
      archiRel("flow", "flow", "leaf1", "leaf2"),
      archiRel("assoc", "association", "goal", "specBase"),
      archiRel("assocDir", "association", "goal", "specA", { directed: { kind: "boolean", value: true } }),
    ]);
    const presentation: ScenePresentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      entities: Object.fromEntries(
        Object.values(doc.entities).map((entity) => [
          entity.id.replace(/^entity:/, "occurrence:e."),
          {
            form: "card" as const,
            anatomy: "v2" as const,
            text: { title: entity.attributes["name"]?.kind === "text" ? entity.attributes["name"].value : entity.type },
          },
        ]),
      ),
      legends: {},
      categoryTokens: [],
    };
    const staticDom = parseStaticSvg(renderSceneSvg({
      document: doc,
      presentation,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      metrics: ARCHIMATE_SCENE_METRICS,
      measureLines: SHARED_MEASURE_LINES,
      collapsed: [],
      targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
    }).svg);
    const expected = extractSerializedArchimateNotation(staticDom, "static");

    const live = await mountArchimateHost(host, {
      document: doc,
      presentation,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      metrics: ARCHIMATE_SCENE_METRICS,
      measureLines: SHARED_MEASURE_LINES,
      targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
    });
    mounted.push(live);

    const actual = extractSerializedArchimateNotation(live.target, "live");
    expect(Object.keys(expected.nodes)).toHaveLength(13);
    expect(Object.keys(expected.shafts)).toHaveLength(18);
    expect(actual.nodes).toEqual(expected.nodes);
    expect(actual.shafts).toEqual(expected.shafts);
    expect(actual.heads).toEqual(expected.heads);
    // Shared fans deduplicate their heads: 1 composition head, 1 aggregation head, 1 specialization head.
    expect(live.target.querySelectorAll('[data-archimate-head-relation="composition"]')).toHaveLength(1);
    expect(live.target.querySelectorAll('[data-archimate-head-relation="aggregation"]')).toHaveLength(1);
    expect(live.target.querySelectorAll('[data-archimate-head-relation="specialization"]')).toHaveLength(1);
    // Directed association emits a half-arrow head.
    expect(live.target.querySelectorAll('[data-archimate-head="half"]')).toHaveLength(1);
    // Single head layer in the live host.
    expect(live.target.querySelectorAll("[data-archimate-live-heads]")).toHaveLength(1);
  });

  it.each(ARCHIMATE_LIVE_HOSTS)("renders wrapped descriptions, truncated titles, one-line/two-line tabs, and collapsed zones identically in %s", async (host) => {
    const doc = focusedDocument("text-tabs-collapsed", [
      archiEntity("z1", "grouping", "Short Tab"),
      archiEntity("z2", "grouping", "Long Multi-Word Grouping Title Spanning Two Lines"),
      archiEntity("z3", "grouping", "Initially Collapsed Zone"),
      archiEntity("c1", "application-component", "Wrapped Card"),
      archiEntity("c2", "application-component", "Extremely Long Title That Exceeds Available Box Width And Triggers Ellipsis Truncation Inside The Card"),
      archiEntity("c3", "application-component", "Hidden Child"),
    ], [
      archiRel("k1", "groupingContainment", "z1", "c1"),
      archiRel("k2", "groupingContainment", "z2", "c2"),
      archiRel("k3", "groupingContainment", "z3", "c3"),
    ]);
    const presentation: ScenePresentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      entities: {
        "occurrence:e.z1": { form: "container", anatomy: "v2", text: { kicker: "GROUPING", title: "Short Tab" } },
        "occurrence:e.z2": { form: "container", anatomy: "v2", text: { kicker: "GROUPING", title: "Long Multi-Word Grouping Title Spanning Two Lines" } },
        "occurrence:e.z3": { form: "container", anatomy: "v2", text: { kicker: "GROUPING", title: "Initially Collapsed Zone" } },
        "occurrence:e.c1": {
          form: "card",
          anatomy: "v2",
          text: {
            kicker: "APPLICATION COMPONENT",
            title: "Wrapped Card",
            body: "Detailed multi-line description that wraps cleanly across lines inside the card.",
          },
        },
        "occurrence:e.c2": {
          form: "card",
          anatomy: "v2",
          text: {
            kicker: "APPLICATION COMPONENT",
            title: "Extremely Long Title That Exceeds Available Box Width And Triggers Ellipsis Truncation Inside The Card",
          },
        },
        "occurrence:e.c3": { form: "card", anatomy: "v2", text: { kicker: "APPLICATION COMPONENT", title: "Hidden Child" } },
      },
      legends: {},
      categoryTokens: [],
    };
    const collapsed = ["occurrence:e.z3"] as unknown as readonly SceneOccurrenceRef[];
    const staticDom = parseStaticSvg(renderSceneSvg({
      document: doc,
      presentation,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      measureLines: SHARED_MEASURE_LINES,
      collapsed,
      targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
    }).svg);
    const expected = extractSerializedArchimateNotation(staticDom, "static");

    const live = await mountArchimateHost(host, {
      document: doc,
      presentation,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      measureLines: SHARED_MEASURE_LINES,
      collapsed,
      targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
    });
    mounted.push(live);

    const actual = extractSerializedArchimateNotation(live.target, "live");
    expect(actual.nodes).toEqual(expected.nodes);
    expect(actual.tabs).toEqual(expected.tabs);
    // Verify we actually exercised: descriptions, truncation, 54px tab, 76px two-line tab, and collapsed zone!
    expect(live.target.querySelectorAll('[data-archimate-role="body"]').length).toBeGreaterThan(0);
    expect(live.target.querySelectorAll("[data-archimate-truncated]").length).toBeGreaterThan(0);
    const tabHeights = new Set(Object.values(actual.tabs).map((t) => Number(t.split("x")[1])));
    expect(tabHeights.has(54)).toBe(true);
    // The two-line grouping tab is 76 (was 66): the two title lines paint at the 26 bold font
    // line height (28) so line 2 clears the tab's bottom border; the tab intentionally exceeds
    // the 72 zone padding and the scene engine grows the header floor past it.
    expect(tabHeights.has(76)).toBe(true);
    expect(live.target.querySelectorAll('[data-archimate-zone="collapsed"]')).toHaveLength(1);
    const zone = '[data-scene-occurrence="occurrence:e.z3"]';
    const plus = live.target.querySelector(zone + " button.st-iconButton--ghost .lucide-plus")!;
    const glyph = staticDom.querySelector(zone + ' [data-toggle][data-collapsed="true"]')!;
    for (const control of [plus, glyph]) {
      expect([...control.querySelectorAll("path")].map(path => path.getAttribute("d"))).toEqual(["M5 12h14", "M12 5v14"]);
    }
    expect(live.target.querySelector('[data-scene-occurrence="occurrence:e.c3"]')).toBeNull();
  });

  it.each(ARCHIMATE_LIVE_HOSTS)("supports mixed-profile documents (Sparx node + generic card in one scene) identically in %s", async (host) => {
    const doc = focusedDocument("mixed-profile", [
      archiEntity("app", "application-component", "Sparx Component"),
      {
        id: "entity:gen" as Entity["id"],
        profile: "generic@2",
        type: "node",
        attributes: { name: { kind: "text", value: "Generic Service" } },
      } as Entity,
    ], [], ["archimate@2", "generic@2"]);
    const presentation: ScenePresentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      entities: {
        "occurrence:e.app": { form: "card", anatomy: "v2", text: { kicker: "APPLICATION COMPONENT", title: "Sparx Component" } },
        "occurrence:e.gen": { form: "card", anatomy: "v2", text: { title: "Generic Service", body: "Non-ArchiMate card" } },
      },
      legends: {},
      categoryTokens: [],
    };
    const staticDom = parseStaticSvg(renderSceneSvg({
      document: doc,
      presentation,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      measureLines: SHARED_MEASURE_LINES,
      collapsed: [],
      targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
    }).svg);
    const expected = extractSerializedArchimateNotation(staticDom, "static");

    const live = await mountArchimateHost(host, {
      document: doc,
      presentation,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      measureLines: SHARED_MEASURE_LINES,
      targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
    });
    mounted.push(live);

    const actual = extractSerializedArchimateNotation(live.target, "live");
    expect(Object.keys(expected.nodes)).toEqual(["occurrence:e.app"]);
    expect(actual.nodes).toEqual(expected.nodes);
    // Generic node still renders as a generic DiagramCard, while ArchiMate node renders as Sparx.
    expect(live.target.querySelectorAll('[data-scene-occurrence="occurrence:e.gen"] .st-diagramCard')).toHaveLength(1);
    expect(live.target.querySelectorAll('[data-scene-occurrence="occurrence:e.app"] .st-diagramCard')).toHaveLength(0);
  });
});

it("shows VP-23 once per reader state without an enlarged capability block below it", async () => {
  const { views } = await import("../examples/archimate/loan.mjs");
  const view = views.find(v => v.number === 23)!;
  const reader = document.createElement("div");
  reader.innerHTML = renderPanel(view, renderDossierDiagramSvg(view));
  expect(reader.querySelectorAll("figure")).toHaveLength(1);
  expect(reader.querySelectorAll("svg")).toHaveLength(4);
  for (const size of ["wide", "narrow"]) {
    const sheets = reader.querySelectorAll("#vp-23 .pan > ." + size + ".expanded > svg");
    expect(sheets).toHaveLength(1);
    expect(sheets[0]!.querySelectorAll('[data-archimate-type="capability"]')).toHaveLength(25);
    expect(reader.querySelectorAll("#vp-23 .pan > ." + size + ".folded > svg")).toHaveLength(1);
  }
});

async function pilotExport(number: number, targetWidth: number) {
  const { views } = await import("../examples/archimate/loan.mjs");
  const { id, title, scene } = views.find(v => v.number === number)!;
  const layout = { ...dossierDiagramLayout(readDossierScene(id, scene)), targetWidth };
  const drawing = drawDossierDiagram(id, title, layout, []);
  const exported = parseStaticSvg(drawing.svg);
  const expected = extractSerializedArchimateNotation(exported, "static");
  const { containers: _containers, ...props } = layout;
  return { layout, drawing, exported, expected, props: { ...props, label: title } };
}

// The two live hosts compare against the same independently rendered SVG.
const pilotSizes = [
  ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 22, 23, 38, 39, 40, 58].map(number => ({ number, targetWidth: 390 })),
  ...[9, 23, 39, 40, 58].map(number => ({ number, targetWidth: 1440 })),
];
describe.each(pilotSizes)("equipment loan VP $number at $targetWidth", ({ number, targetWidth }) => {
  let reference: Awaited<ReturnType<typeof pilotExport>>;
  beforeAll(async () => { reference = await pilotExport(number, targetWidth); });

  it.each(["svelte", "vue"] as const)("matches the static export in %s", async host => {
    const { layout, drawing, exported, expected, props } = reference;
    const live = await mountArchimateHost(host, props);
    mounted.push(live);
    const actual = extractSerializedArchimateNotation(live.target, "live");
    expect(actual.nodes).toEqual(expected.nodes);
    expect(actual.shafts).toEqual(expected.shafts);
    expect(actual.heads).toEqual(expected.heads);
    expect(actual.placements).toEqual(Object.fromEntries(drawing.scene.nodes.map(node => [node.occurrence, node.rect])));
    // Parcours (39), nested assessments (9), Inventaire (58) and Prêt (23)
    // share the same centred header. Front-stage (40) has a grouping tab.
    const zones = drawing.scene.nodes.filter(n => n.kind === "zone");
    if (targetWidth === 1440) {
      const types = zones.map(node => layout.document.entities[node.entity]!.type);
      if (number === 40 || number === 23) expect(types).toContain("grouping");
      if (number !== 40) expect(types.some(type => type !== "grouping")).toBe(true);
    }
    for (const node of zones) {
      const grouping = layout.document.entities[node.entity]!.type === "grouping";
      const selector = '[data-scene-occurrence="' + node.occurrence + '"]';
      const button = live.target.querySelector<HTMLButtonElement>(selector + " button.st-iconButton--sm.st-iconButton--ghost")!;
      expect(button.querySelector(".lucide-minus"), node.occurrence).not.toBeNull();
      expect(button.style[grouping ? "right" : "left"], node.occurrence).toBe("8px");
      const glyph = exported.querySelector(selector + " [data-toggle]")!;
      for (const control of [button, glyph]) {
        expect([...control.querySelectorAll("path")].map(path => path.getAttribute("d")), node.occurrence).toEqual(["M5 12h14"]);
      }
      expect(glyph.getAttribute("transform"), node.occurrence).toBe("translate(" + (grouping ? node.rect.width - 40 : 8) + " 8)");
      if (!grouping) for (const root of [live.target, exported]) {
        const title = root.querySelector(selector + ' [data-archimate-role="title"]')!;
        expect(title.getAttribute("text-anchor"), node.occurrence).toBe("middle");
        expect(Number(title.getAttribute("x")), node.occurrence).toBeCloseTo(node.rect.width / 2, 1);
      }
    }
    const captions = (root: ParentNode) => [...root.querySelectorAll("[data-scene-label]")].map(label => {
      const position = label instanceof HTMLElement ? [parseFloat(label.style.left), parseFloat(label.style.top)]
        : label.getAttribute("transform")!.slice(10, -1).split(" ").map(Number);
      return [label.getAttribute("data-scene-label"), label.textContent?.trim(), ...position.map(n => n.toFixed(3))];
    });
    expect(captions(live.target)).toEqual(captions(exported));
  });
});
