// The shared model. Plain data only: a host can serialise it, a worker can build it.

/** Identifies an authored waypoint while its route is laid out for painting. */
export const authoredBend = Symbol("authoredBend");
export interface Vec { readonly x: number; readonly y: number; readonly [authoredBend]?: number }
export interface Size { readonly width: number; readonly height: number }
export interface Rect extends Size { readonly x: number; readonly y: number }
export type Side = "top" | "left";

/** The marker slot of a card. ArchiMate markers use canonical element type IDs. */
export type Marker =
  | { readonly kind: "icon"; readonly name: string }
  | { readonly kind: "archimate"; readonly name: string }
  | { readonly kind: "avatar"; readonly initials: string }
  | { readonly kind: "number"; readonly value: string };

/** One element. `type` is a fact of the document: neither the notation nor the layout changes it. */
export interface Card {
  readonly id: string;
  readonly type: string;
  readonly lockReason?: BpmnLockReason;
  readonly kicker?: string | undefined;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly body?: string | undefined;
  readonly detail?: string | undefined;
  readonly footer?: string | undefined;
  readonly marker?: Marker | undefined;
  readonly tone?: string | undefined;
  readonly proposed?: boolean | undefined;
  /** A card with children is a container. Nothing else distinguishes the two. */
  readonly container?: boolean | undefined;
  readonly parent?: string | undefined;
  /** Facts a layout may read: stage, position in the flow, dates, category. Never coordinates. */
  readonly rank?: number | undefined;
  readonly order?: number | undefined;
  readonly row?: string | undefined;
  readonly start?: number | undefined;
  readonly end?: number | undefined;
  readonly when?: string | undefined;
  /** Host of an attached component (BPMN application box). It moves with it and is never routed to. */
  readonly attach?: string | undefined;
  readonly rows?: readonly CardRow[] | undefined;
  /** Notation-specific author values: BPMN colours, engine pins (anatomy, depth, tone paint). */
  readonly pins?: Readonly<Record<string, unknown>> | undefined;
  /** World rectangle of a retained occurrence. A fold never rewrites it. */
  readonly authored?: Rect;
  /** Explicit position in a computed layout. */
  readonly manual?: Rect;
  /** Projection-only meeting point of a repeated-role association. */
  readonly junctionFor?: string;
}
export interface CardRow { readonly key?: string; readonly name: string; readonly type?: string; readonly section?: string }

export interface Link {
  readonly lockReason?: BpmnLockReason;
  readonly messageOrder?: number;
  readonly colour?: string | undefined;
  /** Cardinalities of an entity relationship. */
  readonly ends?: readonly [string, string] | undefined;
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly type: string;
  readonly label?: string | undefined;
  readonly emphasis?: boolean | undefined;
  readonly proposed?: boolean | undefined;
  /** Class relations keep their classifier semantics in every notation. */
  readonly classRelation?: true;
  /** UML association ownership can be declared on either endpoint. */
  readonly classEnds?: readonly [HeadKind, HeadKind];
  readonly authored?: {
    readonly originals: readonly string[];
    readonly fromPort?: import("@sentropic/diagram-core").PortOccurrence | undefined;
    readonly toPort?: import("@sentropic/diagram-core").PortOccurrence | undefined;
    readonly bends?: readonly Vec[] | undefined;
    readonly labelBounds?: Rect | undefined;
    readonly member?: number;
    readonly relation?: import("@sentropic/diagram-core").Relation;
  };
}

export type BpmnLockReason = "unsupported" | "unresolved" | "drawing-only" | "incomplete";

/** A named span of the content: phase of a process (ranks), phase of an exchange (messages). */
export interface Phase { readonly label: string; readonly from: number; readonly to: number }
/** Unit of `start` and `end`: minutes of a day from `base`, or milliseconds. */
export interface TimeAxis { readonly unit: "clock" | "ms"; readonly base: number; /** First and last date of the whole content, written by the layout before folding. */ readonly first?: number; readonly last?: number }
/** One entry of a legend: a tone of the content, or a colour of the notation. */
export interface LegendItem { readonly label: string; readonly tone?: string | undefined; readonly line?: "solid" | "dashed" | undefined; readonly fill?: string | undefined; readonly stroke?: string | undefined }
export interface Graph {
  readonly cards: readonly Card[]; readonly links: readonly Link[]; readonly phases?: readonly Phase[] | undefined; readonly axis?: TimeAxis | undefined;
  /** Names of the tones and lines used by the author. A layout may show them. */
  readonly legend?: readonly LegendItem[] | undefined;
}
export interface Insets { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }
/** Room an open container keeps around its cards. `least`: the shortest side that shows its whole header, a width when
 *  the header is on top, a height when it is at the left. A layout never guesses the length of a text. */
