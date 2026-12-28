// Synchronous boundary for framework SSR and hydration. Only the opt-in
// component entries load this registry. planView retains per-module loading.
import { clampZoom } from "../camera.js";
import { WHEEL_ZOOM_RATE, ZOOM_STEP_RATIO } from "../presentation/diagramSceneModel.js";
import { steps } from "./layouts/steps.js";
import { narrow, prepareView, type ViewSource } from "./prepare.js";
import { viewLabels } from "./labels.js";
import { ViewLimitError, viewLimits } from "./limits.js";
import { readBpmn, type BpmnFile } from "./io/bpmn.js";
import { imported } from "./layouts/imported.js";
import { sequence } from "./layouts/sequence.js";
import { classes } from "./layouts/classes.js";
import { tree } from "./layouts/tree.js";
import { timeline } from "./layouts/timeline.js";
import { erd } from "./layouts/grid.js";
import { workflow } from "./layouts/workflow.js";
import { dataflow } from "./layouts/dataflow.js";
import { lifecycle } from "./layouts/lifecycle.js";
import { architecture } from "./layouts/architecture.js";
import { createBpmn } from "./notations/bpmn.js";
import { simple } from "./notations/simple.js";
import { atlas, stackedAtlas } from "./notations/atlas.js";
import { archimate } from "./notations/archimate.js";
import type { LayoutId, Shape, ViewOptions, ViewPlan } from "./index.js";
export type { Shape };
export { jsxStyle } from "./jsxStyle.js";
export { sourceForView } from "./project.js";

const layouts = { sequence, class: classes, tree, timeline, workflow, dataflow, lifecycle, architecture,
  erd };

export interface DiagramViewProps extends Omit<ViewOptions, "title" | "containerWidth"> {
  readonly editing?: import("../editor/controller.js").ViewEditingCapability;
  readonly scene: ViewSource | string;
  readonly title?: string;
  readonly selected?: string | null;
  readonly onCollapsedChange?: (ids: readonly string[]) => void;
  readonly onSelect?: (id: string) => void;
  readonly onNavigate?: (id: string) => void;
}

/** Cheap eligibility check before a host offers Edit or calls its loader.
 * Only retained, occurrence-bound sources can be handed off. No editor import. */
export function editingFor({ scene, editing, layout, notation }: DiagramViewProps) {
  if (editing?.enabled && matchesView(scene, editing.binding, layout, notation)) return editing;
}

export function matchesView(scene: DiagramViewProps["scene"], b: import("../editor/controller.js").ViewBinding,
  layout?: LayoutId, notation?: ViewOptions["notation"]) {
  if (typeof scene === "string" || "positions" in scene || !("document" in scene) || !scene.view || !scene.authored) return false;
  const p = b.project, v = scene.view;
  const expected = b.profile === "generic@2" ? "atlas" : b.profile === "archimate@2" ? "archimate" : undefined;
  if (!expected || (notation && notation !== expected) || (layout && layout !== "architecture") ||
      p.profile !== b.profile || p.document.profileRefs.length !== 1 || p.document.profileRefs[0] !== b.profile ||
      p.projectId !== b.projectId || b.documentId !== p.document.documentId || v.semanticDocumentId !== b.documentId ||
      p.document !== scene.document || b.activeViewId !== v.viewId || p.views[v.viewId] !== v ||
      scene.authored.placement !== p.placements[v.viewId] ||
      scene.authored.presentation !== (p.presentations[v.viewId] ?? v.presentation.diagram) ||
      (b.coverage !== "complete" && b.coverage !== "local-only") ||
      !b.allowedActions.some(a => ["move", "fold", "remove", "undo", "redo"].includes(a) ||
        (b.coverage === "complete" && ["add", "connect", "edit-label", "retype"].includes(a)))) return false;
  if ("settings" in p) {
    const settings = p.settings[v.viewId];
    if (settings?.layout !== "architecture" || settings.notation !== expected) return false;
  }
  for (const link of Object.values(v.relationOccurrences)) {
    if (!p.document.relations[link.relation] || link.endpoints.some(end => end.semanticTarget ||
        !(v.entityOccurrences[end.occurrence] || v.portOccurrences[end.occurrence]))) return false;
  }
  return true;
}

