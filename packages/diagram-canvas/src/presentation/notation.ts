import { segmentDistance } from "../geometry.js";
/**
 * One card, one container and one link for every notation.
 *
 * A host (Svelte, Vue, static SVG) projects a scene node with `sceneElement`, a scene's links with
 * `sceneLinks`, and mounts the shared card, container and link with the result. What a notation
 * decides (silhouette, colours, symbol, text placement, fold side, heads, dashes) comes from its
 * `NotationAdapter`. No host tests a profile, and an adapter never names a layout: it receives a
 * node with its final box.
 */
import type { SemanticDocument } from "@sentropic/diagram-core";
import type { Rect } from "../transform.js";
import { cardDisplayScale, DEFAULT_MAX_DISPLAY_SCALE, themedDisplayScale } from "../displayScale.js";
import { PROCESS_LEAF, LIFECYCLE_LEAF, SEQUENCE_LEAF } from "../layout/flowGeometry.js";
import {
  ARCHIMATE_MAX_DISPLAY_SCALE,
  ARCHIMATE_MIN_READABLE_SCALE,
  isArchimateDocument,
  isArchimateNode,
} from "../layout/archimateGeometry.js";
import { supportsAuthoredGeometry } from "../layout/authoredSupport.js";
import { connectorPath, DEFAULT_EDGE_CORNER_RADIUS } from "./connectorPath.js";
import {
  ARROWHEAD_MARKER_GEOMETRY,
  connectorDashArray,
  connectorDashPaint,
  connectorMarkerRef,
  extraConnectorMarkers,
  EDGE_STROKE,
  LINK_EMPHASIS_STROKE,
  LINK_STROKE,
  type ConnectorMarkerIds,
  type ConnectorMarkerSpec,
} from "./connectorStyle.js";
import {
  anatomyCardGeometry,
  archimateFoldSide,
  layoutZone,
  projectCardProps,
  projectZoneProps,
  type CardLineMeasure,
  type DiagramCardProps,
  type DiagramGlyphPaths,
  type DiagramZoneProps,
  type FoldToggleProps,
} from "./diagramCardModel.js";
import { sceneConnectorMask, type SceneEdgeModel, type SceneModel, type SceneNodeModel } from "./diagramSceneModel.js";
import { sceneBridges, type BridgeOptions, type LinkBridges } from "./linkBridges.js";
import { getProfilePainter } from "./profilePainters.js";

/** Attributes a host spreads on an element. An undefined value leaves the attribute out. */
export type PlanAttributes = Readonly<Record<string, string | number | undefined>>;

type Box = Pick<Rect, "width" | "height">;

/**
 * An element the notation draws itself, with its own text, in the final box. Without a drawing the
 * shared component lays the text slots out in HTML.
 */
export interface CardDrawing {
  readonly attributes: PlanAttributes;
  /**
   * The `<svg>` around the markup. Absent: the markup carries its own. Without a `viewBox` it takes
   * the displayed box, so a fold transition resizes the drawing without painting it again.
   */
  readonly svg?: PlanAttributes;
  readonly markup: string;
  /** A click on the drawing selects the element. */
  readonly selectable?: boolean;
  /** Placement of the shared fold toggle over the drawing. */
  readonly toggle?: Pick<FoldToggleProps, "profile" | "side" | "headerHeight">;
}

export interface NotationContext {
  readonly document: SemanticDocument;
  /** Text measurer of an element in the given fold state. */
  readonly measureFor: (folded: boolean) => CardLineMeasure;
  /** A live host mounts the shared fold button. A static drawing carries an inert glyph. */
  readonly live?: boolean;
  readonly phoneInset?: boolean;
}

export interface NotationAdapter {
  readonly id: string;
  /** Whether this notation draws the node. */
  readonly owns: (node: SceneNodeModel, document: SemanticDocument) => boolean;
  readonly draw?: (node: SceneNodeModel, context: NotationContext) => CardDrawing;
  /** Folding of a card, when the notation decides it. Default: the host's `foldableCards`. */
  readonly folds?: (node: SceneNodeModel, document: SemanticDocument) => boolean | undefined;
  /** Name the fold toggle reads out. Default: the presentation title. */
  readonly foldTitle?: (node: SceneNodeModel) => string;
  /** Display scale bounds of a document written in this notation only. */
  readonly scale?: { readonly max: number; readonly min: number };
  /** Links the notation draws itself. Default: the shared connector path. */
  readonly links?: {
    readonly owns: (edge: SceneEdgeModel) => boolean;
    readonly shafts: (edges: readonly SceneEdgeModel[], options: DrawnLinkOptions) => ReadonlyMap<string, string>;
    /** One layer above every shaft. */
    readonly heads: (edges: readonly SceneEdgeModel[], options: DrawnLinkOptions) => string;
    readonly shaftAttributes: (edge: SceneEdgeModel) => PlanAttributes;
    readonly headAttributes: PlanAttributes;
  };
}

