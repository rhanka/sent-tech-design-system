/** Lazy, framework-independent interaction state for one retained reader.
 * The adapters render fields and report input. No browser globals or listeners. */
import type { OccurrenceRef, Point } from "@sentropic/diagram-core";
import type { Rect, Shape, ViewPlan, ViewSource } from "../views/index.js";
import type { DiagramViewProps, PointerSample, Surface, Target, ViewFrame } from "../views/host.js";
import { editingFor, sourceForView } from "../views/host.js";
import type { EditorAction, EditorDecision, EditorExitReason, EditorPack, EditorReason, EditorViewportState } from "./core/contracts.js";
import type { ViewAction, ViewBinding, ViewController, ViewEditingCapability, ViewSnapshot } from "./controller.js";
import { reason } from "./messages.js";
import { screenPoint, viewportFor, worldPoint, type ViewPart } from "./scene/view-parts.js";
import { PointerInput } from "./pointer.js";
import { bendAction, centre, handleRadius, linkHandles, nearestHandle, visibleHandles, type GestureHandle } from "./link-gestures.js";
import { BPMN_FILE_SCALE } from "../views/io/bpmn-coverage.js";
import { bpmnNameField } from "./packs/bpmn/gestures.js";
import { LABEL, textWidth } from "../views/text.js";
import { resizeEdges, type ResizeEdge } from "./resize.js";
import type { DeleteContents } from "./delete-model.js";
import { overlaps } from "./geometry.js";

