/**
 * Versioned atomic journal writer with complete multi-view head digests
 * (Stage 1 / C05).
 *
 * Keeps the legacy cooperation journal (`../session.ts`) isolated. Every commit
 * validates the full `EditorHead` (including every secondary view's head,
 * `projectDigest`, `revision`, `sequence`, `profile`, and `packVersion`),
 * validates the candidate project, and swaps the entire journal record in one
 * compare-and-swap call.
 */

import {
  canonicalise,
  type ExecutorProfileBindings,
  type OccurrenceRef,
  type ProfileId,
  type ProfileRegistry,
} from "@sentropic/diagram-core";
import {
  EDITOR_HISTORY_LIMIT,
  EDITOR_JOURNAL_SCHEMA,
  EDITOR_PROJECT_SCHEMA,
  type EditorAuditEntry,
  type EditorCommitKind,
  type EditorDecision,
  type EditorHead,
  type EditorIntent,
  type EditorProjectV1,
  type EditorReceipt,
  type EditorSnapshot,
  type EditorStorage,
  type SubtreeMoveEntry,
} from "./contracts.js";
import {
  assertValidEditorProject,
  cloneEditorValue,
  editorDigest,
  isLegacyCooperationRecord,
  validateEditorProject,
} from "./project.js";

export interface EditorJournalV1 {
  readonly schema: typeof EDITOR_JOURNAL_SCHEMA;
  readonly project: EditorProjectV1;
  readonly audit: readonly EditorAuditEntry[];
  readonly undo: readonly EditorProjectV1[];
  readonly redo: readonly EditorProjectV1[];
}

export interface EditorCommitRequest {
  readonly opId: string;
  readonly kind: EditorCommitKind;
  readonly expectedHead: EditorHead;
  readonly candidate: EditorProjectV1;
  readonly intents: readonly (EditorIntent | "undo" | "redo")[];
  readonly pinChanges?: readonly OccurrenceRef[];
  readonly moved?: readonly SubtreeMoveEntry[];
}

export interface OpenEditorJournalInput {
  readonly storage: EditorStorage;
  readonly initialProject: EditorProjectV1;
  readonly authorizedProfile: ProfileId;
  readonly packVersion: string;
  readonly now?: () => number;
  readonly registry?: ProfileRegistry;
  readonly bindings?: ExecutorProfileBindings;
}

const OP_ID_PATTERN = /^[a-zA-Z0-9_-]{1,96}$/;

function isValidOpId(opId: string): boolean {
  return typeof opId === "string" && OP_ID_PATTERN.test(opId);
}

/**
 * Compute the complete head digest for an `EditorProjectV1`. Every retained
 * view (primary or secondary), its placement, presentation, and fold list
 * contributes to `viewHeads[viewId]`, and all of them plus document, profile,
 * packVersion, constraints, and sequence contribute to `projectDigest`.
 */
export function computeEditorHead(
  project: EditorProjectV1,
  sequence: number,
  packVersion: string,
): EditorHead {
  const viewIds = Object.keys(project.views).sort();
  const viewHeads: Record<string, string> = {};
  for (const viewId of viewIds) {
    viewHeads[viewId] = editorDigest({
      view: project.views[viewId],
      placement: project.placements[viewId] ?? null,
      presentation: project.presentations[viewId] ?? null,
      fold: project.folds[viewId] ?? [],
    });
  }
  const projectDigest = editorDigest({
    schema: EDITOR_PROJECT_SCHEMA,
    projectId: project.projectId,
    profile: project.profile,
    packVersion,
    sequence,
    document: project.document,
    viewHeads,
    constraints: project.constraints ?? null,
  });
  return {
    revision: project.document.revision,
    sequence,
    profile: project.profile,
    packVersion,
    projectDigest,
    viewHeads,
  };
}

/** Exact equality check across every field of {@link EditorHead}. */
export function sameEditorHead(a: EditorHead, b: EditorHead): boolean {
  if (
    a.revision !== b.revision ||
    a.sequence !== b.sequence ||
    a.profile !== b.profile ||
    a.packVersion !== b.packVersion ||
    a.projectDigest !== b.projectDigest
  ) {
    return false;
  }
  const aKeys = Object.keys(a.viewHeads).sort();
  const bKeys = Object.keys(b.viewHeads).sort();
  if (aKeys.length !== bKeys.length) return false;
  for (let i = 0; i < aKeys.length; i += 1) {
    const key = aKeys[i]!;
    if (key !== bKeys[i] || a.viewHeads[key] !== b.viewHeads[key]) {
      return false;
    }
  }
  return true;
}

