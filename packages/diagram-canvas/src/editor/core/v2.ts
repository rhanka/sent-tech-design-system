import { canonicalise, verifyPlacementLocks, type DiagramPlacement, type Geometry, type Point } from "@sentropic/diagram-core";
import type { LayoutId, NotationId } from "../../views/index.js";
import type { BpmnProject } from "../../views/project.js";
import {
  EDITOR_ACTIONS, EDITOR_HISTORY_LIMIT, EDITOR_JOURNAL_SCHEMA, EDITOR_PROJECT_SCHEMA, type EditorAction, type EditorAuditEntry,
  type EditorHead, type EditorProjectV1, type EditorReceipt,
} from "./contracts.js";
import { assertValidEditorProject, cloneEditorValue, editorBindings, editorDigest, EDITOR_GEOMETRY_LIMIT } from "./project.js";
import { decodeJournal } from "./journal.js";

export const PROJECT_V2 = "ds:diagram-editor-project/2";
export const JOURNAL_V2 = "ds:diagram-editor-journal/2";

/** The active geometry lives in DiagramState. An absent route differs from []. */
export interface LayoutSnapshot {
  readonly boxes: Readonly<Record<string, Geometry>>;
  readonly bends: Readonly<Record<string, readonly Point[]>>;
  readonly placement: DiagramPlacement;
  readonly noPlacement?: true;
  readonly manual?: readonly string[];
}
export interface ViewSettings {
  readonly version: number;
  readonly layout: LayoutId;
  readonly notation: NotationId;
  readonly defaults: { readonly layout: LayoutId; readonly notation: NotationId };
  readonly inactive: Readonly<Partial<Record<LayoutId, LayoutSnapshot>>>;
  readonly summary?: boolean;
  /** Use the editor's layout and notation rules when reading this saved choice. */
  readonly editorRendering?: true;
  /** Explicit coordinates in a layout that otherwise computes placement. */
  readonly manual?: readonly string[];
}
export interface EditorProjectV2 extends Omit<EditorProjectV1, "schema"> {
  readonly schema: typeof PROJECT_V2;
  readonly settings: Readonly<Record<string, ViewSettings>>;
  readonly bpmnViews?: BpmnProject["bpmnViews"];
  /** Updated projections for views edited structurally. The source cache stays byte-comparable for export. */
  readonly bpmnRenderViews?: BpmnProject["bpmnViews"];
}
export type Project = EditorProjectV1 | EditorProjectV2;

const layouts: LayoutId[] = ["architecture", "workflow", "sequence", "class", "erd", "lifecycle", "dataflow", "timeline", "tree", "file"];
const notations: NotationId[] = ["atlas", "archimate", "simple", "bpmn"];
const finite = (v: number) => Number.isFinite(v) && Math.abs(v) <= EDITOR_GEOMETRY_LIMIT;
const point = (p: Point) => finite(p.x) && finite(p.y);
const record = (v: unknown) => v !== null && typeof v === "object" && !Array.isArray(v);

