export { parseDossierText } from '@sentropic/diagram-canvas/decision-dossier'
export { planView } from '@sentropic/diagram-canvas/views'

import { dossierSceneInput } from '@sentropic/diagram-canvas/decision-dossier/scene'
import { layoutScene } from '@sentropic/diagram-canvas/diagramSceneModel'
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from '@sentropic/diagram-canvas/diagramCardModel'
import { phoneDiagnostics, textSizes } from './drawing-geometry.js'
import { drawingFrame, drawingVariant } from './drawing.js'
import { composesForPhone } from './phone-model.js'

export function layoutDossierScene(visual) {
  const { containers, ...input } = dossierSceneInput(visual)
  return layoutScene({ ...input, measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)) })
}

export { phoneDiagnostics }

/** Zones a drawing can fold, by the ids that `collapsed` accepts. */
export function foldableZones(visual) {
  if (visual.kind === 'diagram') return dossierSceneInput(visual).containers
  return [...new Set(visual.data.scene.cards.map(card => card.parent).filter(Boolean))]
}

/** Check the phone drawing at the narrowest supported screen, in its starting, folded and open states. */
export function phoneProblems(visual, option) {
  const drawing = drawingVariant(visual, 'phone')
  const frame = drawingFrame(drawing, 'check-' + visual.id, 'en', { option })
  if (!composesForPhone(drawing)) {
    const size = Math.min(...textSizes(frame.svg, option ? 262 : 290).values())
    return { problems: [], small: size < 11 ? size : undefined }
  }
  const states = frame.containers.length ? [frame, ...[frame.containers, []].map(collapsed =>
    drawingFrame(drawing, 'check-' + visual.id, 'en', { option, collapsed }))] : [frame]
  return { problems: [...new Set(states.flatMap(state => state.problems))] }
}
