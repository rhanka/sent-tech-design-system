import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { build } from '../index.mjs'
import { example, imageBaseDir } from './static-fixtures.mjs'
import { foldedFamily, unevenFamily } from './fixtures/folded-family.mjs'
import { portraitCases } from './fixtures/portrait.mjs'

const executablePath = process.env.PAGES_TEST_CHROMIUM
assert(executablePath, 'Set PAGES_TEST_CHROMIUM to the Chromium executable.')
const output = resolve(process.env.DOSSIER_TEST_OUTPUT ?? new URL('../../../tmp/decision-dossier/static/', import.meta.url).pathname)
let browser
let examplePath

before(async () => {
  await mkdir(output, { recursive: true })
  const input = structuredClone(example)
  input.root.document.context.visuals[0].caption = 'Plan de la réserve'
  input.root.document.context.body += '\n\n| **Zone** | `Accès` |\n| --- | --- |\n| Nord | [Plan](https://example.org/plan) | Sur place |'
  examplePath = await writePage(input, 'review-example')
  browser = await chromium.launch({ executablePath })
})
after(async () => browser?.close())

async function writePage(input, name, options = {}) {
  const path = join(output, name + '.html')
  await writeFile(path, await build(input, { locale: 'fr', imageBaseDir: fileURLToPath(imageBaseDir), ...options }))
  return pathToFileURL(path).href
}

async function withPage(options, run) {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 }, offline: true, ...options })
  try {
    page.setDefaultTimeout(10000)
    return await run(page)
  } finally {
    await page.close()
  }
}

async function openBeforeTakeover(page) {
  await page.addInitScript(() => {
    const fonts = document.fonts.ready
    const hold = new Promise(resolve => { window.releaseDossier = resolve })
    const minimumDelay = new Promise(resolve => setTimeout(resolve, 3000))
    Object.defineProperty(document.fonts, 'ready', { value: Promise.all([fonts, hold, minimumDelay]) })
  })
  await page.goto(examplePath)
}

test('retains choices, both kinds of comments, disclosure, scroll and focus through delayed takeover', async () => {
  await withPage({}, async page => {
    await openBeforeTakeover(page)
    const ready = page.locator('#dossier[data-dossier-ready]')
    const details = page.locator('[data-dossier-drawing]:visible .dossier-drawing-text').first()
    const radio = page.locator('[data-dossier-option="soir"] input')
    const note = page.locator('[data-dossier-comment="horaire"] textarea')
    const general = page.locator('[data-dossier-comment=""] textarea')
    const yaml = page.locator('.st-decisionDossier__yaml')
    await details.locator('summary').click()
    await radio.check()
    await general.fill('Ready to test.')
    await note.fill('Water at dusk.')
    await note.evaluate(field => {
      field.setSelectionRange(2, 7)
      // Place the open drawing and the edits above the viewport.
      window.scrollBy(0, 350)
    })
    const before = await page.evaluate(() => window.scrollY)
    assert(before > 0)
    assert.equal(await ready.count(), 0)
    assert(await radio.isChecked())
    assert.equal(await note.inputValue(), 'Water at dusk.')
    await page.evaluate(() => window.releaseDossier())
    await ready.waitFor()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    // Collect the result before asserting, to identify exactly which states changed.
    const answer = await yaml.textContent()
    const state = {
      selected: await radio.isChecked(),
      note: await note.inputValue(),
      general: await general.inputValue(),
      open: await details.evaluate(node => node.open),
      scroll: await page.evaluate(() => window.scrollY),
      selection: await note.evaluate(field => document.activeElement === field && [field.selectionStart, field.selectionEnd]),
      yaml: [/option: soir/, /Water at dusk\./, /Ready to test\./].map(pattern => pattern.test(answer)),
    }
    assert.deepEqual(state, {
      selected: true, note: 'Water at dusk.', general: 'Ready to test.', open: true,
      scroll: before, selection: [2, 7], yaml: [true, true, true],
    })
  })
})

