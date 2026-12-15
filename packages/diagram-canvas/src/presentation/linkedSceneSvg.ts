/**
 * Dedicated tree-shakeable entry for native SVG navigation links (Lot 5).
 *
 * Exported via `@sentropic/diagram-canvas/svg-links` (and re-exported from the
 * root barrel with `"sideEffects": false`), keeping the unlinked Focus kit
 * renderers (`renderSceneSvg`, `renderSequenceSvg`, `renderArchimateSparxCard`)
 * completely free of link serialization code.
 */
import type { SemanticDocument } from "@sentropic/diagram-core";
import { selfLoopDrop, SEQUENCE_GEOMETRY, SEQUENCE_TEXT, sequenceTextWidth } from "../layout/sequence.js";
import type { Rect, Vec2 } from "../transform.js";
import { archimateNodeLinkDecoration, isArchimateNode } from "./archimate-fragment.js";
import {
  archimateEntityOf,
  archimateLinkDecoration,
  renderArchimateSparxCard,
  type ArchimateLinkDecoration,
  type ArchimateSparxNodeInput,
} from "./archimate-sparx.js";
import { archimateVisualOf } from "./archimate.js";
import type { CardLineMeasure } from "./diagramCardModel.js";
import { connectorPath, type SceneEdgeModel, type SceneLayoutInput, type SceneNodeModel } from "./diagramSceneModel.js";
import {
  renderSceneSvg,
  renderSceneSvgCore,
  type RenderSceneSvgOptions,
  type SceneSvgLinkHooks,
} from "./renderSceneSvg.js";
import {
  renderSequenceSvg,
  renderSequenceSvgWithHooks,
  type SequenceGeometry,
  type SequenceMessageRow,
} from "./sequence.js";
import {
  combUniqueBranchPoints,
  defaultEdgeExternalMarkPlacementFromPoints,
  defaultExternalMarkPlacement,
  DIAGRAM_LINK_FOCUS_CSS,
  diagramLinksEqual,
  nextSvgInstanceIdPrefix,
  resolveDiagramSceneLinks,
  svgIdPrefixOf,
  wrapSvgEdgeWithLink,
  wrapSvgNodeWithLink,
  type DiagramEntityLink,
  type DiagramLinkPolicy,
  type DiagramLinksInput,
} from "./svgLinks.js";

export * from "./svgLinks.js";
export { archimateLinkDecoration, archimateNodeLinkDecoration, type ArchimateLinkDecoration };

/** Input for one standalone Sparx ArchiMate card/zone/junction with optional native SVG link. */
export interface LinkedArchimateSparxNodeInput extends ArchimateSparxNodeInput {
  /** Optional navigation link: wraps the painted card, zone or junction in one native SVG `<a href>`. */
  readonly link?: DiagramEntityLink;
  /** Optional policy for external link attributes (for example `openExternalInNewTab`). */
  readonly linkPolicy?: DiagramLinkPolicy;
}

/**
 * Render one standalone Sparx ArchiMate card, zone or junction with optional
 * native SVG link.
 *
 * When `input.link` is omitted, returns the exact unlinked `renderArchimateSparxCard`
 * output. When linked, embeds `<style>${DIAGRAM_LINK_FOCUS_CSS}</style>` inside
 * the returned anchor so standalone linked cards carry their own visible focus
 * ring without requiring host-injected CSS.
 */
export function renderLinkedArchimateSparxCard(input: LinkedArchimateSparxNodeInput): string {
  const cardSvg = renderArchimateSparxCard(input);
  if (input.link === undefined || cardSvg.length === 0) return cardSvg;
  const entity = archimateEntityOf(input.document, input.entity);
  const visual = entity === undefined ? undefined : archimateVisualOf(input.document, entity);
  if (entity === undefined || visual === undefined) return cardSvg;
  const decoration = archimateLinkDecoration(input);
  const width = visual.operator !== undefined ? 20 : input.width;
  const height = visual.operator !== undefined ? 20 : input.height;
  return wrapSvgNodeWithLink(cardSvg, {
    link: input.link,
    rect: { x: 0, y: 0, width, height },
    ...(decoration?.focusRx === undefined ? {} : { focusRx: decoration.focusRx }),
    ...(decoration?.focusCircle === undefined ? {} : { focusCircle: decoration.focusCircle }),
    ...(decoration?.externalMark === undefined ? {} : { externalMark: decoration.externalMark }),
    ...(input.linkPolicy === undefined ? {} : { policy: input.linkPolicy }),
    entityId: input.entity,
    includeFocusStyle: true,
  });
}

