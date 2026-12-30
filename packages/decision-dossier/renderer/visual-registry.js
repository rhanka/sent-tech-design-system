import { createDossierVisualRegistry } from "@sentropic/diagram-canvas/decision-dossier";
import DecisionDossierImage from "../../components-svelte/src/lib/DecisionDossierImage.svelte";
import DecisionDossierSlot from "../../components-svelte/src/lib/DecisionDossierSlot.svelte";

export const BUILT_IN_VISUALS = createDossierVisualRegistry({
  image: DecisionDossierImage,
  component: DecisionDossierSlot,
});
export const BUILT_IN_CHARTS = {};