export function validateV2(project: EditorProjectV2) {
  if (project.schema !== PROJECT_V2) throw Error("unknown-project-schema");
  assertValidEditorProject({ ...project, schema: EDITOR_PROJECT_SCHEMA }, { bindings: editorBindings(project.profile) });
  if (!record(project.settings) || Object.keys(project.settings).length !== Object.keys(project.views).length) throw Error("foreign-settings");
  for (const [key, view] of Object.entries(project.views)) {
    const state = project.settings[key];
    const validManual = (ids: readonly string[] | undefined) => ids === undefined ||
      (Array.isArray(ids) && new Set(ids).size === ids.length &&
        ids.every(id => typeof id === "string" && Object.hasOwn(view.entityOccurrences, id)));
    if (!state || !record(state.inactive) || !Number.isSafeInteger(state.version) || state.version < 0 ||
        ![state, state.defaults].every(s => layouts.includes(s.layout) && notations.includes(s.notation)) ||
        !validManual(state.manual) || (state.summary !== undefined && typeof state.summary !== "boolean") ||
        (state.editorRendering !== undefined && state.editorRendering !== true)) throw Error("invalid-settings");
    for (const rel of Object.values(view.relationOccurrences)) {
      if (rel.waypoints && !rel.waypoints.every(point)) throw Error("invalid-route");
    }
    for (const [id, snapshot] of Object.entries(state.inactive)) {
      if (!layouts.includes(id as LayoutId) || state.layout === id || !record(snapshot.boxes) ||
          !record(snapshot.bends) || !record(snapshot.placement?.locks) || !validManual(snapshot.manual) ||
          snapshot.manual?.some(occ => !Object.hasOwn(snapshot.boxes, occ)) ||
          (snapshot.noPlacement !== undefined && snapshot.noPlacement !== true)) throw Error("invalid-layout");
      for (const [occ, box] of Object.entries(snapshot.boxes)) {
        if (!view.entityOccurrences[occ] || !point(box) || !finite(box.width) || !finite(box.height) ||
            box.width <= 0 || box.height <= 0) throw Error("invalid-override");
      }
      for (const [occ, bends] of Object.entries(snapshot.bends)) {
        if (!view.relationOccurrences[occ] || !Array.isArray(bends) || !bends.every(point)) throw Error("invalid-route");
      }
      const p = snapshot.placement;
      if (p.schema !== "ds:diagram-placement/1" || p.viewId !== key || p.documentId !== project.document.documentId ||
          !["manual", "bands", "rank"].includes(p.layoutMode) || verifyPlacementLocks(p, view).length)
        throw Error("invalid-placement");
    }
    for (const placement of [project.placements[key], ...Object.values(state.inactive).map(s => s.placement)]) {
      if (placement && Object.values(placement.locks).some(l => !point(l) || !finite(l.w ?? 1) || !finite(l.h ?? 1)))
        throw Error("invalid-lock");
    }
  }
}

export function migrateProject(input: Project): EditorProjectV2 {
  const project = cloneEditorValue(input);
  if (project.schema === PROJECT_V2) { validateV2(project); return project; }
  // validateV2 checks the v1 contract as well. Check the discriminator before
  // replacing it, then validate the entire candidate exactly once.
  if (project.schema !== EDITOR_PROJECT_SCHEMA) throw Error("unknown-project-schema");
  const defaults = { layout: "architecture", notation: project.profile === "archimate@2" ? "archimate" : "atlas" } as const;
  const settings = Object.fromEntries(Object.keys(project.views).map(id =>
    [id, { ...defaults, defaults, version: 0, inactive: {} }]));
  const result = { ...project, schema: PROJECT_V2, settings } as const;
  validateV2(result);
  return result;
}

export function projectHead(p: EditorProjectV2, sequence: number, packVersion: string): EditorHead {
  const viewHeads = Object.fromEntries(Object.entries(p.views).map(([key, view]) =>
    [key, editorDigest({ view, settings: p.settings[key], placement: p.placements[key] ?? null,
      presentation: p.presentations[key] ?? null, folds: p.folds[key] ?? [] })]));
  return { sequence, packVersion, viewHeads, profile: p.profile, revision: p.document.revision,
    projectDigest: editorDigest({ project: p, sequence, packVersion }) };
}

export interface Change {
  readonly receipt: EditorReceipt;
  readonly before: EditorHead;
  readonly after: EditorHead;
  readonly actor: string;
  readonly action: EditorAction;
  readonly affected: readonly string[];
  readonly committedAt: number;
}
export interface JournalV2 {
  readonly schema: typeof JOURNAL_V2;
  readonly project: EditorProjectV2;
  readonly legacy: readonly EditorAuditEntry[];
  readonly audit: readonly Change[];
  readonly undo: readonly EditorProjectV2[];
  readonly redo: readonly EditorProjectV2[];
}