type Command = "out" | "in" | "fit" | "actual" | "fold" | "layout";
const shortcuts = new Map<string, Command>([["+", "in"], ["=", "in"], ["-", "out"], ["0", "fit"], ["1", "actual"]]);
interface Control { action: Command; label: string; text: string }
export interface ViewFrame {
  props: DiagramViewProps;
  title: string;
  controls: Control[];
  collapsed: readonly string[];
  plan?: ViewPlan;
  file?: BpmnFile;
  chooser?: { label: string; index: number; names: string[] };
  notes?: { summary: string; text: string };
  error?: string;
}

function importInfo(file: BpmnFile, labels: ReturnType<typeof viewLabels>) {
  const chooser = file.diagrams.length > 1 ? {
    label: labels.diagram, index: file.diagramIndex,
    names: file.diagrams.map((diagram, i) => (i + 1) + " · " + (diagram.name || labels.diagram)),
  } : undefined;
  // Keep individual source indices in the API. Group repeated XML names
  // for the visible summary so a large file does not create thousands of rows.
  const counts = new Map<string, { count: number; examples: string[] }>();
  for (const note of file.diagnostics) {
    const key = [labels.importReasons[note.code], note.name, ...(note.attributes ?? [])].join(" · ");
    const group = counts.get(key) ?? { count: 0, examples: [] };
    group.count++;
    if (note.id && group.examples.length < 3) group.examples.push(note.id);
    counts.set(key, group);
  }
  const text = [...counts].map(([name, { count, examples }]) => {
    const ids = examples.length ? " (" + examples.join(", ") + (examples.length < count ? ", …" : "") + ")" : "";
    return name + (count > 1 ? " × " + count : "") + ids;
  }).join("\n");
  return { file, ...(chooser && { chooser }), ...(text && { notes: { summary: labels.importNotes, text } }) };
}

function drawing(source: ViewSource, options: ViewOptions, selected?: string | null): ViewPlan {
  const { graph, selected: notation, labels, file, opening, id, finish, stack } = prepareView(source, options);
  const adapter = stack ? stackedAtlas(graph, stack) : notation === "bpmn" ? createBpmn(options.bpmn, labels.openCall)
    : notation === "archimate" ? archimate(labels) : notation === "simple" ? simple : atlas;
  const plan = finish(adapter, stack ? steps : id === "file" ? imported(file!.positions, opening) : layouts[id]);
  // Give the live drawing a navigable group instead of an atomic image.
  // Attachment cards remain passive. The export keeps its original semantics.
  const names = new Map(graph.cards.filter(c => !c.attach && !c.junctionFor).map(c => [c.id, c.title || labels.gateway(c.type) || c.id]));
  const children = plan.root.children?.map(shape => {
    const key = shape.attrs["data-card"];
    if (typeof key !== "string" || !names.has(key)) return shape;
    return { ...shape, attrs: { ...shape.attrs, role: "group", tabindex: 0, "aria-label": names.get(key),
      "aria-current": String(key === selected) } };
  });
  return { ...plan, root: { ...plan.root, attrs: { ...plan.root.attrs, role: "group" }, children: children ?? [] } };
}

/** A scroll surface supplied by a framework. Dimensions are in CSS pixels. */
interface Surface {
  readonly clientWidth: number;
  readonly clientHeight: number;
  scrollLeft: number;
  scrollTop: number;
  setPointerCapture(id: number): void;
  hasPointerCapture(id: number): boolean;
  releasePointerCapture(id: number): void;
  style: { setProperty(key: string, value: string): void };
}
interface Point { clientX: number; clientY: number; pointerId: number }
interface Target {
  closest(selector: string): { getAttribute(key: string): string | null } | null;
}

/** One instance per mount. Rendering is pure, so speculative framework
 * renders can never replace the committed scene, handlers or focus. */
export class DiagramViewHost {
  private current?: ViewFrame;
  private echo: ViewSource | undefined;

