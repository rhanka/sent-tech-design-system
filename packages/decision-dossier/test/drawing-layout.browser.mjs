import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { build } from '../index.mjs'
import { imageBaseDir } from './static-fixtures.mjs'
import { hashContent } from '@sentropic/diagram-core'
import { labelledLinks } from './fixtures/labelled-links.mjs'
import { nestedZones } from './fixtures/nested-zones.mjs'

const executablePath = process.env.PAGES_TEST_CHROMIUM
assert(executablePath, 'Set PAGES_TEST_CHROMIUM to the Chromium executable.')
const output = resolve(process.env.DOSSIER_TEST_OUTPUT ?? new URL('../../../tmp/decision-dossier/static/', import.meta.url).pathname)
const path = join(output, 'labelled-links.html')
let browser

before(async () => {
  await mkdir(output, { recursive: true })
  await writeFile(path, await build(labelledLinks(), { locale: 'en', imageBaseDir: fileURLToPath(imageBaseDir) }))
  browser = await chromium.launch({ executablePath })
})
after(async () => browser?.close())

/** What a reader sees, in page pixels. */
function inspect(figure) {
  const svg = figure.querySelector('.st-diagramView-stage > svg')
  const box = node => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { left, top, right, bottom } }
  const cards = [...svg.querySelectorAll('[data-scene-kind="card"]')].map(card => {
    const { e, f, a, d } = card.getScreenCTM()
    const [width, height] = (card.querySelector('[data-archimate-card]')?.dataset.archimateCard.split('x')
      ?? ['width', 'height'].map(name => card.querySelector('svg').getAttribute(name))).map(Number)
    return { left: e, top: f, right: e + width * a, bottom: f + height * d }
  })
  const links = [...svg.querySelectorAll('[data-scene-edge]')].map(path => ({
    id: path.dataset.sceneEdge,
    curved: /[QCA]/.test(path.getAttribute('d')),
    dash: getComputedStyle(path).strokeDasharray,
    strokeWidth: getComputedStyle(path).strokeWidth,
  }))
  const labels = [...svg.querySelectorAll('[data-scene-label]')].map(label => {
    const rect = label.querySelector('rect')
    const frame = box(rect)
    const text = [...label.querySelectorAll('text')]
    return {
      id: label.dataset.sceneLabel, frame,
      size: Math.min(...text.map(line => parseFloat(getComputedStyle(line).fontSize) * line.getScreenCTM().a)), radius: rect.getAttribute('rx'),
      inside: text.every(line => box(line).left >= frame.left && box(line).right <= frame.right),
      verticalFit: text.every(line => box(line).top >= frame.top - 0.1 && box(line).bottom <= frame.bottom + 0.1),
      card: Math.min(...cards.map(card => Math.hypot(Math.max(card.left - frame.right, 0, frame.left - card.right),
        Math.max(card.top - frame.bottom, 0, frame.top - card.bottom)))),
    }
  })
  const rows = [...new Set(cards.map(card => Math.round(card.top)))].sort((a, b) => a - b)
    .map(top => cards.filter(card => Math.abs(card.top - top) < 2))
  const height = cards[0].bottom - cards[0].top
  return {
    // From the first card in reading order, in card widths and heights.
    places: rows.flatMap(row => row.toSorted((a, b) => a.left - b.left)).map((card, _, [first]) =>
      [(card.left - first.left) / (first.right - first.left), (card.top - first.top) / height]),
    labels, links,
    across: Math.max(...rows.map(row => row.length)),
    gap: Math.max(...rows.slice(1).map((row, index) => row[0].top - rows[index][0].bottom)) / height,
    ratio: (Math.max(...cards.map(card => card.right)) - Math.min(...cards.map(card => card.left)))
      / (Math.max(...cards.map(card => card.bottom)) - Math.min(...cards.map(card => card.top))),
  }
}

