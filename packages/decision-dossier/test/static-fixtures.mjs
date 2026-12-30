import { readFile } from 'node:fs/promises'
import example from '../example/greenhouse.json' with { type: 'json' }
import native from './fixtures/native-diagram.json' with { type: 'json' }

export { example }
export const imageBaseDir = new URL('../example/', import.meta.url)

export function largeExample() {
  const input = structuredClone(example)
  const document = input.root.document
  const drawings = document.context.visuals.filter(visual => visual.component === 'DiagramView')
  for (let index = 1; index <= 8; index++) {
    document.annexes.push({
      id: 'static-annex-' + index,
      title: 'Water supply ' + index,
      kind: 'annex',
      body: '| Place | Notes |\n| --- | --- |\n| Tank | Check the gauge. |',
      visuals: [
        ...drawings.map(visual => ({ ...visual, id: visual.id + '-' + index })),
        { ...native, id: native.id + '-' + index },
      ],
    })
  }
  document.annexes.push({
    id: 'last-paragraph', kind: 'annex', title: 'Follow-up',
    body: 'Read the gauge again at the next inspection.',
  })
  return input
}

// The local acceptance fixture uses the earlier dossier format. Keep its
// section order and the four scene documents, and map its question to v2.
export async function fromV5(path) {
  const source = JSON.parse(await readFile(path, 'utf8'))
  const question = source.sections.find(section => section.question)
  const choices = source.sections.find(section => section.questionId === question.id)
  const read = source.sections.filter(section => section.markdown || section.scene)
  const first = read.shift()
  const { ownerRequestQuote, stakes, readingBudgetMinutes, glossary = [] } = source.readability ?? {}
  const contextBody = [
    readingBudgetMinutes && `Temps de lecture estimé · ${readingBudgetMinutes} min`,
    ownerRequestQuote && `## Ta demande\n\n« ${ownerRequestQuote} »`,
    stakes,
    glossary.length && ['## Glossaire', ...glossary.map(({ term, definition }) => `- **${term}** · ${definition}`)].join('\n'),
    first.markdown,
  ].filter(Boolean).join('\n\n')
  const annexes = read.map(section => {
    const heading = /^(?:#{1,6}) ([^\r\n]+)\r?\n/.exec(section.markdown ?? '')
    return {
      id: 'section-' + section.id,
      kind: 'annex',
      title: section.alt ?? heading?.[1] ?? section.id.replaceAll('-', ' '),
      ...(section.markdown ? { body: section.markdown.slice(heading?.[0].length ?? 0).trim() } : {
        visuals: [{ id: section.id, kind: 'diagram', title: section.alt, alt: section.alt, scene: section.scene }],
      }),
    }
  })
  return {
    contract: '2.0',
    root: {
      id: 'root',
      component: 'DecisionDossier',
      document: {
        ref: source.ref, cursor: source.cursor, title: source.title, subject: source.subject,
        context: { id: first.id, kind: 'context', body: contextBody },
        questions: [{
          kind: 'question', id: question.id, question: question.question, body: question.context,
          recommendation: question.recommendedAnswer, recommendedOptionId: question.recommendedOptionId,
          options: choices.options.map(({ id, label, body, consequence }) =>
            ({ kind: 'option', id, label, body, consequence })),
        }],
        annexes,
      },
    },
  }
}
