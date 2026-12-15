/**
 * An ArchiMate sheet: archimate@2 cards a host places on its own grid and shows fitted to a page.
 *
 * A host that draws the validated card larger than it needs and spaces it widely gets a sheet the
 * page shrinks a lot: at a fit scale of 0.15 the 20 unit name is 3 CSS px. This module sizes the
 * sheet from what the reader sees:
 * - `archimateLegibleType` raises the type roles so the name stays at 12 CSS px and the type
 *   label at 10 CSS px at the scale the sheet is fitted to, and lets a raised type label take two
 *   lines beside its icon (a long label on one line would widen every card of the sheet);
 * - `fitArchimateSheet` finds the smallest 16:9 card that holds every name whole (no ellipsis, no
 *   break inside a word) at those roles, for a number of columns and a display width, and gives
 *   up gap before it gives up scale: relation strokes and heads are world units too, and a sheet
 *   shown at 0.15 paints them a third of a CSS px wide.
 */
import { ARCHIMATE_CARD, ARCHIMATE_GAP } from "../layout/archimateGeometry.js";
import { ARCHIMATE_SPARX_GEOMETRY, archimateTextOverflow, type ArchimateSparxNodeInput, type ArchimateSparxType } from "./archimate-sparx.js";

/** The scale a sheet is designed at: the validated 20 unit name is then exactly 12 CSS px. */
export const ARCHIMATE_SHEET_SCALE = 0.6;
/** Smallest gap a sheet keeps between two cards: room for two route tracks between their borders. */
export const ARCHIMATE_SHEET_MIN_GAP = 48;

/** Smallest on-screen size of the two card roles, in CSS px. */
export const ARCHIMATE_LEGIBLE_PX = Object.freeze({ title: 12, kicker: 10 });

const REFERENCE_TYPE: ArchimateSparxType = Object.freeze({
  title: ARCHIMATE_SPARX_GEOMETRY.title.size,
  kicker: ARCHIMATE_SPARX_GEOMETRY.kicker.size,
});

/** Rounds a world size up to a tenth: the on-screen size never lands under its floor. */
const up = (value: number): number => Math.ceil(value * 10 - 1e-9) / 10;

/**
 * The type roles that stay legible at `fitScale` CSS px per world unit: the validated 20 / 12 when
 * the scale shows them at 12 / 10 CSS px or more, larger roles otherwise. A scale that is not a
 * positive number keeps the validated roles.
 */
export function archimateLegibleType(fitScale: number): ArchimateSparxType {
  if (!(fitScale > 0) || !Number.isFinite(fitScale)) return REFERENCE_TYPE;
  const title = Math.max(REFERENCE_TYPE.title, up(ARCHIMATE_LEGIBLE_PX.title / fitScale));
  const kicker = Math.max(REFERENCE_TYPE.kicker, up(ARCHIMATE_LEGIBLE_PX.kicker / fitScale));
  return title === REFERENCE_TYPE.title && kicker === REFERENCE_TYPE.kicker ? REFERENCE_TYPE : { title, kicker, kickerLines: 2 };
}

/** One card of a sheet: what the painter needs, without the box and the roles the fit chooses. */
export type ArchimateSheetCard = Omit<ArchimateSparxNodeInput, "width" | "height" | "type">;

export interface ArchimateSheetFitInput {
  readonly cards: readonly ArchimateSheetCard[];
  /** Cards across the widest row of the grid. */
  readonly columns: number;
  /** Width the page offers the sheet, in CSS px: the sheet is shown fitted to it. */
  readonly displayWidth: number;
  /** Preferred gap between neighbouring cards and around the sheet, in world units (72 when absent). */
  readonly gap?: number;
  /**
   * Smallest gap the fit may fall back to when the preferred one would push the sheet under its
   * design scale (48 when absent, never above `gap`). A host whose frames need room keeps it high.
   */
  readonly minGap?: number;
}

export interface ArchimateSheetFit {
  /** Box of every card, in world units (16:9). */
  readonly width: number;
  readonly height: number;
  /** Gap the fit kept across the sheet, between `minGap` and the preferred gap. */
  readonly gap: number;
  /** Width of the sheet: `columns` cards, the gaps between them and one gap on each side. */
  readonly sheetWidth: number;
  /** CSS px per world unit when the sheet is fitted to `displayWidth`. */
  readonly fitScale: number;
  /** Roles to hand to every card of the sheet (`ArchimateSparxNodeInput.type`). */
  readonly type: ArchimateSparxType;
  /** On-screen size of the name and of the type label at `fitScale`, in CSS px. */
  readonly titlePx: number;
  readonly kickerPx: number;
  /**
   * False when no card up to six times the validated width holds every name at legible roles: the
   * display is too narrow for that many columns. The fit then keeps the validated roles in the
   * smallest card that holds every name, and `titlePx` / `kickerPx` report what the reader gets.
   */
  readonly legible: boolean;
  /** False only when a name does not fit the widest card tried either: it is then cut by the painter. */
  readonly whole: boolean;
}

const CARD_STEP = 20;
const GAP_STEP = 12;
const CARD_MAX_FACTOR = 6;
const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * The smallest 16:9 card, the gap and the roles that show every card of a sheet whole and legible
 * when the sheet is fitted to `displayWidth`. A wider card makes the sheet wider, the fit scale
 * smaller and the roles larger, so for one gap the search walks the card width up from the
 * validated 260 and stops at the first width where every name fits its box at the roles that width
 * implies. The preferred gap is kept when that sheet reaches the design scale; otherwise the gap
 * steps down to `minGap` and the largest scale found wins.
 */
export function fitArchimateSheet(input: ArchimateSheetFitInput): ArchimateSheetFit {
  const columns = Math.max(1, Math.floor(input.columns));
  const preferred = input.gap ?? ARCHIMATE_GAP;
  const smallest = Math.min(preferred, input.minGap ?? ARCHIMATE_SHEET_MIN_GAP);
  const ratio = ARCHIMATE_CARD.height / ARCHIMATE_CARD.width;
  const widest = ARCHIMATE_CARD.width * CARD_MAX_FACTOR;
  const at = (width: number, gap: number, legible: boolean): ArchimateSheetFit => {
    const height = round2(width * ratio);
    const sheetWidth = columns * width + (columns + 1) * gap;
    const fitScale = input.displayWidth / sheetWidth;
    const type = legible ? archimateLegibleType(fitScale) : REFERENCE_TYPE;
    const whole = input.cards.every((card) => archimateTextOverflow({ ...card, width, height, type }).length === 0);
    return { width, height, gap, sheetWidth, fitScale, type, titlePx: round2(type.title * fitScale), kickerPx: round2(type.kicker * fitScale), legible, whole };
  };
  const search = (gap: number, legible: boolean): ArchimateSheetFit | undefined => {
    for (let width = ARCHIMATE_CARD.width; width <= widest; width += CARD_STEP) {
      const candidate = at(width, gap, legible);
      if (candidate.whole) return candidate;
    }
    return undefined;
  };
  let best: ArchimateSheetFit | undefined;
  for (let gap = preferred; ; gap = Math.max(smallest, gap - GAP_STEP)) {
    const candidate = search(gap, true);
    if (candidate !== undefined) {
      if (candidate.fitScale >= ARCHIMATE_SHEET_SCALE) return candidate;
      if (best === undefined || candidate.fitScale > best.fitScale) best = candidate;
    }
    if (gap <= smallest) break;
  }
  return best ?? search(preferred, false) ?? at(widest, preferred, false);
}
