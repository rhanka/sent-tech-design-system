/**
 * hf-narrow r6 (owner 9:16): two entities per row in the phone layout.
 *
 * The owner's rule: below the phone width a zone, a layer, a container and the
 * root level pack their entities **two per row**, in reading order, row-major,
 * instead of one endless column; a level falls back to one per row only when
 * two cards side by side would paint the card body text below the 10 CSS px
 * readability floor. The phone frame is 9:16 (`NARROW_FIT_ASPECT`), so the
 * arrangement that is wide and short is the one the reader wants.
 *
 * Everything here is pure arithmetic on numbers a caller already measures: the
 * card body size comes from the card anatomy the measurer paints with (never a
 * magic 10 px guess on the card side), the frame width from the host.
 */
import { FIT_PAINT_INSET, DEFAULT_MIN_READABLE_SCALE } from "../camera.js";
import { CARD_GEOMETRY, CARD_GEOMETRY_V2, type DiagramAnatomy } from "../presentation/diagramCardModel.js";
import { NARROW_CORRIDOR_MIN_TRACKS, narrowLaneWidth } from "./narrowCorridors.js";

/** Readability floor of a card body under a phone, CSS px (owner: 12/12). */
export const NARROW_TEXT_FLOOR_CSS_PX = 10;
/** World width of a card body line box at the frozen type scale, px. */
export const NARROW_CARD_BODY_PX = CARD_GEOMETRY.body.size;
/**
 * The compact card anatomy width (`diagram-anatomy/v2`, 352 px). Two of them
 * plus one card gutter fit a 360 px phone frame at a readable scale, which is
 * the whole reason the owner allows the narrow layout to use it.
 */
export const NARROW_COMPACT_CARD_WIDTH = CARD_GEOMETRY_V2.width;
/** Row-fill tolerance, world px (a pair exactly at the budget still fits). */
export const NARROW_PAIR_TOLERANCE = 0.5;
/** Card gutter a pair reserves when the caller does not know the token gap. */
export const NARROW_PAIR_GUTTER = 16;

/** The gutter fields a host already measures, in the engine's own precedence. */
export interface NarrowGutterMetrics {
  readonly cardGapX?: number | undefined;
  readonly rowGapInline?: number | undefined;
  readonly gapMin?: number | undefined;
}

/**
 * The card gutter a phone pair actually spends: the one the engine resolves for
 * `rowGaps.cardX` (`hints.cardGapX ?? metrics.rowGapInline ?? metrics.gapMin ??
 * DEFAULT_ROW_GAP`), read from the same fields the host passes to the layout. A
 * host that guessed `16` here while the engine used the 96 px token asked for a
 * pair scale 12 % too tight and the engine refused every pair.
 */
export function narrowCardGutter(
  hints: { readonly cardGapX?: number | undefined } | undefined,
  metrics: NarrowGutterMetrics | undefined,
  fallback: number = NARROW_PAIR_GUTTER,
): number {
  return hints?.cardGapX ?? metrics?.cardGapX ?? metrics?.rowGapInline ?? metrics?.gapMin ?? fallback;
}
/**
 * World px the phone restack reserves for its route gutters around the column
 * (8 each side). The narrow layout is designed on
 * `(frame − paint insets) / displayScale − this`, and its route lanes, label
 * pockets and zone gutters are budgeted on that column: a two-up row wider than
 * it paints its graph past the frame (measured: connectors at world x = −1027
 * and 1568 on the `hf-narrow-sentropic-tools` scene, and a camera that had to
 * shrink to 5 % to frame them).
 */
export const NARROW_ROUTE_GUTTERS = 16;

/**
 * The smallest display scale that still paints the card body at
 * {@link NARROW_TEXT_FLOOR_CSS_PX}: `10 / 24 ≈ 0.417` at the frozen type scale,
 * never below the engine's absolute 0.30 floor.
 */
export function narrowReadableScale(
  bodyPx: number = NARROW_CARD_BODY_PX,
  minReadableScale: number = DEFAULT_MIN_READABLE_SCALE,
): number {
  return Math.max(minReadableScale, bodyPx > 0 ? NARROW_TEXT_FLOOR_CSS_PX / bodyPx : 1);
}

