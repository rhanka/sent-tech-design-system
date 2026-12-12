/**
 * Pure SVG fragment builders for archimate@2 nodes and edges.
 *
 * The static / print path (`renderSceneSvg`) and the live reader
 * (`DiagramSceneFigure` in the framework adapters) both call these two
 * functions, which in turn call `archimate-sparx.ts`. There is one painter:
 * the two drawings cannot drift apart.
 */
import type { SemanticDocument } from "@sentropic/diagram-core";
import type { CardLineMeasure } from "./diagramCardModel.js";
import type { SceneEdgeModel, SceneNodeModel } from "./diagramSceneModel.js";
import { archimateEntityOf, renderArchimateEdgeSvg, renderArchimateSparxCard } from "./archimate-sparx.js";

/** True when the scene node is an archimate@2 element (card or zone). */
export function isArchimateNode(document: SemanticDocument, node: SceneNodeModel): boolean {
  return (node.kind === "card" || node.kind === "zone") && archimateEntityOf(document, node.entity) !== undefined;
}

/** The node's drawing in its own box coordinates (origin = top left of the node). */
export function archimateNodeFragment(document: SemanticDocument, node: SceneNodeModel, measure: CardLineMeasure): string {
  const text = node.presentation?.text;
  return renderArchimateSparxCard({
    document,
    entity: node.entity,
    text: {
      title: text?.title ?? node.text,
      ...(text?.kicker === undefined ? {} : { kicker: text.kicker }),
      ...(text?.body === undefined ? {} : { body: text.body }),
      ...(text?.subtitle === undefined ? {} : { subtitle: text.subtitle }),
    },
    width: node.rect.width,
    height: node.rect.height,
    zone: node.kind === "zone",
    collapsed: node.collapsed,
    measure,
  });
}

/** The edge's shaft and heads in scene coordinates, or undefined when the edge is not an archimate relation. */
export function archimateEdgeFragment(
  edge: SceneEdgeModel,
  options: { readonly radius: number; readonly ink: string },
): string | undefined {
  if (edge.archimate === undefined) return undefined;
  // A shared fan paints its head once: the carrier draws it, the other members do not.
  const shared = edge.combCarrier === undefined || edge.combCarrier === edge.occurrence;
  return renderArchimateEdgeSvg({
    occurrence: edge.occurrence,
    points: edge.points,
    spec: edge.archimate,
    drawSourceHead: shared,
    drawTargetHead: shared,
    radius: options.radius,
    ink: options.ink,
  });
}