  /** Mark only the exact accepted source as a continuation of this mount. */
  acceptScene(scene: ViewSource) { this.echo = scene; }
  private diagramIndex: number | undefined;
  private folds: readonly string[] | undefined;
  private placement: LayoutId | undefined;
  private focusId: string | undefined;
  private selected: string | undefined;
  private containerWidth: number | undefined;
  private scale: number | undefined;
  private drag: (Point & { left: number; top: number }) | undefined;
  private moved = false;

  constructor(private readonly invalidate: () => void) {}

  render(input: DiagramViewProps): ViewFrame {
    const props = { ...input };
    const labels = viewLabels(props.locale, props.labels);
    const title = props.title ?? labels.viewport;
    const previous = this.current?.props;
    const same = !!previous && (previous.scene === props.scene || props.scene === this.echo);
    const placement = same && previous.layout === props.layout && previous.notation === props.notation ? this.placement : undefined;
    try {
      const cached = same ? this.current?.file : undefined;
      const index = same ? this.diagramIndex : undefined;
      const source = cached && (index === undefined || index === cached.diagramIndex) ? cached
        : typeof props.scene === "string" ? readBpmn(props.scene, index)
        : "positions" in props.scene && index !== undefined ? readBpmn(props.scene.xml, index) : props.scene;
      const collapsed = props.collapsed ?? (same && props.scene !== this.echo ? this.folds : undefined)
        ?? ("closed" in source ? source.closed : undefined) ?? [];
      const options = { ...props, containerWidth: this.containerWidth, title, collapsed, ...(placement && { layout: placement }) };
      const plan = drawing(source, options, props.selected === undefined && same ? this.selected : props.selected);
      const controls: Control[] = [];
      const add = (action: Command, label: string, text = label) => controls.push({ action, label, text });
      add("out", labels.zoomOut, "−");
      add("in", labels.zoomIn, "+");
      add("fit", labels.fit);
      add("actual", labels.realSize);
      if (plan.containers.length) add("fold", collapsed.length ? labels.expandAll : labels.collapseAll);
      for (const command of plan.commands) add("layout", command.label);
      return { title, props, plan, controls, collapsed, ...("positions" in source && importInfo(source, labels)) };
    } catch (error) {
      const reason = error instanceof ViewLimitError ? `ViewLimitError · ${error.limit} (${viewLimits[error.limit]})`
        : error instanceof Error ? `${error.name} · ${error.message}` : String(error);
      const message = labels.unavailable(reason);
      return { title, props, ...(this.current?.plan && { plan: this.current.plan }), collapsed: [], controls: [],
        error: message.includes(reason) ? message : message + " · " + reason };
    }
  }

  commit(frame: ViewFrame, surface: Surface, focus: (id: string) => void) {
    const prev = this.current?.props;
    const replaced = !prev || (prev.scene !== frame.props.scene && frame.props.scene !== this.echo);
    this.echo = undefined;
    if (replaced || this.current?.file?.diagramIndex !== frame.file?.diagramIndex) {
      this.diagramIndex = frame.file?.diagramIndex;
      if (this.drag && surface.hasPointerCapture(this.drag.pointerId))
        surface.releasePointerCapture(this.drag.pointerId);
      this.drag = undefined;
      this.moved = false;
      this.scale = this.selected = this.focusId = undefined;
      surface.scrollLeft = surface.scrollTop = 0;
    }
    if (replaced || prev.layout !== frame.props.layout || prev.notation !== frame.props.notation)
      this.placement = undefined;
    this.current = frame;
    if (!frame.error) this.folds = frame.collapsed;
    this.resize(surface);
    if (this.focusId !== undefined) focus(this.focusId);
    this.focusId = undefined;
  }

  chooseDiagram(index: number) {
    if (!this.current?.file?.diagrams[index] || index === this.current.file.diagramIndex) return;
    this.diagramIndex = index;
    this.folds = this.placement = this.selected = this.focusId = undefined;
    this.invalidate();
  }