/** Options for `renderLinkedSequenceSvg`. */
export interface RenderLinkedSequenceSvgOptions {
  /** Optional navigation links for participants (`nodes`) and messages (`edges`). */
  readonly links?: DiagramLinksInput;
  /** Optional accessible diagram title when links are emitted. */
  readonly title?: string;
}

function sequenceRowPoints(row: SequenceMessageRow): readonly Vec2[] {
  if (!row.self) {
    return [
      { x: row.fromX, y: row.y },
      { x: row.toX, y: row.y },
    ];
  }
  const reach = SEQUENCE_GEOMETRY.columnGap / 2;
  const drop = selfLoopDrop(row);
  return [
    { x: row.fromX, y: row.y },
    { x: row.fromX + reach, y: row.y },
    { x: row.fromX + reach, y: row.y + drop },
    { x: row.fromX, y: row.y + drop },
  ];
}

function sequenceObstacleRects(geometry: SequenceGeometry): readonly Rect[] {
  const obstacles: Rect[] = [];
  for (const column of geometry.columns) {
    obstacles.push(column.header);
  }
  for (const frame of geometry.frames) {
    obstacles.push({
      x: frame.rect.x,
      y: frame.rect.y,
      width: frame.rect.width,
      height: frame.headerHeight,
    });
  }
  const fontSize = SEQUENCE_TEXT.labelFontSize;
  const lineHeight = SEQUENCE_TEXT.lineHeight;
  const labelGap = SEQUENCE_TEXT.labelGap;
  for (const row of geometry.rows) {
    if (row.activation !== undefined) {
      obstacles.push({
        x: row.activation.x,
        y: row.activation.y,
        width: SEQUENCE_GEOMETRY.activationWidth,
        height: row.activation.height,
      });
    }
    const anchorX = row.self ? row.fromX + SEQUENCE_GEOMETRY.columnGap / 2 : (row.fromX + row.toX) / 2;
    for (let index = 0; index < row.lines.length; index += 1) {
      const line = row.lines[index]!;
      const width = Math.max(fontSize, sequenceTextWidth(line, fontSize) * 1.15 + 4);
      const baselineY = row.y - labelGap - (row.lines.length - index - 1) * lineHeight;
      obstacles.push({
        x: row.self ? anchorX : anchorX - width / 2,
        y: baselineY - fontSize,
        width,
        height: fontSize + 4,
      });
    }
  }
  return obstacles;
}

/** Render a `sequence@1` diagram with optional native SVG navigation links. */
export function renderLinkedSequenceSvg(
  document: SemanticDocument,
  geometry: SequenceGeometry,
  options?: RenderLinkedSequenceSvgOptions,
): string {
  const resolvedLinks = resolveDiagramSceneLinks(options?.links);
  if (resolvedLinks === undefined) return renderSequenceSvg(document, geometry);
  const edgeObstacles = resolvedLinks.edges.size > 0 ? sequenceObstacleRects(geometry) : undefined;
  let emittedLinks = 0;
  return renderSequenceSvgWithHooks(document, geometry, {
    focusCss: DIAGRAM_LINK_FOCUS_CSS,
    ...(options?.title === undefined ? {} : { title: options.title }),
    wrapHeader(column, rawSvg) {
      const link = resolvedLinks.nodes.get(column.entity);
      if (link === undefined) return rawSvg;
      const wrapped = wrapSvgNodeWithLink(rawSvg, {
        link,
        rect: column.header,
        focusRx: 4,
        externalMark: defaultExternalMarkPlacement(column.header, "top-right"),
        policy: resolvedLinks.policy,
        entityId: column.entity,
      });
      if (wrapped !== rawSvg) emittedLinks += 1;
      return wrapped;
    },
    wrapMessage(row, rawSvg, hitPathD) {
      const link = resolvedLinks.edges.get(row.relation);
      if (link === undefined) return rawSvg;
      const externalMark =
        link.external === true
          ? defaultEdgeExternalMarkPlacementFromPoints(sequenceRowPoints(row), {
              side: "below",
              ...(edgeObstacles === undefined ? {} : { obstacles: edgeObstacles }),
            })
          : undefined;
      const wrapped = wrapSvgEdgeWithLink(rawSvg, {
        link,
        hitPathD,
        ...(externalMark === undefined ? {} : { externalMark }),
        policy: resolvedLinks.policy,
        relationId: row.relation,
      });
      if (wrapped !== rawSvg) emittedLinks += 1;
      return wrapped;
    },
    emittedCount: () => emittedLinks,
  });
}

