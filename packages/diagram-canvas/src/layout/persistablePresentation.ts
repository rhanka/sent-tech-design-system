import { isPresentationContractV2Pin, type DiagramPresentation, type RelationPresentation } from "@sentropic/diagram-core";

/** Keep the derived compact-card default out of the closed @1 schema. */
export const implicitTitle = Symbol();
/** Distinguish a resolved view default from an occurrence's own anatomy. */
export const inheritedAnatomy = "inheritedAnatomy";

/**
 * Strip transient canvas-only stamps (`anatomy`, `depth`, `depthParityStart`,
 * `legacyFooterCaption`, `edgeLabelWrap`, authored border status and `align` under `@1`) before persisting `presentation.diagram` on the
 * emitted `ViewDocument`, so every laid-out view passes `validateView`.
 */
export function persistableDiagramPresentation(
  presentation: DiagramPresentation & {
    readonly relations?: Readonly<Record<string, RelationPresentation>>;
    readonly edgeLabelWrap?: "legacy";
  },
  authored = false,
): DiagramPresentation {
  const allowsAlign =
    presentation.contractPin !== undefined &&
    isPresentationContractV2Pin(presentation.contractPin);
  const entities: Record<string, DiagramPresentation["entities"][string]> = {};
  for (const [key, entry] of Object.entries(presentation.entities)) {
    const record = entry as unknown as Record<PropertyKey, unknown>;
    const cleanEntry: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(record)) {
      if (field === "completeTitle" && record[implicitTitle]) continue;
      if (authored && ["proposed", "status", "foldSide", "groupingEdge", "joinNext"].includes(field)) continue;
      if (["bandLayer", "columnCount", "layerLegend", "concept", "stageShape", "fixedComponent", "surfaceTint", "titlePriority"].includes(field)) continue;
      if (field === "anatomy" || field === inheritedAnatomy || field === "depth" || field === "depthParityStart" || field === "legacyFooterCaption") continue;
      if (field === "align" && !allowsAlign) continue;
      cleanEntry[field] = value;
    }
    entities[key] = cleanEntry as unknown as DiagramPresentation["entities"][string];
  }
  const { relations: _transientRelations, edgeLabelWrap: _edgeLabelWrap, ...base } = presentation;
  void _transientRelations;
  void _edgeLabelWrap;
  return { ...base, entities };
}
