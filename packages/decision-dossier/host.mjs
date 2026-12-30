import validateStructure from './dist/structure.mjs'
import { hasHiddenCharacters } from './declaration.mjs'

export const protocol = 'pages.decision.v1'
export const proposalLimit = 65_536

const encoder = new TextEncoder()
export const byteLength = value => encoder.encode(value).length
const tooLarge = raw => raw.length > proposalLimit || byteLength(raw) > proposalLimit
export const fields = (value, keys) => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key))

export function parseMessage(raw) {
  if (typeof raw !== 'string' || tooLarge(raw)) return
  try { return JSON.parse(raw) } catch { return undefined }
}

export function exactOrigin(value) {
  try {
    const url = new URL(value)
    if (['http:', 'https:'].includes(url.protocol) && url.origin === value) return value
  } catch { /* Invalid URL. */ }
  throw new TypeError('Supply an exact HTTP(S) origin.')
}

export function listBlocks(document, locale = 'en') {
  function invalid(path, correction) {
    return Object.assign(new Error(`Supply the document from a checked contract 2.0 envelope (envelope.root.document). ${correction}`), {
      code: 'invalid-dossier-document', path,
    })
  }
  if (!validateStructure({ contract: '2.0', root: { id: 'root', component: 'DecisionDossier', document } })) {
    const { instancePath, params } = validateStructure.errors[0]
    const field = params.missingProperty ?? params.unevaluatedProperty
    const path = instancePath + (field ? '/' + field.replaceAll('~', '~0').replaceAll('/', '~1') : '')
    throw invalid(path, `Correct the field at ${path || '/root/document'}.`)
  }
  const result = []
  const ids = new Set()
  function add(block, kind, label, path) {
    const key = block.id.toLowerCase()
    if (ids.has(key)) throw invalid(path + '/id', `Use a unique block ID instead of ${block.id}, ignoring case.`)
    ids.add(key)
    result.push(Object.freeze({ id: block.id, kind, label: [...label].slice(0, 100).join('') }))
  }
  function addBlock(block, label, path) {
    add(block, block.kind, label, path)
    for (const [index, visual] of (block.visuals ?? []).entries()) {
      const title = visual.kind === 'diagram' ? visual.title : visual.data.title ?? visual.caption ?? visual.data.alt
      add(visual, 'visual', title, path + '/visuals/' + index)
    }
  }
  const path = '/root/document'
  addBlock(document.context, locale === 'fr' ? 'Contexte' : 'Context', path + '/context')
  for (const [index, question] of document.questions.entries()) {
    const questionPath = path + '/questions/' + index
    if (!question.options.some(option => option.id === question.recommendedOptionId)) {
      throw invalid(questionPath + '/recommendedOptionId', 'Use an option ID from this question as the recommendation.')
    }
    addBlock(question, question.shortTitle ?? question.question, questionPath)
    for (const [optionIndex, option] of question.options.entries()) {
      addBlock(option, option.label, questionPath + '/options/' + optionIndex)
    }
  }
  for (const [index, annex] of (document.annexes ?? []).entries()) addBlock(annex, annex.title, path + '/annexes/' + index)
  return result
}

