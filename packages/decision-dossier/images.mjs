import { constants } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { extname, isAbsolute, relative, sep, win32 } from 'node:path'

const dataUrl = /^data:image\/(png|jpeg|gif|webp|avif);base64,([A-Za-z0-9+/]+={0,2})$/
const imageTypes = new Map([
  ['.png', 'png'], ['.jpg', 'jpeg'], ['.jpeg', 'jpeg'], ['.gif', 'gif'],
  ['.webp', 'webp'], ['.avif', 'avif'],
])

const jpegFrames = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

function hasJpegFrame(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false
  let offset = 2
  while (offset < bytes.length && bytes[offset++] === 0xff) {
    while (bytes[offset] === 0xff) offset++
    const marker = bytes[offset++]
    if (marker === 0x01) continue
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xda) || offset + 2 > bytes.length) return false
    const size = bytes.readUInt16BE(offset)
    if (size < 2 || offset + size > bytes.length) return false
    if (jpegFrames.has(marker)) {
      if (size < 11) return false
      const precision = bytes[offset + 2]
      const components = bytes[offset + 7]
      const lossless = (marker & 0x03) === 3
      const validPrecision = lossless ? precision >= 2 && precision <= 16 :
        precision === 8 || (marker !== 0xc0 && precision === 12)
      if (!validPrecision || size !== 8 + 3 * components || !bytes.readUInt16BE(offset + 3) ||
          !bytes.readUInt16BE(offset + 5)) return false
      const ids = new Set()
      for (let index = offset + 8; index < offset + size; index += 3) {
        const sampling = bytes[index + 1]
        if (ids.has(bytes[index]) || ![1, 2, 3, 4].includes(sampling >> 4) ||
            ![1, 2, 3, 4].includes(sampling & 15) || bytes[index + 2] > (lossless ? 0 : 3)) return false
        ids.add(bytes[index])
      }
      return true
    }
    offset += size
  }
  return false
}

function matchesType(bytes, type) {
  const tag = (start, end) => bytes.toString('latin1', start, end)
  switch (type) {
    case 'png':
      return bytes.length >= 33 && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
        bytes.readUInt32BE(8) === 13 && tag(12, 16) === 'IHDR' && bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0
    case 'jpeg':
      return hasJpegFrame(bytes)
    case 'gif':
      return bytes.length >= 13 && ['GIF87a', 'GIF89a'].includes(tag(0, 6)) &&
        bytes.readUInt16LE(6) > 0 && bytes.readUInt16LE(8) > 0
    case 'webp':
      return bytes.length >= 20 && tag(0, 4) === 'RIFF' && tag(8, 12) === 'WEBP' &&
        ['VP8 ', 'VP8L', 'VP8X'].includes(tag(12, 16)) && bytes.readUInt32LE(4) + 8 <= bytes.length
    case 'avif': {
      if (bytes.length < 16 || tag(4, 8) !== 'ftyp') return false
      const size = bytes.readUInt32BE()
      if (size < 16 || size > bytes.length) return false
      const avif = offset => ['avif', 'avis'].includes(tag(offset, offset + 4))
      if (avif(8)) return true
      for (let offset = 16; offset + 4 <= size; offset += 4) {
        if (avif(offset)) return true
      }
      return false
    }
  }
}

function assertWithin(base, file) {
  const path = relative(base, file)
  if (path === '..' || path.startsWith('..' + sep) || isAbsolute(path)) {
    throw new Error('Use an image inside the image directory, including after resolving symbolic links.')
  }
}

async function readImage(baseDir, source, limit) {
  let file
  try {
    const base = await realpath(baseDir)
    // Preserve path segments so the filesystem resolves links before subsequent '..' segments.
    file = await realpath(base + sep + source)
    assertWithin(base, file)
  } catch (error) {
    if (!error.code) throw error
    throw new Error('Check that the image directory and relative file path exist and are readable.')
  }
  try {
    const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0))
    try {
      const stat = await handle.stat()
      if (!stat.isFile()) throw new Error('Use a regular image file.')
      if (stat.size > limit) throw new Error(`Use an image of at most ${limit} bytes.`)
      const bytes = Buffer.allocUnsafe(stat.size + 1)
      let offset = 0
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
        if (!bytesRead) break
        offset += bytesRead
      }
      if (offset !== stat.size) throw new Error('Keep the image unchanged while it is being read and try again.')
      return bytes.subarray(0, offset)
    } finally {
      await handle.close()
    }
  } catch (error) {
    if (!error.code) throw error
    throw new Error('Check that the image file is readable.')
  }
}

export async function embedImage(source, baseDir, limit) {
  const inline = dataUrl.exec(source)
  let type, bytes
  if (inline) {
    const [, mime, encoded] = inline
    type = mime
    bytes = Buffer.from(encoded, 'base64')
    if (bytes.toString('base64') !== encoded) throw new Error('Use a canonical base64 raster data URL.')
  } else {
    if (isAbsolute(source) || win32.isAbsolute(source) || /^[a-z][a-z0-9+.-]*:/i.test(source) ||
        /[\u0000-\u001f\u007f]/u.test(source)) {
      throw new Error('Use a relative file path or a base64 raster data URL.')
    }
    type = imageTypes.get(extname(source).toLowerCase())
    if (!type) throw new Error('Use a PNG, JPEG, GIF, WebP or AVIF file or raster data URL.')
    if (!baseDir) throw new Error('Set --images for stdin or imageBaseDir for the Node API to read this relative image.')
    bytes = await readImage(baseDir, source, limit)
  }
  if (bytes.length > limit) throw new Error(`Use an image of at most ${limit} bytes.`)
  if (!matchesType(bytes, type)) throw new Error(`Provide raster image bytes that match the declared ${type.toUpperCase()} type.`)
  return inline ? source : `data:image/${type};base64,${bytes.toString('base64')}`
}
