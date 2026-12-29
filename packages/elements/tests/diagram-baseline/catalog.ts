/**
 * Every scene the one-card refactor must not change, in one browser-safe list.
 *
 * The scenes are the fixtures the repository already validates: the r7 contract, the
 * first-paint harness, the dossier fixtures, the ArchiMate view sheets and the notation
 * coverage scenes, plus one or two scenes of each other family that shares the same hosts.
 */
import {
  ARCHIMATE_CATALOGUE,
  ARCHIMATE_RELATIONSHIP_IDS,
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  convertEngramErdScene,
  type EngramErdScene,
} from "@sentropic/diagram-core";
import { renderSceneSvg } from "@sentropic/diagram-canvas/diagram-render";
import {
  DEFAULT_SCENE_TARGET_WIDTH,
  shippedSceneBindings,
  shippedSceneRegistry,
  type SceneOccurrenceRef,
} from "@sentropic/diagram-canvas/diagramSceneModel";
import { dossierDiagramLayout, drawDossierDiagram, prepareDossierDiagram } from "../../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../../src/focus-diagrams/diagram-source.js";

import { cases as firstPaintCases, fixture as firstPaintFixture } from "../../../../tools/diagram-first-paint/fixtures.js";
import { buildFoldClickScene } from "../../../diagram-canvas/tests/layout/fold-click-scene";
import { processStageFixture14, processStageFixture6 } from "../../../diagram-canvas/test-support/processStageFixtures";
import { r7ConnectorsFixture } from "../../../diagram-canvas/test-support/r7ConnectorsFixture";
import { stateExampleDocument } from "../../../diagram-canvas/test-support/stateExampleFixture";
import { views as loanViews } from "../../examples/archimate/loan.mjs";

import crossLayer from "../../../diagram-canvas/tests/fixtures/archimate-sparx/cross-layer-relationships.scene.json";
import informationStructure from "../../../diagram-canvas/tests/fixtures/archimate-sparx/information-structure.scene.json";
import organization from "../../../diagram-canvas/tests/fixtures/archimate-sparx/organization.scene.json";
import principles from "../../../diagram-canvas/tests/fixtures/archimate-sparx/principles.scene.json";
// Inputs of the docs pages and of the Apps Script demo, frozen: their sources need the SvelteKit tsconfig.
import docs from "./docs-scenes.json";
import dataflowLegendLabels from "../../../../apps/docs/src/lib/diagram-scenes/dataflow-legend-labels.json";
import erdCore from "../../../diagram-canvas/tests/fixtures/erd/erd-core-4.json";
import erdHub from "../../../diagram-canvas/tests/fixtures/erd/erd-hub-12.json";
import fiveZones from "../fixtures/diag-narrow-five-zones-dossier.json";
import fiveZonesNoStacks from "../fixtures/diag-narrow-five-zones-no-stacks-dossier.json";
import grants from "../fixtures/diag-narrow-grants-dossier.json";
import mandat from "../fixtures/diag-narrow-mandat-anon-dossier.json";
import remote from "../fixtures/diag-narrow-remote-r20-dossier.json";
import dossierDiagram from "../fixtures/dossier-diagram.json";
import mujoco from "../fixtures/dossier-mujoco.json";
import wideArrows from "../fixtures/dossier-wide-arrows.json";
import q1Native from "../fixtures/q1-avant-native.json";
import r7Section from "../fixtures/r7-components-section.json";

export type BaselineNotation = "atlas" | "archimate" | "erd" | "process" | "state" | "sequence";
export type BaselineState = "open" | "folded" | "cards-folded";

type Props = Record<string, unknown>;

export interface BaselineScene {
  readonly id: string;
  readonly notation: BaselineNotation;
  /** Standalone SVG of the scene at one target width. */
  svg(width: number, collapsed: readonly SceneOccurrenceRef[]): { svg: string; scene: SceneNodes };
  /** Props a live host receives in a viewport of that width. */
  live(width: number, collapsed: readonly SceneOccurrenceRef[]): Props;
  readonly foldableCards: boolean;
}

interface SceneNodes {
  readonly nodes: readonly { readonly occurrence: SceneOccurrenceRef; readonly kind: string }[];
}

const PIN = { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN };
const EMPTY_PRESENTATION = { contractPin: PIN, entities: {}, legends: {}, categoryTokens: [] };

const memo = <T>(compute: (key: string) => T): ((key: string) => T) => {
  const known = new Map<string, T>();
  return (key) => { if (!known.has(key)) known.set(key, compute(key)); return known.get(key)!; };
};

