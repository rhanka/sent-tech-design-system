/**
 * The one scene the approved `lifecycle-<mode>.json` references were taken
 * from: `lifecycle.test.ts` renders it for the regression, and the references
 * on disk are its resolved light and dark forks.
 */
import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import {
  shippedSceneBindings,
  shippedSceneRegistry,
  type ScenePresentation,
} from "../../src/presentation/diagramSceneModel.js";

const emptyPresentation: ScenePresentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: [],
};

/** Render the reference scene with the shipped bindings at the Focus column width. */
export function lifecycleSvg(document: SemanticDocument, targetWidth = 640): string {
  return renderSceneSvg(
    {
      document,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      presentation: emptyPresentation,
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth,
    },
    { title: "Lifecycle" },
  ).svg;
}
