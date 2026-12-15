import type { layoutErd } from "../layout/erd.js";
import type { layoutLifecycle } from "../layout/lifecycle.js";
import type { computeProcessStepNumbers, layoutProcess } from "../layout/process.js";
import type { layoutSequence, sequenceGeometry } from "../layout/sequence.js";
import type {
  archimateEdgeDiagnostics,
  archimateEdgeFragments,
  archimateHeadLayer,
  archimateNodeFragment,
  archimateNodeOverflow,
  archimateNodeTab,
} from "./archimate-fragment.js";
import type { archimateRelationOf, archimateZoneTab } from "./archimate-sparx.js";
import type { getArchimateGlyph, isArchimateGlyphName } from "./archimate-symbols.js";
import type {
  ERD_GEOMETRY,
  erdText,
  measureErdCard,
  placeErdRoleLabels,
  renderErdCardSvg,
  renderErdMarkerSvg,
  renderErdTable,
  wrapErdText,
} from "./erd.js";
import type {
  measureState,
  renderStateBoxSvg,
  renderStateTable,
  stateTransitionLabel,
} from "./lifecycle.js";
import type {
  assignProcessCategorySwatches,
  measureProcessBox,
  PROCESS_BOX_GEOMETRY,
  processCategorySlotSwatch,
  renderDataFlowTable,
  renderProcessBoxSvg,
  renderProcessTable,
} from "./process.js";
import type {
  renderSequenceSvg,
  renderSequenceTable,
  sequenceSceneStyle,
} from "./sequence.js";
import { getDefaultProfilePainter } from "./defaultProfilePainters.js";

export { createProfilePainterBridge, type ProfilePainterBridge } from "./profilePainterBridge.js";

export interface ArchimatePainter {
  readonly archimateZoneTab: typeof archimateZoneTab;
  readonly archimateRelationOf: typeof archimateRelationOf;
  readonly archimateNodeFragment: typeof archimateNodeFragment;
  readonly archimateNodeTab: typeof archimateNodeTab;
  readonly archimateEdgeFragments: typeof archimateEdgeFragments;
  readonly archimateHeadLayer: typeof archimateHeadLayer;
  readonly archimateEdgeDiagnostics: typeof archimateEdgeDiagnostics;
  readonly archimateNodeOverflow: typeof archimateNodeOverflow;
  readonly getArchimateGlyph: typeof getArchimateGlyph;
  readonly isArchimateGlyphName: typeof isArchimateGlyphName;
}

export interface ErdPainter {
  readonly layoutErd: typeof layoutErd;
  readonly ERD_GEOMETRY: typeof ERD_GEOMETRY;
  readonly erdText: typeof erdText;
  readonly measureErdCard: typeof measureErdCard;
  readonly placeErdRoleLabels: typeof placeErdRoleLabels;
  readonly renderErdCardSvg: typeof renderErdCardSvg;
  readonly renderErdMarkerSvg: typeof renderErdMarkerSvg;
  readonly renderErdTable: typeof renderErdTable;
  readonly wrapErdText: typeof wrapErdText;
}

export interface ProcessPainter {
  readonly layoutProcess: typeof layoutProcess;
  readonly computeProcessStepNumbers: typeof computeProcessStepNumbers;
  readonly PROCESS_BOX_GEOMETRY: typeof PROCESS_BOX_GEOMETRY;
  readonly measureProcessBox: typeof measureProcessBox;
  readonly renderProcessBoxSvg: typeof renderProcessBoxSvg;
  readonly renderProcessTable: typeof renderProcessTable;
  readonly renderDataFlowTable: typeof renderDataFlowTable;
  readonly assignProcessCategorySwatches: typeof assignProcessCategorySwatches;
  readonly processCategorySlotSwatch: typeof processCategorySlotSwatch;
}

export interface SequencePainter {
  readonly layoutSequence: typeof layoutSequence;
  readonly sequenceGeometry: typeof sequenceGeometry;
  readonly renderSequenceSvg: typeof renderSequenceSvg;
  readonly renderSequenceTable: typeof renderSequenceTable;
  readonly sequenceSceneStyle: typeof sequenceSceneStyle;
}

export interface StatePainter {
  readonly layoutLifecycle: typeof layoutLifecycle;
  readonly measureState: typeof measureState;
  readonly renderStateBoxSvg: typeof renderStateBoxSvg;
  readonly renderStateTable: typeof renderStateTable;
  readonly stateTransitionLabel: typeof stateTransitionLabel;
}

export interface ProfilePainterMap {
  archimate: ArchimatePainter;
  erd: ErdPainter;
  "process": ProcessPainter;
  sequence: SequencePainter;
  state: StatePainter;
}

export type ProfilePainterKey = keyof ProfilePainterMap;

const registered: Partial<ProfilePainterMap> = Object.create(null);

export function registerProfilePainter<K extends ProfilePainterKey>(
  key: K,
  painter: ProfilePainterMap[K],
): void {
  registered[key] = painter;
}

export function hasProfilePainter(key: ProfilePainterKey): boolean {
  return registered[key] !== undefined || getDefaultProfilePainter(key) !== undefined;
}

export function getProfilePainter<K extends ProfilePainterKey>(key: K): ProfilePainterMap[K] {
  const direct = registered[key];
  if (direct !== undefined) return direct;
  const fallback = getDefaultProfilePainter(key);
  if (fallback !== undefined) {
    registered[key] = fallback;
    return fallback;
  }
  throw new Error(`Profile painter "${key}" is not loaded`);
}
