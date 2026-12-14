/**
 * hf-narrow r7 L3 (design §2, §3, §6): the phone typography floor.
 *
 * The r6/r7-L2 pair plan prices the card kicker only, because on the composed
 * website scene the card body is the smallest text the drawing paints. The
 * other profiles paint smaller chrome — the ArchiMate type label (12 world px),
 * the flow badge (16) — and no layout budget can raise them: at the archimate
 * cap of 0.8 the type label paints at most 9.6 CSS px, below the owner's
 * 10 px floor, and a paired drawing at 0.6 leaves it at 7.3.
 *
 * The design's answer (§2) is the *other* direction: the engine keeps the frame
 * and the arrangement, and raises every visible text to `10 / designScale`
 * world px before it measures and before it paints — `max(authored, 10/scale)`.
 * A card that already paints 22 world px keeps its size; the ArchiMate label
 * grows from 12 to 16.5 at 0.606, and the flow badge from 16 to 18.
 *
 * Nothing here decides an arrangement: it is the arithmetic the layout and the
 * painters share, so a box the engine measured and a glyph the painter drew can
 * never disagree about a font size.
 */
import { CARD_GEOMETRY } from "../presentation/diagramCardModel.js";
import { ARCHIMATE_SPARX_GEOMETRY } from "../presentation/archimate-sparx.js";
import { FLOW_BADGE_FONT_SIZE } from "./flows.js";

/** Readability floor of every visible text under a phone, CSS px (design §2). */
export const NARROW_MOBILE_TEXT_FLOOR_CSS_PX = 10;

/**
 * Share of the resolved zoom the floor is priced on for a drawing whose routes
 * run outside its laid-out bounds (design §3: "compter chaque tracé physique").
 *
 * The camera fits ink, not boxes: on a flow mesh the side lanes and the badge
 * pockets paint ~10 % past `bounds`, so a glyph priced exactly on the box zoom
 * lands at 9.1 instead of 10. A scene whose ink stays inside its frame (an
 * ArchiMate layer stack) prices on the full zoom and does not pay the guard.
 */
export const NARROW_ROUTE_INK_GUARD = 0.9;

/** The visible text roles of a scene, world px at the authored scale. */
export interface NarrowTextRoles {
  readonly cardKicker: number;
  readonly cardTitle: number;
  readonly cardBody: number;
  readonly edgeLabel: number;
  readonly flowBadge: number;
  readonly archimateKicker: number;
  readonly archimateTitle: number;
  readonly archimateBody: number;
}

/**
 * The sizes every profile authors at the frozen type scale: the card anatomy,
 * the router's edge label, the flow badge and the ArchiMate card's own
 * kicker/title/body. One record, so a new painter cannot invent a fifth scale.
 */
export const NARROW_AUTHORED_ROLES: NarrowTextRoles = Object.freeze({
  cardKicker: CARD_GEOMETRY.kicker.size,
  cardTitle: CARD_GEOMETRY.title.size,
  cardBody: CARD_GEOMETRY.body.size,
  edgeLabel: CARD_GEOMETRY.edgeLabel.size,
  flowBadge: FLOW_BADGE_FONT_SIZE,
  archimateKicker: ARCHIMATE_SPARX_GEOMETRY.kicker.size,
  archimateTitle: ARCHIMATE_SPARX_GEOMETRY.title.size,
  archimateBody: ARCHIMATE_SPARX_GEOMETRY.desc.size,
});

/**
 * The world size a text must be painted at so that it lands on
 * {@link NARROW_MOBILE_TEXT_FLOOR_CSS_PX} once the drawing is painted at
 * `designScale` (design §2: `max(authoredFontSize, 10 / designScale)`).
 *
 * A scale of 0 or less is not a design scale: the authored size is returned, so
 * a caller that has no plan yet never inflates a text.
 */
export function mobileFontSize(
  authoredPx: number,
  designScale: number,
  floorPx: number = NARROW_MOBILE_TEXT_FLOOR_CSS_PX,
): number {
  if (!(designScale > 0) || !Number.isFinite(designScale)) return authoredPx;
  return Math.max(authoredPx, floorPx / designScale);
}

