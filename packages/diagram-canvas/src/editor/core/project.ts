/**
 * Versioned editor project codec and per-view validator (Stage 1 / C04).
 *
 * Isolates the legacy cooperation fixture codec (`../project.ts`) completely:
 * legacy records (`ds:cooperation-constraints/*`, `ds:cooperation-journal/*`)
 * are detected and refused without rewriting their bytes.
 */

import {
  DIAGRAM_PLACEMENT_SCHEMA,
  allProfilesRegistry,
  canonicalise,
  createState,
  sha256Hex,
  shippedExecutorBindings,
  validateState,
  verifyPlacementLocks,
  type ExecutorProfileBindings,
  type OccurrenceRef,
  type ProfileId,
  type ProfileRegistry,
  type ViewDocument,
} from "@sentropic/diagram-core";
import {
  EDITOR_PROJECT_SCHEMA,
  type EditorProjectV1,
  type EditorReason,
} from "./contracts.js";

export const EDITOR_GEOMETRY_LIMIT = 100_000 as const;

export const LEGACY_COOPERATION_SCHEMAS = [
  "ds:cooperation-constraints/1",
  "ds:cooperation-constraints/2",
  "ds:cooperation-journal/1",
  "ds:cooperation-journal/2",
] as const;

export interface EditorValidationOptions {
  readonly authorizedProfile?: ProfileId;
  readonly registry?: ProfileRegistry;
  readonly bindings?: ExecutorProfileBindings;
}

export type DecodeEditorProjectResult =
  | { readonly ok: true; readonly project: EditorProjectV1 }
  | { readonly ok: false; readonly reasons: readonly EditorReason[] };

export function editorDigest(data: unknown): string {
  return sha256Hex(canonicalise(data));
}

