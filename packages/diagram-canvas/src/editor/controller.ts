/** The only runtime entry needed by the lazy DiagramView editor. */
import type { OccurrenceRef, Point, ProfileId, ViewRef } from "@sentropic/diagram-core";
import type { ViewPlan } from "../views/index.js";
import { viewParts, visibleFocus, worldPoint } from "./scene/view-parts.js";
export { viewportFor, type SurfaceMetrics, type ViewPart } from "./scene/view-parts.js";
import { drawing, matchesView, sourceForView, type DiagramViewProps } from "../views/host.js";
import { bpmnReadOnly } from "../views/labels.js";
import { writeBpmn } from "../views/io/bpmn-write.js";
export { bpmnEditorProject } from "../views/project.js";
import {
  EDITOR_ACTIONS, checkPackProfile, type EditorAction, type EditorAttachInput, type EditorDecision,
  type EditorExitReason, type EditorHostBinding, type EditorPack, type EditorReason, type EditorSnapshot,
  type EditorViewportState,
} from "./core/contracts.js";
import { cloneEditorValue, editorDigest } from "./core/project.js";
import {
  appendChange, encodeJournal, journalHead, migrateProject, projectHead, readJournal, validateV2,
  type Change, type EditorProjectV2, type JournalV2, type Project,
} from "./core/v2.js";
import { archimatePack } from "./packs/archimate/index.js";
import { r7Pack } from "./packs/r7/index.js";
import { bpmnGestures, bpmnNameField } from "./packs/bpmn/gestures.js";
import { localizedName, reason, refuse, Refusal } from "./messages.js";
import { context, execute, kinds, permission, reconnectTargets, resizePreview, targets, type ViewAction } from "./actions.js";
import { openTools } from "./tools.js";
import { choices } from "./view-choices.js";
import { deletionHasContents, type DeleteContents } from "./delete-model.js";
export type { ToolPanel } from "./tools.js";
export type { EditorExitReason };
export type { ViewAction };
export const KEYBOARD_MOVE_STEP = 16;

export type ViewBinding = Omit<EditorHostBinding, "project"> & {
  readonly project: Project;
  readonly actor: string;
  readonly packVersion: string;
};
export type ViewSnapshot = Omit<EditorSnapshot, "project"> & {
  readonly project: EditorProjectV2;
  readonly dirty: boolean;
  readonly change?: Change;
};
export type ViewAttachInput = Omit<EditorAttachInput, "binding" | "onSnapshot"> & {
  readonly binding: ViewBinding;
  readonly scene: DiagramViewProps["scene"];
  readonly locale?: string;
  readonly collapsed?: readonly OccurrenceRef[];
  readonly summary?: boolean;
  readonly onSnapshot: (snapshot: ViewSnapshot) => void;
  /** False once the host has replaced this mount or withdrawn permission. */
  readonly isCurrent: () => boolean;
  readonly now?: () => number;
  readonly claim?: (ids: readonly string[]) => boolean;
  readonly release?: (ids: readonly string[]) => void;
  readonly presence?: (id: OccurrenceRef | undefined) => void;
};
export interface ViewEditingCapability extends Pick<ViewAttachInput, "now" | "claim" | "release" | "presence"> {
  readonly enabled: boolean;
  readonly binding: ViewBinding;
  readonly load: (profile: ProfileId) => Promise<ReturnType<typeof bundle>>;
}
export type SaveResult = { readonly status: "saved"; readonly snapshot: ViewSnapshot } | Exclude<EditorDecision, { status: "accepted" }>;

function packFor(profile: ProfileId): EditorPack {
  if (profile === bpmnGestures.profile) return bpmnGestures;
  if (profile.startsWith("bpmn@")) throw new Error(bpmnReadOnly());
  if (profile === r7Pack.profile) return r7Pack;
  if (profile === archimatePack.profile) return archimatePack;
  return refuse("profile");
}

export function bundle(profile: ProfileId) {
  return { pack: packFor(profile), attach: ViewController.attach, openTools };
}

function check(binding: ViewBinding, pack: EditorPack, scene: ViewAttachInput["scene"]) {
  if (binding.profile.startsWith("bpmn@") && binding.profile !== bpmnGestures.profile) refuse("bpmn");
  if (packFor(binding.profile) !== pack || binding.packVersion !== pack.version ||
      checkPackProfile({ pack, authorizedProfile: binding.profile, document: binding.project.document })) refuse("profile");
  if (!binding.actor.trim() || !binding.allowedActions.every(a => EDITOR_ACTIONS.includes(a)) ||
      !matchesView(scene, binding)) refuse("source");
}

