import { createDossierVisualRegistry } from "@sentropic/diagram-canvas/decision-dossier";
import type { Component } from "svelte";
import AreaChart from "./AreaChart.svelte";
import BarChart from "./BarChart.svelte";
import DecisionDossierChart from "./DecisionDossierChart.svelte";
import DecisionDossierDiagram from "./DecisionDossierDiagram.svelte";
import DecisionDossierImage from "./DecisionDossierImage.svelte";
import DecisionDossierSlot from "./DecisionDossierSlot.svelte";
import DonutChart from "./DonutChart.svelte";
import LineChart from "./LineChart.svelte";
import StackedBarChart from "./StackedBarChart.svelte";
import type { DossierComponentMap, DossierVisualProps } from "./decision-dossier.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DossierVisualRenderer = Component<DossierVisualProps<any>>;

export const BUILT_IN_VISUALS = createDossierVisualRegistry<DossierVisualRenderer>({
  diagram: DecisionDossierDiagram,
  chart: DecisionDossierChart,
  image: DecisionDossierImage,
  component: DecisionDossierSlot,
});
export const BUILT_IN_CHARTS: DossierComponentMap = {
  area: AreaChart,
  bar: BarChart,
  donut: DonutChart,
  line: LineChart,
  "stacked-bar": StackedBarChart,
};