export interface DrawnLinkOptions { readonly radius: number; readonly ink: string; readonly bridges?: BridgeOptions | undefined }

const viewBox = (box: Box) => `0 0 ${box.width} ${box.height}`;
const typeOf = (document: SemanticDocument, node: SceneNodeModel) => document.entities[node.entity as keyof typeof document.entities]?.type;

const atlas: NotationAdapter = { id: "atlas", owns: () => true };

const archimate: NotationAdapter = {
  id: "archimate",
  owns: (node, document) => isArchimateNode(document, node),
  draw: (node, { document, measureFor, live, phoneInset }) => ({
    attributes: { class: "st-diagramArchimate-svg", "data-archimate-live": "", role: "presentation" },
    svg: { xmlns: "http://www.w3.org/2000/svg", "aria-hidden": "true", width: "100%", height: "100%" },
    markup: getProfilePainter("archimate").archimateNodeFragment(document, node, measureFor(node.collapsed),
      { ...(live ? { live } : {}), ...(phoneInset ? { phoneInset } : {}) }),
    selectable: true,
    toggle: { profile: "Archimate", side: node.kind === "zone" ? archimateFoldSide(typeOf(document, node), node.presentation?.foldSide) : "left" },
  }),
  folds: (node, document) => typeOf(document, node) === "junction" ? false : undefined,
  foldTitle: (node) => node.text,
  scale: { max: ARCHIMATE_MAX_DISPLAY_SCALE, min: ARCHIMATE_MIN_READABLE_SCALE },
  links: {
    owns: (edge) => edge.archimate !== undefined,
    shafts: (edges, options) => getProfilePainter("archimate").archimateEdgeFragments(edges, options),
    heads: (edges, options) => getProfilePainter("archimate").archimateHeadLayer(edges, options),
    shaftAttributes: (edge) => ({ "data-archimate-live-edge": edge.occurrence }),
    headAttributes: { "data-archimate-live-heads": "" },
  },
};

const erd: NotationAdapter = {
  id: "erd",
  owns: (node) => node.erd !== undefined,
  draw: ({ erd }, { live }) => ({
    attributes: { class: "st-diagramErd-svg" },
    svg: { viewBox: viewBox(erd!), width: "100%", height: "100%", "aria-hidden": "true" },
    markup: getProfilePainter("erd").renderErdCardSvg(erd!, live ? { live } : undefined),
    toggle: { profile: "Erd", headerHeight: erd!.headerHeight },
  }),
  folds: () => true,
  foldTitle: ({ erd }) => erd!.title,
};

const processBoxes: NotationAdapter = {
  id: "process",
  owns: (node) => node.processBox !== undefined,
  draw: ({ processBox }, { live }) => {
    const painter = getProfilePainter("process");
    return { attributes: { class: "st-diagramProcess-svg" }, markup: live ? painter.renderProcessCardSvg(processBox!) : painter.renderProcessBoxSvg(processBox!) };
  },
  folds: () => false,
};

const state: NotationAdapter = {
  id: "state",
  owns: (node) => node.stateBox !== undefined,
  draw: ({ stateBox }, { live }) => ({
    attributes: { class: "st-diagramState-svg" },
    markup: getProfilePainter("state").renderStateBoxSvg(stateBox!, live ? { live } : undefined),
  }),
  folds: () => false,
};

/** The first adapter that owns a node paints it. `atlas` owns what is left. */
const ADAPTERS: readonly NotationAdapter[] = [erd, processBoxes, state, archimate, atlas];

/** The notation a whole document is written in: it sets the camera bounds. */
export const sceneNotation = (document: SemanticDocument): NotationAdapter => isArchimateDocument(document) ? archimate : atlas;

/** Same camera limit for static SVG, presentation, inline and fullscreen readers. */
export function sceneMaxDisplayScale(document: SemanticDocument, token?: number, erdScale?: number): number {
  if (erdScale !== undefined) return themedDisplayScale(erdScale, token);
  const profile = document.profileRefs.length === 1 ? document.profileRefs[0] : undefined;
  const box = profile === "state@1" ? LIFECYCLE_LEAF
    : profile === "process@1" || profile === "dataflow@1" ? PROCESS_LEAF : undefined;
  const limit = box ? cardDisplayScale(box.maxWidth, box.maxHeight, box.titleSize)
    : profile === "sequence@1" ? cardDisplayScale(SEQUENCE_LEAF.headerWidth, SEQUENCE_LEAF.headerHeight, SEQUENCE_LEAF.headerFontSize)
    : sceneNotation(document).scale?.max ?? DEFAULT_MAX_DISPLAY_SCALE;
  return themedDisplayScale(limit, token);
}

