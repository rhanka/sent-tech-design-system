// Inline form: the live DiagramSceneFigure mounted inside the real Focus
// dossier drawing mount, served as a page (?scene=governance|focus-dossier,
// ?mutant=hide-narrow|anim|anim-hidden).
import { mount } from "svelte";
import DiagramSceneFigure from "../../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import { applyWitnessPageCss, attachWitnessAnimation, witnessFigureProps, witnessParams } from "./scene.ts";

const { scene, mutant } = witnessParams();
applyWitnessPageCss(mutant);
if (mutant === "anim" || mutant === "anim-hidden") attachWitnessAnimation();
mount(DiagramSceneFigure, {
  target: document.getElementById("mount")!,
  props: witnessFigureProps(scene, window.innerWidth <= 480),
});