test('restores choices, option notes and general comment after reload without sharing across dossiers or rounds', async () => {
  const nextRound = structuredClone(example)
  nextRound.root.document.round = 'tour:2'
  const otherDossier = structuredClone(example)
  otherDossier.root.document.ref = 'decision:autre-serre'
  const [nextRoundPath, otherDossierPath] = await Promise.all([
    writePage(nextRound, 'review-round-2'),
    writePage(otherDossier, 'review-other-dossier'),
  ])
  const context = await browser.newContext({ viewport: { width: 390, height: 900 }, offline: true })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    const errors = []
    const dialogs = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('dialog', dialog => {
      dialogs.push(dialog.type())
      return dialog.accept()
    })
    await page.goto(examplePath)
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    assert.equal(await page.getByRole('alert').count(), 0)

    await page.locator('[data-dossier-option="soir"] input').check()
    await page.locator('[data-dossier-option="regle"] input').check()
    const firstNote = page.locator('[data-dossier-comment="horaire"] textarea')
    const secondNote = page.locator('[data-dossier-comment="niveau"] textarea')
    const general = page.locator('[data-dossier-comment=""] textarea')
    await firstNote.click()
    await firstNote.fill('Arroser à la tombée du jour.')
    await secondNote.fill('Vérifier la règle graduée.')
    await general.fill('Garder le carnet à l’abri.')

    await page.reload()
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    assert.deepEqual(dialogs, [])

    const reopened = await context.newPage()
    reopened.setDefaultTimeout(10000)
    reopened.on('pageerror', error => errors.push(error.message))
    await reopened.goto(examplePath)
    await reopened.locator('#dossier[data-dossier-ready]').waitFor()

    for (const view of [page, reopened]) {
      assert.equal(await view.locator('[data-dossier-option="soir"] input').isChecked(), true)
      assert.equal(await view.locator('[data-dossier-option="regle"] input').isChecked(), true)
      assert.equal(await view.locator('[data-dossier-comment="horaire"] textarea').inputValue(), 'Arroser à la tombée du jour.')
      assert.equal(await view.locator('[data-dossier-comment="niveau"] textarea').inputValue(), 'Vérifier la règle graduée.')
      assert.equal(await view.locator('[data-dossier-comment=""] textarea').inputValue(), 'Garder le carnet à l’abri.')
      const answer = await view.locator('.st-decisionDossier__yaml').textContent()
      for (const expected of [
        'option: soir', 'option: regle',
        'Arroser à la tombée du jour.', 'Vérifier la règle graduée.', 'Garder le carnet à l’abri.',
      ]) assert(answer.includes(expected), expected)
    }
    assert.deepEqual(await page.evaluate(() => Object.keys(window.localStorage)), [
      'sentropic:dossier:decision:serre-des-aulnes:tour:1',
    ])

    for (const otherUrl of [nextRoundPath, otherDossierPath]) {
      await reopened.goto(otherUrl)
      await reopened.locator('#dossier[data-dossier-ready]').waitFor()
      assert.equal(await reopened.locator('input[type=radio]:checked').count(), 0)
      assert.deepEqual(
        await reopened.locator('[data-dossier-comment] textarea').evaluateAll(fields => fields.map(field => field.value)),
        ['', '', ''],
      )
    }
    assert.deepEqual(dialogs, [])
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
})