function validate(project: EditorProjectV2, viewId: ViewRef, pack: EditorPack) {
  validateV2(project);
  if (!project.views[viewId] || project.profile !== pack.profile) refuse("source");
  const problem = pack.validate(context(project, viewId))[0];
  if (problem) refuse(problem.code, problem);
}

export class ViewController {
  private active = true;
  private saving = false;
  private savedSequence: number;
  private binding: ViewBinding;
  private boundDigest: string;
  private viewport: EditorViewportState;
  private visiblePlan: ViewPlan | undefined;
  private locale: string | undefined;
  private transient: readonly OccurrenceRef[] | undefined;
  private transientSummary: boolean | undefined;
  private readonly viewId: ViewRef;
  private connection: { type: string; from: OccurrenceRef; pointerId?: number | undefined } | undefined;
  private moving: { ids: readonly OccurrenceRef[]; start: Point; pointerId: number; boxes: ReturnType<ViewController["computedBoxes"]> } | undefined;

  private constructor(private readonly input: ViewAttachInput, private raw: string | null, private journal: JournalV2) {
    this.binding = input.binding;
    this.boundDigest = editorDigest(input.binding.project);
    this.viewport = input.viewport;
    this.locale = input.locale;
    this.viewId = input.binding.activeViewId;
    this.savedSequence = this.head.sequence;
    this.transient = input.collapsed?.slice();
    this.transientSummary = input.summary;
  }

  static async attach(input: ViewAttachInput): Promise<ViewController> {
    try {
      const { binding, pack, scene } = input;
      if (!input.isCurrent()) refuse("revoked");
      check(binding, pack, scene);
      const original = editorDigest(binding.project);
      const empty = readJournal(null, binding.project, pack.version);
      const problem = pack.validate(context(empty.project, binding.activeViewId))[0];
      if (problem) refuse(problem.code, problem);
      const raw = await binding.storage.load();
      if (!input.isCurrent()) refuse("revoked");
      check(binding, pack, scene);
      const journal = raw === null ? empty : readJournal(raw, empty.project, pack.version);
      if (editorDigest(empty.project) !== editorDigest(journal.project) ||
          original !== editorDigest(binding.project) ||
          (binding.baseDigest !== undefined && binding.baseDigest !== journalHead(journal, pack.version).projectDigest))
        refuse("conflict");
      return new ViewController(input, raw, journal);
    } catch (error) {
      const localized = error instanceof Refusal && error.code === "bpmn"
        ? { code: error.code, message: bpmnReadOnly(input.locale) }
        : reason(input.locale, error instanceof Refusal ? error.code : "load");
      const failure = Object.assign(new Error(localized.message), localized);
      input.onError(failure);
      throw failure;
    }
  }

  private get head() { return journalHead(this.journal, this.input.pack.version); }
  private get project() { return this.journal.project; }
  get collapsed() { return [...(this.transient ?? this.project.folds[this.viewId] ?? [])]; }
  get scene() {
    const scene = sourceForView(this.snapshot().project, this.viewId);
    return { ...scene, authored: { ...scene.authored, summary: this.summary }, closed: this.collapsed };
  }

  snapshot(): ViewSnapshot {
    const head = this.head;
    const change = this.journal.audit.at(-1);
    return cloneEditorValue({ head, sequence: head.sequence, project: this.project,
      dirty: this.savedSequence !== head.sequence, canUndo: this.can("undo") && this.journal.undo.length > 0,
      canRedo: this.can("redo") && this.journal.redo.length > 0, ...(change && { change }) });
  }

  can(action: EditorAction) {
    return this.active && this.input.isCurrent() && this.binding.allowedActions.includes(action) &&
      (this.binding.coverage === "complete" || !["add", "connect", "edit-label", "retype"].includes(action));
  }

  private guard(action?: EditorAction) {
    if (!this.active || !this.input.isCurrent()) refuse("revoked");
    if (this.saving) refuse("busy");
    const b = this.binding;
    check(b, this.input.pack, sourceForView(b.project, this.viewId));
    if (editorDigest(b.project) !== this.boundDigest || b.activeViewId !== this.viewId) refuse("source");
    if (action && !b.allowedActions.includes(action)) refuse("denied");
    if (action && !this.can(action)) refuse("coverage");
  }

