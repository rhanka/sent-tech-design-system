// Synchronous boundary for framework SSR and hydration. Only the opt-in
// component entries load this registry. planView retains per-module loading.
import { toggleStyle } from "../presentation/foldToggle.js";
import { clampZoom, themedDisplayScale } from "../camera.js";
import { WHEEL_ZOOM_RATE, ZOOM_STEP_RATIO } from "../presentation/diagramSceneModel.js";
import { BpmnLayoutError, loadPhoneLayout, narrow, prepareView, type ViewSource } from "./prepare.js";
import { bpmnReadOnly, viewLabels } from "./labels.js";
import type { EditorExitReason, ViewEditingCapability, ViewSnapshot } from "../editor/controller.js";
import type { EditorTools, ToolPanel, EditorSurface } from "../editor/tools.js";
import { ViewLimitError, viewLimits } from "./limits.js";
import { readBpmn, type BpmnFile } from "./io/bpmn.js";
import { imported, retainedFile } from "./layouts/imported.js";
import { sequence } from "./layouts/sequence.js";
import { classes } from "./layouts/classes.js";
import { retainedTree, tree } from "./layouts/tree.js";
import { timeline } from "./layouts/timeline.js";
import { erd } from "./layouts/grid.js";
import { workflow } from "./layouts/workflow.js";
import { dataflow } from "./layouts/dataflow.js";
import { lifecycle } from "./layouts/lifecycle.js";
import { architecture } from "./layouts/architecture.js";
import { createBpmn } from "./notations/bpmn.js";
import { simple } from "./notations/simple.js";
import { atlas } from "./notations/atlas.js";
import { archimate } from "./notations/archimate.js";
import { archimateMarkerLabel } from "./archimate-types.js";
import type { Layout, LayoutId, Shape, ViewOptions, ViewPlan } from "./index.js";
export type { Shape };
export { jsxStyle } from "./jsxStyle.js";
export { sourceForView } from "./project.js";

const layouts = { sequence, class: classes, tree, workflow, dataflow, lifecycle, architecture,
  erd };

export interface DiagramViewProps extends Omit<ViewOptions, "title" | "containerWidth" | "maxDisplayScale"> {
  readonly editing?: ViewEditingCapability;
  readonly onSnapshot?: (snapshot: ViewSnapshot) => void;
  readonly onDone?: (reason: EditorExitReason) => void;
  readonly onEditorError?: (message: string) => void;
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
  if (editing?.enabled && !("settings" in editing.binding.project)) {
    const initial = editing.binding.profile === "archimate@2" ? "archimate" : "atlas";
    if (layout && layout !== "architecture" || notation && notation !== initial) return;
  }
  if (editing?.enabled && matchesView(scene, editing.binding)) return editing;
}

export function isBpmnView(scene: DiagramViewProps["scene"], notation?: ViewOptions["notation"]) {
  return notation === "bpmn" || typeof scene === "string" || "positions" in scene ||
    ("document" in scene && scene.document.profileRefs.some(profile => profile.startsWith("bpmn@")));
}

export function matchesView(scene: DiagramViewProps["scene"], b: import("../editor/controller.js").ViewBinding) {
  if (typeof scene === "string" || "positions" in scene || !("document" in scene) || !scene.view || !scene.authored) return false;
  const p = b.project, v = scene.view;
  const bpmn = b.profile === "bpmn@3" && "bpmnViews" in p && !!p.bpmnViews?.[v.viewId] && !!scene.bpmn;
  if ((!bpmn && b.profile !== "generic@2" && b.profile !== "archimate@2") ||
      p.profile !== b.profile || p.document.profileRefs.length !== 1 || p.document.profileRefs[0] !== b.profile ||
      p.projectId !== b.projectId || b.documentId !== p.document.documentId || v.semanticDocumentId !== b.documentId ||
      p.document !== scene.document || b.activeViewId !== v.viewId || p.views[v.viewId] !== v ||
      scene.authored.placement !== p.placements[v.viewId] ||
      scene.authored.presentation !== (p.presentations[v.viewId] ?? v.presentation.diagram) ||
      (b.coverage !== "complete" && b.coverage !== "local-only") ||
      !b.allowedActions.some(a => ["move", "fold", "remove", "undo", "redo", "set-layout", "set-notation"].includes(a) ||
        (b.coverage === "complete" && ["add", "connect", "edit-label", "retype"].includes(a)))) return false;
  if ("settings" in p) {
    const settings = p.settings[v.viewId];
    const choice = scene.authored.choice;
    if (!settings || (choice && (choice.layout !== settings.layout || choice.notation !== settings.notation))) return false;
  }
  if (bpmn) return true;
  for (const link of Object.values(v.relationOccurrences)) {
    if (!p.document.relations[link.relation] || link.endpoints.some(end => end.semanticTarget ||
        !(v.entityOccurrences[end.occurrence] || v.portOccurrences[end.occurrence]))) return false;
  }
  return true;
}

