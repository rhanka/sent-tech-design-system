/**
 * An ArchiMate sheet: archimate@2 cards a host places on its own grid and shows fitted to a page.
 *
 * A host that draws the validated card larger than it needs and spaces it widely gets a sheet the
 * page shrinks a lot: at a fit scale of 0.15 the 26 unit name is 3.9 CSS px. This module sizes the
 * sheet from what the reader sees:
 * - `archimateLegibleType` raises the type roles so the name stays at 12 CSS px and the type
 *   label at 10 CSS px at the scale the sheet is fitted to, and lets a raised type label take two
 *   lines beside its icon (a long label on one line would widen every card of the sheet);
 * - `fitArchimateSheet` finds the smallest 16:9 card that holds every name whole (no ellipsis, no
 *   break inside a word) at those roles, for a number of columns and a display width, and gives
 *   up gap before it gives up scale: relation strokes and heads are world units too, and a sheet
 *   shown at 0.15 paints them a third of a CSS px wide;
 * - `routeArchimateSheet` docks and routes the relations of the placed cards with the layout
 *   engine's own stages (`dockEdges`, `allocateTrays`, `routeEdges`): one port per relation
 *   end — one per semantic fan — spread along the card side in the order of the opposite ends, and
 *   routes that go round the cards on tracks of their own in the gaps between the rows and the
 *   columns. It is an adapter, not a router: a host grid gets what an archimate@2 scene gets.
 */
import { manhattanDistance } from "../geometry.js";
import type { EntityRef, PortSide, RelationRef } from "@sentropic/diagram-core";
import { ARCHIMATE_CARD, ARCHIMATE_GAP } from "../layout/archimateGeometry.js";
import { dockEdges, type Dock, type FanEnd } from "../layout/dock.js";
import type { LayoutGraph, LayoutNode } from "../layout/graph.js";
import { routeEdges, type NoTravelStrips, type RouteGate, type RouteRequest } from "../layout/route.js";
import { ASPECT_16_9_TARGET, ASPECT_16_9_TOLERANCE } from "../layout/plan.js";
import { DEFAULT_ROUTE_BORDER_CLEARANCE, DEFAULT_ROUTE_SPACING } from "../layout/routeSpacing.js";
import { orderSheetCells, type SheetCell, type SheetOrder, type SheetOrderInput, type SheetSpan } from "../layout/sheetOrder.js";
import { allocateTrays, discoverTrays, routeCrossings } from "../layout/trays.js";
import { DEFAULT_LAYOUT_METRICS } from "../layout/types.js";
import type { Rect, Vec2 } from "../transform.js";
import { archimateRelationHeadHalfWidths, archimateSparxBaseType, archimateTextOverflow, type ArchimateSparxMetrics, type ArchimateSparxNodeInput, type ArchimateSparxType } from "./archimate-sparx.js";

/** The scale a sheet is designed at: the 26 unit name then paints at 15.6 CSS px. */
export const ARCHIMATE_SHEET_SCALE = 0.6;
/** Smallest gap a sheet keeps between two cards: room for two route tracks between their borders. */
export const ARCHIMATE_SHEET_MIN_GAP = 48;

/** Smallest on-screen size of the two card roles, in CSS px. */
export const ARCHIMATE_LEGIBLE_PX = Object.freeze({ title: 12, kicker: 10 });

const REFERENCE_TYPE = Object.freeze(archimateSparxBaseType());
const LEGACY_TYPE = Object.freeze(archimateSparxBaseType("legacy"));

/** Rounds a world size up to a tenth: the on-screen size never lands under its floor. */
const up = (value: number): number => Math.ceil(value * 10 - 1e-9) / 10;

/**
 * The type roles that stay legible at `fitScale` CSS px per world unit: the shared 26 / 18 when
 * the scale shows them at 12 / 10 CSS px or more, larger roles otherwise. A scale that is not a
 * positive number keeps the validated roles.
 */
export function archimateLegibleType(fitScale: number, metrics?: ArchimateSparxMetrics): ArchimateSparxType {
  const base = metrics === "legacy" ? LEGACY_TYPE : REFERENCE_TYPE;
  if (!(fitScale > 0) || !Number.isFinite(fitScale)) return base;
  const title = Math.max(base.title, up(ARCHIMATE_LEGIBLE_PX.title / fitScale));
  const kicker = Math.max(base.kicker, up(ARCHIMATE_LEGIBLE_PX.kicker / fitScale));
  return title === base.title && kicker === base.kicker ? base : { title, kicker, kickerLines: 2 };
}

/** One card of a sheet: what the painter needs, without the box and the roles the fit chooses. */
export type ArchimateSheetCard = Omit<ArchimateSparxNodeInput, "width" | "height" | "type" | "metrics">;

