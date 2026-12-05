// Shared wiring for the diagram-link paint visibility witness pages.
// Both pages are served over HTTP by diagram-visibility.browser.test.mjs and
// mirror the real Focus dossier mount (`st-dossier__diagramDrawing`), so the
// mutants below are ordinary page CSS that a naive whole-image check would
// miss but the mask-scoped check must catch.
import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { compileTheme, sentTechTheme } from "@sentropic/design-system-themes";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "@sentropic/diagram-canvas/diagramCardModel";
import type { DiagramSceneFigureProps, SceneLayoutInput } from "@sentropic/diagram-canvas/diagramSceneModel";
import readmeOverview from "../../../../diagram-canvas/tests/layout/dc2a/fixtures/owner/readme-overview.json";
import { ownerFixtureInput, type OwnerFixture } from "../../../../diagram-canvas/test-support/ownerFixtureInput.ts";
import { r7ConnectorsFixture } from "../../../../diagram-canvas/test-support/r7ConnectorsFixture.ts";

export type WitnessScene = "governance" | "focus-dossier";
export type WitnessMutant = "none" | "hide-narrow" | "anim" | "anim-hidden";

export function witnessParams(): { scene: WitnessScene; mutant: WitnessMutant } {
  const params = new URLSearchParams(location.search);
  const scene = params.get("scene");
  const mutant = params.get("mutant") ?? "";
  if (scene !== null && scene !== "governance" && scene !== "focus-dossier") throw new Error(`Unknown ?scene: ${scene}`);
  if (!["", "hide-narrow", "anim", "anim-hidden"].includes(mutant)) throw new Error(`Unknown ?mutant: ${mutant}`);
  return { scene: scene === "focus-dossier" ? "focus-dossier" : "governance", mutant: mutant as WitnessMutant };
}

/**
 * Page-CSS mutants. `hide-narrow` is the r6 defect verbatim: a phone-width
 * rule hiding strokes inside the real dossier mount. `anim` adds an unrelated
 * animation near the drawing (CSS keyframes plus SMIL) that a whole-image
 * paint count would credit to a stroke. `anim-hidden` keeps that animation
 * while hiding strokes at every width: the check must still fail.
 */
export const WITNESS_MUTANT_CSS: Record<WitnessMutant, string> = {
  none: "",
  "hide-narrow": "@media (max-width:480px){.st-dossier__diagramDrawing [data-scene-edge]{display:none}}",
  anim: "",
  "anim-hidden": ".st-dossier__diagramDrawing [data-scene-edge]{stroke:transparent}",
};

/** The live figure props for the witness scenes (the Focus dossier live form). */
export function witnessFigureProps(scene: WitnessScene, narrow: boolean): DiagramSceneFigureProps {
  if (scene === "focus-dossier") {
    return {
      ...r7ConnectorsFixture(false),
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      // The DS first-paint harness mounts the r7 figure framed; framing keeps
      // every stroke on screen at both viewports, which is what the paint
      // check measures.
      fitToWindow: true,
      targetWidth: narrow ? 390 : undefined,
      title: "Focus — figure vive",
    };
  }
  return {
    ...ownerFixtureInput(readmeOverview as unknown as OwnerFixture, "readme-overview", false),
    fitToWindow: true,
    targetWidth: narrow ? 390 : undefined,
    title: "Gouvernance — figure vive",
  };
}

/**
 * The standalone `renderSceneSvg` input for the witness scenes (the portable
 * form). The served dossier carries two portable documents — wide
 * (`DEFAULT_SCENE_TARGET_WIDTH`) and phone (`FOCUS_NARROW_TARGET_WIDTH`, 390):
 * the page picks per viewport, exactly like the built kit.
 */
export function witnessLayoutInput(scene: WitnessScene, narrow: boolean): SceneLayoutInput {
  if (scene === "focus-dossier") {
    const { document, presentation } = r7ConnectorsFixture(false);
    return {
      document,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
      collapsed: [],
      ...(narrow ? { targetWidth: 390 } : {}),
    };
  }
  return {
    ...(ownerFixtureInput(readmeOverview as unknown as OwnerFixture, "readme-overview", false) as unknown as SceneLayoutInput),
    ...(narrow ? { targetWidth: 390 } : {}),
  };
}

/** Apply the DS theme like every consumer page, plus the mutant CSS under test. */
export function applyWitnessPageCss(mutant: WitnessMutant): void {
  const style = document.createElement("style");
  style.textContent = `${compileTheme(sentTechTheme)}\n${WITNESS_MUTANT_CSS[mutant]}`;
  document.head.append(style);
}

/**
 * The unrelated animation: a pulsing badge fixed over the page plus a SMIL
 * `<animate>` rectangle inside the drawing's SVG. Frozen by the check, it must
 * never be credited to any link stroke.
 */
export function attachWitnessAnimation(): void {
  const badge = document.createElement("div");
  badge.className = "ds-visibility-anim-badge";
  badge.setAttribute("aria-hidden", "true");
  const overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  overlay.setAttribute("class", "ds-visibility-anim-svg");
  overlay.setAttribute("width", "30");
  overlay.setAttribute("height", "30");
  overlay.setAttribute("aria-hidden", "true");
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  rect.setAttribute("x", "1");
  rect.setAttribute("y", "1");
  rect.setAttribute("width", "28");
  rect.setAttribute("height", "28");
  rect.setAttribute("rx", "4");
  rect.setAttribute("fill", "#0ea5e9");
  const animate = document.createElementNS("http://www.w3.org/2000/svg", "animate");
  animate.setAttribute("attributeName", "opacity");
  animate.setAttribute("values", "0.85;0.15;0.85");
  animate.setAttribute("dur", "0.5s");
  animate.setAttribute("repeatCount", "indefinite");
  rect.append(animate);
  overlay.append(rect);
  const style = document.createElement("style");
  style.textContent = [
    ".ds-visibility-anim-badge{position:fixed;top:8px;right:8px;width:34px;height:34px;border-radius:4px;",
    "background:#0ea5e9;opacity:.9;animation:ds-visibility-pulse .5s steps(2,end) infinite}",
    "@keyframes ds-visibility-pulse{50%{opacity:.2}}",
    ".ds-visibility-anim-svg{position:fixed;top:52px;right:8px}",
  ].join("");
  document.head.append(style);
  document.body.append(badge, overlay);
}
