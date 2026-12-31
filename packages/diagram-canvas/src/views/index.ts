import { viewLabels, type ViewLabels } from "./labels.js";
import { loadPhoneLayout, prepareView, type ViewSource } from "./prepare.js";
export { viewLimits, ViewLimitError } from "./limits.js";
export { archimateMarkerNames } from "./archimate-types.js";
import { projectGraph, type DocumentSource } from "./project.js";
import type { ViewPlan } from "./scene.js";
export type { ViewSource };
export { viewNotations } from "./notations.js";
export type * from "./model.js";
export type { ViewPlan, SceneFacts } from "./scene.js";
export type { ViewLabels, DocumentSource };
export { projectGraph };
export { sourceForView } from "./project.js";
export { bpmnEditorProject, detachBpmnSource, sourceForBpmnView, type BpmnProject } from "./project.js";
export { saveBpmnSource } from "./io/bpmn-project.js";
export { serializeView } from "../presentation/renderSceneSvg.js";

const layouts = {
  sequence: async () => (await import("./layouts/sequence.js")).sequence,
  class: async () => (await import("./layouts/classes.js")).classes,
  tree: async () => (await import("./layouts/tree.js")).tree,
  timeline: async (labels: ReturnType<typeof viewLabels>) => (await import("./layouts/timeline.js")).timeline(labels),
  erd: async () => (await import("./layouts/grid.js")).erd,
  workflow: async () => (await import("./layouts/workflow.js")).workflow,
  dataflow: async () => (await import("./layouts/dataflow.js")).dataflow,
  lifecycle: async () => (await import("./layouts/lifecycle.js")).lifecycle,
  architecture: async () => (await import("./layouts/architecture.js")).architecture,
};
const notations = {
  bpmn: async (labels: ReturnType<typeof viewLabels>, view: ViewOptions, editable: boolean) =>
    (await import("./notations/bpmn.js")).createBpmn(view.bpmn, labels.openCall, editable),
  simple: async () => (await import("./notations/simple.js")).simple,
  atlas: async () => (await import("./notations/atlas.js")).atlas,
  archimate: async (labels: ReturnType<typeof viewLabels>, _view: ViewOptions, editable: boolean) =>
    (await import("./notations/archimate.js")).archimate(labels, editable),
};
export type NotationId = keyof typeof notations;
export type LayoutId = keyof typeof layouts | "file";
export type { BpmnFile, DataAssociation } from "./io/bpmn.js";
export type { BpmnTokens } from "./notations/tokens.js";
export type { BpmnDiagram, BpmnDiagnostic, BpmnOccurrence, BpmnElement } from "./io/bpmn-coverage.js";
export async function readBpmn(xml: string, diagramIndex = 0) { return (await import("./io/bpmn.js")).readBpmn(xml, diagramIndex); }
export async function createBpmnProject(file: import("./io/bpmn.js").BpmnFile) {
  return (await import("./io/bpmn-project.js")).createBpmnProject(file);
}
export interface ViewOptions {
  /** Reference token for static output. A lower theme value can reduce the ceiling. */
  readonly maxDisplayScale?: number;
  readonly bpmn?: import("./notations/tokens.js").BpmnTokens;
  readonly notation?: NotationId;
  readonly layout?: LayoutId;
  /** CSS width of the containing stage, if measured. */
  readonly containerWidth?: number | undefined;
  /** Two-up portrait arrangement, fitted by scaling the complete drawing. */
  readonly portraitLayout?: import("./model.js").Layout;
  readonly title: string;
  readonly prefix: string;
  readonly collapsed?: readonly string[];
  readonly label?: number;
  readonly locale?: string;
  /** Show a key for the visible ArchiMate type glyphs below the drawing. */
  readonly typeKey?: boolean | undefined;
  readonly labels?: ViewLabels;
}

/** The opt-in view boundary. Load just the requested layout and notation. */
export async function planView(source: ViewSource, view: ViewOptions): Promise<ViewPlan> {
  const { selected, labels, id, file, opening, finish, phone, choice, editable } = prepareView(source, view);
  const adapter = await notations[selected](labels, view, editable);
  // An absent portrait override leaves layout selection to the view.
  if (view.portraitLayout !== undefined) return finish(adapter, view.portraitLayout);
  if (phone) return finish(adapter, await loadPhoneLayout());
  const layout = id === "file" ? await import("./layouts/imported.js").then(({ imported, retainedFile }) =>
    file ? imported(file.positions, opening) : retainedFile(!view.collapsed?.length)) :
    id === "tree" && editable && choice ? (await import("./layouts/tree.js")).retainedTree :
    id === "timeline" && editable && choice ? (await import("./layouts/timeline.js")).timeline(labels, true) : await layouts[id](labels);
  return finish(adapter, layout);
}