const adapterOf = (node: SceneNodeModel, document: SemanticDocument) => ADAPTERS.find((adapter) => adapter.owns(node, document))!;

/** The notation's own drawing of a node, or undefined when the shared component lays its text out. */
export const drawElement = (node: SceneNodeModel, context: NotationContext): CardDrawing | undefined =>
  adapterOf(node, context.document).draw?.(node, context);

export interface ElementContext extends NotationContext {
  /** Text measurer of an open container. */
  readonly measure: CardLineMeasure;
  readonly strings: { readonly expand: (title: string) => string; readonly collapse: (title: string) => string };
  readonly onToggle?: (node: SceneNodeModel) => void;
  /** Leaf cards fold to their header. */
  readonly foldableCards?: boolean | undefined;
  /** The scene owns every box: nothing resizes itself. */
  readonly fixed?: boolean | undefined;
  readonly completeText?: boolean | undefined;
  readonly containerPadding?: number | undefined;
  readonly r7Connectors?: boolean | undefined;
  readonly resolveGlyph?: ((name: string) => DiagramGlyphPaths | undefined) | undefined;
  /** Folded zones that take the compact type sizes of their family (see `foldedTypeMatches`). */
  readonly compactZones?: ReadonlySet<string> | undefined;
}

interface ElementPaint {
  readonly measure: CardLineMeasure;
  readonly drawing?: CardDrawing;
}

/** What a host mounts for one node: the shared card, the shared container, or plain text. */
export type SceneElement =
  | { readonly role: "card"; readonly props: DiagramCardProps & ElementPaint }
  | { readonly role: "container"; readonly props: DiagramZoneProps & ElementPaint }
  | { readonly role: "label" };

/**
 * Project one node. `box` is the displayed box, read only by the elements that follow a transition;
 * a live host passes the memoised `drawing` so that a frame of the transition repaints nothing.
 */
export function sceneElement(
  node: SceneNodeModel, box: () => Box, context: ElementContext, drawing: CardDrawing | undefined = drawElement(node, context),
): SceneElement {
  const { document, strings, fixed, resolveGlyph } = context;
  const notation = adapterOf(node, document);
  const options = { entityId: node.entity, ...(resolveGlyph === undefined ? {} : { resolveGlyph }) };
  const { collapsed } = node;
  const label = (fallback: string) => {
    const title = notation.foldTitle?.(node) ?? node.presentation?.text.title ?? fallback;
    return collapsed ? strings.expand(title) : strings.collapse(title);
  };
  const svg = drawing?.svg;
  const paint = {
    tone: node.tone,
    tonePaint: node.tonePaint,
    completeText: context.completeText,
    drawing: svg === undefined || svg["viewBox"] ? drawing : { ...drawing, svg: { ...svg, viewBox: viewBox(box()) } },
  } as Pick<DiagramCardProps, "tone" | "tonePaint" | "completeText"> & Pick<ElementPaint, "drawing">;
  if (node.kind === "zone") {
    const { containerPadding } = context;
    const { width, height } = box();
    const hideToggle = drawing === undefined && context.r7Connectors === true && node.presentation?.form === "legend";
    const frame = { ...(hideToggle ? {} : { toggleLabel: label("") }), collapsed, width };
    const projected = projectZoneProps(node.presentation, { ...options, ...frame, ...(containerPadding === undefined ? {} : { containerPadding }) });
    if (projected.kind === "label" && drawing === undefined) return { role: "label" };
    return { role: "container", props: {
      ...(projected.kind === "zone" ? projected.props : { entityId: node.entity, title: node.text, ...frame }),
      ...(collapsed && context.compactZones?.has(node.occurrence) ? { compactType: true } : {}),
      ...paint, autoSize: !fixed, height, measure: collapsed ? context.measureFor(true) : context.measure,
    } };
  }
  const projected = projectCardProps(node.presentation, { ...options, profile: document.entities[node.entity]?.profile });
  if (drawing === undefined && (node.kind !== "card" || projected.kind === "label")) return { role: "label" };
  const folds = notation.folds?.(node, document) ?? context.foldableCards;
  return { role: "card", props: {
    ...(projected.kind === "card" ? projected.props : { entityId: node.entity, title: node.text, body: [] }),
    ...paint,
    autoSize: true,
    ...(folds ? { collapsed, toggle: { collapsed, label: label(node.text), onToggle: () => context.onToggle?.(node) } } : {}),
    ...(supportsAuthoredGeometry && (fixed || node.fullSizeCard) ? { fixedSize: node.rect } : {}),
    height: node.rect.height,
    measure: context.measureFor(false),
  } };
}

