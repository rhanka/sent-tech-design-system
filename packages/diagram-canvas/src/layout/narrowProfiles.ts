/**
 * hf-narrow r7 L3 (design §3, §6): the narrow plan of the *other* profiles.
 *
 * The L2 optimiser priced one shape only — two zone columns at the root, one
 * card column inside, on a composed scene that carries a `ds-layout-hints@2`
 * root grid. The owner's three remaining scenes never reach that code:
 * `archimate@2` has no composition at all, and its cards are the fixed 260 ×
 * 146.25 Sparx card; a flow mesh pairs *zones*, not layers. Design §3 names
 * both and asks the engine to consume the same narrow plan "indépendamment de
 * `composition.grids.root`".
 *
 * So this module states which level of a profile pairs, and returns the four
 * widths the layout needs — the zone column, the corridor between columns, the
 * width the root level packs within and the width a zone interior packs within
 * — plus the design scale and the typography that keeps every text at or above
 * the 10 CSS px floor (see `narrowTypography`).
 *
 * - `archimate`: a layer is one card pair (`2 · card + 2 · padding`), the layers
 *   stack one per row, and the card keeps its authored 260 px width — the type
 *   label is raised instead of the card being shrunk (design §3: "à un zoom de
 *   0,55, le label doit mesurer au moins 18,2 px monde").
 * - `flow` and `generic`: two measured cards per row, inside the zones — the
 *   L2 arithmetic, extended to a profile that has no composition to read.
 */
import { FIT_PAINT_INSET, DEFAULT_MIN_READABLE_SCALE } from "../camera.js";
import { ARCHIMATE_CARD } from "./archimateGeometry.js";
import { NARROW_CORRIDOR_MIN_TRACKS, narrowLaneWidth } from "./narrowCorridors.js";
import {
  NARROW_COMPACT_CARD_WIDTH,
  NARROW_PAIR_GUTTER,
  NARROW_PAIR_MIN_CARD_WIDTH,
  NARROW_TEXT_FLOOR_CSS_PX,
  narrowPaintedTextScale,
  type NarrowPairPlan,
} from "./narrowTwoUp.js";
import { NARROW_AUTHORED_ROLES, narrowTypography, type NarrowTypography } from "./narrowTypography.js";

/** The profile whose narrow anatomy the plan resolves. */
export type NarrowProfile = "archimate" | "flow" | "generic";

/** Which level of the profile runs two entities per row (design §3). */
export type NarrowPairLevel = "root" | "interior";

/** The document signals the profile detection reads. */
export interface NarrowProfileSignals {
  /** True for an `archimate@2` view (`isArchimateDocument`). */
  readonly archimate: boolean;
  /** True when the scene paints numbered flow marks. */
  readonly flow: boolean;
}

/**
 * The victim order is the design's: an ArchiMate view is ArchiMate whatever
 * flows it numbers; a mesh that runs a scenario is a flow scene; everything
 * else is the generic card grid L2 already handles.
 */
export function narrowProfileOf(signals: NarrowProfileSignals): NarrowProfile {
  if (signals.archimate) return "archimate";
  return signals.flow ? "flow" : "generic";
}

/**
 * The pair level a profile runs by default (design §3).
 *
 * An ArchiMate layer stack pairs *its layers*: the layers are the rows, and the
 * two cards of one layer sit side by side on the fixed 16:9 card. A mesh of
 * nested zones pairs the cards *inside* its zones — pairing its zones would
 * halve the drawing width and double the height of every nested frame, which is
 * the opposite of what a 9:16 frame asks for (measured on cluster-mesh: pairing
 * the five root zones took the drawing from H/L 3.89 to 11.81).
 */
export function narrowPairLevelOf(profile: NarrowProfile, zoneDepth = 1): NarrowPairLevel {
  if (profile === "archimate") return "root";
  /*
   * A zone that holds zones halves what it holds at every level: pairing the
   * root of a deep mesh hands a half-width column to a zone whose children are
   * zones again, and the drawing pays for it in height (measured on cluster-mesh:
   * H/L 11.81 paired at the root, 7.89 paired inside). One level of nesting is a
   * plain zone full of cards, and pairing those zones *is* the 9:16 shape the
   * owner asked for (sentropic-tools: seven zones, 2 + 2 + 2 + 1).
   */
  return zoneDepth <= 2 ? "root" : "interior";
}

