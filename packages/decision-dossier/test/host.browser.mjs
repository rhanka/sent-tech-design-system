import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { build } from '../index.mjs'
import { listBlocks } from '../host.mjs'
import input from '../example/greenhouse.json' with { type: 'json' }

const dossier = input.root.document
const blocks = listBlocks(dossier)
const imageBaseDir = fileURLToPath(new URL('../example/', import.meta.url))
const [editable, locked, hostScript, relayScript, structureScript, declarationScript] = await Promise.all([
  build(input, { imageBaseDir }), build(input, { imageBaseDir, readOnly: true }),
  readFile(new URL('../host.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../relay.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../dist/structure.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../declaration.mjs', import.meta.url), 'utf8'),
])
async function server(handle) {
  const listener = createServer(handle)
  await new Promise((ok, fail) => listener.listen(0, '127.0.0.1', ok).once('error', fail))
  return { origin: 'http://127.0.0.1:' + listener.address().port, close: () => listener.close() }
}
function send(response, type, source) {
  response.setHeader('content-type', type + '; charset=utf-8')
  response.end(source)
}
async function assertDialogHasNoRails(dialog) {
  assert(await dialog.evaluate(element => {
    const style = getComputedStyle(element)
    return style.borderRadius !== '0px' &&
      style.borderTop === style.borderRight && style.borderTop === style.borderBottom &&
      style.borderTop === style.borderLeft && style.boxShadow === 'none' && style.backgroundImage === 'none' &&
      ['::before', '::after'].every(pseudo => getComputedStyle(element, pseudo).content === 'none')
  }))
}
const host = await server((request, response) => {
  if (request.url === '/host.mjs') return send(response, 'text/javascript', hostScript)
  if (request.url === '/declaration.mjs') return send(response, 'text/javascript', declarationScript)
  if (request.url === '/dist/structure.mjs') return send(response, 'text/javascript', structureScript)
  send(response, 'text/html', `<!doctype html><iframe title="Dossier" style="width:95%;height:80vh"></iframe>
<script type="module">
  import { connectDecisionFrame } from '/host.mjs';
  const iframe = document.querySelector('iframe');
  window.messages = [];
  window.activate = () => { window.gesture = true; };
  window.openFrame = path => new Promise(resolve => {
    window.session?.close();
    window.messages.length = 0;
    iframe.addEventListener('load', resolve, { once: true });
    iframe.src = ${JSON.stringify(frameServer.origin)} + path;
  });
  window.connect = () => {
    window.session = connectDecisionFrame(iframe, ${JSON.stringify(frameServer.origin)}, ${JSON.stringify(dossier)}, {
      takeGesture: () => { const value = window.gesture; window.gesture = false; return value; },
      onMessage: message => window.messages.push(message),
    });
  };
  window.greetWithWrongVersion = () => {
    const { port2 } = new MessageChannel();
    iframe.contentWindow.postMessage('pages.decision.v2', ${JSON.stringify(frameServer.origin)}, [port2]);
  };
</script>`)
})
const frameServer = await server((request, response) => {
  if (request.url === '/host.mjs') return send(response, 'text/javascript', hostScript)
  if (request.url === '/declaration.mjs') return send(response, 'text/javascript', declarationScript)
  if (request.url === '/dist/structure.mjs') return send(response, 'text/javascript', structureScript)
  if (request.url === '/relay.mjs') return send(response, 'text/javascript', relayScript)
  const origin = request.url === '/wrong-origin' ? frameServer.origin : host.origin
  send(response, 'text/html', (request.url === '/locked' ? locked : editable)
    .replace("script-src 'unsafe-inline'", "script-src 'self' 'unsafe-inline'")
    .replace('</head>', `<script type="module">
      import { installDecisionRelay } from '/relay.mjs';
      installDecisionRelay(${JSON.stringify(origin)});
    </script></head>`))
})
const browser = await chromium.launch({ executablePath: process.env.PAGES_TEST_CHROMIUM })
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 800 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(host.origin)
  const frame = page.frameLocator('iframe')
  await page.evaluate(() => window.openFrame('/wrong-origin'))
  await page.evaluate(() => window.connect())
  await frame.getByRole('button', { name: 'Copy the answer', exact: true }).waitFor()
  assert.equal(await frame.locator('html').getAttribute('data-dossier-hosted'), null)
  await page.evaluate(() => window.openFrame('/dossier'))
  await page.evaluate(() => window.greetWithWrongVersion())
  await frame.getByRole('button', { name: 'Copy the answer', exact: true }).waitFor()
  assert.equal(await frame.locator('html').getAttribute('data-dossier-hosted'), null)

  await page.evaluate(() => window.connect())
  await frame.getByRole('button', { name: 'Propose', exact: true }).waitFor()
  await frame.getByRole('heading', { name: 'Answer', exact: true }).waitFor()
  await page.waitForFunction(() => window.messages[0]?.type === 'ready')
  const anchors = await frame.locator('[data-anchor-id]').evaluateAll(elements => elements.map(e => ({
    id: e.dataset.anchorId, kind: e.dataset.anchorKind, label: e.dataset.anchorLabel,
  })))
  assert.deepEqual([...anchors].sort((a, b) => a.id.localeCompare(b.id)), [...blocks].sort((a, b) => a.id.localeCompare(b.id)))
  const [first, second] = dossier.questions
  const choice = frame.locator(`input[value="${first.options[0].id}"]`)
  const propose = frame.getByRole('button', { name: 'Propose', exact: true })
  await frame.locator('html').evaluate(() => {
    window.intents = []
    document.addEventListener('st-intent', event => window.intents.push(event.detail))
  })
  await choice.check()
  await frame.locator(`[data-dossier-comment="${first.id}"] textarea`).fill('Fictional trial only.')
  const notes = frame.locator('[data-dossier-comment=""] textarea')
  await notes.fill('Ask the greenhouse keeper.')
  assert.deepEqual(await frame.locator('html').evaluate(() => window.intents), [])
  await notes.fill('é'.repeat(32_768))
  await propose.click()
  await frame.getByRole('alert').filter({ hasText: 'Shorten your notes' }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.messages.map(message => message.type)), ['ready'])
  await notes.fill('Ask the greenhouse keeper.')
  await page.evaluate(() => window.activate())
  await propose.click()
  await page.waitForFunction(() => window.messages[1]?.type === 'propose')
  const result = await page.evaluate(() => window.messages[1])
  assert.deepEqual(result.snapshot.answers, [
    { question: first.id, option: first.options[0].id, note: 'Fictional trial only.' },
    { question: second.id, option: null, note: '' },
  ])
  assert.equal(result.snapshot.note, 'Ask the greenhouse keeper.')
  assert.equal(result.snapshot.round, dossier.round)
  assert.equal(await frame.getByText('Saved', { exact: true }).count(), 0)
  assert(await page.evaluate(() => window.session.confirm(window.messages[1].snapshot)))
  const visual = blocks.find(block => block.kind === 'visual')
  await page.evaluate(() => window.activate())
  await frame.getByRole('button', { name: 'Comment on ' + visual.label, exact: true }).click()
  await page.waitForFunction(() => window.messages[2]?.type === 'comment')
  assert.deepEqual(await page.evaluate(() => window.messages[2].block), visual)
  for (const [code, label, mark, markLabel] of [
    ['sent', 'Saved', 'nobody', 'No session is listening'],
    ['transmitted', 'Delivered', 'late', 'Awaiting acknowledgement'],
    ['taken', 'In progress', 'silent', 'No recent update'],
    ['answered', 'Answered'], ['closed', 'Closed'], ['future', 'Status unavailable'],
  ]) {
    await page.evaluate(([code, mark]) => window.session.state(window.messages[1].snapshot, code, mark ? [mark] : []), [code, mark])
    await frame.getByText(label, { exact: true }).waitFor()
    if (markLabel) await frame.getByText(markLabel, { exact: true }).waitFor()
  }
  await page.evaluate(() => window.activate())
  await propose.click()
  await page.waitForFunction(() => window.messages[3]?.type === 'propose')
  await page.evaluate(() => {
    window.session.state(window.messages[1].snapshot, 'sent')
    window.session.state(window.messages[3].snapshot, 'not_sent', [], 'version_changed')
  })
  await frame.getByText('The page was published again. Read the new version.', { exact: true }).waitFor()
  assert.equal(await frame.getByText('Saved', { exact: true }).count(), 0)
  await page.evaluate(() => window.openFrame('/locked'))
  await page.evaluate(() => window.connect())
  await page.waitForFunction(() => window.messages[0]?.type === 'ready')
  assert.equal(await frame.locator('textarea, input[type=radio]').count(), 0)
  assert.equal(await frame.getByRole('button', { name: /^(Propose|Comment|Copy)/ }).count(), 0)
  assert.deepEqual(errors, [])
  console.log('Cross-origin Pages relay · handshake, local draft, proposal, comment, lifecycle and read-only checked')
  await page.close()

  if (process.env.DOSSIER_DEMO) {
    const demo = pathToFileURL(resolve(process.env.DOSSIER_DEMO)).href
    const views = [320, 360, 390, 1440].flatMap(width => ['light', 'dark'].map(theme => ({ width, theme })))
    for (const { width, theme } of views) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, offline: true, colorScheme: theme })
      try {
        const page = await context.newPage()
        const unexpectedRequests = []
        const errors = []
        page.on('request', request => {
          if (request.url() !== demo && !/^(data:|blob:)/.test(request.url())) unexpectedRequests.push(request.url())
        })
        page.on('pageerror', error => errors.push(error.message))
        await page.goto(demo)
        await page.getByText("Exemple : rien ici n'est réel et rien n'est envoyé", { exact: true }).waitFor()
        const buttonLabels = await page.getByRole('button').evaluateAll(buttons =>
          buttons.map(button => button instanceof HTMLElement ? button.innerText : button.textContent ?? ''))
        assert(buttonLabels.every(label => [...label.trim()].length <= 15))
        await page.locator('[data-dossier-comment=""] textarea').fill('Vérifier le registre de la serre.')
        await page.getByRole('button', { name: 'Proposer', exact: true }).click()
        await page.getByRole('alert').filter({ hasText: 'Choisissez au moins une option' }).waitFor()
        const review = page.getByRole('dialog', { name: 'Vérifier la réponse' })
        assert.equal(await review.isVisible(), false)
        await page.locator(`input[value="${first.options[0].id}"]`).check()
        await page.getByRole('button', { name: 'Proposer', exact: true }).click()
        await review.getByText(first.options[0].label, { exact: true }).waitFor()
        await review.getByText('Question ouverte', { exact: true }).waitFor()
        await review.getByText('Vérifier le registre de la serre.', { exact: true }).waitFor()
        await assertDialogHasNoRails(review)
        assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth))
        const capture = process.env.DOSSIER_TEST_OUTPUT && theme === 'light' && [390, 1440].includes(width)
        if (capture) {
          await page.screenshot({ path: resolve(process.env.DOSSIER_TEST_OUTPUT, `hosted-${width}-review.png`) })
        }
        await review.getByRole('button', { name: 'Simuler l’envoi' }).click()
        const answer = page.locator('[data-dossier-answer]')
        for (const [index, state] of ['Envoyé', 'Transmis', 'En cours', 'Répondu', 'Fermé'].entries()) {
          if (index > 0) {
            await page.getByRole('button', { name: 'État suivant' }).click()
            if (index === 2 && capture) {
              await answer.getByText(state, { exact: true }).scrollIntoViewIfNeeded()
              await page.screenshot({ path: resolve(process.env.DOSSIER_TEST_OUTPUT, `hosted-${width}-progress.png`) })
            }
          }
          await answer.getByText(state, { exact: true }).waitFor()
        }
        await page.getByRole('button', { name: 'Commenter ' + visual.label, exact: true }).click()
        const comment = page.getByRole('dialog', { name: 'Commentaire' })
        await comment.getByText(visual.label, { exact: true }).waitFor()
        await assertDialogHasNoRails(comment)
        assert.deepEqual(unexpectedRequests, [])
        assert.deepEqual(errors, [])
        console.log(`${width} px · ${theme} · offline hosted demo, review, simulated delivery, states and comment`)
      } finally {
        await context.close()
      }
    }
  }
} finally {
  await browser.close()
  frameServer.close()
  host.close()
}
