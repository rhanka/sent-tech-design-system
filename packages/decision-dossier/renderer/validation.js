export { parseDossierText } from '@sentropic/diagram-canvas/decision-dossier'
export { planView } from '@sentropic/diagram-canvas/views'

import { dossierSceneInput } from '@sentropic/diagram-canvas/decision-dossier/scene'
import { layoutScene } from '@sentropic/diagram-canvas/diagramSceneModel'
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from '@sentropic/diagram-canvas/diagramCardModel'

/** Zones of a native drawing that a reader can fold, by occurrence id. */
export const foldableZones = visual => dossierSceneInput(visual).containers

export function layoutDossierScene(visual) {
  const { containers, ...input } = dossierSceneInput(visual)
  return layoutScene({ ...input, measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)) })
}
