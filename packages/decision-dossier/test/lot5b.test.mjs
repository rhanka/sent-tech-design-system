import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import schema from '../DecisionDossier.v2.json' with { type: 'json' }
import input from '../example/greenhouse.json' with { type: 'json' }
import validateStructure from '../dist/structure.mjs'
import { connectDecisionFrame, proposalLimit } from '../host.mjs'
import { relayDecisionPort } from '../relay.mjs'
import { textSections } from '../tables.mjs'

// The checked-in validator can predate the rename from cursor to round.
const fixture = structuredClone(input)
const { round } = input.root.document
if (!validateStructure(fixture)) {
  fixture.root.document.cursor = round
  delete fixture.root.document.round
}
const dossier = structuredClone(fixture.root.document)
if (!Object.hasOwn(dossier, 'round')) Object.defineProperty(dossier, 'round', { value: round })

function review(t) {
  const origin = 'https://dossier.example'
  const document = new EventTarget()
  document.documentElement = { setAttribute() {}, removeAttribute() {} }
  const messages = []
  const states = []
  const refusals = []
  const outgoing = []
  const host = { close() {} }
  const relay = { addEventListener(_, receive) { relay.receive = receive }, start() {}, close() {} }
  host.postMessage = data => outgoing.push(() => relay.receive({ data, isTrusted: true, ports: [] }))
  relay.postMessage = data => outgoing.push(() => host.onmessage({ data, isTrusted: true, ports: [] }))
  t.mock.method(globalThis, 'MessageChannel', function () { return { port1: host, port2: relay } })
  globalThis.document = document
  document.addEventListener('st-dossier-state', event => states.push(event.detail?.state ?? null))
  document.addEventListener('st-dossier-relay-refusal', event => refusals.push(event.detail))
  const frame = new EventTarget()
  frame.isConnected = true
  frame.contentWindow = { postMessage(_, __, [port]) { t.after(relayDecisionPort(port)) } }
  const session = connectDecisionFrame(frame, origin, dossier, {
    takeGesture: () => true,
    onMessage: message => { if (message.type === 'propose') messages.push(message) },
  })
  t.after(session.close)
  t.after(() => { delete globalThis.document })
  function flush() {
    while (outgoing.length) outgoing.shift()()
  }
  flush()
  return {
    session, messages, states, refusals, flush,
    propose(note) {
      document.dispatchEvent(new CustomEvent('st-intent', { detail: {
        event: 'intent', name: 'propose', target: 'root', context: {
          ref: dossier.ref, round: dossier.round, note,
          answers: dossier.questions.map(question => ({ question: question.id, option: question.options[0].id, note: '' })),
        },
      } }))
    },
  }
}

test('a duplicate intent while the summary is open keeps the original proposal state', t => {
  const { session, propose, flush, messages, states } = review(t)
  propose('First')
  flush()
  propose('Ignored')
  flush()
  assert.deepEqual(messages.map(message => message.snapshot.note), ['First'])
  const [{ snapshot }] = messages
  assert.equal(session.confirm(snapshot), snapshot)
  session.state(snapshot, 'sent')
  flush()
  assert.deepEqual(states, [null, 'sent'])
})

test('after a duplicate and cancellation, the next accepted proposal can be confirmed', t => {
  const { session, propose, flush, messages, states } = review(t)
  propose('Cancelled')
  propose('Ignored')
  flush()
  session.cancel(messages[0].snapshot)
  propose('Confirmed')
  flush()
  assert.deepEqual(messages.map(message => [message.proposal, message.snapshot.note]), [[1, 'Cancelled'], [2, 'Confirmed']])
  const { snapshot } = messages[1]
  assert.equal(session.confirm(snapshot), snapshot)
  session.state(snapshot, 'sent')
  flush()
  assert.deepEqual(states, [null, null, 'sent'])
})

test('an oversized proposal preserves the current state and older states are dropped after acceptance', t => {
  const { session, propose, flush, messages, states, refusals } = review(t)
  propose('First')
  flush()
  const first = messages[0].snapshot
  session.confirm(first)
  session.state(first, 'sent')
  flush()
  propose('é'.repeat(proposalLimit / 2))
  flush()
  assert.deepEqual(refusals, ['too_large'])
  assert.deepEqual(states, [null, 'sent'])

  propose('Second')
  flush()
  assert.deepEqual(messages.map(message => message.proposal), [1, 2])
  const second = messages[1].snapshot
  session.state(first, 'answered')
  session.confirm(second)
  session.state(second, 'transmitted')
  session.state(first, 'closed')
  flush()
  assert.deepEqual(states, [null, 'sent', 'sent', null, 'transmitted'])
})

test('CLI accepts formatted JSON within the stream limit and refuses excess bytes before embedding', () => {
  const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url))
  const images = fileURLToPath(new URL('../example/', import.meta.url))
  const limit = schema['x-sentropic'].limitBytes
  const source = JSON.stringify(fixture)
  const check = input => spawnSync(process.execPath, [cli, 'check', '-', '--images', images], { input, encoding: 'utf8' })
  const valid = check(' '.repeat(limit) + source)
  assert.equal(valid.status, 0, valid.stderr)
  assert.equal(JSON.parse(valid.stdout).ok, true)

  for (const payload of [' '.repeat(2 * limit - Buffer.byteLength(source) + 1) + source,
    JSON.stringify({ ...fixture, padding: 'é'.repeat(limit / 2) })]) {
    const result = check(payload)
    assert.equal(result.status, 1, result.stderr)
    assert.equal(JSON.parse(result.stdout).refusals[0].code, 'payload-too-large')
  }
})

test('table parsing retains cells without a corresponding column heading', () => {
  assert.deepEqual(textSections('| **Zone** | `Accès` |\n| --- | --- |\n| Nord | Libre | Sur place |'), [
    { headings: ['**Zone**', '`Accès`'], rows: [['Nord', 'Libre', 'Sur place']] },
  ])
})