/** What a caller knows before the plan is resolved. */
export interface NarrowProfilePlanInput {
  readonly profile: NarrowProfile;
  /** Frame width the host paints into, CSS px. */
  readonly targetWidth: number;
  /** Overrides the profile's own level (see {@link narrowPairLevelOf}). */
  readonly pairLevel?: NarrowPairLevel | undefined;
  /** Widest card the level may paint (`NARROW_COMPACT_CARD_WIDTH` by default). */
  readonly cardWidth?: number | undefined;
  /** Zone padding around a card, each side (`metrics.containerPadding`). */
  readonly contentInset?: number | undefined;
  /** Gap between two cards of a row, world px (the engine's `rowGaps.cardX`). */
  readonly cardGap?: number | undefined;
  /** Links that must cross the centre corridor on their busiest row. */
  readonly centerDemand?: number | undefined;
  /** Links that need the left side corridor on its busiest row. */
  readonly leftDemand?: number | undefined;
  /** Links that need the right side corridor on its busiest row. */
  readonly rightDemand?: number | undefined;
  /** Extra centre tracks kept free for the router's own detours. */
  readonly spareTracks?: number | undefined;
  readonly paintInset?: number | undefined;
  readonly minReadableScale?: number | undefined;
  readonly maxDisplayScale?: number | undefined;
  /** Width step the card snaps down to, world px (wrapping stability). */
  readonly stepWidth?: number | undefined;
  /**
   * World px of the smallest text the paired level paints, which is what sets
   * the readability scale (design §2: "la taille minimale doit être calculée
   * pour tous les textes visibles"). The measured-card path assumes the card
   * kicker (22) — the r6/r7 L2 anatomy. A card laid out with the phone anatomy
   * (`narrowMobile`: kicker retired, secondary line hidden) paints its **body**
   * (24) as its smallest text, and prices the floor on that instead.
   */
  readonly smallestTextPx?: number | undefined;
}

/** The narrow plan of one profile: four widths, one scale, one typography. */
export interface NarrowProfilePlan extends NarrowPairPlan {
  readonly profile: NarrowProfile;
  /** Level that runs two entities per row. */
  readonly pairLevel: NarrowPairLevel;
  /** World width the root level packs within. */
  readonly rootRowWidth: number;
  /** World width a zone interior packs within. */
  readonly interiorRowWidth: number;
  /** The typography the drawing paints with (`max(authored, 10 / scale)`). */
  readonly typography: NarrowTypography;
}

/** Snap a width down to the wrapping-stable step. */
const snap = (width: number, step: number): number => (step > 0 ? Math.floor(width / step) * step : width);

/**
 * The narrow plan of a profile (design §3, §6).
 *
 * The scale is always the one the *frame* gives the arrangement — never the
 * arrangement the frame gives. That is the whole point of the design: pricing a
 * card pair against the frame at a scale where 10 px still paints decides the
 * drawing, where pricing it against a fixed column decided nothing (the r6
 * gate could never arm, and two cards never sat side by side).
 */