/**
 * World budget a phone level may spend on one row: the frame width divided by
 * the readable scale. At 360 px with the frozen 24 px body it is ≈ 859 world px,
 * i.e. two 352 px compact cards (720) fit and two 460 px v1 cards (936) do not.
 */
export function narrowPairBudget(
  targetWidth: number,
  bodyPx: number = NARROW_CARD_BODY_PX,
  minReadableScale: number = DEFAULT_MIN_READABLE_SCALE,
  inset: number = FIT_PAINT_INSET,
): number {
  return (targetWidth - 2 * inset) / narrowReadableScale(bodyPx, minReadableScale);
}

/** True when two boxes of `width` (plus one gutter) fit a pair budget. */
export function narrowPairFits(width: number, budget: number, gap: number): boolean {
  return 2 * width + gap <= budget + NARROW_PAIR_TOLERANCE;
}

/**
 * Group boxes into rows of two in reading order, row-major: the first two
 * widths pair when they fit, else the first takes the row alone and the next
 * candidate starts a new one. Returned rows are index lists, concatenated they
 * are always `[0, 1, …]`, so a caller keeps the authored order everywhere.
 */
export function narrowPairRows(
  widths: readonly number[],
  budget: number,
  gapOf: (index: number) => number,
): readonly (readonly number[])[] {
  const rows: number[][] = [];
  for (let index = 0; index < widths.length; index += 1) {
    const next = widths[index + 1];
    if (next !== undefined && widths[index]! + gapOf(index) + next <= budget + NARROW_PAIR_TOLERANCE) {
      rows.push([index, index + 1]);
      index += 1;
    } else {
      rows.push([index]);
    }
  }
  return rows;
}

/**
 * The card width a phone level spends per column: the authored anatomy width,
 * capped at the compact width so that two fit. A scene that already pins the
 * compact anatomy keeps it; a v1 card is drawn compact on a phone.
 */
export function narrowCardWidth(anatomy: DiagramAnatomy | undefined): number {
  return Math.min(anatomy === "v2" ? CARD_GEOMETRY_V2.width : CARD_GEOMETRY.width, NARROW_COMPACT_CARD_WIDTH);
}

/** Presentation shape this module needs: entities carrying an anatomy pin. */
interface AnatomyPresentation {
  readonly entities: Readonly<Record<string, { readonly anatomy?: DiagramAnatomy }>>;
}

/**
 * The presentation a phone paints: every **card** entity reasoned as compact
 * (`diagram-anatomy/v2`) so that two fit per row, every container/legend left
 * as authored (a zone frame is not a card). Returns the input untouched when
 * nothing changes, so a caller can keep referential equality.
 *
 * The engine and the painters must see the same anatomy: a card measured at
 * 352 px and painted at 460 px is exactly the overflow this hotfix removes, so
 * the hosts pass the returned presentation to both `layoutScene` and the scene
 * painter.
 */
export function withNarrowCompactCards<P extends AnatomyPresentation>(presentation: P): P {
  let changed = false;
  const entities: Record<string, { readonly anatomy?: DiagramAnatomy }> = {};
  for (const [occurrence, entry] of Object.entries(presentation.entities)) {
    const form = (entry as { readonly form?: string }).form;
    const anatomy = entry.anatomy;
    const narrowable = form === "card" && anatomy !== "v2";
    if (narrowable) changed = true;
    entities[occurrence] = narrowable ? { ...entry, anatomy: "v2" } : entry;
  }
  return changed ? ({ ...presentation, entities } as P) : presentation;
}

/**
 * The phone column, world px: the frame at the scale the host paints it, less
 * the route gutters the restack reserves. This is the width every lane, pocket
 * and zone gutter of the narrow layout is budgeted on, so it is also the widest
 * two-up row that can be routed inside the frame.
 */