type Command = "out" | "in" | "fit" | "actual" | "fold" | "layout";
const shortcuts = new Map<string, Command>([["+", "in"], ["=", "in"], ["-", "out"], ["0", "fit"], ["1", "actual"]]);
interface Control { action: Command; label: string; text: string }
interface CameraControl {
  action: Exclude<Command, "layout">;
  label: string;
  icon: "zoom-out" | "zoom-in" | "scan" | "maximize-2" | "fold-vertical" | "unfold-vertical";
}
export interface ViewFrame {
  props: DiagramViewProps;
  title: string;
  controls: Control[];
  collapsed: readonly string[];
  plan?: ViewPlan;
  loadPortrait?: true;
  file?: BpmnFile;
  chooser?: { label: string; index: number; names: string[] };
  notes?: { summary: string; text: string };
  error?: string;
  edit?: { label: string; loading: boolean; camera: CameraControl[] };
  panel?: ToolPanel;
  notice?: string;
  summary?: boolean;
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

function isBpmnFile(source: ViewSource): source is BpmnFile {
  return "xml" in source && "diagrams" in source;
}

export function drawing(source: ViewSource, options: ViewOptions, selected?: string | null, summary = false, fit = true, editing = false, portrait?: { layout: Layout | undefined; needed: boolean }): ViewPlan {
  const { graph, selected: notation, labels, file, opening, id, finish, phone, choice, editable } = prepareView(source, options, editing, 288);
  if (summary) {
    const subtitle = labels.members(graph.cards.filter(c => !c.junctionFor).length) + " · " + labels.links(graph.links.length);
    return drawing({ cards: [{ id: "summary", type: "node", title: options.title, subtitle }], links: [] },
      // A folded summary is a count, so it has no BPMN task symbol.
      { ...options, layout: "architecture", notation: notation === "bpmn" ? "simple" : notation, collapsed: [] });
  }
  const adapter = notation === "bpmn" ? createBpmn(options.bpmn, labels.openCall, editable)
    : notation === "archimate" ? archimate(labels, editable) : notation === "simple" ? simple : atlas;
  if (portrait && phone) portrait.needed = true;
  const layout = options.portraitLayout ?? (phone ? portrait?.layout : undefined) ??
    (id === "file" ? file ? imported(file.positions, opening) : retainedFile(!options.collapsed?.length)
      : id === "timeline" ? timeline(labels, editable && !!choice) : id === "tree" && editable && choice ? retainedTree : layouts[id]);
  const plan = finish(adapter, layout, fit);
  // Give the live drawing a navigable group instead of an atomic image.
  // Attachment cards remain passive. The export keeps its original semantics.
  const names = new Map(graph.cards.filter(c => !c.attach && !c.junctionFor).map(c => {
    const title = c.title || labels.gateway(c.type) || c.id;
    return [c.id, notation !== "bpmn" && c.marker?.kind === "archimate"
      ? title + " · " + archimateMarkerLabel(c.marker.name, options.locale) : title];
  }));
  const children = plan.root.children?.map(shape => {
    const key = shape.attrs["data-card"];
    if (typeof key !== "string" || !names.has(key)) return shape;
    const name = names.get(key);
    const reason = shape.attrs["data-locked"] === "true" ? shape.attrs["aria-label"] : undefined;
    return { ...shape, attrs: { ...shape.attrs, role: "group", tabindex: 0, "aria-label": reason ? `${name} · ${reason}` : name,
      "aria-current": String(key === selected) } };
  });
  // One shared fold-toggle stylesheet for the live drawing (hover, focus ring,
  // 44 px hit rect). Serializers emit the same string for static output.
  const hasToggle = (shape: Shape): boolean =>
    shape.attrs["data-fold-button"] !== undefined || (shape.children ?? []).some(hasToggle);
  const styled = children !== undefined && children.some(hasToggle)
    ? [{ tag: "style" as const, attrs: {}, content: toggleStyle }, ...children]
    : children;
  return { ...plan, root: { ...plan.root, attrs: { ...plan.root.attrs, role: "group" }, children: styled ?? [] } };
}

/** A scroll surface supplied by a framework. Dimensions are in CSS pixels. */
export interface Surface {
  readonly clientWidth: number;
  readonly clientHeight: number;
  scrollLeft: number;
  scrollTop: number;
  setPointerCapture(id: number): void;
  hasPointerCapture(id: number): boolean;
  releasePointerCapture(id: number): void;
  style: { setProperty(key: string, value: string): void };
}
export interface PointerSample { clientX: number; clientY: number; pointerId: number; target?: unknown; pointerType?: string; shiftKey?: boolean }
export interface Target {
  closest(selector: string): { getAttribute(key: string): string | null } | null;
}

interface PageLanguageRoot {
  readonly lang: string;
}

interface PageLanguageObserver {
  observe(root: PageLanguageRoot, options: { attributes: true; attributeFilter: string[] }): void;
  disconnect(): void;
}

interface SurfaceEvents {
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

interface SurfaceDrawing {
  getBoundingClientRect(): { height: number };
}

interface SurfaceStyle {
  getPropertyValue(name: string): string;
  maxHeight: string;
  boxSizing: string;
  paddingTop: string;
  paddingBottom: string;
  borderTopWidth: string;
  borderBottomWidth: string;
  marginTop: string;
  marginBottom: string;
}

/** Browser measurement stays optional for server and headless hosts. */
interface MeasuredSurface extends Surface {
  querySelector?(selector: string): SurfaceDrawing | null;
  computedStyleMap?(): { get(name: string): { toString(): string } | undefined };
  ownerDocument?: SurfaceEvents & { defaultView: (SurfaceEvents & {
    getComputedStyle?(element: Surface | SurfaceDrawing): SurfaceStyle;
    innerHeight: number;
    visualViewport?: (SurfaceEvents & { height: number }) | null;
  }) | null };
}

/** One instance per mount. Rendering is pure, so speculative framework
 * renders can never replace the committed scene, handlers or focus. */
export class DiagramViewHost {
  private current?: ViewFrame;
  private pageRoot: PageLanguageRoot | undefined;
  private pageLanguage: string | undefined;
  private languageObserver: PageLanguageObserver | undefined;
  private echo: ViewSource | undefined;

