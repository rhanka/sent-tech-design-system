import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { build } from '../index.mjs'
import { imageBaseDir } from './static-fixtures.mjs'
import { nestedZones } from './fixtures/nested-zones.mjs'

const executablePath = process.env.PAGES_TEST_CHROMIUM
assert(executablePath, 'Set PAGES_TEST_CHROMIUM to the Chromium executable.')
const output = resolve(process.env.DOSSIER_TEST_OUTPUT ?? new URL('../../../tmp/decision-dossier/static/', import.meta.url).pathname)
const path = join(output, 'nested-zones.html')
const unpackedPath = join(output, 'nested-zones-without-folds.html')
/** Longest time from a click to the painted drawing. The phone runs its page on a processor slowed four times. */
const screens = [{ name: 'computer', width: 1280, rate: 1, limit: 100 }, { name: 'phone', width: 390, rate: 4, limit: 300 }]
const trials = 3
let browser

before(async () => {
  await mkdir(output, { recursive: true })
  const html = await build(nestedZones(), { locale: 'en', imageBaseDir: fileURLToPath(imageBaseDir) })
  await writeFile(path, html)
  await writeFile(unpackedPath, html.replace(/(<script id="dossier-data"[^>]*>)([^\n]+)(<\/script>)/, (_, open, json, close) => {
    const data = JSON.parse(json)
    assert(data.folds)
    delete data.folds
    return open + JSON.stringify(data) + close
  }))
  browser = await chromium.launch({ executablePath })
})
after(async () => browser?.close())

/** Clicks one control. The time runs until the frame after which nothing in the drawing changes or moves any more. */
async function fold(figure, zone) {
  const control = figure.querySelector(zone ? `[data-scene-occurrence="occurrence:e.${zone}"] [data-toggle]` : '[data-drawing-action=fold]')
  const before = figure.dataset.collapsed
  const painted = () => new Promise(done => requestAnimationFrame(() => {
    const frame = new MessageChannel()
    frame.port1.onmessage = () => done(performance.now())
    frame.port2.postMessage(null)
  }))
  let still
  const observer = new MutationObserver(() => { still = painted() })
  observer.observe(figure, { subtree: true, childList: true, attributes: true })
  const start = performance.now()
  control.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  while (figure.dataset.collapsed === before) {
    if (performance.now() - start > 5000) throw new Error('No new fold state after a click on ' + (zone ?? 'the fold command'))
    await new Promise(done => setTimeout(done))
  }
  await Promise.all(figure.getAnimations({ subtree: true }).map(animation => animation.finished))
  const moved = await painted()
  await new Promise(done => setTimeout(done, 500))
  observer.disconnect()
  return Math.max(moved, await still) - start
}

// The first click lands on a page that has laid nothing out. The next ones leave the states stored in the page.
const clicks = {
  'garden-map': ['greenhouse', 'nursery', 'cellar', 'shed', undefined, undefined],
  'garden-places': ['greenhouse', 'nursery', 'cellar', 'shed', undefined, undefined],
  'garden-sheet': ['control', 'record', 'sensing', 'control', undefined, undefined],
}

for (const { name, width, rate, limit } of screens) for (const [id, zones] of Object.entries(clicks)) {
  test(`every fold of ${id} is painted within ${limit} ms on a ${name}, the first click included`, async context => {
    const times = zones.map(() => [])
    for (let trial = 0; trial < trials; trial++) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, offline: true })
      try {
        await page.goto(pathToFileURL(path).href)
        await page.locator('#dossier[data-dossier-ready]').waitFor()
        const figure = page.locator(`[data-dossier-drawing="${id}"]:visible`)
        await figure.scrollIntoViewIfNeeded()
        const session = await page.context().newCDPSession(page)
        await session.send('Emulation.setCPUThrottlingRate', { rate })
        for (const [index, zone] of zones.entries()) {
          times[index].push(await figure.evaluate(fold, zone))
        }
      } finally {
        await page.close()
      }
    }
    context.diagnostic(zones.map((zone, index) => `${zone ?? 'all'} ${times[index].map(time => time.toFixed(1)).join('/')} ms`).join(', '))
    for (const [index, samples] of times.entries()) for (const [trial, time] of samples.entries()) {
      assert(time <= limit, `trial ${trial + 1}, click ${index + 1} (${zones[index] ?? 'all'}) took ${time.toFixed(1)} ms, the limit is ${limit} ms`)
    }
  })
}

for (const failure of ['error', 'timeout']) {
  test(`folds recover when the first worker fails by ${failure}`, async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, offline: true })
    try {
      await page.addInitScript(failure => {
        const Worker = window.Worker
        window.workerStarts = 0
        window.Worker = class extends EventTarget {
          constructor(url) {
            super()
            if (++window.workerStarts > 1) return new Worker(url)
          }
          postMessage() {
            if (failure === 'error') queueMicrotask(() => this.dispatchEvent(new Event('error')))
          }
          terminate() {
            window.firstWorkerTerminated = true
          }
        }
        // Make the first click issue an urgent job before any warm-up.
        window.IntersectionObserver = class { observe() {} disconnect() {} }
      }, failure)
      await page.goto(pathToFileURL(unpackedPath).href)
      await page.locator('#dossier[data-dossier-ready]').waitFor()
      const drawing = page.locator('[data-dossier-drawing="garden-map"]:visible')
      const toggle = name => drawing.locator(`[data-scene-occurrence="occurrence:e.${name}"] [data-toggle]`)
      await toggle('greenhouse').dispatchEvent('click')
      await toggle('greenhouse').and(page.locator('[aria-expanded=true]')).waitFor({ timeout: 9000 })
      assert(await page.evaluate(() => window.firstWorkerTerminated))
      await toggle('shed').dispatchEvent('click')
      await toggle('shed').and(page.locator('[aria-expanded=true]')).waitFor({ timeout: 9000 })
      assert((await page.evaluate(() => window.workerStarts)) > 1, 'the next uncached fold can start a worker')
      assert.equal(await drawing.locator('[aria-busy]').count(), 0)
    } finally {
      await page.close()
    }
  })
}