export function narrowDesignColumn(
  targetWidth: number,
  maxDisplayScale: number,
  routeGutters: number = NARROW_ROUTE_GUTTERS,
  inset: number = FIT_PAINT_INSET,
): number {
  const scale = maxDisplayScale > 0 && Number.isFinite(maxDisplayScale) ? maxDisplayScale : 1;
  return (targetWidth - 2 * inset) / scale - routeGutters;
}

/**
 * Whether the phone layout may pack two entities per row at this width and
 * paint scale: a pair must clear both the readability floor
 * ({@link narrowPairBudget}) and the column the rest of the layout is designed
 * on ({@link narrowDesignColumn}). Hosts use it to decide whether to hand the
 * engine the compact card anatomy, so a host that cannot pair keeps its
 * authored cards and its byte-identical layout.
 */
export function narrowPairEnabled(
  targetWidth: number,
  maxDisplayScale: number,
  gap: number = NARROW_PAIR_GUTTER,
  cardWidth: number = NARROW_COMPACT_CARD_WIDTH,
  inset: number = 0,
  bodyPx: number = NARROW_CARD_BODY_PX,
): boolean {
  if (!(maxDisplayScale >= narrowReadableScale(bodyPx))) return false;
  const budget = Math.min(narrowPairBudget(targetWidth), narrowDesignColumn(targetWidth, maxDisplayScale));
  const rowWidth = 2 * cardWidth + gap + inset;
  return rowWidth <= budget + NARROW_PAIR_TOLERANCE;
}

/**
 * The paint scale a phone column is designed at so two cards fit one row: the
 * frame width divided by the row (two cards, their gutter, the route gutters).
 * At 390 px with the resolved 96 px card gutter it is ≈ 0.476, i.e. a 11.4 CSS
 * px card body; at 360 px the same row needs 0.439, and 0.417 is the floor.
 *
 * Pass the engine's own card gutter ({@link narrowCardGutter}) and no `inset`:
 * the pair budget the engine applies is `2 × card + gutter` against
 * `narrowDesignColumn`, so a host that subtracts a zone padding here designs a
 * column narrower than the row and the engine refuses the pair.
 */
export function narrowPairDisplayScale(
  targetWidth: number,
  gap: number = NARROW_PAIR_GUTTER,
  cardWidth: number = NARROW_COMPACT_CARD_WIDTH,
  inset: number = 0,
  routeGutters: number = NARROW_ROUTE_GUTTERS,
  paintInset: number = FIT_PAINT_INSET,
): number {
  const row = 2 * cardWidth + gap + inset + routeGutters;
  return row > 0 ? (targetWidth - 2 * paintInset) / row : 1;
}

/**
 * Smallest text a card paints, world px: the kicker at the frozen type scale
 * (22). The r6 floor was the body (24); the design (§2) prices **every** visible
 * text, so the pair scale is now set by the smallest one — a pair that keeps the
 * kicker at 10 CSS px keeps the title, the body and the footer there too.
 *
 * Edge labels ({@link CARD_GEOMETRY.edgeLabel}, 18 px) are router chrome, still
 * outside this floor: raising them is the typography adaptation of design §2/§3
 * (ArchiMate type labels included), tracked as its own lot.
 */
export const NARROW_SMALLEST_TEXT_PX = Math.min(
  CARD_GEOMETRY.kicker.size,
  CARD_GEOMETRY.title.size,
  CARD_GEOMETRY.body.size,
  CARD_GEOMETRY.footer.size,
);

/**
 * Smallest text a **phone-anatomy** card paints (design §2, hf-narrow r7 L2b):
 * the kicker is folded away and the secondary line hidden, so the body is what
 * sets the readability scale — `10 / 24 ≈ 0.417` instead of `10 / 22 ≈ 0.4545`.
 * Every world width the frame affords grows by the same 9 %.
 */
export const NARROW_MOBILE_SMALLEST_TEXT_PX = Math.min(
  CARD_GEOMETRY.title.size,
  CARD_GEOMETRY.body.size,
  CARD_GEOMETRY.footer.size,
);

/** Narrowest card a pair may paint: below it the card stops being a card. */
export const NARROW_PAIR_MIN_CARD_WIDTH = 240;