/** A scene passed as is to the static painter and to both hosts. */
function direct(id: string, notation: BaselineNotation, input: Props, foldableCards = false): BaselineScene {
  const { defaultFolds: _folds, title, label, labels, ...scene } = input as Props & { defaultFolds?: unknown };
  const base = { registry: shippedSceneRegistry, bindings: shippedSceneBindings, ...scene, ...(foldableCards ? { foldableCards } : {}) };
  return {
    id, notation, foldableCards,
    svg: (width, collapsed) => renderSceneSvg({ ...base, collapsed, targetWidth: width } as never, {
      title: id, windowHeight: width < 900 ? 844 : 900, phoneLegendsBelowFrame: "links",
    }),
    live: (_width, collapsed) => ({ ...base, ...(labels === undefined ? {} : { labels }), label: id, collapsed }),
  };
}

/** A Focus dossier section, prepared as `dossier-diagrams.ts` prepares it. */
function dossier(id: string, notation: BaselineNotation, rawScene: unknown, checked = true): BaselineScene {
  const scene = readDossierScene(id, rawScene);
  const selfSized = notation !== "atlas" && notation !== "archimate";
  const prepared = memo((width) => !checked ? dossierDiagramLayout(scene)
    : prepareDossierDiagram(id, id, scene, width === "" ? {} : { targetWidth: Number(width) }).layout);
  return {
    id, notation, foldableCards: true,
    svg: (width, collapsed) => drawDossierDiagram(id, id, prepared(String(width)), collapsed),
    live: (width, collapsed) => {
      const { containers: _containers, legendTitle, flows, ...props } = prepared("");
      return {
        targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
        ...props,
        ...(flows === undefined ? {} : { flows }),
        ...(!selfSized && width <= 480 ? { portrait: true } : {}),
        foldableCards: true,
        onRouteLabels: true,
        label: id,
        labels: { portrait: "Portrait 9:16", ...(legendTitle === undefined ? {} : { legend: legendTitle }) },
        collapsed,
      };
    },
  };
}

interface DossierJson { readonly sections?: readonly unknown[] }

function notationOf(scene: { profileRefs?: readonly string[] }): BaselineNotation {
  const profile = scene.profileRefs?.[0] ?? "";
  if (profile.startsWith("archimate")) return "archimate";
  if (profile.startsWith("erd")) return "erd";
  if (profile.startsWith("process") || profile.startsWith("dataflow")) return "process";
  if (profile.startsWith("state")) return "state";
  if (profile.startsWith("sequence")) return "sequence";
  return "atlas";
}

/** Every diagram section of a dossier fixture, or the section itself. */
function sections(name: string, source: unknown): BaselineScene[] {
  const root = source as DossierJson & { kind?: string; scene?: unknown };
  const list = (root.sections ?? [root]) as { kind?: string; id?: string; scene?: { profileRefs?: string[] } }[];
  return list.flatMap((section, index) => section.kind === "diagram" && section.scene !== undefined
    ? [dossier(`dossier/${name}/${section.id ?? index}`, notationOf(section.scene), section.scene)] : []);
}

const attribute = (value: string, kind = "enum") => ({ kind, value });

