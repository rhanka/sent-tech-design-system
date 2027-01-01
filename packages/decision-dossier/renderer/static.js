import { render } from "svelte/server"
import App from "./App.svelte"
import Figures from "./Figures.svelte"
import { drawingFrame, drawingVariant } from "./drawing.js"
import { phoneCards } from "./phone-cards.js"

export function renderPage(envelope, settings) {
  const dossier = envelope.root.document
  const blocks = [dossier.context, ...dossier.questions.flatMap(question => [question, ...question.options]), ...dossier.annexes ?? []]
  const figures = new Map()
  const problems = []
  for (const block of blocks) {
    for (const visual of block.visuals ?? []) {
      if (visual.kind === "diagram" || visual.component === "DiagramView") {
        const drawing = drawingVariant(visual)
        const prefix = "dossier-drawing-" + visual.id + "-wide"
        const report = message => problems.push({ id: visual.id, variant: "wide", message })
        try {
          const frame = drawingFrame(drawing, prefix, settings.locale)
          for (const problem of frame.problems) report(problem)
          if (frame.containers.length) {
            const folded = drawingFrame(drawing, prefix, settings.locale, { collapsed: frame.containers })
            for (const problem of folded.problems) report("Folded drawing: " + problem)
          }
          const props = { visual, drawing, frame, cards: phoneCards(visual), locale: settings.locale }
          figures.set(visual.id, "<div>" + render(Figures, { props }).body + "</div>")
        } catch (error) {
          report(error.message)
        }
      }
    }
  }
  return { problems, markup: problems.length ? "" : render(App, { props: { dossier, ...settings, figures } }).body }
}