export interface Frame extends Insets { readonly least: number }
/** `elastic`: the layout may stretch the card in width (a closed BPMN pool). */
export interface CardSize extends Size {
  readonly elastic?: boolean | undefined;
  /** Host whose lower edge carries this symbol in an automatic flow. */
  readonly boundary?: string;
}
/** A title drawn next to its shape (event, gateway, junction, data): the layout keeps room for it. */
export interface Outside extends Size { readonly lines: readonly string[]; readonly size: number; readonly line: number; readonly weight: number; readonly ink: string; /** The same title on more lines, for a crowded place. */ readonly narrow?: Outside | undefined }

// ---- what a notation returns ---------------------------------------------------------------

export type Attrs = Readonly<Record<string, string | number | undefined>>;
export interface Shape { readonly tag: "svg" | "title" | "style" | "defs" | "mask" | "linearGradient" | "stop" | "rect" | "path" | "circle" | "ellipse" | "polygon" | "polyline" | "line" | "g" | "text"; readonly attrs: Attrs; readonly children?: readonly Shape[]; readonly content?: string }
export interface TextLine {
  readonly slot: "kicker" | "title" | "subtitle" | "body" | "detail" | "footer" | "row" | "marker";
  readonly text: string; readonly x: number; readonly y: number; readonly size: number; readonly fill: string;
  readonly weight?: number | undefined; readonly anchor?: "start" | "middle" | "end" | undefined;
  readonly spacing?: string | undefined; readonly upper?: boolean | undefined; readonly opacity?: number | undefined; readonly rotate?: number | undefined; readonly shift?: Vec | undefined;
}
export interface Square { readonly x: number; readonly y: number; readonly size: number }
export interface Toggle { readonly collapsed: boolean; readonly label: string }

export interface CardPlan extends Size {
  /** Ordered: the silhouette first, ornaments after. */
  readonly shapes: readonly Shape[];
  readonly glyph?: Shape | undefined;
  readonly text: readonly TextLine[];
  readonly rules: readonly Shape[];
  /** Absent on a leaf, by construction. `marker` is the BPMN [+] / [−]. */
  readonly toggle?: (Square & { readonly kind: "button" | "marker"; readonly ink?: string }) | undefined;
  /** Where a link stops: the outline of `dock`, a box inside the card (the whole card when absent). */
  readonly outline: "rect" | "ellipse" | "diamond";
  readonly dock?: Rect | undefined;
  readonly gradients?: readonly { readonly id: string; readonly from: string; readonly to: string }[] | undefined;
  readonly font?: string | undefined;
  /** atlas keeps its drawing inside the box; an ArchiMate outline straddles it. */
  readonly clip?: boolean | undefined;
}

export interface PlanContext {
  /** Side the layout gave to the header of open containers. */
  readonly headerSide: Side;
  readonly toggle?: Toggle | undefined;
  readonly phone?: true | undefined;
}

export type HeadKind = `erd:${string}` | "arrow" | "arrow-notched" | "arrow-open" | "arrow-hollow" | "circle-hollow" | "diamond-hollow" | "diamond-filled" | "slash" | "none";
export interface LinkStyle {
  readonly stroke: string; readonly width: number; readonly radius: number;
  /** Size of the heads, as a line width. Absent: the width of the line. */
  readonly head?: number | undefined;
  readonly dash?: string | undefined; readonly cap?: "round" | undefined;
  readonly start?: HeadKind | undefined; readonly end?: HeadKind | undefined;
}
export interface LabelStyle { readonly surface: string; readonly border: string; readonly borderWidth: number; readonly ink: string }

/** `heads`: "none" for a tree line, "start" for a line that ends on another one (shared trunk). */
export interface RoutedLink { readonly link: Link; readonly points: readonly Vec[]; readonly heads?: "none" | "start" | undefined }
/** What a host paints for one link. Heads are apart: they sit above every shaft. */
export interface ArrowPlan { readonly shaft: readonly Shape[]; readonly heads: readonly Shape[] }

