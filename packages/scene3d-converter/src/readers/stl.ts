import type { MeshGeometry } from "../ir.js";
import { vec3Cross, vec3Length, vec3Normalize, vec3Sub } from "../math.js";

/**
 * Zero-dependency binary and ASCII STL reader with crease-split normal generation (§5.2).
 */

export interface StlReadOptions {
  /** Uniform scale multiplier applied to vertex positions (e.g. 0.001 for mm -> m). Default: 1. */
  scale?: number;
  /** Anisotropic scale [sx, sy, sz] applied after uniform scale. */
  scaleVec?: readonly [number, number, number];
  /**
   * Crease threshold in degrees. Adjacent faces sharing a vertex whose normal angle
   * exceeds this threshold receive split normals; <= threshold are smoothed.
   * Set to 0 for pure flat normals. Default: 35.
   */
  creaseAngleDeg?: number;
  /** Decimal digits used to weld coincident vertex positions for crease smoothing. Default: 6. */
  weldPrecision?: number;
}

interface RawTriangle {
  v0: [number, number, number];
  v1: [number, number, number];
  v2: [number, number, number];
  normal: [number, number, number];
}

function isBinaryStl(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 84) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triCount = view.getUint32(80, true);
  if (triCount === 0) return false;
  const expected = 84 + triCount * 50;
  if (expected === bytes.byteLength) return true;
  // Some exporters pad trailing bytes; if header doesn't look like valid ASCII "endsolid", treat as binary.
  const head = new TextDecoder("ascii").decode(bytes.subarray(0, Math.min(bytes.byteLength, 256)));
  if (!head.trimStart().startsWith("solid")) return true;
  const tail = new TextDecoder("ascii").decode(bytes.subarray(Math.max(0, bytes.byteLength - 256)));
  return !tail.includes("endsolid");
}

function computeFaceNormal(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  fallback: readonly [number, number, number],
): [number, number, number] {
  const cross = vec3Cross(vec3Sub(b, a), vec3Sub(c, a));
  const len = vec3Length(cross);
  if (len > 1e-18 && Number.isFinite(len)) {
    return [cross[0] / len, cross[1] / len, cross[2] / len];
  }
  return vec3Normalize(fallback, [0, 1, 0]);
}

function parseBinaryStl(bytes: Uint8Array, sx: number, sy: number, sz: number): RawTriangle[] {
  if (bytes.byteLength < 84) {
    throw new Error(`Binary STL too short (${bytes.byteLength} < 84 bytes)`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triCount = view.getUint32(80, true);
  const required = 84 + triCount * 50;
  if (required > bytes.byteLength) {
    throw new Error(`Binary STL truncated: header claims ${triCount} triangles (${required} bytes), got ${bytes.byteLength}`);
  }
  // If scale flips handedness (odd negative components), swap winding to keep outward normals CCW.
  const flipWinding = sx * sy * sz < 0;
  const tris: RawTriangle[] = new Array(triCount);
  let off = 84;
  for (let i = 0; i < triCount; i += 1) {
    const fnx = view.getFloat32(off, true);
    const fny = view.getFloat32(off + 4, true);
    const fnz = view.getFloat32(off + 8, true);
    const v0: [number, number, number] = [
      view.getFloat32(off + 12, true) * sx,
      view.getFloat32(off + 16, true) * sy,
      view.getFloat32(off + 20, true) * sz,
    ];
    let v1: [number, number, number] = [
      view.getFloat32(off + 24, true) * sx,
      view.getFloat32(off + 28, true) * sy,
      view.getFloat32(off + 32, true) * sz,
    ];
    let v2: [number, number, number] = [
      view.getFloat32(off + 36, true) * sx,
      view.getFloat32(off + 40, true) * sy,
      view.getFloat32(off + 44, true) * sz,
    ];
    if (flipWinding) {
      const tmp = v1;
      v1 = v2;
      v2 = tmp;
    }
    const normal = computeFaceNormal(v0, v1, v2, [fnx / (sx || 1), fny / (sy || 1), fnz / (sz || 1)]);
    tris[i] = { v0, v1, v2, normal };
    off += 50;
  }
  return tris;
}

const FLOAT_RE = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

function parseAsciiStl(bytes: Uint8Array, sx: number, sy: number, sz: number): RawTriangle[] {
  const text = new TextDecoder("utf-8").decode(bytes);
  const lines = text.split(/\r?\n/);
  const tris: RawTriangle[] = [];
  const flipWinding = sx * sy * sz < 0;

  let curNormal: [number, number, number] = [0, 0, 1];
  let verts: [number, number, number][] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!.trim();
    if (line.startsWith("facet normal")) {
      const nums = line.slice(12).match(FLOAT_RE);
      curNormal =
        nums && nums.length >= 3
          ? [Number(nums[0]), Number(nums[1]), Number(nums[2])]
          : [0, 0, 1];
      verts = [];
    } else if (line.startsWith("vertex")) {
      const nums = line.slice(6).match(FLOAT_RE);
      if (!nums || nums.length < 3) {
        throw new Error(`Invalid ASCII STL vertex at line ${i + 1}: "${line}"`);
      }
      verts.push([
        Number(nums[0]) * sx,
        Number(nums[1]) * sy,
        Number(nums[2]) * sz,
      ]);
    } else if (line.startsWith("endfacet")) {
      if (verts.length !== 3) {
        throw new Error(`ASCII STL facet at line ${i + 1} has ${verts.length} vertices (expected 3)`);
      }
      const v0 = verts[0]!;
      let v1 = verts[1]!;
      let v2 = verts[2]!;
      if (flipWinding) {
        const tmp = v1;
        v1 = v2;
        v2 = tmp;
      }
      tris.push({
        v0,
        v1,
        v2,
        normal: computeFaceNormal(v0, v1, v2, [
          curNormal[0] / (sx || 1),
          curNormal[1] / (sy || 1),
          curNormal[2] / (sz || 1),
        ]),
      });
      verts = [];
    }
  }
  return tris;
}

function posKey(v: readonly [number, number, number], factor: number): string {
  const rx = Math.round(v[0] * factor);
  const ry = Math.round(v[1] * factor);
  const rz = Math.round(v[2] * factor);
  return `${rx === 0 ? 0 : rx},${ry === 0 ? 0 : ry},${rz === 0 ? 0 : rz}`;
}

/**
 * Build indexed MeshGeometry with crease-split normals from raw triangles.
 * Identical (position, normal) corners are deduplicated so hard-edged meshes stay compact
 * (e.g. a box has 24 vertices rather than 36).
 */
export function buildCreaseSplitGeometry(
  positions: Float32Array,
  indices: Uint32Array,
  creaseAngleDeg = 35,
  weldPrecision = 6,
): MeshGeometry {
  const triCount = Math.floor(indices.length / 3);
  const tris: RawTriangle[] = new Array(triCount);
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices[t * 3]! * 3;
    const i1 = indices[t * 3 + 1]! * 3;
    const i2 = indices[t * 3 + 2]! * 3;
    const v0: [number, number, number] = [positions[i0]!, positions[i0 + 1]!, positions[i0 + 2]!];
    const v1: [number, number, number] = [positions[i1]!, positions[i1 + 1]!, positions[i1 + 2]!];
    const v2: [number, number, number] = [positions[i2]!, positions[i2 + 1]!, positions[i2 + 2]!];
    tris[t] = { v0, v1, v2, normal: computeFaceNormal(v0, v1, v2, [0, 1, 0]) };
  }
  return trianglesToCreaseSplitGeometry(tris, creaseAngleDeg, weldPrecision);
}