test('drops a question choice when its wording or options change in the same round while keeping unchanged choices and all notes', async () => {
  const reworded = structuredClone(example)
  reworded.root.document.questions[0].question = 'À quel moment arroser la serre ?'
  const editedOption = structuredClone(reworded)
  editedOption.root.document.questions[1].options[1].label = 'Mesurer avec une jauge graduée'
  const [rewordedPath, editedOptionPath] = await Promise.all([
    writePage(reworded, 'review-reworded-question'),
    writePage(editedOption, 'review-edited-option'),
  ])
  const context = await browser.newContext({ viewport: { width: 390, height: 900 }, offline: true })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))

    await page.goto(examplePath)
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    await page.locator('[data-dossier-option="soir"] input').check()
    await page.locator('[data-dossier-option="regle"] input').check()
    await page.locator('[data-dossier-comment="horaire"] textarea').fill('Arroser sans soleil direct.')
    await page.locator('[data-dossier-comment="niveau"] textarea').fill('Relire la graduation.')
    await page.locator('[data-dossier-comment=""] textarea').fill('Garder la même référence.')

    await page.goto(rewordedPath)
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    assert.equal(await page.locator('[data-dossier-question="horaire"] input[type=radio]:checked').count(), 0)
    assert.equal(await page.locator('[data-dossier-option="regle"] input').isChecked(), true)
    assert.equal(await page.locator('[data-dossier-comment="horaire"] textarea').inputValue(), 'Arroser sans soleil direct.')
    assert.equal(await page.locator('[data-dossier-comment="niveau"] textarea').inputValue(), 'Relire la graduation.')
    assert.equal(await page.locator('[data-dossier-comment=""] textarea').inputValue(), 'Garder la même référence.')
    const firstYaml = await page.locator('.st-decisionDossier__yaml').textContent()
    assert(!firstYaml.includes('option: soir'), firstYaml)
    for (const expected of [
      'option: ""', 'option: regle',
      'Arroser sans soleil direct.', 'Relire la graduation.', 'Garder la même référence.',
    ]) assert(firstYaml.includes(expected), expected)

    await page.locator('[data-dossier-option="matin"] input').check()
    await page.goto(editedOptionPath)
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    assert.equal(await page.locator('[data-dossier-option="matin"] input').isChecked(), true)
    assert.equal(await page.locator('[data-dossier-question="niveau"] input[type=radio]:checked').count(), 0)
    assert.equal(await page.locator('[data-dossier-comment="horaire"] textarea').inputValue(), 'Arroser sans soleil direct.')
    assert.equal(await page.locator('[data-dossier-comment="niveau"] textarea').inputValue(), 'Relire la graduation.')
    assert.equal(await page.locator('[data-dossier-comment=""] textarea').inputValue(), 'Garder la même référence.')
    assert.deepEqual(await page.evaluate(() => Object.keys(window.localStorage)), [
      'sentropic:dossier:decision:serre-des-aulnes:tour:1',
    ])
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
})

test('merges concurrent tabs field by field without erasing each other and writes erased fields', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 900 }, offline: true })
  try {
    const errors = []
    const [first, second] = await Promise.all([context.newPage(), context.newPage()])
    for (const view of [first, second]) {
      view.setDefaultTimeout(10000)
      view.on('pageerror', error => errors.push(error.message))
      await view.goto(examplePath)
      await view.locator('#dossier[data-dossier-ready]').waitFor()
    }

    await first.locator('[data-dossier-option="soir"] input').check()
    await first.locator('[data-dossier-comment="horaire"] textarea').fill('Note du premier onglet.')
    await first.locator('[data-dossier-comment=""] textarea').fill('Brouillon temporaire.')

    await second.locator('[data-dossier-option="regle"] input').check()
    await second.locator('[data-dossier-comment="niveau"] textarea').fill('Premier jet.')
    await second.locator('[data-dossier-comment="niveau"] textarea').fill('Note du second onglet.')

    await first.locator('[data-dossier-comment=""] textarea').fill('')

    const third = await context.newPage()
    third.setDefaultTimeout(10000)
    third.on('pageerror', error => errors.push(error.message))
    await third.goto(examplePath)
    await third.locator('#dossier[data-dossier-ready]').waitFor()
    assert.equal(await third.locator('[data-dossier-option="soir"] input').isChecked(), true)
    assert.equal(await third.locator('[data-dossier-option="regle"] input').isChecked(), true)
    assert.equal(await third.locator('[data-dossier-comment="horaire"] textarea').inputValue(), 'Note du premier onglet.')
    assert.equal(await third.locator('[data-dossier-comment="niveau"] textarea').inputValue(), 'Note du second onglet.')
    assert.equal(await third.locator('[data-dossier-comment=""] textarea').inputValue(), '')

    await third.locator('[data-dossier-question="horaire"]').getByRole('button', { name: 'Effacer choix' }).click()
    await third.locator('[data-dossier-comment="horaire"] textarea').fill('')
    await third.reload()
    await third.locator('#dossier[data-dossier-ready]').waitFor()
    assert.equal(await third.locator('[data-dossier-question="horaire"] input[type=radio]:checked').count(), 0)
    assert.equal(await third.locator('[data-dossier-option="regle"] input').isChecked(), true)
    assert.equal(await third.locator('[data-dossier-comment="horaire"] textarea').inputValue(), '')
    assert.equal(await third.locator('[data-dossier-comment="niveau"] textarea').inputValue(), 'Note du second onglet.')
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
})

