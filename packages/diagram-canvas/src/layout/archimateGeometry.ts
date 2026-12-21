/**
 * Sizing and spacing constants of the archimate@2 notation (owner-validated
 * Sparx-faithful version r2.1, 11/12). Dependency-free so that the layout
 * engine and the SVG painter read the same numbers.
 *
 * - default 16:9 card of 260 x 146.25 for every element type;
 * - a 44 header row (type label centred, icon at the right);
 * - one grid gap of 72 between neighbouring cards and zones;
 * - one zone padding: 24 at the sides and at the bottom, 72 above the first row.
 */
import type { Entity, SemanticDocument } from "@sentropic/diagram-core";
import type { LayoutMetrics } from "./types.js";

export const ARCHIMATE_OUTLINE = Object.freeze({
  round: 20, pill: 32, chamfer: 16, dogear: 22, bevel: 16, wave: 12, waveK: 34,
});
export const ARCHIMATE_CHEVRON_DEPTH = 24;
export const ARCHIMATE_CARD = Object.freeze({ width: 260, height: 146.25 });
/** A junction is a 20 unit dot, not a card. */
export const ARCHIMATE_JUNCTION_SIZE = 20;
export const ARCHIMATE_GAP = 72;
export const ARCHIMATE_ZONE_PADDING = Object.freeze({ top: 72, right: 24, bottom: 24, left: 24 });
export const ARCHIMATE_HEADER_ROW = 44;
/**
 * Painter metrics of a frame's label tab (see `ARCHIMATE_SPARX_GEOMETRY`): the kicker is painted
 * at 18 and the title at 26, the tab pads 26 around the widest of them, and it stands one line
 * (54) tall inside the 72 zone padding. A two-line title paints at the 26 bold font line height
 * (28) and needs a 76 tab: taller than the 72 padding, so the scene engine grows the header
 * floor past the tab (ARCHIMATE_ZONE_TAB_CONTENT_GAP below it) for that zone only. The painter,
 * the router obstacle and the spacing audit all read THESE numbers, so the box the drawing
 * paints, the box a route goes round and the box the audit checks against are one and the same.
 */
export const ARCHIMATE_ZONE_TAB = Object.freeze({ kickerSize: 18, titleSize: 26, padding: 26, tab: 54, twoLines: 76 });
/**
 * Gap kept between a grouping tab's bottom border and the first content row when the tab is
 * taller than the 72 zone padding: the gap the 66 two-line tab had under the 72 floor.
 * One-line tabs (54) stay inside the 72 padding and never reach this floor.
 */
export const ARCHIMATE_ZONE_TAB_CONTENT_GAP = 6;
/** Painted scale cap: the 0.8 px per world unit of the validated reference renders. */
export const ARCHIMATE_MAX_DISPLAY_SCALE = 0.8;
/** Readability floor: keep the 18 unit kicker at or above 12 CSS px. */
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

/** The archimate@2 entity a scene node draws, or undefined for any other profile. */
export function archimateEntityOf(document: SemanticDocument, id: string): Entity | undefined {
  const entity = document.entities[id as keyof typeof document.entities];
  return entity !== undefined && entity.profile === ARCHIMATE2_PROFILE_REF ? entity : undefined;
}

/** Explicit v1 component cards use the shared card painter, including their
 * body and origin slots. Unpinned ArchiMate elements keep their notation. */
export function usesArchimateNotation(entity: Entity | undefined, fixedComponent?: boolean): boolean {
  return entity?.profile === ARCHIMATE2_PROFILE_REF && (entity.type === "junction" || !fixedComponent);
}

/** True when a scene node uses the ArchiMate notation painter. */
export function isArchimateNode(
  document: SemanticDocument,
  node: { readonly kind: string; readonly entity: string; readonly presentation?: { readonly fixedComponent?: boolean } },
): boolean {
  return (node.kind === "card" || node.kind === "zone") && usesArchimateNotation(archimateEntityOf(document, node.entity), node.presentation?.fixedComponent);
}