for (const width of [390, 1280]) for (const javaScriptEnabled of [true, false]) {
  for (const id of ['garden-places', 'garden-software', 'garden-zone']) {
    test(`${id} keeps its labels clear and its rows close at ${width} px, script ${javaScriptEnabled ? 'on' : 'off'}`, async () => {
      const page = await browser.newPage({ viewport: { width, height: 900 }, offline: true, javaScriptEnabled })
      try {
        await page.goto(pathToFileURL(path).href)
        if (javaScriptEnabled) await page.locator('#dossier[data-dossier-ready]').waitFor()
        const figure = page.locator(`[data-dossier-drawing="${id}"]:visible`)
        const { labels, links, across, gap, ratio } = await figure.evaluate(inspect)
        if (process.env.DOSSIER_TEST_OUTPUT && javaScriptEnabled) await figure.screenshot({ path: join(output, `${id}-${width}.png`) })
        if (width === 1280 && id === 'garden-zone') {
          const { frame, beside, inside, sizes } = await figure.evaluate(drawing => {
            const node = id => drawing.querySelector(`[data-scene-occurrence="occurrence:e.${id}"]`)
            const top = id => node(id).transform.baseVal.getItem(0).matrix.f
            return { frame: top('zone'), beside: top('screen'), inside: top('gauge'),
              sizes: [...drawing.querySelectorAll('[data-archimate-card]')].map(card => card.dataset.archimateCard) }
          })
          assert.equal(beside, inside, 'the card beside the frame starts at the first card row inside')
          assert(inside > frame, 'the frame starts above its first card row')
          assert.equal(new Set(sizes).size, 1, 'the cards have one size')
        }
        assert.equal(labels.length, links.length)
        for (const label of labels) {
          assert.notEqual(label.radius, '3', label.id + ' uses the component label style')
          assert(label.card > 0, label.id + ' clears the cards')
          if (width === 390) {
            assert(label.size >= 9, label.id + ' is readable on the phone')
            assert(label.inside && label.verticalFit, label.id + ' keeps its text in its label')
          }
          for (const other of labels.filter(other => other !== label)) {
            const a = label.frame, b = other.frame
            assert(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
              label.id + ' clears ' + other.id)
          }
        }
        if (id === 'garden-places') {
          assert(links.some(link => link.curved), 'bent links use the component radius')
          for (const link of links) {
            assert.equal(link.dash, 'none', link.id + ' is a solid link')
            assert.equal(link.strokeWidth, '3.5px', link.id + ' uses the component stroke width')
          }
        }
        assert(gap <= 0.5, 'rows are ' + gap.toFixed(2) + ' card heights apart')
        if (width === 390) assert.equal(across, 2)
        else assert(ratio >= 1.3 && ratio <= 2.4, 'ratio ' + ratio.toFixed(2))
      } finally {
        await page.close()
      }
    })
  }
}

for (const width of [390, 1280]) test(`an empty zone is a card like the others, at ${width} px`, async () => {
  const page = await browser.newPage({ viewport: { width, height: 900 }, offline: true })
  try {
    await page.goto(pathToFileURL(path).href)
    const figure = page.locator('[data-dossier-drawing="garden-spare"]:visible')
    const sizes = await figure.locator('[data-archimate-card]').evaluateAll(cards => cards.map(card => card.dataset.archimateCard))
    assert.equal(sizes.length, 4)
    assert.equal(new Set(sizes).size, 1, sizes.join(', '))
    const spare = figure.locator('[data-scene-occurrence="occurrence:e.spare"]')
    if (width === 390) assert.equal(await spare.locator('[data-archimate-role=body]').count(), 0)
    else assert.match(await spare.textContent(), /Nothing in stock/)
    assert.equal(await spare.locator('[data-toggle]').count(), 0)
  } finally {
    await page.close()
  }
})

