import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { build } from '../index.mjs'
import greenhouse from '../example/greenhouse.json' with { type: 'json' }
import nativeDiagram from './fixtures/native-diagram.json' with { type: 'json' }

const input = structuredClone(greenhouse)
const dossier = input.root.document
dossier.context.visuals.push(nativeDiagram)
const blocks = [dossier.context, ...dossier.questions.flatMap(question => [question, ...question.options]), ...dossier.annexes]
const allVisuals = blocks.flatMap(block => block.visuals ?? [])
const drawings = allVisuals.filter(visual => visual.component === 'DiagramView').map(visual => visual.data)
const anchors = [...blocks, ...allVisuals].map(block => block.id)

const executablePath = process.env.PAGES_TEST_CHROMIUM
assert(executablePath, 'Set PAGES_TEST_CHROMIUM to the Chromium executable.')
const output = resolve(process.env.DOSSIER_TEST_OUTPUT ?? new URL('../../../tmp/decision-dossier/browser/', import.meta.url).pathname)
const captures = pathToFileURL(output + '/')
const url = new URL('dossier.html', captures)
await mkdir(captures, { recursive: true })
const imageBaseDir = fileURLToPath(new URL('../example/', import.meta.url))
await writeFile(url, await build(input, { locale: 'fr', imageBaseDir }))
const browser = await chromium.launch({ executablePath })
const dimensions = new Map()
let labelsChecked = 0
let arrowsChecked = 0

async function openPage(width, theme) {
  const context = await browser.newContext({
    viewport: { width, height: 900 }, offline: true, colorScheme: theme,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (request.url() !== url.href && !/^(data:|blob:)/.test(request.url())) errors.push(request.url())
  })
  await page.goto(url.href)
  await page.locator('#dossier[data-dossier-ready]').waitFor()
  assert.equal(await page.locator('.st-diagramView:visible .st-diagramView-stage > svg').count(), width <= 600 ? 0 : 3)
  assert.equal(await page.locator('.dossier-phone-cards:visible').count(), width <= 600 ? 4 : 0)
  await page.evaluate(() => document.fonts.ready)
  const image = page.locator('[data-anchor-id="reserve-capture"] img')
  await image.evaluate(async img => {
    img.loading = 'eager'
    await img.decode()
  })
  assert.deepEqual(await image.evaluate(img => [img.naturalWidth, img.naturalHeight]), [460, 204])
  return { page, context, errors }
}

async function inspectFigure(page, figure, drawing, folded, width, theme) {
  const expected = drawing.scene.links.filter(link => !folded || drawing.notation !== 'simple')
  const rendered = await figure.locator('.st-diagramView-stage > svg').evaluate(svg => {
    const boxes = [...svg.querySelectorAll(':scope > [data-card]:not([data-container="open"])')]
    const lines = [...svg.querySelectorAll('[data-label]')].map(label => {
      const id = label.getAttribute('data-label')
      const r = label.getBoundingClientRect()
      const link = svg.querySelector(`[data-link="${CSS.escape(id)}"] path`)
      let distance = Infinity
      if (link) {
        const length = link.getTotalLength()
        for (let i = 0; i <= 200; i++) {
          const point = link.getPointAtLength(length * i / 200).matrixTransform(link.getScreenCTM())
          distance = Math.min(distance, Math.hypot(Math.max(r.left - point.x, 0, point.x - r.right),
            Math.max(r.top - point.y, 0, point.y - r.bottom)))
        }
      }
      const overlaps = boxes.some(box => {
        // The invisible hit target extends past the painted card.
        const shapes = [...box.querySelectorAll('rect, path, polygon')].filter(shape => {
          const style = getComputedStyle(shape)
          return style.pointerEvents !== 'all' && style.stroke !== 'none' && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(style.stroke)
        }).map(shape => shape.getBoundingClientRect())
        const b = shapes.sort((x, y) => y.width * y.height - x.width * x.height)[0] ?? box.getBoundingClientRect()
        return Math.min(b.right, r.right) - Math.max(b.left, r.left) > 2 &&
          Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 2
      })
      return { id, lines: [...label.querySelectorAll('text')].map(text => text.textContent.trim()), distance, overlaps }
    })
    const stage = svg.parentElement
    const cards = [...svg.querySelectorAll(':scope > [data-card]')]
    const placement = cards.map(card => [card.dataset.card, card.getAttribute('transform')])
    return { lines, placement, arrows: [...svg.querySelectorAll('[data-link]')].map(link => ({
      id: link.getAttribute('data-link'),
      length: [...link.querySelectorAll('path')].reduce((total, chemin) => total + chemin.getTotalLength(), 0),
    })), width: stage.clientWidth, scroll: stage.scrollWidth }
  })
  const description = `${drawing.notation} ${width} ${theme} ${folded ? 'folded' : 'open'}`
  assert.equal(rendered.scroll, rendered.width, `Diagram overflow · ${description}`)
  assert.deepEqual(rendered.arrows.map(link => link.id).sort(), expected.map(link => link.id).sort(), `Visible arrows · ${description}`)
  assert.deepEqual(rendered.lines.map(label => label.id).sort(), expected.map(link => link.id).sort(), `Visible labels · ${description}`)
  for (const label of rendered.lines) {
    const text = expected.find(link => link.id === label.id).label
    assert.equal(label.lines.join(' '), text, `Word break or changed label · ${description}`)
    assert(label.distance <= 5, `Detached label (${label.distance}px) · ${description}`)
    assert(!label.overlaps, `Label overlaps a card · ${description}`)
    labelsChecked++
  }
  for (const link of rendered.arrows) {
    assert(link.length > 0, `Empty arrow · ${description}`)
    arrowsChecked++
  }
  const key = `${drawing.notation}-${folded}`
  const geometry = { placement: rendered.placement, arrows: rendered.arrows }
  if (dimensions.has(key)) assert.deepEqual(geometry, dimensions.get(key), `Layout changed · ${description}`)
  else dimensions.set(key, geometry)
  assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), `Page overflow · ${description}`)
}