export interface NotationAdapter {
  readonly id: "atlas" | "archimate" | "bpmn" | "simple";
  /** 100% for an ordinary card, independent of wrapping and group bounds. */
  readonly maxDisplayScale: number;
  readonly defaultGatewayTitle?: boolean;
  prepare?(card: Card): Card;
  /** Apply scene-wide sizing using the full set of cards before folding. */
  sizeScene?(cards: readonly Card[]): ReadonlyMap<string, Card>;
  /** Reconcile outlines once neighbours are known, before building the ordered shape tree. */
  finish?(card: Card, box: Rect, plan: CardPlan, cards: readonly Card[], boxes: ReadonlyMap<string, Rect>): CardPlan;
  /** Room between two open containers of the same row or column. */
  readonly gap: number;
  /** Size of a leaf or of a folded container, asked before the layout runs. */
  measure(card: Card, folded: boolean, phone?: true): CardSize;
  /** Room an open container keeps for its header, on the side the layout chose, and around its children. */
  frame(card: Card, side: Side): Frame;
  /** Title drawn next to the shape. Absent: the title is inside the card. */
  outside?(card: Card): Outside | undefined;
  /** Boxes of the attached components, relative to their host. Absent: the card names them in its footer. */
  hang?(host: Card, box: Size, attached: readonly Card[]): ReadonlyMap<string, Rect>;
  plan(card: Card, box: Size, context: PlanContext): CardPlan;
  /** All links at once: relations that share a head share its geometry. */
  arrows(links: readonly RoutedLink[]): ReadonlyMap<string, ArrowPlan>;
  label(link: Link): LabelStyle;
  /** A notation that has its own colours names them here. Absent: the tones of the content are painted, with their legend. */
  legend?(cards: readonly Card[]): readonly LegendItem[];
}

// ---- what a layout returns -----------------------------------------------------------------

/** Neutral drawing of a layout: never a card, never a notation. */
export type Guide =
  | { readonly role: "lifeline" | "axis" | "tick" | "grid" | "stem" | "arrow"; readonly from: Vec; readonly to: Vec }
  | { readonly role: "dot"; readonly at: Vec; readonly tone?: string | undefined }
  | { readonly role: "initial" | "final"; readonly at: Vec }
  | { readonly role: "activation" | "band" | "phase"; readonly rect: Rect; readonly tone?: string | undefined; readonly label?: string | undefined }
  | { readonly role: "legend"; readonly at: Vec; readonly items: readonly LegendItem[] }
  | { readonly role: "text"; readonly at: Vec; readonly text: string; readonly size: number; readonly anchor: "start" | "middle" | "end"; readonly strong?: boolean | undefined; readonly muted?: boolean | undefined };

export interface LayoutInput {
  /** Cards whose authored dimensions were replaced by their measured footprint. */
  readonly naturalCards?: ReadonlySet<string>;
  /** Folding already applied: a folded container is a leaf, its links point to it. */
  readonly graph: Graph;
  readonly size: (id: string) => CardSize;
  /** Free room around a card: outside title, attached boxes. */
  readonly margin: (id: string) => Insets;
  readonly frame: (id: string, side: Side) => Frame;
  readonly gap: number;
  readonly labelSize: (link: Link) => Size;
}
export interface LayoutPlan {
  readonly boxes: ReadonlyMap<string, Rect>;
  /** Side of the header of each open container. Absent: top. */
  readonly headers?: ReadonlyMap<string, Side> | undefined;
  readonly guides: readonly Guide[];
  /** Only the links whose path belongs to the layout. The engine routes the others. */
  readonly routes?: ReadonlyMap<string, readonly Vec[]> | undefined;
  /** DI polylines belonging to fully positioned endpoints. */
  /** Fixed geometry supplied by the author of an imported drawing. */
  readonly fixedLabels?: ReadonlyMap<string, Rect>;
  readonly drawingLinks?: readonly Link[];
  readonly fixedRoutes?: ReadonlySet<string>;
  /** Links drawn without a head or a label (tree). */
  readonly plain?: ReadonlySet<string> | undefined;
  /** Centre of a label on a route of the layout; by default the longest segment holds it. */
  readonly labels?: ReadonlyMap<string, Vec> | undefined;
  /** Links that end on another link instead of a card (shared trunk). */
  readonly joins?: ReadonlySet<string> | undefined;
  /** Where a link meets a full-width card (closed pool, folded lane), when its other end does not say it. */
  readonly gates?: ReadonlyMap<string, number> | undefined;
  /** Bands whose right side may move so that a link that goes around stays inside, never on a border. */
  readonly grow?: readonly string[] | undefined;
  /** Links the layout does not draw: the position says it (timeline). */
  readonly hidden?: ReadonlySet<string> | undefined;
  /** Zones the engine router must know (architecture). Absent: cards only. */
  readonly zones?: boolean | undefined;
}
export interface Layout {
  /** A two-up drawing with one 16:9 card size and labels seated on the connectors. */
  readonly phone?: true;
  /** Cards and links this layout draws: a tree draws containment, a timeline draws dates. Absent: all of them. */
  prepare?(graph: Graph): Graph;
  place(input: LayoutInput): LayoutPlan;
}