  /** Mark only the exact accepted source as a continuation of this mount. */
  acceptScene(scene: ViewSource) { this.echo = scene; }
  private diagramIndex: number | undefined;
  private folds: readonly string[] | undefined;
  private summary = false;
  private placement: LayoutId | undefined;
  private focusId: string | undefined;
  private selected: string | undefined;
  private containerWidth: number | undefined;
  private portraitLayout: Layout | undefined;
  private portraitLoad: Promise<Layout> | undefined;
  private scale: number | "fit" | undefined;
  private stopMeasuring: (() => void) | undefined;
  private readonly touches = new Map<number, PointerSample>();
  private pinch: { distance: number; zoom: number } | undefined;
  private drag: (PointerSample & { left: number; top: number }) | undefined;
  private moved = false;
  private pending: ViewFrame | undefined;
  private tools: EditorTools | undefined;
  private notice: string | undefined;
  private returnFocus = false;
  // A parent can echo a snapshot, or continue to supply the opening source.
  // Retain only the last durable image between sessions on that source.
  private saved: { source: DiagramViewProps["scene"]; binding: ViewEditingCapability["binding"];
    snapshot: ViewSnapshot; scene: ViewSource } | undefined;

  constructor(private readonly invalidate: () => void) {}

  private savedFor(props: DiagramViewProps) {
    const saved = this.saved, binding = props.editing?.binding;
    if (saved?.source === props.scene && (!binding || (binding.storage === saved.binding.storage &&
        binding.project === saved.binding.project && binding.baseDigest === saved.binding.baseDigest))) return saved;
  }