  updateViewport(viewport: EditorViewportState) { this.viewport = viewport; }
  updateLocale(locale: string | undefined) { this.locale = locale; }
  updateBinding(next?: ViewBinding) {
    if (!this.active) return;
    if (!next || !next.allowedActions.length) return this.dispose("revoked");
    const old = this.binding;
    try {
      check(next, this.input.pack, sourceForView(next.project, this.viewId));
      if (next.storage !== old.storage || next.actor !== old.actor || next.coverage !== old.coverage ||
          next.projectId !== old.projectId || next.documentId !== old.documentId ||
          (editorDigest(next.project) !== this.boundDigest && editorDigest(migrateProject(next.project)) !== editorDigest(this.project)) ||
          (next.baseDigest !== undefined && next.baseDigest !== old.baseDigest && next.baseDigest !== this.head.projectDigest))
        return this.dispose("replaced");
      this.binding = next;
      this.boundDigest = editorDigest(next.project);
      if ((this.connection && !this.can("connect")) || (this.moving && !this.can("move"))) this.cancelGesture();
    } catch { this.dispose("revoked"); }
  }

  dispose(exit: EditorExitReason = "disposed") {
    if (!this.active) return;
    this.active = false;
    this.cancelGesture();
    this.input.onDone(exit);
  }

  private failure(error: unknown): Exclude<EditorDecision, { status: "accepted" }> {
    const code = error instanceof Refusal ? error.code : "invalid";
    return { status: code === "conflict" ? "conflict" : "refused",
      reason: reason(this.locale, code, error instanceof Refusal ? error.detail : undefined) };
  }

  private notify() {
    try { this.input.onSnapshot(this.snapshot()); }
    catch (error) {
      // A host notification failure must not turn a committed gesture into a refusal.
      try { this.input.onError(error instanceof Error ? error : new Error(String(error))); } catch { /* host error */ }
    }
  }

  private commit(action: EditorAction, request: unknown,
    run: () => { project: EditorProjectV2; affected: readonly string[] }, previousNudge?: number): EditorDecision {
    let claimed: readonly string[] | undefined;
    try {
      this.guard(action);
      const { project: candidate, affected } = run();
      if (editorDigest(candidate) === editorDigest(this.project)) refuse("unchanged");
      const state = candidate.settings[this.viewId]!;
      const project = action === "undo" || action === "redo" || state.editorRendering ? candidate
        : { ...candidate, settings: { ...candidate.settings, [this.viewId]: { ...state, editorRendering: true as const } } };
      validate(project, this.viewId, this.input.pack);
      if (this.binding.coverage === "local-only") {
        const next = projectHead(project, this.head.sequence + 1, this.input.pack.version);
        const before = this.head;
        if (editorDigest(project.document) !== editorDigest(this.project.document) ||
            Object.keys(before.viewHeads).some(id => id !== this.viewId && next.viewHeads[id] !== before.viewHeads[id])) refuse("coverage");
      }
      const time = (this.input.now ?? Date.now)();
      if (!Number.isFinite(time)) refuse("invalid");
      if (this.input.claim) {
        if (!this.input.claim(affected)) refuse("contested");
        claimed = affected;
        this.guard(action);
      }
      this.journal = appendChange(this.journal, project, this.input.pack.version, this.binding.actor,
        action, [...new Set(affected)], request, time,
        previousNudge === this.head.sequence && this.journal.undo.length > 0);
      if (action === "fold" || action === "undo" || action === "redo") {
        this.transient = this.transientSummary = undefined;
      }
      const receipt = this.journal.audit.at(-1)!.receipt;
      this.visiblePlan = undefined;
      this.cancelGesture();
      this.notify();
      return { status: "accepted", receipt: { ...receipt } };
    } catch (error) { return this.failure(error); }
    finally {
      if (claimed) {
        try { this.input.release?.(claimed); } catch { /* notification only */ }
      }
    }
  }

  private localize = (detail: EditorReason) => reason(this.locale, detail.code, detail);
  private name(id: string, label: string) {
    return localizedName(this.locale, this.project.profile, id, label);
  }