test('blocked storage shows the unsaved draft warning and asks before leaving when something was typed', async () => {
  await withPage({}, async page => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('Blocked storage', 'SecurityError')
        },
      })
    })
    await page.goto(examplePath)
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    await page.getByRole('alert').filter({ hasText: 'brouillon n’est pas enregistré' }).waitFor()

    const note = page.locator('[data-dossier-comment="horaire"] textarea')
    await page.locator('[data-dossier-option="soir"] input').check()
    await note.click()
    await note.fill('Note gardée en mémoire.')
    assert.match(await page.locator('.st-decisionDossier__yaml').textContent(), /Note gardée en mémoire\./)

    const [firstDialog] = await Promise.all([
      page.waitForEvent('dialog'),
      page.evaluate(() => { setTimeout(() => location.reload(), 0) }),
    ])
    assert.equal(firstDialog.type(), 'beforeunload')
    await firstDialog.dismiss()
    assert.equal(await note.inputValue(), 'Note gardée en mémoire.')

    let acceptedType
    page.once('dialog', dialog => {
      acceptedType = dialog.type()
      return dialog.accept()
    })
    await page.goto('about:blank')
    assert.equal(acceptedType, 'beforeunload')
    await page.goto(examplePath)
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    assert.equal(await note.inputValue(), '')
    assert.deepEqual(errors, [])
  })
})

test('blocked storage asks nothing when leaving with nothing typed', async () => {
  await withPage({}, async page => {
    const errors = []
    const dialogs = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('dialog', dialog => {
      dialogs.push(dialog.type())
      return dialog.accept()
    })
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('Blocked storage', 'SecurityError')
        },
      })
    })
    await page.goto(examplePath)
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    await page.getByRole('alert').filter({ hasText: 'brouillon n’est pas enregistré' }).waitFor()

    await page.locator('h1').click()
    assert.equal(await page.evaluate(() => navigator.userActivation.hasBeenActive), true)
    await page.reload()
    await page.locator('#dossier[data-dossier-ready]').waitFor()

    const note = page.locator('[data-dossier-comment="horaire"] textarea')
    await note.click()
    await note.fill('Brouillon effacé')
    await note.fill('')
    await page.reload()
    await page.locator('#dossier[data-dossier-ready]').waitFor()

    assert.deepEqual(dialogs, [])
    assert.deepEqual(errors, [])
  })
})

test('read-only pages save and ask nothing', async () => {
  const readOnlyPath = await writePage(example, 'review-readonly', { readOnly: true })
  await withPage({}, async page => {
    const errors = []
    const dialogs = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('dialog', dialog => {
      dialogs.push(dialog.type())
      return dialog.accept()
    })
    await page.goto(readOnlyPath)
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    await page.locator('h1').click()
    assert.equal(await page.locator('textarea, input[type=radio]').count(), 0)
    assert.equal(await page.getByRole('alert').count(), 0)
    assert.deepEqual(await page.evaluate(() => Object.keys(window.localStorage)), [])
    await page.reload()
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    assert.deepEqual(dialogs, [])
    assert.deepEqual(errors, [])
  })

  await withPage({}, async page => {
    const errors = []
    const dialogs = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('dialog', dialog => {
      dialogs.push(dialog.type())
      return dialog.accept()
    })
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('Blocked storage', 'SecurityError')
        },
      })
    })
    await page.goto(readOnlyPath)
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    await page.locator('h1').click()
    assert.equal(await page.getByRole('alert').count(), 0)
    await page.reload()
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    assert.deepEqual(dialogs, [])
    assert.deepEqual(errors, [])
  })
})

test('static table cells stack with their column labels on a phone', async () => {
  for (const width of [390, 1440]) {
    await withPage({ viewport: { width, height: 900 }, javaScriptEnabled: false }, async page => {
      await page.goto(examplePath)
      const row = page.locator('.dossier-table tbody tr').filter({ hasText: 'Nord' })
      assert.equal(await row.getByRole('link', { name: 'Plan' }).getAttribute('href'), 'https://example.org/plan')
      const cells = await row.getByRole('cell').evaluateAll(cells => cells.map(cell => cell.getBoundingClientRect().top))
      assert.equal(cells.length, 3)
      assert.equal(cells[1] > cells[0], width === 390)
      assert.equal(await row.locator('.phone-label').first().isVisible(), width === 390)
      assert.deepEqual(await row.locator('.phone-label').allTextContents(), ['Zone', 'Accès', ''])
    })
  }
})