  async edit(stage: EditorSurface, loadPanel: () => Promise<void>, schedule?: (callback: () => void, delay: number) => () => void) {
    if (this.tools) return this.tools.done();
    if (this.pending) {
      this.pending = undefined;
      this.invalidate();
      return;
    }
    const frame = this.current;
    const capability = frame && editingFor(frame.props);
    if (!frame?.plan || frame.error || !capability) return;
    this.pending = frame;
    this.notice = undefined;
    this.invalidate();
    const isCurrent = () => this.pending === frame || !!session && this.tools === session;
    let session: EditorTools | undefined;
    let diagnostic: string | undefined;
    try {
      const [entry] = await Promise.all([capability.load(capability.binding.profile), loadPanel()]);
      if (!isCurrent()) return;
      const saved = this.savedFor(frame.props);
      session = await entry.openTools(entry, capability, {
        stage, frame: () => this.current!, isCurrent, refresh: this.invalidate, schedule,
        zoom: factor => this.command(stage, "in", factor),
        error: message => { diagnostic = message; },
        snapshot: (snapshot, scene) => {
          if (!isCurrent()) return;
          const props = this.current!.props;
          if (!snapshot.dirty) {
            this.saved = { source: props.scene, binding: props.editing!.binding, snapshot, scene };
            this.folds = session!.collapsed;
            this.summary = session!.summary;
          }
          props.onSnapshot?.(snapshot);
        },
        close: reason => {
          if (!session || this.tools !== session) return;
          this.tools = undefined;
          this.returnFocus = reason === "user";
          if (reason !== "disposed") this.invalidate();
          this.current?.props.onDone?.(reason);
        },
      }, saved);
      if (!isCurrent() || this.pending !== frame) return session.dispose("revoked");
      this.tools = session;
    } catch {
      if (this.pending !== frame) return;
      this.notice = diagnostic ?? (frame.props.locale?.toLowerCase().startsWith("fr")
        ? "Impossible de charger l’éditeur. Réessayez." : "Could not load the editor. Try again.");
      frame.props.onEditorError?.(this.notice);
    } finally {
      if (this.pending === frame) {
        this.pending = undefined;
        this.invalidate();
      }
    }
  }

  dispose() {
    this.portraitLoad = undefined;
    this.stopMeasuring?.();
    this.stopMeasuring = undefined;
    this.touches.clear();
    this.pinch = undefined;
    this.languageObserver?.disconnect();
    this.languageObserver = undefined;
    this.pageRoot = undefined;
    this.pageLanguage = undefined;
    this.pending = undefined;
    this.tools?.dispose("disposed");
    this.drag = undefined;
  }

