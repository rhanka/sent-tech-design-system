/**
 * The anonymised `dataflow@1` scene the dataflow page mounts: a two-stage
 * pipeline, five nodes and four flows.
 *
 * `dataflow@1` shares the process notation and lays its stages out as
 * cross-axis bands, so the page shows the bands, the typed shapes
 * (source, store, transform, document, sink), the labelled flows and the
 * lineage table the profile provides. As with `process@1`, the numbers are
 * the profile's own ordering, not an authored scenario.
 */
import { CURRENT_SCHEMA_VERSION, occurrenceRef } from "@sentropic/diagram-core";
import type { OccurrenceRef } from "@sentropic/diagram-core";
import type { SceneDocument } from "@sentropic/design-system-svelte";
import { e, ends, q, t } from "./sceneJson";

const PROFILE = "dataflow@1";

/** One stage band, in reading order. */
interface Stage {
  readonly id: string;
  readonly title: string;
}

/** One node: its stage, its shape and its format. */
interface Node {
  readonly id: string;
  readonly title: string;
  readonly kind: "source" | "transform" | "store" | "sink" | "document";
  readonly stage: string;
  readonly format?: string;
}

/** One flow between two nodes. */
interface Flow {
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly kind: "stream" | "batch" | "reference";
  readonly payload?: string;
}

const STAGES: readonly Stage[] = [
  { id: "collect", title: "Collecte" },
  { id: "publish", title: "Diffusion" }
];

const NODES: readonly Node[] = [
  { id: "feed", title: "Flux de saisie", kind: "source", stage: "collect" },
  { id: "raw", title: "Brut", kind: "store", stage: "collect", format: "json" },
  { id: "shaped", title: "Conforme", kind: "transform", stage: "publish" },
  { id: "sheet", title: "Fiche", kind: "document", stage: "publish" },
  { id: "mart", title: "Table de restitution", kind: "sink", stage: "publish" }
];

const FLOWS: readonly Flow[] = [
  { from: "feed", to: "raw", label: "dépose", kind: "stream", payload: "saisies" },
  { from: "raw", to: "shaped", label: "horaire", kind: "batch", payload: "lignes" },
  { from: "shaped", to: "sheet", label: "émet", kind: "stream" },
  { from: "sheet", to: "mart", label: "référence", kind: "reference" }
];

const entityId = (id: string) => `entity:flow-${id}`;

export const dataflowDocument = {
  documentId: "document:diagram-dataflow",
  schemaVersion: CURRENT_SCHEMA_VERSION,
  revision: 1,
  profileRefs: [PROFILE],
  typeDefinitions: {},
  entities: Object.fromEntries([
    ...STAGES.map((stage, order) => [
      entityId(stage.id),
      {
        id: entityId(stage.id),
        profile: PROFILE,
        type: "stage",
        attributes: { name: t(stage.title), order: q(order, "index") }
      }
    ]),
    ...NODES.map((node) => [
      entityId(node.id),
      {
        id: entityId(node.id),
        profile: PROFILE,
        type: "node",
        attributes: {
          name: t(node.title),
          kind: e(node.kind),
          ...(node.format === undefined ? {} : { format: t(node.format) })
        }
      }
    ])
  ]),
  relations: Object.fromEntries([
    ...NODES.map((node) => [
      `relation:flow-instage-${node.id}`,
      {
        id: `relation:flow-instage-${node.id}`,
        profile: PROFILE,
        type: "inStage",
        endpoints: ends(["stage", entityId(node.stage)], ["node", entityId(node.id)]),
        attributes: {}
      }
    ]),
    ...FLOWS.map((flow) => [
      `relation:flow-${flow.from}-${flow.to}`,
      {
        id: `relation:flow-${flow.from}-${flow.to}`,
        profile: PROFILE,
        type: "flow",
        endpoints: ends(["source", entityId(flow.from)], ["target", entityId(flow.to)]),
        attributes: {
          label: t(flow.label),
          kind: e(flow.kind),
          ...(flow.payload === undefined ? {} : { payload: t(flow.payload) })
        }
      }
    ])
  ]),
  ports: {},
  resources: {},
  extensions: []
} as unknown as SceneDocument;

/** How the page names each node, in its captions and its log lines. */
export const dataflowNodeLabels: Readonly<Record<string, string>> = Object.fromEntries(
  NODES.map((node) => [entityId(node.id), node.title])
);

/** The stage titles, in reading order, as the page captions them. */
export const dataflowStageTitles: readonly string[] = STAGES.map((stage) => stage.title);

/** The nodes of the scene, as the occurrence ids a fold puts away. */
export const dataflowNodes: readonly OccurrenceRef[] = NODES.map((node) => occurrenceRef(`e.flow-${node.id}`));