/**
 * The folded zones that must take the compact type sizes. A folded zone whose title wraps switches
 * to them on its own; the others of the same anatomy follow, each in its unchanged box. Leaf cards,
 * open zones and the elements a notation draws itself are never listed.
 */
export function foldedTypeMatches(nodes: readonly SceneNodeModel[], context: ElementContext): ReadonlySet<string> {
  const folded = nodes.flatMap((node) => {
    if (node.kind !== "zone" || !node.collapsed) return [];
    const element = sceneElement(node, () => node.rect, context);
    if (element.role !== "container" || element.props.drawing !== undefined) return [];
    const { props } = element;
    const { card } = layoutZone(props, props.measure);
    if (card === undefined) return [];
    const family = card.anatomyFallback ?? props.anatomy ?? "v1";
    const compact = card.footerLines[0] !== undefined && card.footerLines[0].size < anatomyCardGeometry(family).footer.size;
    return [{ node, props, card, family, compact }];
  });
  const families = new Set(folded.flatMap(({ compact, family }) => compact ? [family] : []));
  return new Set(folded.flatMap(({ node, props, card, family, compact }) => {
    if (compact || !families.has(family)) return [];
    const { box } = layoutZone({ ...props, compactType: true }, props.measure);
    return box.width === card.box.width && box.height === card.box.height ? [node.occurrence] : [];
  }));
}

/** What the shared link component paints: a shaft, its own head, or a drawing of the notation. */
export interface LinkPlan {
  readonly tag: "path" | "polyline" | "g";
  readonly attributes: PlanAttributes;
  readonly markup?: string;
  readonly head?: PlanAttributes;
}

/** A plan painted above every link: a heads layer, the head of one link, or a label's leader. */
export type LinkOverlay = LinkPlan & { readonly key: string };

export interface LinkContext {
  readonly radius?: number | undefined;
  readonly ink?: string;
  /** Bridges are drawn for an architecture view and for the links a notation draws. */
  readonly linkBridges?: LinkBridges | undefined;
  readonly architecture?: boolean;
}

/** Shafts and heads the notations draw themselves, and the bridge paths of the others. */
export function drawnLinks(scene: SceneModel, { radius = DEFAULT_EDGE_CORNER_RADIUS, ink = LINK_STROKE, linkBridges, architecture }: LinkContext) {
  const owners = ADAPTERS.flatMap(({ links }) => links !== undefined && scene.edges.some(links.owns) ? [links] : []);
  const bridges = architecture || owners.length > 0 ? sceneBridges(scene, linkBridges, radius) : undefined;
  return {
    bridges,
    shafts: new Map(owners.flatMap((links) => [...links.shafts(scene.edges, { radius, ink, bridges: bridges?.options })]
      .map(([occurrence, markup]) => [occurrence, { links, markup }] as const))),
    heads: owners.map((links) => ({ links, markup: links.heads(scene.edges, { radius, ink }) })),
  };
}

const points = (route: readonly { readonly x: number; readonly y: number }[]) => route.map((point) => `${point.x},${point.y}`).join(" ");

/** The `<marker>` definitions of a scene, the default arrow first, as attributes of the marker and of its path. */
export function sceneMarkers(scene: SceneModel, edges: readonly SceneEdgeModel[], ids: ConnectorMarkerIds) {
  const arrow = {
    id: ids.filled,
    ...ARROWHEAD_MARKER_GEOMETRY.arrow,
    ...(scene.r7Connectors ? {} : { markerUnits: undefined, markerWidth: 7, markerHeight: 7 }),
    fill: scene.r7Connectors && !scene.processConnectors ? LINK_STROKE : EDGE_STROKE,
  } as Partial<ConnectorMarkerSpec>;
  return [arrow, ...extraConnectorMarkers(edges, ids)].map(({ id, kind, emphasis, path, fill, stroke, strokeWidth, ...box }) => ({
    box: { id, "data-arrowhead-kind": kind, "data-arrowhead-emphasis": emphasis, ...box },
    path: { d: path, fill, stroke, "stroke-width": strokeWidth },
  }));
}