  render(input: DiagramViewProps): ViewFrame {
    const props = { ...input };
    if (props.locale === undefined && this.pageLanguage !== undefined) props.locale = this.pageLanguage;
    const labels = viewLabels(props.locale, props.labels);
    const title = props.title ?? labels.viewport;
    const previous = this.current?.props;
    const capability = editingFor(props);
    const editor = this.tools?.matches(props) ? this.tools : undefined;
    const same = !!previous && (previous.scene === props.scene || props.scene === this.echo || !!editor);
    const placement = same && previous.layout === props.layout && previous.notation === props.notation ? this.placement : undefined;
    try {
      const cached = same ? this.current?.file : undefined;
      const index = same ? this.diagramIndex : undefined;
      const source = editor?.scene ?? this.savedFor(props)?.scene
        ?? (cached && (index === undefined || index === cached.diagramIndex) ? cached
        : typeof props.scene === "string" ? readBpmn(props.scene, index)
        : isBpmnFile(props.scene) && index !== undefined ? readBpmn(props.scene.xml, index) : props.scene);
      const collapsed = editor?.collapsed ?? props.collapsed ?? (same && props.scene !== this.echo ? this.folds : undefined)
        ?? ("closed" in source ? source.closed : undefined) ?? [];
      const choice = "document" in source && source.authored?.choice;
      const options = { ...props, containerWidth: this.containerWidth, title, collapsed,
        ...(placement && { layout: placement }),
        ...((editor || capability || this.savedFor(props)) && choice && { layout: choice.layout, notation: choice.notation }) };
      const selected = editor ? editor.selection : props.selected === undefined && same ? this.selected : props.selected;
      const retained = "document" in source && source.authored;
      const summary = editor?.summary ?? (same && props.scene !== this.echo ? this.summary : !!retained && !!retained.summary);
      const drawingSource = retained && !!retained.summary !== summary
        ? { ...source, authored: { ...retained, summary } } : source;
      const portrait = { layout: this.portraitLayout, needed: false };
      let plan = drawing(drawingSource, options, selected, summary && !retained, typeof this.scale !== "number", !!(editor || capability), portrait);
      if (editor?.preview && this.current?.plan) {
        const { width, height, root } = this.current.plan;
        plan = { ...plan, width, height, root: { ...plan.root, attrs: root.attrs } };
      }
      const panel = editor?.panel(plan);
      if (editor && panel) plan = editor.decorate(plan);
      const controls: Control[] = [];
      const camera: CameraControl[] = [];
      const add = (action: CameraControl["action"], label: string, icon: CameraControl["icon"], text = label) => {
        controls.push({ action, label, text });
        if (capability) camera.push({ action, label, icon });
      };
      add("out", labels.zoomOut, "zoom-out", "−");
      add("in", labels.zoomIn, "zoom-in", "+");
      add("fit", labels.fit, "scan");
      add("actual", labels.realSize, "maximize-2");
      if (summary || plan.containers.length || capability) {
        if (summary || collapsed.some(id => plan.containers.includes(id))) add("fold", labels.expandAll, "unfold-vertical");
        else add("fold", labels.collapseAll, "fold-vertical");
      }
      for (const { label } of plan.commands) controls.push({ action: "layout", label, text: label });
      const frame: ViewFrame = { title, props, plan, controls, collapsed, summary,
        ...(portrait.needed && !portrait.layout && { loadPortrait: true }), ...(isBpmnFile(source) && importInfo(source, labels)) };
      const fr = props.locale?.toLowerCase().startsWith("fr");
      if (capability) {
        const loading = !!this.pending && this.pending.props.scene === props.scene;
        const label = editor ? labels.done : loading ? (fr ? "Annuler" : "Cancel") : labels.edit;
        frame.edit = { label, loading, camera };
        if (panel) frame.panel = panel;
        else if (loading) frame.notice = fr ? "Chargement de l’éditeur…" : "Loading editor…";
        else if (same && this.notice) frame.notice = this.notice;
      } else if (props.editing) {
        frame.notice = isBpmnView(props.scene, props.notation) || props.editing.binding.profile.startsWith("bpmn@")
          ? bpmnReadOnly(props.locale)
          : !props.editing.enabled || !props.editing.binding.allowedActions.length
          ? (fr ? "Lecture seule. Vous n’avez pas l’autorisation de modifier ce dessin." : "Read only. You do not have permission to edit this drawing.")
          : (fr ? "Lecture seule. Ouvrez la vue et le projet correspondants." : "Read only. Open the matching project and view.");
      }
      return frame;
    } catch (error) {
      // An unsupported request must never leave a stale process on screen.
      if (error instanceof BpmnLayoutError) return {
        title, props, collapsed: [], controls: [], error: error.message,
        ...(props.editing && { notice: bpmnReadOnly(props.locale) }),
      };
      const reason = error instanceof ViewLimitError ? `ViewLimitError · ${error.limit} (${viewLimits[error.limit]})`
        : error instanceof Error ? `${error.name} · ${error.message}` : String(error);
      const message = labels.unavailable(reason);
      return { title, props, collapsed: [], controls: [],
        error: message.includes(reason) ? message : message + " · " + reason };
    }
  }