function targetOutline(card: Shape): Shape | undefined {
  const body = card.children?.find(part => part.tag === "svg");
  const border = (body ?? card).children?.find(part =>
    part.attrs.stroke && part.attrs.stroke !== "none" &&
    ["rect", "circle", "ellipse", "polygon", "path"].includes(part.tag));
  if (!border) return;
  return { ...border, attrs: { ...border.attrs, "data-reconnect-outline": "", "stroke-dasharray": undefined } };
}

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
  defaultValue: string;
  value: string;
  scrollHeight: number;
  style: Record<string, string>;
  setAttribute(key: string, value: string): void;
  focus(options: { preventScroll: boolean }): void;
  select(): void;
  remove(): void;
  oninput: (() => void) | null;
  onblur: (() => void) | null;
  onkeydown: ((event: { key: string; isComposing: boolean; shiftKey: boolean;
    stopPropagation(): void; preventDefault(): void }) => void) | null;
}
interface NameSurface extends EditorSurface {
  ownerDocument: {
    createElement(tag: "textarea"): InlineNameField;
    createElement(tag: "canvas"): { getContext(kind: "2d"): { font: string; measureText(text: string): { width: number } } | null };
    defaultView: {
      devicePixelRatio: number;
      getComputedStyle(target: NameTextTarget): {
        fontFamily: string; fontSize: string; fontWeight: string; rx: string; fill: string; stroke: string; strokeWidth: string;
      };
    } | null;
  };
  querySelector(selector: string): NameTextTarget | null;
  append(field: InlineNameField): void;
}
export interface EditorSurface extends Surface {
  getBoundingClientRect(): Bounds;
  querySelector(selector: string): { getBoundingClientRect(): Bounds } | null;
  readonly ownerDocument: { readonly defaultView: { devicePixelRatio: number } | null };
  readonly parentElement: { querySelector(selector: string): { focus(options?: { preventScroll: boolean }): void } | null } | null;
  addEventListener?(type: "keydown" | "keyup", listener: (event: { key: string }) => void): void;
  addEventListener?(type: "focusout", listener: (event: { target: unknown }) => void): void;
  removeEventListener?(type: "keydown" | "keyup", listener: (event: { key: string }) => void): void;
  removeEventListener?(type: "focusout", listener: (event: { target: unknown }) => void): void;
}
interface Bridge {
  stage: EditorSurface;
  isCurrent(): boolean;
  frame(): ViewFrame;
  refresh(): void;
  schedule?: ((callback: () => void, delay: number) => () => void) | undefined;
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
interface DeleteDialog {
  title: string;
  group: string;
  choices: { value: DeleteContents; label: string }[];
  value: DeleteContents;
  warnings: string[];
  accept: string;
  cancel: string;
  disabled: boolean;
  pick(value: DeleteContents): void;
  apply(): void;
  dismiss(): void;
}
export interface ToolPanel {
  label: string;
  modes: Button[];
  history: Button[];
  save: Button;
  disclosure: Button;
  empty: boolean;
  confirm: boolean;
  deletion?: DeleteDialog;
  fields: Field[];
  actions: Button[];
  handles: { id: string; kind: string; name: string; left: number; top: number; dx?: number; dy?: number }[];
  reconnectNotice?: { message: string; left: number; top: number };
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
type HandleDrag = { handle: GestureHandle; pointer: number; start: Point; offset: Point; at?: Point; resize?: Rect | undefined };
const resizePoint = (box: Rect, edge: ResizeEdge): Point => {
  const side = resizeEdges[edge];
  return { x: box.x + box.width * (1 + side.x) / 2, y: box.y + box.height * (1 + side.y) / 2 };
};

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
  private deletion: { id: OccurrenceRef; contents: DeleteContents; sequence: number;
    preview: ReturnType<ViewController["previewDeletion"]> } | undefined;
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
  private reconnectNotice: { reason: EditorReason; at: Point } | undefined;
  private cancelNotice: (() => void) | undefined;
  private editingName: OccurrenceRef | undefined;
  private handleDrag: HandleDrag | undefined;
  private nudging: { id: string; sequence: number } | undefined;
  private cancelNudgeTimeout: (() => void) | undefined;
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
    const stage = bridge.stage;
    stage.addEventListener?.("keydown", this.interruptNudge);
    stage.addEventListener?.("keyup", this.releaseNudge);
    stage.addEventListener?.("focusout", this.blurNudge);
    this.pointers = new PointerInput(bridge.stage, editor, {
      tap: target => this.tap(target),
      zoom: bridge.zoom, parts: () => this.parts, connect: () => this.mode === "connect" && !this.ends.length ? this.type : "",
      preview: scene => { this.preview = scene; bridge.refresh(); },
      result: result => this.gestureResult(result),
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
      if (this.reconnectNotice) this.reconnectNotice.reason = reason(this.locale, this.reconnectNotice.reason.code);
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
        this.closeName(true);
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
    const stage = this.bridge.stage;
    stage.removeEventListener?.("keydown", this.interruptNudge);
    stage.removeEventListener?.("keyup", this.releaseNudge);
    stage.removeEventListener?.("focusout", this.blurNudge);
    this.endNudge();
    this.pointers.reset();
    this.closeName(false);
    this.resetHandles();
    this.clearFeedback();
    this.editor.dispose(reason);
  }

  done() {
    if (this.saving) return;
    if (this.deletion) return this.dismissDeletion();
    this.closeName(true);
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

  private get pendingName() { return !!this.nameField && this.nameField.value !== this.nameField.defaultValue; }

  private get dirty() { return this.snapshot.dirty || this.pendingName || !!this.pendingAdd || this.edits.size > 0; }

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
    if (this.saving || this.confirming || this.deletion || this.locked(id)) return;
    this.closeName(true);
    this.pointers.reset();
    this.resetHandles();
    const preview = this.editor.previewDeletion(id);
    if (!preview.hasContents) {
      if (preview.status !== "ready") return this.fail(preview.reason);
      if (!preview.warnings.length) return this.deleteSelection(id);
    }
    this.clearFeedback();
    this.deletion = { id, contents: "keep", sequence: this.snapshot.sequence, preview };
    this.bridge.refresh();
  }

  private deleteSelection(id: OccurrenceRef, contents?: DeleteContents, acknowledgeWarnings = false) {
    const decision = this.editor.perform({ kind: "delete-model", id, ...(contents && { contents }), acknowledgeWarnings });
    if (decision.status === "accepted") {
      for (const id of this.edits.keys()) if (!this.view.entityOccurrences[id] && !this.view.relationOccurrences[id]) this.edits.delete(id);
    }
    this.result(decision);
  }

  private dismissDeletion() {
    if (!this.deletion) return;
    this.deletion = undefined;
    this.bridge.refresh();
  }

  private deletionDialog(): DeleteDialog | undefined {
    const pending = this.deletion;
    if (!pending) return;
    const { id, contents, preview } = pending;
    return {
      title: preview.hasContents ? this.t("Delete the contents too?", "Supprimer aussi le contenu ?")
        : this.t("Delete this item?", "Supprimer cet élément ?"),
      group: this.bridge.frame().props.prefix + "-delete-contents",
      choices: preview.hasContents ? [
        { value: "keep", label: this.t("Keep the content", "Garder le contenu") },
        { value: "delete", label: this.t("Delete the content", "Supprimer le contenu") },
      ] : [],
      warnings: preview.status === "ready"
        ? [...new Set(preview.warnings.map(warning => this.t(warning.en, warning.fr)))]
        : [preview.reason.message],
      value: contents,
      accept: this.t("Confirm", "Valider"),
      cancel: this.t("Cancel", "Annuler"),
      disabled: preview.status !== "ready" || pending.sequence !== this.snapshot.sequence,
      pick: value => {
        this.deletion = { ...pending, contents: value, preview: this.editor.previewDeletion(id, value) };
        this.bridge.refresh();
      },
      apply: () => {
        if (preview.status !== "ready" || pending.sequence !== this.snapshot.sequence) return;
        this.deletion = undefined;
        this.deleteSelection(id, preview.hasContents ? contents : undefined, preview.warnings.length > 0);
      },
      dismiss: () => this.dismissDeletion(),
    };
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
    this.cancelNotice?.();
    this.cancelNotice = undefined;
    this.reconnectNotice = undefined;
    this.refusal = undefined;
    this.message = "";
  }

  private fail(detail: EditorReason) {
    this.refusal = detail;
    this.message = "";
    this.bridge.refresh();
  }

  private result(result: EditorDecision | { status: "started" }, restoreFocus = true) {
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
      if (restoreFocus) this.focus = visible && this.view.entityOccurrences[visible] ? this.cardFocus(visible) : ".st-diagramView-stage";
      if (added && visible) this.bridge.frame().props.onSelect?.(visible);
    }
    this.bridge.refresh();
  }

  private gestureResult(result: EditorDecision, restoreFocus = true) {
    if (result.status === "refused" && result.reason.code === "unchanged") return;
    this.result(result, restoreFocus);
  }

  private async save() {
    if (this.saving) return;
    const close = this.confirming;
    this.closeName(true);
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
    if (!this.editor.can("move") || this.locked(id)) return [];
    const handles: GestureHandle[] = [];
    const bounds = this.bpmn && this.nameBounds(id);
    if (bounds) handles.push({ id: id + ":name", occurrence: id, kind: "name", at: centre(bounds), bounds });
    const box = plan.facts.boxes.find(b => b.id === id);
    if (box && !box.strip && !box.hung && (box.container || this.bpmn)) {
      for (const key of Object.keys(resizeEdges)) {
        const resizeEdge = key as ResizeEdge;
        handles.push({ id: id + ":resize:" + resizeEdge, occurrence: id, kind: "resize", resizeEdge,
          at: resizePoint(box.rect, resizeEdge) });
      }
    }
    return handles;
  }

