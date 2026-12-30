import assert from 'node:assert/strict'
import { test } from 'node:test'
import { embedImage } from '../images.mjs'

const dataUrl = hex => 'data:image/jpeg;base64,' + Buffer.from(hex, 'hex').toString('base64')

test('JPEG embedding requires a bounded frame header with dimensions and components', async () => {
  const frame = dataUrl('ffd8 ffe0 0004 ffc0 ffc2 000b 08 0001 0001 01 011100 ffd9'.replaceAll(' ', ''))
  assert.equal(await embedImage(frame, undefined, 1000), frame)

  for (const hex of [
    'ffd8ff00',
    'ffd8ffe00004ffc0ffd9',
    'ffd8ffc2000b080001000101',
    'ffd8ffc2000b080000000101011100ffd9',
    'ffd8ffc2000b080001000101010000ffd9',
  ]) {
    await assert.rejects(embedImage(dataUrl(hex), undefined, 1000), /declared JPEG/)
  }
})
