/**
 * Wrapper around #484 authored fixed layout for both `archimate@2` and
 * `generic@2` (Stage 1 / G01).
 *
 * Ensures:
 *   - Only supported single-profile documents (`archimate@2` or `generic@2`)
 *     enter the fixed-geometry path.
 *   - Foreign placements (schema, documentId, viewId, or lock mismatch) and
 *     composition grids fail loudly with typed `EditorReason`s.
 *   - `authoredGeometry: placement` is always passed explicitly so repeated
 *     drawings of the same entity get private obstacle/dock keys via
 *     `occurrenceGraph` and phone-width resizes never move or restack boxes.
 */

import {
  ARCHIMATE2_PROFILE_ID,
  DIAGRAM_PLACEMENT_SCHEMA,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  GENERIC2_PROFILE_ID,
  allProfilesRegistry,
  shippedExecutorBindings,
  verifyPlacementLocks,
  type DiagramPlacement,
  type DiagramPresentation,
  type EntityPresentation,
  type OccurrenceRef,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";
import { retainedRects } from "../../layout/authored.js";
import { layoutMeasured } from "../../layout/measured.js";
import type { LineMeasurer } from "../../layout/measure.js";
import type { LayoutOptions, LayoutResult } from "../../layout/types.js";
import type { Rect } from "../../transform.js";
import type { EditorReason } from "../core/contracts.js";

export const AUTHORED_LAYOUT_PROFILES = [
  ARCHIMATE2_PROFILE_ID,
  GENERIC2_PROFILE_ID,
] as const;

export interface ValidateAuthoredPlacementInput {
  readonly document: SemanticDocument;
  readonly view: ViewDocument;
  readonly placement: DiagramPlacement;
  readonly hasComposition?: boolean;
}

export type ValidateAuthoredPlacementResult =
  | { readonly ok: true; readonly rects: ReadonlyMap<OccurrenceRef, Rect> }
  | { readonly ok: false; readonly reasons: readonly EditorReason[] };

export function validateAuthoredPlacement(
  input: ValidateAuthoredPlacementInput,
): ValidateAuthoredPlacementResult {
  const { document, view, placement, hasComposition } = input;
  const reasons: EditorReason[] = [];

  if (
    document.profileRefs.length !== 1 ||
    !(AUTHORED_LAYOUT_PROFILES as readonly string[]).includes(document.profileRefs[0]!)
  ) {
    reasons.push({
      code: "unsupported-profile",
      message: `Authored fixed layout supports only single archimate@2 or generic@2 profiles; got [${document.profileRefs.join(", ")}]`,
    });
  }
  if (hasComposition === true) {
    reasons.push({
      code: "composition-grid-unsupported",
      message: "Composition grids cannot be combined with authored placement geometry",
    });
  }
  if (view.semanticDocumentId !== document.documentId) {
    reasons.push({
      code: "foreign-placement",
      message: `View "${view.viewId}" targets document "${view.semanticDocumentId}" instead of "${document.documentId}"`,
      refs: [view.viewId, view.semanticDocumentId, document.documentId],
    });
  }
  if (
    placement.schema !== DIAGRAM_PLACEMENT_SCHEMA ||
    placement.documentId !== document.documentId ||
    placement.viewId !== view.viewId
  ) {
    reasons.push({
      code: "foreign-placement",
      message: `Placement is bound to "${placement.documentId}/${placement.viewId}" instead of "${document.documentId}/${view.viewId}"`,
      refs: [placement.documentId, placement.viewId],
    });
  }

  if (reasons.length > 0) return { ok: false, reasons };

  const lockProblems = verifyPlacementLocks(placement, view);
  if (lockProblems.length > 0) {
    return {
      ok: false,
      reasons: lockProblems.map((problem) => ({
        code: "foreign-placement",
        message: problem,
        refs: [view.viewId],
      })),
    };
  }

  const resolved = retainedRects(view, placement);
  if (typeof resolved === "string") {
    return {
      ok: false,
      reasons: [{ code: "invalid-geometry", message: resolved, refs: [view.viewId] }],
    };
  }

  return { ok: true, rects: resolved };
}

function defaultPresentationFor(
  document: SemanticDocument,
  view: ViewDocument,
): DiagramPresentation {
  const entities: Record<string, EntityPresentation> = {};
  for (const occ of Object.values(view.entityOccurrences)) {
    const entity = document.entities[occ.entity];
    const nameAttr = entity?.attributes["name"];
    const title = nameAttr?.kind === "text" && nameAttr.value ? nameAttr.value : occ.entity;
    const isContainer = entity?.type === "container" || entity?.type === "grouping";
    entities[occ.id] = {
      form: isContainer ? "container" : "card",
      text: { title },
    };
  }
  return {
    contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
    entities,
    legends: {},
    categoryTokens: [],
  };
}

export interface LayoutAuthoredViewInput {
  readonly document: SemanticDocument;
  readonly view: ViewDocument;
  readonly placement: DiagramPlacement;
  readonly presentation?: DiagramPresentation;
  readonly collapsed?: readonly OccurrenceRef[];
  readonly targetWidth?: number;
  readonly measureLines: LineMeasurer;
  readonly baseOptions?: Omit<LayoutOptions, "authoredGeometry" | "collapsed" | "targetWidth" | "measureLines">;
}

export type LayoutAuthoredViewResult =
  | {
      readonly ok: true;
      readonly layout: Extract<LayoutResult, { readonly status: "laid-out" }>;
      readonly rects: ReadonlyMap<OccurrenceRef, Rect>;
    }
  | { readonly ok: false; readonly reasons: readonly EditorReason[] };

/**
 * Run `#484` `layoutMeasured` strictly in authored fixed-geometry mode using
 * the validated `DiagramPlacement`. Phone-width `targetWidth` values never
 * restack or move authored boxes.
 */
export function layoutAuthoredView(
  input: LayoutAuthoredViewInput,
): LayoutAuthoredViewResult {
  const checked = validateAuthoredPlacement({
    document: input.document,
    view: input.view,
    placement: input.placement,
    hasComposition: input.baseOptions?.hints?.composition !== undefined,
  });
  if (!checked.ok) return checked;

  const presentation =
    input.presentation ??
    input.baseOptions?.presentation ??
    input.view.presentation.diagram ??
    defaultPresentationFor(input.document, input.view);

  const measureText =
    input.baseOptions?.measureText ??
    ((text: string) => {
      const m = input.measureLines({
        text,
        role: "body",
        availableWidth: Number.MAX_SAFE_INTEGER,
        allocatedLines: 1,
        folded: false,
      });
      return { width: m.width, height: m.height };
    });

  const options: LayoutOptions = {
    registry: allProfilesRegistry,
    bindings: shippedExecutorBindings,
    ...input.baseOptions,
    measureText,
    presentation,
    authoredGeometry: input.placement,
    collapsed: input.collapsed ?? [],
    measureLines: input.measureLines,
    ...(input.targetWidth === undefined ? { targetWidth: 1280 } : { targetWidth: input.targetWidth }),
    ...(input.baseOptions?.viewId === undefined ? { viewId: input.view.viewId } : {}),
  };

  const layout = layoutMeasured(input.document, options, input.view);
  if (layout.status !== "laid-out") {
    return {
      ok: false,
      reasons: layout.refusals.map((r) => ({
        code: r.code,
        message: `${r.path}: ${r.message}`,
      })),
    };
  }

  return { ok: true, layout, rects: checked.rects };
}
