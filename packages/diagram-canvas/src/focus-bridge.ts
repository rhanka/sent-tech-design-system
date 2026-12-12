/**
 * Headless Focus dossier bridge for `@sentropic/diagram-canvas`.
 *
 * Re-exports validation, layout, shipped non-`generic@1` profile registry/bindings,
 * and the accessible process table helper with identical signatures and zero DOM or
 * side effects.
 */

export {
  layoutScene,
  shippedSceneBindings,
  shippedSceneRegistry,
  validateSceneDocument,
  type SceneDocument,
  type SceneLaidOut,
  type SceneLayoutInput,
  type SceneOccurrenceRef,
  type SceneOrientations,
  type ScenePresentation,
  type SceneView,
} from "./presentation/diagramSceneModel.js";

export { renderErdTable } from "./presentation/erd.js";
export { renderDataFlowTable, renderProcessTable } from "./presentation/process.js";
export { renderStateTable } from "./presentation/lifecycle.js";
export type { LinkLegendAnchor } from "./presentation/linkLegend.js";

export type { LayoutOptions, LayoutResult, LineMeasurer } from "./layout/index.js";
// PR #441 r4 (P1): the composition eligibility predicate, exported so the Focus
// dossier path reads the very same function the engine gates its own restack
// on instead of recomputing the same signals (they had drifted).
export { supportsNarrowRestack } from "./layout/types.js";
export {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  lowerLayoutHintsV2,
  occurrenceRef,
  validateAnyLayoutHints,
  type CategoryTokenBinding,
  type Diagnostic,
  type DsLayoutHintsV2,
  type LegendPresentation,
  type RelationPresentation,
  type SemanticDocument,
} from "@sentropic/diagram-core";
