import { deflateSync, inflateSync } from "node:zlib";

/**
 * Zero-dependency deterministic PNG encoder (and decoder for round-trip verification)
 * built exclusively on Node's built-in `node:zlib` (§5.2).
 */

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.byteLength; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.byteLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.byteLength, false);
  out[4] = type.charCodeAt(0);
  out[5] = type.charCodeAt(1);
  out[6] = type.charCodeAt(2);
  out[7] = type.charCodeAt(3);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.byteLength));
  view.setUint32(8 + data.byteLength, crc, false);
  return out;
}

export function encodePngRgba(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): Uint8Array {
  if (width <= 0 || height <= 0 || !Number.isInteger(width) || !Number.isInteger(height)) {
    throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
  }
  if (rgba.byteLength !== width * height * 4) {
    throw new Error(`RGBA buffer size ${rgba.byteLength} does not match ${width}x${height}x4`);
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression deflate
  ihdr[11] = 0; // filter adaptive
  ihdr[12] = 0; // no interlace

  const stride = width * 4;
  const raw = new Uint8Array(height * (1 + stride));
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * (1 + stride);
    raw[rowOff] = 0; // filter type None (deterministic, fast)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowOff + 1);
  }

  // Fixed compression level for byte-for-byte determinism across runs.
  const compressed = deflateSync(raw, { level: 6 });

  const ihdrChunk = makeChunk("IHDR", ihdr);
  const idatChunk = makeChunk("IDAT", new Uint8Array(compressed.buffer, compressed.byteOffset, compressed.byteLength));
  const iendChunk = makeChunk("IEND", new Uint8Array(0));

  const out = new Uint8Array(PNG_SIGNATURE.byteLength + ihdrChunk.byteLength + idatChunk.byteLength + iendChunk.byteLength);
  let pos = 0;
  out.set(PNG_SIGNATURE, pos); pos += PNG_SIGNATURE.byteLength;
  out.set(ihdrChunk, pos); pos += ihdrChunk.byteLength;
  out.set(idatChunk, pos); pos += idatChunk.byteLength;
  out.set(iendChunk, pos);
  return out;
}

/**
 * Encode an occurrence-id buffer into an 8-bit RGBA PNG per §22.3.5:
 * red low byte, green mid byte, blue high byte, alpha 255 (background = 0).
 */
export function encodeFlatIdPng(idBuffer: Uint32Array, width: number, height: number): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < idBuffer.length; i += 1) {
    const id = idBuffer[i]!;
    const o = i * 4;
    rgba[o] = id & 0xff;
    rgba[o + 1] = (id >>> 8) & 0xff;
    rgba[o + 2] = (id >>> 16) & 0xff;
    rgba[o + 3] = 255;
  }
  return encodePngRgba(rgba, width, height);
}

/** Minimal decoder for RGBA 8-bit non-interlaced PNGs (filter types 0..4). */
export function decodePngRgba(bytes: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  for (let i = 0; i < PNG_SIGNATURE.byteLength; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) throw new Error("Invalid PNG signature");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let width = 0;
  let height = 0;
  const idatChunks: Uint8Array[] = [];

  while (pos < bytes.byteLength) {
    const len = view.getUint32(pos, false);
    const type = String.fromCharCode(bytes[pos + 4]!, bytes[pos + 5]!, bytes[pos + 6]!, bytes[pos + 7]!);
    const data = bytes.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;

    if (type === "IHDR") {
      const iv = new DataView(data.buffer, data.byteOffset, data.byteLength);
      width = iv.getUint32(0, false);
      height = iv.getUint32(4, false);
      const depth = data[8];
      const colorType = data[9];
      if (depth !== 8 || colorType !== 6) {
        throw new Error(`Unsupported PNG format: depth=${depth}, colorType=${colorType}`);
      }
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
  }

  const totalIdat = idatChunks.reduce((s, c) => s + c.byteLength, 0);
  const packed = new Uint8Array(totalIdat);
  let off = 0;
  for (const c of idatChunks) {
    packed.set(c, off);
    off += c.byteLength;
  }
  const raw = inflateSync(packed);
  const stride = width * 4;
  const rgba = new Uint8Array(height * stride);
  const bpp = 4;

  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };

  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (1 + stride)]!;
    const srcOff = y * (1 + stride) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const cur = raw[srcOff + x]!;
      const a = x >= bpp ? rgba[dstOff + x - bpp]! : 0;
      const b = y > 0 ? rgba[dstOff - stride + x]! : 0;
      const c = y > 0 && x >= bpp ? rgba[dstOff - stride + x - bpp]! : 0;
      let val = cur;
      switch (filter) {
        case 0: val = cur; break;
        case 1: val = (cur + a) & 0xff; break;
        case 2: val = (cur + b) & 0xff; break;
        case 3: val = (cur + ((a + b) >> 1)) & 0xff; break;
        case 4: val = (cur + paeth(a, b, c)) & 0xff; break;
        default: throw new Error(`Unsupported PNG filter ${filter}`);
      }
      rgba[dstOff + x] = val;
    }
  }
  return { width, height, rgba };
}
