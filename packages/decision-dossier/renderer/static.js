import { render } from "svelte/server"
import App from "./App.svelte"
import Figures from "./Figures.svelte"
import { drawingFrame, drawingVariant } from "./drawing.js"
import { nextStates, packStates, stateKey } from "./fold-states.js"

/** The drawing of every state one click away, so that no reader waits for a first fold. */
function storedStates(drawing, prefix, locale, frame, reuse) {
  const { containers, spacing } = frame
  const key = collapsed => stateKey(containers, collapsed)
  const states = new Map([[key(frame.collapsed), frame.svg]])
  const layOut = collapsed => {
    try {
      const { svg, problems } = drawingFrame(drawing, prefix, locale, { collapsed, spacing, reuse })
      return problems.length ? null : svg
    } catch {
      return null
    }
  }
  for (const collapsed of [[], containers, ...nextStates(drawing, frame)]) {
    if (!states.has(key(collapsed))) states.set(key(collapsed), layOut(collapsed))
  }
  // What no fold changes: a page then prepares its first state without working it out again.
  const { plan, cardFit } = reuse
  return { ...packStates(states), fixed: { plan, cardFit } }
}

export function renderPage(envelope, settings) {
  const dossier = envelope.root.document
  const blocks = [dossier.context, ...dossier.questions.flatMap(question => [question, ...question.options]), ...dossier.annexes ?? []]
  const figures = new Map()
  const problems = []
  const folds = {}
  for (const block of blocks) {
    for (const visual of block.visuals ?? []) {
      if (visual.kind === "diagram" || visual.component === "DiagramView") {
        const variants = []
        for (const variant of ["wide", "phone"]) {
          const drawing = drawingVariant(visual, variant)
          const prefix = "dossier-drawing-" + visual.id + "-" + variant
          const report = message => problems.push({ id: visual.id, variant, message })
          const reuse = { validated: false }
          try {
            const frame = drawingFrame(drawing, prefix, settings.locale, { reuse })
            for (const problem of frame.problems) report(problem)
            if (frame.containers.length) {
              const folded = drawingFrame(drawing, prefix, settings.locale, { collapsed: frame.containers, spacing: frame.spacing, reuse })
              for (const problem of folded.problems) report("Folded drawing: " + problem)
              if (!problems.length) folds[prefix] = storedStates(drawing, prefix, settings.locale, frame, reuse)
            }
            variants.push({ variant, drawing, frame })
          } catch (error) {
            report(error.message)
          }
        }
        figures.set(visual.id, "<div>" + render(Figures, { props: { visual, variants, locale: settings.locale } }).body + "</div>")
      }
    }
  }
  return { problems, folds, markup: problems.length ? "" : render(App, { props: { dossier, ...settings, figures } }).body }
}