export interface ArchimateSheetFitInput {
  readonly cards: readonly ArchimateSheetCard[];
  /** Base card metrics to use when fitting. The selected type may grow to meet the screen floors. */
  readonly metrics?: ArchimateSparxMetrics;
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
  /** The explicit metrics preset, forwarded to the painter and router. */
  readonly metrics?: ArchimateSparxMetrics;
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

function sheetGap(value: number | undefined, fallback: number): number {
  // The gap search needs a finite, nonnegative value that can decrease by GAP_STEP.
  if (value === undefined || !Number.isFinite(value) || value < 0 || value - GAP_STEP === value) return fallback;
  return value;
}

/**
 * The smallest 16:9 card, the gap and the roles that show every card of a sheet whole and legible
 * when the sheet is fitted to `displayWidth`. A wider card makes the sheet wider, the fit scale
 * smaller and the roles larger, so for one gap the search walks the card width up from the
 * validated 260 and stops at the first width where every name fits its box at the roles that width
 * implies. The preferred gap is kept when that sheet reaches the design scale; otherwise the gap
 * steps down to `minGap` and the largest scale found wins.
 */
export function fitArchimateSheet(input: ArchimateSheetFitInput): ArchimateSheetFit {
  const metrics = input.metrics === "legacy" ? { metrics: input.metrics } : {};
  const base = metrics.metrics === "legacy" ? LEGACY_TYPE : REFERENCE_TYPE;
  const columns = Math.max(1, Math.floor(input.columns));
  const preferred = sheetGap(input.gap, ARCHIMATE_GAP);
  const smallest = Math.min(preferred, sheetGap(input.minGap, ARCHIMATE_SHEET_MIN_GAP));
  const ratio = ARCHIMATE_CARD.height / ARCHIMATE_CARD.width;
  const widest = ARCHIMATE_CARD.width * CARD_MAX_FACTOR;
  const at = (width: number, gap: number, legible: boolean): ArchimateSheetFit => {
    const height = round2(width * ratio);
    const sheetWidth = columns * width + (columns + 1) * gap;
    const fitScale = input.displayWidth / sheetWidth;
    const type = legible ? archimateLegibleType(fitScale, metrics.metrics) : base;
    const whole = input.cards.every((card) => archimateTextOverflow({ ...card, ...metrics, width, height, type }).length === 0);
    return { ...metrics, width, height, gap, sheetWidth, fitScale, type, titlePx: round2(type.title * fitScale), kickerPx: round2(type.kicker * fitScale), legible, whole };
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

// ---- relations of a placed sheet ----------------------------------------------------------

export interface ArchimateSheetRelation {
  readonly id: string;
  /** Ids of the two cards, as keyed in `boxes`. */
  readonly source: string;
  readonly target: string;
  /**
   * The archimate@2 relation type (`composition`, `serving`…). The composition relations of one
   * source, its aggregation relations, and the specialization relations of one target are a
   * semantic fan: they paint one head on their hub and share their trunk. Any other type, and a
   * relation without a type, keeps a port and a track of its own.
   */
  readonly type?: string;
  /**
   * What the host paints differently for this relation beside its type (an ink, a status): two
   * relations of one fan share a head and a trunk only when their `style` is the same.
   */
  readonly style?: string;
}

/** A frame the host paints round a group of cards (a grouping, a layer band). */
export interface ArchimateSheetFrame {
  readonly rect: Rect;
  /** The painted title tab: no route crosses it. */
  readonly title?: Rect;
  /**
   * Height of the complete title band, from the top of the frame and across its whole width (the
   * height of `title` when absent). A route enters under the band where no tab is painted; it
   * never runs inside the band.
   */
  readonly titleBand?: number;
  /**
   * True when the order of the cards in the frame says something (stages in time, a sequence): a
   * sheet that orders its own grid (`arrange`) moves the frame, never a card inside it. It is one
   * of the things an author wrote (`ArchimateSheetAuthored`): only the override moves these cards.
   */
  readonly ordered?: boolean;
}

/**
 * What the author of a sheet wrote by hand, as opposed to what the host derived from its data. A
 * sheet that orders its own grid (`arrange`) respects all of it: it orders the rest. Only the
 * override the requester asks for (`arrange.override`) moves an authored placement, and says so.
 * The order of the cards of one frame is declared on the frame (`ArchimateSheetFrame.ordered`).
 * A declaration is read generously and the override strictly: in doubt the sheet respects.
 */
export interface ArchimateSheetAuthored {
  /**
   * The cards whose cell the author wrote, by id — true for every card of the sheet. Each keeps
   * its cell: no trade, no move of its frame or of its band takes it off it.
   */
  readonly cells?: boolean | readonly string[];
  /**
   * True when the author wrote the grouping: which frames, in which band, in which order. The
   * bands keep their order and the frames of a band theirs; the cards still trade cells inside
   * their frame, unless `cells` or the `ordered` flag of the frame holds them.
   */
  readonly grouping?: boolean;
  /**
   * The cards the host paints a caption under, by id — true for every card. The caption keeps
   * its card and its room: the gap under a row that holds one of these cards is never closed.
   * The override keeps that room too: closing it would paint over the caption, not reorder it.
   */
  readonly captions?: boolean | readonly string[];
}

export interface ArchimateSheetRouteInput {
  /** Card metrics to forward with the routed sheet to its painter. Routing uses the supplied boxes. */
  readonly metrics?: ArchimateSparxMetrics;
  /** The boxes of the placed cards, by id, in world units. */
  readonly boxes: ReadonlyMap<string, Rect>;
  readonly relations: readonly ArchimateSheetRelation[];
  /** Rectangles no route may cross, whatever its ends: the title tab of a frame. */
  readonly barriers?: readonly Rect[];
  /** Smallest distance between two ports of one card side and between two parallel routes (24 when absent). */
  readonly spacing?: number;
  /**
   * The frames of the sheet. A route never runs along a frame wall or inside a title band, it
   * crosses them; the tab of each frame is a barrier; two frames that overlap are reported.
   */
  readonly frames?: readonly ArchimateSheetFrame[];
  /**
   * The box every route stays in: the view box of the host, less what it paints in its margins.
   * When absent, the box of the cards and the frames grown by the smallest gap between two columns
   * (left and right) and between two rows (above and below): a sheet placed on a grid keeps that
   * margin round it.
   */
  readonly bounds?: Rect;
  /**
   * False keeps the L1 behaviour: every relation end on the side that faces the other card, and
   * every route searched one relation at a time. True or absent: sides chosen for the fewest
   * turns, a side over capacity gives its outermost ends to a free side, and every relation gets
   * a track of its own in the trays between the rows and the columns.
   */
  readonly trays?: boolean;
  /**
   * Lets the sheet order its own grid before it routes it, when every card has the same box and
   * stands on a row and a column of a grid: the bands of frames one over the other, the frames of
   * a band side by side, the cards inside their frame — or, on a sheet without frames, every card
   * among the cells of the grid (`orderArchimateSheet`). A flag set to false keeps that order as
   * the host gave it, and so does the `ordered` flag of a frame for its cards. The channel
   * demand that orders the grid is what the relations ask of the gaps: the relations that pass a
   * row need a track each in a gap beside it. The sheet routes the placement it was given and the
   * one it ordered, and keeps the ordered one only when it has no more relations without a route
   * and no more ends without a port, then fewer crossings, then less room missing in its gaps,
   * then less length. It tries two orders: by the demand alone, and with the crossings of the
   * relations drawn straight weighed in.
   * Then the rows close up (`rows` false keeps them where the host put them): a gap between two
   * rows keeps the margins of the frames that end or start in it and the room the routes of the
   * kept order hold there — two spacings at least between two rows of cards, one between two
   * frames — and gives the rest back: all of it on a sheet taller than 16:9, only down to 16:9 on
   * one that reaches it, none on a sheet already as wide. The closed-up sheet is routed again and
   * kept when its routes are no worse; if they are, it is tried with one spacing more in every gap.
   * A host that paints a caption under a card declares it (`authored.captions`): the gap under its
   * row keeps its room. A host that paints something else in its row gaps keeps its rows (`rows`).
   * `placed` says where every card, frame and tab stands in the result: the host paints them there.
   * Absent or false, or with `trays` false: the cards stay where the host put them.
   *
   * What the author wrote is respected (`authored`, and `ordered` on a frame): it never moves,
   * the sheet orders the rest. `override: true` is the one way to have the authored cells, the
   * authored grouping and the `ordered` frames reordered too. It is the requester's decision: it
   * is never on by default, no other value than `true` turns it on, and nothing in the sheet
   * implies it. `placed.override` then says it was used and `placed.overridden` what moved.
   */
  readonly arrange?: boolean | {
    readonly bands?: boolean;
    readonly groups?: boolean;
    readonly cards?: boolean;
    readonly rows?: boolean;
    readonly override?: boolean;
  };
  /**
   * What the author of the sheet wrote by hand: the cells, the grouping, the captions. Read with
   * `arrange` only. A host that declares nothing says that nothing on its sheet was written by
   * hand: every card may then move.
   */
  readonly authored?: ArchimateSheetAuthored;
}

/** What the override moved of what the author wrote (`arrange.override`). */
export interface ArchimateSheetOverridden {
  /**
   * The cards that left the place the author gave them, in the order of their ids: a card of
   * `authored.cells` on another cell, a card of an `ordered` frame on another cell of its frame.
   * `from` is the cell the author wrote, `to` the cell the card stands on.
   */
  readonly cards: readonly { readonly id: string; readonly from: SheetCell; readonly to: SheetCell }[];
  /** The frames of an authored grouping (`authored.grouping`) that stand on other cells, by index in `frames`. */
  readonly frames: readonly { readonly index: number; readonly from: SheetSpan; readonly to: SheetSpan }[];
}

/** Where a sheet that may order its own grid (`arrange`) put every card, frame and tab. */
export interface ArchimateSheetPlacement {
  /** False when everything stands where the host put it. */
  readonly moved: boolean;
  readonly boxes: ReadonlyMap<string, Rect>;
  /** The frames and the barriers of the input, at the same index. */
  readonly frames: readonly ArchimateSheetFrame[];
  readonly barriers: readonly Rect[];
  /**
   * The cell of every card on the grid of the sheet, and the cells every frame spans (same index
   * as `frames`): rows and columns counted from the top-left card. Empty when the sheet is no grid.
   */
  readonly cells: ReadonlyMap<string, SheetCell>;
  readonly groups: readonly SheetSpan[];
  /**
   * True when the requester asked for the override (`arrange.override`): the sheet was allowed to
   * move what the author wrote. Absent otherwise: everything authored stands where it was written.
   */
  readonly override?: true;
  /** With the override: the authored cards and frames it moved. Both lists empty when it moved none. */
  readonly overridden?: ArchimateSheetOverridden;
}

/** A card side with more relation ends than it holds `spacing` apart. */
export interface ArchimateSheetCrowdedSide {
  readonly card: string;
  readonly side: "north" | "east" | "south" | "west";
  /** Ends docked on the side, and the ports it holds: the ends beyond share the nearest port. */
  readonly required: number;
  readonly fitted: number;
}

/** The relations of one semantic fan docked together: one head, one trunk. */
export interface ArchimateSheetFan {
  readonly hub: string;
  readonly type: string;
  readonly relations: readonly string[];
}

/** A gap between two rows or two columns that carries more routes than it holds `spacing` apart. */
export interface ArchimateSheetTrayDemand {
  /** `root:h<row>` (the gap under that row of cards) or `root:v<column>` (the gap right of that column). */
  readonly tray: string;
  readonly horizontal: boolean;
  /** The gap as placed, the routes it carries side by side, and the pitch they were tightened to. */
  readonly gap: number;
  readonly tracks: number;
  readonly pitch: number;
  /** The gap that would carry them `spacing` apart: what the host can give the row or the column. */
  readonly required: number;
}

export interface ArchimateSheetRoutes {
  /** The explicit metrics preset to pass to the card painter. */
  readonly metrics?: ArchimateSparxMetrics;
  /** One orthogonal route per relation, from its source port to its target port. */
  readonly routes: ReadonlyMap<string, readonly Vec2[]>;
  /** Relations no admissible route was found for: they keep the router's elbow. */
  readonly obstructed: readonly string[];
  readonly crowded: readonly ArchimateSheetCrowdedSide[];
  /** Relations whose route leaves the box of the cards and the frames (round the outside of the sheet). */
  readonly escaped: readonly string[];
  /** The semantic fans that share a head. */
  readonly fans: readonly ArchimateSheetFan[];
  /** Pairs of `frames` (by index) whose boxes overlap without one holding the other. */
  readonly bandOverlaps: readonly (readonly [number, number])[];
  /**
   * The gaps that are too narrow for the relations that naturally run in them — each on its
   * shortest route with the fewest turns — widest shortfall first. Empty when every relation
   * travels `spacing` away from its neighbours.
   */
  readonly demands: readonly ArchimateSheetTrayDemand[];
  /**
   * What `demands` asks of a uniform grid: the room to add to every gap between two columns, and to
   * every gap between two rows, for the sheet to route with no demand left. A host that places its
   * cards again with these (capped as it sees fit) and routes once more closes the loop.
   */
  readonly growth: { readonly columnGap: number; readonly rowGap: number };
  /** With `arrange`: the placement the routes were drawn on. */
  readonly placed?: ArchimateSheetPlacement;
}

/** Straight run kept at each end of a route: the longest relation head (18) and a visible shaft. */
const SHEET_HEAD_RUN = 24;
/** Distance a track keeps from a frame wall, a title band, a tab and the edge of the sheet: it crosses them, it never hugs them. */
const SHEET_WALL_CLEARANCE = 8;
/**
 * Travel beside another relation, closer than `spacing`, that is worth one more turn — in
 * spacings. Under it a relation stays in the gap its shortest route takes; over it, it goes round
 * by a free gap. Measured on 113 client sheets: 25 gives the fewest crossings.
 */
const SHEET_CROWDING_RUN = 25;
/** Times the ends under a tab are moved and the ports spread again: a card has four sides. */
const SHEET_BARRIER_ROUNDS = 4;
/**
 * Weight of one crossing between two relations drawn straight from card to card, against the
 * channel demand, in the second order a sheet tries. Measured on 113 client sheets, of 1, 4, 16
 * and 64: 4 gives the fewest crossings once routed.
 */
const SHEET_ORDER_CROSSING_WEIGHT = 4;
/**
 * The room a closed-up sheet keeps where no relation needs more, in spacings: between two rows of
 * cards (a head run on each side), and between the walls of two frames one over the other.
 */
const SHEET_ROW_GAP_FLOOR = 2;
const SHEET_FRAME_GAP_FLOOR = 1;
/** Times a sheet is closed up and routed: each try leaves one spacing more in every gap. */
const SHEET_COMPACT_TRIES = 4;

/** The relation types whose members share one head, and the end that carries it. */
const SHEET_FAN_END: Readonly<Record<string, "source" | "target">> = Object.freeze({ composition: "source", aggregation: "source", specialization: "target" });

type Sides = { readonly source: PortSide; readonly target: PortSide; readonly turn?: boolean };

const OPPOSITE: Readonly<Record<PortSide, PortSide>> = { north: "south", south: "north", east: "west", west: "east" };

/**
 * Docks and routes the relations of a sheet whose cards are already placed.
 *
 * Sides: an end takes the side that gives its relation the fewest turns — the facing sides for
 * two neighbouring rows or columns, one same side for two cards of a row or a column with a card
 * between them, a vertical side and a horizontal one for two cards far apart on both axes — and
 * never a side that faces the outside of the sheet while another one is free.
 * Ports: every relation end takes its own port, the members of a semantic fan one port together.
 * The ports of a side are spread symmetrically about its centre, `spacing` apart, in the order
 * of the opposite ends; a side with more ends than it holds gives the outermost to a free side.
 * Routes: orthogonal, round every card. Every run between two turns owns a track in the tray it
 * lies in — the gap between two rows or two columns — ordered so that two relations cross only
 * when their ends force them to, and `spacing` apart while the tray has the room. These are the
 * stages the layout engine runs for an archimate@2 scene (`dockEdges` in fixed-box mode,
 * `allocateTrays`, `routeEdges`).
 *
 * A frame tab can sit right over a card side (the tab of a frame over its first card): a port there
 * has no room for its head. An end whose straight run would enter a barrier moves to the side of
 * its card that faces the other card across the blocked one, before any route is searched.
 *
 * A relation whose card is not in `boxes` is left out of the result. The result does not depend
 * on the order of `relations`.
 *
 * With `arrange`, the sheet first orders its own grid by the channel demand of its relations and
 * routes both placements: see `ArchimateSheetRouteInput.arrange`. What the host declares as
 * written by the author (`authored`, `ordered` frames) is respected; the override that moves it
 * too is asked for by the requester, and reported in `placed`.
 */
export function routeArchimateSheet(input: ArchimateSheetRouteInput): ArchimateSheetRoutes {
  const result = routeSheet(input);
  return input.metrics === "legacy" ? { ...result, metrics: input.metrics } : result;
}

function routeSheet(input: ArchimateSheetRouteInput): ArchimateSheetRoutes {
  const arrange = input.arrange;
  if (arrange === undefined || arrange === false || input.trays === false) return routePlacedSheet(input);
  const given = routePlacedSheet(input);
  const grid = sheetGrid(input);
  const flags = arrange === true ? {} : arrange;
  // The override is the requester's word, and that word only.
  const override = Object.hasOwn(flags, "override") && flags.override === true;
  const still: ArchimateSheetPlacement = {
    moved: false, boxes: input.boxes, frames: input.frames ?? [], barriers: input.barriers ?? [],
    cells: grid?.cells ?? new Map(), groups: grid?.groups ?? [],
    ...(override ? { override: true as const, overridden: { cards: [], frames: [] } } : {}),
  };
  if (grid === undefined) return { ...given, placed: still };
  const authored = input.authored ?? {};
  // In doubt the sheet respects: a list names its cards, any other declaration that is not false covers every card.
  const listed = (declared: unknown): ReadonlySet<string> =>
    new Set(Array.isArray(declared) ? declared.filter((id): id is string => typeof id === "string" && grid.cells.has(id)) : Boolean(declared) ? grid.cells.keys() : []);
  const authoredCells = listed(authored.cells);
  const captioned = listed(authored.captions);
  const grouped = Boolean(authored.grouping);
  const keep = {
    bands: flags.bands === false || (grouped && !override),
    groups: flags.groups === false || (grouped && !override),
    cards: flags.cards === false,
  };
  // What the author wrote keeps its place; the override frees the cells and the order of a frame.
  const spans = override ? grid.groups.map((span): SheetSpan => ({ col: span.col, row: span.row, cols: span.cols, rows: span.rows })) : grid.groups;
  const pinned = override ? [] : [...authoredCells];
  const route = (placement: ArchimateSheetPlacement, bounds: Rect | undefined): ArchimateSheetRoutes =>
    routePlacedSheet({ ...input, boxes: placement.boxes, frames: placement.frames, barriers: placement.barriers, ...(bounds === undefined ? {} : { bounds }) });
  let best = { result: given, placed: still, score: sheetScore(given) };
  // Two orders: by the channel demand alone, then with the crossings of the straight lines weighed in.
  const tried = new Set<string>();
  for (const crossings of [0, SHEET_ORDER_CROSSING_WEIGHT]) {
    const order = orderSheetCells({ cells: grid.cells, groups: spans, relations: input.relations, keep, pinned, ...(crossings > 0 ? { crossings } : {}) });
    if (!order.moved) continue;
    const signature = [...order.cells].map(([id, cell]) => `${id}:${String(cell.col)},${String(cell.row)}`).join("|");
    if (tried.has(signature)) continue;
    tried.add(signature);
    const placement = grid.place(order);
    const routed = route(placement, input.bounds);
    const score = sheetScore(routed);
    if (sheetScoreLess(score, best.score)) best = { result: routed, placed: placement, score };
  }
  if (flags.rows !== false) {
    // Then the rows close up on what the routes of the kept order hold, no further than 16:9. A
    // closed-up sheet whose routes are worse is tried again with one spacing more in every gap.
    const spacing = input.spacing !== undefined && input.spacing > 0 ? input.spacing : DEFAULT_ROUTE_SPACING;
    const open = best;
    for (let slack = 0; slack < SHEET_COMPACT_TRIES; slack += 1) {
      const rows = grid.compact(open.placed, open.result.routes, spacing, slack * spacing, captioned);
      if (rows === undefined) break;
      const placement = grid.place(open.placed, rows.lines);
      const routed = route(placement, input.bounds === undefined ? undefined : { ...input.bounds, height: input.bounds.height - rows.removed });
      const score = sheetScore(routed);
      // Kept when its routes are no worse: a sheet without relations closes up too.
      if (!sheetScoreLess(open.score, score)) {
        best = { result: routed, placed: placement, score };
        break;
      }
    }
  }
  if (!override) return { ...best.result, placed: best.placed };
  // What the override moved of what the author wrote: the requester reads it there.
  const kept = best.placed;
  const frameOf = (id: string): number => {
    const cell = grid.cells.get(id)!;
    return grid.groups.findIndex((span) => span.fixed === true && cell.col >= span.col && cell.col < span.col + span.cols && cell.row >= span.row && cell.row < span.row + span.rows);
  };
  const cards: { id: string; from: SheetCell; to: SheetCell }[] = [];
  for (const id of [...grid.cells.keys()].sort()) {
    const from = grid.cells.get(id)!, to = kept.cells.get(id)!;
    const frame = frameOf(id);
    const off = authoredCells.has(id) && (from.col !== to.col || from.row !== to.row);
    // In an `ordered` frame the place of a card is its place in the frame, wherever the frame went.
    const out = frame >= 0 && (from.col - grid.groups[frame]!.col !== to.col - kept.groups[frame]!.col || from.row - grid.groups[frame]!.row !== to.row - kept.groups[frame]!.row);
    if (off || out) cards.push({ id, from, to });
  }
  const plain = (span: SheetSpan): SheetSpan => ({ col: span.col, row: span.row, cols: span.cols, rows: span.rows });
  const frames = grouped
    ? grid.groups.flatMap((from, index) => {
        const to = kept.groups[index]!;
        return from.col === to.col && from.row === to.row ? [] : [{ index, from: plain(from), to: plain(to) }];
      })
    : [];
  // The spans say which frames are `ordered`, as they do without the override.
  const groups = kept.groups.map((span, index): SheetSpan => (grid.groups[index]!.fixed === true ? { ...plain(span), fixed: true } : span));
  return { ...best.result, placed: { ...kept, groups, override: true, overridden: { cards, frames } } };
}

/** Lowest first: relations without a route, ends without a port, crossings, room missing in the gaps, length. */
function sheetScore(result: ArchimateSheetRoutes): readonly number[] {
  const routes = [...result.routes.values()];
  let crossed = 0;
  for (let first = 0; first < routes.length; first += 1) for (let second = first + 1; second < routes.length; second += 1) crossed += routeCrossings(routes[first]!, routes[second]!);
  let length = 0;
  for (const points of routes) for (let k = 1; k < points.length; k += 1) length += manhattanDistance(points[k]!, points[k - 1]!);
  return [
    result.obstructed.length,
    result.crowded.reduce((sum, side) => sum + Math.max(0, side.required - side.fitted), 0),
    crossed,
    result.demands.reduce((sum, demand) => sum + Math.max(0, demand.required - demand.gap), 0),
    length,
  ];
}

function sheetScoreLess(left: readonly number[], right: readonly number[]): boolean {
  for (let k = 0; k < left.length; k += 1) {
    if (left[k]! < right[k]! - 1e-6) return true;
    if (left[k]! > right[k]! + 1e-6) return false;
  }
  return false;
}

/**
 * The grid a placed sheet stands on, when it stands on one: every card the same box, on a column
 * and a row no other column or row overlaps, every frame round at least one card and every
 * barrier the tab of a frame. `place` gives the boxes, the frames and the tabs of another order of
 * the same grid: a frame keeps its margins round its cards, a tab its place in its frame.
 */
function sheetGrid(input: ArchimateSheetRouteInput): {
  readonly cells: ReadonlyMap<string, SheetCell>;
  readonly groups: readonly SheetSpan[];
  readonly place: (order: Pick<SheetOrder, "cells" | "groups">, rows?: readonly number[]) => ArchimateSheetPlacement;
  readonly compact: (placement: ArchimateSheetPlacement, routes: ReadonlyMap<string, readonly Vec2[]>, spacing: number, slack: number, captioned: ReadonlySet<string>) => { readonly lines: readonly number[]; readonly removed: number } | undefined;
} | undefined {
  const EPS = 1e-6;
  const ids = [...input.boxes.keys()].sort();
  const first = ids.length === 0 ? undefined : input.boxes.get(ids[0]!);
  if (first === undefined) return undefined;
  const { width, height } = first;
  const lines = (values: readonly number[], size: number): number[] | undefined => {
    const sorted = [...values].sort((left, right) => left - right);
    const unique: number[] = [];
    for (const value of sorted) {
      const last = unique[unique.length - 1];
      if (last !== undefined && value - last <= EPS) continue;
      if (last !== undefined && value < last + size - EPS) return undefined;
      unique.push(value);
    }
    return unique;
  };
  for (const id of ids) {
    const box = input.boxes.get(id)!;
    if (Math.abs(box.width - width) > EPS || Math.abs(box.height - height) > EPS) return undefined;
  }
  const xs = lines(ids.map((id) => input.boxes.get(id)!.x), width);
  const ys = lines(ids.map((id) => input.boxes.get(id)!.y), height);
  if (xs === undefined || ys === undefined) return undefined;
  const at = (list: readonly number[], value: number): number => list.findIndex((line) => Math.abs(line - value) <= EPS);
  const cells = new Map<string, SheetCell>(ids.map((id) => [id, { col: at(xs, input.boxes.get(id)!.x), row: at(ys, input.boxes.get(id)!.y) }]));
  const frames = input.frames ?? [];
  const groups: SheetSpan[] = [];
  for (const frame of frames) {
    let left = Number.POSITIVE_INFINITY, right = -1, top = Number.POSITIVE_INFINITY, bottom = -1;
    for (const id of ids) {
      const box = input.boxes.get(id)!;
      if (box.x < frame.rect.x - EPS || box.y < frame.rect.y - EPS || box.x + box.width > frame.rect.x + frame.rect.width + EPS || box.y + box.height > frame.rect.y + frame.rect.height + EPS) continue;
      const cell = cells.get(id)!;
      left = Math.min(left, cell.col);
      right = Math.max(right, cell.col);
      top = Math.min(top, cell.row);
      bottom = Math.max(bottom, cell.row);
    }
    if (right < 0) return undefined;
    groups.push({ col: left, row: top, cols: right - left + 1, rows: bottom - top + 1, ...(frame.ordered === true ? { fixed: true } : {}) });
  }
  // Two frames that share cells without one holding the other are no bands to order.
  for (let a = 0; a < groups.length; a += 1) for (let b = a + 1; b < groups.length; b += 1) {
    const g = groups[a]!, h = groups[b]!;
    const shared = g.col < h.col + h.cols && h.col < g.col + g.cols && g.row < h.row + h.rows && h.row < g.row + g.rows;
    const holds = (outer: SheetSpan, inner: SheetSpan): boolean =>
      inner.col >= outer.col && inner.row >= outer.row && inner.col + inner.cols <= outer.col + outer.cols && inner.row + inner.rows <= outer.row + outer.rows;
    if (shared && !holds(g, h) && !holds(h, g)) return undefined;
  }
  const sameRect = (left: Rect, right: Rect): boolean => Math.abs(left.x - right.x) <= EPS && Math.abs(left.y - right.y) <= EPS && Math.abs(left.width - right.width) <= EPS && Math.abs(left.height - right.height) <= EPS;
  const barriers = input.barriers ?? [];
  const tabOf = barriers.map((barrier) => frames.findIndex((frame) => frame.title !== undefined && sameRect(frame.title, barrier)));
  if (tabOf.some((index) => index < 0)) return undefined;
  const place = (order: Pick<SheetOrder, "cells" | "groups">, rows: readonly number[] = ys): ArchimateSheetPlacement => {
    const boxes = new Map<string, Rect>(ids.map((id) => {
      const cell = order.cells.get(id)!;
      return [id, { x: xs[cell.col]!, y: rows[cell.row]!, width, height }];
    }));
    const moved = frames.map((frame, index): ArchimateSheetFrame => {
      const was = groups[index]!, now = order.groups[index]!;
      const dx = xs[now.col]! - xs[was.col]!, dy = rows[now.row]! - ys[was.row]!;
      // The far wall follows the last column and the last row the frame spans.
      const grow = { x: xs[now.col + now.cols - 1]! - xs[was.col + was.cols - 1]! - dx, y: rows[now.row + now.rows - 1]! - ys[was.row + was.rows - 1]! - dy };
      return {
        ...frame,
        rect: { x: frame.rect.x + dx, y: frame.rect.y + dy, width: frame.rect.width + grow.x, height: frame.rect.height + grow.y },
        ...(frame.title === undefined ? {} : { title: { ...frame.title, x: frame.title.x + dx, y: frame.title.y + dy } }),
      };
    });
    return { moved: true, boxes, frames: moved, barriers: barriers.map((_, index) => moved[tabOf[index]!]!.title!), cells: order.cells, groups: order.groups };
  };
  /**
   * The row lines of `placement` (on the lines of the grid) closed up: every gap keeps the
   * margins of the frames that end or start in it, a head run on each side and a spacing between
   * the levels the routes hold in it. What is left over is given back in equal shares, down to
   * the height that makes the painted sheet 16:9. The gap under a row that holds a `captioned`
   * card gives nothing back: the host paints the caption there.
   */
  const compact = (placement: ArchimateSheetPlacement, routes: ReadonlyMap<string, readonly Vec2[]>, spacing: number, slack: number, captioned: ReadonlySet<string>): { readonly lines: readonly number[]; readonly removed: number } | undefined => {
    if (ys.length < 2) return undefined;
    const captionRows = new Set<number>();
    for (const id of captioned) captionRows.add(placement.cells.get(id)!.row);
    const painted = [...placement.boxes.values(), ...placement.frames.map((frame) => frame.rect)];
    const paintedWidth = Math.max(...painted.map((rect) => rect.x + rect.width)) - Math.min(...painted.map((rect) => rect.x));
    const paintedHeight = Math.max(...painted.map((rect) => rect.y + rect.height)) - Math.min(...painted.map((rect) => rect.y));
    const target = paintedWidth / ASPECT_16_9_TARGET;
    if (paintedHeight <= target * (1 + ASPECT_16_9_TOLERANCE)) return undefined;
    const spare: number[] = [];
    for (let row = 0; row + 1 < ys.length; row += 1) {
      if (captionRows.has(row)) {
        spare.push(0);
        continue;
      }
      const above = ys[row]! + height, below = ys[row + 1]!;
      let under = 0, over = 0;
      for (const frame of placement.frames) {
        const top = frame.rect.y, bottom = frame.rect.y + frame.rect.height;
        if (bottom > above - EPS && bottom < below + EPS) under = Math.max(under, bottom - above);
        if (top > above - EPS && top < below + EPS) over = Math.max(over, below - top);
      }
      // The corridor: between the walls when frames end and start in the gap, between the cards otherwise.
      const lo = above + under, hi = below - over;
      const levels = new Set<number>();
      for (const points of routes.values()) for (let k = 1; k < points.length; k += 1) {
        const a = points[k - 1]!, b = points[k]!;
        if (Math.abs(a.y - b.y) <= EPS && Math.abs(a.x - b.x) > EPS && a.y > lo + EPS && a.y < hi - EPS) levels.add(Math.round(a.y * 100));
      }
      // A level keeps a head run from a card, the wall clearance from a frame, a spacing from the next level.
      const edge = (wall: number): number => (wall > 0 ? SHEET_WALL_CLEARANCE : SHEET_HEAD_RUN);
      const corridor = Math.max(
        (under > 0 || over > 0 ? SHEET_FRAME_GAP_FLOOR : SHEET_ROW_GAP_FLOOR) * spacing,
        edge(under) + edge(over) + Math.max(0, levels.size - 1) * spacing,
      );
      const held = under + over + corridor + slack;
      spare.push(Math.max(0, below - above - held));
    }
    const total = spare.reduce((sum, value) => sum + value, 0);
    if (total < 1) return undefined;
    const share = Math.min(1, (paintedHeight - target) / total);
    const lines = [ys[0]!];
    let removed = 0;
    for (let row = 0; row + 1 < ys.length; row += 1) {
      removed += Math.floor(share * spare[row]!);
      lines.push(ys[row + 1]! - removed);
    }
    return removed < 1 ? undefined : { lines, removed };
  };
  return { cells, groups, place, compact };
}

/**
 * The cells of a sheet ordered by the channel demand of its relations, for a host that places
 * its cards by cell: see `orderSheetCells`. `routeArchimateSheet` does it on the boxes of a placed
 * sheet with `arrange`, and checks the order against the routes it gives.
 */
export function orderArchimateSheet(input: SheetOrderInput): SheetOrder {
  return orderSheetCells(input);
}

function routePlacedSheet(input: ArchimateSheetRouteInput): ArchimateSheetRoutes {
  const spacing = input.spacing !== undefined && input.spacing > 0 ? input.spacing : DEFAULT_ROUTE_SPACING;
  const clearance = DEFAULT_ROUTE_BORDER_CLEARANCE;
  const tracked = input.trays !== false;
  const entity = (id: string) => id as unknown as EntityRef;
  const ids = [...input.boxes.keys()].sort();
  const rects = new Map<EntityRef, Rect>(ids.map((id) => [entity(id), input.boxes.get(id)!]));
  const nodes = new Map<EntityRef, LayoutNode>(ids.map((id) => [entity(id), { id: entity(id), kind: "node", label: "", parent: undefined, children: [], depth: 0 }]));
  const relations = input.relations
    .filter((relation) => input.boxes.has(relation.source) && input.boxes.has(relation.target))
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const graph: LayoutGraph = {
    nodes,
    roots: ids.map(entity),
    edges: relations.map((relation) => ({
      id: relation.id as unknown as RelationRef,
      source: { entity: entity(relation.source) },
      target: { entity: entity(relation.target) },
    })),
  };
  const frames = input.frames ?? [];
  const sameRect = (left: Rect, right: Rect): boolean => left.x === right.x && left.y === right.y && left.width === right.width && left.height === right.height;
  const barriers: Rect[] = [...(input.barriers ?? [])];
  for (const frame of frames) {
    if (frame.title !== undefined && !barriers.some((barrier) => sameRect(barrier, frame.title!))) barriers.push(frame.title);
  }
  // A frame is crossed, never followed: its four walls and its complete title band are closed to travel.
  const closed: NoTravelStrips = {
    horizontal: frames.flatMap((frame) => [
      { x: frame.rect.x, y: frame.rect.y, width: frame.rect.width, height: Math.max(0, frame.titleBand ?? frame.title?.height ?? 0) },
      { x: frame.rect.x, y: frame.rect.y + frame.rect.height, width: frame.rect.width, height: 0 },
    ]),
    vertical: frames.flatMap((frame) => [
      { x: frame.rect.x, y: frame.rect.y, width: 0, height: frame.rect.height },
      { x: frame.rect.x + frame.rect.width, y: frame.rect.y, width: 0, height: frame.rect.height },
    ]),
  };
  const bandOverlaps: (readonly [number, number])[] = [];
  for (let first = 0; first < frames.length; first += 1) for (let second = first + 1; second < frames.length; second += 1) {
    const a = frames[first]!.rect, b = frames[second]!.rect;
    const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    if (overlapX <= 1e-6 || overlapY <= 1e-6) continue;
    const holds = (outer: Rect, inner: Rect): boolean =>
      inner.x >= outer.x - 1e-6 && inner.y >= outer.y - 1e-6 && inner.x + inner.width <= outer.x + outer.width + 1e-6 && inner.y + inner.height <= outer.y + outer.height + 1e-6;
    if (!holds(a, b) && !holds(b, a)) bandOverlaps.push([first, second]);
  }
  // The box of the sheet: what a route stays inside.
  const all = [...rects.values(), ...frames.map((frame) => frame.rect)];
  const envelope: Rect | undefined = input.bounds ?? (all.length === 0 ? undefined : (() => {
    /** Smallest gap between two consecutive ranks of cards on one axis: the margin a grid keeps round itself. */
    const smallestGap = (extents: [number, number][]): number => {
      extents.sort((left, right) => left[0] - right[0] || left[1] - right[1]);
      let reach = extents[0]![1];
      let smallest = Number.POSITIVE_INFINITY;
      for (const [lo, hi] of extents) {
        if (lo > reach + 1e-6) smallest = Math.min(smallest, lo - reach);
        reach = Math.max(reach, hi);
      }
      return Number.isFinite(smallest) ? smallest : clearance + spacing;
    };
    const marginX = rects.size === 0 ? 0 : smallestGap([...rects.values()].map((rect) => [rect.x, rect.x + rect.width]));
    const marginY = rects.size === 0 ? 0 : smallestGap([...rects.values()].map((rect) => [rect.y, rect.y + rect.height]));
    // The margin is kept round the cards; a frame that reaches further still lies inside.
    const grown = [...[...rects.values()].map((rect) => ({ x: rect.x - marginX, y: rect.y - marginY, width: rect.width + 2 * marginX, height: rect.height + 2 * marginY })), ...frames.map((frame) => frame.rect)];
    const x = Math.min(...grown.map((rect) => rect.x)), y = Math.min(...grown.map((rect) => rect.y));
    return { x, y, width: Math.max(...grown.map((rect) => rect.x + rect.width)) - x, height: Math.max(...grown.map((rect) => rect.y + rect.height)) - y };
  })());
  /** True when the straight run out of `side` ends outside the sheet. */
  const outward = (rect: Rect, side: PortSide): boolean => {
    if (envelope === undefined) return false;
    const reach = SHEET_HEAD_RUN + SHEET_WALL_CLEARANCE;
    if (side === "north") return rect.y - reach < envelope.y - 1e-6;
    if (side === "south") return rect.y + rect.height + reach > envelope.y + envelope.height + 1e-6;
    if (side === "west") return rect.x - reach < envelope.x - 1e-6;
    return rect.x + rect.width + reach > envelope.x + envelope.width + 1e-6;
  };

  // ---- semantic fans: formed before any port is allocated ----------------------------------
  const pairCount = new Map<string, number>();
  for (const relation of relations) {
    const key = [relation.source, relation.target].sort().join("|");
    pairCount.set(key, (pairCount.get(key) ?? 0) + 1);
  }
  const fanMembers = new Map<string, ArchimateSheetRelation[]>();
  if (tracked) {
    for (const relation of relations) {
      const end = relation.type === undefined ? undefined : SHEET_FAN_END[relation.type];
      if (end === undefined || relation.source === relation.target) continue;
      if ((pairCount.get([relation.source, relation.target].sort().join("|")) ?? 0) > 1) continue;
      const key = `${relation.type!}|${relation[end]}|${relation.style ?? ""}`;
      (fanMembers.get(key) ?? fanMembers.set(key, []).get(key)!).push(relation);
    }
  }
  const fanEnds = new Map<RelationRef, FanEnd>();
  for (const [key, members] of fanMembers) {
    if (members.length < 2) continue;
    for (const member of members) fanEnds.set(member.id as unknown as RelationRef, { key, end: SHEET_FAN_END[member.type!]! });
  }

  // ---- sides: the fewest turns, on sides that still have room -------------------------------
  const cards = [...rects.values()];
  const sideCapacity = (rect: Rect, side: PortSide): number => {
    const length = side === "east" || side === "west" ? rect.height : rect.width;
    return Math.max(1, Math.floor(Math.max(0, length - 2 * Math.min(Math.ceil(spacing / Math.SQRT2), length / 2)) / spacing) + 1);
  };
  const chosen = new Map<RelationRef, Sides>();
  if (tracked) {
    const load = new Map<string, number>();
    const loadOf = (id: EntityRef, side: PortSide): number => (load.get(`${id}|${side}`) ?? 0) / sideCapacity(rects.get(id)!, side);
    const taken = new Set<string>();
    const take = (id: EntityRef, side: PortSide, slot: string): void => {
      if (taken.has(`${id}|${side}|${slot}`)) return;
      taken.add(`${id}|${side}|${slot}`);
      load.set(`${id}|${side}`, (load.get(`${id}|${side}`) ?? 0) + 1);
    };
    /** True when a card other than the two ends reaches into `region`. */
    const occupied = (region: Rect, a: Rect, b: Rect): boolean => cards.some((card) => card !== a && card !== b
      && Math.min(card.x + card.width, region.x + region.width) - Math.max(card.x, region.x) > 1e-6
      && Math.min(card.y + card.height, region.y + region.height) - Math.max(card.y, region.y) > 1e-6);
    for (const edge of graph.edges) {
      const source = edge.source.entity, target = edge.target.entity;
      if (source === target) continue;
      const a = rects.get(source)!, b = rects.get(target)!;
      const below = b.y >= a.y + a.height - 1e-6, above = a.y >= b.y + b.height - 1e-6;
      const right = b.x >= a.x + a.width - 1e-6, left = a.x >= b.x + b.width - 1e-6;
      const apartY = below || above, apartX = right || left;
      const spanX = { x: Math.min(a.x, b.x), width: Math.max(a.x + a.width, b.x + b.width) - Math.min(a.x, b.x) };
      const spanY = { y: Math.min(a.y, b.y), height: Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y) };
      const rowGap: Rect = below ? { ...spanX, y: a.y + a.height, height: b.y - a.y - a.height } : { ...spanX, y: b.y + b.height, height: a.y - b.y - b.height };
      const columnGap: Rect = right ? { ...spanY, x: a.x + a.width, width: b.x - a.x - a.width } : { ...spanY, x: b.x + b.width, width: a.x - b.x - b.width };
      const vertical: Sides = { source: below ? "south" : "north", target: below ? "north" : "south" };
      const horizontal: Sides = { source: right ? "east" : "west", target: right ? "west" : "east" };
      const fan = fanEnds.get(edge.id);
      const cost = (sides: Sides): number => loadOf(source, sides.source) + loadOf(target, sides.target)
        + (outward(a, sides.source) ? 1000 : 0) + (outward(b, sides.target) ? 1000 : 0);
      const best = (options: readonly Sides[]): Sides => options.reduce((kept, option) => (cost(option) < cost(kept) - 1e-9 ? option : kept));
      /** True when no card lies beyond `side` of both ends: a bracket there crosses nothing. */
      const outermost = (side: PortSide): boolean => !cards.some((card) => card !== a && card !== b && (
        side === "west" ? card.x + card.width <= Math.min(a.x, b.x) + 1e-6
          : side === "east" ? card.x >= Math.max(a.x + a.width, b.x + b.width) - 1e-6
            : side === "north" ? card.y + card.height <= Math.min(a.y, b.y) + 1e-6
              : card.y >= Math.max(a.y + a.height, b.y + b.height) - 1e-6));
      const bracket = (first: PortSide, second: PortSide): Sides => {
        const options: Sides[] = [{ source: first, target: first, turn: true }, { source: second, target: second, turn: true }];
        const free = options.filter((option) => outermost(option.source) && !outward(a, option.source) && !outward(b, option.target));
        return best(free.length > 0 ? free : options);
      };
      let sides: Sides | undefined;
      if (apartY && !occupied(rowGap, a, b)) sides = vertical;
      else if (apartX && !occupied(columnGap, a, b)) sides = horizontal;
      else if (apartY && !apartX) {
        // One column, a card between them: both ends leave on one same side and the route turns back.
        sides = bracket("east", "west");
      } else if (apartX && !apartY) {
        sides = bracket("south", "north");
      } else if (apartX && apartY) {
        // Far apart on both axes: a vertical side at one end and a horizontal one at the other save
        // a turn and a whole tray. A fan keeps its hub on the vertical side, where its head is.
        const hubFirst: Sides = { source: vertical.source, target: horizontal.target };
        const hubLast: Sides = { source: horizontal.source, target: vertical.target };
        sides = fan === undefined ? best([hubFirst, hubLast]) : fan.end === "source" ? hubFirst : hubLast;
      }
      if (sides === undefined) continue;
      chosen.set(edge.id, sides);
      take(source, sides.source, fan?.end === "source" ? `fan:${fan.key}` : String(edge.id));
      take(target, sides.target, fan?.end === "target" ? `fan:${fan.key}` : String(edge.id));
    }
  }

  const dock = (sideOverrides: ReadonlyMap<RelationRef, Sides>) => dockEdges({
    graph, rects, direction: "top-to-bottom",
    metrics: { ...DEFAULT_LAYOUT_METRICS, slotSpacing: spacing },
    labelSizes: new Map(), fixed: true, cornerInset: Math.ceil(spacing / Math.SQRT2),
    ...(sideOverrides.size === 0 ? {} : { sideOverrides }),
    ...(tracked ? {
      fans: fanEnds,
      spill: { avoid: (id: EntityRef, side: PortSide) => outward(rects.get(id)!, side) },
      headHalfWidth: (id: RelationRef, role: "source" | "target") => headHalf.get(id)?.[role] ?? 0,
    } : {}),
  });
  const headHalf = new Map<RelationRef, { readonly source: number; readonly target: number }>();
  for (const relation of relations) {
    if (relation.type !== undefined) headHalf.set(relation.id as unknown as RelationRef, archimateRelationHeadHalfWidths(relation.type));
  }
  let docked = dock(chosen);
  if (barriers.length > 0) {
    const pad = clearance;
    /** True when the straight run a head needs out of `end` enters a barrier or its clearance. */
    const blocked = (end: Dock): boolean => {
      const tip = { x: end.point.x + end.exit.x * SHEET_HEAD_RUN, y: end.point.y + end.exit.y * SHEET_HEAD_RUN };
      const left = Math.min(end.point.x, tip.x), right = Math.max(end.point.x, tip.x);
      const top = Math.min(end.point.y, tip.y), bottom = Math.max(end.point.y, tip.y);
      return barriers.some((barrier) => left < barrier.x + barrier.width + pad && right > barrier.x - pad && top < barrier.y + barrier.height + pad && bottom > barrier.y - pad);
    };
    /** The side of `self` that faces `other` across the blocked `side`. */
    const across = (side: PortSide, self: Rect, other: Rect): PortSide =>
      side === "north" || side === "south"
        ? (other.x + other.width / 2 >= self.x + self.width / 2 ? "east" : "west")
        : (other.y + other.height / 2 >= self.y + self.height / 2 ? "south" : "north");
    const overrides = new Map<RelationRef, Sides>(chosen);
    // The ends that leave a side give their ports back, and the ends that stay are spread again
    // about its centre: one of them can land under the tab in its turn. Checked until none does;
    // an end that left a side never goes back to it.
    const abandoned = new Set<string>();
    for (let round = 0; round < SHEET_BARRIER_ROUNDS; round += 1) {
      let moved = false;
      for (const edge of graph.edges) {
        if (edge.source.entity === edge.target.entity) continue;
        const ends = docked.docks.get(edge.id)!;
        const sourceRect = rects.get(edge.source.entity)!, targetRect = rects.get(edge.target.entity)!;
        let source = blocked(ends.source) ? across(ends.source.side, sourceRect, targetRect) : ends.source.side;
        let target = blocked(ends.target) ? across(ends.target.side, targetRect, sourceRect) : ends.target.side;
        // Never trade a blocked side for one that faces the outside of the sheet.
        if (tracked && source !== ends.source.side && outward(sourceRect, source)) source = OPPOSITE[source];
        if (tracked && target !== ends.target.side && outward(targetRect, target)) target = OPPOSITE[target];
        if (abandoned.has(`${edge.id}|source|${source}`)) source = ends.source.side;
        if (abandoned.has(`${edge.id}|target|${target}`)) target = ends.target.side;
        if (source !== ends.source.side || target !== ends.target.side) {
          if (source !== ends.source.side) abandoned.add(`${edge.id}|source|${ends.source.side}`);
          if (target !== ends.target.side) abandoned.add(`${edge.id}|target|${ends.target.side}`);
          overrides.set(edge.id, { source, target });
          moved = true;
        }
      }
      if (!moved) break;
      docked = dock(overrides);
    }
  }
  const requestOf = (edge: LayoutGraph["edges"][number], held: boolean): RouteRequest => {
    const docks = docked.docks.get(edge.id)!;
    const fan = fanEnds.get(edge.id);
    return {
      id: edge.id,
      pairKey: [edge.source.entity, edge.target.entity].sort().join("|"),
      start: docks.source.point, startExit: docks.source.exit, startStubLength: SHEET_HEAD_RUN,
      end: docks.target.point, endExit: docks.target.exit, endStubLength: SHEET_HEAD_RUN,
      passable: new Set<EntityRef>(),
      ...(fan === undefined ? {} : { fan: fan.key }),
      ...(held && envelope !== undefined ? { envelope } : {}),
    };
  };
  const crowded = docked.fixedOverflows.map((overflow) => ({ card: overflow.entity as unknown as string, side: overflow.side, required: overflow.required, fitted: overflow.fitted }));
  const fans: ArchimateSheetFan[] = [...fanMembers.entries()]
    .filter(([, members]) => members.length >= 2)
    .map(([, members]) => ({ hub: members[0]![SHEET_FAN_END[members[0]!.type!]!], type: members[0]!.type!, relations: members.map((member) => member.id).sort() }))
    .sort((left, right) => (left.relations[0]! < right.relations[0]! ? -1 : 1));
  const asStrings = (list: readonly RelationRef[]): string[] => list.map((id) => id as unknown as string);

  if (!tracked) {
    const routed = routeEdges({
      rects, requests: graph.edges.map((edge) => requestOf(edge, false)), clearance, routeSpacing: spacing,
      ...(barriers.length === 0 ? {} : { barriers }),
      avoidFallbackInteriors: true,
    });
    return {
      routes: new Map([...routed.routes].map(([id, points]) => [id as unknown as string, points])),
      obstructed: asStrings(routed.obstructed), crowded, escaped: [], fans, bandOverlaps, demands: [], growth: { columnGap: 0, rowGap: 0 },
    };
  }

  const shared = {
    rects, clearance, avoidFallbackInteriors: true,
    ...(barriers.length === 0 ? {} : { barriers, barrierClearance: SHEET_WALL_CLEARANCE }),
    ...(frames.length === 0 ? {} : { noTravel: closed, noTravelClearance: SHEET_WALL_CLEARANCE }),
  };
  const trays = discoverTrays({
    obstacles: cards, clearance, closed, closedClearance: SHEET_WALL_CLEARANCE, solid: barriers, solidClearance: SHEET_WALL_CLEARANCE,
    ...(envelope === undefined ? {} : { bounds: envelope }),
  });
  /**
   * One pass: the turns of every relation, the tracks the trays give them, then the routes on
   * those tracks. The turns come from a first search that owns no track yet: the fewest turns,
   * a relation leaving a full gap for a free one when the way round is worth it
   * (`SHEET_CROWDING_RUN`), never refused a gap for want of room — the trays say what room is
   * missing. `released` relations may leave the sheet.
   */
  const pass = (released: ReadonlySet<RelationRef>) => {
    const requests = graph.edges.map((edge) => requestOf(edge, !released.has(edge.id)));
    const coarse = routeEdges({ ...shared, requests, routeSpacing: spacing, crowding: SHEET_CROWDING_RUN * spacing });
    const blockedCoarse = new Set(coarse.obstructed);
    const allocation = allocateTrays({
      trays, spacing,
      routes: requests.filter((request) => !blockedCoarse.has(request.id)).map((request) => {
        const fan = fanEnds.get(request.id);
        return {
          id: request.id, points: coarse.routes.get(request.id)!, startStub: SHEET_HEAD_RUN, endStub: SHEET_HEAD_RUN,
          ...(fan === undefined ? {} : { fan: { key: fan.key, end: fan.end } }),
        };
      }),
    });
    const gated = requests.map((request): RouteRequest => {
      const gates: readonly RouteGate[] | undefined = allocation.gates.get(request.id);
      return gates === undefined ? request : { ...request, gates };
    });
    const routed = routeEdges({ ...shared, requests: gated, routeSpacing: spacing });
    return { allocation, routed };
  };
  let outcome = pass(new Set());
  if (outcome.routed.obstructed.length > 0 && envelope !== undefined) {
    // A relation with no route inside the sheet is tried once more round the outside, before the elbow is kept.
    const retry = pass(new Set(outcome.routed.obstructed));
    if (retry.routed.obstructed.length < outcome.routed.obstructed.length) outcome = retry;
  }
  const demands = outcome.allocation.demands;
  const escaped: string[] = [];
  if (envelope !== undefined) {
    for (const [id, points] of outcome.routed.routes) {
      if (points.some((point) => point.x < envelope.x - 1e-6 || point.x > envelope.x + envelope.width + 1e-6 || point.y < envelope.y - 1e-6 || point.y > envelope.y + envelope.height + 1e-6)) {
        escaped.push(id as unknown as string);
      }
    }
  }
  return {
    routes: new Map([...outcome.routed.routes].map(([id, points]) => [id as unknown as string, points])),
    obstructed: asStrings(outcome.routed.obstructed), crowded, escaped: escaped.sort(), fans, bandOverlaps,
    demands: [...demands].sort((left, right) => (right.required - right.gap) - (left.required - left.gap) || (left.tray < right.tray ? -1 : 1)),
    growth: {
      columnGap: Math.max(0, ...demands.filter((demand) => !demand.horizontal).map((demand) => demand.required - demand.gap)),
      rowGap: Math.max(0, ...demands.filter((demand) => demand.horizontal).map((demand) => demand.required - demand.gap)),
    },
  };
}

// ---- frames of a placed sheet -------------------------------------------------------------

/** A group of cards the host frames: a grouping, a layer band. */
export interface ArchimateSheetGroup {
  readonly id: string;
  /** Ids of its cards (keys of `boxes`) and of the groups nested in it. */
  readonly members: readonly string[];
  /** Size of the title tab the host paints at the top-left corner of the frame. */
  readonly tab?: { readonly width: number; readonly height: number };
}

export interface ArchimateSheetFramesInput {
  /** The boxes of the placed cards, by id, in world units. */
  readonly boxes: ReadonlyMap<string, Rect>;
  readonly groups: readonly ArchimateSheetGroup[];
  /** Room between the cards and the side walls of their frame (14 when absent). */
  readonly padding?: number;
  /** Room between the lowest card and the bottom wall (`padding` when absent). */
  readonly bottom?: number;
  /** Room between the title band and the first card: the straight run of a relation head (24 when absent). */
  readonly headRoom?: number;
  /** Free room two frames side by side or one above the other keep between them: one track and its clearances (40 when absent). */
  readonly corridor?: number;
}

export interface ArchimateSheetFrames {
  /** One frame per group that holds a placed card, by group id: the `frames` of `routeArchimateSheet`. */
  readonly frames: ReadonlyMap<string, ArchimateSheetFrame>;
  /** Pairs of groups, neither inside the other, whose frames overlap or stand closer than `corridor`. */
  readonly tight: readonly (readonly [string, string])[];
  /** What the column gap and the row gap of the host grid lack for every such pair to stand `corridor` apart. */
  readonly growth: { readonly columnGap: number; readonly rowGap: number };
}

/**
 * Measures the frames of a placed sheet from the inside out: a frame is the box of its cards and
 * of the frames nested in it, the padding round them, the room of a relation head over the first
 * card, and the complete title band on top — never a size read off the grid, which is how the
 * band of one layer came to overlap the next one. Two frames side by side or one above the other
 * keep a corridor between them; where the placement leaves less, the pair is reported with what
 * the gaps of the grid have to gain.
 *
 * The result does not depend on the order of `groups` or of their members.
 */
export function measureArchimateSheetFrames(input: ArchimateSheetFramesInput): ArchimateSheetFrames {
  const padding = Math.max(0, input.padding ?? 14);
  const bottom = Math.max(0, input.bottom ?? padding);
  const headRoom = Math.max(0, input.headRoom ?? SHEET_HEAD_RUN);
  const corridor = Math.max(0, input.corridor ?? 2 * SHEET_WALL_CLEARANCE + 24);
  const groups = new Map<string, ArchimateSheetGroup>();
  for (const group of [...input.groups].sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))) {
    if (!groups.has(group.id)) groups.set(group.id, group);
  }
  const union = (rects: readonly Rect[]): Rect | undefined => {
    if (rects.length === 0) return undefined;
    const x = Math.min(...rects.map((rect) => rect.x)), y = Math.min(...rects.map((rect) => rect.y));
    return { x, y, width: Math.max(...rects.map((rect) => rect.x + rect.width)) - x, height: Math.max(...rects.map((rect) => rect.y + rect.height)) - y };
  };
  // Bottom-up: a group is measured once its nested groups are. A group met again on its own
  // path (a cycle in the host data) counts as absent there.
  const measured = new Map<string, { readonly frame: ArchimateSheetFrame; readonly content: Rect; readonly inside: ReadonlySet<string> } | undefined>();
  const open = new Set<string>();
  const measure = (id: string): { readonly frame: ArchimateSheetFrame; readonly content: Rect; readonly inside: ReadonlySet<string> } | undefined => {
    if (measured.has(id)) return measured.get(id);
    if (open.has(id)) return undefined;
    open.add(id);
    const group = groups.get(id)!;
    const parts: Rect[] = [];
    const inside = new Set<string>();
    for (const member of group.members) {
      const nested = member !== id && groups.has(member) ? measure(member) : undefined;
      if (nested !== undefined) {
        parts.push(nested.frame.rect);
        inside.add(member);
        for (const deeper of nested.inside) inside.add(deeper);
        continue;
      }
      const box = input.boxes.get(member);
      if (box !== undefined) parts.push(box);
    }
    open.delete(id);
    const content = union(parts);
    const tabHeight = Math.max(0, group.tab?.height ?? 0);
    const tabWidth = Math.max(0, group.tab?.width ?? 0);
    const result = content === undefined ? undefined : (() => {
      const rect: Rect = {
        x: content.x - padding,
        y: content.y - headRoom - tabHeight,
        width: Math.max(content.width + 2 * padding, tabWidth),
        height: content.height + headRoom + tabHeight + bottom,
      };
      const frame: ArchimateSheetFrame = tabHeight > 0 && tabWidth > 0
        ? { rect, title: { x: rect.x, y: rect.y, width: Math.min(tabWidth, rect.width), height: tabHeight }, titleBand: tabHeight }
        : { rect };
      return { frame, content, inside };
    })();
    measured.set(id, result);
    return result;
  };
  const frames = new Map<string, ArchimateSheetFrame>();
  for (const id of groups.keys()) {
    const result = measure(id);
    if (result !== undefined) frames.set(id, result.frame);
  }
  const tight: (readonly [string, string])[] = [];
  let columnGap = 0, rowGap = 0;
  const ids = [...frames.keys()];
  for (let first = 0; first < ids.length; first += 1) for (let second = first + 1; second < ids.length; second += 1) {
    const a = measured.get(ids[first]!)!, b = measured.get(ids[second]!)!;
    if (a.inside.has(ids[second]!) || b.inside.has(ids[first]!)) continue;
    // Distance between the two frames along each axis (negative: they overlap there), and
    // whether their cards are apart on that axis — the only axis a wider gap can open.
    const apartX = Math.max(b.frame.rect.x - (a.frame.rect.x + a.frame.rect.width), a.frame.rect.x - (b.frame.rect.x + b.frame.rect.width));
    const apartY = Math.max(b.frame.rect.y - (a.frame.rect.y + a.frame.rect.height), a.frame.rect.y - (b.frame.rect.y + b.frame.rect.height));
    if (apartX >= corridor - 1e-6 || apartY >= corridor - 1e-6) continue;
    tight.push([ids[first]!, ids[second]!]);
    const cardsApartX = b.content.x >= a.content.x + a.content.width - 1e-6 || a.content.x >= b.content.x + b.content.width - 1e-6;
    const cardsApartY = b.content.y >= a.content.y + a.content.height - 1e-6 || a.content.y >= b.content.y + b.content.height - 1e-6;
    const lackX = corridor - apartX, lackY = corridor - apartY;
    if (cardsApartX && cardsApartY) {
      if (lackX <= lackY) columnGap = Math.max(columnGap, lackX);
      else rowGap = Math.max(rowGap, lackY);
    } else if (cardsApartY) rowGap = Math.max(rowGap, lackY);
    else if (cardsApartX) columnGap = Math.max(columnGap, lackX);
  }
  const whole = (lack: number): number => (lack > 1e-6 ? Math.ceil(lack - 1e-6) : 0);
  return { frames, tight, growth: { columnGap: whole(columnGap), rowGap: whole(rowGap) } };
}