/** A review is scoped to one trusted document, mounted frame and publication version. */
export function createDecisionReview(document, options) {
  const blocks = new Map(listBlocks(document).map(block => [block.id, block]))
  if (typeof options?.takeGesture !== 'function') throw invalidOptions('Supply a takeGesture callback.')
  const { takeGesture, readOnly = false } = options
  const { ref, round } = document
  const questions = new Map(document.questions.map(question => [question.id, Object.freeze({
    id: question.id, text: question.question, recommended: question.recommendedOptionId,
    options: Object.freeze(question.options.map(({ id, label, consequence }) => Object.freeze({ id, label, consequence }))),
  })]))
  let ready = false
  let closed = false
  let pending
  let proposal = 0

  function receive(raw) {
    if (closed) return
    if (ready && !readOnly && typeof raw === 'string' && tooLarge(raw)) {
      return { type: 'refused', code: 'too_large' }
    }
    const message = parseMessage(raw)
    if (fields(message, ['type']) && message.type === 'ready' && !ready) {
      ready = true
      return { type: 'ready' }
    }
    if (!ready || readOnly) return
    if (pending) return
    if (message?.type === 'comment') {
      if (!fields(message, ['type', 'block'])) return
      const block = blocks.get(message.block)
      if (block && takeGesture()) return { type: 'comment', block }
      return
    }
    if (!fields(message, ['type', 'ref', 'round', 'answers', 'note']) || message.type !== 'propose' ||
        message.ref !== ref || message.round !== round || typeof message.note !== 'string' || !Array.isArray(message.answers) ||
        message.answers.length !== questions.size) return
    const answers = new Map()
    for (const row of message.answers) {
      if (!fields(row, ['question', 'option', 'note']) || typeof row.note !== 'string' || answers.has(row.question)) return
      const question = questions.get(row.question)
      if (!question || (row.option !== null && !question.options.some(option => option.id === row.option))) return
      answers.set(row.question, Object.freeze({ question: row.question, option: row.option, note: row.note }))
    }
    const ordered = Object.freeze(Array.from(questions.keys(), id => answers.get(id)))
    if (hasHiddenCharacters(message.note) || ordered.some(answer => hasHiddenCharacters(answer.note))) {
      return { type: 'refused', code: 'hidden_characters' }
    }
    if (!ordered.some(answer => answer.option !== null)) return { type: 'refused', code: 'nothing_chosen' }
    if (!takeGesture()) return
    pending = Object.freeze({
      ref, round, answers: ordered, note: message.note,
    })
    return { type: 'propose', proposal: ++proposal, snapshot: pending, questions: Object.freeze([...questions.values()]) }
  }

  function finish(snapshot) {
    if (!closed && pending && pending === snapshot) {
      pending = undefined
      return snapshot
    }
  }

  return {
    receive,
    confirm: finish,
    cancel(snapshot) { finish(snapshot) },
    close() { closed = true; pending = undefined },
  }
}

function invalidOptions(message) {
  return Object.assign(new Error(message), { code: 'invalid-dossier-host-options' })
}

/** Bind after the frame loads. Rebind with a new session after navigation. */
export function connectDecisionFrame(frame, frameOrigin, document, options) {
  const review = createDecisionReview(document, options)
  if (typeof options.onMessage !== 'function') throw invalidOptions('Supply an onMessage callback.')
  const origin = exactOrigin(frameOrigin)
  const target = frame.contentWindow
  if (!target || !frame.isConnected) throw new TypeError('Connect a mounted iframe.')
  const { port1, port2 } = new MessageChannel()
  let ready = false
  let closed = false
  const proposals = new WeakMap()
  const active = () => !closed && frame.isConnected && frame.contentWindow === target

  function close() {
    if (closed) return
    closed = true
    review.close()
    frame.removeEventListener('load', close)
    port1.close()
  }

  frame.addEventListener('load', close)
  port1.onmessage = event => {
    if (!active() || !event.isTrusted || event.ports.length) return
    const result = review.receive(event.data)
    if (result?.type === 'ready') ready = true
    if (result?.type === 'propose') {
      proposals.set(result.snapshot, result.proposal)
      port1.postMessage(JSON.stringify({ type: 'accepted', proposal: result.proposal }))
    }
    if (result) options.onMessage(result)
  }
  target.postMessage(protocol, origin, [port2])
  return {
    confirm: snapshot => active() ? review.confirm(snapshot) : undefined,
    cancel: snapshot => review.cancel(snapshot),
    state: (snapshot, state, marks = [], reason) => {
      const proposal = proposals.get(snapshot)
      if (active() && ready && proposal) port1.postMessage(JSON.stringify({ type: 'state', proposal, state, marks, reason }))
    },
    close,
  }
}
