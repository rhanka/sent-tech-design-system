import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildResult, check, verify } from '../index.mjs'
import { pageLimit } from '../page.mjs'
import { byteLength, connectDecisionFrame, createDecisionReview, exactOrigin, listBlocks, proposalLimit, protocol } from '../host.mjs'
import input from '../example/greenhouse.json' with { type: 'json' }

const dossier = input.root.document
const json = JSON.stringify
const ready = json({ type: 'ready' })
const proposal = {
  type: 'propose', ref: dossier.ref, round: dossier.round,
  answers: dossier.questions.map((question, i) => ({
    question: question.id, option: i === 0 ? question.options[0].id : null, note: 'Trial only.',
  })),
  note: 'Review this greenhouse trial.',
}

function session(options = {}) {
  let clicked = false
  return {
    ...createDecisionReview(dossier, {
      takeGesture() {
        const result = clicked
        clicked = false
        return result
      },
      ...options,
    }),
    click() { clicked = true },
  }
}

test('accepts only after the versioned port handshake and a host gesture', () => {
  const host = session()
  host.click()
  assert.equal(host.receive(json(proposal)), undefined)
  assert.equal(host.receive(json({ type: 'ready', version: '2' })), undefined)
  assert.equal(host.receive(json({ type: 'pages.decision.v2' })), undefined)
  assert.equal(host.receive(json(proposal)), undefined)
  assert.deepEqual(host.receive(ready), { type: 'ready' })
  assert.equal(host.receive(ready), undefined)
  assert.equal(host.receive(json(proposal)).type, 'propose')
  assert.equal(protocol, 'pages.decision.v1')
  for (const invalid of ['*', 'null', 'https://example.org/', 'https://example.org/a', 'https://a@example.org']) {
    assert.throws(() => exactOrigin(invalid), TypeError)
  }
})

test('validates trusted IDs, closed fields, partial answers, and UTF-8 byte budget', () => {
  const host = session()
  host.receive(ready)
  const variants = [
    { ref: 'made-up-ref' },
    { round: 'made-up-round' },
    { askAgain: true },
    { extra: true },
    { answers: [{ ...proposal.answers[0], question: 'made-up-question' }, ...proposal.answers.slice(1)] },
    { answers: [{ ...proposal.answers[0], option: dossier.questions[1].options[0].id }, ...proposal.answers.slice(1)] },
    { answers: [{ ...proposal.answers[0], option: 'made-up-option' }, ...proposal.answers.slice(1)] },
    { answers: [proposal.answers[0], ...proposal.answers.slice(1).map(() => proposal.answers[0])] },
    { answers: proposal.answers.slice(1) },
  ]
  for (const variant of variants) {
    host.click()
    assert.equal(host.receive(json({ ...proposal, ...variant })), undefined)
    const result = host.receive(json(proposal))
    assert.equal(result?.type, 'propose')
    host.cancel(result.snapshot)
  }
  host.click()
  assert.equal(host.receive(json({ type: 'comment', block: 'made-up-block' })), undefined)
  const result = host.receive(json(proposal))
  assert.deepEqual(result.snapshot.answers, proposal.answers)
  assert.equal(result.snapshot.round, dossier.round)
  assert.equal(result.questions[0].options[0].label, dossier.questions[0].options[0].label)
  host.cancel(result.snapshot)
  assert.equal(host.receive(json(proposal)), undefined)
})

test('accepts exactly 65,536 UTF-8 bytes and refuses one byte more without consuming a gesture', () => {
  const host = session()
  host.receive(ready)
  const payload = { ...proposal, note: '' }
  const room = proposalLimit - byteLength(json(payload))
  payload.note = 'é'.repeat(Math.floor(room / 2)) + 'a'.repeat(room % 2)
  const exact = json(payload)
  assert.equal(byteLength(exact), 65_536)
  host.click()
  assert.deepEqual(host.receive(json({ ...payload, note: payload.note + 'a' })), { type: 'refused', code: 'too_large' })
  assert.equal(host.receive(exact).type, 'propose')
})

test('immutable reviewed snapshot survives changes and can be confirmed only once', () => {
  const host = session()
  host.receive(ready)
  host.click()
  const { snapshot } = host.receive(json(proposal))
  host.click()
  assert.equal(host.receive(json({ ...proposal, note: 'Changed after review.' })), undefined)
  assert.equal(host.confirm({ ...snapshot }), undefined)
  assert.throws(() => { snapshot.answers[0].option = null }, TypeError)
  assert.equal(host.confirm(snapshot), snapshot)
  assert.equal(host.confirm(snapshot), undefined)
  const comment = { type: 'comment', block: dossier.context.id }
  assert.equal(host.receive(json(comment)).type, 'comment')
  assert.equal(host.receive(json(proposal)), undefined)
  host.close()
  assert.equal(host.receive(json(proposal)), undefined)
})

test('refuses empty and notes-only proposals before review and preserves the gesture', () => {
  const host = session()
  host.receive(ready)
  host.click()
  const empty = { ...proposal, answers: proposal.answers.map(answer => ({ ...answer, option: null, note: '' })), note: ' ' }
  assert.deepEqual(host.receive(json(empty)), { type: 'refused', code: 'nothing_chosen' })
  assert.deepEqual(host.receive(json({ ...empty, note: 'General note.' })), { type: 'refused', code: 'nothing_chosen' })
  assert.deepEqual(host.receive(json({
    ...empty, answers: empty.answers.map(answer => ({ ...answer, note: 'Question note.' })),
  })), { type: 'refused', code: 'nothing_chosen' })
  assert.deepEqual(host.receive(json({ ...empty, note: 'Hidden\u200b.' })), { type: 'refused', code: 'hidden_characters' })
  const { snapshot } = host.receive(json(proposal))
  assert.equal(host.confirm(snapshot), snapshot)
})