/** Options for `renderLinkedSceneSvg`. */
export interface RenderLinkedSceneSvgOptions extends RenderSceneSvgOptions {
  /** Optional navigation links for entities (and optionally relations). */
  readonly links?: DiagramLinksInput;
  /**
   * Optional explicit prefix for SVG `<defs>` IDs.
   *
   * When omitted on a linked scene, a unique per-instance prefix is generated
   * automatically so rendering the same document twice inline never creates
   * duplicate SVG definition IDs.
   */
  readonly idPrefix?: string;
}

/**
 * Standalone server-side SVG serializer with optional native SVG navigation
 * links (Lot 5).
 *
 * When `links` is omitted or empty (and `idPrefix` is omitted), delegates
 * straight to `renderSceneSvg` so unlinked output stays byte-identical.
 */
export function renderLinkedSceneSvg(rawInput: SceneLayoutInput, options: RenderLinkedSceneSvgOptions = {}) {
  const resolvedLinks = resolveDiagramSceneLinks(options.links);
  if (resolvedLinks === undefined && options.idPrefix === undefined) {
    return renderSceneSvg(rawInput, options);
  }
  let relationByOccurrence = new Map<string, string>();
  let bundledRelationsByOccurrence = new Map<string, readonly string[]>();
  let edgeMarkObstacles: readonly Rect[] = [];
  let combGroups = new Map<string, SceneEdgeModel[]>();
  let combHeterogeneous = new Set<string>();
  let willEmitEdgeLink = false;
  let emittedLinkCount = 0;

  const edgeLinkOf = (edge: SceneEdgeModel): DiagramEntityLink | undefined => {
    if (resolvedLinks === undefined || resolvedLinks.edges.size === 0) return undefined;
    const bundledRelations = bundledRelationsByOccurrence.get(edge.occurrence);
    const bundleIds =
      edge.bundle !== undefined && edge.bundle.members.length > 1
        ? edge.bundle.members.map((member) => member.relation)
        : bundledRelations !== undefined && bundledRelations.length > 1
          ? bundledRelations
          : undefined;
    if (bundleIds !== undefined) {
      const first = resolvedLinks.edges.get(bundleIds[0]!);
      if (first === undefined) return undefined;
      return bundleIds.every((relId) => diagramLinksEqual(resolvedLinks.edges.get(relId), first)) ? first : undefined;
    }
    const relationId = relationByOccurrence.get(edge.occurrence);
    return relationId === undefined ? undefined : resolvedLinks.edges.get(relationId);
  };

  const hooks: SceneSvgLinkHooks = {
    focusCss: DIAGRAM_LINK_FOCUS_CSS,
    renderSequence(document, geometry, title) {
      return renderLinkedSequenceSvg(document, geometry, {
        ...(options.links === undefined ? {} : { links: options.links }),
        ...(title === undefined ? {} : { title }),
      });
    },
    prepareScene(result, scene, archimateShafts) {
      relationByOccurrence = new Map<string, string>();
      bundledRelationsByOccurrence = new Map<string, readonly string[]>();
      edgeMarkObstacles = [];
      combGroups = new Map<string, SceneEdgeModel[]>();
      combHeterogeneous = new Set<string>();
      const edges = scene.edges;
      if (resolvedLinks !== undefined && resolvedLinks.edges.size > 0) {
        const relOccs = result.view.relationOccurrences;
        for (const edge of edges) {
          const occ = relOccs[edge.occurrence];
          if (occ !== undefined) relationByOccurrence.set(edge.occurrence, occ.relation);
          const edgeBundle = result.edgeBundles?.[edge.occurrence];
          if (edgeBundle !== undefined && edgeBundle.members.length > 1) {
            bundledRelationsByOccurrence.set(
              edge.occurrence,
              edgeBundle.members.map((memberId) => relOccs[memberId]?.relation ?? memberId),
            );
          }
          if (edge.combCarrier === undefined) continue;
          const list = combGroups.get(edge.combCarrier);
          if (list === undefined) combGroups.set(edge.combCarrier, [edge]);
          else list.push(edge);
        }
        edgeMarkObstacles = [
          ...scene.labels.map((label) => label.box),
          ...scene.nodes.map((node) => node.rect),
        ];
        for (const [carrier, members] of combGroups) {
          if (members.length <= 1) continue;
          const first = edgeLinkOf(members[0]!);
          if (!members.every((member) => diagramLinksEqual(edgeLinkOf(member), first))) {
            combHeterogeneous.add(carrier);
          }
        }
      }
      willEmitEdgeLink =
        resolvedLinks !== undefined &&
        resolvedLinks.edges.size > 0 &&
        edges.some((edge) => {
          if (edgeLinkOf(edge) === undefined) return false;
          const archimateEdge = archimateShafts.get(edge.occurrence);
          if (archimateEdge !== undefined && archimateEdge.length === 0) return false;
          if (edge.combCarrier !== undefined && combHeterogeneous.has(edge.combCarrier)) {
            const siblings = (combGroups.get(edge.combCarrier) ?? [])
              .filter((m) => m.occurrence !== edge.occurrence)
              .map((m) => m.points);
            return combUniqueBranchPoints(edge.points, siblings) !== undefined;
          }
          return true;
        });
    },
    wrapNode(node: SceneNodeModel, measure: CardLineMeasure, rawSvg: string, document: SemanticDocument) {
      const nodeLink = resolvedLinks?.nodes.get(node.entity);
      if (nodeLink === undefined || rawSvg.length === 0) return rawSvg;
      const archimateDec = isArchimateNode(document, node)
        ? archimateNodeLinkDecoration(document, node, measure)
        : undefined;
      const externalMark =
        nodeLink.external === true
          ? archimateDec?.externalMark ??
            defaultExternalMarkPlacement(node.rect, node.kind === "zone" ? "bottom-right" : "top-right")
          : undefined;
      const wrapped = wrapSvgNodeWithLink(rawSvg, {
        link: nodeLink,
        rect: node.rect,
        ...(archimateDec?.focusRx === undefined ? {} : { focusRx: archimateDec.focusRx }),
        ...(archimateDec?.focusCircle === undefined ? {} : { focusCircle: archimateDec.focusCircle }),
        ...(externalMark === undefined ? {} : { externalMark }),
        policy: resolvedLinks!.policy,
        entityId: node.entity,
      });
      if (wrapped !== rawSvg) emittedLinkCount += 1;
      return wrapped;
    },
    resolveIdPrefix(documentId: string) {
      if (options.idPrefix !== undefined) return svgIdPrefixOf(options.idPrefix);
      if (emittedLinkCount > 0 || willEmitEdgeLink) return nextSvgInstanceIdPrefix(documentId);
      return "";
    },
    wrapEdge(edge, rawEdgeSvg, hit, cornerRadius) {
      const edgeLink = edgeLinkOf(edge);
      if (edgeLink === undefined || rawEdgeSvg.length === 0) return rawEdgeSvg;
      const relationId = relationByOccurrence.get(edge.occurrence);
      if (edge.combCarrier !== undefined && combHeterogeneous.has(edge.combCarrier)) {
        const siblings = (combGroups.get(edge.combCarrier) ?? [])
          .filter((m) => m.occurrence !== edge.occurrence)
          .map((m) => m.points);
        const branch = combUniqueBranchPoints(edge.points, siblings);
        if (branch === undefined) return rawEdgeSvg;
        const branchHitD = connectorPath(branch, cornerRadius, 0);
        const externalMark =
          edgeLink.external === true
            ? defaultEdgeExternalMarkPlacementFromPoints(branch, {
                side: "below",
                obstacles: edgeMarkObstacles,
              })
            : undefined;
        const branchAnchor = wrapSvgEdgeWithLink("", {
          link: edgeLink,
          hitPathD: branchHitD,
          ...(externalMark === undefined ? {} : { externalMark }),
          policy: resolvedLinks!.policy,
          ...(relationId === undefined ? {} : { relationId }),
        });
        if (branchAnchor.length > 0) emittedLinkCount += 1;
        return rawEdgeSvg + branchAnchor;
      }
      const externalMark =
        edgeLink.external === true
          ? defaultEdgeExternalMarkPlacementFromPoints(edge.points, {
              side: "below",
              obstacles: edgeMarkObstacles,
            })
          : undefined;
      const wrapped = wrapSvgEdgeWithLink(rawEdgeSvg, {
        link: edgeLink,
        ...(hit.pathD === undefined ? {} : { hitPathD: hit.pathD }),
        ...(hit.points === undefined ? {} : { hitPoints: hit.points }),
        ...(externalMark === undefined ? {} : { externalMark }),
        policy: resolvedLinks!.policy,
        ...(relationId === undefined ? {} : { relationId }),
      });
      if (wrapped !== rawEdgeSvg) emittedLinkCount += 1;
      return wrapped;
    },
    hasEmittedLinks: () => emittedLinkCount > 0,
  };

  return renderSceneSvgCore(rawInput, options, hooks);
}
