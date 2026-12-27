import { viewLabels, type ViewLabels } from "./labels.js";
import { projectGraph, type DocumentSource } from "./project.js";
import { planScene, type ViewPlan } from "./scene.js";
import type { Graph, Layout, NotationAdapter } from "./model.js";
export type * from "./model.js";
export type { ViewPlan, SceneFacts } from "./scene.js";
export type { ViewLabels, DocumentSource };
export { projectGraph };
export { serializeView } from "../presentation/renderSceneSvg.js";

const layouts = {
  sequence: async () => (await import("./layouts/sequence.js")).sequence,
  class: async () => (await import("./layouts/classes.js")).classes,
  tree: async () => (await import("./layouts/tree.js")).tree,
  timeline: async () => (await import("./layouts/timeline.js")).timeline,
  erd: async () => (await import("./layouts/grid.js")).grid({ rowGap: 92, columnGap: 150, pad: 28 }),
  workflow: async () => (await import("./layouts/workflow.js")).workflow,
  dataflow: async () => (await import("./layouts/dataflow.js")).dataflow,
  lifecycle: async () => (await import("./layouts/lifecycle.js")).lifecycle,
  architecture: async () => (await import("./layouts/architecture.js")).architecture,
};
const notations = {
  bpmn: async (labels: ReturnType<typeof viewLabels>, view: ViewOptions) =>
    (await import("./notations/bpmn.js")).createBpmn(view.bpmn, labels.openCall),
  simple: async () => (await import("./notations/simple.js")).simple,
  atlas: async () => (await import("./notations/atlas.js")).atlas,
  archimate: async (labels: ReturnType<typeof viewLabels>) => (await import("./notations/archimate.js")).archimate(labels),
};
export type NotationId = keyof typeof notations;
export type LayoutId = keyof typeof layouts | "file";
export type { BpmnFile } from "./io/bpmn.js";
export type { BpmnTokens } from "./notations/tokens.js";
export async function readBpmn(xml: string) { return (await import("./io/bpmn.js")).readBpmn(xml); }
export interface ViewOptions {
  readonly bpmn?: import("./notations/tokens.js").BpmnTokens;
  readonly notation?: NotationId;
  readonly layout?: LayoutId;
  readonly title: string;
  readonly prefix: string;
  readonly collapsed?: readonly string[];
  readonly label?: number;
  readonly locale?: string;
  readonly labels?: ViewLabels;
}

function defaults(profiles: readonly string[]): { notation: NotationId; layout: LayoutId } {
  const profile = profiles[0] ?? "";
  const notation = profile === "archimate@2" ? "archimate"
    : ["process@1", "dataflow@1", "state@1", "sequence@1"].includes(profile) ? "simple" : "atlas";
  const layout = profile === "erd@1" ? "erd" : profile === "sequence@1" ? "sequence" : profile === "process@1" ? "workflow" : profile === "state@1" ? "lifecycle" : profile === "dataflow@1" ? "dataflow" : "architecture";
  return { notation, layout };
}

function validate(graph: Graph) {
  const byId = new Map(graph.cards.map(card => [card.id, card]));
  if (byId.size !== graph.cards.length || new Set(graph.links.map(link => link.id)).size !== graph.links.length) throw new Error("Duplicate diagram id");
  for (const card of graph.cards) {
    const seen = new Set<string>();
    for (let at = card.id; at;) {
      if (seen.has(at)) throw new Error("Cyclic diagram containment");
      seen.add(at);
      const node = byId.get(at);
      at = node?.attach ?? node?.parent ?? "";
    }
  }
}

/** The opt-in view boundary. No changes to the semantic document or to the persisted view schema. */
export async function planView(source: Graph | DocumentSource | import("./io/bpmn.js").BpmnFile, view: ViewOptions): Promise<ViewPlan> {
  const file = "positions" in source ? source : undefined;
  const graph = "document" in source ? projectGraph(source) : "graph" in source ? source.graph : source;
  validate(graph);
  const fallback = defaults("document" in source ? source.document.profileRefs : []);
  const labels = viewLabels(view.locale, view.labels);
  const selected = view.notation ?? (file ? "bpmn" : fallback.notation);
  const adapter: NotationAdapter = await notations[selected](labels, view);
  const positioned = file && file.positions.boxes.size > 0;
  const initial = file ? (selected === "bpmn" && positioned ? "file" : "workflow") : fallback.layout;
  const id = view.layout === "file" && selected !== "bpmn" && file ? "workflow" : view.layout ?? initial;
  if (id === "file" && !positioned) throw new Error("File positions required");
  const layout: Layout = id === "file" ? (await import("./layouts/imported.js")).imported(file!.positions) : await layouts[id]();
  const plan = planScene(graph, { adapter, layout, labels, title: view.title, prefix: view.prefix, label: view.label, collapsed: new Set(view.collapsed ?? file?.closed) });
  if (!positioned || selected !== "bpmn") return plan;
  return { ...plan, commands: [id === "file" ? { layout: "workflow", label: labels.arrange } : { layout: "file", label: labels.restorePositions }] };
}