for (const [control, selector, key] of [
  ['unedited field', '[data-dossier-comment="horaire"] textarea'],
  ['radio', '[data-dossier-option="soir"] input', 'Space'],
  ['disclosure', '[data-dossier-drawing]:visible .dossier-drawing-text summary', 'Enter'],
]) {
  test(`keyboard focus stays on the ${control} through delayed takeover`, async () => {
    await withPage({}, async page => {
      await openBeforeTakeover(page)
      const target = page.locator(selector).first()
      const ready = page.locator('#dossier[data-dossier-ready]')
      await target.focus()
      await page.keyboard.press('Tab')
      await page.keyboard.press('Shift+Tab')
      if (key) await page.keyboard.press(key)
      assert(await target.evaluate(node => document.activeElement === node), 'focused before takeover')
      assert.equal(await ready.count(), 0)
      await page.evaluate(() => window.releaseDossier())
      await ready.waitFor()
      assert(await target.evaluate(node => document.activeElement === node && node.matches(':focus-visible')),
        'same control visibly focused after takeover')
    })
  })
}

for (const width of [320, 360, 390, 412]) {
  test(`toolbar fits at ${width} px at maximum zoom with fallback fonts`, async () => {
    await withPage({ viewport: { width, height: 900 } }, async page => {
      await page.goto(examplePath)
      await page.locator('#dossier[data-dossier-ready]').waitFor()
      const figure = page.locator('[data-dossier-drawing]:visible').first()
      const controls = figure.locator('.dossier-drawing-controls')
      const stage = figure.locator('.st-diagramView-stage')
      // Exercise a five-digit zoom percentage from a large intrinsic drawing.
      await stage.evaluate(node => node.firstElementChild.setAttribute('width', String(node.clientWidth * 123.45)))
      await stage.press('1')
      const percentage = new Intl.NumberFormat('fr', { style: 'percent' }).format(123.45)
      assert.equal(await controls.getAttribute('aria-label'), 'Zoom ' + percentage)
      for (const family of ['"DejaVu Sans", sans-serif', '"Noto Sans", sans-serif', '"DejaVu Sans Mono", monospace']) {
        const geometry = await controls.evaluate((toolbar, family) => {
          const readout = toolbar.querySelector('[data-drawing-zoom]')
          readout.style.fontFamily = family
          const buttons = [...toolbar.querySelectorAll('button')]
          const boxes = buttons.map(button => button.getBoundingClientRect())
          const visible = readout.getClientRects().length > 0
          return {
            rows: new Set(boxes.map(box => box.top)).size,
            fits: toolbar.scrollWidth <= toolbar.clientWidth + 1,
            fullButtons: boxes.every(box => box.width === 36 && box.height === 36),
            visible,
            uncutReadout: !visible || readout.scrollWidth <= readout.clientWidth + 1,
          }
        }, family)
        assert.deepEqual(geometry, {
          rows: 1, fits: true, fullButtons: true, visible: width > 320, uncutReadout: true,
        }, family)
      }
    })
  })
}

for (const { visual, rows, startsFirstColumn } of portraitCases) {
  test('portrait at 390 px: ' + visual.id, async () => {
    const input = structuredClone(example)
    input.root.document.context.visuals = [visual]
    const path = await writePage(input, visual.id)
    await withPage({ javaScriptEnabled: false }, async page => {
      await page.goto(path)
      const figure = page.locator(`[data-dossier-drawing="${visual.id}"][data-variant=phone]`)
      const { rowSizes, sizes, span, width, lastRowStartsLeft } = await figure.evaluate(drawing => {
        const svg = drawing.querySelector('.st-diagramView-stage > svg')
        const nodes = svg.querySelectorAll(drawing.classList.contains('st-diagramSceneFigure')
          ? '[data-scene-kind=card] > :is(svg, .st-diagramArchimateCard)'
          : ':scope > [data-card]:not([data-container=open])')
        const cards = [...nodes].map(node => node.getBoundingClientRect()).sort((a, b) => a.top - b.top)
        const rows = []
        for (const card of cards) {
          const row = rows.at(-1)
          if (row && card.top < row[0].top + row[0].height / 2) row.push(card)
          else rows.push([card])
        }
        return {
          rowSizes: rows.map(row => row.length),
          sizes: cards.map(({ width, height }) => [Math.round(width), Math.round(height)]),
          span: Math.max(0, ...rows.filter(row => row.length === 2)
            .map(row => Math.max(...row.map(card => card.right)) - Math.min(...row.map(card => card.left)))),
          width: innerWidth,
          lastRowStartsLeft: rows.length > 1 && rows.at(-1)[0].left <
            Math.min(...rows[0].map(card => card.left)) + cards[0].width / 2,
        }
      })
      assert.deepEqual(rowSizes, rows)
      assert.equal(new Set(sizes.map(String)).size, 1, 'cards keep the same size')
      if (rows.includes(2)) assert(span >= width * 0.6, `two cards span only ${span}px of ${width}px`)
      if (startsFirstColumn) assert(lastRowStartsLeft, 'Ash starts in the first column below North')
    })
  })
}

