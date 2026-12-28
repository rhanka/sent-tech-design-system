import { viewLabels } from "./labels.js";
import { viewNotations } from "./notations.js";
import { languageOf } from "../presentation/diagramSceneLabels.js";
import { STEP } from "./stepTypes.js";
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

export const narrow = (width?: number) => width !== undefined && width > 0 && width < 600;

// A workflow layout alone cannot turn table columns or state nodes into tasks.
// Imported files have already been projected by the BPMN reader.
function processCard(card: Graph["cards"][number]): boolean {
  if (card.rows) return false;
  if (card.type === "component") return card.attach !== undefined;
  if (STEP.has(card.type)) return card.type !== "state" && card.type !== "milestone";
  return ["pool", "lane", "group", "store", "stage"].includes(card.type);
}

function processSource(source: ViewSource, graph: Graph): boolean {
  if ("positions" in source) return true;
  if ("document" in source && !source.document.profileRefs.includes("process@1")) return false;
  return graph.cards.every(processCard) && !graph.links.some(link => link.ends);
}

export class BpmnLayoutError extends Error {
  constructor(locale?: string) {
    super(languageOf(locale) === "fr"
      ? "BPMN est réservé aux processus et aux collaborations. Choisissez Étapes ou le plan du fichier BPMN."
      : "BPMN is for processes and collaborations only. Choose workflow or the BPMN file layout.");
  }
}

export function prepareView(source: ViewSource, view: ViewOptions) {
  const file = "positions" in source ? source : undefined;
  const labels = viewLabels(view.locale, view.labels);
  const retained = "document" in source && source.authored?.summary ? source.view : undefined;
  const graph: Graph = retained ? { cards: [{ id: "summary/" + retained.viewId, type: "node", title: view.title,
    subtitle: labels.members(Object.keys(retained.entityOccurrences).length) + " · " + labels.links(Object.keys(retained.relationOccurrences).length) }],
    links: [] } : "document" in source ? projectGraph(source) : "graph" in source ? source.graph : source;
  validate(graph);
  const fallback = defaults("document" in source ? source.document.profileRefs : []);
  const selected = view.notation ?? (file ? "bpmn" : fallback.notation);
  const positioned = file && file.positions.boxes.size > 0;
  const folded = new Set(view.collapsed ?? ("closed" in source ? source.closed : undefined));
  const opening = !!file && folded.size === file.closed.length && file.closed.every(id => folded.has(id));
  const initial = file ? (selected === "bpmn" && positioned ? "file" : "workflow") : fallback.layout;
  const id = view.layout === "file" && selected !== "bpmn" && file ? "workflow" : view.layout ?? initial;
  if (selected === "bpmn" && (!viewNotations(id).includes("bpmn") || !processSource(source, graph))) {
    throw new BpmnLayoutError(view.locale);
  }
  if (id === "file" && !positioned) throw new Error("File positions required");
  function finish(adapter: NotationAdapter, layout: Layout): ViewPlan {
    const plan = planScene(graph, {
      adapter, layout, labels, maxDisplayScale: view.maxDisplayScale, title: view.title, prefix: view.prefix,
      legendWidth: narrow(view.containerWidth) ? view.containerWidth : undefined,
      compactSteps: !!stack, pad: stack ? 0 : undefined, label: view.label ?? (stack ? 13 : undefined),
      collapsed: folded,
    });
    if (!positioned || selected !== "bpmn") return plan;
    return { ...plan, commands: [id === "file" ? { layout: "workflow", label: labels.arrange } : { layout: "file", label: labels.restorePositions }] };
  }
  // Decide on the full graph. Folding a lane must never turn it into a
  // flat step or change the layout of the remaining cards.
  const stack = selected === "atlas" && narrow(view.containerWidth) && (id === "workflow" || id === "architecture")
    && !graph.phases?.length && graph.cards.length > 1
    && graph.cards.every(card => (STEP.has(card.type) || card.type === "group") && !card.attach && !card.pins?.cell)
    ? view.containerWidth : undefined;
  return { graph, file, opening, selected, labels, id, finish, stack };
}
