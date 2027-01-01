import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { build, verify } from '../index.mjs'
import { example, fromV5, imageBaseDir, largeExample } from './static-fixtures.mjs'
import { inspectGeometry } from './static-geometry.mjs'

const executablePath = process.env.PAGES_TEST_CHROMIUM
assert(executablePath, 'Set PAGES_TEST_CHROMIUM to the Chromium executable.')
const output = resolve(process.env.DOSSIER_TEST_OUTPUT ?? new URL('../../../tmp/decision-dossier/static/', import.meta.url).pathname)
await mkdir(output, { recursive: true })
const packedEntry = process.env.DOSSIER_PACKED_ENTRY
const packedUrl = packedEntry && pathToFileURL(packedEntry)
const buildPage = packedUrl ? (await import(packedUrl)).build : build
const assets = packedUrl ? new URL('example/', packedUrl) : imageBaseDir
const exampleInput = packedUrl ? JSON.parse(await readFile(new URL('greenhouse.json', assets), 'utf8')) : example
const fixtures = new Map([
  ['example', exampleInput],
  [process.env.DOSSIER_V5 ? 'v5' : 'large', process.env.DOSSIER_V5 ? await fromV5(process.env.DOSSIER_V5) : largeExample()],
])
const files = new Map()
const report = {}
for (const [name, input] of fixtures) {
  const html = await buildPage(input, { locale: 'fr', imageBaseDir: fileURLToPath(assets) })
  assert(verify(html).ok, name)
  const path = join(output, name + '.html')
  await writeFile(path, html)
  files.set(name, path)
  report[name] = { bytes: Buffer.byteLength(html) }
}

const browser = await chromium.launch({ executablePath })
const problems = new Set()
async function withPage(options, run) {
  const context = await browser.newContext({ viewport: { width: 390, height: 900 }, offline: true, ...options })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror', error => problems.add(error.message))
    return await run(page, context)
  } finally {
    await context.close()
  }
}

async function measure(path, rate, staticPage) {
  const samples = []
  for (let trial = 0; trial < 5; trial++) {
    samples.push(await withPage({}, async (page, context) => {
      const session = await context.newCDPSession(page)
      await session.send('Emulation.setCPUThrottlingRate', { rate })
      await page.addInitScript(() => {
        window.dossierPaint = { shift: 0 }
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.dossierPaint.shift += entry.value
        }).observe({ type: 'layout-shift', buffered: true })
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) if (entry.name === 'first-contentful-paint') window.dossierPaint.fcp = entry.startTime
        }).observe({ type: 'paint', buffered: true })
        new MutationObserver(() => {
          const root = document.querySelector('#dossier')
          if (!document.getElementById('dossier-data') || window.firstDossierSvgs || !root) return
          window.firstDossierSvgs = [...root.querySelectorAll('.st-diagramView-stage > svg')]
        }).observe(document, { subtree: true, childList: true })
      })
      await page.goto(pathToFileURL(path).href, { waitUntil: 'commit' })
      if (staticPage) await page.locator('#dossier[data-dossier-ready]').waitFor()
      await page.waitForFunction(() => window.dossierPaint.fcp !== undefined, null, { timeout: 30000 })
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
      return page.evaluate(check => {
        const previous = window.firstDossierSvgs
        const current = [...document.querySelectorAll('.st-diagramView-stage > svg')]
        return {
          ...window.dossierPaint,
          ...(check && { sameSvg: previous?.length === current.length && previous.every((svg, index) => svg === current[index]) }),
        }
      }, staticPage)
    }))
  }
  return {
    fcp: samples.map(sample => sample.fcp).sort((a, b) => a - b)[2],
    shift: Math.max(...samples.map(sample => sample.shift)),
    sameSvg: staticPage ? samples.every(sample => sample.sameSvg) : undefined,
    samples,
  }
}