for (const width of [390, 1280]) test(`authored rows stay compact at ${width} px`, async () => {
  const page = await browser.newPage({ viewport: { width, height: 900 }, offline: true })
  try {
    await page.goto(pathToFileURL(path).href)
    const { across, places, gap } = await page.locator('[data-dossier-drawing="garden-staged"]:visible').evaluate(inspect)
    assert(gap <= 0.5, 'rows are ' + gap.toFixed(2) + ' card heights apart')
    if (width === 390) return assert.equal(across, 2)
    assert.equal(across, 3)
    assert.deepEqual(places.map(([, y]) => y < 1), [true, true, false, false, false])
    assert(Math.abs(places[1][0] - places[3][0]) < 0.01, 'shared stages align across the two rows')
  } finally {
    await page.close()
  }
})

test('at 390 px each card kicker clears its fold button in folded and open drawings', async context => {
  const input = nestedZones()
  const generic = input.root.document.context.visuals[0].scene.extensions[0]
  const presentation = JSON.parse(generic.source)
  const surfaces = presentation.entities['entity:greenhouse']
  Object.assign(surfaces, { anatomy: 'v2', align: 'left', icon: 'window' })
  surfaces.text.kicker = 'SENTROPIC & TIERS'
  generic.source = JSON.stringify(presentation)
  generic.contentHash = hashContent(generic.source)
  const phonePath = join(output, 'phone-kickers.html')
  await writeFile(phonePath, await build(input, { locale: 'en', imageBaseDir: fileURLToPath(imageBaseDir) }))
  const page = await browser.newPage({ viewport: { width: 390, height: 900 }, offline: true })
  try {
    await page.goto(pathToFileURL(phonePath).href)
    await page.locator('#dossier[data-dossier-ready]').waitFor()
    await page.evaluate(() => document.fonts.ready)
    const drawings = page.locator('[data-dossier-drawing][data-variant=phone]:visible')
    let tested = 0
    for (const drawing of await drawings.all()) {
      const inspect = () => drawing.locator('[data-scene-occurrence], [data-card]').evaluateAll(cards =>
        cards.map(card => {
          const toggle = card.querySelector('[data-toggle] > rect.hit')
          const kickers = [...card.querySelectorAll('text:is(.st-diagramCard-kicker, .st-diagramZone-kicker, [data-archimate-role=kicker], [data-slot=kicker])')]
          const bounds = toggle?.getBoundingClientRect()
          const gap = bounds && kickers.length ? Math.min(...kickers.map(kicker => {
            const line = kicker.getBoundingClientRect()
            return Math.max(bounds.left - line.right, line.left - bounds.right, bounds.top - line.bottom, line.top - bounds.bottom)
          })) : undefined
          const shell = card.querySelector('svg')
          const size = card.querySelector('[data-archimate-card]')?.dataset.archimateCard ??
            (shell && shell.getAttribute('width') + 'x' + shell.getAttribute('height'))
          return { id: card.dataset.sceneOccurrence ?? card.dataset.card, gap, size, kicker: kickers.map(line => line.textContent).join(' ') }
        }))
      const label = await drawing.getAttribute('data-dossier-drawing')
      const first = await inspect()
      if (label === 'garden-map') {
        const greenhouse = first.find(card => card.id === 'occurrence:e.greenhouse')
        assert.equal(greenhouse.kicker, 'SENTROPIC & TIERS')
        assert(greenhouse.gap > 0, 'SENTROPIC & TIERS clears the fold button')
        context.diagnostic(`SENTROPIC & TIERS clears the fold hit area by ${greenhouse.gap.toFixed(2)} px; card ${greenhouse.size}`)
      }
      const fold = drawing.locator('[data-drawing-action=fold]')
      if (await fold.count()) {
        const before = await drawing.getAttribute('data-collapsed')
        await fold.dispatchEvent('click')
        await drawing.and(page.locator(`[data-collapsed]:not([data-collapsed=${JSON.stringify(before)}])`)).waitFor()
      }
      for (const card of [...first, ...await inspect()]) {
        if (card.gap === undefined) continue
        tested++
        assert(card.gap > 0, `${label}/${card.id}: kicker ${JSON.stringify(card.kicker)} clears its fold button (${card.gap.toFixed(2)} px)`)
      }
    }
    assert(tested > 0)
  } finally {
    await page.close()
  }
})