export function narrowProfilePlan(input: NarrowProfilePlanInput): NarrowProfilePlan {
  const paintInset = input.paintInset ?? FIT_PAINT_INSET;
  const minReadable = input.minReadableScale ?? DEFAULT_MIN_READABLE_SCALE;
  const contentInset = input.contentInset ?? NARROW_PAIR_GUTTER;
  const cardGap = input.cardGap ?? NARROW_PAIR_GUTTER;
  const spareTracks = input.spareTracks ?? 1;
  const pairLevel = input.pairLevel ?? narrowPairLevelOf(input.profile);
  const tracks = Math.max(
    NARROW_CORRIDOR_MIN_TRACKS,
    (input.centerDemand ?? 0) + (input.leftDemand ?? 0) + (input.rightDemand ?? 0) + spareTracks,
  );
  const centerGutter = narrowLaneWidth(tracks);
  const usable = Math.max(0, input.targetWidth - 2 * paintInset);
  const cap = input.maxDisplayScale !== undefined && input.maxDisplayScale > 0 && input.maxDisplayScale < 1
    ? input.maxDisplayScale
    : 1;

  if (input.profile === "archimate") {
    /*
     * A layer is a card pair and nothing else: the Sparx card is 16:9 at a fixed
     * 260 px, so the pair width is authored, not measured, and the frame decides
     * the scale the drawing is painted at. The corridor between the two cards of
     * a row is the authored 72 px gap, widened to what the router asks when its
     * busiest row crosses more than the gutter holds. A card that is not in a
     * zone still reserves the padding its neighbours in the row carry, so the
     * two columns are interchangeable — a zone and a free card pair at the same
     * pitch, and the row keeps its layer's alignment.
     */
    const cardWidth = input.cardWidth ?? ARCHIMATE_CARD.width;
    const cardPairGap = Math.max(cardGap, centerGutter);
    const column = cardWidth + 2 * contentInset;
    /*
     * hf-narrow L6e: the zone a paired level needs. At the root a zone holds one
     * card (`column`); an interior pair lives inside its zone, so the zone is the
     * pair row plus the two paddings — 622 px for the 260 px Sparx card and its
     * 54 px gap. Handing the pack a 308 px zone is what made the website's pile
     * fall back to one card per row.
     */
    const pairRowWidth = 2 * cardWidth + cardPairGap;
    const zoneColumn = pairLevel === "root" ? column : pairRowWidth + 2 * contentInset;
    const rootRowWidth = pairLevel === "root" ? 2 * column + cardPairGap : zoneColumn;
    const interiorRowWidth = pairLevel === "root" ? column : pairRowWidth;
    const rowWidth = pairLevel === "root" ? rootRowWidth : zoneColumn;
    /*
     * The scale is the frame's, not the floor's: the card is fixed, so the phone
     * decides how small the drawing is painted and the *text* is what grows. At
     * 390 px a two-card layer paints at 0.53, which puts the 12 px type label at
     * 6.4 px — the floor raises it to 18.9 world px instead, exactly the 10 px
     * design §3 asks for.
     */
    const scale = Math.min(cap, Math.max(minReadable, rowWidth > 0 ? usable / rowWidth : cap));
    return {
      profile: "archimate",
      pairLevel,
      /*
       * A pair is legal while the label it has to raise still fits the card:
       * the floor asks `10 / scale` world px, and an ArchiMate label larger
       * than the card title is a label the card cannot hold (design §3 pins
       * the ceiling at the authored title size, 20 px).
       */
      accepted: rowWidth * scale <= usable + 0.5
        && NARROW_TEXT_FLOOR_CSS_PX / Math.max(scale, Number.MIN_VALUE) <= NARROW_AUTHORED_ROLES.archimateTitle,
      scale,
      cardWidth,
      column: zoneColumn,
      gutter: cardPairGap,
      leftReserve: 0,
      rightReserve: 0,
      rowWidth,
      rootRowWidth,
      interiorRowWidth,
      budget: scale > 0 ? usable / scale : usable,
      tracks,
      typography: narrowTypography({ designScale: scale }),
    };
  }

  /*
   * The measured-card shape: the card is measured into the room its own level
   * leaves, at the scale that keeps its kicker readable (a side corridor never
   * pays on a phone row — two clearances cost more than one pitch — so the whole
   * vertical demand rides the centre).
   *
   * `root`: two zone columns at the root, one card column inside — the shape the
   * composed website scene wants, its seven zones holding one to three cards
   * each. `interior`: one zone column, two cards per zone row — the shape a deep
   * mesh wants, where the zones nest five deep.
   */
  const scale = narrowPaintedTextScale(NARROW_TEXT_FLOOR_CSS_PX, input.smallestTextPx ?? NARROW_AUTHORED_ROLES.cardKicker, minReadable);
  const budget = usable / scale;
  const step = input.stepWidth ?? 16;
  const nominal = input.cardWidth ?? NARROW_COMPACT_CARD_WIDTH;
  const nominalGap = Math.max(cardGap, 0);
  if (pairLevel === "interior") {
    /*
     * The interior packs *inside* a zone, and a zone spends one padding on each
     * side of its row: the width handed to the pack is
     * `2 · card + gap`, so the zone column is that row plus its two paddings —
     * the same accounting the engine does when it sizes an interior run with
     * `chromeWidth = 2 · contentInset`.
     */
    const room = (budget - 2 * contentInset - nominalGap) / 2;
    const cardWidth = Math.min(nominal, snap(room, step));
    const interiorRowWidth = 2 * cardWidth + nominalGap + 2 * contentInset;
    const column = interiorRowWidth;
    return {
      profile: input.profile,
      pairLevel: "interior",
      accepted: cardWidth >= NARROW_PAIR_MIN_CARD_WIDTH && column <= budget + 0.5,
      scale,
      cardWidth,
      column,
      gutter: nominalGap,
      leftReserve: 0,
      rightReserve: 0,
      rowWidth: column,
      rootRowWidth: column,
      interiorRowWidth,
      budget,
      tracks,
      typography: narrowTypography({ designScale: scale }),
    };
  }
  const room = (budget - centerGutter) / 2 - 2 * contentInset;
  const cardWidth = Math.min(nominal, snap(room, step));
  const column = cardWidth + 2 * contentInset;
  const rootRowWidth = 2 * column + centerGutter;
  return {
    profile: input.profile,
    pairLevel: "root",
    accepted: cardWidth >= NARROW_PAIR_MIN_CARD_WIDTH && rootRowWidth <= budget + 0.5,
    scale,
    cardWidth,
    column,
    gutter: centerGutter,
    leftReserve: 0,
    rightReserve: 0,
    rowWidth: rootRowWidth,
    rootRowWidth,
    interiorRowWidth: cardWidth,
    budget,
    tracks,
    typography: narrowTypography({ designScale: scale }),
  };
}