/**
 * The paint scale a phone pair is designed at so its **smallest** painted text
 * keeps {@link NARROW_TEXT_FLOOR_CSS_PX}: `10 / 22 ≈ 0.4545` at the frozen type
 * scale, never below the engine's absolute floor.
 */
export function narrowPaintedTextScale(
  floorPx: number = NARROW_TEXT_FLOOR_CSS_PX,
  smallestPx: number = NARROW_SMALLEST_TEXT_PX,
  minReadableScale: number = DEFAULT_MIN_READABLE_SCALE,
): number {
  return Math.max(minReadableScale, smallestPx > 0 ? floorPx / smallestPx : 1);
}

/** What a level asks {@link narrowPairPlan} to fit. */
export interface NarrowPairPlanInput {
  /** Frame width the host paints into, CSS px. */
  readonly targetWidth: number;
  /** Widest card the level may paint (the compact anatomy width by default). */
  readonly cardWidth?: number | undefined;
  /** Zone padding around a card, each side (`metrics.containerPadding`). */
  readonly contentInset?: number | undefined;
  /** Links that must cross the centre corridor on their busiest row. */
  readonly centerDemand?: number | undefined;
  /** Links that need the left side corridor on its busiest row. */
  readonly leftDemand?: number | undefined;
  /** Links that need the right side corridor on its busiest row. */
  readonly rightDemand?: number | undefined;
  /** Extra centre tracks kept free for the router's own detours. */
  readonly spareTracks?: number | undefined;
  /** Width step the card snaps down to, world px (wrapping stability). */
  readonly stepWidth?: number | undefined;
  /** `FIT_PAINT_INSET` of the camera fit. */
  readonly paintInset?: number | undefined;
  readonly minReadableScale?: number | undefined;
  /**
   * World px of the smallest text the pair paints, which sets the scale. The
   * compact anatomy prices its kicker (22); a phone-anatomy card
   * ({@link NARROW_MOBILE_SMALLEST_TEXT_PX}) prices its body (24).
   */
  readonly smallestTextPx?: number | undefined;
}

/** The arrangement a phone level can afford, corridors priced in. */
export interface NarrowPairPlan {
  /** True when two columns of {@link cardWidth} fit the frame at {@link scale}. */
  readonly accepted: boolean;
  /** Design scale: the smallest painted text keeps the readability floor. */
  readonly scale: number;
  /** Card width the pair paints (measured at that width, never a fixed 352). */
  readonly cardWidth: number;
  /** Zone width each column gets: `cardWidth + 2 · contentInset`. */
  readonly column: number;
  /** Centre corridor between the two columns, world px. */
  readonly gutter: number;
  /** Corridor reserved left of the drawing, world px (0 when none is needed). */
  readonly leftReserve: number;
  /** Corridor reserved right of the drawing, world px (0 when none is needed). */
  readonly rightReserve: number;
  /** World width the pair row spends, corridors and reserves included. */
  readonly rowWidth: number;
  /** World width the frame gives at {@link scale}. */
  readonly budget: number;
  /** Centre tracks the plan reserves (demand + spare). */
  readonly tracks: number;
}

/**
 * The phone pair budget of design §1, resolved the way §2 asks: one arrangement
 * is `2 · (card + paddings) + centre corridor + side corridors`, and it is legal
 * only when the whole row still fits the frame at a scale that keeps every card
 * text readable.
 *
 * The card is **measured**, not assumed: the plan returns the widest card the
 * budget affords (snapped down to a wrapping-stable step) so the caller lays the
 * cards out at that width and the painter draws them there. Two 352 px compact
 * cards plus their paddings and a five-track centre corridor do not fit 390 px —
 * 2 · 384 + 150 = 918 against a 853.6 world budget — which is exactly why the
 * design refuses a fixed card width for pairs.
 *
 * Side corridors are priced against carrying their load in the centre instead:
 * the cheaper of the two wins, so a level whose side links are short pays
 * nothing for them.
 */