  commit(frame: ViewFrame, surface: Surface, focus: (id: string) => void) {
    const prev = this.current?.props;
    const openingSidebar = frame.panel && !this.current?.panel && surface.clientWidth < (this.containerWidth ?? 0);
    const replaced = !prev || (prev.scene !== frame.props.scene && frame.props.scene !== this.echo && !frame.panel);
    if (this.pending && (replaced || !frame.edit || frame.props.locale !== this.pending.props.locale ||
        frame.props.editing?.binding !== this.pending.props.editing?.binding)) {
      this.pending = undefined;
      this.invalidate();
    }
    if (replaced) this.notice = this.saved = undefined;
    if (this.tools && !frame.panel) this.tools.dispose(frame.edit ? "replaced" : "revoked");
    this.echo = undefined;
    if (replaced || this.current?.file?.diagramIndex !== frame.file?.diagramIndex) {
      this.diagramIndex = frame.file?.diagramIndex;
      if (this.drag && surface.hasPointerCapture(this.drag.pointerId))
        surface.releasePointerCapture(this.drag.pointerId);
      this.drag = undefined;
      this.touches.clear();
      this.pinch = undefined;
      this.moved = false;
      this.scale = this.selected = this.focusId = undefined;
      surface.scrollLeft = surface.scrollTop = 0;
    }
    if (replaced || prev.layout !== frame.props.layout || prev.notation !== frame.props.notation)
      this.placement = undefined;
    this.current = frame;
    surface.style.setProperty("--st-view-drawing-visibility", frame.loadPortrait ? "hidden" : "");
    if (frame.loadPortrait && !this.portraitLoad) {
      const pending = this.portraitLoad = loadPhoneLayout();
      void pending.then(layout => {
        if (this.portraitLoad !== pending) return;
        this.portraitLayout = layout;
        if (this.current?.loadPortrait) this.invalidate();
      }, () => {
        if (this.portraitLoad === pending) this.portraitLoad = undefined;
      });
    }
    if (openingSidebar) {
      this.scale = undefined;
      surface.scrollLeft = surface.scrollTop = 0;
    }
    this.observePageLanguage(surface, frame.props.locale);
    const document = (surface as MeasuredSurface).ownerDocument;
    const hostWindow = document?.defaultView;
    if (!this.stopMeasuring && hostWindow) {
      const measure = () => this.resize(surface);
      const viewport = hostWindow.visualViewport;
      hostWindow.addEventListener?.("resize", measure);
      viewport?.addEventListener?.("resize", measure);
      document?.addEventListener?.("fullscreenchange", measure);
      this.stopMeasuring = () => {
        hostWindow.removeEventListener?.("resize", measure);
        viewport?.removeEventListener?.("resize", measure);
        document?.removeEventListener?.("fullscreenchange", measure);
      };
    }
    // A draft may be discarded. Only Save changes the reader's retained folds.
    if (!frame.error && !frame.panel) {
      this.folds = frame.collapsed;
      this.summary = !!frame.summary;
    }
    this.resize(surface);
    this.tools?.committed(frame);
    if (this.returnFocus) {
      this.returnFocus = false;
      (surface as EditorSurface).parentElement?.querySelector(".st-diagramView-edit button")?.focus();
    }
    if (this.focusId !== undefined) focus(this.focusId);
    this.focusId = undefined;
  }

  private observePageLanguage(surface: Surface, renderedLocale: string | undefined) {
    const { ownerDocument } = surface as Surface & {
      ownerDocument?: {
        documentElement: PageLanguageRoot;
        defaultView: { MutationObserver?: new (update: () => void) => PageLanguageObserver } | null;
      };
    };
    const root = ownerDocument?.documentElement;
    if (root === this.pageRoot) return;
    this.languageObserver?.disconnect();
    this.pageRoot = root;
    const update = () => {
      const lang = root?.lang || undefined;
      if (lang === this.pageLanguage) return;
      this.pageLanguage = lang;
      this.invalidate();
    };
    const Observer = ownerDocument?.defaultView?.MutationObserver;
    if (root && Observer) {
      this.languageObserver = new Observer(update);
      this.languageObserver.observe(root, { attributes: true, attributeFilter: ["lang"] });
    }
    const lang = root?.lang || undefined;
    this.pageLanguage = lang;
    if (lang !== undefined && renderedLocale === undefined) this.invalidate();
  }

