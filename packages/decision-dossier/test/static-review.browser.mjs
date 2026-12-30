import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { build } from '../index.mjs'
import { example, imageBaseDir } from './static-fixtures.mjs'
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

async function writePage(input, name) {
  const path = join(output, name + '.html')
  await writeFile(path, await build(input, { locale: 'fr', imageBaseDir: fileURLToPath(imageBaseDir) }))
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
