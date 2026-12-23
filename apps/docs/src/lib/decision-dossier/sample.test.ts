import { dossierSceneInput } from "@sentropic/diagram-canvas/decision-dossier/scene";
import { validateDossier, type DossierDiagramVisual, type DossierVisual } from "@sentropic/diagram-canvas/decision-dossier";
import { layoutScene, type SceneLayoutInput } from "@sentropic/diagram-canvas/diagramSceneModel";
import { describe, expect, it } from "vitest";
import { sampleDossier } from "./sample";

const kinds = (visuals: readonly DossierVisual[] | undefined) => (visuals ?? []).map((visual) => visual.kind);
const diagrams = [sampleDossier.context, ...(sampleDossier.annexes ?? [])]
  .flatMap((block) => block?.visuals ?? [])
  .filter((visual): visual is DossierDiagramVisual => visual.kind === "diagram");

/** One line per text: enough to know whether the engine accepts the scene. */
const measureLines: SceneLayoutInput["measureLines"] = ({ text }) => ({ lines: [text], overflow: false }) as never;

describe("the sample dossier of the docs page", () => {
  it("is valid and raises no writing advice", () => {
    expect(validateDossier(sampleDossier)).toMatchObject({ ok: true, advice: [] });
  });

  it("shows a diagram, a chart, an image and a live component at different levels", () => {
    const [storage] = sampleDossier.questions;
    expect(kinds(sampleDossier.context?.visuals)).toEqual(["diagram"]);
    expect(kinds(storage?.visuals)).toEqual(["chart"]);
    expect(kinds(storage?.options[0]?.visuals)).toEqual(["image"]);
    expect(kinds(sampleDossier.annexes?.[0]?.visuals)).toEqual(["component"]);
  });

  it.each(diagrams.map((visual) => [(visual.scene.profileRefs as string[]).join(), visual] as const))("lays out the %s scene", (_profile, visual) => {
    const { containers, ...input } = dossierSceneInput(visual);
    for (const collapsed of [input.collapsed, containers]) {
      const result = layoutScene({ ...input, collapsed, measureLines });
      expect(result.status, JSON.stringify(result).slice(0, 400)).toBe("laid-out");
    }
  });
});