/** One card per ArchiMate element type, in groupings of the same layer, and one relation of each type. */
function notationSheet() {
  const elements = ARCHIMATE_CATALOGUE.filter((row) => row.id !== "grouping");
  const layers = [...new Set(elements.map((row) => row.layer))];
  const entity = (id: string, type: string, name: string, layer: string, aspect: string) => [`entity:${id}`, {
    id: `entity:${id}`, profile: "archimate@2", type,
    attributes: { ...(type === "junction" ? {} : { name: attribute(name, "text") }), ...(layer === "none" ? {} : { layer: attribute(layer) }), aspect: attribute(aspect), ...(type === "junction" ? { operator: attribute("and") } : {}) },
  }];
  const relation = (id: string, type: string, from: string, to: string) => [`relation:${id}`, {
    id: `relation:${id}`, profile: "archimate@2", type,
    endpoints: [{ role: type === "groupingContainment" ? "parent" : "source", target: `entity:${from}` }, { role: type === "groupingContainment" ? "child" : "target", target: `entity:${to}` }],
    attributes: {},
  }];
  const form = (id: string, formName: string, text: object, extra: object = {}) => [`occurrence:e.${id}`, { form: formName, anatomy: "v2", text, ...extra }];
  return {
    metrics: undefined,
    presentation: {
      ...EMPTY_PRESENTATION,
      entities: Object.fromEntries([
        ...layers.map((layer) => form(`layer-${layer}`, "container", { title: `Layer ${layer}`, subtitle: "Every element type" })),
        ...elements.map((row, index) => form(row.id, "card", {
          title: index % 5 === 0 ? `${row.id.replace(/-/g, " ")} with a long name that wraps on several lines` : row.id.replace(/-/g, " "),
          ...(index % 3 === 0 ? { body: "A short description of the element." } : {}),
        })),
      ]),
    },
    document: {
      documentId: "document:baseline-notation-sheet", schemaVersion: CURRENT_SCHEMA_VERSION, revision: 0,
      profileRefs: ["archimate@2"], typeDefinitions: {}, ports: {}, resources: {}, extensions: [],
      entities: Object.fromEntries([
        ...layers.map((layer) => entity(`layer-${layer}`, "grouping", `Layer ${layer}`, "none", "composite")),
        ...elements.map((row) => entity(row.id, row.id, row.id, row.layer, row.aspect)),
      ]),
      relations: Object.fromEntries(elements.map((row) => relation(`c.${row.id}`, "groupingContainment", `layer-${row.layer}`, row.id))),
    },
  };
}

/** Ends the relationship matrix accepts for the types two application components cannot carry. */
const RELATION_ENDS: Record<string, readonly [string, string]> = {
  assignment: ["application-component", "application-function"],
  access: ["application-component", "data-object"],
  influence: ["goal", "goal"],
};

/** One pair of elements per relation type, or every type leaving one shared hub. */
function relationSheet(fan = false) {
  const types = ARCHIMATE_RELATIONSHIP_IDS.filter((type) => !fan || RELATION_ENDS[type]?.[0] !== "goal");
  const entity = (id: string, type: string) => {
    const row = ARCHIMATE_CATALOGUE.find((entry) => entry.id === type)!;
    return [`entity:${id}`, {
      id: `entity:${id}`, profile: "archimate@2", type,
      attributes: { name: attribute(`${type} ${id}`, "text"), layer: attribute(row.layer), aspect: attribute(row.aspect) },
    }] as const;
  };
  const ends = (type: string) => RELATION_ENDS[type] ?? ["application-component", "application-component"];
  const source = (index: number) => fan ? "hub" : `a${index}`;
  const entities = Object.fromEntries(types.flatMap((type, index) => [entity(source(index), ends(type)[0]!), entity(`b${index}`, ends(type)[1]!)]));
  return {
    document: {
      documentId: "document:baseline-relation-sheet", schemaVersion: CURRENT_SCHEMA_VERSION, revision: 0,
      profileRefs: ["archimate@2"], typeDefinitions: {}, ports: {}, resources: {}, extensions: [],
      entities,
      relations: Object.fromEntries(types.map((type, index) => [`relation:r${index}`, {
        id: `relation:r${index}`, profile: "archimate@2", type,
        endpoints: [{ role: "source", target: `entity:${source(index)}` }, { role: "target", target: `entity:b${index}` }],
        attributes: type === "access" ? { accessMode: attribute(fan ? "read-write" : "write") } : {},
      }])),
    },
    presentation: {
      ...EMPTY_PRESENTATION,
      entities: Object.fromEntries(Object.values(entities).map(({ id, attributes }) => [`occurrence:e.${id.slice(7)}`, { form: "card", anatomy: "v2", text: { title: attributes.name.value } }])),
      relations: Object.fromEntries(types.map((type, index) => [`relation:r${index}`, { label: type }])),
    },
  };
}

const erd = (scene: unknown) => {
  const { document, presentation } = convertEngramErdScene(scene as EngramErdScene);
  return { document, presentation };
};