test('each visible drawing has a single accessible name', async () => {
  await withPage({ javaScriptEnabled: false }, async page => {
    await page.goto(examplePath)
    const atlas = page.locator('[data-dossier-visual=atlas]')
    const snapshot = await atlas.ariaSnapshot()
    assert.equal(snapshot.match(/La réserve et son voisin/g)?.length, 1, snapshot)
    assert.match(snapshot, /region .*La réserve et son voisin/)
  })
})

for (const colorScheme of ['light', 'dark']) {
  test(`drawing, toolbar, caption and disclosure share the card surface in ${colorScheme}`, async () => {
    await withPage({ colorScheme, javaScriptEnabled: false }, async page => {
      await page.goto(examplePath)
      const visual = page.locator('[data-dossier-visual=atlas]')
      const geometry = await visual.evaluate(visual => {
        const figure = visual.querySelector('[data-dossier-drawing][data-variant=phone]')
        const summary = figure.querySelector('.dossier-drawing-text summary')
        const effectiveBackground = node => {
          const background = getComputedStyle(node).backgroundColor
          return background === 'rgba(0, 0, 0, 0)' ? effectiveBackground(node.parentElement) : background
        }
        const card = visual.closest('.st-decisionDossier__card')
        return {
          card: effectiveBackground(card),
          surfaces: Object.fromEntries(Object.entries({
            figure, toolbar: figure.querySelector('.dossier-drawing-controls'),
            stage: figure.querySelector('.st-diagramView-stage'), summary,
            caption: visual.querySelector('figcaption'),
          }).map(([name, node]) => [name, node && effectiveBackground(node)])),
          inset: summary.getBoundingClientRect().left - figure.getBoundingClientRect().left,
        }
      })
      assert.deepEqual(geometry.surfaces, {
        figure: geometry.card, toolbar: geometry.card, stage: geometry.card,
        summary: geometry.card, caption: geometry.card,
      })
      assert(geometry.inset >= 8, 'the disclosure needs an 8 px inset')
    })
  })
}

test('the explore drawing paints folded zones with the lines and type sizes of the static drawing', async () => {
  // A wide page font wraps titles that the static renderer keeps on one line.
  const titles = ['Shed', 'Greenhouse workshop', 'Barn', 'Potting shed area']
  for (const [name, family] of [['mixed', titles], ['plain', ['Shed', 'Barn', 'Potting shed area']]]) {
    const path = await writePage(foldedFamily(family, { id: 'folded-' + name, profileRefs: ['generic@2', 'process@1'] }), 'folded-' + name)
    await withPage({ viewport: { width: 1280, height: 900 } }, async page => {
      await page.goto(path)
      await page.locator('#dossier[data-dossier-ready]').waitFor()
      const figure = page.locator('[data-dossier-drawing="folded-' + name + '"][data-variant="wide"]')
      const read = () => figure.evaluate(node => Object.fromEntries([...node.querySelectorAll('[data-scene-kind="zone"]')].map(zone => [
        zone.dataset.sceneOccurrence,
        // The live card wraps its body and footer lines in a container with a size of its own.
        [['kicker'], ['title'], ['line', 'body'], ['footerLine', 'footer']].map(([line, text = line]) => {
          const lines = zone.querySelectorAll('.st-diagramCard-' + line)
          return [...lines.length ? lines : zone.querySelectorAll('.st-diagramCard-' + text)]
            .map(node => [node.textContent, parseFloat(getComputedStyle(node).fontSize)])
        }),
      ])))
      const fixed = await read()
      assert.equal(Object.keys(fixed).length, family.length)
      const sizes = Object.values(fixed).map(slots => slots.map(lines => lines[0][1]).join())
      assert.equal(new Set(sizes).size, 1)
      await figure.locator('[data-drawing-action="explore"]').click()
      await figure.locator('.st-decisionDossierDiagram .st-diagramCard').first().waitFor()
      // The live drawing measures the page font after its first paint.
      await page.evaluate(() => document.fonts.ready.then(() => new Promise(resolve => setTimeout(resolve, 500))))
      assert.deepEqual(await read(), fixed, name)
    })
  }
})

