export const protocol = 'pages.decision.v1'
export const proposalLimit = 8192

const encoder = new TextEncoder()
export const byteLength = value => encoder.encode(value).length
export const fields = (value, keys) => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key))

export function parseMessage(raw) {
  if (typeof raw !== 'string' || raw.length > proposalLimit || byteLength(raw) > proposalLimit) return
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
  const result = []
  function add(block, kind, label) {
    result.push(Object.freeze({ id: block.id, kind, label: [...label].slice(0, 100).join('') }))
  }
  function addBlock(block, label) {
    add(block, block.kind, label)
    for (const visual of block.visuals ?? []) {
      add(visual, 'visual', visual.data.title ?? visual.caption ?? visual.data.alt)
    }
  }
  addBlock(document.context, locale === 'fr' ? 'Contexte' : 'Context')
  for (const question of document.questions) {
    addBlock(question, question.shortTitle ?? question.question)
    for (const option of question.options) addBlock(option, option.label)
  }
  for (const annex of document.annexes ?? []) addBlock(annex, annex.title)
  return result
}

/** A review is scoped to one trusted document, mounted frame and publication version. */
export function createDecisionReview(document, { takeGesture, readOnly = false }) {
  const { ref, cursor } = document
  const blocks = new Map(listBlocks(document).map(block => [block.id, block]))
  const questions = new Map(document.questions.map(question => [question.id, Object.freeze({
    id: question.id, text: question.question, recommended: question.recommendedOptionId,
    ...(question.proof === undefined ? {} : { proof: question.proof }),
    options: Object.freeze(question.options.map(({ id, label }) => Object.freeze({ id, label }))),
  })]))
  let ready = false
  let closed = false
  let pending

  function receive(raw) {
    if (closed) return
    const message = parseMessage(raw)
    if (fields(message, ['type']) && message.type === 'ready' && !ready) {
      ready = true
      return { type: 'ready' }
    }
    if (!ready || readOnly || !['comment', 'propose'].includes(message?.type)) return
    if (!takeGesture() || pending) return
    if (fields(message, ['type', 'block']) && message.type === 'comment' && blocks.has(message.block)) {
      return { type: 'comment', block: blocks.get(message.block) }
    }
    if (!fields(message, ['type', 'ref', 'answers', 'note']) || message.type !== 'propose' ||
        message.ref !== ref || typeof message.note !== 'string' || !Array.isArray(message.answers) ||
        message.answers.length !== questions.size) return
    const answers = new Map()
    for (const row of message.answers) {
      if (!fields(row, ['question', 'option', 'note']) || typeof row.note !== 'string' || answers.has(row.question)) return
      const question = questions.get(row.question)
      if (!question || (row.option !== null && !question.options.some(option => option.id === row.option))) return
      answers.set(row.question, Object.freeze({ question: row.question, option: row.option, note: row.note }))
    }
    pending = Object.freeze({
      ref, cursor, answers: Object.freeze(Array.from(questions.keys(), id => answers.get(id))),
      note: message.note,
    })
    return { type: 'propose', snapshot: pending, questions: Object.freeze([...questions.values()]) }
  }

  function finish(snapshot) {
    if (!closed && pending && pending === snapshot) {
      pending = undefined
      return snapshot
    }
  }

  return {
    receive,
    confirm(snapshot) {
      if (pending?.answers.some(answer => answer.option !== null)) return finish(snapshot)
    },
    cancel(snapshot) { finish(snapshot) },
    close() { closed = true; pending = undefined },
  }
}

/** Bind after the frame loads. Rebind with a new session after navigation. */
export function connectDecisionFrame(frame, frameOrigin, document, options) {
  const origin = exactOrigin(frameOrigin)
  const target = frame.contentWindow
  if (!target || !frame.isConnected) throw new TypeError('Connect a mounted iframe.')
  const review = createDecisionReview(document, options)
  const { port1, port2 } = new MessageChannel()
  let ready = false
  let closed = false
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
    if (result) options.onMessage(result)
  }
  target.postMessage(protocol, origin, [port2])
  return {
    confirm: snapshot => active() ? review.confirm(snapshot) : undefined,
    cancel: snapshot => review.cancel(snapshot),
    state: (state, marks = []) => {
      if (active() && ready) port1.postMessage(JSON.stringify({ type: 'state', state, marks }))
    },
    close,
  }
}