export interface LiveLinkContext extends LinkContext {
  readonly markerIds: ConnectorMarkerIds;
  /** Leaders that name their label: the r7 ones, and the plain ones. */
  readonly namedLeaders: { readonly r7: boolean; readonly plain: boolean };
}

/** Key of a label's leader among the overlays: a link and its label share an occurrence. */
export const leaderKey = (occurrence: string) => `leader:${occurrence}`;

/** Everything the shared link layer paints, bottom to top: links, then overlays. */
export function sceneLinks(scene: SceneModel, context: LiveLinkContext) {
  const { markerIds, namedLeaders, radius = DEFAULT_EDGE_CORNER_RADIUS } = context;
  const { shafts, heads, bridges } = drawnLinks(scene, context);
  const plan = (edge: SceneEdgeModel): LinkPlan => {
    const drawn = shafts.get(edge.occurrence);
    if (drawn !== undefined) return { tag: "g", attributes: drawn.links.shaftAttributes(edge), markup: drawn.markup };
    const { head, emphasis } = edge;
    if (!edge.r7) return { tag: "polyline", attributes: {
      "marker-end": edge.markers === undefined && !edge.directed ? `url(#${markerIds.filled})` : undefined,
      class: "st-diagramSceneFigure-edge",
      "data-scene-edge": edge.occurrence,
      points: points(edge.points),
    } };
    return {
      tag: "path",
      attributes: {
        "marker-end": head === undefined ? connectorMarkerRef(edge, markerIds) : undefined,
        "stroke-dasharray": connectorDashArray(edge.strokeStyle),
        style: connectorDashPaint(edge.strokeStyle),
        class: "st-diagramSceneFigure-edge",
        "data-scene-edge": edge.occurrence,
        "data-comb-carrier": edge.combCarrier,
        "data-connector-mode": "r7",
        "data-edge-stroke": edge.strokeStyle,
        "data-edge-arrowhead": edge.arrowhead,
        "data-edge-emphasis": emphasis,
        "data-edge-tip": head && `${head.tip.x},${head.tip.y}`,
        "data-edge-pullback": head?.pullbackWorld,
        d: bridges?.paths.get(edge.occurrence) ?? connectorPath(edge.points, radius, head?.pullbackWorld ?? 0),
      },
      ...(head === undefined ? {} : { head: {
        class: "st-diagramSceneFigure-edgeHead",
        "data-connector-part": "head",
        "data-head-for": edge.occurrence,
        "data-edge-emphasis": emphasis,
        d: head.path,
        fill: emphasis === "emphasis" ? LINK_EMPHASIS_STROKE : scene.processConnectors ? EDGE_STROKE : LINK_STROKE,
      } }),
    };
  };
  return {
    markers: sceneMarkers(scene, scene.edges.filter(({ occurrence }) => !shafts.has(occurrence)), markerIds),
    mask: sceneConnectorMask(scene),
    /** `hit` is the route a pointer can pick, for a link that takes part in a flow. */
    links: scene.edges.map((edge) => ({ edge, plan: plan(edge), hit: edge.directed ? points(edge.points) : undefined })),
    /** The heads layer as one string, for a static drawing. A live host mounts `overlays`. */
    heads: heads.map(({ markup }) => markup).join(""),
    overlays: [
      ...heads.map(({ links, markup }): LinkOverlay => ({ key: "heads", tag: "g", attributes: links.headAttributes, markup })),
      ...scene.edges.flatMap(({ occurrence, markers }): LinkOverlay[] => markers ? [{ key: occurrence, tag: "g", attributes: {}, markup: markers }] : []),
      ...scene.labels.flatMap(({ leader, occurrence, erd, repaired }): LinkOverlay[] => {
        if (leader === undefined) return [];
        const r7 = scene.r7Connectors && !erd;
        const first = leader[0]!, last = leader.at(-1)!;
        const length = segmentDistance(first, last);
        return [{ key: leaderKey(occurrence), tag: r7 ? "path" : "polyline", attributes: {
          class: "st-diagramSceneFigure-edge",
          "data-scene-leader": namedLeaders[r7 ? "r7" : "plain"] ? occurrence : undefined,
          ...(repaired && length <= 2.5 ? {
            style: `opacity:clamp(0,(var(--st-diagram-zoom,1)*${length} - 1)*1000,1)`,
          } : {}),
          ...(r7 ? { "data-connector-mode": "r7", d: connectorPath(leader, radius) } : { points: points(leader) }),
        } }];
      }),
    ],
  };
}