  chooseDiagram(index: number) {
    if (!this.current?.file?.diagrams[index] || index === this.current.file.diagramIndex) return;
    this.diagramIndex = index;
    this.summary = false;
    this.folds = this.placement = this.selected = this.focusId = undefined;
    this.invalidate();
  }

  private range(surface: Surface, plan: ViewPlan) {
    const element = surface as MeasuredSurface;
    const hostWindow = element.ownerDocument?.defaultView;
    const style = hostWindow?.getComputedStyle?.(element);
    const token = Number(style?.getPropertyValue("--st-component-diagramScene-maxDisplayScale"));
    const maxZoom = themedDisplayScale(plan.maxDisplayScale, token);
    const opening = Math.min(maxZoom, surface.clientWidth / plan.width);
    if (!hostWindow || !style) {
      const height = surface.clientHeight || Infinity;
      return { opening, minZoom: Math.min(opening, height / plan.height), maxZoom };
    }

    const pixels = (value: string) => value.endsWith("px") ? parseFloat(value) : 0;
    const drawing = element.querySelector?.(":scope > svg");
    const drawingStyle = drawing && hostWindow.getComputedStyle?.(drawing);
    const margins = drawingStyle ? pixels(drawingStyle.marginTop) + pixels(drawingStyle.marginBottom) : 0;
    const padding = pixels(style.paddingTop) + pixels(style.paddingBottom);
    const border = style.boxSizing === "border-box" ? pixels(style.borderTopWidth) + pixels(style.borderBottomWidth) : 0;
    const maximum = pixels(style.maxHeight);
    const viewHeight = hostWindow.visualViewport?.height ?? hostWindow.innerHeight;
    let height = Math.min(viewHeight, maximum ? maximum - (style.boxSizing === "border-box" ? padding + border : 0) : Infinity);
    // Auto height follows the SVG. Its current clientHeight is not a zoom limit.
    // A stage smaller or larger than its contents can also be constrained by
    // the surrounding layout (for example, a fullscreen flex panel).
    const fixedHeight = pixels(element.computedStyleMap?.().get("height")?.toString() ?? "");
    if (fixedHeight || drawing && Math.abs(surface.clientHeight - padding - margins - drawing.getBoundingClientRect().height) > 1)
      height = Math.min(height, surface.clientHeight - padding);
    const available = height - margins;
    return { opening, minZoom: available > 0 ? Math.min(opening, available / plan.height) : opening, maxZoom };
  }

  resize(surface: Surface) {
    const plan = this.current?.plan;
    if (!plan?.width || !surface.clientWidth) return;
    const changed = this.containerWidth !== surface.clientWidth &&
      (narrow(this.containerWidth) || narrow(surface.clientWidth) ||
        (plan.legend?.typeKey && this.containerWidth === undefined));
    this.containerWidth = surface.clientWidth;
    if (changed && !this.current?.error) this.invalidate();
    const range = this.range(surface, plan);
    if (typeof this.scale === "number") this.scale = clampZoom(this.scale, range);
    const zoom = this.scale === "fit" ? range.minZoom : this.scale ?? range.opening;
    const pinned = this.scale !== undefined || range.maxZoom < plan.maxDisplayScale;
    const editing = Boolean(this.tools || this.current?.panel);
    surface.style.setProperty("--st-view-width", pinned ? zoom * plan.width + "px" : "");
    surface.style.setProperty("--st-view-limit", this.scale === undefined ? "" : "100dvh");
    surface.style.setProperty("--st-view-touch", editing && this.scale !== undefined ? "none" : "");
    surface.style.setProperty("--st-diagram-zoom", String(zoom));
    this.scroll();
  }

  scroll() { this.tools?.measure(); }

  private change(ids: readonly string[], focusId?: string) {
    if (this.tools) return this.tools.fold(ids, focusId);
    const { props } = this.current!;
    this.focusId = focusId;
    this.folds = ids;
    props.onCollapsedChange?.(ids);
    this.invalidate();
  }