function r7ContractScenes(): BaselineScene[] {
  const lab = buildFoldClickScene();
  const { request } = docs;
  const governance = {
    ...docs.governance,
    presentation: {
      ...docs.governance.presentation,
      // The live governance scene keeps the approved title layout on leaf cards.
      entities: Object.fromEntries(Object.entries(docs.governance.presentation.entities)
        .map(([id, entry]) => [id, entry.form === "card" ? { ...entry, completeTitle: false } : entry])),
    },
  };
  const emphasis = r7ConnectorsFixture(true) as unknown as { presentation: { relations: Record<string, { emphasis?: string }> } };
  for (const id of ["relation:r-dashed", "relation:r-dotted"]) emphasis.presentation.relations[id]!.emphasis = "emphasis";
  const compact = {
    ...request.presentation, contractPin: lab.presentation.contractPin,
    entities: Object.fromEntries(Object.entries(request.presentation.entities).map(([id, entry]) => [id, { ...entry, anatomy: "v2" }])),
  };
  return [
    direct("r7-contract/request", "atlas", request),
    direct("r7-contract/compact", "atlas", { document: request.document, presentation: compact }),
    direct("r7-contract/compact-foldable-cards", "atlas", { document: request.document, presentation: compact }, true),
    direct("r7-contract/styles", "atlas", r7ConnectorsFixture(true) as unknown as Props),
    direct("r7-contract/emphasis", "atlas", emphasis as unknown as Props),
    direct("r7-contract/governance", "atlas", governance),
    direct("r7-contract/lab", "atlas", lab as unknown as Props),
    direct("r7-contract/governance-bridges", "atlas", { ...governance, linkBridges: "on" }),
  ];
}

export function baselineScenes(): readonly BaselineScene[] {
  // The cross-layer sheet packs its routes closer than a published dossier accepts: it skips that check.
  const archimateSheets = { crossLayer, informationStructure, organization, principles } as Record<string, { scene: unknown }>;
  return [
    ...r7ContractScenes(),
    ...firstPaintCases.map((name: string) => direct(`first-paint/${name}`, "atlas", firstPaintFixture(name))),
    direct("docs/overview", "atlas", docs.overview),
    direct("docs/overview-flow", "atlas", docs.overviewFlow),
    ...Object.entries({ fiveZones, fiveZonesNoStacks, grants, mandat, remote, dossierDiagram, mujoco, wideArrows, q1Native, r7Section })
      .flatMap(([name, source]) => sections(name, source)),
    ...Object.entries(archimateSheets).map(([name, source]) => dossier(`archimate-sheet/${name}`, "archimate", source.scene, name !== "crossLayer")),
    ...loanViews.map((view: { number: number; scene: unknown }) => dossier(`archimate-loan/vp-${view.number}`, "archimate", view.scene)),
    direct("archimate/docs", "archimate", docs.archimate),
    direct("archimate/notation-sheet", "archimate", notationSheet(), true),
    direct("archimate/relation-sheet", "archimate", relationSheet()),
    direct("archimate/relation-fan", "archimate", relationSheet(true)),
    direct("archimate/relation-fan-bridges", "archimate", { ...relationSheet(true), linkBridges: "on" }),
    direct("erd/docs", "erd", { ...docs.erd, presentation: EMPTY_PRESENTATION }),
    direct("erd/core-4", "erd", erd(erdCore)),
    direct("erd/hub-12", "erd", erd(erdHub)),
    direct("process/stages-6", "process", { document: processStageFixture6(), presentation: EMPTY_PRESENTATION }),
    direct("process/stages-14", "process", { document: processStageFixture14(), presentation: EMPTY_PRESENTATION }),
    direct("dataflow/docs", "process", {
      ...docs.dataflow,
      presentation: EMPTY_PRESENTATION,
      legendLabels: dataflowLegendLabels.en,
    }),
    direct("state/example", "state", { document: stateExampleDocument(), presentation: EMPTY_PRESENTATION }),
    direct("sequence/docs", "sequence", docs.sequence),
  ];
}

/** The occurrences each captured state folds, read from the open drawing. */
export function foldStates(scene: BaselineScene, width: number): FoldStates {
  const known = statesOf.get(scene) ?? new Map<number, FoldStates>();
  statesOf.set(scene, known);
  if (!known.has(width)) known.set(width, readFoldStates(scene, width));
  return known.get(width)!;
}

type FoldStates = readonly { state: BaselineState; collapsed: readonly SceneOccurrenceRef[] }[];
const statesOf = new WeakMap<BaselineScene, Map<number, FoldStates>>();

function readFoldStates(scene: BaselineScene, width: number): FoldStates {
  const { nodes } = scene.svg(width, []).scene;
  const of = (kinds: readonly string[]) => nodes.filter((node) => kinds.includes(node.kind)).map((node) => node.occurrence);
  const containers = of(["zone", "erd"]);
  const cards = scene.foldableCards ? of(["card"]) : [];
  return [
    { state: "open", collapsed: [] },
    ...(containers.length > 0 ? [{ state: "folded" as const, collapsed: containers }] : []),
    ...(cards.length > 0 ? [{ state: "cards-folded" as const, collapsed: cards }] : []),
  ];
}