  palette(search = "") {
    const query = search.trim().toLowerCase();
    // Keep a search and its chosen type valid when the interface changes language.
    return this.input.pack.palette.filter(item => !query || [item.id, item.label, item.group,
      localizedName("fr", this.project.profile, item.id, item.label), ...item.keywords ?? []]
      .some(s => s.toLowerCase().includes(query)))
      .map(item => ({ ...item, label: this.name(item.id, item.label) }));
  }

  changeTypes(id: OccurrenceRef) {
    const entity = this.project.views[this.viewId]!.entityOccurrences[id]?.entity;
    if (!entity) return [];
    const options = this.input.pack.retypes({ context: context(this.project, this.viewId), entity });
    return cloneEditorValue(options.map(o => ({ ...o, label: this.name(o.targetType, o.label), reasons: o.reasons.map(this.localize) })));
  }

  relationKinds(ends: readonly OccurrenceRef[]) {
    return kinds(this.input.pack, context(this.project, this.viewId), ends)
      .map(o => ({ ...o, label: this.name(o.relationType, o.label), reasons: o.reasons.map(this.localize) }));
  }

  targets(type: string, selected: readonly OccurrenceRef[] = []) {
    return targets(this.input.pack, context(this.project, this.viewId), type, selected)
      .map(o => ({ ...o, reasons: o.reasons.map(this.localize) }));
  }

  perform(action: ViewAction, previousNudge?: number): EditorDecision {
    return this.commit(permission(action), action, () => {
      if (action.kind === "delete-model" && !this.canDelete()) refuse("coverage");
      if (this.project.bpmnViews && !["route", "rename", "move", "move-label", "reconnect", "resize", "delete-model"].includes(action.kind))
        refuse("unsupported");
      const result = execute(this.project, this.viewId, this.input.pack, this.binding.actor, this.head.sequence + 1, action,
        action.kind === "move" ? this.moving?.boxes ?? this.computedBoxes() : undefined,
        action.kind === "resize" ? this.visiblePlan ?? this.drawProject(this.project) : undefined);
      if (result.project.bpmnViews) {
        const warnings = this.bpmnWarnings(result.project);
        if (warnings.length && !(action.kind === "delete-model" && action.acknowledgeWarnings))
          refuse(action.kind === "delete-model" ? "delete-warnings" : "bpmn-write");
      }
      if (action.kind === "set-layout" || action.kind === "set-notation") this.drawProject(result.project);
      return result;
    }, previousNudge);
  }

  canDelete() { return this.binding.coverage === "complete" && this.can("remove"); }

  previewResize(action: Extract<ViewAction, { kind: "resize" }>, plan: ViewPlan) {
    if (!this.can("move")) return;
    try { return resizePreview(this.project, this.viewId, action, plan); }
    catch (error) { if (!(error instanceof Refusal)) throw error; }
  }

  private bpmnWarnings(project: EditorProjectV2) {
    if (!project.bpmnViews) return [];
    try {
      return writeBpmn({ ...project, bpmnViews: project.bpmnViews }).warnings ?? [];
    } catch { return refuse("bpmn-write"); }
  }

  previewDeletion(id: OccurrenceRef, contents: DeleteContents = "keep") {
    let hasContents = false;
    try {
      this.guard("remove");
      if (!this.canDelete()) refuse("coverage");
      hasContents = deletionHasContents(this.project, this.project.views[this.viewId]!, id);
      const candidate = execute(this.project, this.viewId, this.input.pack, this.binding.actor, this.head.sequence + 1,
        { kind: "delete-model", id, contents }).project;
      validate(candidate, this.viewId, this.input.pack);
      return { status: "ready" as const, hasContents, warnings: this.bpmnWarnings(candidate) };
    } catch (error) { return { ...this.failure(error), hasContents }; }
  }

  reconnectTargets(id: OccurrenceRef, role: "source" | "target") {
    if (!this.can("connect")) return [];
    return reconnectTargets(this.input.pack, context(this.project, this.viewId), id, role)
      .map(option => ({ ...option, reasons: option.reasons.map(this.localize) }));
  }

  canRename(id: OccurrenceRef) {
    if (!this.can("edit-label")) return false;
    const view = this.project.views[this.viewId]!;
    const card = view.entityOccurrences[id], edge = view.relationOccurrences[id];
    const kind = card ? "entity" : "relation";
    const type = card ? this.project.document.entities[card.entity]?.type : edge && this.project.document.relations[edge.relation]?.type;
    if (!type) return false;
    if (edge && this.project.profile === "archimate@2") return true;
    const key = this.project.bpmnViews ? bpmnNameField(type) : card ? "name" : "label";
    return this.input.pack.fields({ kind, type }).some(field => field.name === key);
  }