/** The narrow typography of one drawing: its design scale and every role size. */
export interface NarrowTypography {
  /** Design scale the drawing is measured at and painted at (world → CSS px). */
  readonly scale: number;
  /** Floor the roles were priced on, CSS px: 10, or less under the ink guard. */
  readonly floorPx: number;
  /** Every visible role at the size the narrow painter uses, world px. */
  readonly roles: NarrowTextRoles;
  /** `roles.cardKicker / authored kicker`: the factor the card painter applies. */
  readonly cardScale: number;
  /** `roles.archimateKicker / authored kicker`: the ArchiMate card painter's factor. */
  readonly archimateScale: number;
}

/**
 * The typography of a phone drawing measured at `designScale`: every role at
 * `max(authored, floor / designScale)`, and the two per-painter factors derived
 * from the kicker each geometry scales all of its lines by.
 */
export function narrowTypography(input: {
  readonly designScale: number;
  readonly floorPx?: number | undefined;
  readonly authored?: NarrowTextRoles | undefined;
}): NarrowTypography {
  const authored = input.authored ?? NARROW_AUTHORED_ROLES;
  const scale = input.designScale;
  const floor = input.floorPx ?? NARROW_MOBILE_TEXT_FLOOR_CSS_PX;
  const size = (authoredPx: number): number => mobileFontSize(authoredPx, scale, floor);
  const roles: NarrowTextRoles = {
    cardKicker: size(authored.cardKicker),
    cardTitle: size(authored.cardTitle),
    cardBody: size(authored.cardBody),
    edgeLabel: size(authored.edgeLabel),
    flowBadge: size(authored.flowBadge),
    archimateKicker: size(authored.archimateKicker),
    archimateTitle: size(authored.archimateTitle),
    archimateBody: size(authored.archimateBody),
  };
  return {
    scale,
    floorPx: floor,
    roles,
    cardScale: authored.cardKicker > 0 ? roles.cardKicker / authored.cardKicker : 1,
    archimateScale: authored.archimateKicker > 0 ? roles.archimateKicker / authored.archimateKicker : 1,
  };
}

/** The smallest painted text of a typography at its own scale, CSS px. */
export function narrowSmallestPaintedText(typography: NarrowTypography): number {
  const smallest = Math.min(
    typography.roles.cardKicker,
    typography.roles.cardTitle,
    typography.roles.cardBody,
    typography.roles.edgeLabel,
    typography.roles.flowBadge,
    typography.roles.archimateKicker,
    typography.roles.archimateTitle,
    typography.roles.archimateBody,
  );
  return smallest * typography.scale;
}

/**
 * PR #441 L6c (design §2): the typography as the drawing is actually painted.
 *
 * A narrow plan prices every role at **its own** design scale (`10 / scale`),
 * and the camera then fits the drawing it produced. When the fit lands *below*
 * that scale — a column the plan over-estimated, a capped display scale, a
 * shorter drawing that the frame spends on width — every role paints under the
 * floor the plan promised. The roles are re-priced on the zoom the drawing lands
 * at, so the floor holds at the paint, not only in the plan. A fit at or above
 * the plan scale changes nothing: the promise is already kept and exceeded.
 */
export function narrowTypographyAtZoom(
  typography: NarrowTypography | undefined,
  paintZoom: number | undefined,
): NarrowTypography | undefined {
  if (typography === undefined || paintZoom === undefined || !(paintZoom > 0) || !Number.isFinite(paintZoom)) {
    return typography;
  }
  const factor = typography.scale / paintZoom;
  if (!(factor > 1)) return typography;
  const scaled = (px: number): number => Math.round(px * factor * 64) / 64;
  return {
    ...typography,
    scale: paintZoom,
    roles: {
      cardKicker: scaled(typography.roles.cardKicker),
      cardTitle: scaled(typography.roles.cardTitle),
      cardBody: scaled(typography.roles.cardBody),
      edgeLabel: scaled(typography.roles.edgeLabel),
      flowBadge: scaled(typography.roles.flowBadge),
      archimateKicker: scaled(typography.roles.archimateKicker),
      archimateTitle: scaled(typography.roles.archimateTitle),
      archimateBody: scaled(typography.roles.archimateBody),
    },
    cardScale: typography.cardScale * factor,
    archimateScale: typography.archimateScale * factor,
  };
}
