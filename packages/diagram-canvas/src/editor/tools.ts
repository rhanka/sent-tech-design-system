/** Lazy, framework-independent interaction state for one retained reader.
 * The adapters render fields and report input. No browser globals or listeners. */
import type { OccurrenceRef, Point } from "@sentropic/diagram-core";
import type { ViewPlan, ViewSource } from "../views/index.js";
import type { DiagramViewProps, PointerSample, Surface, Target, ViewFrame } from "../views/host.js";
import { editingFor, sourceForView } from "../views/host.js";
import type { EditorAction, EditorDecision, EditorExitReason, EditorPack, EditorReason, EditorViewportState } from "./core/contracts.js";
import type { ViewAction, ViewBinding, ViewController, ViewEditingCapability, ViewSnapshot } from "./controller.js";
import { reason } from "./messages.js";
import { screenPoint, viewportFor, worldPoint, type ViewPart } from "./scene/view-parts.js";
import { PointerInput } from "./pointer.js";
import { bendAction, centre, linkHandles, type GestureHandle } from "./link-gestures.js";
import { BPMN_FILE_SCALE } from "../views/io/bpmn-coverage.js";
import { bpmnNameField } from "./packs/bpmn/gestures.js";

// Structural surface, in CSS pixels. Only requested on explicit activation.
interface Bounds { left: number; top: number; width: number; height: number }
interface NameTextTarget {
  getBoundingClientRect(): Bounds & { right: number };
  getAttribute(key: string): string | null;
  hasAttribute(key: string): boolean;
  querySelectorAll(selector: string): Iterable<NameTextTarget>;
}
interface InlineNameField {
  className: string;
  dataset: Record<string, string>;
  value: string;
  scrollHeight: number;
  style: Record<string, string>;
  setAttribute(key: string, value: string): void;
  focus(options: { preventScroll: boolean }): void;
  select(): void;
  remove(): void;
  addEventListener(type: "input" | "blur", listener: () => void): void;
  addEventListener(type: "keydown", listener: (event: { key: string; isComposing: boolean; shiftKey: boolean;
    stopPropagation(): void; preventDefault(): void }) => void): void;
}
interface NameSurface extends EditorSurface {
  ownerDocument: { createElement(tag: "textarea"): InlineNameField; defaultView: {
    devicePixelRatio: number;
    getComputedStyle(target: NameTextTarget): { fontFamily: string; fontSize: string; fontWeight: string };
  } | null };
  querySelector(selector: string): NameTextTarget | null;
  append(field: InlineNameField): void;
}
export interface EditorSurface extends Surface {
  getBoundingClientRect(): Bounds;
  querySelector(selector: string): { getBoundingClientRect(): Bounds } | null;
  readonly ownerDocument: { readonly defaultView: { devicePixelRatio: number } | null };
  readonly parentElement: { querySelector(selector: string): { focus(options?: { preventScroll: boolean }): void } | null } | null;
}
interface Bridge {
  stage: EditorSurface;
  isCurrent(): boolean;
  frame(): ViewFrame;
  refresh(): void;
  zoom(factor: number): void;
  error(message: string): void;
  snapshot(snapshot: ViewSnapshot, scene: ViewSource): void;
  close(reason: EditorExitReason): void;
}
type Entry = { pack: EditorPack; attach: typeof ViewController.attach };
type Option = { value: string; label: string; disabled?: boolean };
const icons = {
  add: "plus", connect: "link", links: "list", undo: "undo-2", redo: "redo-2", save: "save",
  create: "plus", join: "link", cancel: "close", rename: "pencil", retype: "shapes", remove: "trash",
  ArrowLeft: "arrow-left", ArrowRight: "arrow-right", ArrowUp: "arrow-up", ArrowDown: "arrow-down",
  collapse: "chevron-down", expand: "chevron-up",
} as const;
type Button = {
  id: string; label: string; icon?: typeof icons[keyof typeof icons];
  variant: "primary" | "secondary" | "danger"; disabled: boolean;
  pressed?: boolean; expanded?: boolean; run(): void;
};
type Field = {
  id: string; label: string; value: string; options?: Option[]; action?: Button; set(value: string): void;
};
export interface ToolPanel {
  label: string;
  modes: Button[];
  history: Button[];
  save: Button;
  disclosure: Button;
  empty: boolean;
  confirm: boolean;
  fields: Field[];
  actions: Button[];
  handles: { id: string; kind: string; name: string; left: number; top: number }[];
  status: string;
  refusal: string;
  hint: string;
  key(event: { key: string; target: unknown; preventDefault(): void; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): void;
}

function measure(stage: EditorSurface, plan: ViewPlan) {
  const surface = stage.getBoundingClientRect(), svg = stage.querySelector("svg")?.getBoundingClientRect();
  if (!svg?.width || !svg.height) return;
  const { scrollLeft, scrollTop, clientWidth: width, clientHeight: height } = stage;
  return viewportFor(plan, { width, height, scrollLeft, scrollTop,
    devicePixelRatio: stage.ownerDocument.defaultView?.devicePixelRatio ?? 1,
    svg: { x: svg.left - surface.left + scrollLeft, y: svg.top - surface.top + scrollTop, width: svg.width, height: svg.height },
  });
}

export async function openTools(entry: Entry, capability: ViewEditingCapability, bridge: Bridge,
  saved?: { snapshot: ViewSnapshot; scene: ViewSource }) {
  const { props, plan, collapsed } = bridge.frame();
  const viewport = measure(bridge.stage, plan!);
  const binding = saved ? { ...capability.binding, project: saved.snapshot.project, baseDigest: saved.snapshot.head.projectDigest }
    : capability.binding;
  let tools: EditorTools;
  const editor = await entry.attach({
    ...capability, pack: entry.pack, binding, scene: saved?.scene ?? props.scene, slot: bridge.stage,
    collapsed: collapsed as OccurrenceRef[], summary: !!bridge.frame().summary, ...(props.locale && { locale: props.locale }),
    viewport: viewport ?? { width: 0, height: 0, scrollLeft: 0, scrollTop: 0, devicePixelRatio: 1, transform: { x: 0, y: 0, zoom: 1 } },
    isCurrent: bridge.isCurrent,
    onSnapshot: snapshot => tools.receive(snapshot),
    onDone: exit => bridge.close(exit),
    onError: error => bridge.error(error.message),
  });
  tools = new EditorTools(editor, bridge, capability.binding, viewport);
  return tools;
}

type Mode = "inspect" | "add" | "connect" | "links";
type CardFields = { name: string; type: string };
type AddFields = CardFields & { search: string; parent: string; operator: "and" | "or" };
type Direction = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
const directions = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"] as const;
const keyOf = (target: Target, name: string) => target.closest("[" + name + "]")?.getAttribute(name);
const selector = (key: string, id: string) => '[' + key + '="' + id.replace(/["\\]/g, "\\$&") + '"]';
type EndHandle = GestureHandle & { kind: "source" | "target" };
const endpoint = (handle: GestureHandle): handle is EndHandle => handle.kind === "source" || handle.kind === "target";

export class EditorTools {
  private snapshot: ViewSnapshot;
  private durable: ViewSnapshot;
  private locale: string | undefined;
  private readonly pointers: PointerInput;
  private readonly initial: DiagramViewProps["scene"];
  private readonly viewId;
  private source: ViewSource;
  private viewport: EditorViewportState | undefined;
  private mode: Mode = "inspect";
  private confirming = false;
  private folded = false;
  private selected: OccurrenceRef | undefined;
  private focus: string | undefined;
  private opening = true;
  private search = "";
  private name = "";
  private type = "";
  private parent = "";
  private operator: "and" | "or" = "and";
  private readonly edits = new Map<OccurrenceRef, Partial<CardFields>>();
  private addDraft: AddFields | undefined;
  private ends: OccurrenceRef[] = [];
  private linkChoices: OccurrenceRef[] = [];
  private saving = false;
  private message = "";
  private refusal: EditorReason | undefined;
  private handleDrag: { handle: GestureHandle; pointer: number; start: Point; at?: Point } | undefined;
  private reconnecting: EndHandle | undefined;
  private nameField: InlineNameField | undefined;
  private ignoreClick = false;
  private lastTap: { id: string; time: number } | undefined;
  preview: ViewSource | undefined;

  constructor(private readonly editor: ViewController, private readonly bridge: Bridge, private binding: ViewBinding,
    viewport: EditorViewportState | undefined) {
    const { props, plan } = bridge.frame();
    this.locale = props.locale;
    this.initial = props.scene;
    this.viewId = binding.activeViewId;
    this.durable = this.snapshot = editor.snapshot();
    this.source = sourceForView(this.snapshot.project, this.viewId);
    this.viewport = viewport;
    this.pointers = new PointerInput(bridge.stage, editor, {
      tap: target => this.tap(target),
      zoom: bridge.zoom, parts: () => this.parts, connect: () => this.mode === "connect" && !this.ends.length ? this.type : "",
      preview: scene => { this.preview = scene; bridge.refresh(); },
      result: result => this.result(result),
    });
    const id = props.selected ?? plan?.root.children?.find(c => c.attrs["aria-current"] === "true")?.attrs["data-card"];
    this.select(typeof id === "string" ? this.view.entityOccurrences[id]?.id : undefined);
    this.focus = this.selected ? this.cardFocus(this.selected) : ".st-diagramView-stage";
  }

  private get view() { return this.snapshot.project.views[this.viewId]!; }
  private get plan() { return this.bridge.frame().plan!; }
  private get parts() { return this.editor.parts(this.plan); }
  private get bpmn() { return this.binding.profile === "bpmn@3"; }
  private t(en: string, fr: string) { return this.locale?.toLowerCase().startsWith("fr") ? fr : en; }
  private cardFocus(id: string) { return '[data-card="' + id.replace(/["\\]/g, "\\$&") + '"]'; }
  get selection() { return this.selected; }
  get collapsed() { return this.editor.collapsed; }
  get summary() { return this.editor.summary; }
  get scene() { return this.preview ?? this.source; }

  matches(props: DiagramViewProps) {
    const next = editingFor(props)?.binding, old = this.binding;
    return !!next && old.storage === next.storage && old.actor === next.actor &&
      old.activeViewId === next.activeViewId && old.coverage === next.coverage && old.projectId === next.projectId &&
      old.profile === next.profile && old.packVersion === next.packVersion &&
      (props.scene === this.initial || next.project === this.snapshot.project || next.project === old.project);
  }

  receive(snapshot: ViewSnapshot) {
    this.snapshot = snapshot;
    if (!snapshot.dirty) this.durable = snapshot;
    this.source = sourceForView(snapshot.project, this.viewId);
    this.bridge.snapshot(snapshot, this.source);
  }

  committed(frame: ViewFrame) {
    // Localize only the committed session. A speculative render must never
    // change the active controller, draft, field values or focus.
    if (this.locale !== frame.props.locale) {
      this.locale = frame.props.locale;
      this.editor.updateLocale(this.locale);
      if (this.message) this.message = this.t("Saved", "Enregistré");
      if (this.refusal) this.refusal = reason(this.locale, this.refusal.code);
      this.bridge.refresh();
    }
    const next = frame.props.editing!.binding;
    if (next !== this.binding) {
      const changed = this.binding.allowedActions.join() !== next.allowedActions.join();
      this.editor.updateBinding(next);
      this.binding = next;
      if (changed && this.bridge.isCurrent()) {
        this.pointers.reset();
        this.resetHandles();
        this.closeName(false);
        this.select(this.selected);
        this.snapshot = this.editor.snapshot();
        this.bridge.refresh();
      }
    }
    if (!this.bridge.isCurrent()) return;
    if (!this.preview && frame.plan) this.editor.updateDrawing(frame.plan);
    if (this.selected && !this.view.relationOccurrences[this.selected]) {
      const visible = this.editor.focus(this.plan, this.selected);
      if (visible !== this.selected) {
        this.select(visible);
        this.focus = visible ? this.cardFocus(visible) : ".st-diagramView-stage";
        this.bridge.refresh();
      }
    }
    if (this.focus) {
      const selector = this.focus;
      this.focus = undefined;
      this.bridge.stage.parentElement?.querySelector(selector)?.focus({ preventScroll: this.opening });
      this.opening = false;
    }
  }

  measure() {
    if (this.preview || !this.bridge.frame().plan) return;
    const next = measure(this.bridge.stage, this.plan);
    if (!next || JSON.stringify(next) === JSON.stringify(this.viewport)) return;
    this.viewport = next;
    this.editor.updateViewport(next);
    this.bridge.refresh();
  }

  dispose(reason: EditorExitReason) {
    this.pointers.reset();
    this.closeName(false);
    this.resetHandles();
    this.editor.dispose(reason);
  }

  done() {
    if (this.saving) return;
    if (!this.dirty) return this.dispose("user");
    // Keep the current form intact until the user chooses how to leave.
    this.pointers.reset();
    this.confirming = true;
    this.folded = false;
    this.focus = '[data-action="cancel"] button';
    this.bridge.refresh();
  }

  private keepEditing() {
    this.confirming = false;
    this.focus = this.mode === "add" && this.type === "junction" ? '[data-field="operator"] select'
      : this.mode === "add" || (this.selected && this.mode === "inspect")
      ? '[data-field="name"] input' : ".st-diagramView-stage";
    this.bridge.refresh();
  }

  private get pendingAdd() {
    const draft = this.mode === "add" ? this.addFields : this.addDraft;
    return draft && (draft.type === "junction" || !!draft.name) ? draft : undefined;
  }

  private get addFields(): AddFields {
    const { name, type, search, parent, operator } = this;
    return { name, type, search, parent, operator };
  }

  private get dirty() { return this.snapshot.dirty || !!this.pendingAdd || this.edits.size > 0; }

  private setEdit(id: OccurrenceRef, field: keyof CardFields, value?: string) {
    const edit = this.edits.get(id) ?? {};
    if (value === undefined) delete edit[field];
    else edit[field] = value;
    if (edit.name !== undefined || edit.type !== undefined) this.edits.set(id, edit);
    else this.edits.delete(id);
  }

  private applyEdit(change: Extract<ViewAction, { kind: "rename" | "change-type" }>) {
    const decision = this.editor.perform(change);
    if (decision.status === "accepted") this.setEdit(change.id, change.kind === "rename" ? "name" : "type");
    return decision;
  }

  private applyPendingName(id: OccurrenceRef, name?: string) {
    if (name === undefined) return;
    if (name === this.label(id)) this.setEdit(id, "name");
    else return this.applyEdit({ kind: "rename", id, name });
  }

  private applyPendingEdits() {
    for (const [id, { name, type }] of this.edits) {
      const rename = this.applyPendingName(id, name);
      if (rename && rename.status !== "accepted") return rename;
      if (type) {
        const entity = this.view.entityOccurrences[id]?.entity;
        if (entity && this.snapshot.project.document.entities[entity]?.type === type) this.setEdit(id, "type");
        else {
          const decision = this.applyEdit({ kind: "change-type", id, type });
          if (decision.status !== "accepted") return decision;
        }
        if (this.mode === "inspect" && this.selected === id) this.type = "";
      }
    }
  }

  private setViewChoice(action: Extract<ViewAction, { kind: "set-layout" | "set-notation" }>) {
    this.pointers.reset();
    const refused = this.applyPendingEdits();
    if (refused) return this.result(refused);
    this.result(this.editor.perform(action));
    this.focus = action.kind === "set-layout" ? '[data-field="layout"] select' : '[data-field="notation"] select';
  }

  private remove(id: OccurrenceRef) {
    const decision = this.editor.perform({ kind: "remove", id });
    if (decision.status === "accepted") this.edits.delete(id);
    this.result(decision);
  }

  private discard() {
    // The parent may be echoing the latest draft back as its scene.
    // Restore the last accepted image without writing or creating a gesture.
    this.bridge.frame().props.onSnapshot?.(this.durable);
    this.dispose("user");
  }

  private label(id: OccurrenceRef) {
    const project = this.snapshot.project, e = this.view.entityOccurrences[id], r = this.view.relationOccurrences[id];
    const entity = e && project.document.entities[e.entity];
    const value = entity ? entity.attributes[this.bpmn ? bpmnNameField(entity.type) : "name"] :
      r ? project.document.relations[r.relation]?.attributes[this.bpmn ? "name" : "label"] : undefined;
    return value?.kind === "text" ? value.value : r?.label ?? "";
  }

  private select(id?: OccurrenceRef) {
    if (this.mode === "add") this.addDraft = this.addFields;
    this.selected = id;
    this.confirming = false;
    this.folded = false;
    this.name = id ? this.edits.get(id)?.name ?? this.label(id) : "";
    this.type = id ? this.edits.get(id)?.type ?? "" : "";
    this.mode = "inspect";
    this.ends = [];
    this.linkChoices = [];
    this.reconnecting = undefined;
    this.editor.cancelGesture();
  }

  private choose(id?: OccurrenceRef, focus = true) {
    this.select(id);
    this.clearFeedback();
    if (focus) this.focus = id && this.view.entityOccurrences[id] ? this.cardFocus(id) : ".st-diagramView-stage";
    if (id) this.bridge.frame().props.onSelect?.(id);
    this.bridge.refresh();
  }

  private start(mode: Mode) {
    this.pointers.reset();
    this.select(this.selected);
    this.clearFeedback();
    this.mode = mode;
    if (mode === "add") {
      const draft = this.addDraft;
      this.name = draft?.name ?? "";
      this.search = draft?.search ?? "";
      this.parent = draft?.parent ?? "";
      this.operator = draft?.operator ?? "and";
      this.type = draft?.type ?? this.editor.palette()[0]?.id ?? "";
      this.focus = '[data-field="search"] input';
    } else if (mode === "connect") {
      this.type = this.editor.relationKinds([])[0]?.relationType ?? "";
    } else if (mode === "links") {
      this.focus = '[data-field="link"] select';
    }
    this.bridge.refresh();
  }

  private clearFeedback() {
    this.refusal = undefined;
    this.message = "";
  }

  private fail(detail: EditorReason) {
    this.refusal = detail;
    this.message = "";
    this.bridge.refresh();
  }

  private result(result: EditorDecision | { status: "started" }) {
    if (result.status === "refused" || result.status === "conflict") return this.fail(result.reason);
    this.clearFeedback();
    if (result.status === "accepted") {
      const change = this.snapshot.change;
      const added = change?.action === "add" && change.affected.find(id => this.view.entityOccurrences[id]);
      const id = added ? this.view.entityOccurrences[added]!.id : this.selected;
      const visible = id && (this.view.entityOccurrences[id] || this.view.relationOccurrences[id]) ? id : undefined;
      this.select(visible);
      if (change?.action === "fold" || change?.action === "undo" || change?.action === "redo")
        this.bridge.frame().props.onCollapsedChange?.(this.collapsed);
      if (visible && this.view.entityOccurrences[visible]) this.focus = this.cardFocus(visible);
      else this.focus = ".st-diagramView-stage";
      if (added && visible) this.bridge.frame().props.onSelect?.(visible);
    }
    this.bridge.refresh();
  }

  private async save() {
    if (this.saving) return;
    const close = this.confirming;
    const refused = this.applyPendingEdits();
    if (refused) return this.result(refused);
    const add = close ? this.pendingAdd : undefined;
    if (add) {
      const decision = this.createCard(add);
      if (decision.status !== "accepted") return this.result(decision);
      this.result(decision);
      this.focus = undefined;
    }
    this.saving = true;
    this.confirming = close;
    this.refusal = undefined;
    this.bridge.refresh();
    const saved = await this.editor.save();
    if (!this.bridge.isCurrent()) return;
    this.saving = false;
    if (saved.status !== "saved") {
      if (close) this.focus = '[data-action="cancel"] button';
      return this.fail(saved.reason);
    }
    if (close) return this.dispose("user");
    if (!this.dirty) this.message = this.t("Saved", "Enregistré");
    this.bridge.refresh();
  }

  fold(ids: readonly string[], focusId?: string) {
    if (focusId && !this.selected) this.select(this.view.entityOccurrences[focusId]?.id);
    this.result(this.editor.fold(ids as OccurrenceRef[]));
  }

  foldAll() {
    if (!this.confirming && !this.saving) this.result(this.editor.foldAll(!this.editor.summary && !this.collapsed.length));
  }

  private pick(id: OccurrenceRef) {
    if (this.mode !== "connect") return this.choose(id);
    if (!this.ends.length) {
      const result = this.editor.beginConnection(this.type, id);
      if (result.status === "started") this.ends = [id];
      return this.result(result);
    }
    if (this.multi) {
      const option = this.editor.targets(this.type, this.ends).find(end => end.occurrence === id);
      if (!option?.legal) return this.fail(option?.reasons[0] ?? reason(this.locale, "unsupported"));
      this.ends.push(id);
      this.refusal = undefined;
      return this.bridge.refresh();
    }
    this.ends = [];
    this.result(this.editor.finishConnection(id));
  }

  private get multi() { return this.binding.profile === "generic@2" && this.type === "association"; }

  private link(ids: OccurrenceRef[]) {
    if (ids.length === 1) return this.choose(ids[0], false);
    this.start("links");
    this.linkChoices = ids;
    this.bridge.refresh();
  }

  private tap(target: Target) {
    const id = keyOf(target, "data-handle") ?? keyOf(target, "data-label") ??
      keyOf(target, "data-outside") ?? keyOf(target, "data-card");
    const time = Date.now();
    const twice = id && this.lastTap?.id === id && time - this.lastTap.time < 400;
    this.lastTap = id && !twice ? { id, time } : undefined;
    this.activate(target, {}, twice ? "DoubleClick" : undefined);
  }

  private pointer(e: PointerSample): Point {
    const bounds = this.bridge.stage.getBoundingClientRect();
    return { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
  }

  private editableHandles(plan = this.plan): GestureHandle[] {
    const id = this.selected;
    if (!id || this.mode !== "inspect" || this.confirming || this.saving) return [];
    const edge = this.view.relationOccurrences[id];
    if (edge) {
      const link = plan.facts.links.find(l => l.originals?.length === 1 && l.originals[0] === id && l.member === undefined);
      if (!link || plan.root.children?.some(s => s.attrs["data-link"] === link.id && s.attrs["data-locked"])) return [];
      const waypoints = this.bpmn ? edge.waypoints?.slice(1, -1).map(p => ({ x: p.x * BPMN_FILE_SCALE, y: p.y * BPMN_FILE_SCALE })) :
        edge.waypoints?.length ? edge.waypoints : undefined;
      const binary = edge.endpoints.length === 2 && (edge.endpoints.every(e => e.role === "member") ||
        edge.endpoints.some(e => e.role === "source") && edge.endpoints.some(e => e.role === "target"));
      return linkHandles(id, link, waypoints, this.editor.can("move"), binary && this.editor.can("connect"));
    }
    if (!this.bpmn || !this.editor.can("move") || this.locked(id)) return [];
    const bounds = this.nameBounds(id);
    return bounds ? [{ id: id + ":name", occurrence: id, kind: "name", at: centre(bounds), bounds }] : [];
  }

  private locked(id: OccurrenceRef) {
    return this.plan.root.children?.some(s => s.attrs["data-card"] === id && s.attrs["data-locked"]);
  }

  private nameBounds(id: OccurrenceRef) {
    const outside = this.plan.facts.texts.find(t => t.id === id);
    if (outside) return outside.box;
    const lines = this.parts.filter(part => part.kind === "label" && part.occurrence === id).map(p => p.bounds);
    if (!lines.length) return;
    const x = Math.min(...lines.map(b => b.x)), y = Math.min(...lines.map(b => b.y));
    return { x, y, width: Math.max(...lines.map(b => b.x + b.width)) - x,
      height: Math.max(...lines.map(b => b.y + b.height)) - y };
  }

  private actionFor(handle: GestureHandle, at: Point, remove = false, tolerance?: number): ViewAction {
    if (handle.kind === "name") {
      const bounds = handle.bounds!;
      const authored = this.view.relationOccurrences[handle.occurrence]?.labelBounds ??
        this.view.entityOccurrences[handle.occurrence]?.labelBounds;
      const scale = this.bpmn ? BPMN_FILE_SCALE : 1;
      const width = authored ? authored.width : bounds.width / scale, height = authored ? authored.height : bounds.height / scale;
      return { kind: "move-label", id: handle.occurrence,
        bounds: { x: at.x / scale - width / 2, y: at.y / scale - height / 2, width, height } };
    }
    const action = bendAction(handle, at, remove, tolerance, this.bpmn);
    if (this.bpmn && action.kind === "route") {
      const raw = this.view.relationOccurrences[action.id]?.waypoints;
      const original = new Map(handle.points?.map((p, i) => [p, raw?.[i + 1]]));
      return { ...action, points: action.points.map((p, i) =>
        (i === 0 ? raw?.[0] : i === action.points.length - 1 ? raw?.at(-1) : original.get(p)) ??
        { x: p.x / BPMN_FILE_SCALE, y: p.y / BPMN_FILE_SCALE }) };
    }
    return action;
  }

  private commitHandle(action: ViewAction, focus?: string) {
    this.result(this.editor.perform(action));
    if (focus) this.focus = selector("data-handle", focus);
  }

  private resetHandles() {
    const drag = this.handleDrag;
    this.handleDrag = this.reconnecting = undefined;
    if (drag && this.bridge.stage.hasPointerCapture(drag.pointer)) this.bridge.stage.releasePointerCapture(drag.pointer);
  }

  private drop(at: Point) {
    const parts = this.parts.filter(p => p.kind === "port" || p.kind === "body");
    return parts.filter(({ kind, css: b }) => kind === "port"
      ? Math.abs(at.x - b.x - b.width / 2) <= 22 && Math.abs(at.y - b.y - b.height / 2) <= 22
      : at.x >= b.x && at.y >= b.y && at.x <= b.x + b.width && at.y <= b.y + b.height)
      .sort((a, b) => a.css.width * a.css.height - b.css.width * b.css.height)[0]?.occurrence;
  }

  private finishEnd(handle: EndHandle, to?: OccurrenceRef, at?: Point) {
    this.resetHandles();
    if (to) this.commitHandle({ kind: "reconnect", id: handle.occurrence, role: handle.kind, to, ...(at && { point: at }) }, handle.id);
    else this.fail(reason(this.locale, "end-required"));
  }

  down(e: PointerSample & { button: number; preventDefault?(): void }) {
    if (this.confirming || this.saving) return true;
    if (this.nameField && this.nameField === e.target) return true;
    if (this.handleDrag) {
      if (this.handleDrag.pointer !== e.pointerId) {
        this.resetHandles();
        this.ignoreClick = true;
        this.bridge.refresh();
      }
      return true;
    }
    this.ignoreClick = false;
    const target = e.target as Target;
    if (this.reconnecting && keyOf(target, "data-card")) return true;
    const id = keyOf(target, "data-handle");
    const label = keyOf(target, "data-label");
    const cardTitle = this.bpmn && (keyOf(target, "data-outside") ??
      (target.closest('[data-slot="title"]') && keyOf(target, "data-card")));
    const handle = (id || label || cardTitle) && this.editableHandles().find(h => id ? h.id === id :
      h.kind === "name" && (h.link?.id === label || h.occurrence === cardTitle));
    if (!handle || e.button !== 0 || !this.viewport) return this.pointers.down(e);
    this.pointers.reset();
    this.clearFeedback();
    this.handleDrag = { handle, pointer: e.pointerId, start: this.pointer(e) };
    return true;
  }

  move(e: PointerSample) {
    const drag = this.handleDrag;
    if (!drag || e.pointerId !== drag.pointer || !this.viewport) return this.pointers.move(e);
    const at = this.pointer(e);
    if (!drag.at && Math.hypot(at.x - drag.start.x, at.y - drag.start.y) < 4) return true;
    if (!drag.at) this.bridge.stage.setPointerCapture(e.pointerId);
    const start = worldPoint(this.viewport, drag.start), here = worldPoint(this.viewport, at);
    drag.at = drag.handle.kind === "name" ? { x: drag.handle.at.x + here.x - start.x, y: drag.handle.at.y + here.y - start.y } : here;
    if (endpoint(drag.handle)) this.reconnecting = drag.handle;
    this.bridge.refresh();
    return true;
  }

  up(e: PointerSample) {
    const drag = this.handleDrag;
    if (!drag || drag.pointer !== e.pointerId || !this.viewport) return this.pointers.up(e);
    this.resetHandles();
    if (!drag.at) {
      if (e.pointerType === "touch" && e.target) {
        this.tap(e.target as Target);
        this.ignoreClick = true;
      }
      return;
    }
    const at = this.pointer(e), world = worldPoint(this.viewport, at), start = worldPoint(this.viewport, drag.start);
    this.ignoreClick = true;
    if (endpoint(drag.handle)) this.finishEnd(drag.handle, this.drop(at), this.bpmn
      ? { x: world.x / BPMN_FILE_SCALE, y: world.y / BPMN_FILE_SCALE } : undefined);
    else {
      const point = drag.handle.kind === "name" ? { x: drag.handle.at.x + world.x - start.x, y: drag.handle.at.y + world.y - start.y } : world;
      this.commitHandle(this.actionFor(drag.handle, point, false, 7 / this.viewport.transform.zoom));
    }
    this.bridge.refresh();
  }

  cancel(id: number) {
    if (this.handleDrag?.pointer === id) {
      this.resetHandles();
      this.bridge.refresh();
    }
    this.pointers.cancel(id);
  }

  private shortcut(key: string, mods: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }) {
    if (this.saving || (this.confirming && key !== "Escape")) return false;
    if (key === "Escape") {
      this.resetHandles();
      this.pointers.reset();
      if (this.confirming) this.keepEditing();
      else this.choose(this.selected);
    } else if (key.toLowerCase() === "z" && (mods.ctrlKey || mods.metaKey)) {
      this.resetHandles();
      this.pointers.reset();
      this.result(mods.shiftKey ? this.editor.redo() : this.editor.undo());
    } else return false;
    return true;
  }

  activate(target: Target, mods: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }, key?: string) {
    if (target.closest("[data-inline-name]")) return false;
    if (this.confirming || this.saving) {
      if (key === "Escape") this.shortcut(key, mods);
      return key !== "Tab";
    }
    if (!key && this.ignoreClick) {
      this.ignoreClick = false;
      return true;
    }
    if (!key && this.pointers.consumeClick()) return true;
    const part = keyOf(target, "data-handle");
    const hit = part && this.parts.find(p => p.id === part);
    const gesture = part && this.editableHandles().find(handle => handle.id === part);
    const card = keyOf(target, "data-card") ?? keyOf(target, "data-outside");
    const drawing = keyOf(target, "data-link") ?? keyOf(target, "data-head") ?? keyOf(target, "data-label");
    const links = drawing ? this.editor.linksFor(this.plan, drawing).map(r => r.id) : [];
    const id = gesture ? gesture.occurrence : hit ? hit.occurrence : card ? this.view.entityOccurrences[card]?.id :
      links.length === 1 ? links[0] : this.selected;
    if (this.reconnecting) {
      if ((!key || key === "Enter" || key === " ") && (card || hit && hit.kind === "port") && id) {
        this.finishEnd(this.reconnecting, id);
        return true;
      }
      if (key && directions.includes(key as Direction)) {
        const cards = this.parts.filter(p => p.kind === "body");
        const current = cards.findIndex(p => p.occurrence === id);
        const delta = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
        const next = cards[(current + delta + cards.length) % cards.length]?.occurrence;
        if (next) this.bridge.stage.parentElement?.querySelector(this.cardFocus(next))?.focus();
        return true;
      }
    }
    if (id && (key === "F2" || key === "DoubleClick" || key === "Enter" && !gesture &&
        !target.closest("[data-toggle]") && this.mode === "inspect" && id === this.selected)) {
      if (this.openName(id, drawing ?? (gesture ? gesture.link?.id : undefined),
        gesture ? selector("data-handle", gesture.id) : undefined)) return true;
    }
    if (gesture && key !== "Tab") {
      if (endpoint(gesture) && (!key || key === "Enter" || key === " ")) {
        this.clearFeedback();
        this.reconnecting = gesture;
        this.bridge.refresh();
        return true;
      }
      if (key === "Delete" && gesture.kind === "bend") {
        this.commitHandle(this.actionFor(gesture, gesture.at, true));
        return true;
      }
      if (key && !endpoint(gesture) && directions.includes(key as Direction)) {
        const distance = 8 / (this.viewport?.transform.zoom ?? 1);
        const x = key === "ArrowLeft" ? -distance : key === "ArrowRight" ? distance : 0;
        const y = key === "ArrowUp" ? -distance : key === "ArrowDown" ? distance : 0;
        this.commitHandle(this.actionFor(gesture, { x: gesture.at.x + x, y: gesture.at.y + y }),
          gesture.kind === "segment" ? gesture.occurrence + ":bend:" + gesture.index : gesture.id);
        return true;
      }
      if (!key || key === " " || key === "Enter" || key === "Delete") return true;
    }
    if (key) {
      if (this.shortcut(key, mods)) return true;
      if (directions.includes(key as Direction)) {
        if (mods.shiftKey && id) {
          this.select(id);
          this.result(this.editor.nudge(id, key as Direction));
        } else {
          const cards = this.parts.filter(p => p.kind === "body");
          const index = cards.findIndex(p => p.occurrence === id);
          const delta = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
          const next = cards[index < 0 ? 0 : (index + delta + cards.length) % cards.length]?.occurrence;
          if (next) {
            if (this.mode !== "connect") this.choose(next);
            else this.bridge.stage.parentElement?.querySelector(this.cardFocus(next))?.focus();
          }
        }
        return true;
      }
      if (!this.bpmn && key.toLowerCase() === "c" && !mods.ctrlKey && !mods.metaKey) {
        this.start("connect");
        return true;
      }
      if (key === "Delete" && id) {
        this.remove(id);
        return true;
      }
      if (key !== "Enter" && key !== " ") return false;
    }
    if (drawing) {
      this.link(links);
      return true;
    }
    if (!id || (!key && !part && !card)) {
      if (this.mode === "inspect") this.choose();
      return true;
    }
    if (target.closest("[data-toggle]") || (key === " " && this.plan.containers.includes(id))) {
      const ids = this.collapsed;
      this.fold(ids.includes(id) ? ids.filter(k => k !== id) : [...ids, id], id);
      return true;
    }
    if (this.mode === "connect") this.pick(id);
    else {
      this.choose(id, key !== "Enter");
      if (key === "Enter") {
        this.focus = '[data-field="name"] input';
        this.bridge.refresh();
      }
    }
    return true;
  }

  private openName(id: OccurrenceRef, drawing?: string, focus?: string) {
    if (!this.editor.canRename(id) || this.locked(id) || this.nameField) return false;
    const stage = this.bridge.stage as NameSurface;
    if (!stage.ownerDocument?.createElement) return false;
    const link = drawing ?? this.plan.facts.links.find(l => l.originals?.length === 1 && l.originals[0] === id)?.id;
    const scope = link ? stage.querySelector(selector("data-label", link)) :
      stage.querySelector(selector("data-outside", id)) ?? stage.querySelector(this.cardFocus(id));
    const lines = Array.from(scope?.querySelectorAll(link || scope?.hasAttribute("data-outside") ? "text" : '[data-slot="title"]') ?? []);
    const fallback = (link ? stage.querySelector(selector("data-link", link)) : scope)?.getBoundingClientRect();
    if (!fallback) return false;
    this.select(id);
    this.focus = undefined;
    this.clearFeedback();
    const original = this.label(id);
    const field = stage.ownerDocument.createElement("textarea");
    const rects = lines.map(line => line.getBoundingClientRect());
    const frame = stage.getBoundingClientRect();
    const style = stage.ownerDocument.defaultView!.getComputedStyle(lines[0] ?? stage.querySelector("svg")!);
    const zoom = this.viewport?.transform.zoom ?? 1;
    const font = lines.length ? parseFloat(style.fontSize) * zoom : Math.max(13, 18 * zoom);
    const gap = rects.length > 1 ? Math.abs(rects[1]!.top - rects[0]!.top) : font * 1.22;
    const rotate = lines[0]?.getAttribute("transform")?.startsWith("rotate(-90 ") === true;
    const room = rotate ? stage.clientHeight : stage.clientWidth;
    const width = Math.min(room, Math.max(font * 4, 44,
      ...(rects.length ? rects.map(r => rotate ? r.height : r.width) : [fallback.width])));
    const center = rects.length ? (Math.min(...rects.map(r => r.left)) + Math.max(...rects.map(r => r.right))) / 2 :
      fallback.left + fallback.width / 2;
    const cross = rotate ? stage.clientWidth : stage.clientHeight;
    const height = Math.min(cross, Math.max(stage.clientWidth < 600 ? 44 : gap,
      gap * Math.max(lines.length, original.split("\n").length)));
    const top = Math.min(...rects.map(r => r.top), rects.length ? Infinity : fallback.top + fallback.height / 2 - height / 2);
    const bottom = Math.max(...rects.map(r => r.top + r.height), top + height);
    const position = (height: number) => {
      const w = rotate ? height : width, h = rotate ? width : height;
      const x = Math.max(0, Math.min(stage.clientWidth - w, center - frame.left - w / 2));
      const y = Math.max(0, Math.min(stage.clientHeight - h, rotate ? (top + bottom) / 2 - frame.top - h / 2 : top - frame.top));
      field.style.left = x + stage.scrollLeft + (w - width) / 2 + "px";
      field.style.top = y + stage.scrollTop + (h - height) / 2 + "px";
      field.style.height = height + "px";
    };
    field.className = "st-diagramView-inlineName";
    field.dataset.inlineName = "";
    field.setAttribute("aria-label", this.t("Name", "Nom"));
    field.value = original;
    field.style.width = width + "px";
    field.style.fontFamily = style.fontFamily;
    field.style.fontSize = font + "px";
    field.style.fontWeight = style.fontWeight;
    field.style.lineHeight = gap + "px";
    if (rotate) field.dataset.vertical = "";
    const anchor = lines[0]?.getAttribute("text-anchor") ?? scope?.getAttribute("text-anchor");
    if (anchor === "start" || anchor === "end") field.style.textAlign = anchor;
    position(height);
    field.addEventListener("input", () => {
      field.style.height = height + "px";
      position(Math.min(cross, Math.max(height, field.scrollHeight)));
    });
    field.addEventListener("keydown", event => {
      event.stopPropagation();
      if (event.isComposing || event.key !== "Escape" && (event.key !== "Enter" || event.shiftKey)) return;
      event.preventDefault();
      this.closeName(event.key === "Enter", id, original, focus ?? (link ? selector("data-link", link) : this.cardFocus(id)));
    });
    field.addEventListener("blur", () => this.closeName(true, id, original));
    this.nameField = field;
    stage.append(field);
    field.focus({ preventScroll: true });
    field.select();
    return true;
  }

  private closeName(commit: boolean, id?: OccurrenceRef, original?: string, restoreFocus?: string) {
    const field = this.nameField;
    if (!field) return;
    this.nameField = undefined;
    field.remove();
    if (commit && id && field.value !== original) {
      this.result(this.applyEdit({ kind: "rename", id, name: field.value }));
      this.focus = restoreFocus;
    } else if (restoreFocus) {
      this.focus = restoreFocus;
      this.bridge.refresh();
    }
  }

  /** Place a new item in a free row in an existing column, then extend the
   * drawing if necessary. Positions are measured, never screen coordinates. */
  private position(type: string, parent?: OccurrenceRef): Point {
    const boxes = this.plan.facts.boxes;
    const frame = boxes.find(b => b.id === parent)?.rect;
    const siblings = boxes.filter(b => b.parents.at(-1) === parent).map(b => b.rect);
    const size = this.editor.palette().find(i => i.id === type)?.defaultSize ?? { width: 220, height: 110 };
    const like = boxes.filter(b => b.type === type && !b.folded);
    const width = like.length ? Math.max(size.width, Math.min(...like.map(b => b.rect.width))) : size.width;
    const height = like.length ? Math.max(size.height, Math.min(...like.map(b => b.rect.height))) : size.height;
    const x = frame ? frame.x + 36 : 24, y = frame ? frame.y + 110 : 36;
    const xs = [...new Set([x, ...siblings.map(b => b.x)])].sort((a, b) => a - b);
    for (const left of xs) {
      if (siblings.every(r => r.x >= left + width + 32 || r.x + r.width + 32 <= left ||
          r.y >= y + height + 32 || r.y + r.height + 32 <= y)) return { x: left, y };
    }
    return { x, y: Math.max(y, ...siblings.map(b => b.y + b.height + 48)) };
  }

  private createCard(draft: AddFields) {
    const { type, name, operator } = draft;
    const parent = this.view.entityOccurrences[draft.parent]?.id;
    const decision = this.editor.perform({ kind: "add", type, at: this.position(type, parent), ...(parent && { parent }),
      ...(type === "junction" ? { operator } : { name }) });
    if (decision.status === "accepted") {
      this.addDraft = undefined;
      this.mode = "inspect";
    }
    return decision;
  }

  private handles(parts: ViewPart[], plan: ViewPlan): ToolPanel["handles"] {
    const v = this.viewport;
    if (!v || this.preview || this.confirming) return [];
    const connecting = this.mode === "connect" || !!this.reconnecting;
    const grips: ToolPanel["handles"] = parts.flatMap(p => {
      if (connecting ? p.kind !== "port" :
        p.kind !== "handle" || p.occurrence !== this.selected || this.locked(p.occurrence) || !this.editor.can("move")) return [];
      let x = p.css.x + p.css.width / 2, y = p.css.y + p.css.height / 2;
      if (connecting) {
        if (x < 0 || y < 0 || x > v.width || y > v.height) return [];
      } else {
        // A card can be wider than the phone at actual size. Keep the grip
        // on a visible edge, and clear of the name and fold toggle at fit.
        const box = parts.find(b => b.kind === "body" && b.occurrence === p.occurrence)!.css;
        if (box.x >= v.width || box.y >= v.height || box.x + box.width <= 0 || box.y + box.height <= 0) return [];
        const midX = box.x + box.width / 2, midY = box.y + box.height / 2;
        const seats = [
          { x: midX, y: box.y + box.height + 22 }, { x: midX, y: box.y - 22 },
          { x: box.x + box.width + 22, y: midY }, { x: box.x - 22, y: midY },
          { x: midX, y: Math.min(v.height - 22, box.y + box.height + 22) },
          { x: midX, y: Math.max(22, box.y - 22) },
          { x, y }, { x: box.x, y: midY }, { x: midX, y: box.y + box.height },
        ];
        const clear = seats.filter(s => s.x >= 22 && s.x <= v.width - 22 && s.y >= 22 && s.y <= v.height - 22 &&
          parts.every(({ kind, css: r }) => {
            if (kind === "toggle") return Math.abs(r.x + r.width / 2 - s.x) >= 44 || Math.abs(r.y + r.height / 2 - s.y) >= 44;
            return kind !== "label" || r.x + r.width <= s.x - 22 || r.x >= s.x + 22 ||
              r.y + r.height <= s.y - 22 || r.y >= s.y + 22;
          }));
        // Prefer free space over obscuring a short connector or its arrow.
        const seat = clear.find(s => parts.every(({ kind, css: r }) =>
          (kind !== "head" && kind !== "shaft") || r.x + r.width <= s.x - 22 || r.x >= s.x + 22 ||
          r.y + r.height <= s.y - 22 || r.y >= s.y + 22)) ?? clear[0];
        if (seat) ({ x, y } = seat);
      }
      return [{ id: p.id, kind: p.kind, name: connecting ? this.portName(p) : this.t("Move ", "Déplacer ") + p.accessibleName,
        left: Math.max(0, Math.min(x - 22, v.width - 44)) + v.scrollLeft,
        top: Math.max(0, Math.min(y - 22, v.height - 44)) + v.scrollTop }];
    });
    const names = {
      source: this.t("Move link start", "Déplacer le départ du lien"),
      target: this.t("Move link end", "Déplacer l’extrémité du lien"),
      segment: this.t("Add bend", "Ajouter un coude"),
      bend: this.t("Move bend", "Déplacer le coude"),
      name: this.t("Move name", "Déplacer le nom"),
    };
    const seats = grips.map(grip => ({ x: grip.left - v.scrollLeft + 22, y: grip.top - v.scrollTop + 22 }));
    for (const handle of this.editableHandles(plan)) {
      const point = screenPoint(v, handle.at);
      if (point.x < 0 || point.y < 0 || point.x > v.width || point.y > v.height) continue;
      const fit = (p: Point) => ({ x: Math.max(22, Math.min(v.width - 22, p.x)), y: Math.max(22, Math.min(v.height - 22, p.y)) });
      const clear = (p: Point) => seats.every(s => Math.abs(s.x - p.x) >= 44 || Math.abs(s.y - p.y) >= 44);
      const direction = handle.kind === "name" ? [-44, 44, 0] : [0, -44, 44];
      const label = handle.link?.label?.box ?? handle.bounds;
      const at = label && screenPoint(v, label);
      const missesLabel = (p: Point) => !at || !label || p.x + 22 <= at.x || p.y + 22 <= at.y ||
        p.x - 22 >= at.x + label.width * v.transform.zoom || p.y - 22 >= at.y + label.height * v.transform.zoom;
      const candidates = [0, -44, 44, -88, 88].flatMap(dx =>
        [...direction, -88, 88].map(dy => fit({ x: point.x + dx, y: point.y + dy })));
      const seat = candidates.find(p => clear(p) && missesLabel(p)) ?? candidates.find(missesLabel) ?? candidates.find(clear) ?? candidates[0]!;
      seats.push(seat);
      grips.push({ id: handle.id, kind: handle.kind, name: names[handle.kind],
        left: seat.x - 22 + v.scrollLeft, top: seat.y - 22 + v.scrollTop });
    }
    return grips;
  }

  decorate(plan: ViewPlan, handles: ToolPanel["handles"]): ViewPlan {
    const end = this.reconnecting;
    const options = end && new Map(this.editor.reconnectTargets(end.occurrence, end.kind).map(o => [o.occurrence, o.legal]));
    const drag = this.handleDrag;
    const movingName = drag?.at && drag.handle.kind === "name" ? drag : undefined;
    const moveName = (shape: ViewPlan["root"]): ViewPlan["root"] => {
      const offset = movingName && `translate(${movingName.at!.x - movingName.handle.at.x} ${movingName.at!.y - movingName.handle.at.y})`;
      return { ...shape, attrs: { ...shape.attrs, transform: offset + " " + (shape.attrs.transform ?? "") } };
    };
    const children = (plan.root.children ?? []).map(shape => {
      const card = shape.attrs["data-card"], link = shape.attrs["data-link"];
      if (movingName && (shape.attrs["data-label"] === movingName.handle.link?.id && movingName.handle.link ||
          shape.attrs["data-outside"] === movingName.handle.occurrence)) return moveName(shape);
      if (movingName && card === movingName.handle.occurrence) {
        const paintTitle = (part: ViewPlan["root"]): ViewPlan["root"] => part.attrs["data-slot"] === "title" ? moveName(part) :
          part.tag === "svg" ? { ...part, children: part.children?.map(paintTitle) ?? [] } : part;
        return { ...shape, children: shape.children?.map(paintTitle) ?? [] };
      }
      if (typeof card === "string" && options) return { ...shape, attrs: { ...shape.attrs,
        "data-reconnect-target": options.get(card as OccurrenceRef) ? "allowed" : "refused" } };
      if (typeof link !== "string" || shape.attrs["data-locked"]) return shape;
      const relation = plan.facts.links.find(l => l.id === link);
      if (!relation?.originals?.some(id => this.view.relationOccurrences[id])) return shape;
      return { ...shape, children: [{ tag: "polyline" as const, attrs: {
        "data-link-hit": "", points: relation.points.map(p => p.x + "," + p.y).join(" "),
      } }, ...shape.children ?? []], attrs: { ...shape.attrs, role: "group", tabindex: 0,
        "aria-label": relation.label?.text ?? this.t("Link", "Lien"),
        "data-chosen-link": relation.originals.includes(this.selected ?? "") ? "true" : undefined } };
    });
    if (this.viewport) {
      const viewport = this.viewport;
      const seats = new Map(handles.map(handle => [handle.id, handle]));
      const guides = this.editableHandles(plan).flatMap(handle => {
        const seat = seats.get(handle.id);
        if (!seat || handle.kind === "name") return [];
        const offset = { x: seat.left + 22 - viewport.scrollLeft, y: seat.top + 22 - viewport.scrollTop };
        const anchor = screenPoint(viewport, handle.at);
        if (Math.hypot(anchor.x - offset.x, anchor.y - offset.y) < 14) return [];
        const end = worldPoint(viewport, offset);
        return [{ tag: "line" as const, attrs: { "data-handle-guide": "", x1: handle.at.x, y1: handle.at.y, x2: end.x, y2: end.y } }];
      });
      if (guides.length) {
        const before = children.findIndex(shape => shape.attrs["data-link"] !== undefined);
        children.splice(before < 0 ? children.length : before, 0, ...guides);
      }
    }
    if (drag?.at && drag.handle.link) {
      const { handle, at } = drag;
      const points = [...handle.link!.points];
      const action = endpoint(handle) || handle.kind === "name" ? undefined : bendAction(handle, at, false, undefined, this.bpmn);
      if (endpoint(handle)) points[handle.kind === "source" ? 0 : points.length - 1] = at;
      else if (action?.kind === "route") points.splice(1, points.length - 2, ...(this.bpmn ? action.points.slice(1, -1) : action.points));
      if (handle.kind !== "name") children.push({ tag: "polyline", attrs: {
        "data-gesture-preview": "", points: points.map(p => p.x + "," + p.y).join(" "),
      } });
    }
    if (options) for (const part of this.parts) {
      if (part.kind !== "port" || !options.get(part.occurrence)) continue;
      const at = centre(part.bounds);
      children.push({ tag: "circle", attrs: { "data-reconnect-port": "", cx: at.x, cy: at.y, r: 8 } });
    }
    return { ...plan, root: { ...plan.root, children } };
  }

  private portName(part: ViewPart) {
    const port = this.snapshot.project.document.ports[this.view.portOccurrences[part.occurrence]!.port]!;
    const label = port.direction === "out" ? this.t("Output", "Sortie") : port.direction === "in" ?
      this.t("Input", "Entrée") : this.t("Port", "Port");
    return this.label(part.ownerOccurrence!) + " · " + label + (port.name && !["input", "output"].includes(port.name) ? " " + port.name : "");
  }

  panel(plan: ViewPlan): ToolPanel {
    const t = this.t.bind(this), editor = this.editor, parts = editor.parts(plan);
    const modes: Button[] = [], fields: Field[] = [], actions: Button[] = [];
    const confirm = this.confirming, mode = confirm ? "confirm" : this.mode, id = this.selected;
    const button = (id: keyof typeof icons | "discard", label: string, run: () => void, disabled = false,
      variant: Button["variant"] = "secondary"): Button => ({
        id, label, run, disabled: this.saving || disabled, variant,
        ...(id !== "discard" && !(id === "cancel" && confirm) && { icon: icons[id] }),
      });
    const field = (id: string, label: string, value: string, change: (value: string) => void, options?: Option[]) => {
      fields.push({ id, label, value, ...(options && { options }), set: next => {
        this.clearFeedback();
        change(next);
        this.bridge.refresh();
      } });
    };
    const add = t("Add", "Ajouter"), connect = t("Connect", "Relier"), links = t("Links", "Liens");
    const tab = (target: "add" | "connect" | "links", label: string) => ({
      ...button(target, label, () => this.start(mode === target ? "inspect" : target), confirm),
      pressed: mode === target,
    });
    const origins = new Map(editor.linksFor(plan).map(o => [o.id, o]));
    const allowed = (command: EditorAction) => editor.can(command);
    const controls = (command: EditorAction) => {
      if (!allowed(command)) return reason(this.locale, this.binding.allowedActions.includes(command) ? "coverage" : "denied").message;
      return "";
    };
    if (!this.bpmn) modes.push(tab("add", add), tab("connect", connect));
    if (origins.size) modes.push(tab("links", links));
    const history = [
      button("undo", t("Undo", "Annuler"), () => this.result(editor.undo()), confirm || !this.snapshot.canUndo),
      button("redo", t("Redo", "Rétablir"), () => this.result(editor.redo()), confirm || !this.snapshot.canRedo),
    ];
    const dirty = this.dirty;
    const save = button("save", confirm && this.pendingAdd
      ? t("Create & save", "Créer et sauver") : t("Save", "Enregistrer"), () => void this.save(),
      !confirm && !this.snapshot.dirty && !this.edits.size, "primary");
    const disclosure = {
      ...button(this.folded ? "expand" : "collapse",
        this.folded ? t("Show fields", "Voir les champs") : t("Hide fields", "Masquer champs"),
        () => { this.folded = !this.folded; this.bridge.refresh(); }),
      expanded: !this.folded,
    };
    const name = () => field("name", t("Name", "Nom"), this.name, value => {
      this.name = value;
      if (mode === "inspect" && id) this.setEdit(id, "name", value === this.label(id) ? undefined : value);
    });
    const cancel = button("cancel", mode === "confirm" ? t("Keep editing", "Poursuivre") : t("Cancel", "Fermer"),
      () => confirm ? this.keepEditing() : this.choose(id));
    const cards = parts.filter(p => p.kind === "body");
    const names = new Map<string, string>();
    const seen = new Map<string, number>(), counts = new Map<string, number>();
    for (const p of cards) {
      const label = p.accessibleName || t("Element", "Élément");
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    for (const p of cards) {
      const label = p.accessibleName || t("Element", "Élément");
      const index = (seen.get(label) ?? 0) + 1;
      seen.set(label, index);
      names.set(p.occurrence, counts.get(label)! > 1 ? label + " (" + index + ")" : label);
    }
    for (const p of parts) if (p.kind === "port") names.set(p.occurrence, this.portName(p));
    let hint = "";
    if (mode === "confirm") {
      actions.push(cancel, button("discard", t("Discard changes", "Abandonner"), () => this.discard(), false, "danger"));
    } else if (mode === "add") {
      const palette = editor.palette(this.search);
      hint = controls("add") || (!palette.length ? t("No matching types.", "Aucun type correspondant.") : "");
      field("search", t("Find a type", "Rechercher un type"), this.search, value => {
        this.search = value;
        this.type = editor.palette(value)[0]?.id ?? "";
      });
      field("type", t("Type", "Type"), this.type, v => this.type = v, palette.map(item => ({ value: item.id, label: item.label })));
      if (this.type === "junction") field("operator", t("Operator", "Opérateur"), this.operator,
        v => this.operator = v === "and" ? "and" : "or", [{ value: "and", label: t("AND", "ET") }, { value: "or", label: t("OR", "OU") }]);
      else name();
      const containers = new Set(editor.palette().filter(item => item.isContainer).map(item => item.id));
      const parents = plan.facts.boxes.filter(box => containers.has(box.type) && !box.folded);
      if (parents.length) field("parent", t("Group", "Groupe"), this.parent, value => this.parent = value,
        [{ value: "", label: t("No group", "Sans groupe") }, ...parents.map(p => ({ value: p.id, label: names.get(p.id)! }))]);
      actions.push(button("create", t("Create", "Créer"), () => this.result(this.createCard(this.addFields)), !this.type || !allowed("add"), "primary"), cancel);
    } else if (mode === "connect") {
      const kinds = editor.relationKinds([]);
      field("kind", t("Link type", "Type de lien"), this.type, v => {
        editor.cancelGesture();
        this.ends = [];
        this.type = v;
      }, kinds.map(kind => ({ value: kind.relationType, label: kind.label })));
      const targets = editor.targets(this.type, this.ends).filter(end => names.has(end.occurrence));
      const choices = targets.map(end => ({ value: end.occurrence, label: names.get(end.occurrence)! +
        (end.legal ? "" : " · " + end.reasons[0]?.message), disabled: !end.legal }));
      const prompt = this.ends.length ? t("Destination", "Destination") : t("Starting point", "Départ");
      field("end", prompt, "", value => { if (value) this.pick(value as OccurrenceRef); },
        [{ value: "", label: t("Choose…", "Choisir…") }, ...choices]);
      hint = controls("connect") || (this.ends.length ? this.ends.map(end => names.get(end)).join(" · ") + " — " +
        t("Choose the next end.", "Choisissez l’autre extrémité.") :
        t("Choose two elements on the drawing or in the list.", "Choisissez deux éléments sur le dessin ou dans la liste."));
      if (this.multi) actions.push(button("join", t("Join members", "Associer"), () =>
        this.result(editor.perform({ kind: "connect", type: this.type, ends: this.ends })), this.ends.length < 2, "primary"));
      actions.push(cancel);
    } else if (mode === "links") {
      const options = [...origins.values()].filter(o => !this.linkChoices.length || this.linkChoices.includes(o.id));
      field("link", links, "", value => { if (value) this.choose(value as OccurrenceRef, false); },
        [{ value: "", label: t("Choose a link…", "Choisir un lien…") }, ...options.map((o, i) => {
          const ends = this.view.relationOccurrences[o.id]!.endpoints.map(e => this.label(this.view.portOccurrences[e.occurrence]?.ownerOccurrence ?? e.occurrence));
          return { value: o.id, label: (i + 1) + ". " + o.name + " · " + ends.join(" → ") };
        })]);
      actions.push(cancel);
    } else {
      field("selection", t("Selection", "Sélection"), id ?? "", value => this.choose(this.view.entityOccurrences[value]?.id ??
        this.view.relationOccurrences[value]?.id), [{ value: "", label: t("Choose an element…", "Choisir un élément…") },
        ...cards.map(p => ({ value: p.occurrence, label: names.get(p.occurrence)! })),
        ...(id && origins.has(id) ? [{ value: id, label: origins.get(id)!.name }] : [])]);
      if (id) {
        const box = plan.facts.boxes.find(b => b.id === id);
        if (box?.type !== "junction" && (!this.bpmn || editor.canRename(id) && !this.locked(id))) {
          name();
          fields.at(-1)!.action = button("rename", t("Rename", "Renommer"), () =>
            this.result(this.applyEdit({ kind: "rename", id, name: this.name })), !allowed("edit-label"));
        }
        const types = editor.changeTypes(id);
        if (types.length) {
          const current = editor.palette().find(item => item.id === box?.type);
          field("type", t("Type", "Type"), this.type, v => {
            this.type = v;
            this.setEdit(id, "type", v || undefined);
          }, [
            { value: "", label: current?.label ?? t("Choose…", "Choisir…") },
            ...types.map(o => ({ value: o.targetType, label: o.label + (o.legal ? "" : " · " + o.reasons[0]?.message), disabled: !o.legal })),
          ]);
          fields.at(-1)!.action = button("retype", t("Change type", "Changer le type"), () =>
            this.result(this.applyEdit({ kind: "change-type", id, type: this.type })), !allowed("retype") || !this.type);
          if (types.every(o => !o.legal)) hint = types[0]?.reasons[0]?.message ?? "";
        }
        if (box && !this.locked(id) && allowed("move")) {
          const labels = [t("Left", "Gauche"), t("Right", "Droite"), t("Up", "Haut"), t("Down", "Bas")];
          directions.forEach((key, index) => actions.push(button(key, labels[index]!, () => this.result(editor.nudge(id, key)))));
        }
        if (!this.bpmn) actions.push(button("remove", t("Remove", "Retirer"), () => this.remove(id), !allowed("remove"), "danger"));
        hint ||= controls("edit-label") || (!this.bpmn ? controls("retype") || controls("remove") : "");
      } else hint = t("Select an element to edit it.", "Sélectionnez un élément à modifier.");
    }
    if (!confirm && (allowed("set-layout") || allowed("set-notation"))) {
      const state = this.snapshot.project.settings[this.viewId]!;
      const { layouts, notations } = editor.viewChoices();
      if (allowed("set-layout")) field("layout", t("Layout", "Disposition"), state.layout, value => {
        const option = layouts.find(option => option.value === value);
        if (!option) return;
        this.setViewChoice({ kind: "set-layout", layout: option.value });
      }, layouts.map(option => ({ value: option.value, disabled: this.saving || !!option.reason,
        label: option.reason ? option.label + " · " + option.reason.message : option.label })));
      if (allowed("set-notation")) field("notation", t("Notation", "Notation"), state.notation, value => {
        const option = notations.find(option => option.value === value);
        if (!option) return;
        this.setViewChoice({ kind: "set-notation", notation: option.value });
      }, notations.map(option => ({ ...option, disabled: this.saving })));
    }
    const status = this.saving ? t("Saving…", "Enregistrement…")
      : confirm ? t("Save changes before closing?", "Enregistrer avant de fermer ?") : this.message ||
      (dirty ? t("Not saved", "Non enregistré") : t("Editing", "En modification"));
    return { modes, history, save, disclosure, empty: !id && mode === "inspect", confirm,
      actions, fields, handles: this.handles(parts, plan), status, hint, refusal: this.refusal?.message ?? "",
      label: t("Editing tools", "Outils de modification"), key: e => {
        const target = e.target as Target;
        if (target.closest("input,select,textarea,[contenteditable]")) {
          if (e.key !== "Enter" || !target.closest('[data-field="name"]')) return;
          e.preventDefault();
          const apply = fields.find(f => f.id === "name")?.action ?? actions.find(a => a.id === "create");
          if (apply && !apply.disabled) apply.run();
        } else if (this.shortcut(e.key, e)) e.preventDefault();
      } };
  }
}