/** Differences between the visible cards of a drawing: box, type sizes, rows, columns, cut text. */
function cardDefects(figure) {
  return figure.evaluate(node => {
    // The static drawing paints a folded zone in a zone element, the live one in a card.
    const cards = [...node.querySelectorAll('svg.st-diagramCard, svg:has(> [data-collapsed="true"])')].filter(card => card.getBoundingClientRect().width).map(card => {
      const owner = card.closest('[data-scene-occurrence]')
      const { left, top, right, bottom, width, height } = card.getBoundingClientRect()
      const type = slots => {
        const line = slots.map(slot => card.querySelector('.st-diagramCard-' + slot)).find(Boolean)
        return line && parseFloat(getComputedStyle(line).fontSize) * line.getScreenCTM().a
      }
      const id = owner.dataset.sceneOccurrence.replace('occurrence:e.', '')
      return {
        id, left, top, right, bottom, width, height, text: card.textContent,
        level: /^(leaf3|shelf|rack|crate)$/.test(id) ? 'cellar' : /^leaf/.test(id) ? id : 'root',
        kicker: type(['kicker']), title: type(['title']), body: type(['line', 'body']), footer: type(['footerLine', 'footer']),
      }
    })
    const defects = cards.length > 2 ? [] : ['only ' + cards.length + ' cards']
    for (const [index, one] of cards.entries()) {
      if (one.text.includes('…')) defects.push('cut: ' + one.id)
      for (const other of cards.slice(index + 1)) {
        const pair = one.id + '/' + other.id
        for (const slot of ['width', 'height', 'kicker', 'title', 'body', 'footer']) {
          if (Math.abs(one[slot] - other[slot]) > (slot === 'width' || slot === 'height' ? 0.6 : 0.05)) defects.push(slot + ': ' + pair)
        }
        if (one.level !== other.level) continue
        if (one.top < other.bottom && other.top < one.bottom && Math.abs(one.top - other.top) > 0.6) defects.push('row: ' + pair)
        if (one.left < other.right && other.left < one.right && Math.abs(one.left - other.left) > 0.6) defects.push('column: ' + pair)
      }
    }
    return defects
  })
}

for (const width of [390, 1280]) {
  test('cards of one drawing share one box, one set of type sizes and one grid at ' + width + ' px', async () => {
    const path = await writePage(unevenFamily('uneven'), 'uneven')
    await withPage({ viewport: { width, height: 900 } }, async page => {
      await page.goto(path)
      await page.locator('#dossier[data-dossier-ready]').waitFor()
      const figure = page.locator('[data-dossier-drawing="uneven"]:visible')
      const defects = {}
      const check = async state => {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        const found = await cardDefects(figure)
        if (found.length) defects[state] = found
      }
      const toggle = async (zone, open) => {
        const control = figure.locator('[data-scene-occurrence="occurrence:e.zone' + zone + '"] [data-toggle]').first()
        await control.dispatchEvent('click')
        await figure.locator('[data-scene-occurrence="occurrence:e.leaf' + zone + '"]').waitFor({ state: open ? 'attached' : 'detached' })
      }
      await check('folded')
      // A Gray code visits the fifteen other combinations one click at a time.
      let open = 0
      for (let step = 1; step < 16; step++) {
        const zone = Math.log2(step & -step)
        open ^= 1 << zone
        await toggle(zone, Boolean(open & 1 << zone))
        await check('open ' + [0, 1, 2, 3].filter(index => open & 1 << index).join('+'))
      }
      if (process.env.DOSSIER_TEST_OUTPUT) await figure.screenshot({ path: join(output, 'uneven-' + width + '.png') })
      assert.deepEqual(defects, {})
    })
  })
}