function assertYaml(yaml) {
  for (const text of ['dossier: decision:serre-des-aulnes', 'tour: tour:1', 'q1:', 'q2:', 'option: soir', 'option: sonde',
    'Prévoir une relève.', 'Vérifier la sonde.', 'Tenir le registre.']) assert(yaml.includes(text), text)
}

try {
  for (const width of [1440, 412, 390, 360, 320]) {
    for (const theme of ['light', 'dark']) {
      const { page, context, errors } = await openPage(width, theme)
      try {
        assert.equal(await page.locator('html').evaluate(e => getComputedStyle(e).colorScheme), theme)
        if (width <= 600) {
          for (const { id, data } of allVisuals.filter(visual => visual.component === 'DiagramView')) {
            const cards = page.locator(`[data-dossier-drawing="${id}"] .dossier-phone-cards:visible`)
            assert.equal(await cards.locator('[data-phone-item]').count(), data.scene.cards.length)
            assert.equal(await cards.locator('[data-phone-link]').count(), data.scene.links.length)
          }
          await page.locator('.dossier-phone-cards:visible').getByText('Float gauge', { exact: true }).waitFor()
          assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), `Page overflow · ${width}`)
          if (process.env.DOSSIER_TEST_OUTPUT && width === 390) {
            await page.screenshot({ path: fileURLToPath(new URL(`${width}-${theme}-cards.png`, captures)), fullPage: true, animations: 'disabled' })
          }
          assert.deepEqual(errors, [])
          console.log(`${width} px · ${theme} · cards`)
          continue
        }
        const native = page.locator(`[data-anchor-id="${nativeDiagram.id}"]`)
        const nativeFigure = native.locator('[data-dossier-drawing].st-diagramSceneFigure:visible')
        await nativeFigure.getByText('Float gauge', { exact: true }).waitFor()
        assert.equal(await nativeFigure.evaluate(figure => figure.closest('details')), null)
        const nativeZones = nativeFigure.locator('[data-scene-kind="zone"]')
        assert.equal(await nativeZones.count(), 1)
        await native.getByRole('button', { name: 'Tout replier', exact: true }).click()
        await nativeFigure.getByText('Float gauge', { exact: true }).waitFor({ state: 'hidden' })
        await native.getByRole('button', { name: 'Tout déplier', exact: true }).click()
        await nativeFigure.getByText('Float gauge', { exact: true }).waitFor()
        const figures = page.locator('.st-diagramView:visible')
        const figuresData = drawings
        for (const folded of [false, true]) {
          for (const [i, drawing] of figuresData.entries()) {
            const figure = figures.nth(i)
            if (folded) {
              await figure.getByRole('button', { name: 'Tout replier', exact: true }).click()
              assert.equal(await figure.locator('[data-container="open"]').count(), 0)
            }
            assert.equal(await figure.locator('[data-card]').count(), drawing.scene.cards.filter(card => !folded || !card.parent).length)
            await inspectFigure(page, figure, drawing, folded, width, theme)
          }
          if (process.env.DOSSIER_TEST_OUTPUT && width === 1440) {
            const filename = `${width}-${theme}-${folded ? 'folded' : 'open'}.png`
            await page.evaluate(() => scrollTo(0, 0))
            await page.screenshot({ path: fileURLToPath(new URL(filename, captures)), fullPage: true, animations: 'disabled' })
          }
        }
        for (const [i, drawing] of figuresData.entries()) {
          const figure = figures.nth(i)
          await figure.getByRole('button', { name: 'Tout déplier', exact: true }).click()
          assert.equal(await figure.locator('[data-card]').count(), drawing.scene.cards.length)
        }
        assert.deepEqual(errors, [])
        console.log(`${width} px · ${theme} · open, folded and reopened`)
      } finally {
        await context.close()
      }
    }
  }

  const { page, context, errors } = await openPage(768, 'light')
  try {
    const atlas = page.locator('.st-diagramView:visible').first()
    const abri = atlas.locator('[data-card="abri"]')
    await abri.locator('[data-toggle]').press('Enter')
    assert.equal(await abri.getAttribute('data-container'), 'folded')
    await abri.locator('[data-toggle]').press('Enter')
    assert.equal(await abri.getAttribute('data-container'), 'open')
    await abri.press('Enter')
    await page.getByRole('button', { name: 'Serre', exact: true }).click()
    assert.equal(await atlas.locator('[data-card="serre"]').getAttribute('aria-current'), 'true')
    const svg = atlas.locator('.st-diagramView-stage > svg')
    const fit = (await svg.boundingBox()).width
    await atlas.locator('[data-drawing-action=in]').click()
    const size = (await svg.boundingBox()).width
    assert(size > fit)
    assert.equal(await atlas.locator('[data-drawing-zoom]').textContent(), '125\u00a0%')
    await atlas.getByRole('button', { name: 'Ajuster', exact: true }).click()
    assert.equal((await svg.boundingBox()).width, fit)
    assert.equal(await atlas.locator('[data-drawing-zoom]').textContent(), '100\u00a0%')
    await page.getByRole('button', { name: 'Mode sombre', exact: true }).click()
    assert.equal(await page.locator('html').evaluate(e => getComputedStyle(e).colorScheme), 'dark')
    assert.equal(await page.getByRole('button', { name: 'Mode clair', exact: true }).evaluate(button => button === document.activeElement), true)

    for (const id of anchors) assert.equal(await page.locator('[id=' + JSON.stringify('dossier-block-' + id) + ']').count(), 1)
    assert.equal(await page.locator('input[type=radio]:checked').count(), 0)
    await page.locator('input[value=matin]').check()
    await page.locator('input[value=soir]').check()
    await page.locator('input[value=sonde]').check()
    await page.getByLabel('Commentaire Q1', { exact: true }).fill('Prévoir une relève.')
    await page.getByLabel('Commentaire Q2', { exact: true }).fill('Vérifier la sonde.')
    await page.getByLabel('Commentaire général', { exact: true }).fill('Tenir le registre.')
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async (text) => { window.copiedText = text },
      } })
    })
    await page.getByRole('button', { name: 'Copier réponse', exact: true }).click()
    assertYaml(await page.evaluate(() => window.copiedText))
    await page.getByLabel('Commentaire général', { exact: true }).fill('x'.repeat(400))
    assert(await page.locator('.st-decisionDossier__yaml').evaluate(e => e.scrollWidth === e.clientWidth || ['auto', 'scroll'].includes(getComputedStyle(e).overflowX)))
    await page.getByLabel('Commentaire général', { exact: true }).fill('Tenir le registre.')
    await page.evaluate(() => {
      navigator.clipboard.writeText = async () => { throw new Error('Copie refusée') }
    })
    await page.getByRole('button', { name: 'Copier réponse', exact: true }).click()
    const field = page.getByRole('textbox', { name: 'Texte de la réponse YAML' })
    assertYaml(await field.inputValue())
    assert(await field.evaluate(e => e.selectionEnd - e.selectionStart === e.value.length))
    await page.getByLabel('Commentaire général', { exact: true }).fill('x'.repeat(400))
    for (const answer of [field, page.locator('.st-decisionDossier__yaml')]) {
      if (await answer.isVisible()) assert(await answer.evaluate(e => e.scrollWidth <= e.clientWidth || ['auto', 'scroll'].includes(getComputedStyle(e).overflowX)))
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth))
    assert.deepEqual(errors, [])
    // A split word must fail the same check.
    await atlas.locator('[data-label="eau"] text').evaluate(text => {
      const secondLine = text.cloneNode()
      text.textContent = 'E'
      secondLine.textContent = 'au'
      secondLine.setAttribute('y', String(Number(text.getAttribute('y')) + 22))
      text.after(secondLine)
    })
    await assert.rejects(inspectFigure(page, atlas, drawings[0], false, 768, 'dark'), /Word break/)
    console.log(`${labelsChecked} labels, ${arrowsChecked} arrows · keyboard folding, neighbours, zoom, theme and copy checked`)
  } finally {
    await context.close()
  }
} finally {
  await browser.close()
}

const skills = fileURLToPath(new URL('../../skills/dist/cli.js', import.meta.url))
execFileSync(process.execPath, [process.env.DOSSIER_SKILLS_CLI ?? skills, 'check', fileURLToPath(url), '--no-side-rails'], { stdio: 'inherit' })
