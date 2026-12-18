import {
  ARCHIMATE2_PROFILE_ID,
  DATAFLOW_PROFILE_ID,
  PROCESS_PROFILE_ID,
  SEQUENCE_PROFILE_ID,
  STATE_PROFILE_ID,
  archimate2Profile,
  createTypeResolver,
  createView,
  entityRef,
  erdEntityOccurrence,
  erdPortOccurrence,
  formatStateTransitionLabel,
  notationForProfile,
  occurrenceRef,
  parseProcessFlowExtension,
  relationRef,
  resolveNotation,
  resolveNotationEntity,
  stateNotation,
  validateDocument,
  viewRef,
} from "@sentropic/diagram-core";
import { bridgePaths } from "./linkBridges.js";
import { fitText } from "../layout/archimateText.js";
import { rectsIntersect } from "../geometry.js";
import {
  ARCHIMATE_CARD, ARCHIMATE_OUTLINE,
  ARCHIMATE_HEADER_ROW,
  ARCHIMATE_SCENE_METRICS,
  ARCHIMATE_ZONE_PADDING,
  ARCHIMATE_CHEVRON_DEPTH,
  ARCHIMATE_ZONE_TAB,
  archimateEntityOf,
  isArchimateNode,
} from "../layout/archimateGeometry.js";
import { edgeLabelPlacement, placeEdgeLabels } from "../layout/labels.js";
import { scaleEdgeLabelMeasurer } from "../layout/measure.js";
import { ERD_VIEWPORT, PHONE_MAX_WIDTH, refusedLayout, resolveRowPack, validateRowPack } from "../layout/types.js";
import { portAnchorPoint } from "../scene.js";
import { CARD_GEOMETRY, EDGE_LABEL_GEOMETRY, cardLineMeasurer, archimateFoldSide, foldToggleBox } from "./diagramCardModel.js";
import { toggleGlyph } from "./foldToggle.js";
import { escapeXml } from "./xmlEscape.js";

/**
 * Shared base-chunk primitives handed to lazy profile painter chunks so each
 * painter chunk executes with zero static imports (supporting both HTTP
 * dynamic imports and inline offline `<script type="module">` embedding).
 */
export function createProfilePainterBridge() {
  return {
    core: {
      ARCHIMATE2_PROFILE_ID,
      DATAFLOW_PROFILE_ID,
      PROCESS_PROFILE_ID,
      SEQUENCE_PROFILE_ID,
      STATE_PROFILE_ID,
      archimate2Profile,
      createTypeResolver,
      createView,
      entityRef,
      erdEntityOccurrence,
      erdPortOccurrence,
      formatStateTransitionLabel,
      notationForProfile,
      occurrenceRef,
      parseProcessFlowExtension,
      relationRef,
      resolveNotation,
      resolveNotationEntity,
      stateNotation,
      validateDocument,
      viewRef,
    },
    linkBridges: { bridgePaths },
    archimateText: { fitText },
    archimateGeometry: {
      ARCHIMATE_CARD, ARCHIMATE_OUTLINE,
      ARCHIMATE_HEADER_ROW,
      ARCHIMATE_SCENE_METRICS,
      ARCHIMATE_ZONE_PADDING,
      ARCHIMATE_CHEVRON_DEPTH,
      ARCHIMATE_ZONE_TAB,
      archimateEntityOf,
      isArchimateNode,
    },
    diagramCardModel: {
      CARD_GEOMETRY,
      EDGE_LABEL_GEOMETRY,
      cardLineMeasurer,
      archimateFoldSide,
      foldToggleBox,
    },
    foldToggle: {
      toggleGlyph,
    },
    geometry: {
      rectsIntersect,
    },
    labels: {
      edgeLabelPlacement,
      placeEdgeLabels,
    },
    measure: {
      scaleEdgeLabelMeasurer,
    },
    types: {
      ERD_VIEWPORT,
      PHONE_MAX_WIDTH,
      refusedLayout,
      resolveRowPack,
      validateRowPack,
    },
    scene: {
      portAnchorPoint,
    },
    xmlEscape: {
      escapeXml,
    },
  };
}

export type ProfilePainterBridge = ReturnType<typeof createProfilePainterBridge>;