function trianglesToCreaseSplitGeometry(
  tris: RawTriangle[],
  creaseAngleDeg: number,
  weldPrecision: number,
): MeshGeometry {
  const factor = 10 ** weldPrecision;
  const cosThreshold = Math.cos((Math.max(0, creaseAngleDeg) * Math.PI) / 180);

  // Map welded position key -> list of incident face indices (only needed when smoothing).
  const adjacency = new Map<string, number[]>();
  const triKeys: [string, string, string][] = new Array(tris.length);

  for (let t = 0; t < tris.length; t += 1) {
    const tri = tris[t]!;
    const k0 = posKey(tri.v0, factor);
    const k1 = posKey(tri.v1, factor);
    const k2 = posKey(tri.v2, factor);
    triKeys[t] = [k0, k1, k2];
    if (creaseAngleDeg > 0) {
      for (const k of [k0, k1, k2]) {
        let list = adjacency.get(k);
        if (!list) {
          list = [];
          adjacency.set(k, list);
        }
        list.push(t);
      }
    }
  }

  const outPositions: number[] = [];
  const outNormals: number[] = [];
  const outIndices = new Uint32Array(tris.length * 3);
  const vertDedup = new Map<string, number>();

  const emitVertex = (
    p: readonly [number, number, number],
    pKey: string,
    n: readonly [number, number, number],
  ): number => {
    const nKey = `${Math.round(n[0] * 1e4)},${Math.round(n[1] * 1e4)},${Math.round(n[2] * 1e4)}`;
    const fullKey = `${pKey}|${nKey}`;
    const existing = vertDedup.get(fullKey);
    if (existing !== undefined) return existing;
    const idx = outPositions.length / 3;
    outPositions.push(p[0], p[1], p[2]);
    outNormals.push(n[0], n[1], n[2]);
    vertDedup.set(fullKey, idx);
    return idx;
  };

  for (let t = 0; t < tris.length; t += 1) {
    const tri = tris[t]!;
    const keys = triKeys[t]!;
    const verts: [number, number, number][] = [tri.v0, tri.v1, tri.v2];
    const fn = tri.normal;

    for (let c = 0; c < 3; c += 1) {
      const k = keys[c]!;
      let n: [number, number, number] = fn;
      if (creaseAngleDeg > 0) {
        const incident = adjacency.get(k);
        if (incident && incident.length > 1) {
          let sx = 0, sy = 0, sz = 0;
          for (let j = 0; j < incident.length; j += 1) {
            const on = tris[incident[j]!]!.normal;
            const dot = fn[0] * on[0] + fn[1] * on[1] + fn[2] * on[2];
            if (dot >= cosThreshold) {
              sx += on[0];
              sy += on[1];
              sz += on[2];
            }
          }
          n = vec3Normalize([sx, sy, sz], fn);
        }
      }
      outIndices[t * 3 + c] = emitVertex(verts[c]!, k, n);
    }
  }

  return {
    positions: new Float32Array(outPositions),
    normals: new Float32Array(outNormals),
    indices: outIndices,
  };
}

export function parseStl(bytes: Uint8Array, options: StlReadOptions = {}): MeshGeometry {
  const s = options.scale ?? 1;
  const sv = options.scaleVec ?? [1, 1, 1];
  const sx = s * sv[0];
  const sy = s * sv[1];
  const sz = s * sv[2];
  const creaseAngleDeg = options.creaseAngleDeg ?? 35;
  const weldPrecision = options.weldPrecision ?? 6;

  const tris = isBinaryStl(bytes)
    ? parseBinaryStl(bytes, sx, sy, sz)
    : parseAsciiStl(bytes, sx, sy, sz);

  return trianglesToCreaseSplitGeometry(tris, creaseAngleDeg, weldPrecision);
}