try {
  for (const [name, input] of fixtures) {
    const path = files.get(name)
    const dossier = input.root.document
    const blocks = [dossier.context, ...dossier.questions.flatMap(question => [question, ...question.options]), ...dossier.annexes ?? []]
    const visualIds = blocks.flatMap(block => (block.visuals ?? [])
      .filter(visual => visual.kind === 'diagram' || visual.component === 'DiagramView').map(visual => visual.id))
    const v5Labels = name === 'v5' ? blocks.flatMap(block => block.visuals ?? []).reduce((total, visual) => {
      const extension = visual.scene?.extensions.find(entry => entry.namespace === 'sentropic:diagram-presentation')
      const relations = extension ? JSON.parse(extension.source).relations : {}
      return total + Object.values(relations ?? {}).filter(relation => relation.label).length
    }, 0) : undefined
    const last = dossier.annexes.at(-1)
    const dimensions = new Map()
    report[name].labels = 0
    for (const width of [320, 360, 390, 412, 1440]) {
      for (const colorScheme of ['light', 'dark']) {
        for (const javaScriptEnabled of [false, true]) {
          await withPage({ viewport: { width, height: 900 }, colorScheme, javaScriptEnabled }, async page => {
            await page.goto(pathToFileURL(path).href)
            if (javaScriptEnabled) await page.locator('#dossier[data-dossier-ready]').waitFor()
            await page.evaluate(() => document.fonts.ready)
            assert.equal(await page.locator('h1').textContent(), dossier.title)
            const theme = page.locator('nav[aria-label="Apparence"] button:visible')
            assert.equal(await theme.count(), 1)
            assert.equal(await theme.getAttribute('aria-label'), colorScheme === 'light' ? 'Mode sombre' : 'Mode clair')
            assert.equal(await theme.locator('svg').count(), 1)
            const finalLine = last.body.trim().split(/\r?\n/).at(-1).replace(/^[-*] /, '').replaceAll('**', '')
            const lastBlock = page.locator('[data-anchor-id="' + last.id + '"]')
            assert((await lastBlock.innerText()).trimEnd().endsWith(finalLine))
            assert.equal(await page.locator('[data-dossier-option]').count(),
              dossier.questions.reduce((total, question) => total + question.options.length, 0))
            assert.equal(await page.locator('.st-decisionDossier__note').count(), dossier.questions.length)
            if (name !== 'example') assert(await page.locator('table').count() > 0)
            const geometry = await page.evaluate(inspectGeometry)
            assert.deepEqual(Object.keys(geometry.diagrams).sort(), [...visualIds].sort())
            assert.equal(geometry.count, visualIds.length)
            if (v5Labels !== undefined) assert.equal(geometry.labels, v5Labels)
            if (name === 'large') {
              const expected = width <= 600 ? 'phone ' : 'wide '
              const id = dossier.context.visuals.find(visual => visual.component === 'DiagramView').id
              assert(geometry.diagrams[id].startsWith(expected))
            }
            assert.equal(geometry.overflow, 0, [name, width, colorScheme, 'overflow'].join(' '))
            for (const failure of geometry.failures) problems.add(name + ': ' + failure)
            report[name].labels = geometry.labels
            for (const [id, frame] of Object.entries(geometry.diagrams)) {
              const key = id + ' ' + frame.split(' ')[0]
              if (dimensions.has(key)) assert.equal(frame, dimensions.get(key), key)
              else dimensions.set(key, frame)
            }
            if (process.env.DOSSIER_CAPTURE && [390, 1440].includes(width)) {
              const filename = [name, width, colorScheme, javaScriptEnabled ? 'scripts' : 'static'].join('-') + '.png'
              await page.evaluate(() => Promise.all([...document.images].map(image => {
                image.loading = 'eager'
                return image.decode()
              })))
              await page.screenshot({ path: join(output, filename), fullPage: true, animations: 'disabled' })
              if (name === 'v5' && colorScheme === 'light' && !javaScriptEnabled) {
                for (const id of visualIds) {
                  await page.locator('[data-dossier-drawing="' + id + '"]:visible :is(.st-diagramView-stage, .dossier-phone-cards)').screenshot({
                    path: join(output, [name, width, id].join('-') + '.png'),
                  })
                }
              }
            }
          })
        }
      }
    }
    if (name === 'example') {
      await withPage({ viewport: { width: 768, height: 900 }, hasTouch: true, isMobile: true }, async (page, context) => {
        await page.goto(pathToFileURL(path).href)
        await page.locator('#dossier[data-dossier-ready]').waitFor()
        const figure = page.locator('[data-dossier-drawing]:visible').first()
        const svg = figure.locator('.st-diagramView-stage > svg')
        await svg.scrollIntoViewIfNeeded()
        const { x, y, width, height } = await svg.boundingBox()
        const session = await context.newCDPSession(page)
        const points = spread => [-spread, spread].map((dx, id) =>
          ({ x: x + width / 2 + dx, y: y + height / 2, id }))
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(20) })
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(45) })
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        assert((await svg.boundingBox()).width > width, 'Pinch zoom did not enlarge the SVG')
        const full = figure.locator('[data-drawing-action=fullscreen]')
        await full.click()
        await figure.locator('[data-drawing-action=fullscreen][aria-pressed=true]').waitFor()
        await full.click()
        await figure.locator('[data-drawing-action=fullscreen][aria-pressed=false]').waitFor()
      })
    }
    if (name === 'v5') {
      for (const width of [768, 1440]) {
        await withPage({ viewport: { width, height: 900 } }, async page => {
          await page.goto(pathToFileURL(path).href)
          await page.locator('#dossier[data-dossier-ready]').waitFor()
          for (const figure of await page.locator('[data-dossier-drawing]:visible').all()) {
            const fold = figure.locator('[data-drawing-action=fold]')
            if (await fold.count() === 0) continue
            const svg = figure.locator('.st-diagramView-stage > svg')
            const original = await svg.getAttribute('viewBox')
            await fold.click()
            assert.equal(await fold.getAttribute('aria-label'), 'Tout déplier')
            assert.equal(await fold.locator('xpath=../..').getByRole('tooltip', { includeHidden: true }).textContent(), 'Tout déplier')
            await fold.click()
            assert.equal(await fold.getAttribute('aria-label'), 'Tout replier')
            assert.equal(await svg.getAttribute('viewBox'), original)
          }
        })
      }
    }
    for (const rate of [1, 4]) {
      const result = await measure(path, rate, true)
      report[name]['cpu' + rate] = result
      if (result.fcp >= (rate === 1 ? 500 : 1500)) problems.add(name + ' CPU ' + rate + ' FCP ' + result.fcp + ' ms')
      if (result.shift >= 0.01) problems.add(name + ' CPU ' + rate + ' layout shift ' + result.shift)
      if (!result.sameSvg) problems.add(name + ' hydration replaced the SVG')
    }
  }
  const baselineDir = process.env.DOSSIER_BASELINE_DIR
  if (baselineDir) {
    for (const name of fixtures.keys()) {
      const baseline = join(baselineDir, name + '-before.html')
      const original = await readFile(baseline)
      const verification = verify(original)
      assert(verification.ok, `${name} baseline verification failed: ${verification.refusals.map(issue => issue.code).join(', ')}`)
      const before = report[name].before = { bytes: original.length }
      for (const rate of [1, 4]) before['cpu' + rate] = await measure(baseline, rate, false)
    }
  }
} finally {
  await browser.close()
  report.problems = [...problems]
  await writeFile(join(output, 'measurements.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
}
assert.deepEqual([...problems], [])
