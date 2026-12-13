/**
 * L4 (owner 9:16) — the phone serpent of a linear `process@1` chain.
 *
 * The owner's rule, translated for the process path: on a phone the flow reads
 * two steps per row, left to right on even rows, right to left on odd rows, and
 * the transition to the next row drops straight down the column it just
 * finished (`┌1┐──▶┌2┐`, then `▼` from 2 to 3 sitting under it). The historical
 * `left-to-right`/`top-to-bottom` fallback puts one step per row on a phone,
 * which is the endless vertical column the owner refused.
 *
 * What this module does NOT do: it never invents a chain. A branch, a merge, a
 * cycle or a swimlane keeps the topological ranks and its real endpoints — the
 * caller only offers a flow whose transitions form one unbroken chain — and an
 * authored `LR`/`TB` direction keeps its authored geometry.
 *
 * The geometry is arithmetic on measured boxes: the caller measures every step
 * with `measureProcessStepBox(…, widthCap)` at the width a phone frame can hold
 * two of, so the painted text keeps its authored size (title 14, subtitle 12,
 * step badge 11, edge label 12 world px) and the drawing fits the frame at
 * zoom 1 — no camera rescue, no label under 10 CSS px.
 *
 * Every label sits ON its own edge and gets its own pocket:
 *  - a row-to-row transition is vertical; its label is centred on it, at the
 *    top of the band between the two rows;
 *  - a transition between the two steps of one row cannot cross the 32 px
 *    gutter sideways, so it dips into the band under its row and its label
 *    sits on the long horizontal run there, below the vertical label's slot.
 */
import type { Rect, Vec2 } from "../transform.js";

/** Readability floor of any painted text under a phone, CSS px (owner: 12/12). */
export const PROCESS_PHONE_TEXT_FLOOR_CSS_PX = 10;
/** Smallest text the process painter draws, world px: the step-number badge. */
export const PROCESS_PHONE_MIN_PAINTED_TEXT_PX = 11;
/** Distance the drawing keeps from the frame edge, world px. */
const PHONE_INSET = 6;
/** Side gutter each row keeps from the frame, world px. */
const PHONE_SIDE = 12;
/** Gutter between the two steps of one row, world px. */
const PHONE_GAP = 32;
/** Clearance a label keeps from any foreign ink, world px. */
const PHONE_LABEL_MARGIN = 4;
/** Least usable band: a transition, its arrowhead and its clearance. */
const PHONE_MIN_BAND = 48;
/** Room a dip keeps between the band top and its run, world px. */
const PHONE_DIP_LEAD = 8;

/** World width of one column of a phone serpent row at `targetWidth`. */
export function processPhoneColumnWidth(targetWidth: number): number {
  return Math.max(
    1,
    Math.floor((targetWidth - 2 * PHONE_SIDE - PHONE_GAP - 2 * PHONE_INSET) / 2),
  );
}

/** The two columns of a serpent row, in the order the row reads. */
export interface ProcessPhoneRow {
  readonly ids: readonly string[];
  /** True when the row reads right to left (odd rows). */
  readonly reversed: boolean;
}

/**
 * Cut a chain into the rows it reads in: two steps each, the odd rows reversed.
 * A trailing single step keeps the column of the transition that reaches it.
 */
export function processPhoneRows(order: readonly string[]): readonly ProcessPhoneRow[] {
  const rows: ProcessPhoneRow[] = [];
  for (let index = 0; index < order.length; index += 2) {
    rows.push({ ids: order.slice(index, index + 2), reversed: rows.length % 2 === 1 });
  }
  return rows;
}

/** One step of the chain, measured for the phone column. */
export interface ProcessPhoneStep {
  readonly id: string;
  readonly width: number;
  readonly height: number;
}

/** One transition of the chain: consecutive ids of `order`, never invented. */
export interface ProcessPhoneEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly label?: { readonly width: number; readonly height: number };
}

export interface ProcessPhoneInput {
  readonly order: readonly string[];
  readonly steps: readonly ProcessPhoneStep[];
  readonly edges: readonly ProcessPhoneEdge[];
  readonly targetWidth: number;
}

export interface ProcessPhonePlacement {
  readonly rects: ReadonlyMap<string, Rect>;
  readonly routes: ReadonlyMap<string, readonly Vec2[]>;
  readonly labels: ReadonlyMap<string, Rect>;
  readonly width: number;
  readonly height: number;
}