/** One immutable transition. A save only persists these bytes, never appends history. */
export function appendChange(j: JournalV2, candidate: EditorProjectV2, version: string, actor: string,
  action: EditorAction, affected: readonly string[], request: unknown, committedAt: number, continueUndo = false): JournalV2 {
  const before = journalHead(j, version), sequence = before.sequence + 1;
  const after = projectHead(candidate, sequence, version);
  const kind = action === "undo" || action === "redo" ? action : "gesture";
  const requestDigest = editorDigest({ actor, request, base: before.projectDigest });
  const receipt: EditorReceipt = { kind, sequence, opId: "edit-" + requestDigest, requestDigest,
    reviewedBase: before.projectDigest, candidateDigest: editorDigest(candidate) };
  const change: Change = { actor, action, affected, before, after, receipt, committedAt };
  return {
    schema: JOURNAL_V2, project: candidate, legacy: j.legacy, audit: [...j.audit, change],
    undo: kind === "undo" ? j.undo.slice(0, -1) : continueUndo ? j.undo : [...j.undo, j.project].slice(-EDITOR_HISTORY_LIMIT),
    redo: kind === "undo" ? [...j.redo, j.project] : kind === "redo" ? j.redo.slice(0, -1) : [],
  };
}
export function journalHead(j: JournalV2, version: string) {
  return projectHead(j.project, j.legacy.length + j.audit.length, version);
}

export function encodeJournal(j: JournalV2) {
  return canonicalise({ ...j, digest: editorDigest(j) });
}

/** Verify v1 receipts against the original bytes before migrating any snapshot.
 * Never rewrite historical receipts or write to storage during activation. */
export function readJournal(raw: string | null, initial: Project, version: string): JournalV2 {
  if (raw === null) return { schema: JOURNAL_V2, project: migrateProject(initial), audit: [], legacy: [], undo: [], redo: [] };
  const parsed = JSON.parse(raw);
  let j: JournalV2;
  if (parsed.schema === EDITOR_JOURNAL_SCHEMA) {
    const old = decodeJournal(raw, { ...initial, schema: EDITOR_PROJECT_SCHEMA }, initial.profile, version, {});
    j = { schema: JOURNAL_V2, project: migrateProject(old.project), legacy: old.audit, audit: [],
      undo: old.undo.map(migrateProject), redo: old.redo.map(migrateProject) };
  } else {
    const { digest, ...body } = parsed;
    if (body.schema !== JOURNAL_V2 || digest !== editorDigest(body)) throw Error("damaged-journal");
    j = body;
  }
  if (![j.audit, j.legacy, j.undo, j.redo].every(Array.isArray) ||
      j.undo.length + j.redo.length > EDITOR_HISTORY_LIMIT) throw Error("invalid-history");
  for (const p of [j.project, ...j.undo, ...j.redo]) {
    if (p.profile !== initial.profile || p.document.documentId !== initial.document.documentId ||
        p.projectId !== initial.projectId) throw Error("foreign-project");
    validateV2(p);
  }
  const seen = new Set(j.legacy.map(entry => entry.receipt.opId));
  for (const [i, change] of j.audit.entries()) {
    const { before, after, action, receipt } = change;
    const previous = j.audit[i - 1];
    if (!EDITOR_ACTIONS.includes(action) || !change.actor || !Array.isArray(change.affected) ||
        !Number.isFinite(change.committedAt) || seen.has(receipt.opId) || receipt.opId !== "edit-" + receipt.requestDigest ||
        receipt.kind !== (action === "undo" || action === "redo" ? action : "gesture") ||
        before.profile !== initial.profile || after.profile !== initial.profile ||
        before.sequence !== j.legacy.length + i || after.sequence !== before.sequence + 1 ||
        receipt.sequence !== after.sequence || receipt.reviewedBase !== before.projectDigest ||
        before.packVersion !== version || after.packVersion !== version ||
        (previous && editorDigest(previous.after) !== editorDigest(before))) throw Error("damaged-audit");
    seen.add(receipt.opId);
  }
  const tail = j.audit.at(-1);
  if (tail && (tail.receipt.candidateDigest !== editorDigest(j.project) ||
      editorDigest(tail.after) !== editorDigest(journalHead(j, version)))) throw Error("stale-journal");
  return j;
}
