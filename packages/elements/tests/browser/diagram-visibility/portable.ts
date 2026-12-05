// Portable form: the standalone renderSceneSvg document injected inline inside
// the real Focus dossier viewport mount, served as a page (same query params
// as live.html). Like the built kit, the page carries the wide document on
// desktop and the phone document (`targetWidth: 390`) at phone width, chosen
// at load from the viewport the check is about to measure. The page CSS
// mutants therefore apply to it exactly like to the built dossier — the r6
// defect escaped because the SVG was mounted outside this page.
import { renderSceneSvg } from "@sentropic/diagram-canvas/diagram-render";
import { applyWitnessPageCss, attachWitnessAnimation, witnessLayoutInput, witnessParams } from "./scene.ts";

const { scene, mutant } = witnessParams();
applyWitnessPageCss(mutant);
if (mutant === "anim" || mutant === "anim-hidden") attachWitnessAnimation();
const narrow = window.innerWidth <= 480;
const { svg } = renderSceneSvg(witnessLayoutInput(scene, narrow), {
  title: scene === "focus-dossier" ? "Focus — SVG portable" : "Gouvernance — SVG portable",
});
document.getElementById("viewport")!.innerHTML = svg;