/** Which column (0 left, 1 right) of its row a step sits in. */
function columnOf(positionInRow: number, rowIndex: number): 0 | 1 {
  const reversed = rowIndex % 2 === 1;
  if (positionInRow === 0) return reversed ? 1 : 0;
  return reversed ? 0 : 1;
}

/**
 * Place a linear chain as a phone serpent, or refuse (`undefined`) when the
 * arrangement cannot be drawn legally: an edge that is not between consecutive
 * steps of the chain, a step missing from the measurements, or a label that
 * finds no pocket clear of the boxes and of the labels already placed. A caller
 * that gets `undefined` keeps its historical geometry — the serpent is a
 * candidate, never a refusal.
 */
export function layoutProcessPhone(input: ProcessPhoneInput): ProcessPhonePlacement | undefined {
  const { order, targetWidth } = input;
  if (order.length === 0) return undefined;
  const stepById = new Map(input.steps.map((step) => [step.id, step] as const));
  if (order.some((id) => !stepById.has(id))) return undefined;
  const columnWidth = Math.max(...input.steps.map((step) => step.width));
  const contentLeft = PHONE_INSET + PHONE_SIDE;
  const contentRight = contentLeft + 2 * columnWidth + PHONE_GAP;
  const columnX = (column: 0 | 1): number =>
    column === 0 ? contentLeft : contentLeft + columnWidth + PHONE_GAP;

  // ---- the chain's own transitions, in reading order --------------------------
  const edgeByPair = new Map(input.edges.map((edge) => [`${edge.from}->${edge.to}`, edge] as const));
  const chainEdges: ProcessPhoneEdge[] = [];
  for (let index = 0; index + 1 < order.length; index += 1) {
    const edge = edgeByPair.get(`${order[index]}->${order[index + 1]}`);
    if (edge === undefined) return undefined;
    chainEdges.push(edge);
  }
  // Every transition of the flow must be one of the chain's own: a branch or a
  // merge reaching this point would silently lose its route.
  if (chainEdges.length !== input.edges.length) return undefined;

  const rows = processPhoneRows(order);
  const rowHeights = rows.map((row) => Math.max(...row.ids.map((id) => stepById.get(id)!.height)));
  /** Room a label needs, world px: its height plus both clearances. */
  const labelSlot = (edge: ProcessPhoneEdge | undefined): number =>
    edge?.label === undefined ? 0 : Math.ceil(edge.label.height + 2 * PHONE_LABEL_MARGIN);

  // Edge `i` of the chain joins step `i` to step `i + 1`: the even ones stay
  // inside a row and dip under it, the odd ones drop to the next row down.
  const dipBandOf = new Map<string, number>();
  const verticalBandOf = new Map<string, number>();
  chainEdges.forEach((edge, index) => {
    if (index % 2 === 0) dipBandOf.set(edge.id, index / 2 + 1);
    else verticalBandOf.set(edge.id, (index + 1) / 2);
  });
  const verticalEdgeOfBand = new Map<number, ProcessPhoneEdge>();
  for (const [id, band] of verticalBandOf) {
    const edge = chainEdges.find((candidate) => candidate.id === id);
    if (edge !== undefined) verticalEdgeOfBand.set(band, edge);
  }
  const dipEdgeOfBand = new Map<number, ProcessPhoneEdge>();
  for (const [id, band] of dipBandOf) {
    const edge = chainEdges.find((candidate) => candidate.id === id);
    if (edge !== undefined) dipEdgeOfBand.set(band, edge);
  }

  // ---- band heights: what each gap between rows must hold --------------------
  // Band 0 is the top pad and band `rows.length` the bottom pad; the pads also
  // hold the first and last row's dip.
  const bandCount = rows.length + 1;
  const bandHeights: number[] = [];
  for (let band = 0; band < bandCount; band += 1) {
    const vertical = verticalEdgeOfBand.get(band);
    const dip = dipEdgeOfBand.get(band);
    let need = PHONE_INSET;
    if (vertical !== undefined) need = Math.max(need, PHONE_MIN_BAND, labelSlot(vertical));
    if (dip !== undefined) {
      const dipNeed = labelSlot(vertical) + PHONE_DIP_LEAD + (dip.label?.height ?? 0) + PHONE_LABEL_MARGIN;
      need = Math.max(need, PHONE_MIN_BAND, dipNeed);
    }
    bandHeights.push(Math.ceil(need));
  }

  // ---- rows and bands in final coordinates ----------------------------------
  const rowTops: number[] = [];
  const bandTops: number[] = [];
  let cursorY = PHONE_INSET;
  bandTops.push(cursorY);
  cursorY += bandHeights[0]!;
  rows.forEach((_, rowIndex) => {
    rowTops.push(cursorY);
    cursorY += rowHeights[rowIndex]!;
    bandTops.push(cursorY);
    cursorY += bandHeights[rowIndex + 1]!;
  });
  const contentBottom = cursorY;

  const rects = new Map<string, Rect>();
  rows.forEach((row, rowIndex) => {
    row.ids.forEach((id, position) => {
      const step = stepById.get(id)!;
      const column = columnOf(position, rowIndex);
      rects.set(id, {
        x: columnX(column) + (columnWidth - step.width) / 2,
        y: rowTops[rowIndex]! + (rowHeights[rowIndex]! - step.height) / 2,
        width: step.width,
        height: step.height,
      });
    });
  });

  const centreX = (rect: Rect): number => rect.x + rect.width / 2;
  const overlaps = (a: Rect, b: Rect): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  const routes = new Map<string, readonly Vec2[]>();
  const labels = new Map<string, Rect>();
  const placedBoxes: Rect[] = [];
  const placeLabel = (edge: ProcessPhoneEdge, centre: Vec2): boolean => {
    const size = edge.label;
    if (size === undefined) return true;
    const box: Rect = { x: centre.x - size.width / 2, y: centre.y - size.height / 2, width: size.width, height: size.height };
    if (
      box.x < PHONE_INSET - 0.5 ||
      box.x + box.width > contentRight + PHONE_SIDE + 0.5 ||
      box.y < PHONE_INSET - 0.5 ||
      box.y + box.height > contentBottom + 0.5
    ) {
      return false;
    }
    for (const rect of rects.values()) if (overlaps(box, rect)) return false;
    for (const other of placedBoxes) if (overlaps(box, other)) return false;
    placedBoxes.push(box);
    labels.set(edge.id, box);
    return true;
  };

  // Vertical transitions first: theirs are the top slots of their band.
  for (const [band, edge] of [...verticalEdgeOfBand].sort((left, right) => left[0] - right[0])) {
    const from = rects.get(edge.from);
    const to = rects.get(edge.to);
    if (from === undefined || to === undefined) return undefined;
    const start: Vec2 = { x: centreX(from), y: from.y + from.height };
    const end: Vec2 = { x: centreX(to), y: to.y };
    routes.set(edge.id, [start, end]);
    if (edge.label !== undefined) {
      const centre = { x: start.x, y: bandTops[band]! + PHONE_LABEL_MARGIN + edge.label.height / 2 };
      if (!placeLabel(edge, centre)) return undefined;
    }
  }

  // Then the in-row transitions, dipping under their row.
  for (const [band, edge] of [...dipEdgeOfBand].sort((left, right) => left[0] - right[0])) {
    const from = rects.get(edge.from);
    const to = rects.get(edge.to);
    if (from === undefined || to === undefined) return undefined;
    const vertical = verticalEdgeOfBand.get(band);
    const lead = labelSlot(vertical) + PHONE_DIP_LEAD + (edge.label?.height ?? 0) / 2;
    const dipY = bandTops[band]! + lead;
    const start: Vec2 = { x: centreX(from), y: from.y + from.height };
    const end: Vec2 = { x: centreX(to), y: to.y + to.height };
    routes.set(edge.id, [start, { x: start.x, y: dipY }, { x: end.x, y: dipY }, end]);
    if (edge.label !== undefined && !placeLabel(edge, { x: (start.x + end.x) / 2, y: dipY })) return undefined;
  }

  const width = Math.ceil(contentRight + PHONE_SIDE);
  const height = Math.ceil(contentBottom + PHONE_INSET);
  return { rects, routes, labels, width, height };
}

/** The scale the phone serpent needs for its smallest text to reach the floor. */
export function processPhoneReadableScale(
  smallestWorldText: number = PROCESS_PHONE_MIN_PAINTED_TEXT_PX,
): number {
  return smallestWorldText > 0 ? PROCESS_PHONE_TEXT_FLOOR_CSS_PX / smallestWorldText : 1;
}
