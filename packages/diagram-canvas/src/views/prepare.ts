import { viewLabels } from "./labels.js";
import { validate } from "./limits.js";
import { projectGraph, type DocumentSource } from "./project.js";
import { planScene, type ViewPlan } from "./scene.js";
import type { Graph, Layout, NotationAdapter } from "./model.js";
import type { ViewOptions, LayoutId, NotationId, BpmnFile } from "./index.js";

export type ViewSource = Graph | DocumentSource | BpmnFile;

function defaults(profiles: readonly string[]): { notation: NotationId; layout: LayoutId } {
  const profile = profiles[0] ?? "";
  const notation = profile === "archimate@2" ? "archimate"
    : ["process@1", "dataflow@1", "state@1", "sequence@1"].includes(profile) ? "simple" : "atlas";
  const layout = profile === "erd@1" ? "erd" : profile === "sequence@1" ? "sequence" : profile === "process@1" ? "workflow" : profile === "state@1" ? "lifecycle" : profile === "dataflow@1" ? "dataflow" : "architecture";
  return { notation, layout };
}

export function prepareView(source: ViewSource, view: ViewOptions) {
  const file = "positions" in source ? source : undefined;
  const graph = "document" in source ? projectGraph(source) : "graph" in source ? source.graph : source;
  validate(graph);
  const fallback = defaults("document" in source ? source.document.profileRefs : []);
  const labels = viewLabels(view.locale, view.labels);
  const selected = view.notation ?? (file ? "bpmn" : fallback.notation);
  const positioned = file && file.positions.boxes.size > 0;
  const initial = file ? (selected === "bpmn" && positioned ? "file" : "workflow") : fallback.layout;
  const id = view.layout === "file" && selected !== "bpmn" && file ? "workflow" : view.layout ?? initial;
  if (id === "file" && !positioned) throw new Error("File positions required");
  function finish(adapter: NotationAdapter, layout: Layout): ViewPlan {
    const plan = planScene(graph, { adapter, layout, labels, title: view.title, prefix: view.prefix, label: view.label, collapsed: new Set(view.collapsed ?? file?.closed) });
    if (!positioned || selected !== "bpmn") return plan;
    return { ...plan, commands: [id === "file" ? { layout: "workflow", label: labels.arrange } : { layout: "file", label: labels.restorePositions }] };
  }
  return { graph, file, selected, labels, id, finish };
}