export function narrowPairPlan(input: NarrowPairPlanInput): NarrowPairPlan {
  const scale = narrowPaintedTextScale(
    NARROW_TEXT_FLOOR_CSS_PX,
    input.smallestTextPx ?? NARROW_SMALLEST_TEXT_PX,
    input.minReadableScale ?? DEFAULT_MIN_READABLE_SCALE,
  );
  const paintInset = input.paintInset ?? FIT_PAINT_INSET;
  const budget = (input.targetWidth - 2 * paintInset) / scale;
  /*
   * Every vertical corridor of the row is the one between the two columns. A
   * corridor of `n` lanes costs `2 · clearance + (n − 1) · pitch`, so a lanes
   * split `a + b` costs `4 · clearance + (a + b − 2) · pitch` while one
   * corridor of `a + b` costs `2 · clearance + (a + b − 1) · pitch`: two
   * clearances (30) outweigh one pitch (24), so a side corridor never pays on
   * a phone row. The plan carries the whole vertical demand in the centre
   * gutter and reserves nothing outside, which also keeps the envelope exactly
   * `2 · column + gutter`.
   */
  const tracks = Math.max(
    NARROW_CORRIDOR_MIN_TRACKS,
    (input.centerDemand ?? 0) + (input.leftDemand ?? 0) + (input.rightDemand ?? 0) + (input.spareTracks ?? 1),
  );
  const gutter = narrowLaneWidth(tracks);
  const leftReserve = 0;
  const rightReserve = 0;
  const contentInset = input.contentInset ?? NARROW_PAIR_GUTTER;
  const step = input.stepWidth ?? 16;
  const room = (budget - gutter - leftReserve - rightReserve) / 2 - 2 * contentInset;
  const cardWidth = Math.min(input.cardWidth ?? NARROW_COMPACT_CARD_WIDTH, Math.floor(room / step) * step);
  const column = cardWidth + 2 * contentInset;
  const rowWidth = leftReserve + 2 * column + gutter + rightReserve;
  return {
    accepted: cardWidth >= NARROW_PAIR_MIN_CARD_WIDTH && rowWidth <= budget + NARROW_PAIR_TOLERANCE,
    scale,
    cardWidth,
    column,
    gutter,
    leftReserve,
    rightReserve,
    rowWidth,
    budget,
    tracks,
  };
}

/**
 * PR #441 L6c (design §2): the same pair, priced on fewer corridor lanes.
 *
 * A plan reserves `demand + spare` lanes, and the spare is the router's room for
 * its own detours. On the narrow path the text comes first: a card that cannot
 * hold its widest word is a card that breaks it, while a corridor one lane
 * tighter than planned still carries exactly the links the demand counts. So the
 * caller may hand one lane back and re-measure the card into what the row gains,
 * — and only the caller decides whether that is enough, since it is the one that
 * knows what its words need (`narrowTextPays`).
 *
 * The arithmetic is {@link narrowPairPlan}'s, unchanged: the card is the widest
 * whole step the room affords, the column is the card plus its two insets, and
 * the row is the two columns plus the corridor.
 */
export function narrowRepricePlan(
  plan: NarrowPairPlan,
  tracks: number,
  options: { readonly contentInset?: number | undefined; readonly stepWidth?: number | undefined } = {},
): NarrowPairPlan {
  const lanes = Math.max(1, Math.round(tracks));
  const contentInset = options.contentInset ?? NARROW_PAIR_GUTTER;
  const step = options.stepWidth ?? 16;
  const gutter = narrowLaneWidth(lanes);
  const room = (plan.budget - gutter - plan.leftReserve - plan.rightReserve) / 2 - 2 * contentInset;
  const cardWidth = Math.min(NARROW_COMPACT_CARD_WIDTH, Math.floor(room / step) * step);
  const column = cardWidth + 2 * contentInset;
  const rowWidth = plan.leftReserve + 2 * column + gutter + plan.rightReserve;
  return {
    ...plan,
    accepted: cardWidth >= NARROW_PAIR_MIN_CARD_WIDTH && rowWidth <= plan.budget + NARROW_PAIR_TOLERANCE,
    cardWidth,
    column,
    gutter,
    rowWidth,
    tracks: lanes,
  };
}