  viewChoices() { return choices(this.project, this.viewId, this.locale); }

  private drawProject(project: EditorProjectV2, expanded = false) {
    const source = sourceForView(project, this.viewId);
    return drawing({ ...source, authored: { ...source.authored, summary: !expanded && this.summary } },
      { title: "", prefix: "placement-", collapsed: expanded ? [] : this.collapsed,
        containerWidth: this.viewport.width || undefined, ...(this.locale && { locale: this.locale }) },
      undefined, false, true, true);
  }

  updateDrawing(plan: ViewPlan) { this.visiblePlan = plan; }

  private computedBoxes() {
    if (this.project.bpmnViews || this.project.settings[this.viewId]!.layout === "architecture") return;
    const visible = (this.visiblePlan ?? this.drawProject(this.project)).facts.boxes;
    // Use the expanded plan only for descendants missing from the live drawing.
    const hidden = this.collapsed.length || this.summary ? this.drawProject(this.project, true).facts.boxes : [];
    return new Map([...hidden, ...visible].map(box => [box.id, box.rect]));
  }

  nudge(id: OccurrenceRef, key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown") {
    const x = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
    const y = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
    return this.perform({ kind: "move", ids: [id], delta: { x: x * KEYBOARD_MOVE_STEP, y: y * KEYBOARD_MOVE_STEP } });
  }

  /** Click or keyboard picks omit pointerId. Drag must end on the pointer that started it. */
  beginConnection(type: string, from: OccurrenceRef, pointerId?: number) {
    try {
      this.guard("connect");
      if (this.connection || this.moving) refuse("busy-gesture");
      if (!this.relationKinds([]).some(o => o.relationType === type)) refuse("unsupported");
      const option = this.targets(type).find(o => o.occurrence === from);
      if (!option?.legal) refuse(option?.reasons[0]?.code ?? "unsupported", option?.reasons[0]);
      this.connection = { type, from, pointerId };
      return { status: "started" } as const;
    } catch (error) { return this.failure(error); }
  }

  finishConnection(to: OccurrenceRef, pointerId?: number): EditorDecision {
    const start = this.connection;
    if (!start || start.pointerId !== pointerId) return this.failure(new Refusal("no-gesture"));
    this.cancelGesture();
    return this.perform({ kind: "connect", type: start.type, ends: [start.from, to] });
  }

  cancelGesture() { this.connection = undefined; this.moving = undefined; }

  parts(plan: ViewPlan) {
    return viewParts(plan, this.project.views[this.viewId]!, this.viewport);
  }

  focus(plan: ViewPlan, selected: OccurrenceRef) {
    const next = visibleFocus(this.project.views[this.viewId]!, plan, selected);
    if (this.active && this.input.isCurrent()) this.input.presence?.(next);
    return next;
  }

  /** Choose a retained link before offering commands on a folded aggregate or member segment. */
  linksFor(plan: ViewPlan, drawingId?: string) {
    const originals = drawingId === undefined
      ? [...new Set(plan.facts.links.flatMap(link => link.originals ?? []))]
      : plan.facts.links.find(l => l.id === drawingId)?.originals ?? [];
    if (!originals.length) return [];
    const labels = new Map(this.relationKinds([]).map(o => [o.relationType, o.label]));
    const view = this.project.views[this.viewId]!;
    return originals.flatMap(key => {
      const occ = view.relationOccurrences[key];
      if (!occ) return [];
      const relation = this.project.document.relations[occ.relation]!;
      const label = relation.attributes[this.project.bpmnViews ? "name" : "label"];
      const name = label?.kind === "text" ? label.value : occ.label;
      return [{ id: occ.id, relation: occ.relation, name: name || labels.get(relation.type) || this.name("link", "Link") }];
    });
  }

  toWorld(point: Point) { return worldPoint(this.viewport, point); }

  beginMove(ids: readonly OccurrenceRef[], pointerId: number, point: Point) {
    try {
      this.guard("move");
      if (this.moving || this.connection) refuse("busy-gesture");
      if (!ids.length || ids.some(id => !this.project.views[this.viewId]!.entityOccurrences[id])) refuse("missing");
      this.moving = { ids: [...ids], pointerId, start: this.toWorld(point), boxes: this.computedBoxes() };
      return { status: "started" } as const;
    } catch (error) { return this.failure(error); }
  }

