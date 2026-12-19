import { archimateLayerStack } from "../layout/archimateLayers.js";
import { layoutErd } from "../layout/erd.js";
import { layoutLifecycle } from "../layout/lifecycle.js";
import { computeProcessStepNumbers, layoutProcess } from "../layout/process.js";
import { layoutSequence, sequenceGeometry } from "../layout/sequence.js";
import {
  archimateEdgeDiagnostics,
  archimateEdgeFragments,
  archimateHeadLayer,
  archimateNodeFragment,
  archimateNodeOverflow,
  archimateNodeTab,
} from "./archimate-fragment.js";
import { archimateRelationOf, archimateZoneTab } from "./archimate-sparx.js";
import { getArchimateGlyph, isArchimateGlyphName } from "./archimate-symbols.js";
import {
  ERD_GEOMETRY,
  erdText,
  measureErdCard,
  placeErdRoleLabels,
  renderErdCardSvg,
  renderErdMarkerSvg,
  renderErdTable,
  wrapErdText,
} from "./erd.js";
import {
  measureState,
  renderStateBoxSvg,
  renderStateTable,
  stateTransitionLabel,
} from "./lifecycle.js";
import {
  assignProcessCategorySwatches,
  declaredProcessCategorySwatch,
  measureProcessBox,
  PROCESS_BOX_GEOMETRY,
  processCategorySlotSwatch,
  renderDataFlowTable,
  renderProcessBoxSvg,
  renderProcessCardSvg,
  renderProcessTable,
} from "./process.js";
import {
  renderSequenceSvg,
  renderSequenceTable,
  sequenceSceneStyle,
} from "./sequence.js";
import type { ProfilePainterKey, ProfilePainterMap } from "./profilePainters.js";

/**
 * Synchronous default painter lookup for Node, tests, framework hosts and
 * non-chunked builds. The Focus kit base build replaces this module with an
 * empty lookup so profile painters split into on-demand chunks.
 */
export function getDefaultProfilePainter<K extends ProfilePainterKey>(
  key: K,
): ProfilePainterMap[K] | undefined {
  switch (key) {
    case "archimate":
      return {
        archimateLayerStack,
        archimateZoneTab,
        archimateRelationOf,
        archimateNodeFragment,
        archimateNodeTab,
        archimateEdgeFragments,
        archimateHeadLayer,
        archimateEdgeDiagnostics,
        archimateNodeOverflow,
        getArchimateGlyph,
        isArchimateGlyphName,
      } as ProfilePainterMap[K];
    case "erd":
      return {
        layoutErd,
        ERD_GEOMETRY,
        erdText,
        measureErdCard,
        placeErdRoleLabels,
        renderErdCardSvg,
        renderErdMarkerSvg,
        renderErdTable,
        wrapErdText,
      } as ProfilePainterMap[K];
    case "process":
      return {
        layoutProcess,
        computeProcessStepNumbers,
        PROCESS_BOX_GEOMETRY,
        measureProcessBox,
        renderProcessBoxSvg,
        renderProcessCardSvg,
        renderProcessTable,
        renderDataFlowTable,
        assignProcessCategorySwatches,
        declaredProcessCategorySwatch,
        processCategorySlotSwatch,
      } as ProfilePainterMap[K];
    case "sequence":
      return {
        layoutSequence,
        sequenceGeometry,
        renderSequenceSvg,
        renderSequenceTable,
        sequenceSceneStyle,
      } as ProfilePainterMap[K];
    case "state":
      return {
        layoutLifecycle,
        measureState,
        renderStateBoxSvg,
        renderStateTable,
        stateTransitionLabel,
      } as ProfilePainterMap[K];
    default:
      return undefined;
  }
}
