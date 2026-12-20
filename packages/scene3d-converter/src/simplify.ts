import type { MeshGeometry } from "./ir.js";
import { aabbSize, emptyAabb, expandAabbPoint } from "./math.js";
import { buildCreaseSplitGeometry } from "./readers/stl.js";

/**
 * Plain-TypeScript grid vertex-clustering simplifier (§5.2 fallback for mesh sources).
 * Explicitly reports quality: "unknown".
 */

export interface SimplifyOptions {
  targetTriangles: number;
  creaseAngleDeg?: number;
}

export interface SimplifyResult {
  geometry: MeshGeometry;
  quality: "unknown";
  inputTriangles: number;
  outputTriangles: number;
  gridCells: number;
}

function clusterOnce(geometry: MeshGeometry, cellsPerAxis: number): MeshGeometry {
  const { positions, indices } = geometry;
  const vertCount = positions.length / 3;
  const triCount = Math.floor(indices.length / 3);

  const bounds = emptyAabb();
  for (let i = 0; i < vertCount; i += 1) {
    expandAabbPoint(bounds, [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!]);
  }
  const size = aabbSize(bounds);
  const maxSpan = Math.max(size[0], size[1], size[2], 1e-9);
  const cellSize = maxSpan / Math.max(1, cellsPerAxis);
  const invCell = 1 / cellSize;

  const map = new Map<string, number>();
  const sumX: number[] = [];
  const sumY: number[] = [];
  const sumZ: number[] = [];
  const counts: number[] = [];
  const remap = new Uint32Array(vertCount);

  for (let i = 0; i < vertCount; i += 1) {
    const x = positions[i * 3]!;
    const y = positions[i * 3 + 1]!;
    const z = positions[i * 3 + 2]!;
    const gx = Math.floor((x - bounds.min[0]) * invCell);
    const gy = Math.floor((y - bounds.min[1]) * invCell);
    const gz = Math.floor((z - bounds.min[2]) * invCell);
    const key = `${gx},${gy},${gz}`;
    let clusterIdx = map.get(key);
    if (clusterIdx === undefined) {
      clusterIdx = sumX.length;
      map.set(key, clusterIdx);
      sumX.push(x);
      sumY.push(y);
      sumZ.push(z);
      counts.push(1);
    } else {
      sumX[clusterIdx] = sumX[clusterIdx]! + x;
      sumY[clusterIdx] = sumY[clusterIdx]! + y;
      sumZ[clusterIdx] = sumZ[clusterIdx]! + z;
      counts[clusterIdx] = counts[clusterIdx]! + 1;
    }
    remap[i] = clusterIdx;
  }

  const outPositions = new Float32Array(sumX.length * 3);
  for (let i = 0; i < sumX.length; i += 1) {
    const inv = 1 / counts[i]!;
    outPositions[i * 3] = sumX[i]! * inv;
    outPositions[i * 3 + 1] = sumY[i]! * inv;
    outPositions[i * 3 + 2] = sumZ[i]! * inv;
  }

  const keptIndices: number[] = [];
  const seenTri = new Set<string>();
  for (let t = 0; t < triCount; t += 1) {
    const a = remap[indices[t * 3]!]!;
    const b = remap[indices[t * 3 + 1]!]!;
    const c = remap[indices[t * 3 + 2]!]!;
    if (a === b || b === c || a === c) continue;
    // Canonical orientation-preserving dedup
    const triKey =
      a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`;
    if (seenTri.has(triKey)) continue;
    seenTri.add(triKey);
    keptIndices.push(a, b, c);
  }

  return buildCreaseSplitGeometry(outPositions, new Uint32Array(keptIndices), 40);
}

export function simplifyGeometry(geometry: MeshGeometry, options: SimplifyOptions): SimplifyResult {
  const inputTriangles = Math.floor(geometry.indices.length / 3);
  const target = Math.max(1, Math.floor(options.targetTriangles));
  if (inputTriangles <= target) {
    return {
      geometry,
      quality: "unknown",
      inputTriangles,
      outputTriangles: inputTriangles,
      gridCells: 0,
    };
  }

  // Binary search grid resolution for the highest-detail mesh <= target triangles.
  let lo = 2;
  let hi = Math.min(256, Math.max(8, Math.ceil(Math.sqrt(target) * 3)));
  let bestGeom = clusterOnce(geometry, lo);
  let bestCells = lo;
  let bestTris = Math.floor(bestGeom.indices.length / 3);

  for (let iter = 0; iter < 8 && lo <= hi; iter += 1) {
    const mid = Math.floor((lo + hi) * 0.5);
    const candidate = clusterOnce(geometry, mid);
    const tris = Math.floor(candidate.indices.length / 3);
    if (tris > 0 && tris <= target) {
      if (tris >= bestTris || bestTris > target) {
        bestGeom = candidate;
        bestCells = mid;
        bestTris = tris;
      }
      lo = mid + 1;
    } else if (tris === 0) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (options.creaseAngleDeg !== undefined && bestGeom.indices.length > 0) {
    bestGeom = buildCreaseSplitGeometry(bestGeom.positions, bestGeom.indices, options.creaseAngleDeg);
  }

  return {
    geometry: bestGeom,
    quality: "unknown",
    inputTriangles,
    outputTriangles: Math.floor(bestGeom.indices.length / 3),
    gridCells: bestCells,
  };
}
