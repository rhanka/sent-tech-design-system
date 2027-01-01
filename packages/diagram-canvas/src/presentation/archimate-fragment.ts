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
import { isArchimateNode } from "../layout/archimateGeometry.js";
import {
  archimateEdgeDiagnostics as sparxEdgeDiagnostics,
  archimateTextOverflow,
  archimateZoneTab,
  renderArchimateHeadLayer,
  renderArchimateShaftSvg,
  renderArchimateShaftsByOccurrence,
  renderArchimateSparxCard,
  type ArchimateEdgeDiagnostic,
  type ArchimateEdgePaint,
  type ArchimateSparxNodeInput,
  type ArchimateTextOverflow,
} from "./archimate-sparx.js";

export { isArchimateNode };

const holdsParts = (document: SemanticDocument, entity: string): boolean =>
  Object.values(document.relations).some((relation) => relation.type === "groupingContainment" &&
    relation.endpoints.some((end) => end.role === "parent" && end.target === entity));

function nodeInput(document: SemanticDocument, node: SceneNodeModel, measure: CardLineMeasure): ArchimateSparxNodeInput {
  const text = node.presentation?.text;
  return {
    document,
    entity: node.entity,
    text: { ...text, title: text?.title ?? node.text },
    ...(node.presentation?.bandLayer ? { bandLayer: node.presentation.bandLayer, columnCount: node.presentation.columnCount ?? 1 } : {}),
    ...(node.columnRise ? { columnRise: node.columnRise } : {}),
    ...(node.presentation?.layerLegend ? { layerLegend: true } : {}),
    width: node.rect.width,
    height: node.rect.height,
    ...(node.presentation?.stageShape === "chevron" ? { stageShape: "chevron" as const } : {}),
    ...(node.presentation?.align ? { align: node.presentation.align } : {}),
    ...(node.presentation?.foldSide ? { foldSide: node.presentation.foldSide } : {}),
    zone: node.kind === "zone",
    collapsed: node.collapsed,
    ...(node.dossierArchimate ? { zoneSubtitle: true } : {}),
    ...(node.dossierArchimate && node.kind === "zone" && node.collapsed && !holdsParts(document, node.entity) ? { empty: true } : {}),
    measure,
  };
}

/** The node's drawing in its own box coordinates (origin = top left of the node). */
export function archimateNodeFragment(document: SemanticDocument, node: SceneNodeModel, measure: CardLineMeasure, options: { live?: boolean; phoneInset?: boolean } = {}): string {
  return renderArchimateSparxCard({ ...nodeInput(document, node, measure), ...options });
}

export interface ArchimateEdgeOptions { readonly radius: number; readonly ink: string; readonly bridges?: import("./linkBridges.js").BridgeOptions | undefined }

const paintOf = (edge: SceneEdgeModel, options: ArchimateEdgeOptions): ArchimateEdgePaint | undefined =>
  edge.archimate === undefined
    ? undefined
    : { occurrence: edge.occurrence, points: edge.points, spec: edge.archimate, radius: options.radius, ink: options.ink };

/** Bounds of the painted header of an expanded archimate@2 zone. */
export function archimateNodeTab(document: SemanticDocument, node: SceneNodeModel, measure: CardLineMeasure): ReturnType<typeof archimateZoneTab> {
  return archimateZoneTab(nodeInput(document, node, measure));
}

/**
 * The edge's shaft in scene coordinates (trimmed at its own heads), or undefined when the edge is not
 * an archimate relation. Standalone only: a scene must paint its shafts through
 * `archimateEdgeFragments`, which computes each shared fan's canonical head geometry before
 * trimming any member shaft.
 */
export function archimateEdgeFragment(edge: SceneEdgeModel, options: ArchimateEdgeOptions): string | undefined {
  const paint = paintOf(edge, options);
  return paint === undefined ? undefined : renderArchimateShaftSvg(paint);
}

/**
 * Every archimate shaft of the scene by occurrence, trimmed with the ONE canonical head geometry
 * of each shared fan, computed before any shaft is trimmed — the same geometry
 * `archimateHeadLayer` paints. Non-archimate edges are absent from the map.
 */
export function archimateEdgeFragments(edges: readonly SceneEdgeModel[], options: ArchimateEdgeOptions): ReadonlyMap<string, string> {
  return renderArchimateShaftsByOccurrence(edges.flatMap((edge) => paintOf(edge, options) ?? []), options.bridges);
}

/**
 * Every archimate relation head of the scene, painted once and above all shafts. A shared fan's head
 * has one canonical geometry (one scale, one cut) shared by the painted head and every member shaft
 * from `archimateEdgeFragments`; the ink owner is the member with the lowest occurrence id, so the
 * result does not depend on the order of `edges` or on which member carries that id.
 */
export function archimateHeadLayer(edges: readonly SceneEdgeModel[], options: ArchimateEdgeOptions): string {
  return renderArchimateHeadLayer(edges.flatMap((edge) => paintOf(edge, options) ?? []));
}

/**
 * The archimate relations of the scene whose two heads had to shrink below the recognisable
 * minimum scale to fit their route (they meet, never overlap), planned with each shared fan's
 * canonical geometry — the same geometry `archimateEdgeFragments`/`archimateHeadLayer` paint.
 */
export function archimateEdgeDiagnostics(edges: readonly SceneEdgeModel[]): readonly ArchimateEdgeDiagnostic[] {
  return sparxEdgeDiagnostics(edges.flatMap((edge): ArchimateEdgePaint[] =>
    edge.archimate === undefined ? [] : [{ occurrence: edge.occurrence, points: edge.points, spec: edge.archimate }]));
}

/** The text slots a node's drawing cuts short (ellipsis), as overflow diagnostics. */
export function archimateNodeOverflow(document: SemanticDocument, node: SceneNodeModel, measure: CardLineMeasure): readonly ArchimateTextOverflow[] {
  return archimateTextOverflow(nodeInput(document, node, measure));
}
