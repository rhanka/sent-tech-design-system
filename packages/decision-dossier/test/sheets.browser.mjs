import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { build } from '../index.mjs'
import { imageBaseDir as imageBaseUrl } from './static-fixtures.mjs'
import { sheetDossier } from './fixtures/sheets.mjs'

const imageBaseDir = fileURLToPath(imageBaseUrl)

const executablePath = process.env.PAGES_TEST_CHROMIUM
assert(executablePath, 'Set PAGES_TEST_CHROMIUM to the Chromium executable.')
const output = resolve(process.env.DOSSIER_TEST_OUTPUT ?? new URL('../../../tmp/decision-dossier/static/', import.meta.url).pathname)
const file = resolve(output, 'sheets.html')
let browser

before(async () => {
  await mkdir(output, { recursive: true })
  await writeFile(file, await build(sheetDossier(), { locale: 'en', imageBaseDir }))
  browser = await chromium.launch({ executablePath })
})
after(async () => browser?.close())

for (const width of [390, 1280]) {
  test(`inspect, navigate, close and fold at ${width}px`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, offline: true })
    try {
      await page.goto(pathToFileURL(file).href)
      await page.locator('#dossier[data-dossier-ready]').waitFor()
      const atlas = page.locator('[data-dossier-drawing="atlas"]:visible')
      const shelter = atlas.locator('[data-sheet-target="abri"]')
      const toggle = shelter.locator('[data-toggle]')
      const sheet = page.getByRole('dialog')
      await toggle.press('Enter')
      await atlas.locator('[data-card="abri"][data-container="folded"]').waitFor()
      assert.equal(await sheet.count(), 0)
      await shelter.click()
      await sheet.getByRole('heading', { name: 'Water shelter' }).waitFor()
      const box = await sheet.boundingBox()
      assert.equal(Math.round(box.x + box.width), width)
      if (width === 390) {
        assert.equal(Math.round(box.y + box.height), 900)
        assert(box.y > 0)
      } else {
        assert.equal(box.y, 0)
        assert.equal(box.height, 900)
      }
      assert.equal(await sheet.getByText('Shelters the pump.').count(), 1)
      assert.equal(await sheet.getByRole('link', { name: 'The context' }).getAttribute('href'), '#contexte')
      assert.equal(await sheet.getByRole('link', { name: 'Garden plan' }).getAttribute('href'), '#garden-sheet')
      await sheet.getByRole('button', { name: 'Building', exact: true }).click()
      await sheet.getByRole('heading', { name: 'Building concept' }).waitFor()
      await sheet.getByRole('button', { name: 'Close the inspector' }).click()
      await sheet.waitFor({ state: 'hidden' })
      assert(await shelter.evaluate(element => document.activeElement === element))
      await page.keyboard.press('Enter')
      await sheet.getByRole('button', { name: /Water control/ }).press('Enter')
      await sheet.getByRole('heading', { name: 'Water control' }).waitFor()
      assert.equal(await sheet.getByText('ArchiMate grouping').count(), 1)
      assert.equal(await sheet.getByRole('button', { name: 'ArchiMate grouping' }).count(), 0)
      await page.keyboard.press('Escape')
      await sheet.waitFor({ state: 'hidden' })
      const control = page.locator('[data-dossier-drawing="garden-sheet"]:visible [data-sheet-target="entity:control"]')
      await control.press('Enter')
      await sheet.getByRole('heading', { name: 'Water control' }).waitFor()
      await sheet.getByRole('button', { name: 'Close the inspector' }).click()
      await sheet.waitFor({ state: 'hidden' })
      await toggle.press('Enter')
      const pump = atlas.locator('[data-card="pompe"]')
      await pump.click()
      assert.equal(await sheet.count(), 0)
      await atlas.getByText('Read the diagram as text').click()
      await atlas.locator('.dossier-drawing-text').getByText('Prélève l’eau').waitFor()
    } finally {
      await page.close()
    }
  })
}
