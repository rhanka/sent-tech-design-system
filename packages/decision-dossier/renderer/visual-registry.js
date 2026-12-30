import { createDossierVisualRegistry } from "@sentropic/diagram-canvas/decision-dossier";
import DecisionDossierImage from "../../components-svelte/src/lib/DecisionDossierImage.svelte";
import DecisionDossierDiagram from "../../components-svelte/src/lib/DecisionDossierDiagram.svelte";
import DecisionDossierSlot from "../../components-svelte/src/lib/DecisionDossierSlot.svelte";

export const BUILT_IN_VISUALS = createDossierVisualRegistry({
  image: DecisionDossierImage,
  diagram: DecisionDossierDiagram,
  component: DecisionDossierSlot,
});
export const BUILT_IN_CHARTS = {};
