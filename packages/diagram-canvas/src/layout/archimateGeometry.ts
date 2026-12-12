/**
 * Sizing and spacing constants of the archimate@2 notation (owner-validated
 * Sparx-faithful version r2.1, 11/12). Dependency-free so that the layout
 * engine and the SVG painter read the same numbers.
 *
 * - one 16:9 card of 260 x 146.25 for every element type;
 * - a 44 header row (type label centred, icon at the right);
 * - one grid gap of 72 between neighbouring cards and zones;
 * - one zone padding: 24 at the sides and at the bottom, 72 above the first row.
 */
import type { LayoutMetrics } from "./types.js";

export const ARCHIMATE_CARD = Object.freeze({ width: 260, height: 146.25 });
/** A junction is a 20 unit dot, not a card. */
export const ARCHIMATE_JUNCTION_SIZE = 20;
export const ARCHIMATE_GAP = 72;
export const ARCHIMATE_ZONE_PADDING = Object.freeze({ top: 72, right: 24, bottom: 24, left: 24 });
export const ARCHIMATE_HEADER_ROW = 44;
/**
 * Painter metrics of a frame's label tab (see `ARCHIMATE_SPARX_GEOMETRY`):
 * the title is painted at 21, the tab pads 26 around it and stands inside the
 * 72 zone padding, so that band bounds the label box the router keeps clear.
 */
export const ARCHIMATE_ZONE_TAB = Object.freeze({ titleSize: 21, padding: 26 });
/** Painted scale cap: the 0.8 px per world unit of the validated reference renders. */
export const ARCHIMATE_MAX_DISPLAY_SCALE = 0.8;
/** Readability floor: the 12 unit type label stays at 8 CSS px or more (12 x 2/3). */
export const ARCHIMATE_MIN_READABLE_SCALE = 2 / 3;

/** Layout metrics applied to archimate@2 scenes; an explicit host metric still wins. */
export const ARCHIMATE_SCENE_METRICS = Object.freeze({
  containerPadding: ARCHIMATE_ZONE_PADDING.left,
  rowGapInline: ARCHIMATE_GAP,
  rowGapBlock: ARCHIMATE_GAP,
  gapMin: ARCHIMATE_GAP,
  gapMinBlock: ARCHIMATE_GAP,
  zoneGutter: ARCHIMATE_GAP,
  zoneGutterMin: ARCHIMATE_GAP,
  linkStrokeWidth: 2,
  linkRelatedStrokeWidth: 2,
  linkEmphasisStrokeWidth: 2,
  edgeCornerRadius: 9,
});

export const ARCHIMATE2_PROFILE_REF = "archimate@2" as const;

interface ProfiledDocument {
  readonly profileRefs: readonly string[];
  readonly entities: Readonly<Record<string, { readonly profile: string }>>;
  readonly relations: Readonly<Record<string, { readonly profile: string }>>;
}

const archimateOnly = new WeakMap<object, boolean>();

/**
 * True when the document is an archimate@2 view: it declares the profile and every
 * entity and relation belongs to it. A mixed-profile document (archimate@2 beside
 * generic@2 or process@1) is NOT an archimate view: the document-wide geometry, metrics
 * and display scale stay those of the other profiles, and only the archimate@2 nodes
 * themselves keep the Sparx card (size, painter), which are scoped per entity.
 */
export function isArchimateDocument(document: ProfiledDocument): boolean {
  const cached = archimateOnly.get(document);
  if (cached !== undefined) return cached;
  const value = document.profileRefs.includes(ARCHIMATE2_PROFILE_REF) &&
    Object.values(document.entities).every(entity => entity.profile === ARCHIMATE2_PROFILE_REF) &&
    Object.values(document.relations).every(relation => relation.profile === ARCHIMATE2_PROFILE_REF);
  archimateOnly.set(document, value);
  return value;
}

/** The metrics of a document: archimate@2 defaults under any host override. */
export function withArchimateMetrics(
  document: ProfiledDocument,
  metrics: Partial<LayoutMetrics> | undefined,
): Partial<LayoutMetrics> | undefined {
  return isArchimateDocument(document) ? { ...ARCHIMATE_SCENE_METRICS, ...metrics } : metrics;
}