  private moveRequest(pointerId: number, point: Point): ViewAction {
    const drag = this.moving;
    if (!drag || drag.pointerId !== pointerId) refuse("no-gesture");
    const at = this.toWorld(point);
    // Pointer coordinates round-trip through a float32 screen matrix at
    // fractional zoom. Keep that noise out of the persisted project digest.
    const delta = (value: number) => Math.round(value * 1000) / 1000;
    return { kind: "move", ids: drag.ids, delta: { x: delta(at.x - drag.start.x), y: delta(at.y - drag.start.y) } };
  }

  /** Preview the same candidate that pointer-up commits, always relative to pointer-down. */
  previewMove(pointerId: number, point: Point) {
    try {
      this.guard("move");
      const action = this.moveRequest(pointerId, point);
      const { project } = execute(this.project, this.viewId, this.input.pack, this.binding.actor, this.head.sequence + 1,
        action, this.moving?.boxes);
      // execute checks each translated coordinate. The full retained-state
      // and pack checks run on release, never on every pointer sample.
      return { status: "preview" as const, scene: { ...sourceForView(cloneEditorValue(project), this.viewId), closed: this.collapsed } };
    } catch (error) { return this.failure(error); }
  }

  finishMove(pointerId: number, point: Point): EditorDecision {
    try { return this.perform(this.moveRequest(pointerId, point)); }
    catch (error) { return this.failure(error); }
    finally { if (pointerId === this.moving?.pointerId) this.cancelGesture(); }
  }

  get summary() { return this.transientSummary ?? this.project.settings[this.viewId]!.summary === true; }

  foldAll(closed: boolean) {
    const view = this.project.views[this.viewId]!;
    const parents = Object.values(view.entityOccurrences).flatMap(o => {
      const parent = o.group && view.groups[o.group]?.occurrence;
      return parent ? [parent] : [];
    });
    return this.setFold(closed ? [...new Set(parents)] : [], closed && parents.length === 0);
  }

  fold(ids: readonly OccurrenceRef[]) { return this.setFold(ids, false); }

  private setFold(ids: readonly OccurrenceRef[], summary: boolean): EditorDecision {
    return this.commit("fold", { ids, summary }, () => {
      const p = this.project, id = this.viewId, view = p.views[id]!;
      const groups = new Set(Object.values(view.entityOccurrences).map(o => o.group && view.groups[o.group]?.occurrence));
      if (ids.some(occ => !groups.has(occ))) refuse("fold");
      if (summary === this.summary && editorDigest(ids) === editorDigest(this.collapsed)) refuse("unchanged");
      const state = p.settings[id]!;
      return { project: { ...p, folds: { ...p.folds, [id]: [...ids] },
        settings: { ...p.settings, [id]: { ...state, summary, version: state.version + 1 } } },
        affected: summary || this.summary ? [this.viewId] : [...this.collapsed, ...ids] };
    });
  }

  private restore(action: "undo" | "redo") {
    return this.commit(action, action, () => {
      const project = this.journal[action].at(-1);
      if (!project) refuse("history");
      return { project, affected: [this.viewId] };
    });
  }
  undo() { return this.restore("undo"); }
  redo() { return this.restore("redo"); }

  async save(): Promise<SaveResult> {
    try {
      this.guard();
      if (this.savedSequence === this.head.sequence) return { status: "saved", snapshot: this.snapshot() };
      for (const change of this.journal.audit) {
        if (change.after.sequence > this.savedSequence && !this.can(change.action)) refuse("denied");
      }
      this.saving = true;
      try {
        const bytes = encodeJournal(this.journal);
        if (!await this.binding.storage.compareAndSwap(this.raw, bytes)) refuse("conflict");
        this.raw = bytes;
        this.savedSequence = this.head.sequence;
      } catch (error) {
        if (error instanceof Refusal) throw error;
        refuse("storage");
      } finally { this.saving = false; }
      // The atomic write is the durability boundary. A late revocation
      // suppresses notification to the old mount, never the successful result.
      if (this.active && this.input.isCurrent()) this.notify();
      return { status: "saved", snapshot: this.snapshot() };
    } catch (error) { return this.failure(error); }
  }
}