export function decodeJournal(
  raw: string | null,
  initial: EditorProjectV1,
  authorizedProfile: ProfileId,
  packVersion: string,
  validationOptions: { registry?: ProfileRegistry; bindings?: ExecutorProfileBindings },
): EditorJournalV1 {
  if (raw === null) {
    return {
      schema: EDITOR_JOURNAL_SCHEMA,
      project: cloneEditorValue(initial),
      audit: [],
      undo: [],
      redo: [],
    };
  }
  const parsed: unknown = JSON.parse(raw);
  if (isLegacyCooperationRecord(parsed)) {
    throw new Error("legacy-journal-schema: Legacy cooperation journal must stay on the isolated legacy codec");
  }
  const journal = parsed as EditorJournalV1;
  if (journal.schema !== EDITOR_JOURNAL_SCHEMA) {
    throw new Error(`unknown-journal-schema: Expected "${EDITOR_JOURNAL_SCHEMA}", got "${String(journal.schema)}"`);
  }
  if (!Array.isArray(journal.audit) || !Array.isArray(journal.undo) || !Array.isArray(journal.redo)) {
    throw new Error("damaged-journal: audit, undo, and redo must be arrays");
  }
  if (journal.project.projectId !== initial.projectId || journal.project.document.documentId !== initial.document.documentId) {
    throw new Error("foreign-journal: Saved journal does not belong to this project");
  }
  assertValidEditorProject(journal.project, { authorizedProfile, ...validationOptions });

  if (journal.audit.length > 0) {
    const last = journal.audit[journal.audit.length - 1]!;
    const expectedHead = computeEditorHead(journal.project, journal.audit.length, packVersion);
    if (
      last.receipt.sequence !== journal.audit.length ||
      last.receipt.candidateDigest !== editorDigest(journal.project) ||
      editorDigest(last.after) !== editorDigest(expectedHead)
    ) {
      throw new Error("damaged-journal: Audit chain tail does not match project head");
    }
  }
  if (journal.undo.length > EDITOR_HISTORY_LIMIT) {
    throw new Error(`damaged-journal: Undo stack exceeds limit (${EDITOR_HISTORY_LIMIT})`);
  }
  return journal;
}

/**
 * Open a versioned atomic editor journal bound to `storage`, `initialProject`,
 * `authorizedProfile`, and `packVersion`.
 */