  resize(surface: Surface) {
    const width = this.current?.plan?.width;
    if (!width || !surface.clientWidth) return;
    const changed = this.containerWidth !== surface.clientWidth &&
      (narrow(this.containerWidth) || narrow(surface.clientWidth));
    this.containerWidth = surface.clientWidth;
    if (changed && !this.current?.error) this.invalidate();
    surface.style.setProperty("--st-view-width", this.scale ? this.scale * width + "px" : "");
    surface.style.setProperty("--st-diagram-zoom", String(this.scale ?? Math.min(1, surface.clientWidth / width)));
  }

  private change(ids: readonly string[], focusId?: string) {
    const { props } = this.current!;
    this.focusId = focusId;
    this.folds = ids;
    props.onCollapsedChange?.(ids);
    this.invalidate();
  }

  command(surface: Surface, action: Command, factor?: number) {
    const frame = this.current;
    if (!frame?.plan || frame.error) return;
    if (action === "fold") return this.change(frame.collapsed.length ? [] : frame.plan.containers);
    if (action === "layout") {
      this.placement = frame.plan.commands[0]?.layout;
      this.invalidate();
      return;
    }
    const fit = Math.min(1, surface.clientWidth / frame.plan.width);
    const old = this.scale ?? fit;
    if (!old) return;
    this.scale = action === "fit" ? undefined : action === "actual" ? 1 :
      clampZoom(old * (factor ?? (action === "in" ? ZOOM_STEP_RATIO : 1 / ZOOM_STEP_RATIO)),
        { minZoom: fit, maxZoom: 4 });
    const ratio = (this.scale ?? fit) / old;
    const x = surface.scrollLeft + surface.clientWidth / 2, y = surface.scrollTop + surface.clientHeight / 2;
    this.resize(surface);
    surface.scrollLeft = this.scale ? x * ratio - surface.clientWidth / 2 : 0;
    surface.scrollTop = this.scale ? y * ratio - surface.clientHeight / 2 : 0;
  }

  activate(surface: Surface, target: Target, event: { preventDefault(): void }, key?: string) {
    const frame = this.current;
    if (!frame?.plan || frame.error || (!key && this.moved)) return;
    if (key && key !== "Enter" && key !== " ") {
      const action = shortcuts.get(key);
      if (action) {
        event.preventDefault();
        this.command(surface, action);
      } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) {
        event.preventDefault();
        surface.scrollLeft += key === "ArrowLeft" ? -64 : key === "ArrowRight" ? 64 : 0;
        surface.scrollTop += key === "ArrowUp" ? -64 : key === "ArrowDown" ? 64 : 0;
      }
      return;
    }
    const call = target.closest("[data-call]")?.getAttribute("data-call");
    const id = target.closest("[data-card][tabindex]")?.getAttribute("data-card");
    if (!call && !id) return;
    event.preventDefault();
    if (call) return frame.props.onNavigate?.(call);
    if (!id) return;
    if (target.closest("[data-toggle]")) {
      const ids = frame.collapsed;
      this.change(ids.includes(id) ? ids.filter(k => k !== id) : [...ids, id], id);
    } else {
      this.selected = id;
      frame.props.onSelect?.(id);
      this.invalidate();
    }
  }

  wheel(surface: Surface, event: { ctrlKey: boolean; deltaY: number; preventDefault(): void }) {
    if (!event.ctrlKey) return;
    event.preventDefault();
    this.command(surface, "in", Math.exp(-event.deltaY * WHEEL_ZOOM_RATE));
  }

  down(surface: Surface, event: Point & { button: number; pointerType: string }) {
    this.moved = false;
    // Touch uses native scrolling, including momentum.
    if (event.button !== 0 || event.pointerType === "touch") return;
    this.drag = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY,
      left: surface.scrollLeft, top: surface.scrollTop };
  }
  move(surface: Surface, event: Point & { buttons: number }) {
    if (!event.buttons) return this.up();
    const d = this.drag;
    if (!d || event.pointerId !== d.pointerId) return;
    const dx = d.clientX - event.clientX, dy = d.clientY - event.clientY;
    if (!this.moved && Math.hypot(dx, dy) < 4) return;
    this.moved = true;
    surface.setPointerCapture(event.pointerId);
    surface.scrollLeft = d.left + dx;
    surface.scrollTop = d.top + dy;
  }
  up() { this.drag = undefined; }
}
