/**
 * The figure's own strings, in French.
 *
 * `DiagramSceneFigure` speaks English by default — « Zoom in », « Fit »,
 * « View all », « Collapse … », « Legend » — and every one of those is a
 * visible button or an accessible name on the diagram pages. Each page used to
 * override only the flow strings, which left the camera bar and the fold
 * buttons in English; this module is the one place they are translated, so a
 * page mounts the figure with `labels={sceneLabels}` and nothing else.
 */
import type { DiagramSceneFigureProps } from "@sentropic/design-system-svelte";

/** Every label the figure takes, in French. */
export const sceneLabels: DiagramSceneFigureProps["labels"] = {
  navigator: "Navigation du scénario",
  step: "Étape",
  scenario: "Scénario",
  count: "{n}",
  node: "Composant",
  previous: "Étape précédente",
  next: "Étape suivante",
  allScenarios: "Tous les scénarios",
  controls: "Zoom",
  zoomIn: "Zoom avant",
  zoomOut: "Zoom arrière",
  fit: "Ajuster",
  viewAll: "Tout voir",
  fullscreen: "Plein écran",
  zoomLevel: (percent: number) => `Zoom ${percent} %`,
  viewport: "Schéma",
  expand: (title: string) => `Déplier ${title}`,
  collapse: (title: string) => `Replier ${title}`,
  contains: "contient",
  legend: "Légende des liens"
};
