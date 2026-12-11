import type { SceneLabelModel, SceneModel } from "@sentropic/diagram-canvas/diagramSceneModel";

/**
 * Owner r4: a link label's pill border takes the stroke width and ink of its
 * own link (the same var chains as the `.st-diagramSceneFigure-edge` rules),
 * in the scaled plane's world units. Bundle and ERD role labels keep the
 * neutral label border from the CSS fallback. Returned as a style suffix
 * (leading `;`), empty when the label keeps the neutral border.
 */
export function labelPillVars(scene: SceneModel | undefined, edgeLabel: SceneLabelModel): string {
  if (edgeLabel.bare === true) return ";--st-diagram-label-pill-width:0px";
  if (edgeLabel.bundle !== undefined || edgeLabel.erd === true || scene === undefined) return "";
  const edge = scene.edges.find((candidate) => candidate.occurrence === edgeLabel.occurrence);
  if (edge === undefined) return "";
  const linkColor = "var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))";
  const emphasisColor = "var(--st-component-diagramScene-linkEmphasisStroke, var(--st-semantic-border-interactive))";
  const edgeColor = "var(--st-component-diagramScene-edgeStroke, var(--st-semantic-border-strong))";
  const paint = (width: string, color: string) => `;--st-diagram-label-pill-width:${width};--st-diagram-label-pill-color:${color}`;
  if (scene.processConnectors === true) {
    return paint("var(--st-component-diagramScene-processStrokeWidth, 2.5px)", edge.emphasis === "emphasis" ? emphasisColor : edgeColor);
  }
  if (edge.r7 === true) {
    if (edge.emphasis === "emphasis") return paint("var(--st-diagram-link-emphasis-stroke-width, var(--st-component-diagramScene-linkEmphasisStrokeWidth, 5px))", emphasisColor);
    if (edge.arrowhead === "none") return paint("var(--st-diagram-link-related-stroke-width, var(--st-component-diagramScene-linkRelatedStrokeWidth, 3.5px))", linkColor);
    return paint("var(--st-diagram-link-stroke-width, var(--st-component-diagramScene-linkStrokeWidth, 3.5px))", linkColor);
  }
  return paint("var(--st-component-diagramZone-borderWidth, 1.5px)", edgeColor);
}
