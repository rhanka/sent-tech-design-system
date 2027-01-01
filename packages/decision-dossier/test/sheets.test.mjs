import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build, check } from '../index.mjs'
import { imageBaseDir as imageBaseUrl } from './static-fixtures.mjs'
import { sheetDossier } from './fixtures/sheets.mjs'

const imageBaseDir = fileURLToPath(imageBaseUrl)

test('dossiers accept drawn sheets and linked concepts and keep card text in the alternative', async () => {
  const html = await build(sheetDossier(), { imageBaseDir })
  assert.match(html, /<dt>Pompe<\/dt>\s*<dd>Prélève l’eau<\/dd>/)
  assert.match(html, /Checked every spring, repaired in the autumn/)
})

test('check reports unknown sheet IDs and malformed links at their fields', async () => {
  const input = sheetDossier()
  const { sheets } = input.root.document
  sheets.abri.kindEntityId = 'missing-kind'
  sheets.abri.neighbours[0].entityId = 'missing-neighbour'
  let result = await check(input, { imageBaseDir })
  for (const [path, id] of [
    ['abri/kindEntityId', 'missing-kind'],
    ['abri/neighbours/0/entityId', 'missing-neighbour'],
    ['building', 'building'],
  ]) {
    assert(result.refusals.some(issue => issue.path === '/root/document/sheets/' + path &&
      issue.code === 'unknown-sheet-id' && issue.message.includes(id)))
  }

  sheets.abri.properties[0].source.href = 'javascript:void(0)'
  result = await check(input, { imageBaseDir })
  assert(result.refusals.some(issue => issue.path.endsWith('/properties/0/source/href') &&
    issue.message.includes('HTTP(S)')))
})
