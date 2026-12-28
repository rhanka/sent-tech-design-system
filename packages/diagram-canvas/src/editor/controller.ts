/** The only runtime entry needed by the lazy DiagramView editor. */
import type { OccurrenceRef, ProfileId, ViewRef } from "@sentropic/diagram-core";
import { matchesView, sourceForView, type DiagramViewProps } from "../views/host.js";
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
import { localizedName, reason, refuse, Refusal } from "./messages.js";
import { context, execute, kinds, permission, targets, type ViewAction } from "./actions.js";
export type { ViewAction };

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
  readonly onSnapshot: (snapshot: ViewSnapshot) => void;
  /** False once the host has replaced this mount or withdrawn permission. */
  readonly isCurrent: () => boolean;
  readonly now?: () => number;
};
export interface ViewEditingCapability {
  readonly enabled: boolean;
  readonly binding: ViewBinding;
  readonly load: (profile: ProfileId) => Promise<ReturnType<typeof bundle>>;
}
export type SaveResult = { readonly status: "saved"; readonly snapshot: ViewSnapshot } | Exclude<EditorDecision, { status: "accepted" }>;

function packFor(profile: ProfileId): EditorPack {
  if (profile === r7Pack.profile) return r7Pack;
  if (profile === archimatePack.profile) return archimatePack;
  return refuse("profile");
}

export function bundle(profile: ProfileId) {
  return { pack: packFor(profile), attach: ViewController.attach };
}

function check(binding: ViewBinding, pack: EditorPack, scene: ViewAttachInput["scene"]) {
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
  private transient: readonly OccurrenceRef[] | undefined;
  private readonly viewId: ViewRef;
  private connection: { type: string; from: OccurrenceRef; pointerId?: number | undefined } | undefined;

  private constructor(private readonly input: ViewAttachInput, private raw: string | null, private journal: JournalV2) {
    this.binding = input.binding;
    this.boundDigest = editorDigest(input.binding.project);
    this.viewport = input.viewport;
    this.viewId = input.binding.activeViewId;
    this.savedSequence = this.head.sequence;
    this.transient = input.collapsed?.slice();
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
      const localized = reason(input.locale, error instanceof Refusal ? error.code : "load");
      const failure = Object.assign(new Error(localized.message), localized);
      input.onError(failure);
      throw failure;
    }
  }

  private get head() { return journalHead(this.journal, this.input.pack.version); }
  private get project() { return this.journal.project; }
  get collapsed() { return [...(this.transient ?? this.project.folds[this.viewId] ?? [])]; }
  get scene() { return sourceForView(this.snapshot().project, this.viewId); }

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
      if (!this.can("connect")) this.cancelGesture();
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
      reason: reason(this.input.locale, code, error instanceof Refusal ? error.detail : undefined) };
  }

  private notify() {
    try { this.input.onSnapshot(this.snapshot()); }
    catch (error) {
      // A host notification failure must not turn a committed gesture into a refusal.
      try { this.input.onError(error instanceof Error ? error : new Error(String(error))); } catch { /* host error */ }
    }
  }

  private commit(action: EditorAction, request: unknown,
    run: () => { project: EditorProjectV2; affected: readonly string[] }): EditorDecision {
    try {
      this.guard(action);
      const { project, affected } = run();
      validate(project, this.viewId, this.input.pack);
      if (editorDigest(project) === editorDigest(this.project)) refuse("unchanged");
      if (this.binding.coverage === "local-only") {
        const next = projectHead(project, this.head.sequence + 1, this.input.pack.version);
        const before = this.head;
        if (editorDigest(project.document) !== editorDigest(this.project.document) ||
            Object.keys(before.viewHeads).some(id => id !== this.viewId && next.viewHeads[id] !== before.viewHeads[id])) refuse("coverage");
      }
      const time = (this.input.now ?? Date.now)();
      if (!Number.isFinite(time)) refuse("invalid");
      this.journal = appendChange(this.journal, project, this.input.pack.version, this.binding.actor,
        action, [...new Set(affected)], request, time);
      if (action === "fold" || action === "undo" || action === "redo") this.transient = undefined;
      const receipt = this.journal.audit.at(-1)!.receipt;
      this.cancelGesture();
      this.notify();
      return { status: "accepted", receipt: { ...receipt } };
    } catch (error) { return this.failure(error); }
  }

  private localize = (detail: EditorReason) => reason(this.input.locale, detail.code, detail);
  private name(id: string, label: string) {
    return localizedName(this.input.locale, this.project.profile, id, label);
  }

  palette(search = "") {
    const query = search.trim().toLowerCase();
    return this.input.pack.palette.map(item => ({ ...item, label: this.name(item.id, item.label) }))
      .filter(item => [item.id, item.label, item.group, ...item.keywords ?? []].some(s => s.toLowerCase().includes(query)));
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

  perform(action: ViewAction): EditorDecision {
    return this.commit(permission(action), action, () => execute(this.project, this.viewId, this.input.pack,
      this.binding.actor, this.head.sequence + 1, action));
  }

  /** Click or keyboard picks omit pointerId. Drag must end on the pointer that started it. */
  beginConnection(type: string, from: OccurrenceRef, pointerId?: number) {
    try {
      this.guard("connect");
      if (this.connection) refuse("busy-gesture");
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

  cancelGesture() { this.connection = undefined; }

  fold(ids: readonly OccurrenceRef[]): EditorDecision {
    return this.commit("fold", { ids }, () => {
      const p = this.project, id = this.viewId, view = p.views[id]!;
      const groups = new Set(Object.values(view.entityOccurrences).map(o => o.group && view.groups[o.group]?.occurrence));
      if (ids.some(occ => !groups.has(occ))) refuse("fold");
      if (editorDigest(ids) === editorDigest(this.collapsed)) refuse("unchanged");
      const state = p.settings[id]!;
      return { project: { ...p, folds: { ...p.folds, [id]: [...ids] },
        settings: { ...p.settings, [id]: { ...state, version: state.version + 1 } } },
        affected: [...this.collapsed, ...ids] };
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
      if (!this.active || !this.input.isCurrent()) refuse("revoked");
      this.notify();
      return { status: "saved", snapshot: this.snapshot() };
    } catch (error) { return this.failure(error); }
  }
}
