import { createDecisionReview } from '../host.mjs'
import { relayDecisionPort } from '../relay.mjs'

const byId = id => document.getElementById('demo-' + id)
const data = JSON.parse(document.getElementById('dossier-data').textContent)
const reviewDialog = byId('review')
const commentDialog = byId('comment')
const { port1: host, port2: frame } = new MessageChannel()
let gestureAt = -Infinity
let current
let phase
let sentProposal
const states = [
  ['sent', 'Envoyé · aucune session à l’écoute', ['nobody']],
  ['transmitted', 'Transmis', []],
  ['taken', 'En cours · sans nouvelles récentes', ['silent']],
  ['answered', 'Répondu', []],
  ['closed', 'Fermé', []],
]

document.addEventListener('click', event => {
  if (event.isTrusted && event.target.closest('#dossier button')) gestureAt = performance.now()
}, { capture: true })
const review = createDecisionReview(data.envelope.root.document, {
  takeGesture() {
    const recent = performance.now() - gestureAt < 1000
    gestureAt = -Infinity
    return recent
  },
})

function showReview(message) {
  current = message
  const { snapshot, questions } = message
  byId('answers').replaceChildren(...snapshot.answers.map((answer, index) => {
    const item = document.createElement('li')
    const title = document.createElement('strong')
    const choice = document.createElement('p')
    const note = document.createElement('p')
    title.textContent = questions[index].text
    choice.textContent = questions[index].options.find(option => option.id === answer.option)?.label ??
      'Question ouverte'
    note.textContent = answer.note
    item.append(title, choice, note)
    return item
  }))
  byId('note').textContent = snapshot.note
  reviewDialog.showModal()
}

host.onmessage = event => {
  if (!event.isTrusted || event.ports.length) return
  const message = review.receive(event.data)
  if (message?.type === 'propose') {
    host.postMessage(JSON.stringify({ type: 'accepted', proposal: message.proposal }))
    showReview(message)
  }
  if (message?.type === 'comment') {
    byId('comment-block').textContent = message.block.label
    byId('comment-note').value = ''
    commentDialog.showModal()
  }
}
function showState(index) {
  phase = index
  const [state, label, marks] = states[phase]
  host.postMessage(JSON.stringify({ type: 'state', proposal: sentProposal, state, marks }))
  byId('state').textContent = label
  byId('next').hidden = phase === states.length - 1
}
byId('send').onclick = event => {
  if (event.isTrusted && current && review.confirm(current.snapshot)) {
    sentProposal = current.proposal
    showState(0)
    reviewDialog.close()
  }
}
byId('back').onclick = () => reviewDialog.close()
reviewDialog.addEventListener('close', () => {
  if (current) review.cancel(current.snapshot)
  current = undefined
})
byId('next').onclick = () => showState(phase + 1)
byId('comment-close').onclick = () => commentDialog.close()
relayDecisionPort(frame)
