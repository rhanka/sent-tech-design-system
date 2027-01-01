import { render } from "svelte/server"
import App from "./App.svelte"
import Figures from "./Figures.svelte"
import { drawingFrame, drawingVariant } from "./drawing.js"
import { withoutControls } from "./live-controls.js"

export function renderPage(envelope, settings) {
  const dossier = envelope.root.document
  const blocks = [dossier.context, ...dossier.questions.flatMap(question => [question, ...question.options]), ...dossier.annexes ?? []]
  const figures = new Map()
  const problems = []
  const options = new Set(dossier.questions.flatMap(question => question.options))
  for (const block of blocks) {
    for (const visual of block.visuals ?? []) {
      if (visual.kind === "diagram" || visual.component === "DiagramView") {
        const variants = []
        for (const variant of ["wide", "phone"]) {
          const drawing = drawingVariant(visual, variant)
          const prefix = "dossier-drawing-" + visual.id + "-" + variant
          const report = message => problems.push({ id: visual.id, variant, message })
          try {
            const frame = drawingFrame(drawing, prefix, settings.locale, { option: options.has(block) })
            for (const problem of frame.problems) report(problem)
            // Check has already walked the fold states of a phone composition.
            if (frame.containers.length && !frame.composed) {
              const states = [["Folded", frame.containers], ...frame.collapsed.length ? [["Open", []]] : []]
              for (const [name, collapsed] of states) {
                const state = drawingFrame(drawing, prefix, settings.locale, { collapsed, option: options.has(block) })
                for (const problem of state.problems) report(name + " drawing: " + problem)
              }
            }
            variants.push({ variant, drawing, frame: { ...frame, svg: withoutControls(frame.svg) } })
          } catch (error) {
            report(error.message)
          }
        }
        figures.set(visual.id, "<div>" + render(Figures, { props: { visual, variants, locale: settings.locale } }).body + "</div>")
      }
    }
  }
  return { problems, markup: problems.length ? "" : render(App, { props: { dossier, ...settings, figures } }).body }
}