test('raw native documents and malformed contract documents have a coded refusal at both host entry points', () => {
  const native = structuredClone(dossier)
  native.context = { body: 'Native context', visuals: [{ kind: 'image', id: 'picture', alt: 'An image', src: 'picture.png' }] }
  const malformed = structuredClone(dossier)
  delete malformed.questions[0].options[0].consequence
  const badRecommendation = structuredClone(dossier)
  badRecommendation.questions[0].recommendedOptionId = 'unknown-option'
  const duplicate = structuredClone(dossier)
  duplicate.questions[0].id = dossier.context.id.toUpperCase()
  const frame = { contentWindow: { postMessage() { assert.fail('Invalid document started a handshake') } }, isConnected: true }
  for (const document of [native, { ...native, context: { body: 'No visuals' } }, malformed, badRecommendation, duplicate, input, null]) {
    const refusal = error => !(error instanceof TypeError) && error.code === 'invalid-dossier-document'
    assert.throws(() => listBlocks(document), refusal)
    assert.throws(() => connectDecisionFrame(frame, 'https://dossier.example', document, {}), refusal)
  }
  assert.throws(() => createDecisionReview(dossier), { code: 'invalid-dossier-host-options' })
  assert.throws(() => connectDecisionFrame(frame, 'https://dossier.example', dossier), { code: 'invalid-dossier-host-options' })
})

test('accepts comment intents for every native anchor once per gesture', () => {
  const host = session()
  host.receive(ready)
  const blocks = listBlocks(dossier)
  assert.deepEqual(new Set(blocks.map(({ kind }) => kind)), new Set(['context', 'question', 'option', 'annex', 'visual']))
  for (const block of blocks) {
    host.click()
    const message = json({ type: 'comment', block: block.id })
    assert.deepEqual(host.receive(message), { type: 'comment', block })
    assert.equal(host.receive(message), undefined)
  }
  const readOnly = session({ readOnly: true })
  readOnly.receive(ready)
  readOnly.click()
  assert.equal(readOnly.receive(json({ type: 'comment', block: blocks[0].id })), undefined)
  assert.equal(readOnly.receive(json(proposal)), undefined)
})

test('askAgain stays in the declaration and Pages limits warn while the native page builds', async () => {
  const envelope = structuredClone(input)
  const document = envelope.root.document
  document.questions = Array.from({ length: 21 }, (_, i) => ({
    ...dossier.questions[0], visuals: [], id: 'q' + i,
    question: 'É'.repeat(350) + '\u202e',
    options: Array.from({ length: i === 0 ? 13 : 2 }, (_, j) => ({
      ...dossier.questions[0].options[0], id: 'option-' + i + '-' + j, label: 'É'.repeat(330), visuals: [],
    })),
    recommendedOptionId: 'option-' + i + '-0',
  }))
  document.questions[0].askAgain = true
  assert.equal(dossier.questions[0].askAgain, undefined)
  const imageBaseDir = fileURLToPath(new URL('../example/', import.meta.url))
  const result = await check(envelope, { imageBaseDir })
  assert(result.ok)
  const warnings = result.warnings.filter(({ code }) => code === 'pages-decision-limit')
  assert(warnings.some(({ message }) => message.includes('32 KiB')))
  assert(warnings.some(({ message }) => message.includes('20 questions')))
  assert.deepEqual(warnings.filter(({ message }) => message.includes('12 options')).map(({ path }) => path), [
    '/root/document/questions/0/options',
  ])
  assert(warnings.every(({ message }) => message.includes('its answers may not leave from Pages')))
  assert(warnings.some(({ path, detail }) => path.endsWith('/question') && detail.blockId === 'q0'))
  assert(warnings.some(({ path }) => path.endsWith('/label')))
  const built = await buildResult(envelope, { readOnly: true, imageBaseDir })
  assert.equal(verify(built.html).ok, true)
  const encoded = built.html.match(/<meta charset="utf-8">\n<meta name="pages-decision-v1" content="([A-Za-z0-9_-]+)">/)[1]
  const declaration = JSON.parse(Buffer.from(encoded, 'base64url'))
  assert.equal(declaration.questions[0].askAgain, true)
  assert(!Object.hasOwn(declaration.questions[1], 'askAgain'))
  const review = createDecisionReview(document, { takeGesture: () => true })
  review.receive(ready)
  const reviewed = review.receive(json({ ...proposal, answers: document.questions.map(({ id, options }) => ({
    question: id, option: options[0].id, note: '',
  })) }))
  assert(!Object.hasOwn(reviewed.questions[0], 'askAgain'))
  assert(!Object.hasOwn(reviewed.snapshot, 'askAgain'))
  assert.equal(pageLimit, 3_000_000)
  assert(byteLength(built.html) < pageLimit)
  const cli = new URL('../cli.mjs', import.meta.url)
  const child = spawnSync(process.execPath, [cli.pathname, 'build', '-', '-', '--read-only', '--images', imageBaseDir], {
    input: json(envelope), maxBuffer: 3 * 1024 * 1024,
  })
  assert.equal(child.status, 0, child.stderr.toString())
  assert.deepEqual(child.stdout, Buffer.from(built.html))
})