  command(surface: Surface, action: Command, factor?: number, origin?: number) {
    const frame = this.current;
    if (!frame?.plan || frame.error) return;
    if (action === "fold") {
      if (!frame.controls.some(control => control.action === "fold")) return;
      if (this.tools) return this.tools.foldAll();
      const { containers } = frame.plan;
      if (frame.summary || !containers.length) {
        this.summary = !frame.summary;
        return this.invalidate();
      }
      return this.change(frame.collapsed.some(id => containers.includes(id)) ? [] : containers);
    }
    if (action === "layout") {
      this.placement = frame.plan.commands[0]?.layout;
      this.invalidate();
      return;
    }
    const { opening, minZoom, maxZoom } = this.range(surface, frame.plan);
    const old = this.scale === "fit" ? minZoom : this.scale ?? opening;
    if (!old) return;
    this.scale = action === "fit" ? "fit" : action === "actual" ? maxZoom :
      clampZoom((origin ?? old) * (factor ?? (action === "in" ? ZOOM_STEP_RATIO : 1 / ZOOM_STEP_RATIO)),
        { minZoom, maxZoom });
    const ratio = (this.scale === "fit" ? minZoom : this.scale) / old;
    const x = surface.scrollLeft + surface.clientWidth / 2, y = surface.scrollTop + surface.clientHeight / 2;
    this.resize(surface);
    surface.scrollLeft = action === "fit" ? 0 : x * ratio - surface.clientWidth / 2;
    surface.scrollTop = action === "fit" ? 0 : y * ratio - surface.clientHeight / 2;
    this.scroll();
    if (narrow(surface.clientWidth)) this.invalidate();
  }

  activate(surface: Surface, target: Target, event: { preventDefault(): void; detail?: number; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }, key?: string) {
    const frame = this.current;
    if (!frame?.plan || frame.error || (!key && this.moved)) return;
    if (this.tools?.activate(target, event, key ?? (event.detail === 2 ? "DoubleClick" : undefined))) return event.preventDefault();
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

  down(surface: Surface, event: PointerSample & { button: number; pointerType: string }) {
    if (this.touches.size === 0) this.moved = false;
    const stage = surface as Surface & { matches?(selector: string): boolean; blur?(): void };
    // A touch on the SVG can leave the stage's earlier keyboard focus intact.
    if (stage.matches?.(":focus-visible")) stage.blur?.();
    if (this.tools?.down(event)) return;
    if (event.pointerType === "touch") {
      this.touches.set(event.pointerId, event);
      const plan = this.current?.plan;
      if (this.touches.size === 2 && plan) {
        const range = this.range(surface, plan);
        this.pinch = { distance: this.touchDistance(), zoom: this.scale === "fit" ? range.minZoom : this.scale ?? range.opening };
        this.moved = true;
      } else this.pinch = undefined;
      return;
    }
    if (event.button !== 0) return;
    this.drag = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY,
      left: surface.scrollLeft, top: surface.scrollTop };
  }
  move(surface: Surface, event: PointerSample & { buttons: number }) {
    if (this.tools?.move(event)) return;
    if (this.touches.has(event.pointerId)) {
      this.touches.set(event.pointerId, event);
      if (this.pinch && this.pinch.distance > 0)
        this.command(surface, "in", this.touchDistance() / this.pinch.distance, this.pinch.zoom);
      return;
    }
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
  up(event?: PointerSample) {
    if (event) {
      this.tools?.up(event);
      this.endTouch(event.pointerId);
    }
    this.drag = undefined;
  }
  lost(surface: Surface, id: number) {
    // A touch handle loses its implicit capture when the stage takes over.
    if (!surface.hasPointerCapture(id)) this.cancel(id);
  }
  cancel(id: number) { this.tools?.cancel(id); this.endTouch(id); this.drag = undefined; }

  private touchDistance() {
    const [a, b] = this.touches.values();
    return Math.hypot(a!.clientX - b!.clientX, a!.clientY - b!.clientY);
  }

  private endTouch(id: number) {
    if (this.touches.delete(id)) this.pinch = undefined;
  }
}
