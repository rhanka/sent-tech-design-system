import { byteLength, exactOrigin, fields, parseMessage, proposalLimit, protocol } from './host.mjs'

/** The injected Pages script owns the port. The dossier only sees DOM events. */
export function installDecisionRelay(parentOrigin) {
  const origin = exactOrigin(parentOrigin)
  const parent = window.parent
  let stop
  function greet(event) {
    if (!event.isTrusted || parent === window || event.source !== parent || event.origin !== origin ||
        event.data !== protocol || event.ports.length !== 1) return
    event.stopImmediatePropagation()
    window.removeEventListener('message', greet, true)
    stop = relayDecisionPort(event.ports[0])
  }
  window.addEventListener('message', greet, true)
  return () => {
    window.removeEventListener('message', greet, true)
    stop?.()
  }
}

// The file demo uses the same port exchange in one document, which has no HTTP origin.
export function relayDecisionPort(port) {
  let state
  let proposal = 0
  function replayState() {
    document.dispatchEvent(new CustomEvent('st-dossier-state', { detail: state ?? null }))
  }
  function forward(event) {
    const intent = event.detail
    if (!fields(intent, ['event', 'name', 'target', 'context']) || intent.event !== 'intent') return
    const { name, context } = intent
    if (!(name === 'propose' && fields(context, ['ref', 'round', 'answers', 'note'])) &&
        !(name === 'comment' && fields(context, ['block']))) return
    const raw = JSON.stringify({ type: name, ...context })
    if (byteLength(raw) > proposalLimit) {
      document.dispatchEvent(new CustomEvent('st-dossier-relay-refusal', { detail: 'too_large' }))
      return
    }
    // Already published renderers clear their status before dispatching the intent.
    if (name === 'propose' && state) replayState()
    port.postMessage(raw)
  }
  function receive(event) {
    if (!event.isTrusted || event.ports.length) return
    const message = parseMessage(event.data)
    if (fields(message, ['type', 'proposal']) && message.type === 'accepted' &&
        Number.isSafeInteger(message.proposal) && message.proposal > proposal) {
      proposal = message.proposal
      state = undefined
      replayState()
      return
    }
    const keys = ['type', 'proposal', 'state', 'marks']
    if (message?.reason !== undefined) keys.push('reason')
    if (fields(message, keys) && message.type === 'state' && proposal > 0 && message.proposal === proposal &&
        typeof message.state === 'string' && Array.isArray(message.marks) &&
        (message.reason === undefined || typeof message.reason === 'string') &&
        message.marks.every(mark => typeof mark === 'string')) {
      state = { state: message.state, marks: message.marks, reason: message.reason }
      replayState()
    }
  }
  document.addEventListener('st-intent', forward)
  document.addEventListener('st-dossier-state-request', replayState)
  port.addEventListener('message', receive)
  port.start()
  port.postMessage(JSON.stringify({ type: 'ready' }))
  document.documentElement.setAttribute('data-dossier-hosted', '')
  return () => {
    document.removeEventListener('st-intent', forward)
    document.removeEventListener('st-dossier-state-request', replayState)
    port.close()
    document.documentElement.removeAttribute('data-dossier-hosted')
  }
}