export async function openEditorJournal(input: OpenEditorJournalInput) {
  const { storage, authorizedProfile, packVersion, registry, bindings } = input;
  const now = input.now ?? Date.now;
  const validationOptions = {
    ...(registry === undefined ? {} : { registry }),
    ...(bindings === undefined ? {} : { bindings }),
  };

  const initial = cloneEditorValue(input.initialProject);
  assertValidEditorProject(initial, { authorizedProfile, ...validationOptions });

  let raw = await storage.load();
  let journal = decodeJournal(raw, initial, authorizedProfile, packVersion, validationOptions);
  let saving = false;

  const currentHead = (): EditorHead => computeEditorHead(journal.project, journal.audit.length, packVersion);
  const receiptFor = (opId: string): EditorReceipt | undefined =>
    journal.audit.find((entry) => entry.receipt.opId === opId)?.receipt;

  function snapshot(): EditorSnapshot {
    return cloneEditorValue({
      sequence: journal.audit.length,
      project: journal.project,
      head: currentHead(),
      canUndo: journal.undo.length > 0,
      canRedo: journal.redo.length > 0,
    });
  }

  async function commit(request: EditorCommitRequest): Promise<EditorDecision> {
    if (!isValidOpId(request.opId)) {
      return {
        status: "refused",
        reason: { code: "invalid-op-id", message: `Invalid operation ID "${String(request.opId)}"` },
      };
    }

    const requestDigest = editorDigest({
      opId: request.opId,
      kind: request.kind,
      expectedHead: request.expectedHead,
      candidate: request.candidate,
      intents: request.intents,
    });

    const prior = receiptFor(request.opId);
    if (prior !== undefined) {
      if (prior.requestDigest === requestDigest) {
        return { status: "accepted", receipt: cloneEditorValue(prior) };
      }
      return {
        status: "refused",
        reason: {
          code: "op-id-reused",
          message: `Operation ID "${request.opId}" was already committed with a different request`,
        },
      };
    }

    if (saving) {
      return {
        status: "refused",
        reason: { code: "save-in-progress", message: "A save is already in progress" },
      };
    }

    const activeHead = currentHead();
    if (!sameEditorHead(request.expectedHead, activeHead)) {
      return {
        status: "conflict",
        reason: {
          code: "stale-head",
          message: "One or more retained views or the project head changed before save",
        },
      };
    }

    const candidate = cloneEditorValue(request.candidate);
    if (candidate.projectId !== initial.projectId || candidate.document.documentId !== initial.document.documentId) {
      return {
        status: "refused",
        reason: {
          code: "foreign-project",
          message: "Candidate project does not match the bound project and document",
        },
      };
    }

    const reasons = validateEditorProject(candidate, { authorizedProfile, ...validationOptions });
    if (reasons.length > 0) {
      return { status: "refused", reason: reasons[0]! };
    }

    const nextSequence = journal.audit.length + 1;
    const afterHead = computeEditorHead(candidate, nextSequence, packVersion);
    const receipt: EditorReceipt = {
      opId: request.opId,
      requestDigest,
      candidateDigest: editorDigest(candidate),
      reviewedBase: activeHead.projectDigest,
      sequence: nextSequence,
      kind: request.kind,
    };
    const entry: EditorAuditEntry = {
      receipt,
      committedAt: now(),
      after: afterHead,
      intents: cloneEditorValue(request.intents),
      pinChanges: [...(request.pinChanges ?? [])],
      moved: cloneEditorValue(request.moved ?? []),
    };

    const nextUndo =
      request.kind === "undo"
        ? journal.undo.slice(0, -1)
        : [...journal.undo.slice(-(EDITOR_HISTORY_LIMIT - 1)), journal.project];
    const nextRedo =
      request.kind === "undo"
        ? [...journal.redo, journal.project]
        : request.kind === "redo"
          ? journal.redo.slice(0, -1)
          : [];

    const nextJournal: EditorJournalV1 = {
      schema: EDITOR_JOURNAL_SCHEMA,
      project: candidate,
      audit: [...journal.audit, entry],
      undo: nextUndo,
      redo: nextRedo,
    };
    const nextBytes = canonicalise(nextJournal);

    saving = true;
    try {
      const swapped = await storage.compareAndSwap(raw, nextBytes);
      if (!swapped) {
        const latest = await storage.load();
        journal = decodeJournal(latest, initial, authorizedProfile, packVersion, validationOptions);
        raw = latest;
        const winnerReceipt = receiptFor(request.opId);
        if (winnerReceipt !== undefined && winnerReceipt.requestDigest === requestDigest) {
          return { status: "accepted", receipt: cloneEditorValue(winnerReceipt) };
        }
        return {
          status: "conflict",
          reason: {
            code: "cas-conflict",
            message: "Storage was modified by a concurrent writer; reloaded winning state",
          },
        };
      }
      journal = nextJournal;
      raw = nextBytes;
      return { status: "accepted", receipt: cloneEditorValue(receipt) };
    } catch (error) {
      return {
        status: "refused",
        reason: {
          code: "storage-error",
          message: error instanceof Error ? error.message : "Failed to save journal",
        },
      };
    } finally {
      saving = false;
    }
  }

  return {
    head: currentHead,
    snapshot,
    history: () => cloneEditorValue(journal.audit),
    undoDepth: () => journal.undo.length,
    redoDepth: () => journal.redo.length,
    peekUndo: () => {
      const top = journal.undo[journal.undo.length - 1];
      return top === undefined ? undefined : cloneEditorValue(top);
    },
    peekRedo: () => {
      const top = journal.redo[journal.redo.length - 1];
      return top === undefined ? undefined : cloneEditorValue(top);
    },
    status(opId: string) {
      const receipt = receiptFor(opId);
      if (receipt !== undefined) return { status: "accepted" as const, receipt: cloneEditorValue(receipt) };
      return { status: "unknown" as const };
    },
    commit,
  };
}

export type EditorJournalHandle = Awaited<ReturnType<typeof openEditorJournal>>;