export function cloneEditorValue<T>(data: T): T {
  return JSON.parse(canonicalise(data)) as T;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Identify legacy cooperation project or journal payloads so callers keep
 * them on the isolated legacy codec and never rewrite their bytes.
 */
export function isLegacyCooperationRecord(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  const schema = value["schema"];
  if (typeof schema === "string" && (LEGACY_COOPERATION_SCHEMAS as readonly string[]).includes(schema)) {
    return true;
  }
  const constraints = value["constraints"];
  if (isPlainObject(constraints)) {
    const constraintSchema = constraints["schema"];
    if (
      typeof constraintSchema === "string" &&
      (LEGACY_COOPERATION_SCHEMAS as readonly string[]).includes(constraintSchema)
    ) {
      return true;
    }
  }
  return false;
}

function validateGeometry(
  viewKey: string,
  view: ViewDocument,
  reasons: EditorReason[],
): void {
  for (const [occKey, occ] of Object.entries(view.entityOccurrences)) {
    if (occ.id !== occKey) {
      reasons.push({
        code: "occurrence-key-mismatch",
        message: `View "${viewKey}" entity occurrence key "${occKey}" does not match id "${occ.id}"`,
        refs: [viewKey, occKey, occ.id],
      });
    }
    const { x, y, width, height } = occ.geometry;
    const coordsOk = [x, y, width, height].every(
      (v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= EDITOR_GEOMETRY_LIMIT,
    );
    if (!coordsOk || width <= 0 || height <= 0) {
      reasons.push({
        code: "invalid-geometry",
        message: `Occurrence "${occKey}" in view "${viewKey}" has invalid geometry`,
        refs: [viewKey, occKey],
      });
    }
  }
}

/**
 * Validate a versioned `EditorProjectV1` including profile agreement,
 * per-view map isolation (`views`, `placements`, `presentations`, `folds`),
 * lock ownership/consistency, geometry bounds, and full Core state validation.
 */
export function validateEditorProject(
  project: EditorProjectV1,
  options: EditorValidationOptions = {},
): readonly EditorReason[] {
  const reasons: EditorReason[] = [];

  if (!isPlainObject(project)) {
    return [{ code: "invalid-project", message: "Editor project must be a plain object" }];
  }
  if (isLegacyCooperationRecord(project)) {
    return [
      {
        code: "legacy-project-schema",
        message: "Legacy cooperation project cannot be opened as ds:diagram-editor-project/1",
      },
    ];
  }
  if (project.schema !== EDITOR_PROJECT_SCHEMA) {
    reasons.push({
      code: "unknown-project-schema",
      message: `Expected project schema "${EDITOR_PROJECT_SCHEMA}", received "${String(project.schema)}"`,
    });
    return reasons;
  }
  if (typeof project.projectId !== "string" || project.projectId.trim().length === 0) {
    reasons.push({
      code: "invalid-project-id",
      message: "Project ID must be a non-empty string",
    });
  }
  if (!isPlainObject(project.document) || !Array.isArray(project.document.profileRefs)) {
    reasons.push({
      code: "invalid-document",
      message: "Project document is missing or malformed",
    });
    return reasons;
  }

  // Strict single-profile guard across project, document, and host authorization.
  if (project.document.profileRefs.length !== 1 || project.document.profileRefs[0] !== project.profile) {
    reasons.push({
      code: "foreign-profile",
      message: `Document profiles [${project.document.profileRefs.join(", ")}] do not match project profile "${project.profile}"`,
    });
  }
  if (options.authorizedProfile !== undefined && project.profile !== options.authorizedProfile) {
    reasons.push({
      code: "foreign-profile",
      message: `Project profile "${project.profile}" does not match authorized profile "${options.authorizedProfile}"`,
    });
  }

  if (!isPlainObject(project.views)) {
    reasons.push({ code: "invalid-views", message: "Project views map must be a plain object" });
    return reasons;
  }
  if (!isPlainObject(project.placements)) {
    reasons.push({ code: "invalid-placements", message: "Project placements map must be a plain object" });
    return reasons;
  }
  if (!isPlainObject(project.presentations)) {
    reasons.push({ code: "invalid-presentations", message: "Project presentations map must be a plain object" });
    return reasons;
  }
  if (!isPlainObject(project.folds)) {
    reasons.push({ code: "invalid-folds", message: "Project folds map must be a plain object" });
    return reasons;
  }

  const views = project.views;
  for (const [viewKey, view] of Object.entries(views)) {
    if (!isPlainObject(view)) {
      reasons.push({ code: "invalid-view", message: `View "${viewKey}" must be a plain object`, refs: [viewKey] });
      continue;
    }
    if (view.viewId !== viewKey) {
      reasons.push({
        code: "view-key-mismatch",
        message: `Views map key "${viewKey}" does not match viewId "${view.viewId}"`,
        refs: [viewKey, view.viewId],
      });
    }
    if (view.semanticDocumentId !== project.document.documentId) {
      reasons.push({
        code: "view-document-mismatch",
        message: `View "${viewKey}" targets document "${view.semanticDocumentId}" instead of "${project.document.documentId}"`,
        refs: [viewKey, view.semanticDocumentId, project.document.documentId],
      });
    }
    validateGeometry(viewKey, view, reasons);
  }

  // Per-view placement isolation & lock consistency.
  for (const [placementKey, placement] of Object.entries(project.placements)) {
    const view = views[placementKey];
    if (view === undefined) {
      reasons.push({
        code: "foreign-placement",
        message: `Placement "${placementKey}" does not match any retained view`,
        refs: [placementKey],
      });
      continue;
    }
    if (!isPlainObject(placement) || placement.schema !== DIAGRAM_PLACEMENT_SCHEMA) {
      reasons.push({
        code: "foreign-placement",
        message: `Placement "${placementKey}" has invalid schema`,
        refs: [placementKey],
      });
      continue;
    }
    if (placement.documentId !== project.document.documentId || placement.viewId !== placementKey) {
      reasons.push({
        code: "foreign-placement",
        message: `Placement "${placementKey}" is bound to ${placement.documentId}/${placement.viewId}`,
        refs: [placementKey, placement.documentId, placement.viewId],
      });
      continue;
    }
    if (placement.layoutMode !== "manual" && placement.layoutMode !== "rank" && placement.layoutMode !== "bands") {
      reasons.push({
        code: "invalid-layout-mode",
        message: `Placement "${placementKey}" has unsupported layoutMode "${String(placement.layoutMode)}"`,
        refs: [placementKey],
      });
    }
    if (!isPlainObject(placement.locks)) {
      reasons.push({
        code: "invalid-lock",
        message: `Placement "${placementKey}" locks must be a plain object`,
        refs: [placementKey],
      });
      continue;
    }

    const lockProblems = verifyPlacementLocks(placement, view);
    for (const problem of lockProblems) {
      reasons.push({
        code: problem.startsWith("unknown occurrence") ? "foreign-lock" : "inconsistent-lock",
        message: `View "${placementKey}": ${problem}`,
        refs: [placementKey],
      });
    }

    for (const [lockKey, lock] of Object.entries(placement.locks)) {
      if (!isPlainObject(lock) || lock.occurrence !== lockKey) continue;
      const entityOcc = view.entityOccurrences[lockKey as OccurrenceRef];
      if (entityOcc !== undefined) {
        if (lock.x !== entityOcc.geometry.x || lock.y !== entityOcc.geometry.y) {
          reasons.push({
            code: "inconsistent-lock",
            message: `Lock "${lockKey}" in view "${placementKey}" (${lock.x}, ${lock.y}) differs from occurrence geometry (${entityOcc.geometry.x}, ${entityOcc.geometry.y})`,
            refs: [placementKey, lockKey],
          });
        }
        if (
          (lock.w !== undefined && lock.w !== entityOcc.geometry.width) ||
          (lock.h !== undefined && lock.h !== entityOcc.geometry.height)
        ) {
          reasons.push({
            code: "inconsistent-lock",
            message: `Lock "${lockKey}" size override in view "${placementKey}" differs from occurrence geometry`,
            refs: [placementKey, lockKey],
          });
        }
      }
    }
  }

  // Per-view presentations must belong to retained views.
  for (const presKey of Object.keys(project.presentations)) {
    if (views[presKey] === undefined) {
      reasons.push({
        code: "foreign-presentation",
        message: `Presentation "${presKey}" does not match any retained view`,
        refs: [presKey],
      });
    }
  }

  // Per-view folds must belong to retained views and reference unique occurrences of that view.
  for (const [foldKey, collapsed] of Object.entries(project.folds)) {
    const view = views[foldKey];
    if (view === undefined) {
      reasons.push({
        code: "foreign-fold",
        message: `Fold list "${foldKey}" does not match any retained view`,
        refs: [foldKey],
      });
      continue;
    }
    if (!Array.isArray(collapsed)) {
      reasons.push({
        code: "invalid-fold",
        message: `Fold list for view "${foldKey}" must be an array`,
        refs: [foldKey],
      });
      continue;
    }
    const seen = new Set<string>();
    for (const occId of collapsed) {
      if (typeof occId !== "string" || seen.has(occId)) {
        reasons.push({
          code: "invalid-fold",
          message: `Fold list for view "${foldKey}" contains invalid or duplicate occurrence "${String(occId)}"`,
          refs: [foldKey, String(occId)],
        });
        continue;
      }
      seen.add(occId);
      if (view.entityOccurrences[occId as OccurrenceRef] === undefined) {
        reasons.push({
          code: "foreign-fold",
          message: `Fold entry "${occId}" does not belong to view "${foldKey}"`,
          refs: [foldKey, occId],
        });
      }
    }
  }

  // Stop before Core validation if structural checks already failed.
  if (reasons.length > 0) return reasons;

  const diagnostics = validateState(createState(project.document, Object.values(views)), {
    registry: options.registry ?? allProfilesRegistry,
    bindings: options.bindings ?? shippedExecutorBindings,
  }).filter((entry) => entry.severity === "error");

  for (const diag of diagnostics) {
    reasons.push({
      code: diag.code,
      message: `${diag.path}: ${diag.message}`,
      ...(diag.refs === undefined ? {} : { refs: diag.refs }),
    });
  }

  return reasons;
}

export function assertValidEditorProject(
  project: EditorProjectV1,
  options: EditorValidationOptions = {},
): void {
  const reasons = validateEditorProject(project, options);
  if (reasons.length > 0) {
    throw new Error(reasons.map((r) => `${r.code}: ${r.message}`).join(" · "));
  }
}

export function encodeEditorProject(project: EditorProjectV1): string {
  return canonicalise(project);
}

export function decodeEditorProject(
  raw: string,
  options: EditorValidationOptions = {},
): DecodeEditorProjectResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return {
      ok: false,
      reasons: [
        {
          code: "invalid-json",
          message: error instanceof Error ? error.message : "Project bytes are not valid JSON",
        },
      ],
    };
  }
  if (isLegacyCooperationRecord(parsed)) {
    return {
      ok: false,
      reasons: [
        {
          code: "legacy-project-schema",
          message: "Legacy cooperation bytes must stay on the isolated legacy codec",
        },
      ],
    };
  }
  const project = parsed as EditorProjectV1;
  const reasons = validateEditorProject(project, options);
  if (reasons.length > 0) {
    return { ok: false, reasons };
  }
  return { ok: true, project };
}