  private locked(id: OccurrenceRef) {
    return this.plan.root.children?.some(s => (s.attrs["data-card"] === id || s.attrs["data-link"] === id) && s.attrs["data-locked"]);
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

  private actionFor(handle: GestureHandle, at: Point, remove = false, tolerance?: number, fixedRatio = false): ViewAction {
    if (handle.resizeEdge) return { kind: "resize", id: handle.occurrence, edge: handle.resizeEdge, fixedRatio,
      delta: { x: at.x - handle.at.x, y: at.y - handle.at.y } };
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

  private commitHandle(action: ViewAction, focus?: string, restoreFocus = true) {
    this.gestureResult(this.editor.perform(action), restoreFocus);
    if (focus) this.focus = selector("data-handle", focus);
  }

  private endNudge() {
    this.cancelNudgeTimeout?.();
    this.cancelNudgeTimeout = this.nudging = undefined;
  }

  private releaseNudge = (event: { key: string }) => {
    if (!this.nudging || !directions.includes(event.key as Direction)) return;
    this.cancelNudgeTimeout?.();
    this.cancelNudgeTimeout = this.bridge.schedule?.(() => this.endNudge(), 500);
  };

  private interruptNudge = (event: { key: string }) => {
    if (!directions.includes(event.key as Direction)) this.endNudge();
  };

  private blurNudge = (event: { target: unknown }) => {
    if (this.nudging && keyOf(event.target as Target, "data-handle") === this.nudging.id) this.endNudge();
  };

  private nudgeHandle(gesture: GestureHandle, point: Point, fixedRatio = false) {
    if (this.nudging?.id !== gesture.id) this.endNudge();
    this.cancelNudgeTimeout?.();
    this.cancelNudgeTimeout = undefined;
    const before = this.nudging?.id === gesture.id ? this.nudging.sequence : undefined;
    const next = gesture.kind === "segment" ? gesture.occurrence + ":bend:" + gesture.index : gesture.id;
    const decision = this.editor.perform(this.actionFor(gesture, point, false, undefined, fixedRatio), before);
    this.gestureResult(decision, false);
    if (decision.status === "accepted") this.nudging = { id: next, sequence: decision.receipt.sequence };
    this.focus = selector("data-handle", next);
  }

  private resetHandles(release = true) {
    const drag = this.handleDrag;
    this.handleDrag = this.reconnecting = undefined;
    if (release && drag && this.bridge.stage.hasPointerCapture(drag.pointer)) this.bridge.stage.releasePointerCapture(drag.pointer);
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
    const point = at && this.bpmn ? { x: at.x / BPMN_FILE_SCALE, y: at.y / BPMN_FILE_SCALE } : undefined;
    const result = to && this.editor.perform({ kind: "reconnect", id: handle.occurrence, role: handle.kind, to, ...(point && { point }) });
    if (result && result.status !== "refused" && result.status !== "conflict") this.result(result, !at);
    else if (!result || result.reason.code !== "unchanged") {
      this.clearFeedback();
      this.reconnectNotice = { reason: result ? result.reason : reason(this.locale, "end-required"), at: at ?? handle.at };
      this.cancelNotice = this.bridge.schedule?.(() => {
        this.cancelNotice = undefined;
        this.reconnectNotice = undefined;
        if (this.bridge.isCurrent()) this.bridge.refresh();
      }, 4000);
    }
    this.focus = at ? undefined : selector("data-handle", handle.id);
    this.bridge.refresh();
  }

  private visibleHandles(plan: ViewPlan, handles = this.editableHandles(plan)) {
    const v = this.viewport;
    if (!v) return [];
    const screenBox = ({ x, y, width, height }: Rect) => ({
      ...screenPoint(v, { x, y }), width: width * v.transform.zoom, height: height * v.transform.zoom,
    });
    const own = handles.find(handle => handle.link)?.link;
    return visibleHandles(handles, p => screenPoint(v, p),
      [...plan.facts.links.flatMap(l => l !== own && l.label ? [l.label.box] : []), ...plan.facts.texts.map(t => t.box)].map(screenBox),
      v.width < 600, plan.facts.boxes.filter(box => !box.container || box.folded).map(box => screenBox(box.rect)),
      own?.label && screenBox(own.label.box));
  }

  private hitHandle(target: Target, at: Point) {
    const v = this.viewport!;
    const handles = this.editableHandles(), visible = this.visibleHandles(this.plan, handles);
    const screen = (point: Point) => screenPoint(v, point);
    const label = keyOf(target, "data-label"), outside = keyOf(target, "data-outside");
    const card = keyOf(target, "data-card");
    const drawing = keyOf(target, "data-link") ?? keyOf(target, "data-head");
    const directName = visible.find(h => h.kind === "name" &&
      (h.link ? h.link.id === label : h.occurrence === outside ||
        h.occurrence === card && target.closest('[data-slot="title"]')));
    if (target.closest("[data-toggle]")) {
      // The toggle's expanded touch area can cover a frame corner. The dot
      // itself starts a resize while the rest of that area still folds.
      return nearestHandle(visible.filter(h => h.resizeEdge &&
        Math.hypot(screen(h.at).x - at.x, screen(h.at).y - at.y) <= handleRadius.resize), at, screen);
    }
    if (target.closest("[data-call], button, [data-inline-name]")) return;
    if (!directName && (card || outside || label || drawing && !handles.some(h => h.link?.id === drawing))) {
      // Another item underneath the invisible padding remains selectable.
      return nearestHandle(visible.filter(h => h.kind !== "name" &&
        Math.hypot(screen(h.at).x - at.x, screen(h.at).y - at.y) <= (h.resizeEdge ? 12 : handleRadius[h.kind])), at, screen);
    }
    const segments = handles.filter(h => h.kind === "segment");
    const candidates = drawing ? [...visible, ...segments.filter(h => !visible.includes(h))] : visible;
    const nearest = nearestHandle(candidates, at, screen);
    if (directName) return nearest && nearest.kind !== "name" &&
      Math.hypot(screen(nearest.at).x - at.x, screen(nearest.at).y - at.y) <= handleRadius[nearest.kind] ? nearest : directName;
    // The selected shaft remains draggable through the gaps between controls,
    // including a segment whose midpoint is hidden by a name.
    return nearest ?? nearestHandle(segments, at, screen, true);
  }

  down(e: PointerSample & { button: number; preventDefault?(): void }) {
    if (this.confirming || this.deletion || this.saving) return true;
    if (this.nameField && this.nameField === e.target) return true;
    if (this.handleDrag) {
      if (this.handleDrag.pointer !== e.pointerId) {
        this.resetHandles(e.pointerType !== "touch");
        this.ignoreClick = true;
        this.bridge.refresh();
        return this.pointers.down(e);
      }
      return true;
    }
    this.ignoreClick = false;
    const target = e.target as Target;
    if (this.reconnecting && keyOf(target, "data-card")) return this.pointers.down(e, true);
    const at = this.pointer(e);
    const handle = e.button === 0 && this.viewport && this.hitHandle(target, at);
    if (!handle) return this.pointers.down(e);
    this.pointers.down(e, true);
    if (this.pointers.pinching) return true;
    this.clearFeedback();
    const world = worldPoint(this.viewport!, at);
    const offset = handle.kind === "name" || handle.kind === "bend" || handle.kind === "resize"
      ? { x: handle.at.x - world.x, y: handle.at.y - world.y } : { x: 0, y: 0 };
    this.handleDrag = { handle, pointer: e.pointerId, start: at, offset };
    return true;
  }

  move(e: PointerSample) {
    const drag = this.handleDrag;
    if (!drag || e.pointerId !== drag.pointer || !this.viewport) return this.pointers.move(e);
    this.pointers.trackHandle(e);
    const at = this.pointer(e);
    if (!drag.at && Math.hypot(at.x - drag.start.x, at.y - drag.start.y) < 4) return true;
    if (!drag.at) this.bridge.stage.setPointerCapture(e.pointerId);
    const here = worldPoint(measure(this.bridge.stage, this.plan) ?? this.viewport, at);
    drag.at = { x: here.x + drag.offset.x, y: here.y + drag.offset.y };
    if (drag.handle.resizeEdge) {
      const action = this.actionFor(drag.handle, drag.at, false, undefined, e.shiftKey);
      if (action.kind === "resize") drag.resize = this.editor.previewResize(action, this.plan);
    }
    if (endpoint(drag.handle)) this.reconnecting = drag.handle;
    this.bridge.refresh();
    return true;
  }

  up(e: PointerSample) {
    const drag = this.handleDrag;
    if (!drag || drag.pointer !== e.pointerId || !this.viewport) return this.pointers.up(e);
    this.pointers.cancel(e.pointerId);
    this.resetHandles();
    if (!drag.at) {
      if (endpoint(drag.handle)) {
        this.reconnecting = drag.handle;
        this.ignoreClick = true;
        this.bridge.refresh();
        return;
      }
      if (e.pointerType === "touch" && e.target) {
        this.tap(e.target as Target);
        this.ignoreClick = true;
      }
      return;
    }
    this.measure();
    const at = this.pointer(e), world = worldPoint(this.viewport, at);
    this.ignoreClick = true;
    if (endpoint(drag.handle)) this.finishEnd(drag.handle, this.drop(at), world);
    else {
      const point = { x: world.x + drag.offset.x, y: world.y + drag.offset.y };
      this.commitHandle(this.actionFor(drag.handle, point, false, 7 / this.viewport.transform.zoom, e.shiftKey), undefined, false);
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
    if (!key || key === "DoubleClick") this.endNudge();
    if (target.closest("input,select,textarea,[contenteditable]")) return false;
    if (this.deletion) return key !== "Tab";
    if (this.confirming || this.saving) {
      if (key === "Escape") this.shortcut(key, mods);
      return key !== "Tab";
    }
    const click = !key || key === "DoubleClick";
    if (click && this.ignoreClick) {
      this.ignoreClick = false;
      return true;
    }
    if (click && this.pointers.consumeClick()) return true;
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
      if ((key === "Delete" || key === "Backspace") && gesture.kind === "bend") {
        this.commitHandle(this.actionFor(gesture, gesture.at, true));
        return true;
      }
      if (key && !endpoint(gesture) && directions.includes(key as Direction)) {
        const distance = 8 / (this.viewport?.transform.zoom ?? 1);
        const x = key === "ArrowLeft" ? -distance : key === "ArrowRight" ? distance : 0;
        const y = key === "ArrowUp" ? -distance : key === "ArrowDown" ? distance : 0;
        this.nudgeHandle(gesture, { x: gesture.at.x + x, y: gesture.at.y + y }, mods.shiftKey);
        return true;
      }
      if (!key || key === " " || key === "Enter") return true;
    }
    if (key) {
      if (this.shortcut(key, mods)) return true;
      if (directions.includes(key as Direction)) {
        if (mods.shiftKey && id) {
          this.select(id);
          this.gestureResult(this.editor.nudge(id, key as Direction));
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
      if ((key === "Delete" || key === "Backspace") && id) {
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
      if (this.mode === "inspect") this.choose(undefined, !!key);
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
    const view = stage.ownerDocument.defaultView!;
    const style = view.getComputedStyle(lines[0] ?? stage.querySelector("svg")!);
    const zoom = this.viewport?.transform.zoom ?? 1;
    const font = lines.length ? parseFloat(style.fontSize) * zoom : Math.max(13, 18 * zoom);
    const rotate = lines[0]?.getAttribute("transform")?.startsWith("rotate(-90 ") === true;
    const gap = rects.length > 1 ? Math.abs(rotate ? rects[1]!.left - rects[0]!.left : rects[1]!.top - rects[0]!.top) :
      link ? Math.round(22 * parseFloat(style.fontSize) / 18) * zoom : font * 1.22;
    const pill = link && scope ? Array.from(scope.querySelectorAll("rect"))[0] : undefined;
    const background = pill && view.getComputedStyle(pill);
    const room = rotate ? stage.clientHeight : stage.clientWidth;
    const cross = rotate ? stage.clientWidth : stage.clientHeight;
    const painted = pill?.getBoundingClientRect();
    const rim = background && background.stroke !== "none" ? parseFloat(background.strokeWidth) * zoom / 2 : 0;
    const left = painted ? painted.left - rim : rects.length ? Math.min(...rects.map(r => r.left)) : fallback.left;
    const right = painted ? painted.right + rim : rects.length ? Math.max(...rects.map(r => r.right)) : fallback.left + fallback.width;
    const top = painted ? painted.top - rim : rects.length ? Math.min(...rects.map(r => r.top)) : fallback.top;
    const bottom = painted ? painted.top + painted.height + rim
      : rects.length ? Math.max(...rects.map(r => r.top + r.height)) : fallback.top + fallback.height;
    const centreX = (left + right) / 2, centreY = (top + bottom) / 2;
    const baseWidth = Math.min(room, Math.max(12, rotate ? bottom - top : right - left));
    const baseHeight = Math.min(cross, Math.max(gap, rotate ? right - left : bottom - top));
    const textWidth = Math.max(0, ...rects.map(r => rotate ? r.height : r.width));
    const padding = painted ? Math.max(2 * zoom, (baseWidth - textWidth) / 2) : 2 * zoom;
    const verticalPadding = Math.max(0, (baseHeight - gap * Math.max(1, lines.length)) / 2);
    const canvas = stage.ownerDocument.createElement("canvas").getContext("2d");
    if (canvas) canvas.font = style.fontWeight + " " + font + "px " + style.fontFamily;
    const anchor = lines[0]?.getAttribute("text-anchor") ?? scope?.getAttribute("text-anchor");
    const position = () => {
      const text = field.value.split("\n");
      const unchanged = field.value === original;
      const desired = canvas
        ? Math.ceil(Math.max(...text.map(line => canvas.measureText(line || " ").width)) + 2 * padding) + 2
        : baseWidth;
      const maximum = link ? Math.max(baseWidth, LABEL.maxWidth * font / LABEL.size + 2 * padding + 2) : room;
      const fittedWidth = Math.min(room, maximum, Math.max(baseWidth, desired));
      let width = unchanged ? baseWidth : fittedWidth;
      field.style.padding = verticalPadding + "px " + padding + "px";
      field.style.width = width + "px";
      field.style.height = "0px";
      // SVG and textarea text can round to different widths. Keep the
      // painted rim on entry by using spare inset before widening it.
      const singleLineHeight = 2 * verticalPadding + 1.5 * gap;
      if (unchanged && text.length === 1 && rects.length <= 1 && field.scrollHeight > singleLineHeight) {
        const inset = Math.max(0, padding - (fittedWidth - baseWidth) / 2);
        field.style.padding = verticalPadding + "px " + inset + "px";
        if (field.scrollHeight > singleLineHeight) {
          width = fittedWidth;
          field.style.width = width + "px";
        }
      }
      const height = unchanged && width === baseWidth ? baseHeight : Math.min(cross, Math.max(baseHeight, field.scrollHeight + 1));
      const w = rotate ? height : width, h = rotate ? width : height;
      const x = anchor === "start" ? left : anchor === "end" ? right - w : centreX - w / 2;
      field.style.left = Math.max(0, Math.min(stage.clientWidth - w, x - frame.left)) + stage.scrollLeft + (w - width) / 2 + "px";
      field.style.top = Math.max(0, Math.min(stage.clientHeight - h, centreY - frame.top - h / 2)) + stage.scrollTop + (h - height) / 2 + "px";
      field.style.height = height + "px";
    };
    field.className = "st-diagramView-inlineName";
    field.dataset.inlineName = "";
    field.setAttribute("aria-label", this.t("Name", "Nom"));
    field.defaultValue = original;
    field.style.fontFamily = style.fontFamily;
    field.style.fontSize = font + "px";
    field.style.fontWeight = style.fontWeight;
    field.style.lineHeight = gap + "px";
    if (background && background.fill !== "none") field.style.background = background.fill;
    if (style.fill && style.fill !== "none") field.style.color = style.fill;
    if (background && parseFloat(background.rx) > 0) field.style.borderRadius = parseFloat(background.rx) * zoom + rim + "px";
    if (rotate) field.dataset.vertical = "";
    if (anchor === "start" || anchor === "end") field.style.textAlign = anchor;
    let pending = false;
    field.oninput = () => {
      position();
      if (pending === this.pendingName) return;
      pending = this.pendingName;
      this.bridge.refresh();
    };
    field.onkeydown = event => {
      event.stopPropagation();
      if (event.isComposing || event.key !== "Escape" && (event.key !== "Enter" || event.shiftKey)) return;
      event.preventDefault();
      this.closeName(event.key === "Enter", focus ?? (link ? selector("data-link", link) : this.cardFocus(id)));
    };
    field.onblur = () => this.closeName(true);
    this.nameField = field;
    this.editingName = id;
    stage.append(field);
    position();
    this.bridge.refresh();
    field.focus({ preventScroll: true });
    field.select();
    return true;
  }

  private closeName(commit: boolean, restoreFocus?: string) {
    const field = this.nameField;
    if (!field) return;
    const id = this.editingName;
    const changed = this.pendingName;
    this.nameField = undefined;
    this.editingName = undefined;
    field.oninput = field.onkeydown = field.onblur = null;
    field.remove();
    if (commit && id && changed) {
      this.result(this.applyEdit({ kind: "rename", id, name: field.value }), !!restoreFocus);
      this.focus = restoreFocus;
    } else if (restoreFocus) {
      this.focus = restoreFocus;
    }
    this.bridge.refresh();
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
    const reconnectPorts = this.reconnecting && new Set(this.editor.reconnectTargets(this.reconnecting.occurrence,
      this.reconnecting.kind).filter(option => option.legal).map(option => option.occurrence));
    const geometryHandles = this.visibleHandles(plan);
    const resizeDots = geometryHandles.filter(handle => handle.resizeEdge).map(handle => screenPoint(v, handle.at));
    const grips: ToolPanel["handles"] = parts.flatMap(p => {
      if (connecting ? p.kind !== "port" :
        p.kind !== "handle" || p.occurrence !== this.selected || this.locked(p.occurrence) || !this.editor.can("move")) return [];
      let x = p.css.x + p.css.width / 2, y = p.css.y + p.css.height / 2;
      if (connecting) {
        if (this.reconnecting && !reconnectPorts?.has(p.occurrence)) return [];
        if (x < 0 || y < 0 || x > v.width || y > v.height) return [];
      } else {
        // A card can be wider than the phone at actual size. Keep the grip
        // on a visible edge, and clear of the name and fold toggle at fit.
        const box = parts.find(b => b.kind === "body" && b.occurrence === p.occurrence)!.css;
        if (box.x >= v.width || box.y >= v.height || box.x + box.width <= 0 || box.y + box.height <= 0) return [];
        const midX = box.x + box.width / 2, midY = box.y + box.height / 2;
        const model = plan.facts.boxes.find(b => b.id === p.occurrence);
        const frame = model?.container && !model.folded ? model : undefined;
        // An open frame has usable space outside it and on its free border.
        // Try several positions because its midpoint may be occupied by a resize dot.
        const seats = frame ? [30, 46, 0].flatMap(offset => [.5, .25, .75].flatMap(fraction => {
          const alongX = box.x + box.width * fraction, alongY = box.y + box.height * fraction;
          return [
            { x: alongX, y: box.y + box.height + offset }, { x: alongX, y: box.y - offset },
            { x: box.x + box.width + offset, y: alongY }, { x: box.x - offset, y: alongY },
          ];
        })) : [
          { x: midX, y: box.y + box.height + 22 }, { x: midX, y: box.y - 22 },
          { x: box.x + box.width + 22, y: midY }, { x: box.x - 22, y: midY },
          { x: midX, y: Math.min(v.height - 22, box.y + box.height + 22) },
          { x: midX, y: Math.max(22, box.y - 22) },
          { x, y }, { x: box.x, y: midY }, { x: midX, y: box.y + box.height },
        ];
        if (!frame && resizeDots.length) seats.unshift(
          { x: midX, y: box.y + box.height + 30 }, { x: midX, y: box.y - 30 },
          { x: midX, y: box.y + box.height - 32 }, { x: midX, y: box.y + 32 },
          { x: box.x + box.width - 32, y: midY }, { x: box.x + 32, y: midY });
        const overlapsGrip = (s: Point, r: Rect) => overlaps({ x: s.x - 22, y: s.y - 22, width: 44, height: 44 }, r);
        const clear = seats.filter(s => s.x >= 22 && s.x <= v.width - 22 && s.y >= 22 && s.y <= v.height - 22 &&
          resizeDots.every(dot => Math.abs(dot.x - s.x) > 26 || Math.abs(dot.y - s.y) > 26) &&
          parts.every(({ kind, occurrence, css: r }) => {
            if (kind === "toggle") return Math.abs(r.x + r.width / 2 - s.x) >= 44 || Math.abs(r.y + r.height / 2 - s.y) >= 44;
            const otherCard = frame && kind === "body" && occurrence !== p.occurrence && !frame.parents.includes(occurrence);
            return (kind !== "label" && !otherCard) || !overlapsGrip(s, r);
          }));
        // Prefer free space over obscuring a short connector or its arrow.
        const seat = clear.find(s => parts.every(({ kind, css: r }) =>
          (kind !== "head" && kind !== "shaft") || !overlapsGrip(s, r))) ?? clear[0];
        if (seat) ({ x, y } = seat);
        else if (frame || resizeDots.length) return [];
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
      resize: this.t("Resize", "Redimensionner"),
    };
    const edges = {
      nw: this.t("top left", "en haut à gauche"), n: this.t("top", "en haut"), ne: this.t("top right", "en haut à droite"),
      e: this.t("right", "à droite"), se: this.t("bottom right", "en bas à droite"), s: this.t("bottom", "en bas"),
      sw: this.t("bottom left", "en bas à gauche"), w: this.t("left", "à gauche"),
    };
    if (this.handleDrag?.at && endpoint(this.handleDrag.handle)) return grips;
    for (const handle of geometryHandles) {
      const drag = this.handleDrag;
      const moving = drag?.resize && handle.resizeEdge ? resizePoint(drag.resize, handle.resizeEdge)
        : drag?.handle.id === handle.id && drag.at;
      const point = screenPoint(v, moving || handle.at);
      if (point.x < 0 || point.y < 0 || point.x > v.width || point.y > v.height) continue;
      const x = Math.max(22, Math.min(v.width - 22, point.x));
      const y = Math.max(22, Math.min(v.height - 22, point.y));
      const name = names[handle.kind] + (handle.resizeEdge ? " · " + edges[handle.resizeEdge] : "");
      grips.push({ id: handle.id, kind: handle.kind, name,
        left: x - 22 + v.scrollLeft, top: y - 22 + v.scrollTop, dx: point.x - x, dy: point.y - y });
    }
    return grips;
  }

  decorate(plan: ViewPlan): ViewPlan {
    const end = this.reconnecting;
    const options = end && new Map(this.editor.reconnectTargets(end.occurrence, end.kind).map(o => [o.occurrence, o.legal]));
    const drag = this.handleDrag;
    const movingName = drag?.at && drag.handle.kind === "name" ? drag : undefined;
    const moveName = (shape: ViewPlan["root"]): ViewPlan["root"] => {
      const offset = movingName && `translate(${movingName.at!.x - movingName.handle.at.x} ${movingName.at!.y - movingName.handle.at.y})`;
      return { ...shape, attrs: { ...shape.attrs, transform: offset + " " + (shape.attrs.transform ?? "") } };
    };
    const named = this.editableHandles(plan).find(h => h.kind === "name");
    const replaced = end?.link?.id;
    const nameLink = this.editingName && plan.facts.links.find(l => l.originals?.includes(this.editingName!))?.id;
    const children = (plan.root.children ?? []).map(shape => {
      const label = shape.attrs["data-label"], outside = shape.attrs["data-outside"];
      if (replaced && (shape.attrs["data-link"] === replaced || shape.attrs["data-head"] === replaced || label === replaced)) {
        return { ...shape, attrs: { ...shape.attrs, "data-replaced-link": shape.attrs["data-link"] ? "" : undefined, visibility: "hidden" } };
      }
      if (label && label === nameLink || outside && outside === this.editingName)
        return { ...shape, attrs: { ...shape.attrs, visibility: "hidden" } };
      if (named && (label && label === named.link?.id || outside && outside === named.occurrence))
        shape = { ...shape, attrs: { ...shape.attrs, "data-name-focus": "" } };
      const card = shape.attrs["data-card"], link = shape.attrs["data-link"];
      if (movingName && (shape.attrs["data-label"] === movingName.handle.link?.id && movingName.handle.link ||
          shape.attrs["data-outside"] === movingName.handle.occurrence)) return moveName(shape);
      if (movingName && card === movingName.handle.occurrence) {
        const paintTitle = (part: ViewPlan["root"]): ViewPlan["root"] => part.attrs["data-slot"] === "title" ? moveName(part) :
          part.tag === "svg" ? { ...part, children: part.children?.map(paintTitle) ?? [] } : part;
        return { ...shape, children: shape.children?.map(paintTitle) ?? [] };
      }
      if (card && card === this.editingName) {
        const hideTitle = (part: ViewPlan["root"]): ViewPlan["root"] => part.attrs["data-slot"] === "title"
          ? { ...part, attrs: { ...part.attrs, visibility: "hidden" } }
          : part.tag === "svg" ? { ...part, children: part.children?.map(hideTitle) ?? [] } : part;
        shape = { ...shape, children: shape.children?.map(hideTitle) ?? [] };
      }
      if (card && named?.occurrence === card && !named.link) shape = { ...shape, attrs: { ...shape.attrs, "data-name-card": "" } };
      if (typeof card === "string" && options) {
        const allowed = options.get(card as OccurrenceRef);
        const outline = allowed ? targetOutline(shape) : undefined;
        return { ...shape, attrs: { ...shape.attrs, "data-reconnect-target": allowed ? "allowed" : "refused" },
          ...(outline && { children: [...shape.children ?? [], outline] }) };
      }
      if (typeof link !== "string" || shape.attrs["data-locked"]) return shape;
      const relation = plan.facts.links.find(l => l.id === link);
      if (!relation?.originals?.some(id => this.view.relationOccurrences[id])) return shape;
      return { ...shape, children: [{ tag: "polyline" as const, attrs: {
        "data-link-hit": "", points: relation.points.map(p => p.x + "," + p.y).join(" "),
      } }, ...shape.children ?? []], attrs: { ...shape.attrs, role: "group", tabindex: 0,
        "aria-label": relation.label?.text ?? this.t("Link", "Lien"),
        "data-chosen-link": relation.originals.includes(this.selected ?? "") ? "true" : undefined } };
    });
    if (drag?.resize) children.push({ tag: "rect", attrs: { ...drag.resize, "data-gesture-preview": "resize" } });
    if (end?.link) {
      const fixed = end.kind === "source" ? end.link.points.at(-1)! : end.link.points[0]!;
      const at = drag?.at ?? end.at;
      // Some cards have transparent backgrounds. Mask their bounds and the
      // titles of open groups so the preview can never cross their text.
      const mask = this.bridge.frame().props.prefix + "-reconnect";
      const [x, y, width, height] = String(plan.root.attrs.viewBox).split(" ").map(Number);
      const bounds = [
        ...plan.facts.boxes.filter(box => !box.container || box.folded).map(box => box.rect),
        ...this.editor.parts(plan).filter(part => part.kind === "label" && part.occurrence !== end.occurrence).map(part => part.bounds),
        ...plan.facts.texts.map(text => text.box),
      ];
      const margin = 2 / (this.viewport?.transform.zoom ?? 1);
      children.push({ tag: "defs", attrs: {}, children: [{
        tag: "mask", attrs: { id: mask, maskUnits: "userSpaceOnUse", x, y, width, height },
        children: [
          { tag: "rect", attrs: { x, y, width, height, fill: "white" } },
          ...bounds.map(box => ({ tag: "rect" as const, attrs: { x: box.x - margin, y: box.y - margin,
            width: box.width + 2 * margin, height: box.height + 2 * margin, fill: "black" } })),
        ],
      }] }, { tag: "polyline", attrs: {
        "data-gesture-preview": "reconnect", mask: "url(#" + mask + ")", points: [fixed, at].map(p => p.x + "," + p.y).join(" "),
      } });
    } else if (drag?.at && drag.handle.link && drag.handle.pathIndex !== undefined) {
      const { handle, at } = drag;
      const points = [...handle.link!.points];
      points.splice(drag.handle.pathIndex, handle.kind === "bend" ? 1 : 0, at);
      const before = children.findIndex(shape => shape.attrs["data-link"] === handle.link!.id);
      children.splice(Math.max(0, before), 0, { tag: "polyline", attrs: {
        "data-gesture-preview": "bend", points: points.map(p => p.x + "," + p.y).join(" "),
      } });
    }
    return { ...plan, root: { ...plan.root, children } };
  }

  private portName(part: ViewPart) {
    const port = this.snapshot.project.document.ports[this.view.portOccurrences[part.occurrence]!.port]!;
    const label = port.direction === "out" ? this.t("Output", "Sortie") : port.direction === "in" ?
      this.t("Input", "Entrée") : this.t("Port", "Port");
    return this.label(part.ownerOccurrence!) + " · " + label + (port.name && !["input", "output"].includes(port.name) ? " " + port.name : "");
  }

  private noticePosition(parts: readonly ViewPart[], plan: ViewPlan): ToolPanel["reconnectNotice"] {
    const notice = this.reconnectNotice, v = this.viewport;
    if (!notice || !v) return;
    const at = screenPoint(v, notice.at);
    const message = notice.reason.message, measured = textWidth(message, "body", 13) + 24;
    const limit = v.width < 600 ? 208 : 240;
    const width = Math.min(measured, limit, v.width);
    const height = 15 + Math.ceil(measured / width) * 19;
    const boxes = [
      ...parts.filter(part => part.kind === "label").map(part => part.css),
      ...plan.facts.headings.map(({ rect }) => ({
        ...screenPoint(v, rect), width: rect.width * v.transform.zoom, height: rect.height * v.transform.zoom,
      })),
    ];
    const positions = [
      { x: at.x + 10, y: at.y + 8 },
      { x: at.x - width - 10, y: at.y + 8 },
      { x: at.x - width / 2, y: at.y + 24 },
      { x: at.x + 10, y: at.y - height - 8 },
      { x: at.x - width - 10, y: at.y - height - 8 },
      { x: at.x - width / 2, y: at.y - height - 24 },
    ].map(({ x, y }) => ({ x: Math.max(0, Math.min(v.width - width, x)), y: Math.max(0, Math.min(v.height - height, y)) }));
    const overlap = ({ x, y }: Point) => boxes.reduce((sum, box) => sum +
      Math.max(0, Math.min(x + width, box.x + box.width) - Math.max(x, box.x)) *
      Math.max(0, Math.min(y + height, box.y + box.height) - Math.max(y, box.y)), 0);
    const position = positions.reduce((best, next) => overlap(next) < overlap(best) ? next : best);
    return { message, left: position.x + v.scrollLeft, top: position.y + v.scrollTop };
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
      !confirm && !this.snapshot.dirty && !this.pendingName && !this.edits.size, "primary");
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
        if (!this.bpmn || allowed("remove")) actions.push(button("remove", t("Delete", "Supprimer"), () => this.remove(id),
          !editor.canDelete() || this.locked(id), "danger"));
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
    const reconnectNotice = this.noticePosition(parts, plan);
    const deletion = this.deletionDialog();
    return { modes, history, save, disclosure, ...(reconnectNotice && { reconnectNotice }), empty: !id && mode === "inspect", confirm,
      ...(deletion && { deletion }), actions, fields, handles: this.handles(parts, plan), status, hint, refusal: this.refusal?.message ?? "",
      label: t("Editing tools", "Outils de modification"), key: e => {
        const target = e.target as Target;
        if (this.deletion) {
          if (e.key === "Escape") {
            e.preventDefault();
            this.dismissDeletion();
          }
          return;
        }
        if (target.closest("input,select,textarea,[contenteditable]")) {
          if (e.key !== "Enter" || !target.closest('[data-field="name"]')) return;
          e.preventDefault();
          const apply = fields.find(f => f.id === "name")?.action ?? actions.find(a => a.id === "create");
          if (apply && !apply.disabled) apply.run();
        } else if (this.shortcut(e.key, e)) e.preventDefault();
        else if (id && (e.key === "Delete" || e.key === "Backspace")) {
          e.preventDefault();
          this.remove(id);
        }
      } };
  }
}
